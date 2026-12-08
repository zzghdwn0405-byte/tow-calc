#!/usr/bin/env python3
"""주변 주유소 가격 수집기 — 오피넷 「반경 내 주유소」(aroundAll) 로 지정 지역의 주유소별 가격을 모아
`stations.json` 한 파일로 만든다. 견인비 계산기 홈의 「내 주변 최저가」가 이 파일을 읽는다.

왜 따로 모으나: 오피넷 인증키를 폰 앱 안에 넣으면 누구나 빼 갈 수 있어서, 키는 이 스크립트가
도는 곳(내 서버·GitHub Actions 비밀값)에만 두고, 앱은 가격만 담긴 파일만 읽는다.

사용:
  export OPINET_KEY=발급받은키          # 오피넷 무료 API 인증키(https://www.opinet.co.kr/user/custapi/openApiInfo.do)
  pip install pyproj                    # 좌표 변환용(한 번만)
  python3 fuel_stations.py --out stations.json
  python3 fuel_stations.py --selftest   # 키 없이 가짜 응답으로 전체 흐름만 확인(파일을 만들지 않음)

수집 범위는 --area 로 바꾼다(여러 번 가능). 기본은 목포권:
  --area 이름,위도,경도,반경km      예) --area 목포권,34.81,126.39,40 --area 광주,35.16,126.85,20
하루 호출 수는 (격자 점 수 × 3개 유종) 이다. 목포권 40km 기본값이면 약 400회.
결과가 비면 기존 파일을 덮어쓰지 않고 오류로 끝난다(빈 파일이 앱에 내려가는 걸 막기 위해).
"""
import argparse, json, math, os, sys, time, urllib.parse, urllib.request
from datetime import datetime, timezone, timedelta

API = 'https://www.opinet.co.kr/api/aroundAll.do'
FUELS = {'B027': 'g', 'D047': 'd', 'K015': 'l'}            # 휘발유 / 경유 / LPG(부탄)
BRAND = {'SKE': 'SK에너지', 'GSC': 'GS칼텍스', 'HDO': '현대오일뱅크', 'SOL': 'S-OIL', 'RTE': '자영알뜰',
         'RTX': '고속도로알뜰', 'NHO': '농협알뜰', 'ETC': '자가상표', 'E1G': 'E1', 'SKG': 'SK가스'}
KATEC = ('+proj=tmerc +lat_0=38 +lon_0=128 +k=0.9999 +x_0=400000 +y_0=600000 '
         '+ellps=bessel +towgs84=-146.43,507.89,681.46,0,0,0,0 +units=m +no_defs')
RADIUS_M = 5000          # 오피넷이 받는 최대 반경
STEP_KM = 6.5            # 격자 간격 — 반경 5km 원들이 틈 없이 겹치도록 5×√2 보다 작게


def transformers():
    try:
        from pyproj import Transformer
    except ImportError:
        sys.exit('pyproj 가 없어요. 먼저: pip install pyproj')
    return (Transformer.from_crs('EPSG:4326', KATEC, always_xy=True),
            Transformer.from_crs(KATEC, 'EPSG:4326', always_xy=True))


def grid(lat, lon, rad_km):
    """중심에서 rad_km 안쪽의 격자 점(위도, 경도) 목록"""
    dlat = STEP_KM / 111.0
    dlon = STEP_KM / (111.0 * math.cos(math.radians(lat)))
    n = int(rad_km / STEP_KM) + 1
    pts = []
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            la, lo = lat + i * dlat, lon + j * dlon
            dk = math.hypot((la - lat) * 111.0, (lo - lon) * 111.0 * math.cos(math.radians(lat)))
            if dk <= rad_km + 2:
                pts.append((la, lo))
    return pts


def fetch(key, x, y, prodcd):
    q = urllib.parse.urlencode({'code': key, 'x': '%.1f' % x, 'y': '%.1f' % y, 'radius': RADIUS_M,
                                'prodcd': prodcd, 'sort': 1, 'out': 'json'})
    last = None
    for k in range(3):
        try:
            with urllib.request.urlopen(API + '?' + q, timeout=20) as r:
                return json.loads(r.read().decode('utf-8', 'replace'))
        except Exception as e:                         # 일시 오류는 잠깐 쉬고 다시
            last = e
            time.sleep(1.5 * (k + 1))
    raise RuntimeError('오피넷 호출 실패: %s' % last)


def collect(areas, key, call=fetch, pause=0.15, max_calls=2500):
    to_k, from_k = transformers()
    db, calls, fails = {}, 0, 0
    for name, lat, lon, rad in areas:
        pts = grid(lat, lon, rad)
        print('· %s: 격자 %d점' % (name, len(pts)), file=sys.stderr)
        for la, lo in pts:
            x, y = to_k.transform(lo, la)
            for prodcd, f in FUELS.items():
                if calls >= max_calls:
                    print('! 호출 한도(%d)에 닿아 중단' % max_calls, file=sys.stderr)
                    return db, calls, fails
                calls += 1
                try:
                    res = call(key, x, y, prodcd)
                except Exception as e:
                    fails += 1
                    print('! %s' % e, file=sys.stderr)
                    continue
                for o in ((res or {}).get('RESULT') or {}).get('OIL') or []:
                    try:
                        sid, price = str(o['UNI_ID']), float(o['PRICE'])
                    except (KeyError, TypeError, ValueError):
                        continue
                    if not (300 < price < 10000):
                        continue
                    s = db.get(sid)
                    if not s:
                        glo, gla = from_k.transform(float(o['GIS_X_COOR']), float(o['GIS_Y_COOR']))
                        s = db[sid] = {'id': sid, 'n': str(o.get('OS_NM', '')).strip(),
                                       'b': BRAND.get(o.get('POLL_DIV_CD', ''), ''),
                                       'la': round(gla, 5), 'lo': round(glo, 5)}
                    s[f] = round(price)
                time.sleep(pause)
    return db, calls, fails


def build(db, areas):
    kst = datetime.now(timezone(timedelta(hours=9)))
    st = sorted(db.values(), key=lambda s: (s['la'], s['lo']))
    return {'updated': kst.strftime('%Y-%m-%d'), 'at': kst.strftime('%H:%M'),
            'source': '한국석유공사 오피넷 반경 내 주유소 판매가',
            'note': '주유소가 직접 올린 판매가예요. 현장 가격과 다를 수 있어요. 단위는 리터당 원입니다.',
            'areas': [{'name': a[0], 'lat': a[1], 'lon': a[2], 'km': a[3]} for a in areas],
            'stations': st}


def selftest():
    """가짜 오피넷 응답으로 격자·좌표 변환·유종 합치기·출력 모양까지 확인한다"""
    to_k, _ = transformers()
    real = [('목포A주유소', 'SKE', 34.8118, 126.3917, 1790, 1840, 1190), ('무안B주유소', 'RTE', 34.99, 126.48, 1730, 1799, None),
            ('영암C주유소', 'ETC', 34.80, 126.70, 1745, 1810, 1170)]
    stations = [(n, b, *to_k.transform(lo, la), g, d, l) for n, b, la, lo, g, d, l in real]

    def fake(key, x, y, prodcd):
        out = []
        for i, (n, b, sx, sy, g, d, l) in enumerate(stations):
            if math.hypot(sx - x, sy - y) <= RADIUS_M:
                p = {'B027': g, 'D047': d, 'K015': l}[prodcd]
                if p:
                    out.append({'UNI_ID': 'A%07d' % i, 'POLL_DIV_CD': b, 'OS_NM': n, 'PRICE': p,
                                'GIS_X_COOR': sx, 'GIS_Y_COOR': sy})
        return {'RESULT': {'OIL': out}}
    areas = [('목포권', 34.81, 126.39, 40.0)]
    db, calls, fails = collect(areas, 'x', call=fake, pause=0)
    assert fails == 0 and len(db) == 3, (len(db), fails)
    m = next(s for s in db.values() if s['n'] == '목포A주유소')
    assert abs(m['la'] - 34.8118) < 0.002 and abs(m['lo'] - 126.3917) < 0.002, m          # 좌표 변환이 왕복해도 어긋나지 않음
    assert (m['g'], m['d'], m['l']) == (1790, 1840, 1190) and m['b'] == 'SK에너지', m      # 세 유종이 한 주유소로 합쳐짐
    assert 'l' not in next(s for s in db.values() if s['n'] == '무안B주유소')                # LPG 없는 곳은 그 항목만 빠짐
    out = build(db, areas)
    assert out['stations'] and out['updated']
    print('자체 점검 통과: 호출 %d회, 주유소 %d곳, 격자 %d점' % (calls, len(db), len(grid(34.81, 126.39, 40))))


def main():
    ap = argparse.ArgumentParser(description='오피넷 주변 주유소 가격 수집기')
    ap.add_argument('--out', default='stations.json')
    ap.add_argument('--area', action='append', help='이름,위도,경도,반경km (여러 번 가능)')
    ap.add_argument('--selftest', action='store_true')
    ap.add_argument('--max-calls', type=int, default=2500)
    a = ap.parse_args()
    if a.selftest:
        return selftest()
    key = os.environ.get('OPINET_KEY', '').strip()
    if not key:
        sys.exit('OPINET_KEY 환경변수에 오피넷 인증키를 넣어 주세요.')
    areas = []
    for s in (a.area or ['목포권,34.81,126.39,40']):
        n, la, lo, r = [x.strip() for x in s.split(',')]
        areas.append((n, float(la), float(lo), float(r)))
    db, calls, fails = collect(areas, key, max_calls=a.max_calls)
    if len(db) < 5 or fails > calls * 0.3:
        sys.exit('수집 결과가 이상해요(주유소 %d곳, 실패 %d/%d회). 기존 파일을 그대로 둡니다.' % (len(db), fails, calls))
    out = build(db, areas)
    tmp = a.out + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    os.replace(tmp, a.out)
    print('완료: 주유소 %d곳 · 호출 %d회(실패 %d) → %s' % (len(db), calls, fails, a.out), file=sys.stderr)


if __name__ == '__main__':
    main()
