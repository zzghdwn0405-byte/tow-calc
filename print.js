/* 표준계산서 — 「차량 견인·구난 운임 요금 표준계산서」 양식을 캔버스에 직접 그린다.
   같은 그림으로 미리보기 · 이미지(스캔본) · PDF · 인쇄를 모두 만들기 때문에 어느 쪽으로 보내도 똑같이 나온다.
   좌표는 양식 원본 스캔(1748×2480)에서 선 위치를 재서 옮긴 값이다. */
(function () {
  'use strict';
  const A = window.TowApp, F = window.TowFee;
  if (!A || !F) return;
  const $ = (s, r) => (r || document).querySelector(s);
  const stat = ev => { try { if (window.TowStat) TowStat.hit(ev); } catch (e) {} };   // 사용 횟수만 센다(내용은 안 보냄)
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const W = 2480, H = 3508, K = W / 1748;          // A4 비율(= A5 와 같은 비율) 고해상도 캔버스, 양식 기준 좌표 → 픽셀 배율
  const FONT = "'Pretendard','Noto Sans CJK KR','Malgun Gothic',-apple-system,sans-serif";
  const num = n => Number(n).toLocaleString('ko-KR');

  /* ── 입력 항목 ── keep:true 는 이 폰에 저장해 두고 다음에도 쓴다 */
  const GROUPS = [
    { id: 'g1', title: '피견인차', open: true, f: [
      ['date', '견인일자', 'date'], ['carName', '차명', 'text', '예) 그랜저'], ['carNo', '차량번호', 'text', '예) 12가3456'],
      ['phone', '연락처', 'tel'], ['weight', '차량중량 (공차상태)', 'dec', 't']] },
    { id: 'g2', title: '견인 정보', f: [
      ['insurer', '보험사', 'text'], ['insCov', '담보', 'text'], ['claimNo', '접수번호', 'text'],
      ['towCarNo', '견인차 차량번호', 'text', '', true], ['worker', '작업자(운송종사자)명', 'text', '', true],
      ['from', '견인지', 'text'], ['via', '경유지', 'text'], ['to', '도착지', 'text'],
      ['startDT', '견인 시작 일시', 'dt'], ['endDT', '견인 도착 일시', 'dt']] },
    { id: 'g3', title: '작업 내용', f: [
      ['lowerWork', '하체작업 내용', 'text'], ['safetyNote', '안전조치 내용', 'text', '비우면 자동으로 적어요'],
      ['craneState', '구난 상태', 'sel', ['전복', '전도', '추락']],
      ['winchNote', '윈치 작업 내용', 'text'],
      ['dolly', '돌리 적용 기준', 'chk', ['4륜', '전륜', '후륜', '전자브레이크']],
      ['storeIn', '보관 입고 일시', 'dt']] },
    { id: 'g4', title: '공급자 (우리 회사)', hint: '한 번 적어 두면 이 폰에 저장돼서 다음에도 그대로 나와요.', f: [
      ['sName', '상호', 'text', '', true], ['sRep', '대표자', 'text', '', true], ['sReg', '사업자번호', 'text', '000-00-00000', true],
      ['sAddr', '사업장 소재지', 'text', '', true], ['sBiz', '업태', 'text', '', true], ['sItem', '종목', 'text', '', true],
      ['sTel', '연락처', 'tel', '', true], ['sEmail', '이메일 (세금계산서용)', 'text', '', true],
      ['bank', '입금 은행', 'text', '예) 카카오뱅크', true], ['account', '계좌번호', 'text', '', true], ['holder', '예금주', 'text', '', true]] }
  ];
  const INS_CO = ['현대해상', 'DB손해보험', '삼성화재', 'KB손해보험', '메리츠화재', '한화손해보험', '롯데손해보험', '흥국화재', 'AXA손해보험', '하나손해보험', '캐롯손해보험', '예별손해보험'];   // 자동차보험 손해보험사(예별손해보험 = 구 MG손보 계약을 넘겨받은 곳)
  const INS_GJ = ['렌터카공제조합', '화물공제조합', '택시공제조합', '개인택시공제조합', '버스공제조합', '전세버스공제조합'];
  const INS = INS_CO.concat(INS_GJ);   // 보험사 고르기 목록
  const COV = ['자차', '대물'];   // 보험사를 고르면 묻는 담보 — 계산서 보험사 칸에 「현대해상 자차」처럼 같이 찍힌다
  const insLine = Q => [String(Q.insurer || '').trim(), Q.insurer && COV.indexOf(Q.insCov) >= 0 ? Q.insCov : ''].filter(Boolean).join(' ');
  let insOwn = false;                                                                                        // 「직접 입력」을 눌러 둔 상태
  const ALL = GROUPS.flatMap(g => g.f.map(a => ({ k: a[0], label: a[1], type: a[2], opt: a[3], keep: !!a[4] })));
  const P = {};
  ALL.forEach(f => { P[f.k] = f.type === 'chk' ? [] : ''; });
  const LS = 'tc.doc';
  const today = () => { const d = new Date(); const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  /* 적어 둔 것은 전부 이 폰에 저장한다. 견인일자만은 저장한 날이 지났으면 오늘로 돌린다(옛 날짜가 그대로 찍히는 걸 막음). */
  (function load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) {}
    if (!saved || typeof saved !== 'object') { P.sName = (window.TC_BRAND && window.TC_BRAND.defaultCompany) || ''; return; }
    ALL.forEach(f => {
      const v = saved.v && saved.v[f.k] != null ? saved.v[f.k] : saved[f.k];   // 예전 형식(평면 객체)도 읽는다
      if (f.type === 'chk') { if (Array.isArray(v)) P[f.k] = v.filter(x => f.opt.indexOf(x) >= 0); }
      else if (typeof v === 'string') P[f.k] = v;
    });
    if (saved.day !== today()) P.date = '';
  })();
  const save = () => {
    try { localStorage.setItem(LS, JSON.stringify({ day: today(), v: P })); } catch (e) {}
  };

  /* ── 계산 결과를 양식 칸에 나눠 담기 ── */
  function model() {
    const r = A.result(), S = A.state, i = r.tier - 1;
    const L = {}; r.lines.forEach(l => { L[l.key] = l; });
    const amt = k => (L[k] ? L[k].amount : 0);
    let fare = amt('fare'), lower = amt('lower');
    const ret = !!L.return;
    if (ret) { lower = F.EXTRA.lower[i]; fare = L.return.amount - lower; }   // 회차비 = 하체작업비 + 10km 운임의 50%
    const flare = amt('flare');
    const safety = amt('safety') + flare;
    const sur = r.lines.filter(l => l.kind === 'surcharge');
    const surAmt = sur.reduce((s, l) => s + l.amount, 0);
    // 복수 렉카 투입 — 추가 렉카의 구난장비·윈치 금액은 각각 구난장비사용료·윈치사용료 칸에 합친다
    const xs = r.lines.filter(l => /^x(crane|winch)\d+$/.test(l.key));
    const xCrane = xs.filter(l => l.key.indexOf('xcrane') === 0).reduce((t, l) => t + l.amount, 0);
    const xWinch = xs.filter(l => l.key.indexOf('xwinch') === 0).reduce((t, l) => t + l.amount, 0);
    const mu = S.multi && S.multi.on && xs.length ? S.multi : null;
    const multiNote = mu ? `복수 렉카 ${xs.length + 1}대 투입 · 사유: ${(xs[0].sub.split('사유: ')[1] || '')}` : '';
    const crane = amt('crane') + amt('craneOver') + amt('chem') + xCrane;
    const winch = amt('winch') + xWinch, dolly = amt('dolly'), storage = amt('storage');
    const sub1 = fare + lower + safety + surAmt, sub2 = crane + winch + dolly + storage;
    const real = r.lines.filter(l => l.kind === 'real');
    const realSum = real.reduce((s, l) => s + l.amount, 0);
    return {
      r, ret, tierName: F.TIERS[i].name, km: A.km(), fare, lower, safety, flare, hasSafety: !!L.safety, surAmt,
      surNames: sur.map(l => l.label.replace('할증 · ', '') + '(' + l.sub.split('%')[0] + '%)'),
      rateSum: r.rateSum, crane, hasCrane: !!L.crane || xCrane > 0, multiNote, winch, dolly, storage, sub1, sub2, real, realSum,
      claim: sub1 + sub2, craneHours: S.craneHours, storageDays: S.storageDays, hasStorage: !!L.storage,
      has: { lower: !!L.lower || ret, winch: !!L.winch || xWinch > 0, dolly: !!L.dolly }
    };
  }

  /* ── 그리기 ── 「차량 견인·구난 운임 요금 표준계산서」 최종 v2 양식
     제목 → 보험사·접수번호 → 피견인 차량 | 공급자 → 운행 구간 → 요금 산출표(할증 적용 / 할증 미적용) → 총 청구 합계 → 입금 계좌.
     opt.bw 이면 파란 포인트색을 모두 무채색으로 바꾼다(흑백 프린터용). */
  function draw(cv, opt) {
    const bw = !!(opt && opt.bw), P_ = P, M = model();
    const INK = '#191F28', ACC = bw ? INK : '#3182F6', SUB = bw ? '#4B5360' : '#6B7684', MUTE = bw ? '#6F7680' : '#8B95A1';
    const LINE = bw ? '#9AA0A8' : '#C9CFD6', HAIR = bw ? '#C9CDD2' : '#E5E8EB', SOFT = bw ? '#F0F0F0' : '#F2F4F6', TINT = bw ? '#E9E9E9' : '#EAF2FE';
    const c = cv.getContext('2d');
    cv.width = W; cv.height = H;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    c.setTransform(K, 0, 0, K, 0, -22 * K);   // 위로 조금 올려 아래 여백(프린터 비인쇄 영역)을 확보
    c.lineCap = 'butt'; c.lineJoin = 'round';
    const X0 = 95.5, X1 = 1652.5, FW = X1 - X0;

    const rrp = (x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
    const box = (x, y, w, h, r, fill, stroke, lw) => { rrp(x, y, w, h, r); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 2.4; c.stroke(); } };
    const hl = (x1, x2, y, col, w) => { c.strokeStyle = col || HAIR; c.lineWidth = w || 2; c.beginPath(); c.moveTo(x1, y); c.lineTo(x2, y); c.stroke(); };
    const vl = (x, y1, y2, col, w) => { c.strokeStyle = col || HAIR; c.lineWidth = w || 2; c.beginPath(); c.moveTo(x, y1); c.lineTo(x, y2); c.stroke(); };
    const font = (sz, wt) => { c.font = (wt || 400) + ' ' + sz + 'px ' + FONT; };
    const mw = (s, sz, wt) => { font(sz, wt); return c.measureText(s).width; };
    const tx = (s, x, y, o) => {   // 그린 글자의 너비를 돌려준다. maxW 를 넘으면 글자를 줄여 맞춘다
      if (s === '' || s == null) return 0;
      o = o || {};
      let sz = o.size || 30; const wt = o.w || 400;
      font(sz, wt);
      if (o.maxW) while (c.measureText(s).width > o.maxW && sz > 16) { sz -= 1; font(sz, wt); }
      c.fillStyle = o.color || INK; c.textBaseline = 'middle'; c.textAlign = o.align || 'left';
      c.fillText(s, x, y);
      return c.measureText(s).width;
    };
    const wrap = (s, maxW, sz, wt) => {
      font(sz, wt); const out = []; let cur = '';
      Array.from(String(s || '')).forEach(ch => {
        if (c.measureText(cur + ch).width > maxW && cur) {
          const sp = cur.lastIndexOf(' ');   // 가능하면 낱말 사이에서 줄을 바꾼다
          if (sp > 0 && ch !== ' ') { out.push(cur.slice(0, sp)); cur = cur.slice(sp + 1) + ch; }
          else { out.push(cur); cur = ch.trim() ? ch : ''; }
        } else cur += ch;
      });
      if (cur.trim()) out.push(cur);
      return out;
    };
    const check = (x, y, col) => { c.strokeStyle = col; c.lineWidth = 3.6; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 7, y + 8); c.lineTo(x + 20, y - 9); c.stroke(); c.lineCap = 'butt'; };
    // 선택 칩 — 체크해도 안 해도 크기·글씨 굵기가 똑같다. 선택: ✓ + 진한 테두리 / 선택 안 됨: 연회색 + 빈 동그라미
    const chip = (x, y, label, on) => {
      const h = 46, pad = 18, sz = 27, wt = 700, cw = 30, w = mw(label, sz, wt) + pad * 2 + cw;
      if (on) box(x, y - h / 2, w, h, 23, bw ? '#fff' : TINT, INK, 3);
      else box(x, y - h / 2, w, h, 23, bw ? '#EFEFEF' : '#F2F4F6', null);
      if (on) check(x + pad - 2, y + 1, ACC);
      else { c.save(); c.strokeStyle = MUTE; c.lineWidth = 2.6; c.beginPath(); c.arc(x + pad + 8, y, 9, 0, Math.PI * 2); c.stroke(); c.restore(); }
      tx(label, x + pad + cw, y + 1, { size: sz, w: wt, color: on ? INK : MUTE });
      return w;
    };
    // 라벨 + 값. 값이 없으면 인쇄 뒤에 손으로 쓸 밑줄을 둔다. 끝나는 x 를 돌려준다
    const kvt = (x, y, label, value, maxX, o) => {
      o = o || {};
      const lw = tx(label, x, y, { size: 26, w: 500, color: SUB }), vx = x + lw + 14;
      if (value) return vx + tx(value, vx, y, { size: o.size || 30, w: 700, maxW: Math.max(40, maxX - vx) });
      const e = Math.min(maxX, vx + (o.blank || 200)); hl(vx, e, y + 16, LINE, 2); return e;
    };
    const dtp = s => { const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(s || ''); return m ? { y: m[1], m: String(+m[2]), d: String(+m[3]), h: m[4] != null ? m[4] : '', mi: m[5] != null ? m[5] : '' } : null; };
    const dts = s => { const d = dtp(s); return d ? d.m + '.' + d.d + (d.h !== '' ? ' ' + d.h + ':' + d.mi : '') : ''; };

    /* 제목 */
    let y = 100;
    tx('차량 견인·구난 운임 요금 표준계산서', X0 + FW / 2, y + 36, { size: 60, w: 800, align: 'center' });
    y += 88; hl(X0, X1, y, ACC, 6);
    y += 42;
    // 제목 바로 아래 한 줄 — 왼쪽 보험사 / 오른쪽 접수번호
    {
      const lw = tx('보험사 :', X0, y, { size: 30, w: 500, color: SUB });
      if (P_.insurer) tx(insLine(P_), X0 + lw + 12, y, { size: 34, w: 700, maxW: 620 }); else hl(X0 + lw + 12, X0 + lw + 320, y + 18, LINE, 2);
      let vw;
      if (P_.claimNo) vw = tx(P_.claimNo, X1, y, { size: 34, w: 700, align: 'right', maxW: 560 }); else { vw = 308; hl(X1 - vw, X1, y + 18, LINE, 2); }
      tx('접수번호 :', X1 - vw - 12, y, { size: 30, w: 500, color: SUB, align: 'right' });
    }
    y += 40;

    /* 카드 */
    const card = (x, yy, w, h, title) => {
      box(x, yy, w, h, 18, '#fff', LINE, 2.4);
      box(x + 22, yy + 17, 8, 30, 4, ACC);
      tx(title, x + 44, yy + 32, { size: 32, w: 800 });
      hl(x + 18, x + w - 18, yy + 64, HAIR, 2);
    };
    const fld = (x, yy, w, h, lw, label, value) => {
      tx(label, x, yy + h / 2, { size: 28, w: 500, color: SUB });
      tx(value, x + lw, yy + h / 2, { size: 34, w: 700, maxW: w - lw - 8 });
    };
    const cw2 = (FW - 24) / 2, cardH = 64 + 5 * 62;
    const dateTxt = (() => { const d = dtp(P_.date); return d ? d.y + '. ' + d.m + '. ' + d.d + '.' : ''; })();
    // 피견인 차량
    card(X0, y, cw2, cardH, '피견인 차량');
    {
      const rows = [['차량번호', P_.carNo], ['차명', P_.carName], ['연락처', fmtTel(P_.phone)], ['견인일', dateTxt]], rh = (cardH - 64) / rows.length;
      rows.forEach((r, k) => { const ry = y + 64 + rh * k; fld(X0 + 24, ry, cw2 - 48, rh, 130, r[0], r[1]); if (k < rows.length - 1) hl(X0 + 18, X0 + cw2 - 18, ry + rh, HAIR, 2); });
    }
    // 공급자
    {
      const sx = X0 + cw2 + 24, rh = 62, iw = cw2 - 48;
      card(sx, y, cw2, cardH, '공급자');
      const rows = [
        [['상호', P_.sName, 110, 1]],
        [['사업자번호', showReg(P_.sReg), 150, .6], ['대표', P_.sRep, 80, .4]],
        [['연락처', fmtTel(P_.sTel), 110, 1]],
        [['업태', P_.sBiz, 90, .5], ['종목', P_.sItem, 90, .5]],
        [['사업장', P_.sAddr, 110, 1]]
      ];
      rows.forEach((r, k) => {
        const ry = y + 64 + rh * k; let cx = sx + 24;
        r.forEach((f, j) => { const w = iw * f[3] - (j < r.length - 1 ? 10 : 0); fld(cx, ry, w, rh, f[2], f[0], f[1]); cx += iw * f[3]; });
        if (k < rows.length - 1) hl(sx + 18, sx + cw2 - 18, ry + rh, HAIR, 2);
      });
    }
    y += cardH + 18;

    /* 운행 구간 */
    {
      const h = 64 + 70 + 112;
      card(X0, y, FW, h, '운행 구간');
      const iy = y + 64;
      fld(X0 + 24, iy, 440, 70, 100, '견인차', P_.towCarNo);
      fld(X0 + 24 + 455, iy, 470, 70, 180, '운송 종사자', P_.worker);
      const tm = [dts(P_.startDT), dts(P_.endDT)];
      fld(X0 + 24 + 940, iy, 573, 70, 140, '견인 시간', tm[0] || tm[1] ? (tm[0] || '') + ' → ' + (tm[1] || '') : '');
      hl(X0 + 18, X0 + FW - 18, iy + 70, HAIR, 2);
      const ry = iy + 70 + 11, nh = 90;
      const nodes = [['출발(견인지)', P_.from, 24 + 0, 440], ['경유', P_.via, 24 + 440 + 50, 300], ['도착', P_.to, 24 + 440 + 50 + 300 + 50, 440]];
      nodes.forEach(n => {
        const nx = X0 + n[2];
        box(nx, ry, n[3], nh, 12, SOFT, null);
        tx(n[0], nx + 18, ry + 24, { size: 24, w: 500, color: SUB });
        tx(n[1], nx + 18, ry + 61, { size: 34, w: 700, maxW: n[3] - 36 });
      });
      [24 + 440, 24 + 440 + 50 + 300].forEach(ax => {   // 화살표
        const x = X0 + ax + 11, ym = ry + nh / 2;
        c.strokeStyle = ACC; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, ym); c.lineTo(x + 26, ym); c.moveTo(x + 17, ym - 9); c.lineTo(x + 28, ym); c.lineTo(x + 17, ym + 9); c.stroke(); c.lineCap = 'butt';
      });
      const dx = X0 + 24 + 440 + 50 + 300 + 50 + 440 + 16, dw = X0 + FW - 24 - dx;
      box(dx, ry, dw, nh, 12, ACC, null);
      if (M.ret) tx('회차', dx + dw / 2, ry + nh / 2, { size: 40, w: 800, align: 'center', color: '#fff' });
      else {
        tx('거리', dx + 18, ry + 24, { size: 24, w: 500, color: 'rgba(255,255,255,.85)' });
        tx(M.km > 0 ? M.km + ' km' : '', dx + dw - 16, ry + 58, { size: 42, w: 800, align: 'right', color: '#fff', maxW: dw - 32 });
      }
      y += h + 18;
    }

    /* 요금 산출표 */
    const c1 = 345, c2 = 1115, c3 = 1345;
    const LM = {}; M.r.lines.forEach(l => { LM[l.key] = l; });
    const manual = (...ks) => ks.some(k => LM[k] && LM[k].manual);
    const rowsT = [];
    const R = (h, o, f) => rowsT.push(Object.assign({ h, f, skip: [] }, o));
    const nm = (yy, h, name, sub) => {
      tx(name, X0 + 22, yy + h / 2 - (sub ? 13 : 0), { size: 32, w: 800, maxW: 215 });
      if (sub) tx(sub, X0 + 22, yy + h / 2 + 22, { size: 23, w: 400, color: SUB, maxW: 215 });
    };
    const amt = (yy, h, v) => { if (v) tx(num(v), c3 - 24, yy + h / 2, { size: 36, w: 800, align: 'right' }); };
    const note = (yy, h, s) => {
      if (!s) return;
      const ls = wrap(s, X1 - c3 - 34, 23, 400), top = yy + h / 2 - (ls.length - 1) * 15;
      ls.slice(0, 3).forEach((t, k) => tx(t, c3 + 17, top + k * 30, { size: 23, w: 400, color: SUB }));
    };
    const bar = t => R(46, { bar: 1, skip: [c1, c2, c3] }, yy => { c.fillStyle = TINT; c.fillRect(X0, yy, FW, 46); c.fillStyle = ACC; c.fillRect(X0, yy, 8, 46); tx(t, X0 + 26, yy + 24, { size: 28, w: 800, color: bw ? INK : '#1B64DA' }); });
    const sub = (t, v) => R(64, { skip: [c1] }, yy => { c.fillStyle = SOFT; c.fillRect(X0, yy, FW, 64); tx(t, c2 - 24, yy + 33, { size: 34, w: 800, align: 'right' }); tx(num(v), c3 - 24, yy + 33, { size: 40, w: 800, align: 'right' }); });
    const dx = c1 + 22, mx = c2 - 18;

    R(58, { head: 1 }, yy => {
      c.fillStyle = SOFT; c.fillRect(X0, yy, FW, 58);
      [['구분', (X0 + c1) / 2], ['산출 내역', (c1 + c2) / 2], ['금액', (c2 + c3) / 2], ['비고', (c3 + X1) / 2]].forEach(a => tx(a[0], a[1], yy + 30, { size: 30, w: 800, align: 'center' }));
    });
    bar('할증 적용');
    R(104, {}, yy => {
      nm(yy, 104, '견인 운임');
      const l1 = yy + 32, l2 = yy + 74;
      if (M.ret) { chip(dx, l1, '회차 (견인 없음)', true); tx('10km 운임의 50%', dx, l2, { size: 28, w: 500, color: SUB }); }
      else {
        const wt = String(P_.weight || '').replace(/[^\d.]/g, '');
        let x = kvt(dx, l1, '차량중량', wt, dx + 300, { blank: 90 }); x += 6 + tx('t', x + 6, l1, { size: 26, w: 500, color: SUB }) + 34;
        kvt(x, l1, '구간', M.r.need ? '' : M.tierName, mx, { blank: 90 });
        x = kvt(dx, l2, '견인거리', M.km > 0 ? String(M.km) : '', mx, { blank: 120 }); tx('km', x + 8, l2, { size: 26, w: 500, color: SUB });
      }
      amt(yy, 104, M.fare); note(yy, 104, manual('fare', 'return') ? '금액 수정' : (M.ret ? '' : F.TIERS[M.r.tier - 1].range));
    });
    R(84, {}, yy => {
      nm(yy, 84, '하체 작업비'); const m = yy + 42;
      const w = chip(dx, m, '하체 작업', !!M.has.lower); kvt(dx + w + 18, m, '작업내용', P_.lowerWork || (M.ret ? '회차' : ''), mx);
      amt(yy, 84, M.lower); note(yy, 84, manual('lower') ? '금액 수정' : '');
    });
    R(84, {}, yy => {
      nm(yy, 84, '안전 조치비'); const m = yy + 42;
      const w = chip(dx, m, '안전 조치', M.safety > 0);
      kvt(dx + w + 18, m, '내용', P_.safetyNote || (M.safety ? [M.hasSafety ? '후방 안전조치·잔존물 청소' : '', M.flare ? '불꽃신호기' : ''].filter(Boolean).join(', ') : ''), mx);
      amt(yy, 84, M.safety); note(yy, 84, manual('safety', 'flare') ? '금액 수정' : '');
    });
    R(84, {}, yy => {
      const other = M.r.lines.some(l => l.kind === 'surcharge' && !/야간|휴일/.test(l.label));
      nm(yy, 84, other ? '할증' : '야간·휴일 할증', other ? (M.rateSum ? '(' + M.rateSum + '%)' : '') : '(30%)'); const m = yy + 42;
      const w = chip(dx, m, '할증 적용', M.surAmt > 0);
      kvt(dx + w + 18, m, '항목', M.surNames.length ? M.surNames.join(', ') : '', mx, { size: 28 });
      amt(yy, 84, M.surAmt); note(yy, 84, '운임·하체·안전 합계 기준');
    });
    sub('소계 ①', M.sub1);

    bar('할증 미적용');
    R(104, {}, yy => {
      nm(yy, 104, '구난장비 사용료'); const l1 = yy + 32, l2 = yy + 74;
      let x = dx + tx('구난상태', dx, l1, { size: 26, w: 500, color: SUB }) + 14;
      ['전복', '전도', '추락'].forEach(o => { x += chip(x, l1, o, P_.craneState === o) + 10; });
      const e = kvt(dx, l2, '사용시간', M.hasCrane ? M.craneHours + '시간' : '', mx, { blank: 120 });
      if (M.multiNote) tx(M.multiNote, e + 20, l2, { size: 24, w: 600, maxW: mx - e - 20 });
      amt(yy, 104, M.crane); note(yy, 104, manual('crane', 'craneOver', 'chem') ? '금액 수정' : '기본 ' + F.CRANE_BASE_HOURS + '시간');
    });
    R(84, {}, yy => {
      nm(yy, 84, '원치 사용료'); const m = yy + 42;
      const w = chip(dx, m, '원치 작업', !!M.has.winch);
      kvt(dx + w + 18, m, '작업내용', [P_.winchNote || (M.winch ? '전도·전복·추락·도로이탈 구난' : ''), (M.multiNote && !M.hasCrane) ? M.multiNote : ''].filter(Boolean).join(' · '), mx);
      amt(yy, 84, M.winch); note(yy, 84, manual('winch') ? '금액 수정' : '구난장비 사용료의 40%');
    });
    R(104, {}, yy => {
      nm(yy, 104, '견인장비 사용료', '(돌리·셀프로더)'); const l1 = yy + 32, l2 = yy + 74;
      chip(dx, l1, '견인장비 사용', !!M.has.dolly);
      let x = dx + tx('적용기준', dx, l2, { size: 26, w: 500, color: SUB }) + 14;
      ['4륜', '전륜', '후륜', '전자브레이크'].forEach(o => { x += chip(x, l2, o, P_.dolly.indexOf(o) >= 0) + 8; });
      amt(yy, 104, M.dolly); note(yy, 104, manual('dolly') ? '금액 수정' : '');
    });
    R(104, {}, yy => {
      nm(yy, 104, '보관료', '(일당)'); const l1 = yy + 32, l2 = yy + 74;
      const w = chip(dx, l1, '보관', M.hasStorage);
      let x = kvt(dx + w + 18, l1, '총', M.hasStorage ? String(M.storageDays) : '', mx, { blank: 90 }); tx('일간 보관', x + 8, l1, { size: 26, w: 500, color: SUB });
      kvt(dx, l2, '입고일시', (() => { const d = dtp(P_.storeIn); return d ? d.y + '.' + d.m + '.' + d.d + (d.h !== '' ? ' ' + d.h + ':' + d.mi : '') : ''; })(), mx);
      amt(yy, 104, M.storage); note(yy, 104, manual('storage') ? '금액 수정' : '72시간 초과 · 일당');
    });
    R(84, {}, yy => {
      nm(yy, 84, '기타 신고요금'); const m = yy + 42;
      if (M.real.length) tx(M.real.map(l => l.label + ' ' + num(l.amount)).join(' · '), dx, m, { size: 28, w: 700, maxW: mx - dx });
      else hl(dx, dx + 260, m + 16, LINE, 2);
      amt(yy, 84, M.realSum); note(yy, 84, M.real.length ? '영수증 기준' : '');
    });
    {
      const nt = [M.r.wxNote ? '기상특보 할증 근거: ' + M.r.wxNote : '', M.r.manual ? '일부 수정 항목은 현장 협의·증빙 기준' : '', M.multiNote].filter(Boolean);
      const ls = []; nt.forEach(t => wrap(t, X1 - c1 - 44, 26, 500).forEach(l => ls.push(l)));
      const h = Math.max(84, ls.length * 34 + 26);
      R(h, { skip: [c2, c3] }, yy => {
        nm(yy, h, '특이사항');
        if (ls.length) ls.forEach((t, k) => tx(t, dx, yy + h / 2 - (ls.length - 1) * 17 + k * 34, { size: 26, w: 500 }));
        else hl(dx, X1 - 24, yy + h / 2 + 16, LINE, 2);
      });
    }
    sub('소계 ②', M.sub2 + M.realSum);

    const tT = y, tH = rowsT.reduce((s, r) => s + r.h, 0);
    c.save(); rrp(X0, tT, FW, tH, 16); c.clip();
    let ty = tT;
    rowsT.forEach((r, k) => {
      r.f(ty);
      [c1, c2, c3].forEach(x => { if (r.skip.indexOf(x) < 0) vl(x, ty, ty + r.h, HAIR, 2); });
      if (k < rowsT.length - 1) hl(X0, X1, ty + r.h, r.bar || rowsT[k + 1].bar ? LINE : HAIR, 2);
      ty += r.h;
    });
    c.restore();
    box(X0, tT, FW, tH, 16, null, LINE, 2.4);
    y = tT + tH + 22;

    /* 총 청구 합계 — 흰 바탕 + 진한 테두리 + 좌측 포인트 바 */
    {
      const h = 112;
      c.save(); rrp(X0, y, FW, h, 16); c.clip(); c.fillStyle = '#fff'; c.fillRect(X0, y, FW, h); c.fillStyle = ACC; c.fillRect(X0, y, 18, h); c.restore();
      box(X0, y, FW, h, 16, null, INK, 3.5);
      tx('총 청구 합계', X0 + 56, y + h / 2 + 1, { size: 42, w: 800 });
      tx(num(M.r.total) + '원', X1 - 40, y + h / 2 + 1, { size: 64, w: 800, align: 'right' });
      y += h + 22;
    }

    /* 입금 계좌 */
    {
      const h = 64 + 66;
      card(X0, y, FW, h, '입금 계좌');
      fld(X0 + 24, y + 64, 430, 66, 80, '은행', P_.bank);
      fld(X0 + 24 + 450, y + 64, 660, 66, 140, '계좌번호', P_.account);
      fld(X0 + 24 + 1130, y + 64, 383, 66, 120, '예금주', P_.holder);
    }
  }


  /* ── 요금 산출 근거표 — 계산서 옆 빈 반쪽(A4 가로 인쇄)에 같이 나온다. 항목별로 어떻게 산출했는지 풀어 적어 보험사·고객 문의에 대비한다 ── */
  function drawBasis(cv) {
    const M = model(), r = M.r, c = cv.getContext('2d');
    cv.width = W; cv.height = H;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    c.setTransform(K, 0, 0, K, 0, -22 * K); c.strokeStyle = '#111';
    const X0 = 95.5, X1 = 1652.5, CX = 425.5, AX = 1392.5;
    const font = (sz, w) => { c.font = (w || 400) + ' ' + sz + 'px ' + FONT; };
    const txt = (t, x, y, sz, w, color, al) => { font(sz, w); c.fillStyle = color || '#111'; c.textBaseline = 'middle'; c.textAlign = al || 'left'; c.fillText(t, x, y); };
    const wrapLines = (t, maxW, sz, w) => {
      font(sz, w); const out = []; let cur = '';
      String(t || '').split(/(\s+)/).forEach(tok => {
        if (!tok) return;
        if (c.measureText(cur + tok).width <= maxW) { cur += tok; return; }
        if (cur.trim()) { out.push(cur.trimEnd()); cur = ''; }
        if (!tok.trim()) return;
        if (c.measureText(tok).width <= maxW) { cur = tok; return; }
        for (const ch of tok) { if (c.measureText(cur + ch).width > maxW && cur) { out.push(cur); cur = ch; } else cur += ch; }
      });
      if (cur.trim()) out.push(cur.trimEnd());
      return out.length ? out : [''];
    };
    const hl = (y, w, x1, x2, col) => { c.strokeStyle = col || '#111'; c.lineWidth = w; c.beginPath(); c.moveTo(x1 == null ? X0 : x1, y); c.lineTo(x2 == null ? X1 : x2, y); c.stroke(); c.strokeStyle = '#111'; };

    c.lineWidth = 4; c.strokeRect(X0, 95.5, X1 - X0, 127);
    txt('요금 산출 근거', 874, 160, 58, 800, '#111', 'center');
    txt('국토교통부 고시 구난형 특수자동차 운임·요금표(2020.10.1. 시행)에 따른 항목별 산출 내역', 874, 262, 28, 400, '#555', 'center');

    // 개요
    const dt = (() => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(P.date || ''); return m ? m[1] + '. ' + (+m[2]) + '. ' + (+m[3]) + '.' : ''; })();
    const car = [P.carName, P.carNo].map(v => String(v || '').trim()).filter(Boolean).join(' ');
    const info = [];
    if (dt) info.push(['견인일자', dt]);
    if (car) info.push(['차량', car]);
    if (P.insurer || P.claimNo) info.push(['보험사·접수번호', [insLine(P), P.claimNo].map(v => String(v || '').trim()).filter(Boolean).join(' · ')]);
    info.push(['피견인차 구분', (r.passenger ? '승용·12인승 이하 승합' : '화물·기타') + ' · ' + M.tierName + ' ' + F.TIERS[r.tier - 1].range]);
    info.push(['작업', r.mode === 'tow' ? '견인' + (M.km ? ' · ' + M.km + 'km' : '') : '회차 (하체작업 후 견인 안 함)']);
    let y = 305;
    const ih = 58;
    c.lineWidth = 3; c.strokeRect(X0, y, X1 - X0, ih * info.length + 8);
    info.forEach((row, k) => {
      const yy = y + 4 + ih * k + ih / 2;
      txt(row[0], X0 + 24, yy, 31, 500, '#333');
      txt(row[1], X0 + 330, yy, 33, 700, '#000');
      if (k) hl(y + 4 + ih * k, 1.5, X0, X1, '#bbb');
    });
    y += ih * info.length + 8 + 36;

    // 표 머리
    c.fillStyle = '#EDEDED'; c.fillRect(X0, y, X1 - X0, 64);
    c.lineWidth = 3; c.strokeRect(X0, y, X1 - X0, 64);
    txt('항목', X0 + 24, y + 32, 32, 800); txt('산출 근거', CX + 20, y + 32, 32, 800); txt('금액', X1 - 24, y + 32, 32, 800, '#111', 'right');
    y += 64;
    const top = y;
    const sizeL = 31, sizeS = 26, lh = 36;
    r.lines.forEach(l => {
      const sub = l.manual ? '자동 계산 ' + num(l.autoAmount) + '원 → 현장 협의·증빙 기준으로 수정' : (l.sub || (l.kind === 'real' ? '실비 (영수증 기준)' : l.key === 'lower' ? '작업 소요시간과 관계없이 1회 적용' : ''));
      const a = wrapLines(l.label + (l.manual ? ' (수정)' : ''), CX - X0 - 40, sizeL, 700), b = wrapLines(sub, AX - CX - 40, sizeS, 400);
      const n = Math.max(a.length, b.length), h = Math.max(70, n * lh + 26);
      a.forEach((t, k) => txt(t, X0 + 24, y + 13 + lh / 2 + lh * k, sizeL, 700));
      b.forEach((t, k) => txt(t, CX + 20, y + 13 + lh / 2 + lh * k, sizeS, 400, '#444'));
      txt(num(l.amount) + '원', X1 - 24, y + h / 2, 33, 700, '#000', 'right');
      y += h; hl(y, 1.5, X0, X1, '#aaa');
    });
    c.lineWidth = 3; c.strokeRect(X0, top, X1 - X0, y - top);
    c.beginPath(); c.moveTo(CX, top); c.lineTo(CX, y); c.moveTo(AX, top); c.lineTo(AX, y); c.lineWidth = 2; c.stroke();
    // 합계
    c.fillStyle = '#F3F3F3'; c.fillRect(X0, y, X1 - X0, 92); c.lineWidth = 4; c.strokeRect(X0, y, X1 - X0, 92);
    txt('청구 합계 (부가가치세 포함)', X0 + 24, y + 46, 36, 800);
    txt(num(r.total) + '원', X1 - 24, y + 46, 48, 800, '#000', 'right');
    y += 92 + 44;
    // 참고
    const notes = [];
    const sc = (r.notes || []).find(n => /^할증은/.test(n)); if (sc) notes.push(sc);
    notes.push(r.manual ? '「수정」 표시 항목은 요금표 기준 산출액을 현장 협의·증빙에 따라 조정한 금액입니다.' : '위 금액은 요금표 기준으로 자동 산출한 금액이며 별도 협의로 조정하지 않았습니다.');
    notes.push('견인·구난 요금은 차량 구분과 작업 내용(하체작업·안전조치·장비 사용 등)에 따라 정해지며, 실비(통행료·도선료 등)는 증빙 기준입니다.');
    notes.forEach(n => wrapLines('※ ' + n, X1 - X0 - 20, 27, 400).forEach((t, k) => { txt(t, X0 + 10, y + 16, 27, 400, '#333'); y += 38; }));
    const who = [P.sName, fmtTel(P.sTel)].map(v => String(v || '').trim()).filter(Boolean).join(' · ');
    if (who) { y += 10; txt('문의 : ' + who, X0 + 10, y + 16, 30, 700, '#222'); y += 40; }
    y += 24;

    // 적용 요금표(해당 구간) — 어떤 표의 어느 칸을 썼는지 그대로 보여 준다. 쓴 칸은 음영·굵게
    const ti = r.tier - 1, used = {}; r.lines.forEach(l => { used[l.key] = true; });
    const di = r.mode === 'tow' ? F.distanceInfo(M.km) : null, hit = di ? di.upto : 0;
    const sect = (title, h) => { txt(title, X0, y + 20, 32, 800); hl(y + 44, 3, X0, X1); y += 56; };
    const rows = F.FARE_ROWS, cols = 4, per = Math.ceil(rows.length / cols), cw = (X1 - X0) / cols, rh = 50;
    const need1 = 56 + per * rh + 46;
    if (y + need1 < 2430) {
      sect('적용 요금표 · 견인운임 (' + M.tierName + ' ' + F.TIERS[ti].range + ' · 부가가치세 포함)');
      rows.forEach((row, k) => {
        const cx = X0 + cw * Math.floor(k / per), cy = y + rh * (k % per), on = row[0] === hit;
        if (on) { c.fillStyle = '#E2E2E2'; c.fillRect(cx + 4, cy + 3, cw - 8, rh - 6); }
        txt(row[0] + 'km까지', cx + 16, cy + rh / 2, 27, on ? 800 : 400, '#222');
        txt(num(row[1][ti]), cx + cw - 16, cy + rh / 2, 27, on ? 800 : 500, '#000', 'right');
      });
      y += per * rh + 12;
      txt('100km 초과 시 10km마다 ' + num(F.OVER_PER_10KM[ti]) + '원 가산' + (di && di.over ? ' (이번 건: ' + di.over + '단위 적용)' : ''), X0 + 6, y + 14, 25, 400, '#555'); y += 52;
    }
    const ex = [['하체작업비', 'lower', 'lower'], ['안전조치비', 'safety', 'safety'], ['구난장비사용료 (기본 ' + F.CRANE_BASE_HOURS + '시간)', 'crane', 'crane'], ['구난장비 초과사용료 (시간당)', 'craneOver', 'craneOver'],
      ['윈치사용료', 'winch', 'winch'], ['견인장비사용료 (돌리)', 'dolly', 'dolly'], ['보관료 (72시간 초과, 일당)', 'storage', 'storage']];
    const eh = 52, need2 = 56 + Math.ceil(ex.length / 2) * eh + 10;
    if (y + need2 < 2440) {
      sect('적용 요금표 · 부대요금 (' + M.tierName + ')');
      const ew = (X1 - X0) / 2;
      ex.forEach((e, k) => {
        const cx = X0 + ew * (k % 2), cy = y + eh * Math.floor(k / 2), on = !!used[e[2]];
        if (on) { c.fillStyle = '#E2E2E2'; c.fillRect(cx + 4, cy + 3, ew - 8, eh - 6); }
        txt(e[0], cx + 16, cy + eh / 2, 26, on ? 800 : 400, '#222');
        txt(num(F.EXTRA[e[1]][ti]), cx + ew - 16, cy + eh / 2, 27, on ? 800 : 500, '#000', 'right');
      });
      y += Math.ceil(ex.length / 2) * eh;
    }
  }
  /* A4 가로 한 장 — 왼쪽 계산서, 오른쪽 산출 근거표. 가운데는 자르는 선 */
  function drawSheet(cv, billCv) {   // billCv: 이미 그려 둔 계산서 캔버스가 있으면 다시 그리지 않고 그대로 쓴다
    const a = billCv || document.createElement('canvas'), b = document.createElement('canvas');
    if (!billCv) draw(a);
    drawBasis(b);
    cv.width = W * 2; cv.height = H;
    const c = cv.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, W * 2, H);
    c.drawImage(a, 0, 0); c.drawImage(b, W, 0);
    c.save(); c.strokeStyle = '#000'; c.lineWidth = 9; c.setLineDash([26, 16]);   // 자르는 가운데 점선은 진하고 굵게
    c.beginPath(); c.moveTo(W, 0); c.lineTo(W, H); c.stroke(); c.restore();
  }
  /* 인쇄·PDF 용 — 종이에 300dpi 면 충분해서 그림을 줄여 만든다(파일이 작아지고 만드는 시간·인쇄 준비도 짧아진다) */
  function forPaper(src) {
    const k = 0.7066, o = document.createElement('canvas');
    o.width = Math.round(src.width * k); o.height = Math.round(src.height * k);
    const c = o.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, o.width, o.height);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(src, 0, 0, o.width, o.height);
    return o;
  }
  const colorMode = () => { try { return localStorage.getItem('tc.docColor') === 'bw' ? 'bw' : 'color'; } catch (e) { return 'color'; } };
  const paper = () => { try { return localStorage.getItem('tc.docPaper') === 'a5' ? 'a5' : 'a4'; } catch (e) { return 'a4'; } };

  /* ── 파일 만들기 ── */
  const toBlob = (cv, type, q) => new Promise(res => cv.toBlob(res, type, q));
  function pdfFromJpeg(jpg, w, h) {
    const wide = w > h, PW = wide ? 841.89 : 419.53, PH = 595.28;
    const enc = new TextEncoder(), parts = [], off = [];
    let len = 0;
    const push = b => { parts.push(b); len += b.length; };
    const s = t => push(enc.encode(t));
    s('%PDF-1.4\n%âãÏÓ\n');
    off[1] = len; s('1 0 obj\n<</Type/Catalog/Pages 2 0 R>>\nendobj\n');
    off[2] = len; s('2 0 obj\n<</Type/Pages/Kids[3 0 R]/Count 1>>\nendobj\n');
    off[3] = len; s('3 0 obj\n<</Type/Page/Parent 2 0 R/MediaBox[0 0 ' + PW + ' ' + PH + ']/Resources<</XObject<</Im0 4 0 R>>>>/Contents 5 0 R>>\nendobj\n');
    off[4] = len; s('4 0 obj\n<</Type/XObject/Subtype/Image/Width ' + w + '/Height ' + h + '/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ' + jpg.length + '>>\nstream\n');
    push(jpg); s('\nendstream\nendobj\n');
    const content = 'q ' + PW + ' 0 0 ' + PH + ' 0 0 cm /Im0 Do Q';
    off[5] = len; s('5 0 obj\n<</Length ' + content.length + '>>\nstream\n' + content + '\nendstream\nendobj\n');
    const xref = len;
    s('xref\n0 6\n0000000000 65535 f \n');
    for (let k = 1; k <= 5; k++) s(String(off[k]).padStart(10, '0') + ' 00000 n \n');
    s('trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n' + xref + '\n%%EOF\n');
    return new Blob(parts, { type: 'application/pdf' });
  }
  const fileBase = () => {
    const d = (P.date || today()).replace(/-/g, '');
    const no = String(P.carNo || '').replace(/[^0-9A-Za-zㄱ-힝]/g, '');
    return '견인계산서_' + d + (no ? '_' + no : '');
  };
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  let whyNot = '';   // 공유가 안 돼 저장으로 넘어간 까닭(화면에 짧게 알려 준다)
  const mime = (b, n) => b.type || (/\.jpe?g$/i.test(n) ? 'image/jpeg' : /\.png$/i.test(n) ? 'image/png' : /\.pdf$/i.test(n) ? 'application/pdf' : '');
  async function deliver(blob, name, title) {
    const file = new File([blob], name, { type: mime(blob, name) });
    whyNot = '';
    if (!navigator.canShare) whyNot = '이 기기는 공유 기능이 없음';
    else if (!navigator.canShare({ files: [file] })) whyNot = '공유 거부(canShare)';
    else {
      try { await navigator.share({ files: [file], title: title || '견인 요금 표준계산서' }); return 'shared'; }
      catch (e) { if (e && e.name === 'AbortError') return 'cancel'; whyNot = '공유 실패(' + ((e && e.name) || '오류') + ')'; }
    }
    download(blob, name); return 'saved';
  }

  /* 계산서와 현장 사진을 각각 별개의 파일로 한 번에 공유한다(합치지 않는다). items: [{blob,name}] — 계산서가 맨 앞 */
  async function deliverMany(items, title) {
    const files = items.map(x => new File([x.blob], x.name, { type: mime(x.blob, x.name) }));
    whyNot = '';
    if (!navigator.canShare) whyNot = '이 기기는 공유 기능이 없음';
    else if (!navigator.canShare({ files })) whyNot = '공유 거부(canShare)';
    else {
      try { await navigator.share({ files, title: title || '견인 요금 표준계산서' }); return 'shared'; }
      catch (e) { if (e && e.name === 'AbortError') return 'cancel'; whyNot = '공유 실패(' + ((e && e.name) || '오류') + ')'; }
    }
    for (let i = 0; i < items.length; i++) { download(items[i].blob, items[i].name); await new Promise(r => setTimeout(r, 400)); }
    return 'saved';
  }

  /* ── 화면(전체 화면 패널) ── */
  let cv, panel, rt = 0, ready = null, view = 'bill', phui = null;
  const fonts = () => ready || (ready = Promise.all(['400', '500', '700', '800'].map(w => document.fonts.load(w + ' 30px Pretendard'))).catch(() => {}));
  function warnSync() { const w = $('#docWarn', panel); if (w) w.hidden = !A.result().manual; }   // 금액을 직접 고쳤으면 안내를 눈에 띄게 보여 준다(양식 이미지에는 넣지 않는다)
  let gen = 0, pre = null, warmT = 0;   // 계산서 PNG 를 미리 만들어 두면 「보내기」를 누르자마자 공유창을 열 수 있다(오래 걸리면 공유가 거절된다)
  function warm() {
    clearTimeout(warmT);
    warmT = setTimeout(async () => {
      if (!panel || panel.hidden || cvState !== 'bill') return;
      const g = gen;
      try { const b = await toBlob(cv, 'image/png'); if (g === gen && cvState === 'bill') pre = { g, b }; } catch (e) {}
    }, 500);
  }
  let lastTot = null;
  const replayPv = c => { const b = panel && $('#pvbox', panel); if (!b) return; b.classList.remove('fade', 'flash'); void b.offsetWidth; b.classList.add(c); };
  let cvState = '';   // cv 에 지금 최신 계산서가 그려져 있으면 'bill' — PDF·인쇄 때 같은 그림을 또 그리지 않으려고
  function sumSync() {
    const el = panel && $('#docSum', panel); if (!el) return;
    try {
      const M = model(), sur = M.r.lines.filter(l => l.kind === 'surcharge').map(l => l.label).filter(Boolean);
      const top = [String(P.carNo || '').trim() || '차량번호 미입력', M.r.mode === 'tow' && M.km ? M.km + 'km' : '회차'].join(' · ');
      el.innerHTML = '<span><b></b><small></small></span><strong></strong>';
      $('b', el).textContent = top; $('small', el).textContent = [window.TowBox && TowBox.editing && TowBox.editing('bill') ? '수정 중' : '', M.tierName, ...sur].filter(Boolean).join(' · ');
      $('strong', el).textContent = num(M.r.total) + '원';
      if (lastTot !== null && lastTot !== M.r.total) replayPv('flash');   // 합계가 바뀌면 미리보기 틀에 옅은 하이라이트
      lastTot = M.r.total;
    } catch (e) { el.innerHTML = ''; }
  }
  function paint() {
    sumSync(); warnSync(); cvState = ''; gen++; pre = null;
    fonts().then(() => { if (view === 'basis') { drawBasis(cv); cvState = 'basis'; } else { draw(cv); cvState = 'bill'; warm(); } });
  }
  const repaint = () => { cvState = ''; gen++; pre = null; clearTimeout(rt); rt = setTimeout(paint, 120); };
  async function ensureBill() { await fonts(); if (cvState !== 'bill') { draw(cv); cvState = 'bill'; gen++; pre = null; } }
  async function busy(btn, label, fn) {   // 누르자마자 「만드는 중」을 보여 주고, 끝날 때까지 다시 눌리지 않게 한다
    if (!btn || btn.disabled) return;
    const old = btn.textContent; btn.disabled = true; btn.textContent = label;
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));   // 글자가 먼저 화면에 나오게
    try { await fn(); } finally { btn.disabled = false; btn.textContent = old; }
  }

  function fieldHtml(f) {
    const id = 'f_' + f.k;
    if (f.type === 'sel') return `<div class="fld"><span class="fl">${f.label}</span><div class="pick" data-sel="${f.k}">${f.opt.map(o => `<button type="button" data-v="${o}" aria-pressed="false">${o}</button>`).join('')}</div></div>`;
    if (f.type === 'chk') return `<div class="fld"><span class="fl">${f.label}</span><div class="pick" data-chk="${f.k}">${f.opt.map(o => `<button type="button" data-v="${o}" aria-pressed="false">${o}</button>`).join('')}</div></div>`;
    const t = f.type === 'date' ? 'date' : f.type === 'dt' ? 'datetime-local' : f.type === 'tel' ? 'tel' : 'text';
    const im = f.type === 'dec' ? ' inputmode="decimal"' : f.k === 'sReg' ? ' inputmode="numeric" maxlength="12"' : '';
    const unit = f.type === 'dec' ? `<u>${f.opt}</u>` : '';
    const ph = f.type !== 'dec' && f.opt ? ` placeholder="${f.opt}"` : '';
    const geo = window.TowGeo ? window.TowGeo.chips(f.k, id) : '';
    return `<label class="fld" for="${id}"><span class="fl">${f.label}</span><span class="fi"><input id="${id}" data-f="${f.k}" type="${t}"${im}${ph} autocomplete="off">${unit}</span></label>${geo}`;
  }
  function build() {
    panel = document.createElement('section');
    panel.id = 'doc'; panel.className = 'docpanel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-label', '표준계산서');
    panel.innerHTML = `
      <header class="dtop"><button type="button" class="tbtn sq" id="docClose" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button><h2>표준계산서</h2></header>
      <div class="dbody">
        <div class="dcard">
          <div class="dins"><button type="button" class="dinsbtn" id="docInsBtn" aria-expanded="false" aria-controls="docIns"><span class="fl">보험사</span><span class="dpill"><b id="docInsVal">선택하기</b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></span></button><div class="dinslist" id="docIns" role="listbox" aria-label="보험사" hidden><label class="dinsq"><input id="docInsQ" type="search" placeholder="보험사 이름 검색" autocomplete="off" aria-label="보험사 이름 검색"></label><p class="dinsg">손해보험사</p>${INS_CO.map(n => `<button type="button" role="option" data-ins="${n}" aria-selected="false">${n === '예별손해보험' ? n + ' <small>(구 MG손보)</small>' : n}<i>✓</i></button>`).join('')}<p class="dinsg">공제조합</p>${INS_GJ.map(n => `<button type="button" role="option" data-ins="${n}" aria-selected="false">${n}<i>✓</i></button>`).join('')}<button type="button" role="option" data-ins="" aria-selected="false">기타 (직접 입력)<i>✓</i></button></div><label class="fld" id="docInsIn" for="f_insurer" hidden><span class="fl">보험사 이름</span><span class="fi"><input id="f_insurer" data-f="insurer" type="text" placeholder="보험사 이름을 적어 주세요" autocomplete="off"></span></label></div>
          <div class="dsum" id="docSum" aria-live="polite"></div>
        </div>
        <p class="dwarn" id="docWarn" role="alert" hidden>금액을 직접 고친 항목이 있어요. 법정 기준 외 수정 금액은 보험사 협의 및 현장 사진 증빙이 필요합니다.</p>
        <div class="dpv"><div class="dtabs" id="docTabs" role="tablist" aria-label="미리보기"><button type="button" role="tab" data-view="bill" aria-selected="true">계산서</button><button type="button" role="tab" data-view="basis" aria-selected="false">산출 근거표</button></div><div class="pvbox" id="pvbox"><canvas id="docCv" aria-label="표준계산서 미리보기"></canvas></div><button type="button" class="zoom" id="docZoom">크게 보기</button></div>
        <div id="docPho" class="dpho"></div>
        <div class="dform">
          ${GROUPS.map(g => `<details class="dg" ${g.open ? 'open' : ''} data-g="${g.id}"><summary>${g.title}</summary>${g.id === 'g4' ? '<div class="dsup" id="docSup"></div>' : ''}${g.hint ? `<p class="hint">${g.hint}</p>` : ''}<div class="dfs">${g.f.filter(a => a[0] !== 'insurer' && a[0] !== 'insCov').map(a => fieldHtml({ k: a[0], label: a[1], type: a[2], opt: a[3] })).join('')}</div></details>`).join('')}
          <details class="dg" data-g="gp"><summary>인쇄 설정</summary><div class="dpaper"><span class="fl">용지</span><div class="pick" id="docPaper" role="group" aria-label="인쇄 용지"><button type="button" data-paper="a4" aria-pressed="true">A4 · 계산서 + 근거표</button><button type="button" data-paper="a5" aria-pressed="false">A5 · 계산서만</button></div>
          <span class="fl dcl">색상</span><div class="pick" id="docColor" role="group" aria-label="인쇄 색상"><button type="button" data-color="color" aria-pressed="true">컬러</button><button type="button" data-color="bw" aria-pressed="false">흑백</button></div><p class="hint">A4는 왼쪽에 계산서, 오른쪽에 항목별 산출 근거표가 나와요. 가운데 점선으로 자르면 A5 두 장이에요. 「흑백」은 파란색을 검정·회색으로 바꿔요. 용지·색상은 PDF와 인쇄에만 적용되고, 「스캔본 보내기」는 계산서만 컬러로 보내요.</p></div></details>
          <p class="dnote">계산한 금액이 양식 칸에 자동으로 들어가요. 「스캔본 보내기」는 이미지로 만들어 카톡 등으로 바로 보내고, 「저장하기」는 보내지 않고 내 서류함에만 보관해요. 비워 둔 칸은 인쇄한 뒤 손으로 적으면 돼요.</p>
          <button type="button" class="dclear" id="docClear">이번 건 정보 지우기</button>
          <p class="dnote">적어 둔 내용은 자동으로 이 폰에 저장돼요. 회사 정보와 견인차·작업자는 계속 남고, 이번 건 정보는 위 버튼으로 지울 수 있어요.</p>
        </div>
      </div>
      <footer class="dact"><button type="button" class="btn dsend2" id="docShare">스캔본 보내기<small>카톡·문자로 담당자 전송</small></button><button type="button" class="btn ghost" id="docSave">저장하기</button><button type="button" class="btn ghost" id="docPrint">인쇄</button></footer>`;
    document.body.appendChild(panel);
    const pa = document.createElement('div');
    pa.id = 'printArea'; pa.innerHTML = '<img id="printImg" alt=""><img id="printImgR" alt="">';
    document.body.appendChild(pa);
    cv = $('#docCv');
    supBind(); supPaint();
    $('#docInsQ', panel).addEventListener('input', insFilter);

    $$('[data-f]', panel).forEach(inp => {
      inp.addEventListener('input', () => { if (inp.dataset.f === 'sReg') { const v = fmtReg(inp.value); if (inp.value !== v) inp.value = v; } P[inp.dataset.f] = inp.value; if (SUPK.indexOf(inp.dataset.f) >= 0 && !supAdd && supEdit < 0) supPaint(); if (inp.dataset.f === 'insurer') setInsVal(inp.value.trim() || '기타 (직접 입력)', !!inp.value.trim()); save(); repaint(); });
    });
    panel.addEventListener('click', e => {
      if (e.target.closest('#docInsBtn')) { $('#docInsBtn', panel).classList.remove('attn'); const l = $('#docIns', panel), o = l.hidden; l.hidden = !o; $('#docInsBtn', panel).setAttribute('aria-expanded', String(o)); if (o) { $('#docInsQ', panel).value = ''; insFilter(); } return; }
      const ib = e.target.closest('#docIns button');
      if (ib) {
        $('#docIns', panel).hidden = true; $('#docInsBtn', panel).setAttribute('aria-expanded', 'false');
        const v = ib.dataset.ins;
        if (v) { askCov(v); return; }
        else if (insOwn || (P.insurer && INS.indexOf(P.insurer) < 0)) { P.insurer = ''; P.insCov = ''; insOwn = false; }
        else { insOwn = true; P.insurer = ''; P.insCov = ''; }
        save(); sync(); repaint();
        if (insOwn) $('#f_insurer', panel).focus();
        return;
      }
      const b = e.target.closest('.pick button'); if (!b) return;
      const box = b.parentElement, v = b.dataset.v;
      if (!box.dataset.sel && !box.dataset.chk) return;
      if (box.dataset.sel) { const k = box.dataset.sel; P[k] = P[k] === v ? '' : v; }
      else { const k = box.dataset.chk, a = P[k], ix = a.indexOf(v); if (ix >= 0) a.splice(ix, 1); else a.push(v); }
      save(); sync(); repaint();
    });
    $('#docClose', panel).addEventListener('click', close);
    $('#docZoom', panel).addEventListener('click', () => {
      const z = panel.classList.toggle('zoomed');
      $('#docZoom').textContent = z ? '작게 보기' : '크게 보기';
    });
    $('#docShare', panel).addEventListener('click', () => { if (insGuard()) return; run('png'); });
    const syncPaper = () => { $$('#docPaper [data-paper]', panel).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.paper === paper()))); $$('#docColor [data-color]', panel).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.color === colorMode()))); };
    const syncView = () => $$('#docTabs [data-view]', panel).forEach(x => x.setAttribute('aria-selected', String(x.dataset.view === view)));
    panel.addEventListener('click', e => {
      const pb = e.target.closest('[data-paper]');
      if (pb) { try { localStorage.setItem('tc.docPaper', pb.dataset.paper); } catch (er) {} syncPaper(); return; }
      const cb = e.target.closest('#docColor [data-color]');
      if (cb) { try { localStorage.setItem('tc.docColor', cb.dataset.color); } catch (er) {} syncPaper(); return; }
      const vb = e.target.closest('#docTabs [data-view]');
      if (vb) { view = vb.dataset.view; syncView(); paint(); replayPv('fade'); }
    });
    syncPaper();
    $('#docSave', panel).addEventListener('click', e => { if (insGuard()) return; busy(e.currentTarget, '저장 중…', saveOnly); });
    $('#docPrint', panel).addEventListener('click', e => { if (insGuard()) return; busy(e.currentTarget, '준비 중…', doPrint); });
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    window.addEventListener('popstate', () => {
      if (panel.hidden) return;
      if (!leaving && dirty()) { try { history.pushState({ doc: 1 }, ''); } catch (e) {} askLeave(); return; }   // 폰 뒤로 가기로 나갈 때 — 고친 내용이 있으면 먼저 묻는다
      hide();
    });
    const clr = $('#docClear', panel); let armed = 0;
    clr.addEventListener('click', () => {
      if (!armed) {
        clr.textContent = '한 번 더 누르면 지워요'; clr.classList.add('armed');
        armed = setTimeout(() => { armed = 0; clr.textContent = '이번 건 정보 지우기'; clr.classList.remove('armed'); }, 3000);
        return;
      }
      clearTimeout(armed); armed = 0; clr.textContent = '이번 건 정보 지우기'; clr.classList.remove('armed');
      clearCase();
      A.toast('이번 건 정보를 지웠습니다 (회사·견인차 정보는 그대로)');
    });
  }
  /* 이번 건 정보만 비운다(회사·견인차·작업자는 남김). 구난동의서 등 같은 건의 다른 서류도 함께 비운다 */
  function clearCase() {
    ALL.forEach(f => { if (!f.keep) P[f.k] = f.type === 'chk' ? [] : ''; });   // 담보(insCov)도 여기서 지워진다
    P.date = today(); insOwn = false; insWarned = false; save();
    if (window.TowBox && TowBox.editEnd) TowBox.editEnd();
    if (window.TowBox && TowBox.photos) TowBox.photos.delDoc('draft').then(() => { if (phui) phui.render(); }).catch(() => {});
    if (panel) { sync(); repaint(); }
    (window.TowDoc.hooks || []).forEach(f => { try { f(); } catch (e) {} });
  }
  /* 보험사 버튼 글자 — 고르기 전엔 파란 「선택하기」, 고른 뒤엔 연한 파랑에 이름 */
  /* 보험사를 고르면 아래에서 담보 고르기 창이 올라온다 — 자차 / 대물 / 보험사만. 바깥을 누르면 아무것도 안 바꾸고 닫는다 */
  let covEl = null, covDone = null;
  function closeCov() { if (covEl && !covEl.hidden) { covEl.hidden = true; document.documentElement.classList.remove('hx-open'); const f = covDone; covDone = null; if (f) f(); } }
  function askCov(name, done) {
    covDone = done || null;
    if (!covEl) {
      covEl = document.createElement('div'); covEl.className = 'covs'; covEl.hidden = true;
      covEl.setAttribute('role', 'dialog'); covEl.setAttribute('aria-modal', 'true'); covEl.setAttribute('aria-labelledby', 'covT');
      covEl.innerHTML = '<div class="covc"><p id="covT" class="covt"></p><p class="covs2">어떤 건인가요? 계산서 보험사 칸에 같이 찍힙니다.</p><div class="covb"></div></div>';
      document.body.appendChild(covEl);
      covEl.addEventListener('click', e => {
        const b = e.target.closest('[data-cov]'); if (!b) { if (e.target === covEl) closeCov(); return; }
        P.insurer = covEl.dataset.name; P.insCov = b.dataset.cov; insOwn = false;
        save(); if (panel) { sync(); repaint(); }
        closeCov();
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && covEl && !covEl.hidden) closeCov(); });
    }
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    covEl.dataset.name = name;
    $('#covT', covEl).textContent = name;
    $('.covb', covEl).innerHTML = COV.concat(['']).map(c => '<button type="button" data-cov="' + c + '"' + (P.insurer === name && (P.insCov || '') === c ? ' class="on"' : '') + '><b>' + esc(c || name + '만') + '</b><small>계산서: ' + esc(c ? name + ' ' + c : name) + '</small></button>').join('');
    covEl.hidden = false; document.documentElement.classList.add('hx-open');
    const f = $('[data-cov]', covEl); if (f) f.focus();
  }
  function insFilter() {
    const q = String(($('#docInsQ', panel) || {}).value || '').replace(/\s/g, '').toLowerCase();
    let grp = null, any = false;
    const fin = () => { if (grp) grp.hidden = !any; };
    $$('#docIns > *', panel).forEach(el => {
      if (el.classList.contains('dinsg')) { fin(); grp = el; any = false; return; }
      if (el.tagName !== 'BUTTON' || !el.dataset.ins) return;
      const hit = !q || el.dataset.ins.replace(/\s/g, '').toLowerCase().indexOf(q) >= 0;
      el.hidden = !hit; if (hit) any = true;
    });
    fin();
  }

  /* 공급자 바로 불러오기 — 사업자를 둘 이상 쓰는 사람을 위해 공급자 칸 내용을 이름 붙여 저장해 두고, 동그란 버튼으로 바로 바꾼다 */
  const SUPK = GROUPS.find(g => g.id === 'g4').f.map(a => a[0]), SLS = 'tc.suppliers';
  const supList = () => { try { const a = JSON.parse(localStorage.getItem(SLS) || '[]'); return Array.isArray(a) ? a.filter(x => x && x.name && x.v) : []; } catch (e) { return []; } };
  const supSave = a => { try { localStorage.setItem(SLS, JSON.stringify(a)); } catch (e) {} };
  const supSame = x => SUPK.every(k => String(x.v[k] || '') === String(P[k] || ''));
  let supEdit = -1, supAdd = false, supT = 0, supLong = false;
  function supPaint() {
    const host = panel && $('#docSup', panel); if (!host) return;
    const a = supList(), num = i => String.fromCharCode(0x2460 + i);   // ① ② ③ …
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let h = '<div class="supc">' + a.map((x, i) => '<button type="button" class="supchip' + (supSame(x) ? ' on' : '') + '" data-sup="' + i + '" aria-pressed="' + supSame(x) + '">' + (i < 20 ? num(i) + ' ' : '') + esc(x.name) + '</button>').join('')
      + '<button type="button" class="supchip add" data-supadd="1">＋ 추가</button></div>';
    if (supAdd || supEdit >= 0) {
      const cur = supEdit >= 0 ? a[supEdit].name : String(P.sName || '').trim();
      h += '<div class="suped"><input id="docSupName" type="text" maxlength="12" placeholder="버튼에 보일 이름 (예: 경신)" value="' + esc(cur) + '" aria-label="공급자 버튼 이름">'
        + '<button type="button" class="supok" data-supok="1">' + (supEdit >= 0 ? '이름 바꾸기' : '지금 칸 내용 저장') + '</button>'
        + (supEdit >= 0 ? '<button type="button" class="supdel" data-supdel="1">지우기</button>' : '') + '<button type="button" class="supno" data-supno="1">취소</button></div>';
    } else h += '<p class="hint">누르면 아래 공급자 칸이 저장해 둔 정보로 바로 바뀝니다. 「＋ 추가」는 지금 칸에 적힌 정보를 저장하고, 버튼을 길게 누르면 이름 바꾸기·지우기가 나옵니다.</p>';
    host.innerHTML = h;
  }
  function supBind() {
    const host = $('#docSup', panel);
    host.addEventListener('pointerdown', e => {
      const b = e.target.closest('[data-sup]'); if (!b) return;
      supLong = false; clearTimeout(supT);
      supT = setTimeout(() => { supLong = true; supEdit = +b.dataset.sup; supAdd = false; supPaint(); const n = $('#docSupName', panel); if (n) n.focus(); }, 600);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => host.addEventListener(t, () => clearTimeout(supT)));
    host.addEventListener('contextmenu', e => { if (e.target.closest('[data-sup]')) e.preventDefault(); });
    host.addEventListener('click', e => {
      const a = supList();
      const chip = e.target.closest('[data-sup]');
      if (chip) {
        if (supLong) { supLong = false; return; }
        const x = a[+chip.dataset.sup]; if (!x) return;
        SUPK.forEach(k => { P[k] = String(x.v[k] || ''); });
        supEdit = -1; supAdd = false; save(); sync(); repaint(); supPaint();
        A.toast('공급자를 「' + x.name + '」(으)로 바꿨습니다');
        return;
      }
      if (e.target.closest('[data-supadd]')) {
        if (!SUPK.some(k => String(P[k] || '').trim())) { A.toast('공급자 칸을 먼저 적어 주세요'); return; }
        supAdd = true; supEdit = -1; supPaint(); const n = $('#docSupName', panel); if (n) n.focus(); return;
      }
      if (e.target.closest('[data-supno]')) { supAdd = false; supEdit = -1; supPaint(); return; }
      if (e.target.closest('[data-supdel]')) {
        const x = a[supEdit]; a.splice(supEdit, 1); supSave(a); supEdit = -1; supPaint(); if (x) A.toast('「' + x.name + '」 버튼을 지웠습니다'); return;
      }
      if (e.target.closest('[data-supok]')) {
        const nm = String(($('#docSupName', panel) || {}).value || '').trim().slice(0, 12);
        if (!nm) { A.toast('버튼 이름을 적어 주세요'); return; }
        if (supEdit >= 0) { a[supEdit].name = nm; A.toast('이름을 바꿨습니다'); }
        else { const v = {}; SUPK.forEach(k => { v[k] = String(P[k] || ''); }); a.push({ name: nm, v }); A.toast('「' + nm + '」(으)로 저장했습니다'); }
        supSave(a); supAdd = false; supEdit = -1; supPaint();
      }
    });
  }

  function setInsVal(text, on) {
    const iv = $('#docInsVal', panel); iv.textContent = text;
    iv.parentElement.classList.toggle('on', !!on);
    if (on) $('#docInsBtn', panel).classList.remove('attn');
  }
  /* 보험사를 안 골랐으면 보내기·저장·인쇄 때 한 번만 알려 준다. 알린 뒤 다시 누르면 그대로 진행한다 */
  let insWarned = false;
  function insGuard() {
    if (String(P.insurer || '').trim()) { insWarned = false; return false; }
    if (insWarned) return false;
    insWarned = true;
    const b = $('#docInsBtn', panel), c = $('.dcard', panel);
    b.classList.add('attn');
    try { c.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { c.scrollIntoView(); }
    A.toast('보험사를 먼저 골라 주세요. 그대로 하려면 한 번 더 누르세요');
    return true;
  }
  function sync() {
    $$('[data-f]', panel).forEach(inp => { if (document.activeElement !== inp) inp.value = P[inp.dataset.f] || ''; });
    $$('[data-sel]', panel).forEach(box => $$('button', box).forEach(b => b.setAttribute('aria-pressed', String(P[box.dataset.sel] === b.dataset.v))));
    $$('[data-chk]', panel).forEach(box => $$('button', box).forEach(b => b.setAttribute('aria-pressed', String(P[box.dataset.chk].indexOf(b.dataset.v) >= 0))));
    const own = insOwn || !!(P.insurer && INS.indexOf(P.insurer) < 0);   // 목록에 없는 이름이 들어 있으면 직접 입력으로 본다
    $$('#docIns button', panel).forEach(b => b.setAttribute('aria-selected', String(b.dataset.ins ? (!own && P.insurer === b.dataset.ins) : own)));
    setInsVal(insLine(P) || (own ? '기타 (직접 입력)' : '선택하기'), !!P.insurer);
    $('#docInsIn', panel).hidden = !own;
    if (!supAdd && supEdit < 0) supPaint();
  }
  const fmtReg = raw => { const d = String(raw || '').replace(/\D/g, '').slice(0, 10), t = d.length > 5 ? d.slice(0, 3) + '-' + d.slice(3, 5) + '-' + d.slice(5) : d.length > 3 ? d.slice(0, 3) + '-' + d.slice(3) : d; return /-$/.test(raw) && (d.length === 3 || d.length === 5) ? t + '-' : t; };   // 사업자번호: 숫자만 쳐도 하이픈이 알아서 들어가고, 하이픈을 직접 쳐도 남는다
  /* 전화번호: 숫자만 적어 둔 것(01012345678 등)은 인쇄할 때 하이픈을 넣어 보여 준다. 이미 하이픈·공백이 있거나 모양을 모르면 그대로 둔다 */
  const fmtTel = raw => {
    const s = String(raw == null ? '' : raw).trim(); if (!/^\d+$/.test(s)) return String(raw == null ? '' : raw);
    const n = s.length, cut = (...a) => { let i = 0; return a.map(k => { const p = s.slice(i, i + k); i += k; return p; }).join('-'); };
    if (/^01[016789]/.test(s)) return n === 11 ? cut(3, 4, 4) : n === 10 ? cut(3, 3, 4) : s;
    if (/^02/.test(s)) return n === 9 ? cut(2, 3, 4) : n === 10 ? cut(2, 4, 4) : s;
    if (/^0[3-6]\d/.test(s)) return n === 10 ? cut(3, 3, 4) : n === 11 ? cut(3, 4, 4) : s;
    if (/^1[5-9]\d\d/.test(s) && n === 8) return cut(4, 4);
    return s;
  };
  const showReg = raw => /^\d{10}$/.test(String(raw || '').trim()) ? fmtReg(String(raw).trim()) : String(raw == null ? '' : raw);
  /* ── 나갈 때 저장 여부 묻기 — 연 뒤로 입력 칸을 고쳤으면(열 때 상태와 다르면) 「저장 / 저장 안 하고 나가기 / 계속 작성」을 묻는다 ── */
  let openSnap = '', leaving = false, ld = null;
  const snapP = () => { try { return JSON.stringify(P); } catch (e) { return ''; } };
  const dirty = () => !!openSnap && snapP() !== openSnap;
  function closeAsk() { if (ld) { ld.hidden = true; document.documentElement.classList.remove('hx-open'); } }
  function leaveNow() {
    closeAsk(); leaving = true;
    if (history.state && history.state.doc) history.back(); else hide();
    setTimeout(() => { leaving = false; }, 500);
  }
  function askLeave() {
    if (!ld) {
      ld = document.createElement('div');
      ld.className = 'hxd'; ld.hidden = true;
      ld.setAttribute('role', 'alertdialog'); ld.setAttribute('aria-modal', 'true'); ld.setAttribute('aria-labelledby', 'ldT'); ld.setAttribute('aria-describedby', 'ldS');
      ld.innerHTML = '<div class="hxd-card"><p id="ldT">저장하고 나갈까요?</p><p id="ldS" class="hxd-sub">저장하면 서류함에 들어가고, 어느 쪽이든 다음 계산서는 처음부터 시작합니다</p><div class="hxd-col"><button type="button" data-l="save" class="pri">서류함에 저장하고 나가기</button><button type="button" data-l="drop">저장 안 하고 나가기</button><button type="button" data-l="stay">계속 작성</button></div></div>';
      document.body.appendChild(ld);
      ld.addEventListener('click', async e => {
        const b = e.target.closest('[data-l]'); if (!b) { if (e.target === ld) closeAsk(); return; }
        const k = b.dataset.l;
        if (k === 'stay') { closeAsk(); return; }
        if (k === 'drop') {   // 저장하지 않고 나가기 — 이번 건을 비우고(공급자·견인차·작업자만 남김) 홈으로
          newCase(); closeAsk(); leaving = true; setTimeout(() => { leaving = false; }, 500);
          const fromCalc = window.TowNav && TowNav.view() === 'calc';
          if (fromCalc && history.state && history.state.doc) history.go(-2); else if (history.state && history.state.doc) history.back(); else hide();
          return;
        }
        closeAsk(); await saveOnly();   // 저장에 성공하면 알아서 닫힌다. 저장할 내용이 없으면 안내만 하고 이 화면에 남는다
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && ld && !ld.hidden) closeAsk(); });
    }
    ld.hidden = false; document.documentElement.classList.add('hx-open');
    const f = ld.querySelector('[data-l="save"]'); if (f) f.focus();
  }
  function open() {
    if (!panel) build();
    if (!P.date) { P.date = today(); save(); }
    sync(); lastTot = null; insWarned = false;
    const g4 = $('[data-g="g4"]', panel);
    g4.open = !(P.sName && P.sReg && P.sTel) ? true : g4.open;   // 공급자 정보가 비어 있으면 처음에 펼쳐 둔다
    panel.hidden = false;
    document.documentElement.classList.add('doc-open');
    try { history.pushState({ doc: 1 }, ''); } catch (e) {}
    paint();
    if (!phui && window.TowBox && TowBox.photoUI) phui = TowBox.photoUI($('#docPho', panel), () => 'draft');
    if (phui) phui.render();
    openSnap = snapP();
    $('#docClose', panel).focus();
  }
  /* 서류함에 저장한 뒤 이 화면을 나가면 다음 계산서는 새 건으로 시작한다 — 공급자 칸·견인차·작업자만 남기고, 계산 화면도 처음부터 */
  let savedCase = false;
  function newCase() {
    savedCase = false;
    clearCase();
    if (A.reset) A.reset();
    if (window.TowNav && TowNav.clean) TowNav.clean();
    openSnap = snapP();
  }
  function hide() { panel.hidden = true; document.documentElement.classList.remove('doc-open'); closeCov(); if (savedCase) newCase(); }
  function close() {
    if (!leaving && dirty()) { askLeave(); return; }
    if (history.state && history.state.doc) history.back(); else hide();
  }
  /* 인쇄·PDF 에 쓸 계산서 그림 — 흑백을 골랐으면 파랑을 무채색으로 바꿔 새로 그린다(미리보기·스캔본은 컬러 그대로) */
  async function billFor() {
    await ensureBill();
    if (colorMode() !== 'bw') return cv;
    const o = document.createElement('canvas'); draw(o, { bw: true }); return o;
  }
  async function run(kind) {
    const ph = kind === 'png' && phui ? await phui.selected().catch(() => []) : [];   // 붙인 사진은 합치지 않고 계산서 뒤에 한 장씩 따로 보낸다
    await ensureBill();
    const name = fileBase();
    try {
      if (kind === 'png') {
        const bill = pre && pre.g === gen && cvState === 'bill' ? pre.b : await toBlob(cv, 'image/png');
        const r = ph.length ? await deliverMany([{ blob: bill, name: name + '.png' }].concat(ph.map((p, i) => ({ blob: p.blob, name: TowBox.phName({ ts: Date.now(), carNo: P.carNo }, i) }))))
          : await deliver(bill, name + '.png');
        if (r === 'saved') A.toast((ph.length ? '스캔본과 사진 ' + ph.length + '장을 저장했습니다' : '스캔본 이미지를 저장했습니다') + (whyNot ? ' — ' + whyNot : ''));
        if (r !== 'cancel') stat('share');
        if (r !== 'cancel' && window.TowBox) { await TowBox.saveBill(cv); openSnap = snapP(); savedCase = true; if (phui) phui.render(); if (r === 'shared') await TowBox.markSent(TowBox.lastId()); }
      } else {
        const bill = await billFor();
        let src = bill;
        if (paper() === 'a4') { src = document.createElement('canvas'); drawSheet(src, bill); }
        src = forPaper(src);
        const jb = await toBlob(src, 'image/jpeg', 0.92);
        const pdf = pdfFromJpeg(new Uint8Array(await jb.arrayBuffer()), src.width, src.height);
        const r = await deliver(pdf, name + '.pdf');
        if (r === 'saved') A.toast('PDF를 저장했습니다');
        if (r !== 'cancel') stat('pdf');
        if (r !== 'cancel' && window.TowBox) { await TowBox.saveBill(cv); openSnap = snapP(); savedCase = true; if (phui) phui.render(); if (r === 'shared') await TowBox.markSent(TowBox.lastId()); }
      }
    } catch (e) { A.toast('만들지 못했습니다. 다시 눌러 주세요'); }
  }
  /* 「저장하기」 — 보내거나 인쇄하지 않고 서류함에만 계산서(와 붙인 사진)를 보관한다 */
  async function saveOnly() {
    if (!window.TowBox) { A.toast('서류함을 불러오지 못했어요. 앱을 다시 열어 주세요'); return; }
    await ensureBill();
    let ok = false;
    try { ok = await TowBox.saveBill(cv); } catch (e) { ok = false; }
    if (phui) phui.render();
    A.toast(ok ? '서류함에 저장했습니다' : '저장할 내용이 없어요. 차량번호나 금액을 먼저 넣어 주세요');
    if (!ok) return;
    newCase();   // 저장했으니 다음 계산서는 새 건으로(공급자 칸만 남긴다) — 나갈 때 다시 묻지 않는다
    // 저장했으면 처음(홈) 화면으로 — 계산 화면에서 열었으면 서류 화면과 계산 화면을 함께 닫는다
    const fromCalc = window.TowNav && TowNav.view() === 'calc';
    if (fromCalc && history.state && history.state.doc) history.go(-2); else close();
  }
  /* 계산 화면의 「이미지로 보내기」에서 부른다 — 표준계산서 패널을 열지 않고 같은 양식 이미지를 만든다 */
  /* 계산 화면에서 「저장하고 나가기」 — 계산서 화면을 열지 않고 같은 양식으로 서류함에 저장한 뒤 새 건으로 */
  async function saveCase() {
    if (!window.TowBox) { A.toast('서류함을 불러오지 못했어요. 앱을 다시 열어 주세요'); return false; }
    if (!P.date) { P.date = today(); save(); }
    await fonts();
    const c = document.createElement('canvas'); draw(c);
    let ok = false;
    try { ok = await TowBox.saveBill(c); } catch (e) { ok = false; }
    A.toast(ok ? '서류함에 저장했습니다' : '저장할 내용이 없어요. 차량번호나 금액을 먼저 넣어 주세요');
    if (ok) newCase();
    return ok;
  }
  async function scan(share) {
    if (!P.date) { P.date = today(); save(); }
    await fonts();
    const c = document.createElement('canvas'); draw(c);
    const blob = await toBlob(c, 'image/png'), name = fileBase() + '.png';
    let r = 'saved-manual';
    if (share) r = await deliver(blob, name); else download(blob, name);
    if (r === 'saved') A.toast('공유가 안 되는 기기라 스캔본 이미지로 저장했어요');
    else if (r === 'saved-manual') A.toast('스캔본 이미지를 저장했어요');
    if (r !== 'cancel' && window.TowBox) TowBox.saveBill(c);
    return r;
  }
  async function doPrint() {
    const bill = await billFor();
    const a4 = paper() === 'a4';
    let src = bill;
    if (a4) { src = document.createElement('canvas'); drawSheet(src, bill); }
    src = forPaper(src);
    const blob = await toBlob(src, 'image/jpeg', 0.92);          // 큰 PNG 는 만드는 데 오래 걸려서 JPEG 로(인쇄 해상도엔 충분)
    let st = document.getElementById('pgStyle');
    if (!st) { st = document.createElement('style'); st.id = 'pgStyle'; document.head.appendChild(st); }
    /* 안드로이드는 @page 가로를 주면 가로 페이지를 세로 용지 위쪽에 줄여 넣는다 — 크기를 정하지 않고(auto) 인쇄 화면에서 고른 용지 방향을 그대로 따르게 한다.
       세로 용지면 돌린 그림, 가로 용지면 원래 그림이 꽉 차게 나온다(calc.css). */
    const android = /Android/i.test(navigator.userAgent);
    st.textContent = a4 ? (android ? '@media print{@page{size:auto;margin:0}}' : '@media print{@page{size:A4 landscape;margin:0}}') : '';
    /* A4 는 가로 그림이라, 안드로이드 인쇄 화면이 세로 용지로 뜨면 작게 줄어든다 — 90도 돌린 그림도 같이 두고 세로 용지일 때만 그걸 보여 준다(calc.css) */
    const pa = $('#printArea'), img = $('#printImg'), imgR = $('#printImgR'), url = URL.createObjectURL(blob);
    let urlR = '';
    if (a4) {
      const rc = document.createElement('canvas'); rc.width = src.height; rc.height = src.width;
      const rx = rc.getContext('2d'); rx.fillStyle = '#fff'; rx.fillRect(0, 0, rc.width, rc.height);
      rx.translate(rc.width, 0); rx.rotate(Math.PI / 2); rx.drawImage(src, 0, 0);
      urlR = URL.createObjectURL(await toBlob(rc, 'image/jpeg', 0.92));
    }
    pa.toggleAttribute('data-rot', a4);
    let n = a4 ? 2 : 1;
    const one = () => { if (--n === 0) setTimeout(() => window.print(), 50); };
    img.onload = one; imgR.onload = one;
    window.addEventListener('afterprint', () => { URL.revokeObjectURL(url); if (urlR) URL.revokeObjectURL(urlR); }, { once: true });
    imgR.removeAttribute('src');
    img.src = url;
    if (a4) imgR.src = urlR;
    stat('print');
    if (window.TowBox) { TowBox.saveBill(cv); openSnap = snapP(); savedCase = true; }   // 서류함에는 계산서만 저장(인쇄 화면이 뜬 뒤에)
  }

  window.TowDoc = { INS, INS_CO, INS_GJ, askCov, insLine: () => insLine(P), saveCase, newCase: () => newCase(), open, close, draw, drawBasis, drawSheet, model, P, save, clearCase, scan, hooks: [], util: { fmtTel, showReg, pdfFromJpeg, deliver, deliverMany, fonts, toBlob, today, FONT, W, H, K } };
  const btn = $('#docBtn');
  if (btn) btn.addEventListener('click', open);
})();
