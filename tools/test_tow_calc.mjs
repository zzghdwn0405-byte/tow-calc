/* 견인비 계산기(tow-calc/fee.js) 계산 검증 — 손으로 계산한 값과 표 구조를 대조한다.
   실행: node tools/test_tow_calc.mjs   (하나라도 틀리면 종료 코드 1) */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const F = require('../fee.js');

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log(`X  ${name}\n     얻은 값 ${JSON.stringify(got)}\n     기대 값 ${JSON.stringify(want)}`); }
};
const total = inp => F.calc(inp).total;
const lineOf = (r, key) => (r.lines.find(l => l.key === key) || {}).amount;

/* ── 화면·코드 버전 일치(옛 화면 자동 해제가 이 값을 본다) ── */
import fs from 'node:fs';
{ const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8'), app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8'), sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const hv = (html.match(/name="app-ver" content="([^"]+)"/) || [])[1], av = (app.match(/APP_VERSION = '([^']+)'/) || [])[1], cv = (sw.match(/const CACHE = 'tow-calc-([^']+)'/) || [])[1];
  eq('index.html app-ver = APP_VERSION', hv, av);
  eq('sw.js CACHE 가 버전으로 시작', !!cv && cv.indexOf(av) === 0, true); }

/* ── 표 구조 ── */
eq('거리 행 수(10~100, 5km 단위 = 19행)', F.FARE_ROWS.length, 19);
eq('거리 행 순서', F.FARE_ROWS.map(r => r[0]), Array.from({ length: 19 }, (_, i) => 10 + i * 5));
F.FARE_ROWS.forEach(([km, v], i) => {
  eq(`${km}km 칸 수`, v.length, 5);
  eq(`${km}km 톤급이 커질수록 운임 증가`, v.every((x, j) => j === 0 || x > v[j - 1]), true);
  if (i) eq(`${km}km 는 앞 구간보다 비쌈`, v.every((x, j) => x > F.FARE_ROWS[i - 1][1][j]), true);
});
eq('운임은 모두 100원 단위', F.FARE_ROWS.every(r => r[1].every(x => x % 100 === 0)), true);
eq('100km 초과 가산(5개)', F.OVER_PER_10KM, [23500, 33500, 39200, 50000, 61500]);
/* 표의 모서리·가운데 값 (이미지와 OCR 로 따로 대조한 값) */
eq('1구간 10km', F.fareOf(1, 10), 72200);
eq('5구간 10km', F.fareOf(5, 10), 174500);
eq('3구간 55km', F.fareOf(3, 55), 311500);
eq('1구간 85km', F.fareOf(1, 85), 245000);
eq('4구간 100km', F.fareOf(4, 100), 604200);
eq('5구간 100km', F.fareOf(5, 100), 728200);
eq('윈치 = 구난장비사용료의 40% (100원 단위 반올림)', F.EXTRA.crane.map(x => F.round100(x * 0.4)), F.EXTRA.winch);

/* ── 거리 구간 ── */
eq('0km 는 계산 안 함', F.fareOf(1, 0), null);
eq('음수', F.fareOf(1, -3), null);
eq('1km → 10km 구간', F.fareOf(2, 1), 100300);
eq('10km 정확히', F.fareOf(2, 10), 100300);
eq('10.1km → 15km 구간', F.fareOf(2, 10.1), 117000);
eq('15km 정확히', F.fareOf(2, 15), 117000);
eq('99km → 100km 구간', F.fareOf(1, 99), 277800);
eq('100km 정확히', F.fareOf(1, 100), 277800);
eq('100.1km → 100km + 1번', F.fareOf(1, 100.1), 277800 + 23500);
eq('110km → 1번', F.fareOf(2, 110), 401500 + 33500);
eq('110.1km → 2번', F.fareOf(2, 110.1), 401500 + 2 * 33500);
eq('250km → 15번', F.fareOf(5, 250), 728200 + 15 * 61500);
eq('반올림 4사5입 50150→50200', F.round100(50150), 50200);
eq('반올림 4사5입 50149→50100', F.round100(50149), 50100);

/* ── 장면별 합계 (손계산) ── */
eq('A 승용 30km 견인만', total({ passenger: true, km: 30 }), 119100);
eq('A2 승용은 톤급 값이 와도 1구간', total({ passenger: true, tier: 5, km: 30 }), 119100);
eq('B 3구간 25km·하체·안전·구난장비6h·야간·기상·통행료5000',
  total({ tier: 3, km: 25, lower: true, safety: true, crane: true, craneHours: 6, surcharge: { night: true, weather: true }, toll: 5000 }),
  191500 + 66100 + 15000 + 374400 + 2 * 93600 + 2 * 81800 + 5000);
{
  const r = F.calc({ tier: 3, km: 25, lower: true, safety: true, crane: true, surcharge: { night: true } });
  eq('할증 대상은 운임+하체+안전만(구난장비 제외)', lineOf(r, 's_night'), F.round100((191500 + 66100 + 15000) * 0.3));
}
{
  const r = F.calc({ tier: 2, km: 40, dolly: true, winch: true, surcharge: { highway: true } });
  eq('돌리·윈치는 할증 기준에서 제외', lineOf(r, 's_highway'), F.round100(200700 * 0.1));
  eq('윈치는 구난장비 없이도 계산', lineOf(r, 'winch'), 97400);
}
eq('C 위험물과 12톤 만재는 중복 가산 안 함(위험물만)',
  total({ tier: 5, km: 10, surcharge: { hazmat: true, full12: true } }), 174500 + 174500);
eq('C2 12톤 만재만', total({ tier: 5, km: 10, surcharge: { full12: true } }), 174500 + F.round100(174500 * 0.3));
eq('C3 화약류 200%', total({ tier: 4, km: 10, surcharge: { explo: true } }), 154400 + 2 * 154400);
eq('C4 방사선 300%', total({ tier: 1, km: 10, surcharge: { radio: true } }), 72200 + 3 * 72200);
eq('C5 할증은 합산(복리 아님): 야간+기상+고속도로 = 70%', total({ tier: 2, km: 10, surcharge: { night: true, weather: true, highway: true } }),
  100300 + F.round100(100300 * .3) * 2 + F.round100(100300 * .1));
eq('D 승용 구난장비 8시간은 초과 청구 없음', total({ passenger: true, km: 10, crane: true, craneHours: 8 }), 72200 + 163200);
eq('D2 화물 구난장비 8시간은 4시간 초과', total({ tier: 1, km: 10, crane: true, craneHours: 8 }), 72200 + 163200 + 4 * 40800);
eq('D3 구난장비 4시간은 초과 없음', total({ tier: 2, km: 10, crane: true, craneHours: 4 }), 100300 + 243600);
eq('D4 화학물질 가산은 구난장비 켠 경우만', total({ tier: 1, km: 10, chem: true }), 72200);
eq('D5 화학물질 가산 30%', total({ tier: 1, km: 10, crane: true, chem: true }), 72200 + 163200 + F.round100(163200 * .3));
eq('E 보관 3일', total({ tier: 3, km: 10, storage: true, storageDays: 3 }), 128000 + 3 * 69400);
eq('E2 보관료 상한 500,000원', total({ tier: 5, km: 10, storage: true, storageDays: 5 }), 174500 + 500000);
eq('F 회차 1구간', total({ passenger: true, mode: 'return' }), 36800 + 36100);
eq('F2 회차 2구간(50150→50200)', total({ tier: 2, mode: 'return' }), 47700 + 50200);
eq('F3 회차는 거리·할증 무시', total({ tier: 3, mode: 'return', km: 80, surcharge: { night: true }, crane: true }), 66100 + 64000);
eq('F4 회차 5구간', total({ tier: 5, mode: 'return' }), 104000 + 87300);
eq('G 불꽃신호기 +15,000(할증 기준 제외)', total({ tier: 1, km: 10, flare: true, surcharge: { night: true } }), 72200 + 15000 + F.round100(72200 * .3));
eq('H 실비는 할증 제외·그대로 더함', total({ tier: 1, km: 10, ferry: 12000, toll: 3400, other: 1000, surcharge: { night: true } }), 72200 + F.round100(72200 * .3) + 12000 + 3400 + 1000);
eq('I 거리 없으면 실비만', total({ tier: 1, toll: 3000 }), 3000);
eq('I2 거리 없으면 need 안내', F.calc({ tier: 1 }).need, '거리를 입력하세요');
eq('J 잘못된 톤급은 범위로 보정', F.calc({ tier: 9, km: 10 }).tier, 5);

/* ── 윈치·구난장비 중복 / 복수 렉카 투입 (요금표 적용기준 다-(5)) ── */
const CR = F.EXTRA.crane, WN = F.EXTRA.winch;
eq('K 승용은 크레인+윈치 동시 청구 불가(윈치 줄 제외)', lineOf(F.calc({ passenger: true, km: 10, crane: true, winch: true }), 'winch'), undefined);
eq('K2 1구간 화물도 동시 청구 불가', lineOf(F.calc({ tier: 1, km: 10, crane: true, winch: true }), 'winch'), undefined);
eq('K3 2구간 이상은 크레인+윈치 각각 청구', total({ tier: 2, km: 10, crane: true, winch: true }), 100300 + CR[1] + WN[1]);
eq('K4 승용 윈치만은 청구', total({ passenger: true, km: 10, winch: true }), 72200 + WN[0]);
const mu = (o) => Object.assign({ on: true, n: 1, rigs: ['crane', 'crane', 'crane'], reason: 'narrow', reasonText: '' }, o);
eq('L 복수 렉카: 추가 렉카 1대(크레인) 금액', total({ tier: 3, km: 10, crane: true, multi: mu({}) }), 128000 + CR[2] + CR[2]);
eq('L2 복수 렉카: 추가 렉카 윈치만은 40% 구간 금액', total({ tier: 3, km: 10, crane: true, multi: mu({ rigs: ['winch'] }) }), 128000 + CR[2] + WN[2]);
eq('L3 복수 렉카: 추가 2대(윈치, 크레인)', total({ tier: 3, km: 10, multi: mu({ n: 2, rigs: ['winch', 'crane'], reason: 'fall' }) }), 128000 + WN[2] + CR[2]);
eq('L4 복수 렉카: 사유 없으면 금액 안 들어감', total({ tier: 3, km: 10, crane: true, multi: mu({ reason: '' }) }), 128000 + CR[2]);
eq('L5 「그 밖에」는 내용이 없으면 안 들어감', total({ tier: 3, km: 10, crane: true, multi: mu({ reason: 'other', reasonText: '  ' }) }), 128000 + CR[2]);
eq('L6 「그 밖에」 내용이 있으면 들어가고 줄에 사유 표시', (F.calc({ tier: 3, km: 10, multi: mu({ reason: 'other', reasonText: '갯벌 인양' }) }).lines.find(l => l.key === 'xcrane1') || {}).sub.includes('갯벌 인양'), true);
eq('L7 복수 렉카를 꺼 두면 영향 없음', total({ tier: 3, km: 10, crane: true, multi: mu({ on: false }) }), 128000 + CR[2]);
eq('L8 복수 렉카는 할증 기준에 안 들어감', total({ tier: 3, km: 10, surcharge: { night: true }, multi: mu({}) }), 128000 + F.round100(128000 * .3) + CR[2]);
eq('L9 사유 안내 문구가 notes 에 항상 들어감', F.calc({ tier: 3, km: 10, multi: mu({}) }).notes.some(n => n.includes('부당청구')), true);
eq('L10 승용도 복수 렉카 가능(1구간 금액)', total({ passenger: true, km: 10, multi: mu({}) }), 72200 + CR[0]);
eq('L11 회차(견인 안 함)에서는 복수 렉카 무시', total({ tier: 3, mode: 'return', multi: mu({}) }), total({ tier: 3, mode: 'return' }));

console.log(`견인비 계산기 검증 — 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
