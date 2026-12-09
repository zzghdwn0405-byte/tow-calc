/* 질문·건의 게시판 서버 — Cloudflare Worker + D1(SQLite).
   앱 「질문·건의」 화면이 글을 올리고 읽는 곳이에요. 계산서·차량번호·연락처 같은 폰 안의 자료는 여기로 오지 않아요.
   올라오는 것은 사용자가 게시판에 직접 적은 이름(선택)·분류·내용뿐이고, 올리는 즉시 모두에게 보여요.

   만들기(Cloudflare 대시보드 또는 wrangler):
     1) D1 데이터베이스 만들기  : wrangler d1 create tc-board
     2) 표 만들기               : wrangler d1 execute tc-board --remote --file=tools/board_schema.sql
     3) Worker 올리기           : 이 파일을 Worker 로 올리고, 설정 → 바인딩에서 D1 을 변수 이름 DB 로 연결
     4) 비밀값(Secret) ADMIN_KEY : 관리자 키(12자 이상, 홍주님만 아는 긴 글자). 답변·삭제에만 쓰고 앱·저장소에는 절대 넣지 않아요.
     5) 변수 ALLOW              : 요청을 받을 사이트 주소(쉼표로 구분). 예: zzghdwn0405-byte.github.io,시범사이트주소…
                                  비우면 기본값(pages.dev,github.io,localhost)이라 아무 github.io 사이트나 쓸 수 있으니 꼭 적어 주세요.
     6) 변수 IP_SALT (선택)     : 아무 긴 글자. 올린 사람의 IP 를 되돌릴 수 없게 섞는 값(도배 막기용으로 해시만 저장해요).
   앱 연결: brand.js 의 boardApi 에 이 Worker 주소(끝에 / 없이)를 넣어요. 비어 있으면 앱에 게시판 단추가 안 보여요.

   요청(모두 JSON):
     GET  /board/list?limit=10&before=글번호    →  { ok, items:[{id,name,cat,text,at,answer,answerAt}], more }   (최신이 먼저)
     POST /board/post   { name, cat, text, hp } →  { ok, item }  · 실패: { error, message, retry? }
     POST /board/stat   { c:{save,share,pdf,print:횟수}, lid } →  { ok }   (사용 횟수만 더해 둠 — 내용·금액·번호는 오지 않아요)
     관리자(헤더 x-admin-key):
     GET  /board/admin/ping                     →  { ok }            (키가 맞는지 확인)
     POST /board/admin/answer { id, answer }    →  { ok }            (answer 를 비우면 답변 지움)
     POST /board/admin/delete { id }            →  { ok }
     GET  /board/admin/stats                    →  { ok, now, ranges:{today,week,month,all}, bySite, daily, hourly, lastHour }
   점검:  node tools/test_board_worker.mjs   (진짜 SQLite 로 등록·제한·관리자 동작을 확인)               */

const CATS = ['use', 'bug', 'idea'];
const EVS = ['save', 'share', 'pdf', 'print'];   // 세는 것: 계산서 저장·스캔본 보내기·PDF·인쇄(횟수만)
const LIM = { name: 12, text: 500, min: 2, answer: 1000 };
const RATE = { gapMs: 60 * 1000, perDay: 10, perHour: 150, statHour: 300, failMax: 5, failMs: 10 * 60 * 1000 };

/* ── 글 검사 ── */
const clean = (s, keepNl) => String(s == null ? '' : s).normalize('NFC')
  .replace(keepNl ? /[\u0000-\u0009\u000B-\u001F\u007F​-‏‪-‮⁦-⁩﻿]/g : /[\u0000-\u001F\u007F​-‏‪-‮⁦-⁩﻿]/g, '')
  .replace(/\r\n?/g, '\n');
const len = s => Array.from(s).length;
const URL_RE = /(?:https?:\/\/|ftp:\/\/|www\.|:\/\/)|(?:[a-z0-9-]{2,}\.(?:com|net|org|kr|co|io|me|app|xyz|link|ly|gl|cc|tv|info|biz|shop|site|top|vip|club|online)\b)/i;
const PHONE_RE = /01[016789]\D{0,3}\d{3,4}\D{0,3}\d{4}|\+?82[\s.-]?\(?0?1[016789]\D{0,3}\d{3,4}\D{0,3}\d{4}|(?:\+?82[\s.-]?)?0\d{1,2}[\s.-]?\d{3,4}[\s.-]?\d{4}/;
const PLATE_RE = /\d{2,3}\s?[가-힣]\s?\d{4}/;
function checkText(label, s) {
  if (URL_RE.test(s)) return label + '에 인터넷 주소(링크)는 넣을 수 없어요.';
  if (PHONE_RE.test(s)) return '전화번호는 빼고 적어 주세요.';
  if (PLATE_RE.test(s)) return '차량 번호판은 빼고 적어 주세요.';
  return '';
}
function validate(b) {
  b = b || {};
  const cat = String(b.cat || '');
  if (!CATS.includes(cat)) return { error: 'bad', message: '어떤 이야기인지 하나 골라 주세요.' };
  let name = clean(b.name).replace(/\s+/g, ' ').trim();
  if (len(name) > LIM.name) return { error: 'bad', message: '이름은 ' + LIM.name + '자까지 적을 수 있어요.' };
  let text = clean(b.text, true).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (len(text) < LIM.min) return { error: 'bad', message: '내용을 적어 주세요.' };
  if (len(text) > LIM.text) return { error: 'bad', message: '내용은 ' + LIM.text + '자까지 적을 수 있어요.' };
  const m = (name && checkText('이름', name)) || checkText('내용', text);
  if (m) return { error: 'bad', message: m };
  return { ok: true, name, cat, text };
}

/* ── 공통 ── */
const J = (o, st, h) => new Response(JSON.stringify(o), { status: st || 200, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, h || {}) });
function allowed(env, origin) {
  if (!origin) return '';
  const list = String((env && env.ALLOW) || 'pages.dev,github.io,localhost').split(',').map(s => s.trim()).filter(Boolean);
  try { const h = new URL(origin).hostname; return list.some(a => h === a || h.endsWith('.' + a)) ? origin : ''; } catch (e) { return ''; }
}
async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
}
function same(a, b) {   // 길이가 달라도 같은 시간이 걸리게 비교
  const x = new TextEncoder().encode(String(a)), y = new TextEncoder().encode(String(b));
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0);
  return d === 0;
}
const toItem = r => ({ id: r.id, name: r.name || '', cat: r.cat, text: r.text, at: r.at, answer: r.answer || '', answerAt: r.answer_at || 0 });
async function body(req) { try { const t = await req.text(); if (t.length > 8000) return null; return JSON.parse(t || '{}'); } catch (e) { return null; } }


/* ── 사용 횟수(통계) — 횟수만 세요. 금액·이름·번호·사진은 받지도 저장하지도 않아요 ── */
const kst = ms => new Date(ms + 9 * 3600000).toISOString().slice(0, 13).replace('T', ' ');   // 'YYYY-MM-DD HH' (한국 시간)
const siteOf = (origin, lid) => {
  let h = ''; try { h = new URL(origin).hostname; } catch (e) {}
  const l = String(lid == null ? '' : lid).replace(/[^0-9A-Za-z가-힣_-]/g, '').slice(0, 16);
  return (h + (l ? ':' + l : '')).slice(0, 60);
};
function statCounts(c) {
  const out = {}; let sum = 0;
  if (!c || typeof c !== 'object') return null;
  for (const k of EVS) { const n = Math.floor(Number(c[k])); if (n > 0) { out[k] = Math.min(n, 50); sum += out[k]; } }
  return sum ? { out, sum } : null;
}
async function statRanges(DB, now) {
  const t = kst(now), day = t.slice(0, 10), d7 = kst(now - 6 * 86400000).slice(0, 10), mon = t.slice(0, 7);
  const sum = async from => { const o = {}; for (const e of EVS) o[e] = 0; const r = await DB.prepare('SELECT ev, SUM(n) AS n FROM stats WHERE ts >= ? GROUP BY ev').bind(from).all(); (r.results || []).forEach(x => { if (x.ev in o) o[x.ev] = x.n; }); return o; };
  return { today: await sum(day), week: await sum(d7), month: await sum(mon), all: await sum('') };
}

/* ── 관리자 ── */
async function adminOk(req, env, ip) {
  if (!env.ADMIN_KEY || String(env.ADMIN_KEY).length < 12) return { st: 500, error: 'no key' };
  const now = Date.now();
  const f = await env.DB.prepare('SELECT n, t FROM fails WHERE ip = ?').bind(ip).first();
  if (f && f.n >= RATE.failMax && now - f.t < RATE.failMs) return { st: 429, error: 'locked', retry: Math.ceil((RATE.failMs - (now - f.t)) / 1000) };
  const k = req.headers.get('x-admin-key') || '';
  if (k && same(k, env.ADMIN_KEY)) { if (f) await env.DB.prepare('DELETE FROM fails WHERE ip = ?').bind(ip).run(); return { ok: true }; }
  const n = f && now - f.t < RATE.failMs ? f.n + 1 : 1;
  await env.DB.prepare('INSERT INTO fails (ip, n, t) VALUES (?, ?, ?) ON CONFLICT(ip) DO UPDATE SET n = excluded.n, t = excluded.t').bind(ip, n, now).run();
  return { st: 401, error: 'key' };
}

export default {
  async fetch(req, env) {
    const originH = req.headers.get('origin'), origin = allowed(env, originH);
    const cors = origin ? { 'access-control-allow-origin': origin, 'vary': 'origin' } : { 'vary': 'origin' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: Object.assign({ 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type, x-admin-key', 'access-control-max-age': '86400' }, cors) });
    const u = new URL(req.url), path = u.pathname.replace(/\/+$/, '');
    if (!path.startsWith('/board/')) return J({ ok: true, hint: '/board/list' }, 200, cors);
    if (originH && !origin) return J({ error: 'origin' }, 403, cors);
    if (!env.DB) return J({ error: 'no db' }, 500, cors);
    const ip = await sha((req.headers.get('cf-connecting-ip') || 'x') + '|' + (env.IP_SALT || 'tc-board'));
    const now = Date.now();
    try {
      if (req.method === 'GET' && path === '/board/list') {
        const lim = Math.min(30, Math.max(1, parseInt(u.searchParams.get('limit'), 10) || 10)), before = parseInt(u.searchParams.get('before'), 10) || 0;
        const r = await env.DB.prepare('SELECT id, name, cat, text, at, answer, answer_at FROM posts WHERE (? = 0 OR id < ?) ORDER BY id DESC LIMIT ?').bind(before, before, lim + 1).all();
        const rows = r.results || [];
        return J({ ok: true, items: rows.slice(0, lim).map(toItem), more: rows.length > lim }, 200, cors);
      }
      if (req.method === 'POST' && path === '/board/post') {
        if (!origin) return J({ error: 'origin' }, 403, cors);   // 글쓰기는 허용된 사이트에서만
        const b = await body(req); if (!b) return J({ error: 'bad', message: '내용을 읽지 못했어요.' }, 400, cors);
        if (b.hp) return J({ ok: true, item: null }, 200, cors);   // 숨은 칸이 채워져 있으면 자동 프로그램 — 저장하지 않고 성공처럼 답한다
        const v = validate(b); if (!v.ok) return J(v, 400, cors);
        const last = await env.DB.prepare('SELECT MAX(at) AS t FROM posts WHERE ip = ?').bind(ip).first();
        if (last && last.t && now - last.t < RATE.gapMs) { const s = Math.ceil((RATE.gapMs - (now - last.t)) / 1000); return J({ error: 'rate', message: '방금 올리셨어요. ' + s + '초 뒤에 다시 올려 주세요.', retry: s }, 429, cors); }
        const day = await env.DB.prepare('SELECT COUNT(*) AS n FROM posts WHERE ip = ? AND at > ?').bind(ip, now - 86400000).first();
        if (day && day.n >= RATE.perDay) return J({ error: 'rate', message: '오늘은 더 올릴 수 없어요. 내일 다시 올려 주세요.', retry: 3600 }, 429, cors);
        const hour = await env.DB.prepare('SELECT COUNT(*) AS n FROM posts WHERE at > ?').bind(now - 3600000).first();
        if (hour && hour.n >= RATE.perHour) return J({ error: 'busy', message: '지금 글이 몰려 있어요. 잠시 뒤에 다시 올려 주세요.', retry: 600 }, 429, cors);
        const dup = await env.DB.prepare('SELECT id FROM posts WHERE text = ? AND at > ? LIMIT 1').bind(v.text, now - 86400000).first();
        if (dup) return J({ error: 'dup', message: '같은 내용이 이미 올라와 있어요.' }, 409, cors);
        const row = await env.DB.prepare('INSERT INTO posts (name, cat, text, at, ip) VALUES (?, ?, ?, ?, ?) RETURNING id, name, cat, text, at, answer, answer_at').bind(v.name, v.cat, v.text, now, ip).first();
        return J({ ok: true, item: toItem(row) }, 200, cors);
      }
      if (req.method === 'POST' && path === '/board/stat') {
        if (!origin) return J({ error: 'origin' }, 403, cors);   // 허용된 사이트에서 온 것만 센다
        const b = await body(req), c = b && statCounts(b.c);
        if (!c) return J({ error: 'bad' }, 400, cors);
        const hr = kst(now), lim = await env.DB.prepare('INSERT INTO statlim (ip, h, n) VALUES (?, ?, ?) ON CONFLICT(ip, h) DO UPDATE SET n = n + excluded.n RETURNING n').bind(ip, hr, c.sum).first();
        if (lim && lim.n > RATE.statHour) return J({ ok: true }, 200, cors);   // 한 곳에서 너무 많이 보내면 조용히 무시(사용자에겐 영향 없음)
        const site = siteOf(origin, b.lid);
        for (const e of Object.keys(c.out)) await env.DB.prepare('INSERT INTO stats (ts, site, ev, n) VALUES (?, ?, ?, ?) ON CONFLICT(ts, site, ev) DO UPDATE SET n = n + excluded.n').bind(hr, site, e, c.out[e]).run();
        if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM statlim WHERE h < ?').bind(kst(now - 2 * 3600000)).run();
        return J({ ok: true }, 200, cors);
      }
      if (path.startsWith('/board/admin/')) {
        const a = await adminOk(req, env, ip);
        if (!a.ok) return J({ error: a.error, retry: a.retry }, a.st, cors);
        if (req.method === 'GET' && path === '/board/admin/ping') return J({ ok: true }, 200, cors);
        if (req.method === 'GET' && path === '/board/admin/stats') {
          const DB = env.DB, t = kst(now), day = t.slice(0, 10);
          const ranges = await statRanges(DB, now);
          const bs = await DB.prepare('SELECT site, ev, SUM(n) AS n, SUM(CASE WHEN ts >= ? THEN n ELSE 0 END) AS today FROM stats GROUP BY site, ev').bind(day).all();
          const bySite = {}; (bs.results || []).forEach(x => { const o = bySite[x.site] || (bySite[x.site] = { all: {}, today: {} }); o.all[x.ev] = x.n; o.today[x.ev] = x.today; });
          const dr = await DB.prepare('SELECT substr(ts, 1, 10) AS d, ev, SUM(n) AS n FROM stats WHERE ts >= ? GROUP BY d, ev ORDER BY d').bind(kst(now - 13 * 86400000).slice(0, 10)).all();
          const daily = {}; (dr.results || []).forEach(x => { (daily[x.d] || (daily[x.d] = {}))[x.ev] = x.n; });
          const hr = await DB.prepare('SELECT substr(ts, 12, 2) AS h, ev, SUM(n) AS n FROM stats WHERE ts >= ? GROUP BY h, ev ORDER BY h').bind(day).all();
          const hourly = {}; (hr.results || []).forEach(x => { (hourly[x.h] || (hourly[x.h] = {}))[x.ev] = x.n; });
          const lh = await DB.prepare('SELECT COALESCE(SUM(n), 0) AS n FROM stats WHERE ts >= ?').bind(kst(now - 3600000)).first();
          return J({ ok: true, now: t, ranges, bySite, daily, hourly, lastHour: (lh && lh.n) || 0 }, 200, cors);
        }
        if (req.method === 'POST' && (path === '/board/admin/answer' || path === '/board/admin/delete')) {
          const b = await body(req), id = b && parseInt(b.id, 10);
          if (!id) return J({ error: 'bad', message: '글 번호가 없어요.' }, 400, cors);
          if (path === '/board/admin/delete') {
            const r = await env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(id).run();
            return J({ ok: true, changes: (r.meta && r.meta.changes) || 0 }, 200, cors);
          }
          const ans = clean(b.answer, true).replace(/\n{3,}/g, '\n\n').trim();
          if (len(ans) > LIM.answer) return J({ error: 'bad', message: '답변은 ' + LIM.answer + '자까지 적을 수 있어요.' }, 400, cors);
          const r = await env.DB.prepare('UPDATE posts SET answer = ?, answer_at = ? WHERE id = ?').bind(ans, ans ? now : null, id).run();
          return J({ ok: true, changes: (r.meta && r.meta.changes) || 0 }, 200, cors);
        }
      }
      return J({ error: 'not found' }, 404, cors);
    } catch (e) { return J({ error: 'server' }, 500, cors); }
  }
};
export { validate, clean };
