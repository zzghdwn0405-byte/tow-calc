/* 주변 주유소 가격 중계기 — Cloudflare Worker.
   폰 앱이 내 위치(위도·경도)를 보내면, 오피넷 「반경 내 주유소」에서 그 주변 주유소 가격을 받아 앱이 읽는 모양으로 돌려준다.
   · 전국 어디서든 되고(내 위치 주변만 그때그때 물어봄), 오피넷 인증키는 이 Worker의 비밀값에만 둔다(앱·저장소에 안 들어감).
   · 같은 동네(약 2km 칸)는 10분 동안 결과를 재사용해 오피넷 호출 수를 아낀다.
   설정(Cloudflare 대시보드 → Worker → 설정):
     비밀값  OPINET_KEY   오피넷 무료 API 인증키(https://www.opinet.co.kr/user/custapi/openApiInfo.do)
     변수    ALLOW        (선택) 요청을 받을 사이트 목록. 쉼표로 구분, 기본 "pages.dev,github.io,localhost"
   요청:  GET /stations?lat=34.81&lon=126.39&r=10      →  { updated, source, note, stations:[{id,n,b,la,lo,g,d,l}] }
   점검:  node opinet_worker.js --selftest             →  좌표 변환이 맞는지 확인(키 필요 없음) */

const FUELS = { B027: 'g', D047: 'd', K015: 'l' };               // 휘발유 / 경유 / LPG(부탄)
const BRAND = { SKE: 'SK에너지', GSC: 'GS칼텍스', HDO: '현대오일뱅크', SOL: 'S-OIL', RTE: '자영알뜰', RTX: '고속도로알뜰', NHO: '농협알뜰', ETC: '자가상표', E1G: 'E1', SKG: 'SK가스' };

/* ── 좌표 변환: WGS84(위도·경도) ↔ KATEC(오피넷 좌표). 베셀 타원체 + 횡메르카토르(원점 38°N·128°E, 축척 0.9999, 가산 400000/600000) ── */
const WGS = { a: 6378137, f: 1 / 298.257223563 }, BES = { a: 6377397.155, f: 1 / 299.1528128 };
const SHIFT = [-146.43, 507.89, 681.46];                          // 베셀 → WGS84 이동량(m)
const T = { lat0: 38 * Math.PI / 180, lon0: 128 * Math.PI / 180, k0: 0.9999, fe: 400000, fn: 600000 };
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
function toXYZ(E, lat, lon) { const e2 = 2 * E.f - E.f * E.f, s = Math.sin(lat), N = E.a / Math.sqrt(1 - e2 * s * s); return [N * Math.cos(lat) * Math.cos(lon), N * Math.cos(lat) * Math.sin(lon), N * (1 - e2) * s]; }
function toGeo(E, X, Y, Z) {
  const e2 = 2 * E.f - E.f * E.f, p = Math.hypot(X, Y); let lat = Math.atan2(Z, p * (1 - e2));
  for (let i = 0; i < 8; i++) { const N = E.a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2); lat = Math.atan2(Z + e2 * N * Math.sin(lat), p); }
  return [lat, Math.atan2(Y, X)];
}
const mer = (E, p) => { const e2 = 2 * E.f - E.f * E.f; return E.a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - (35 * e2 ** 3 / 3072) * Math.sin(6 * p)); };
function wgsToKatec(latDeg, lonDeg) {
  const [X, Y, Z] = toXYZ(WGS, rad(latDeg), rad(lonDeg)), [la, lo] = toGeo(BES, X - SHIFT[0], Y - SHIFT[1], Z - SHIFT[2]);
  const E = BES, e2 = 2 * E.f - E.f * E.f, ep2 = e2 / (1 - e2), s = Math.sin(la), c = Math.cos(la), N = E.a / Math.sqrt(1 - e2 * s * s), t = Math.tan(la) ** 2, C = ep2 * c * c, A = (lo - T.lon0) * c;
  const x = T.k0 * N * (A + (1 - t + C) * A ** 3 / 6 + (5 - 18 * t + t * t + 72 * C - 58 * ep2) * A ** 5 / 120) + T.fe;
  const y = T.k0 * (mer(E, la) - mer(E, T.lat0) + N * Math.tan(la) * (A * A / 2 + (5 - t + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * t + t * t + 600 * C - 330 * ep2) * A ** 6 / 720)) + T.fn;
  return [x, y];
}
function katecToWgs(x, y) {
  const E = BES, e2 = 2 * E.f - E.f * E.f, ep2 = e2 / (1 - e2), M = mer(E, T.lat0) + (y - T.fn) / T.k0, mu = M / (E.a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const s = Math.sin(p1), c = Math.cos(p1), C1 = ep2 * c * c, T1 = Math.tan(p1) ** 2, N1 = E.a / Math.sqrt(1 - e2 * s * s), R1 = E.a * (1 - e2) / (1 - e2 * s * s) ** 1.5, D = (x - T.fe) / (N1 * T.k0);
  const la = p1 - (N1 * Math.tan(p1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
  const lo = T.lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / c;
  const [X, Y, Z] = toXYZ(BES, la, lo), [la2, lo2] = toGeo(WGS, X + SHIFT[0], Y + SHIFT[1], Z + SHIFT[2]);
  return [deg(la2), deg(lo2)];
}

/* ── Worker ── */
const J = (o, st, h) => new Response(JSON.stringify(o), { status: st || 200, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8' }, h || {}) });
function allowed(env, origin) {
  if (!origin) return '';
  const list = String((env && env.ALLOW) || 'pages.dev,github.io,localhost').split(',').map(s => s.trim()).filter(Boolean);
  try { const h = new URL(origin).hostname; return list.some(a => h === a || h.endsWith('.' + a)) ? origin : ''; } catch (e) { return ''; }
}
function points(lat, lon, R) {                                    // 반경 R(km)를 5km 원들로 덮는 점들 — 5km 이하면 한 점, 넘으면 가운데 + 둘레 6점
  if (R <= 5) return [[lat, lon]];
  const rho = R - 3, out = [[lat, lon]];
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; out.push([lat + rho * Math.cos(a) / 111, lon + rho * Math.sin(a) / (111 * Math.cos(rad(lat)))]); }
  return out;
}
async function around(env, la, lo, prodcd) {
  const [x, y] = wgsToKatec(la, lo);
  const u = 'https://www.opinet.co.kr/api/aroundAll.do?' + new URLSearchParams({ code: env.OPINET_KEY, x: x.toFixed(1), y: y.toFixed(1), radius: '5000', prodcd, sort: '1', out: 'json' });
  const r = await fetch(u); if (!r.ok) throw new Error('opinet ' + r.status);
  const j = await r.json(); return (j && j.RESULT && j.RESULT.OIL) || [];
}
async function build(env, lat, lon, r) {
  const db = {}, pts = points(lat, lon, r + 2);
  const jobs = []; pts.forEach(p => Object.keys(FUELS).forEach(cd => jobs.push(around(env, p[0], p[1], cd).then(list => ({ cd, list })).catch(() => null))));
  const res = (await Promise.all(jobs)).filter(Boolean);
  if (!res.length) throw new Error('no data');
  res.forEach(({ cd, list }) => list.forEach(o => {
    const id = String(o.UNI_ID), price = Number(o.PRICE); if (!id || !(price > 300 && price < 10000)) return;
    let s = db[id];
    if (!s) { const [la, lo] = katecToWgs(Number(o.GIS_X_COOR), Number(o.GIS_Y_COOR)); s = db[id] = { id, n: String(o.OS_NM || '').trim(), b: BRAND[o.POLL_DIV_CD] || '', la: +la.toFixed(5), lo: +lo.toFixed(5) }; }
    s[FUELS[cd]] = Math.round(price);
  }));
  const kst = new Date(Date.now() + 9 * 3600e3).toISOString();
  return { updated: kst.slice(0, 10), at: kst.slice(11, 16), source: '한국석유공사 오피넷 반경 내 주유소 판매가', note: '주유소가 직접 올린 판매가예요. 현장 가격과 다를 수 있어요. 단위는 리터당 원입니다.', stations: Object.values(db) };
}
export default {
  async fetch(req, env, ctx) {
    const origin = allowed(env, req.headers.get('origin'));
    const cors = origin ? { 'access-control-allow-origin': origin, 'vary': 'origin' } : { 'vary': 'origin' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: Object.assign({ 'access-control-allow-methods': 'GET', 'access-control-allow-headers': 'content-type' }, cors) });
    const u = new URL(req.url);
    if (u.pathname !== '/stations') return J({ ok: true, hint: '/stations?lat=&lon=&r=' }, 200, cors);
    if (req.headers.get('origin') && !origin) return J({ error: 'origin' }, 403, cors);
    const lat = parseFloat(u.searchParams.get('lat')), lon = parseFloat(u.searchParams.get('lon')), r = Math.min(10, Math.max(3, parseFloat(u.searchParams.get('r')) || 10));
    if (!(lat > 32.5 && lat < 39.5 && lon > 123.5 && lon < 132.5)) return J({ error: 'range' }, 400, cors);
    if (!env.OPINET_KEY) return J({ error: 'no key' }, 500, cors);
    const cl = Math.round(lat / 0.02) * 0.02, co = Math.round(lon / 0.02) * 0.02;       // 약 2km 칸의 가운데로 맞춰 결과를 같이 쓴다
    const ck = new Request('https://cache.local/stations?c=' + cl.toFixed(2) + ',' + co.toFixed(2) + '&r=' + r), cache = caches.default;
    let hit = await cache.match(ck);
    if (hit) return new Response(hit.body, { status: 200, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=600' }, cors) });
    try {
      const out = await build(env, cl, co, r), body = JSON.stringify(out);
      const resp = new Response(body, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=600' } });
      ctx.waitUntil(cache.put(ck, resp.clone()));
      return new Response(body, { status: 200, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=600' }, cors) });
    } catch (e) { return J({ error: 'upstream' }, 502, cors); }
  }
};

/* 점검: node opinet_worker.js --selftest */
if (typeof process !== 'undefined' && process.argv && process.argv.includes('--selftest')) {
  const near = (a, b, t, m) => { if (Math.abs(a - b) > t) { console.error('불일치', m, a, b); process.exit(1); } };
  const [x, y] = wgsToKatec(37.5, 127.0), [la, lo] = katecToWgs(314681.8, 544837);
  near(la, 37.5017, 0.0005, '서울 역변환 위도'); near(lo, 127.0328, 0.0005, '서울 역변환 경도');
  const [mx, my] = wgsToKatec(34.8118, 126.3917); near(mx, 253049.4, 3, '목포 x'); near(my, 247126.5, 3, '목포 y');
  const [b1, b2] = katecToWgs(mx, my); near(b1, 34.8118, 1e-6, '왕복 위도'); near(b2, 126.3917, 1e-6, '왕복 경도');
  const pts = points(34.8, 126.4, 12); if (pts.length !== 7) { console.error('격자'); process.exit(1); }
  console.log('Worker 자체 점검 통과 (좌표 변환·격자)');
}
