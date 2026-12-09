/* 게시판 Worker 점검 — 진짜 SQLite(node:sqlite)로 등록·제한·관리자 동작을 확인한다.  node tools/test_board_worker.mjs */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker, { validate } from './board_worker.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.error('실패:', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' → ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b));

const db = new DatabaseSync(':memory:'); db.exec(readFileSync(new URL('./board_schema.sql', import.meta.url), 'utf8'));
const DB = { prepare(sql) { let a = []; const o = { bind(...x) { a = x; return o; },
  async run() { const r = db.prepare(sql).run(...a); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } }; },
  async first() { return db.prepare(sql).get(...a) || null; }, async all() { return { results: db.prepare(sql).all(...a) }; } }; return o; } };
const env = { DB, ADMIN_KEY: 'test-admin-key-1234', ALLOW: 'good.example,localhost', IP_SALT: 's' };
const O = 'https://good.example';
let ipn = 1;
const call = async (method, path, o = {}) => {
  const h = { 'cf-connecting-ip': o.ip || '1.1.1.' + ipn };
  if (o.origin !== null) h.origin = o.origin || O;
  if (o.key) h['x-admin-key'] = o.key;
  const r = await worker.fetch(new Request('https://w.test' + path, { method, headers: h, body: o.body ? JSON.stringify(o.body) : undefined }), env);
  return { st: r.status, j: await r.json(), h: r.headers };
};
const post = (b, o) => call('POST', '/board/post', Object.assign({ body: b }, o));
const good = { name: '목포 홍기사', cat: 'use', text: '스캔본은 어디로 가나요?' };

// ── 글 검사
eq(validate(good).ok, true, '정상 글');
eq(validate(Object.assign({}, good, { cat: 'x' })).error, 'bad', '분류 없음');
eq(validate(Object.assign({}, good, { text: ' ' })).error, 'bad', '빈 내용');
eq(validate(Object.assign({}, good, { text: 'a'.repeat(501) })).error, 'bad', '501자');
eq(validate(Object.assign({}, good, { text: 'a'.repeat(500) })).ok, true, '500자 허용');
eq(validate(Object.assign({}, good, { name: '가'.repeat(13) })).error, 'bad', '이름 13자');
for (const t of ['여기 보세요 http://a.b', 'www.test 보세요', 'kakao.com 에서', 'bit.ly/abc', 'HTTPS://X'])
  ok(/인터넷 주소/.test(validate(Object.assign({}, good, { text: t })).message || ''), '링크 차단: ' + t);
for (const t of ['010-1234-5678로 연락', '01012345678', '010 1234 5678', '010.1234.5678', '061-123-4567', '+82 10-1234-5678'])
  ok(/전화번호/.test(validate(Object.assign({}, good, { text: t })).message || ''), '전화번호 차단: ' + t);
ok(/번호판/.test(validate(Object.assign({}, good, { text: '12가3456 차량인데' })).message || ''), '번호판 차단');
ok(/번호판/.test(validate(Object.assign({}, good, { text: '123 나 4567' })).message || ''), '번호판 차단(띄어쓰기)');
for (const t of ['2026-12-09 15:00에 했어요', '요금 154,400원이 나와요', '12월 9일 야간 20시 이후 할증', '30% 가산이 맞나요? 1구간 42km'])
  eq(validate(Object.assign({}, good, { text: t })).ok, true, '오탐 없음: ' + t);
eq(validate(Object.assign({}, good, { name: '010-1111-2222' })).error, 'bad', '이름에 전화번호');
eq(validate(Object.assign({}, good, { text: 'a‮b\u0000c\n\n\n\nd' })).text, 'abc\n\nd', '제어문자·빈 줄 정리');

// ── 목록·등록
let r = await call('GET', '/board/list'); eq([r.st, r.j.items.length, r.j.more], [200, 0, false], '빈 목록');
eq(r.h.get('cache-control'), 'no-store', '목록은 저장하지 않음');
r = await post(good); eq([r.st, r.j.ok, r.j.item.text, r.j.item.answer], [200, true, good.text, ''], '글 올리기');
const id1 = r.j.item.id;
r = await post(Object.assign({}, good, { text: '또 다른 질문입니다' })); eq([r.st, r.j.error], [429, 'rate'], '1분 안에 또 올리면 막힘');
ok(r.j.retry > 0 && r.j.retry <= 60, '다시 시도 초');
ipn++; r = await post(good); eq([r.st, r.j.error], [409, 'dup'], '같은 내용 반복 막힘');
r = await post(Object.assign({}, good, { text: '답변이 달릴 질문' })); eq(r.st, 200, '다른 IP 의 다른 글');
const id2 = r.j.item.id;
r = await call('GET', '/board/list?limit=1'); eq([r.j.items.length, r.j.items[0].id, r.j.more], [1, id2, true], '최신이 먼저·더 있음');
r = await call('GET', '/board/list?limit=1&before=' + id2); eq([r.j.items[0].id, r.j.more], [id1, false], '이전 쪽');
ok(!('ip' in r.j.items[0]), 'IP 는 밖으로 안 나감');

// ── 도배·방어
ipn++; r = await post(Object.assign({}, good, { text: '숨은 칸', hp: 'x' })); eq([r.st, r.j.ok, r.j.item], [200, true, null], '숨은 칸은 저장 안 함');
r = await call('GET', '/board/list'); eq(r.j.items.length, 2, '숨은 칸 글이 안 늘어남');
r = await post(Object.assign({}, good, { text: '다른 사이트에서' }), { origin: 'https://evil.example' }); eq([r.st, r.j.error], [403, 'origin'], '허용 안 된 사이트');
r = await post(Object.assign({}, good, { text: '출처 없음' }), { origin: null }); eq(r.st, 403, '출처 없는 글쓰기 막힘');
r = await call('GET', '/board/list', { origin: 'https://evil.example' }); eq(r.st, 403, '허용 안 된 사이트의 읽기도 막힘');
ok(!r.h.get('access-control-allow-origin'), 'CORS 허용 헤더 없음');
r = await call('GET', '/board/list'); eq(r.h.get('access-control-allow-origin'), O, 'CORS 허용');
// 하루 10건 한도
ipn = 50; let blocked = 0;
for (let i = 0; i < 12; i++) { db.exec("UPDATE posts SET at = at - 61000 WHERE ip != ''"); r = await post(Object.assign({}, good, { text: '하루 한도 시험 ' + i })); if (r.st === 429) blocked++; }
eq(blocked, 2, '하루 10건 넘으면 막힘');

// ── 관리자
r = await call('GET', '/board/admin/ping'); eq([r.st, r.j.error], [401, 'key'], '키 없음');
r = await call('GET', '/board/admin/ping', { key: 'test-admin-key-1234' }); eq([r.st, r.j.ok], [200, true], '키 맞음');
r = await call('POST', '/board/admin/answer', { key: 'test-admin-key-1234', body: { id: id1, answer: '공유창으로 넘어가요.' } }); eq([r.st, r.j.changes], [200, 1], '답변 등록');
r = await call('GET', '/board/list?limit=30'); const it = r.j.items.find(x => x.id === id1); eq(it.answer, '공유창으로 넘어가요.', '답변이 목록에 보임'); ok(it.answerAt > 0, '답변 시각');
r = await call('POST', '/board/admin/answer', { key: 'test-admin-key-1234', body: { id: id1, answer: '' } }); eq(r.j.changes, 1, '답변 지움');
r = await call('GET', '/board/list?limit=30'); eq(r.j.items.find(x => x.id === id1).answer, '', '다시 확인중');
r = await call('POST', '/board/admin/answer', { key: 'wrong', body: { id: id1, answer: '해킹' } }); eq(r.st, 401, '틀린 키로 답변 불가');
r = await call('POST', '/board/admin/delete', { key: 'test-admin-key-1234', body: { id: id1 } }); eq([r.st, r.j.changes], [200, 1], '글 삭제');
r = await call('GET', '/board/list?limit=30'); ok(!r.j.items.find(x => x.id === id1), '삭제된 글 안 보임');
r = await call('POST', '/board/admin/delete', { key: 'test-admin-key-1234', body: {} }); eq(r.st, 400, '글 번호 없음');
r = await call('POST', '/board/admin/answer', { key: 'test-admin-key-1234', body: { id: id2, answer: 'a'.repeat(1001) } }); eq(r.st, 400, '답변 1001자');
// 관리자 키 맞히기 시도 잠금
ipn = 90; for (let i = 0; i < 5; i++) await call('GET', '/board/admin/ping', { key: 'guess' + i });
r = await call('GET', '/board/admin/ping', { key: 'test-admin-key-1234' }); eq([r.st, r.j.error], [429, 'locked'], '5번 틀리면 맞는 키도 잠시 막힘');
const noKey = await worker.fetch(new Request('https://w.test/board/admin/ping', { headers: { origin: O, 'cf-connecting-ip': '9.9.9.9', 'x-admin-key': 'x' } }), Object.assign({}, env, { ADMIN_KEY: 'short' }));
eq(noKey.status, 500, '관리자 키가 짧으면 관리 기능 꺼짐');
r = await call('GET', '/board/nothing'); eq(r.st, 404, '없는 주소');
const opt = await worker.fetch(new Request('https://w.test/board/post', { method: 'OPTIONS', headers: { origin: O } }), env);
eq([opt.status, opt.headers.get('access-control-allow-methods')], [204, 'GET, POST'], 'OPTIONS');


// ── 사용 횟수(통계)
const K = 'test-admin-key-1234';
ipn = 200;
r = await call('POST', '/board/stat', { body: { c: { save: 1, share: 2 }, lid: 'A-01' } }); eq([r.st, r.j.ok], [200, true], '횟수 보내기');
r = await call('POST', '/board/stat', { body: { c: { print: 1, pdf: 1, evil: 9, save: -3 } } }); eq([r.st, r.j.ok], [200, true], '모르는 항목·음수는 무시하고 받음');
r = await call('POST', '/board/stat', { body: { c: { evil: 5 } } }); eq([r.st, r.j.error], [400, 'bad'], '셀 것이 없으면 거절');
r = await call('POST', '/board/stat', { body: { c: { save: 1 } }, origin: 'https://evil.example' }); eq(r.st, 403, '허용 안 된 사이트');
r = await call('POST', '/board/stat', { body: { c: { save: 1 } }, origin: null }); eq(r.st, 403, 'Origin 없음');
r = await call('POST', '/board/stat', { body: { c: { save: 999 } } }); eq(r.j.ok, true, '큰 숫자는 50으로 줄여 받음');
r = await call('GET', '/board/admin/stats'); eq(r.st, 401, '키 없이 통계 못 봄');
r = await call('GET', '/board/admin/stats', { key: K });
eq([r.st, r.j.ok], [200, true], '통계 조회');
eq(r.j.ranges.all, { save: 51, share: 2, pdf: 1, print: 1 }, '전체 합계(저장 1+50)');
eq(r.j.ranges.today, r.j.ranges.all, '오늘 합계');
eq(Object.keys(r.j.bySite).sort(), ['good.example', 'good.example:A-01'], '사이트별 구분(사용 번호 포함)');
eq(r.j.bySite['good.example:A-01'].all, { save: 1, share: 2 }, '사이트별 횟수');
eq(r.j.lastHour, 55, '최근 1시간');
ok(Object.keys(r.j.daily).length === 1 && Object.keys(r.j.hourly).length === 1, '일별·시간별 묶음');
ok(/^\d{4}-\d\d-\d\d \d\d$/.test(r.j.now), '한국 시간 표기');
const dump = JSON.stringify(db.prepare('SELECT * FROM stats').all()) + JSON.stringify(db.prepare('SELECT * FROM statlim').all());
ok(!/1\.1\.1\./.test(dump), '통계에 IP 원문 없음');
// 옛 시간대 합산(기간 구분)
db.prepare("INSERT INTO stats VALUES ('2020-01-01 10','old.example','print',7)").run();
r = await call('GET', '/board/admin/stats', { key: K });
eq([r.j.ranges.all.print, r.j.ranges.today.print, r.j.ranges.month.print], [8, 1, 1], '오래된 횟수는 전체에만');
// 한 곳에서 시간당 300 넘게 보내기
ipn = 300; let acc = 0; for (let i = 0; i < 10; i++) { await call('POST', '/board/stat', { body: { c: { save: 50, share: 50 } } }); }
r = await call('GET', '/board/admin/stats', { key: K });
eq(r.j.ranges.all.save + r.j.ranges.all.share, 51 + 2 + 300, '한 곳에서 시간당 300까지만 셈');
ipn = 301; r = await call('POST', '/board/stat', { body: { c: { save: 1 }, lid: '<script>한글ok;!!' } });
r = await call('GET', '/board/admin/stats', { key: K });
ok(Object.keys(r.j.bySite).includes('good.example:script한글ok'), '사용 번호는 글자만 남김');

console.log(fail ? '게시판 Worker 점검 — 통과 ' + pass + ' / 실패 ' + fail : '게시판 Worker 점검 — 통과 ' + pass + ' / 실패 0');
process.exit(fail ? 1 : 0);
