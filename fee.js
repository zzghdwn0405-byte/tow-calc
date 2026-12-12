/* 구난형 특수자동차 운임·요금 계산 — 국토교통부 신고·수리 요금표(2020. 10. 1. 시행) 기준
   · 이 파일은 표의 숫자와 계산 규칙만 담는다(화면 코드 없음). 브라우저(window.TowFee)와 Node 테스트 양쪽에서 쓴다.
   · 금액은 부가가치세 포함, 단수는 100원 단위(10원 단위 4사5입).
   · 표에 적힌 값만 쓴다. 표에 없는 상황은 계산에 넣지 않고 notes 로 알린다. */
(function (root) {
  'use strict';

  const TIERS = [
    { id: 1, name: '1구간', range: '2.5톤 미만' },
    { id: 2, name: '2구간', range: '2.5~4톤' },
    { id: 3, name: '3구간', range: '4~8톤' },
    { id: 4, name: '4구간', range: '8~12톤' },
    { id: 5, name: '5구간', range: '12톤 이상' }
  ];

  /* ① 톤급별·거리대별 견인운임 — [까지(km), 1구간..5구간] */
  const FARE_ROWS = [
    [10,  [72200, 100300, 128000, 154400, 174500]],
    [15,  [84000, 117000, 154600, 188300, 216200]],
    [20,  [95600, 133800, 171300, 209600, 242500]],
    [25,  [107400, 150500, 191500, 235300, 274100]],
    [30,  [119100, 167200, 211600, 261000, 305700]],
    [35,  [130900, 184000, 228700, 282800, 332600]],
    [40,  [142700, 200700, 250000, 310000, 366000]],
    [45,  [154400, 217500, 271200, 337100, 399400]],
    [50,  [166200, 234200, 287600, 357900, 425100]],
    [55,  [177900, 250900, 311500, 388500, 462600]],
    [60,  [189700, 267700, 324400, 405000, 482900]],
    [65,  [201500, 284300, 347200, 434000, 518700]],
    [70,  [213200, 301000, 366600, 458800, 549200]],
    [75,  [225000, 317800, 384400, 481500, 577200]],
    [80,  [236700, 334500, 407200, 510600, 613000]],
    [85,  [245000, 351200, 420500, 527600, 633900]],
    [90,  [256600, 368000, 443300, 556700, 669700]],
    [95,  [266400, 384700, 457400, 574600, 691800]],
    [100, [277800, 401500, 480500, 604200, 728200]]
  ];
  /* 100 km 초과 시 매 10 km 마다 가산 */
  const OVER_PER_10KM = [23500, 33500, 39200, 50000, 61500];

  /* ② 부대요금 */
  const EXTRA = {
    lower:     [36800, 47700, 66100, 80600, 104000],      // 하체작업비 (작업 소요시간 무관)
    dolly:     [77000, 77000, 77000, 77000, 77000],       // 견인장비사용료 (돌리) — 전 구간 동일
    safety:    [15000, 15000, 15000, 15000, 15000],       // 안전조치비 (후방 안전조치·잔존물 청소) — 전 구간 동일
    crane:     [163200, 243600, 374400, 528000, 804800],  // 구난장비사용료 (크레인 등, 기본 4시간)
    craneOver: [40800, 60900, 93600, 132000, 201200],     // 구난장비 초과사용료 (기본 4시간 초과, 매 1시간)
    winch:     [65300, 97400, 149800, 211200, 321900],    // 윈치사용료 (구난장비사용료의 40%)
    storage:   [41600, 55500, 69400, 97100, 124800]       // 보관료 (72시간 초과)
  };
  const FLARE = 15000;               // 야간 고속도로·자동차전용도로 불꽃신호기 사용 시 추가 (개수 무관)
  const CRANE_BASE_HOURS = 4;
  const STORAGE_MAX = 500000;
  const RETURN_RATE = 0.5;           // 회차비 = 하체작업비 + 해당 톤급 10km 운임의 50%
  const CHEM_RATE = 0.3;             // 염산·황산·질산·페놀수지류 단독 구난 중 장비 손상 시 구난장비사용료 30%까지 가산

  /* ③ 할증 — 특수 작업조건, 항목별 각각 가산 */
  const SURCHARGES = [
    { id: 'weather', rate: 30,  label: '기상특보',            desc: '호우·대설·태풍·폭염경보 발효' },
    { id: 'night',   rate: 30,  label: '야간 · 휴일',         desc: '야간(20:00~익일 06:00), 휴일·법정공휴일' },
    { id: 'special', rate: 30,  label: '중·대형 특수차',      desc: '중·대형 특수용도형 화물차 및 중·대형 특수자동차' },
    { id: 'hazmat',  rate: 100, label: '위험물·유해화학물질·고압가스', desc: '해당 물질을 적재한 상태인 경우만', hazard: true },
    { id: 'explo',   rate: 200, label: '화약류',              desc: '화약류를 적재한 상태인 경우만', hazard: true },
    { id: 'radio',   rate: 300, label: '방사선 물질',         desc: '방사선 물질을 적재한 상태인 경우만', hazard: true },
    { id: 'full12',  rate: 30,  label: '12톤 이상 화물차 만재', desc: '최대적재량의 30% 이상 적재(계량 증빙 시)', noWithHazard: true },
    { id: 'highway', rate: 10,  label: '고속도로 작업', desc: '고속도로에서 작업한 경우 (작업 내용은 직접 작성)' }
  ];

  const round100 = x => Math.floor(x / 100 + 0.5) * 100;     // 10원 단위 4사5입 → 100원 단위
  const int = (v, lo, hi) => {
    let n = Math.floor(Number(v));
    if (!isFinite(n)) n = lo;
    return Math.min(hi, Math.max(lo, n));
  };
  const won = n => Number(n).toLocaleString('ko-KR') + '원';

  /* 실차거리(km) → 요금표 행. 10km 이하는 10, 그 위는 5km 단위로 올림, 100km 초과는 10km 단위 가산 */
  function distanceInfo(km) {
    const d = Number(km);
    if (!isFinite(d) || d <= 0) return null;
    if (d <= 100) {
      const upto = Math.max(10, Math.ceil(d / 5) * 5);
      return { upto, over: 0 };
    }
    return { upto: 100, over: Math.ceil((d - 100) / 10) };
  }
  const rowFor = upto => FARE_ROWS.find(r => r[0] === upto)[1];
  const fareOf = (tier, km) => {
    const di = distanceInfo(km);
    if (!di) return null;
    return rowFor(di.upto)[tier - 1] + di.over * OVER_PER_10KM[tier - 1];
  };

  /* 복수 렉카 투입 사유(요금표 적용기준: 구난장비 중복 사용 — 복수 렉카차량) */
  const MULTI_REASONS = {
    narrow: { label: '농로·수로 등 협소한 도로 — 대형 렉카 진입 불가', short: '협소한 도로(농로·수로 등)로 대형 렉카 진입 불가' },
    fall:   { label: '차량 추락 등 고공 구난 — 렉카 전복 등 안전사고 우려', short: '추락 등 고공 구난, 렉카 전복 등 안전사고 우려' },
    other:  { label: '그 밖에 위와 같은 수준으로 2대 이상이 불가피', short: '' }
  };

  /* 입력 → 줄별 내역과 합계
     input: { passenger, tier, mode:'tow'|'return', km,
              lower, dolly, safety, flare, crane, craneHours, winch, chem, storage, storageDays,
              surcharge:{id:true}, ferry, toll, other,
          multi:{ on, n(추가 렉카 수 1~3), rigs:['crane'|'winch',…], reason:'narrow'|'fall'|'other', reasonText } } */
  function calc(input) {
    const inp = input || {};
    const passenger = !!inp.passenger;
    const tier = passenger ? 1 : int(inp.tier || 1, 1, 5);
    const i = tier - 1;
    const mode = inp.mode === 'return' ? 'return' : 'tow';
    const lines = [];
    const notes = [];
    const add = (key, label, sub, amount, kind) => lines.push({ key, label, sub: sub || '', amount, kind });
    let need = '';
    let rateSum = 0;

    if (mode === 'return') {
      const ten = rowFor(10)[i];
      const half = round100(ten * RETURN_RATE);
      add('return', '회차비', `하체작업비 ${won(EXTRA.lower[i])} + 10km 운임 ${won(ten)}의 50% ${won(half)}`, EXTRA.lower[i] + half, 'base');
      notes.push('회차(하체작업 후 견인 안 함)는 회차비만 받습니다. 보험사·육운공제조합 처리건은 제외.');
    } else {
      const di = distanceInfo(inp.km);
      if (!di) need = '거리를 입력하세요';
      else {
        const tow = fareOf(tier, inp.km);
        const sub = di.over
          ? `100km 운임 ${won(rowFor(100)[i])} + ${di.over}×10km ${won(OVER_PER_10KM[i])}`
          : `${di.upto}km 까지`;
        add('fare', '견인운임', `${TIERS[i].name} · ${sub}`, tow, 'base');
        let surchargeBase = tow;

        if (inp.lower) { add('lower', '하체작업비', '', EXTRA.lower[i], 'extra'); surchargeBase += EXTRA.lower[i]; }
        if (inp.safety) { add('safety', '안전조치비', '후방 안전조치·잔존물 청소', EXTRA.safety[i], 'extra'); surchargeBase += EXTRA.safety[i]; }
        if (inp.flare) add('flare', '불꽃신호기 추가', '야간 고속도로·자동차전용도로 (개수 무관)', FLARE, 'extra');
        if (inp.dolly) add('dolly', '견인장비사용료', '돌리(Dolly) 사용', EXTRA.dolly[i], 'extra');

        let craneFee = 0;
        if (inp.crane) {
          craneFee = EXTRA.crane[i];
          add('crane', '구난장비사용료', `크레인 등 · 기본 ${CRANE_BASE_HOURS}시간`, craneFee, 'extra');
          const hours = int(inp.craneHours || CRANE_BASE_HOURS, 1, 240);
          if (hours > CRANE_BASE_HOURS) {
            if (passenger) notes.push(`승용·12인승 이하 승합은 구난장비 기본 ${CRANE_BASE_HOURS}시간만 인정 — 초과 사용료를 청구할 수 없습니다.`);
            else {
              const extraH = hours - CRANE_BASE_HOURS;
              add('craneOver', '구난장비 초과사용료', `${extraH}시간 × ${won(EXTRA.craneOver[i])}`, extraH * EXTRA.craneOver[i], 'extra');
            }
          }
          if (inp.chem) add('chem', '화학물질 구난 가산(최대)', `구난장비사용료 ${won(craneFee)}의 30%`, round100(craneFee * CHEM_RATE), 'extra');
        }
        /* 단독 렉카가 크레인과 윈치를 함께 쓰면 각각 청구할 수 있지만, 승용·12인승 이하 승합과 1구간(2.5톤 미만)은 중복 사용을 인정하지 않는다 */
        const noBoth = passenger || tier === 1;
        if (inp.winch) {
          if (inp.crane && noBoth) notes.push('승용·12인승 이하 승합과 1구간(2.5톤 미만)은 구난장비(크레인)와 윈치를 함께 청구할 수 없어 윈치사용료를 뺐습니다. 윈치만 쓴 경우에는 구난장비 항목을 끄세요.');
          else add('winch', '윈치사용료', '전도·전복·추락·도로이탈 구난', EXTRA.winch[i], 'extra');
        }
        /* 복수 렉카 투입 — 피견인차 1대에 렉카 2대 이상이 구난장비를 쓴 경우. 아래 3가지 작업 상황에만 구난장비사용료 중복 청구를 인정한다.
           추가 렉카마다 크레인(구난장비사용료) 또는 윈치(구난장비사용료의 40%) 1건씩. 견인운임·하체작업비·할증은 피견인차 1대 기준이라 다시 더하지 않는다. */
        const mu = inp.multi;
        if (mu && mu.on) {
          const reasonText = MULTI_REASONS[mu.reason] ? (mu.reason === 'other' ? String(mu.reasonText || '').trim().slice(0, 40) : MULTI_REASONS[mu.reason].short) : '';
          const n = int(mu.n || 1, 1, 3);
          if (!reasonText) notes.push('복수 렉카 투입은 사유를 고른 뒤에 금액이 들어가요.' + (mu.reason === 'other' ? ' 「그 밖에」는 내용을 적어야 해요.' : ''));
          else {
            const rigs = Array.isArray(mu.rigs) ? mu.rigs : [];
            for (let k = 1; k <= n; k++) {
              const winchOnly = rigs[k - 1] === 'winch';
              const why = `추가 렉카 ${k} · 사유: ${reasonText}`;
              if (winchOnly) add('xwinch' + k, `윈치사용료 (추가 렉카 ${k})`, why, EXTRA.winch[i], 'extra');
              else add('xcrane' + k, `구난장비사용료 (추가 렉카 ${k})`, `크레인 등 · 기본 ${CRANE_BASE_HOURS}시간 · ${why}`, EXTRA.crane[i], 'extra');
            }
            notes.push(`복수 렉카 투입은 피견인차 1대에 렉카 ${n + 1}대가 작업한 경우입니다. 추가 렉카의 기본 ${CRANE_BASE_HOURS}시간 초과분은 「금액 수정」으로 조정하세요.`);
          }
          notes.push('복수 렉카 중복 청구는 ① 농로·수로 등 협소한 도로라 대형 렉카가 못 들어가 중소형 렉카 2대 이상으로 작업한 경우, ② 차량 추락 등 고공 구난에서 렉카 전복 같은 안전사고 우려로 2대 이상 투입한 경우, ③ 이에 준해 2대 이상이 불가피한 경우에만 인정돼요. 실제 작업 상황과 다르면 부당청구가 될 수 있으니, 2대가 함께 작업한 사진을 남겨 두세요(권장).');
        }
        if (inp.storage) {
          const days = int(inp.storageDays || 1, 1, 365);
          const raw = days * EXTRA.storage[i];
          const fee = Math.min(raw, STORAGE_MAX);
          add('storage', '보관료', `72시간 초과 ${days}일 × ${won(EXTRA.storage[i])}${raw > STORAGE_MAX ? ' (최대 500,000원 적용)' : ''}`, fee, 'extra');
        }

        /* 할증 — 견인운임 + 하체작업비 + 안전조치비 합계에 적용. 견인·구난장비사용료는 제외.
           항목별 각각 가산(합산, 복리 아님). 위험물류 적재 할증과 12톤 이상 만재 할증은 중복 가산하지 않는다. */
        const sel = inp.surcharge || {};
        const hazard = SURCHARGES.some(s => s.hazard && sel[s.id]);
        SURCHARGES.forEach(s => {
          if (!sel[s.id]) return;
          if (s.noWithHazard && hazard) return;
          const amt = round100(surchargeBase * s.rate / 100);
          rateSum += s.rate;
          const hw = s.id === 'highway' ? String(inp.hwText || '').trim() : '';   // 고속도로 작업은 사용자가 적은 내용을 그대로 줄 이름으로 쓴다
          add('s_' + s.id, `할증 · ${hw || s.label}`, `${s.rate}% × ${won(surchargeBase)}`, amt, 'surcharge');
        });
        if (sel.full12 && hazard) notes.push('위험물류 적재 할증과 12톤 이상 만재 할증은 중복 가산하지 않아 만재 할증은 뺐습니다.');
        if (rateSum) notes.push(`할증은 견인운임·하체작업비·안전조치비 합계(${won(surchargeBase)})에만 붙고, 견인·구난장비사용료에는 붙지 않습니다.`);
      }
    }

    [['ferry', '도선료'], ['toll', '통행료'], ['other', '기타 실비']].forEach(([k, label]) => {
      const v = int(inp[k] || 0, 0, 100000000);
      if (v > 0) add('r_' + k, label, '실비', v, 'real');
    });

    const total = lines.reduce((s, l) => s + l.amount, 0);
    return { tier, passenger, mode, lines, notes, need, total, rateSum };
  }

  const api = { MULTI_REASONS, TIERS, FARE_ROWS, OVER_PER_10KM, EXTRA, FLARE, CRANE_BASE_HOURS, STORAGE_MAX, SURCHARGES, round100, distanceInfo, fareOf, calc, won };
  root.TowFee = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
