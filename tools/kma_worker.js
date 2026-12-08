/* 날씨·기상특보 중계기 — Cloudflare Worker.
   폰 앱이 내 위치(위도·경도)를 보내면, 기상청 공식 자료(공공데이터포털)에서
     ① 지금 날씨(초단기실황: 기온·습도·바람·강수) + 하늘 상태·곧 비/눈 예보(초단기예보)
     ② 지금 발효 중인 기상특보(호우·대설·강풍·태풍·폭염·한파 등 주의보/경보) 중 내 지역 것
   을 골라 앱이 읽는 모양으로 돌려준다. 인증키는 이 Worker 의 비밀값에만 둔다(앱·저장소에 안 들어감).
   설정(Cloudflare 대시보드 → Worker → 설정):
     비밀값  KMA_KEY   공공데이터포털(data.go.kr) 「기상청_단기예보 조회서비스」·「기상청_기상특보 조회서비스」 일반 인증키(Decoding)
     변수    ALLOW     (선택) 요청을 받을 사이트 목록. 쉼표로 구분, 기본 "pages.dev,github.io,localhost"
   요청:  GET /weather?lat=34.81&lon=126.39[&area=전남 목포시]   →  { updated, at, grid, now, warn, source }
          GET /weather?...&debug=1   →  기상청 원본 응답 앞부분(점검용 — 키는 안 나옴). 응답 모양이 다르면 이걸로 확인해 알려 주세요.
   점검:  node kma_worker.js --selftest   →  격자 변환·특보 글 해석이 맞는지 확인(키 필요 없음) */

const ROOT = 'https://apis.data.go.kr/1360000/';
const SKY = { 1: '맑음', 3: '구름많음', 4: '흐림' };
const PTY = { 0: '', 1: '비', 2: '비/눈', 3: '눈', 5: '빗방울', 6: '빗방울·눈날림', 7: '눈날림' };
const KINDS = '호우|대설|강풍|풍랑|태풍|폭염|한파|건조|황사|폭풍해일|지진해일|해일';
const SIDO = [   // [전체 이름, 줄임, 대표 위도, 대표 경도]  — 앱이 지역을 못 알려 줄 때 가장 가까운 곳으로 어림하는 데만 쓴다
  ['서울특별시', '서울', 37.57, 126.98], ['부산광역시', '부산', 35.18, 129.08], ['대구광역시', '대구', 35.87, 128.60], ['인천광역시', '인천', 37.46, 126.71],
  ['광주광역시', '광주', 35.16, 126.85], ['대전광역시', '대전', 36.35, 127.38], ['울산광역시', '울산', 35.54, 129.31], ['세종특별자치시', '세종', 36.48, 127.29],
  ['경기도', '경기', 37.41, 127.52], ['강원특별자치도', '강원', 37.82, 128.16], ['충청북도', '충북', 36.64, 127.49], ['충청남도', '충남', 36.66, 126.67],
  ['전북특별자치도', '전북', 35.82, 127.11], ['전라남도', '전남', 34.90, 126.95], ['경상북도', '경북', 36.58, 128.73], ['경상남도', '경남', 35.24, 128.69], ['제주특별자치도', '제주', 33.49, 126.53]
];

/* ── 기상청 격자(LCC) ── */
function grid(lat, lon) {
  const D = Math.PI / 180, re = 6371.00877 / 5.0, s1 = 30 * D, s2 = 60 * D, ol = 126 * D, oa = 38 * D;
  let sn = Math.tan(Math.PI * 0.25 + s2 * 0.5) / Math.tan(Math.PI * 0.25 + s1 * 0.5); sn = Math.log(Math.cos(s1) / Math.cos(s2)) / Math.log(sn);
  let sf = Math.tan(Math.PI * 0.25 + s1 * 0.5); sf = Math.pow(sf, sn) * Math.cos(s1) / sn;
  let ro = Math.tan(Math.PI * 0.25 + oa * 0.5); ro = re * sf / Math.pow(ro, sn);
  let ra = Math.tan(Math.PI * 0.25 + lat * D * 0.5); ra = re * sf / Math.pow(ra, sn);
  let th = lon * D - ol; if (th > Math.PI) th -= 2 * Math.PI; if (th < -Math.PI) th += 2 * Math.PI; th *= sn;
  return { nx: Math.floor(ra * Math.sin(th) + 43 + 0.5), ny: Math.floor(ro - ra * Math.cos(th) + 136 + 0.5) };
}

/* ── 지역 이름 ── */
function sidoOf(text) {           // "전남 목포시 …" · "전라남도 목포시" → [전체, 줄임] 과 그 다음 낱말(시·군·구)
  const t = String(text || '').trim().split(/\s+/);
  const s = SIDO.find(x => x[0] === t[0] || x[1] === t[0] || t[0] && x[0].startsWith(t[0]) && t[0].length >= 2);
  return s ? { sido: s, sg: t[1] || '' } : null;
}
function guess(lat, lon) {         // 가장 가까운 시·도(비슷하게 가까운 두 번째도 같이)
  const d = SIDO.map(x => ({ x, d: Math.hypot((x[2] - lat) * 111, (x[3] - lon) * 91) })).sort((a, b) => a.d - b.d);
  return d.filter((e, i) => i === 0 || (i === 1 && e.d < d[0].d * 1.4)).map(e => e.x);
}
function nameHit(text, sido, sg) {   // 특보 구역 글에 내 시·도(또는 시·군·구) 이름이 들어 있나 → 'exact' | 'sido' | ''
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const sidoRe = new RegExp('(' + esc(sido[0]) + '|' + esc(sido[1]) + (sido[1] === '광주' ? '(?!시)' : '') + ')');
  if (!sidoRe.test(text)) return '';
  const stem = String(sg || '').replace(/(특별자치시|시|군|구)$/, '');
  if (stem.length >= 2 && text.includes(stem)) return 'exact';
  return 'sido';
}
/* 특보 현황 글에서 「호우주의보 … 지역들」 덩어리를 뽑아 내 지역 것만 고른다 */
function parseWarnings(text, targets) {      // targets: [{sido, sg}]
  const re = new RegExp('(' + KINDS + ')\\s*(주의보|경보)', 'g'), found = [];
  let m; const marks = [];
  while ((m = re.exec(text))) marks.push({ kind: m[1], level: m[2], at: m.index, end: re.lastIndex });
  marks.forEach((k, i) => {
    const seg = text.slice(k.end, i + 1 < marks.length ? marks[i + 1].at : k.end + 600).replace(/\s+/g, ' ').trim().slice(0, 600);
    let hit = '';
    targets.forEach(t => { const h = nameHit(seg, t.sido, t.sg); if (h === 'exact' || (h && !hit)) hit = h; });
    if (hit) found.push({ kind: k.kind, level: k.level, hit, areas: seg.replace(/^[\s:：·○o\-]+/, '').slice(0, 160) });
  });
  const seen = {};        // 같은 종류·단계는 한 번만 (구역 정보는 합쳐 앞쪽 것만)
  return found.filter(f => { const id = f.kind + f.level; if (seen[id]) return false; seen[id] = 1; return true; });
}

/* ── 기상청 호출 ── */
const pad = n => String(n).padStart(2, '0');
function kstParts(ms) { const d = new Date(ms + 9 * 3600e3); return { y: d.getUTCFullYear(), m: pad(d.getUTCMonth() + 1), d: pad(d.getUTCDate()), h: pad(d.getUTCHours()), mi: d.getUTCMinutes() }; }
const keyOf = env => { const k = String(env.KMA_KEY || ''); return k.includes('%') ? decodeURIComponent(k) : k; };
async function kma(env, path, params) {
  const u = ROOT + path + '?' + new URLSearchParams(Object.assign({ serviceKey: keyOf(env), pageNo: '1', numOfRows: '300', dataType: 'JSON' }, params));
  const r = await fetch(u, { cf: { cacheTtl: 120 } }); const txt = await r.text();
  return { status: r.status, txt };
}
function items(txt) {
  try { const j = JSON.parse(txt), h = j.response.header, b = j.response.body; const it = b && b.items && b.items.item; return { code: h.resultCode, items: Array.isArray(it) ? it : it ? [it] : [] }; } catch (e) { return null; }
}
async function nowWeather(env, g) {
  const k = kstParts(Date.now() - (kstParts(Date.now()).mi < 10 ? 3600e3 : 0));
  const ncst = await kma(env, 'VilageFcstInfoService_2.0/getUltraSrtNcst', { base_date: k.y + k.m + k.d, base_time: k.h + '00', nx: g.nx, ny: g.ny });
  const a = items(ncst.txt); if (!a || a.code !== '00') throw new Error('ncst');
  const v = {}; a.items.forEach(i => { v[i.category] = i.obsrValue; });
  const f = kstParts(Date.now() - (kstParts(Date.now()).mi < 45 ? 3600e3 : 0));
  let sky = null, soon = null;
  try {
    const fc = await kma(env, 'VilageFcstInfoService_2.0/getUltraSrtFcst', { base_date: f.y + f.m + f.d, base_time: f.h + '30', nx: g.nx, ny: g.ny });
    const b = items(fc.txt);
    if (b && b.code === '00') {
      const by = {}; b.items.forEach(i => { (by[i.fcstTime] = by[i.fcstTime] || {})[i.category] = i.fcstValue; });
      const times = Object.keys(by).sort();
      if (times.length) sky = Number(by[times[0]].SKY);
      const wet = times.find(t => Number(by[t].PTY) > 0 && Number(by[t].PTY) !== Number(v.PTY));
      if (Number(v.PTY) === 0 && wet) soon = { pty: Number(by[wet].PTY), at: wet.slice(0, 2) + ':' + wet.slice(2) };
    }
  } catch (e) {}
  const pty = Number(v.PTY || 0);
  return { temp: v.T1H != null ? Number(v.T1H) : null, hum: v.REH != null ? Number(v.REH) : null, wind: v.WSD != null ? Number(v.WSD) : null, rain1h: v.RN1 != null ? String(v.RN1) : '', pty, ptyText: PTY[pty] || '', sky, skyText: SKY[sky] || '', soon: soon && { text: PTY[soon.pty] || '비', at: soon.at } };
}
async function warnings(env, targets, debug) {
  const r = await kma(env, 'WthrWrnInfoService/getPwnStatus', { numOfRows: '100' });
  if (debug) return { raw: r.txt.slice(0, 3500) };
  const a = items(r.txt);
  if (!a) return { ok: false };
  if (a.code === '03') return { ok: true, list: [] };         // 자료 없음 = 발효 중인 특보 없음
  if (a.code !== '00') return { ok: false };
  const text = a.items.map(i => Object.keys(i).map(k => typeof i[k] === 'string' ? i[k] : '').join('\n')).join('\n').replace(/\\n/g, '\n');
  if (!a.items.length) return { ok: true, list: [] };
  if (!new RegExp('(' + KINDS + ')\\s*(주의보|경보)').test(text) && !/특보/.test(text)) return { ok: false };   // 글 모양을 못 알아보면 「없음」이라고 하지 않는다
  return { ok: true, list: parseWarnings(text, targets) };
}

/* ── Worker ── */
const J = (o, st, h) => new Response(JSON.stringify(o), { status: st || 200, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8' }, h || {}) });
function allowed(env, origin) {
  if (!origin) return '';
  const list = String((env && env.ALLOW) || 'pages.dev,github.io,localhost').split(',').map(s => s.trim()).filter(Boolean);
  try { const h = new URL(origin).hostname; return list.some(a => h === a || h.endsWith('.' + a)) ? origin : ''; } catch (e) { return ''; }
}
export default {
  async fetch(req, env, ctx) {
    const origin = allowed(env, req.headers.get('origin'));
    const cors = origin ? { 'access-control-allow-origin': origin, 'vary': 'origin' } : { 'vary': 'origin' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: Object.assign({ 'access-control-allow-methods': 'GET', 'access-control-allow-headers': 'content-type' }, cors) });
    const u = new URL(req.url);
    if (u.pathname !== '/weather') return J({ ok: true, hint: '/weather?lat=&lon=&area=' }, 200, cors);
    if (req.headers.get('origin') && !origin) return J({ error: 'origin' }, 403, cors);
    const lat = parseFloat(u.searchParams.get('lat')), lon = parseFloat(u.searchParams.get('lon'));
    if (!(lat > 32.5 && lat < 39.5 && lon > 123.5 && lon < 132.5)) return J({ error: 'range' }, 400, cors);
    if (!env.KMA_KEY) return J({ error: 'no key' }, 500, cors);
    const debug = u.searchParams.get('debug') === '1';
    const given = sidoOf(u.searchParams.get('area'));
    const targets = given ? [given] : guess(lat, lon).map(s => ({ sido: s, sg: '' }));
    const g = grid(lat, lon), kt = kstParts(Date.now());
    const ck = new Request('https://cache.local/weather?g=' + g.nx + ',' + g.ny + '&t=' + targets.map(t => t.sido[1] + t.sg).join('+')), cache = caches.default;
    if (!debug) { const hit = await cache.match(ck); if (hit) return new Response(hit.body, { status: 200, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=300' }, cors) }); }
    try {
      if (debug) return J(await warnings(env, targets, true), 200, cors);
      const [now, warn] = await Promise.all([nowWeather(env, g).catch(() => null), warnings(env, targets).catch(() => ({ ok: false }))]);
      if (!now && !warn.ok) throw new Error('upstream');
      const out = {
        updated: kt.y + '-' + kt.m + '-' + kt.d, at: kt.h + ':' + pad(kt.mi), grid: g, now, source: '기상청 초단기실황·초단기예보·기상특보(공공데이터포털)',
        warn: Object.assign({}, warn, { area: targets.map(t => t.sido[0] + (t.sg ? ' ' + t.sg : '')), guess: !given })
      };
      const body = JSON.stringify(out), resp = new Response(body, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=300' } });
      ctx.waitUntil(cache.put(ck, resp.clone()));
      return new Response(body, { status: 200, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=300' }, cors) });
    } catch (e) { return J({ error: 'upstream' }, 502, cors); }
  }
};

/* 점검: node kma_worker.js --selftest */
if (typeof process !== 'undefined' && process.argv && process.argv.includes('--selftest')) {
  const bad = m => { console.error('불일치:', m); process.exit(1); };
  const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad(m + ' ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); };
  eq(grid(37.5665, 126.9780), { nx: 60, ny: 127 }, '서울 격자');
  eq(grid(35.1796, 129.0756), { nx: 98, ny: 76 }, '부산 격자');
  const mp = sidoOf('전남 목포시 상동 123'); if (!mp || mp.sido[0] !== '전라남도' || mp.sg !== '목포시') bad('지역 해석');
  if (sidoOf('전라남도 무안군').sido[1] !== '전남') bad('전체 이름 해석');
  if (guess(34.8118, 126.3917)[0][1] !== '전남') bad('가까운 시·도 어림 ' + guess(34.8118, 126.3917).map(x => x[1]));
  const sample = '○ 호우주의보 : 광주광역시, 전라남도(목포, 무안, 신안)\n○ 대설경보 : 강원특별자치도(태백, 평창)\n○ 강풍주의보 : 경기도 광주시, 서울특별시';
  const t = [{ sido: SIDO[13], sg: '목포시' }];
  const w = parseWarnings(sample, t); eq(w.map(x => x.kind + x.level + x.hit), ['호우주의보exact'], '목포 특보');
  const gj = parseWarnings(sample, [{ sido: SIDO[4], sg: '' }]); eq(gj.map(x => x.kind + x.level), ['호우주의보'], '광주광역시는 경기도 광주시와 구별');
  eq(parseWarnings(sample, [{ sido: SIDO[0], sg: '' }]).map(x => x.kind), ['강풍'], '서울');
  console.log('Worker 자체 점검 통과 (격자·지역·특보 해석)');
}
