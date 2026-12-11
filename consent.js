/* 구난동의서 — 운송 시작 전에 최종 목적지까지의 총 운임·요금을 알리고 고객에게 서명(전자서명)을 받는다.
   계산기의 금액·내역을 그대로 담고, 표준계산서와 같은 방식(캔버스 → 스캔본 이미지·PDF·A5 인쇄)으로 내보낸다.
   서명을 받은 순간의 금액·내역은 따로 저장해 두고, 그 뒤에 내용이 바뀌면 다시 서명받으라고 알려 준다. */
(function () {
  'use strict';
  const A = window.TowApp, F = window.TowFee, D = window.TowDoc;
  if (!A || !F || !D || !D.util) return;
  const U = D.util, P = D.P;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const num = n => Number(n).toLocaleString('ko-KR');
  const LS = 'tc.consent';
  const ROLES = ['소유자', '운전자'];

  /* ── 이번 건 동의 정보 (서명 포함) — 이 폰에만 저장하고, 날이 바뀌거나 「이번 건 정보 지우기」를 누르면 비운다 ── */
  const C = { custName: '', role: '소유자', signedAt: '', sig: '', snap: null };
  (function load() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) {}
    if (!s || s.day !== U.today()) return;
    if (typeof s.custName === 'string') C.custName = s.custName;
    if (ROLES.indexOf(s.role) >= 0) C.role = s.role;
    if (typeof s.sig === 'string' && s.sig.indexOf('data:image/png') === 0 && s.snap && typeof s.signedAt === 'string') { C.sig = s.sig; C.snap = s.snap; C.signedAt = s.signedAt; }
  })();
  const save = () => { try { localStorage.setItem(LS, JSON.stringify({ day: U.today(), custName: C.custName, role: C.role, signedAt: C.signedAt, sig: C.sig, snap: C.snap })); } catch (e) {} };
  function wipe() { C.custName = ''; C.role = '소유자'; C.signedAt = ''; C.sig = ''; C.snap = null; sigImg = null; save(); }
  D.hooks.push(() => { wipe(); if (panel) { sync(); paint(); } });

  /* ── 지금 계산기 값 / 서명 때 값 ── */
  function live() {
    const r = A.result();
    return { total: r.total, need: r.need, km: A.km(), manual: !!r.manual, lines: r.lines.map(l => ({ label: l.label, sub: l.sub || '', amount: l.amount, kind: l.kind })) };
  }
  const fp = L => JSON.stringify([L.total, !!L.manual, P.carNo, P.carName, P.from, P.via, P.to, C.custName, C.role]);
  const signed = () => !!(C.sig && C.snap);
  const stale = () => signed() && C.snap.fp !== fp(live());
  const stamp = iso => {
    const d = new Date(iso); if (isNaN(d)) return '';
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '. ' + p(d.getHours()) + ':' + p(d.getMinutes());
  };
  const docId = iso => {
    const d = new Date(iso); if (isNaN(d)) return '';
    const p = n => String(n).padStart(2, '0');
    return 'CS-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  };

  let sigImg = null;
  function loadSig() {
    if (!C.sig) { sigImg = null; return Promise.resolve(); }
    return new Promise(res => { const im = new Image(); im.onload = () => { sigImg = im; res(); }; im.onerror = () => { sigImg = null; res(); }; im.src = C.sig; });
  }

  /* ── 양식 그리기 (A5, 양식 기준 좌표 1748×2480) ── */
  let signRect = null;
  function draw(cv) {
    const L = signed() ? C.snap : live();
    const FONT = U.FONT, K = U.K;
    const c = cv.getContext('2d');
    cv.width = U.W; cv.height = U.H;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#fff'; c.fillRect(0, 0, U.W, U.H);
    c.setTransform(K, 0, 0, K, 0, -22 * K);
    c.strokeStyle = '#111'; c.lineCap = 'butt'; c.lineJoin = 'round';
    const ln = (x1, y1, x2, y2, w, col) => { c.strokeStyle = col || '#111'; c.lineWidth = w || 3; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.strokeStyle = '#111'; };
    const tx = (s, x, y, o) => {
      if (s === '' || s == null) return 0;
      o = o || {};
      let sz = o.size || 32; const wt = o.w || 400;
      c.font = wt + ' ' + sz + 'px ' + FONT;
      if (o.maxW) while (c.measureText(s).width > o.maxW && sz > 15) { sz -= 1; c.font = wt + ' ' + sz + 'px ' + FONT; }
      c.fillStyle = o.color || '#111'; c.textBaseline = 'middle'; c.textAlign = o.align || 'left';
      c.fillText(s, x, y);
      return c.measureText(s).width;
    };
    const wrap = (s, x, y, maxW, o) => {   // 줄바꿈해서 쓰고 쓴 줄 수를 돌려준다
      o = o || {}; const sz = o.size || 30, step = o.step || sz * 1.45;
      c.font = (o.w || 400) + ' ' + sz + 'px ' + FONT;
      const lines = []; let cur = '';
      Array.from(s).forEach(ch => {
        const t = cur + ch;
        if (c.measureText(t).width > maxW && cur) {
          const sp = cur.lastIndexOf(' ');
          if (ch !== ' ' && sp > cur.length * 0.55) { lines.push(cur.slice(0, sp)); cur = cur.slice(sp + 1) + ch; } else { lines.push(cur); cur = ch === ' ' ? '' : ch; }
        } else cur = t;
      });
      if (cur) lines.push(cur);
      lines.forEach((t, k) => tx(t, x, y + step * k, { size: sz, w: o.w, color: o.color }));
      return lines.length;
    };
    const vlab = (s, cx, y0, y1, size) => { const ch = Array.from(s), st = (y1 - y0) / ch.length; ch.forEach((t, k) => tx(t, cx, y0 + st * (k + .5), { size: size || 34, w: 600, align: 'center' })); };
    const circ = (x, y, on) => { c.lineWidth = 2.6; c.beginPath(); c.arc(x, y, 12, 0, 7); c.stroke(); if (on) { c.beginPath(); c.arc(x, y, 7, 0, 7); c.fillStyle = '#111'; c.fill(); } };
    const X0 = 95.5, X1 = 1652.5;

    /* 제목 */
    c.lineWidth = 4; c.strokeRect(X0, 95.5, X1 - X0, 127);
    tx('구난동의서', 874, 160, { size: 66, w: 800, align: 'center' });
    tx('화물자동차 운수사업법 시행규칙 제21조 · 구난(운송)을 시작하기 전에 최종 목적지까지의 총 운임·요금을 알리고 받는 동의서', 874, 252, { size: 26, w: 400, align: 'center', color: '#444', maxW: 1540 });

    /* 표: 구난 차량 / 구난 내용 */
    const T0 = 296, RH = 84, ROWS = 9, T1 = T0 + RH * ROWS;
    const col = [177.5, 392, 900, 1112];
    c.lineWidth = 4; c.strokeRect(X0, T0, X1 - X0, T1 - T0);
    ln(col[0], T0, col[0], T1, 3);
    for (let k = 1; k < ROWS; k++) ln(k === 3 ? X0 : col[0], T0 + RH * k, X1, T0 + RH * k, k === 3 ? 6 : 3);
    ln(col[1], T0, col[1], T1, 3);
    [0, 1, 6, 7, 8].forEach(r => { ln(col[2], T0 + RH * r, col[2], T0 + RH * (r + 1), 3); ln(col[3], T0 + RH * r, col[3], T0 + RH * (r + 1), 3); });
    vlab('구난차량', 136, T0, T0 + RH * 3, 32);
    vlab('구난내용', 136, T0 + RH * 3, T1, 32);
    const mid = r => T0 + RH * (r + .5);
    const L1 = (r, s) => tx(s, col[0] + 18, mid(r), { size: 30, w: 500, color: '#222', maxW: col[1] - col[0] - 26 });
    const L2 = (r, s) => tx(s, col[2] + 18, mid(r), { size: 30, w: 500, color: '#222', maxW: col[3] - col[2] - 26 });
    const V1 = (r, s, x2) => tx(s, (col[1] + (x2 || col[2])) / 2, mid(r) + 1, { size: 35, w: 700, color: '#000', align: 'center', maxW: (x2 || col[2]) - col[1] - 28 });
    const V2 = (r, s) => tx(s, (col[3] + X1) / 2, mid(r) + 1, { size: 35, w: 700, color: '#000', align: 'center', maxW: X1 - col[3] - 28 });
    L1(0, '차량번호'); V1(0, P.carNo); L2(0, '차 명'); V2(0, P.carName);
    L1(1, '구 분');
    ROLES.forEach((rl, k) => { const x = col[1] + 36 + k * 215; circ(x, mid(1), C.role === rl && !!C.custName); tx(rl, x + 24, mid(1), { size: 33, w: 600, color: '#111' }); });
    L2(1, '성 명'); V2(1, C.custName);
    L1(2, '연 락 처'); V1(2, U.fmtTel(P.phone), X1);
    L1(3, '출 발 지'); V1(3, P.from, X1);
    L1(4, '경 유 지'); V1(4, P.via, X1);
    L1(5, '최종 목적지'); V1(5, P.to, X1);
    L1(6, '견인거리'); V1(6, L.km > 0 ? L.km + ' km' : ''); L2(6, '견인차 번호'); V2(6, P.towCarNo);
    L1(7, '운송종사자'); V1(7, P.worker); L2(7, '운송사업자'); V2(7, P.sName);
    L1(8, '사업자번호'); V1(8, U.showReg(P.sReg)); L2(8, '연 락 처'); V2(8, U.fmtTel(P.sTel));

    /* 총 운임·요금 */
    const nl = Math.max(L.lines.length, 1);
    const boxH = Math.max(340, Math.min(600, 104 + nl * 52 + 74));   // 내역이 적으면 상자를 줄이고, 남는 만큼 서명 칸을 키운다
    const B0 = T1 + 26, B1 = B0 + boxH, HB = B0 + 104;
    c.lineWidth = 4; c.strokeRect(X0, B0, X1 - X0, B1 - B0);
    tx('최종 목적지까지의 총 운임·요금', 122, B0 + 38, { size: 37, w: 800 });
    tx('부가가치세 포함', 122, B0 + 80, { size: 26, w: 400, color: '#444' });
    tx(num(L.total) + '원', X1 - 30, B0 + 54, { size: 66, w: 800, align: 'right' });
    ln(X0, HB, X1, HB, 5);
    const n = Math.max(L.lines.length, 1), area = B1 - HB - 60;
    const step = Math.min(52, area / n), fs = Math.min(32, Math.max(22, step * .62));
    L.lines.forEach((l, k) => {
      const y = HB + step * (k + .5) + 8;
      const w = tx(l.label, 122, y, { size: fs, w: 600, color: '#111', maxW: 760 });
      if (l.sub) tx(l.sub, 122 + w + 14, y, { size: fs * .76, w: 400, color: '#555', maxW: 1170 - (122 + w + 14) });
      tx(num(l.amount) + '원', X1 - 30, y, { size: fs, w: 700, align: 'right' });
      if (k < L.lines.length - 1) ln(122, HB + step * (k + 1) + 8, X1 - 30, HB + step * (k + 1) + 8, 1.4, '#ccc');
    });
    if (!L.lines.length) tx(L.need || '금액을 계산해 주세요', 122, HB + 40, { size: 30, w: 500, color: '#777' });
    tx(L.manual
      ? '※ 기본 산출은 국토교통부 신고·수리 구난형 특수자동차 운임·요금표(2020.10.1. 시행) 기준 · 일부 수정 항목은 현장 협의·증빙 기준 · 실비는 할증 없음'
      : '※ 국토교통부 신고·수리 구난형 특수자동차 운임·요금표(2020.10.1. 시행) 기준 · 실비(도선료·통행료 등)는 할증 없음',
      874, B1 - 28, { size: 23, w: 400, align: 'center', color: '#555', maxW: 1500 });

    /* 동의 내용 */
    const G0 = B1 + 22, G1 = G0 + 330;
    c.lineWidth = 4; c.strokeRect(X0, G0, X1 - X0, G1 - G0);
    tx('동의 내용', 122, G0 + 38, { size: 34, w: 800 });
    const box = (x, y, on) => {
      c.lineWidth = 3.2; c.strokeRect(x, y - 18, 36, 36);
      if (on) { c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(x + 7, y); c.lineTo(x + 16, y + 10); c.lineTo(x + 31, y - 10); c.stroke(); c.lineCap = 'butt'; }
    };
    box(122, G0 + 98, signed());
    const n1 = wrap('본인은 구난(운송)을 시작하기 전에 위 최종 목적지까지의 총 운임·요금을 안내받았으며, 이에 동의하여 구난을 요청합니다.', 182, G0 + 92, 1430, { size: 31, w: 600, step: 44 });
    const y2 = G0 + 92 + 44 * n1 + 40;
    box(122, y2 + 6, signed());
    tx('개인정보 수집·이용에 동의합니다.', 182, y2, { size: 31, w: 600 });
    wrap('수집 항목: 성명, 연락처, 서명 · 이용 목적: 구난 동의 확인과 요금 분쟁 예방 · 보관: 분쟁 해결과 관련 법령에서 정한 기간 · 동의하지 않을 수 있으나, 동의하지 않으면 이 동의서를 작성할 수 없습니다.', 182, y2 + 42, 1430, { size: 25, w: 400, color: '#444', step: 35 });

    /* 서명 */
    const S0 = G1 + 22, S1 = S0 + 318 + (600 - boxH), SM = 900;
    c.lineWidth = 4; c.strokeRect(X0, S0, X1 - X0, S1 - S0);
    signRect = { x0: X0 * K, y0: (S0 - 22) * K, x1: X1 * K, y1: (S1 - 22) * K };   // 미리보기에서 서명란을 눌렀는지 알아보는 자리(그림 좌표)
    ln(SM, S0, SM, S1, 3);
    const rh = (S1 - S0) / 3;
    ln(X0, S0 + rh, SM, S0 + rh, 3); ln(X0, S0 + rh * 2, SM, S0 + rh * 2, 3);
    ln(392, S0, 392, S1, 3);
    const sy = k => S0 + rh * (k + .5);
    tx('서명 일시', 122, sy(0), { size: 30, w: 500, color: '#222' });
    tx(signed() ? stamp(C.signedAt) : '', (392 + SM) / 2, sy(0) + 1, { size: 36, w: 700, color: '#000', align: 'center', maxW: SM - 424 });
    tx(C.role + ' 성명', 122, sy(1), { size: 30, w: 500, color: '#222', maxW: 260 });
    tx(C.custName, (392 + SM) / 2, sy(1) + 1, { size: 38, w: 700, color: '#000', align: 'center', maxW: SM - 424 });
    tx('운송종사자', 122, sy(2), { size: 30, w: 500, color: '#222' });
    tx(P.worker, (392 + SM) / 2, sy(2) + 1, { size: 36, w: 700, color: '#000', align: 'center', maxW: SM - 424 });
    tx('(서명)', SM + 22, S0 + 34, { size: 28, w: 500, color: '#555' });
    if (sigImg && signed()) {
      const aw = X1 - SM - 70, ah = S1 - S0 - 70, sc = Math.min(aw / sigImg.width, ah / sigImg.height, 1.6);
      const w = sigImg.width * sc, h = sigImg.height * sc;
      c.drawImage(sigImg, SM + (X1 - SM - w) / 2, S0 + 54 + (ah - h) / 2 + 8, w, h);
    }

    /* 아래 */
    tx('※ 구난(운송)을 시작하기 전에 작성하며, 사본(스캔본)은 고객에게 드립니다. 서명 일시는 기기 시각 기준입니다.', 874, S1 + 34, { size: 24, w: 400, align: 'center', color: '#555', maxW: 1560 });
    if (signed()) tx('전자서명 ' + docId(C.signedAt), 874, S1 + 68, { size: 24, w: 500, align: 'center', color: '#555' });
  }

  /* ── 파일 내보내기 ── */
  const fileBase = () => {
    const d = (signed() ? C.signedAt.slice(0, 10) : U.today()).replace(/-/g, '');
    const no = String(P.carNo || '').replace(/[^0-9A-Za-zㄱ-힝]/g, '');
    return '구난동의서_' + d + (no ? '_' + no : '');
  };
  async function run(kind) {
    await U.fonts(); await loadSig(); draw(cv);
    const name = fileBase();
    try {
      if (kind === 'png') {
        const r = await U.deliver(await U.toBlob(cv, 'image/png'), name + '.png', '구난동의서');
        if (r === 'saved') A.toast('스캔본 이미지를 저장했습니다');
        if (r === 'shared' && signed() && window.TowBox && TowBox.markSent) await TowBox.markSent(TowBox.consentId());
      } else {
        const jb = await U.toBlob(cv, 'image/jpeg', 0.92);
        const pdf = U.pdfFromJpeg(new Uint8Array(await jb.arrayBuffer()), cv.width, cv.height);
        const r = await U.deliver(pdf, name + '.pdf', '구난동의서');
        if (r === 'saved') A.toast('PDF를 저장했습니다');
        if (r === 'shared' && signed() && window.TowBox && TowBox.markSent) await TowBox.markSent(TowBox.consentId());
      }
    } catch (e) { A.toast('만들지 못했습니다. 다시 눌러 주세요'); }
  }
  async function doPrint() {
    await U.fonts(); await loadSig(); draw(cv);
    const blob = await U.toBlob(cv, 'image/png');
    let pa = $('#printArea');
    if (!pa) { pa = document.createElement('div'); pa.id = 'printArea'; pa.innerHTML = '<img id="printImg" alt="">'; document.body.appendChild(pa); }
    const img = $('#printImg'), url = URL.createObjectURL(blob);
    img.onload = () => { setTimeout(() => window.print(), 50); };
    window.addEventListener('afterprint', () => URL.revokeObjectURL(url), { once: true });
    img.src = url;
  }

  /* ── 화면 ── */
  let panel, cv, sign, rt = 0;
  /* 서명이 아직 없거나(또는 서명한 뒤 내용이 바뀌어 다시 받아야 할 때) 미리보기의 서명란을 깜빡여서 여기를 누르라고 알려 준다 */
  function blink() {
    const el = panel && $('#csBlink', panel);
    if (!el || !cv || !signRect || !cv.width) return;
    el.hidden = signed() && !stale();
    el.style.left = (signRect.x0 / cv.width * 100) + '%';
    el.style.top = (signRect.y0 / cv.height * 100) + '%';
    el.style.width = ((signRect.x1 - signRect.x0) / cv.width * 100) + '%';
    el.style.height = ((signRect.y1 - signRect.y0) / cv.height * 100) + '%';
  }
  const paint = () => { const w = panel && $('#csEditWarn', panel); if (w) w.hidden = !A.result().manual; U.fonts().then(loadSig).then(() => { if (cv) { draw(cv); blink(); } }); };
  const repaint = () => { clearTimeout(rt); rt = setTimeout(paint, 120); };

  const FIELDS = [
    ['P', 'carNo', '차량번호', 'text', '예) 12가3456'], ['P', 'carName', '차명', 'text', '예) 그랜저'], ['P', 'phone', '연락처', 'tel', ''],
    ['P', 'from', '출발지 (견인지)', 'text', ''], ['P', 'via', '경유지', 'text', ''], ['P', 'to', '최종 목적지 (도착지)', 'text', ''],
    ['P', 'towCarNo', '견인차 차량번호', 'text', ''], ['P', 'worker', '운송종사자(작업자)명', 'text', '']
  ];
  const fieldHtml = f => `<label class="fld" for="cs_${f[1]}"><span class="fl">${f[2]}</span><span class="fi"><input id="cs_${f[1]}" data-cs="${f[1]}" type="${f[3]}"${f[4] ? ` placeholder="${f[4]}"` : ''} autocomplete="off"></span></label>${window.TowGeo ? window.TowGeo.chips(f[1], 'cs_' + f[1]) : ''}`;
  const roleHtml = `<div class="fld"><span class="fl">고객 구분</span><div class="pick" data-role>${ROLES.map(r => `<button type="button" data-v="${r}" aria-pressed="false">${r}</button>`).join('')}</div></div>`;
  const nameHtml = `<label class="fld" for="cs_name"><span class="fl">고객 성명</span><span class="fi"><input id="cs_name" data-csname type="text" autocomplete="off" placeholder="고객이 직접 적어도 돼요"></span></label>`;

  function build() {
    panel = document.createElement('section');
    panel.id = 'cs'; panel.className = 'docpanel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-label', '구난동의서');
    panel.innerHTML = `
      <header class="dtop"><button type="button" class="tbtn sq" id="csClose" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button><h2>구난동의서</h2></header>
      <div class="dbody">
        <p class="dwarn" id="csEditWarn" role="alert" hidden>금액을 직접 고친 항목이 있어요. 법정 기준 외 수정 금액은 보험사 협의 및 현장 사진 증빙이 필요합니다.</p>
        <div class="dpv"><div class="pvbox"><div class="pvw"><canvas id="csCv" aria-label="구난동의서 미리보기"></canvas><i class="cs-blink" id="csBlink" hidden aria-hidden="true"><b>여기를 눌러 서명</b></i></div></div><button type="button" class="zoom" id="csZoom">크게 보기</button></div>
        <div class="dform">
          <p class="cs-warn" id="csWarn" hidden></p>
          <p class="cs-ok" id="csOkMsg" hidden></p>
          <button type="button" class="btn wide cs-next" id="csNext" style="display:none">구난 기록 열기<small>작업 중 · 사진 · 내용</small></button>
          <p class="hint cs-tap">미리보기의 서명 칸을 눌러도 바로 서명 화면이 열려요.</p>
          <button type="button" class="btn wide" id="csSignBtn">고객 서명 받기<small>금액을 보여 주고 폰에서 바로 서명</small></button>
          <details class="dg" open data-g="csinfo"><summary>차량·구난 정보</summary><p class="hint">표준계산서와 같이 저장돼요. 적은 내용은 자동 저장돼요.</p><div class="dfs">${FIELDS.map(fieldHtml).join('')}${roleHtml}${nameHtml}</div></details>
          <button type="button" class="dclear" id="csClear">이번 건 서명·정보 지우기</button>
          <p class="dnote">운송사업자(상호·사업자번호·연락처)는 표준계산서 화면의 「공급자 (우리 회사)」에 적어 두면 여기에도 나와요. 서명한 뒤 금액·차량·목적지를 바꾸면 다시 서명을 받아야 해요. 작업 중인 서명은 위 버튼을 누르거나 날이 바뀌면 지워지고, 서명을 받으면 완성된 동의서가 「내 서류함」에 저장돼요(지우는 것도 서류함에서).</p>
        </div>
      </div>
      <footer class="dact"><button type="button" class="btn" id="csShare">스캔본 보내기</button><button type="button" class="btn ghost" id="csPdf">PDF</button><button type="button" class="btn ghost" id="csPrint">인쇄</button></footer>`;
    document.body.appendChild(panel);
    cv = $('#csCv');
    /* 미리보기의 서명란을 누르면 바로 서명 화면 */
    cv.addEventListener('click', e => {
      if (!signRect) return;
      const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * cv.width / r.width, y = (e.clientY - r.top) * cv.height / r.height;
      if (x < signRect.x0 || x > signRect.x1 || y < signRect.y0 || y > signRect.y1) return;
      if (signed() && !stale()) { A.toast('이미 서명받았어요. 다시 받으려면 아래 「다시 서명 받기」를 눌러 주세요'); return; }
      openSign();
    });

    sign = document.createElement('section');
    sign.id = 'csSign'; sign.className = 'docpanel csign'; sign.hidden = true;
    sign.setAttribute('role', 'dialog'); sign.setAttribute('aria-modal', 'true'); sign.setAttribute('aria-label', '고객 서명');
    sign.innerHTML = `
      <header class="dtop"><button type="button" class="tbtn sq" id="csSignX" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button><h2>구난 동의</h2></header>
      <div class="dbody"><div class="dform">
        <div class="cs-amt"><span>최종 목적지까지 총 운임·요금 <small>부가세 포함</small></span><b id="csAmt">0원</b><em id="csRoute"></em></div>
        <div class="cs-lines" id="csLines"></div>
        <label class="cs-ck"><input type="checkbox" id="csA1"><span class="ckb" aria-hidden="true"></span><span class="cst">위 총 운임·요금을 안내받았고, 구난(운송)에 동의합니다.</span></label>
        <label class="cs-ck"><input type="checkbox" id="csA2"><span class="ckb" aria-hidden="true"></span><span class="cst">개인정보(성명·연락처·서명) 수집·이용에 동의합니다.<small>목적: 구난 동의 확인과 요금 분쟁 예방 · 보관: 분쟁 해결과 관련 법령에서 정한 기간</small></span></label>
        <div class="dg cs-who">${nameHtml.replace('id="cs_name"', 'id="cs_name2"').replace('for="cs_name"', 'for="cs_name2"').replace('data-csname', 'data-csname2')}${roleHtml.replace('data-role', 'data-role2')}</div>
        <div class="cs-pad" id="csPadBox"><canvas id="csPad" aria-label="서명 칸"></canvas><span class="cs-ph" id="csPh">여기에 손가락으로 서명해 주세요</span><button type="button" class="cs-redo" id="csRedo">다시 쓰기</button></div>
      </div></div>
      <footer class="dact two"><button type="button" class="btn ghost" id="csCancel">취소</button><button type="button" class="btn" id="csDone">동의하고 서명 완료</button></footer>`;
    document.body.appendChild(sign);

    /* 입력칸 */
    $$('[data-cs]', panel).forEach(inp => inp.addEventListener('input', () => { P[inp.dataset.cs] = inp.value; D.save(); status(); repaint(); }));
    $('[data-csname]', panel).addEventListener('input', e => { C.custName = e.target.value; save(); status(); repaint(); });
    $('[data-csname2]', sign).addEventListener('input', e => { C.custName = e.target.value; save(); });
    [panel, sign].forEach(root => root.addEventListener('click', e => {
      const b = e.target.closest('.pick button'); if (!b || b.parentElement.dataset.role == null && b.parentElement.dataset.role2 == null) return;
      C.role = b.dataset.v; save(); sync(); status(); repaint();
    }));
    $('#csClose', panel).addEventListener('click', close);
    $('#csZoom', panel).addEventListener('click', () => { const z = panel.classList.toggle('zoomed'); $('#csZoom').textContent = z ? '작게 보기' : '크게 보기'; });
    $('#csShare', panel).addEventListener('click', () => run('png'));
    $('#csPdf', panel).addEventListener('click', () => run('pdf'));
    $('#csPrint', panel).addEventListener('click', doPrint);
    $('#csSignBtn', panel).addEventListener('click', openSign);
    panel.addEventListener('keydown', e => { if (e.key === 'Escape' && sign.hidden) close(); });
    window.addEventListener('popstate', () => { if (sign && !sign.hidden) { hideSign(); return; } if (panel && !panel.hidden && !(history.state && (history.state.cs || history.state.rc))) hide(); });
    const clr = $('#csClear', panel); let armed = 0;
    clr.addEventListener('click', () => {
      if (!armed) {
        clr.textContent = '한 번 더 누르면 지워요'; clr.classList.add('armed');
        armed = setTimeout(() => { armed = 0; clr.textContent = '이번 건 서명·정보 지우기'; clr.classList.remove('armed'); }, 3000);
        return;
      }
      clearTimeout(armed); armed = 0; clr.textContent = '이번 건 서명·정보 지우기'; clr.classList.remove('armed');
      wipe(); sync(); status(); paint(); A.toast('이번 건 동의서와 서명을 지웠습니다');
    });

    /* 서명 화면 */
    $('#csSignX', sign).addEventListener('click', closeSign);
    $('#csCancel', sign).addEventListener('click', closeSign);
    $('#csDone', sign).addEventListener('click', finishSign);
    $('#csRedo', sign).addEventListener('click', clearPad);
    /* 두 동의를 다 체크하면 서명판이 화면 가운데로 올라온다 */
    const toPad = () => { if ($('#csA1', sign).checked && $('#csA2', sign).checked) { const b = $('#csPadBox', sign); if (b && b.scrollIntoView) b.scrollIntoView({ behavior: 'smooth', block: 'center' }); } };
    $('#csA1', sign).addEventListener('change', toPad); $('#csA2', sign).addEventListener('change', toPad);
    initPad();
  }

  /* 서명판 */
  let pad, pc, ink = null, dpr = 1;
  function initPad() {
    pad = $('#csPad', sign); pc = pad.getContext('2d');
    ink = { n: 0, len: 0, x0: 1e9, y0: 1e9, x1: -1, y1: -1 };
    let down = false, prev = null, lastMid = null;
    const pos = e => { const r = pad.getBoundingClientRect(); return { x: (e.clientX - r.left) * dpr, y: (e.clientY - r.top) * dpr }; };
    const lw = () => 4.2 * dpr;
    const bump = p => { ink.x0 = Math.min(ink.x0, p.x); ink.y0 = Math.min(ink.y0, p.y); ink.x1 = Math.max(ink.x1, p.x); ink.y1 = Math.max(ink.y1, p.y); };
    pad.addEventListener('pointerdown', e => {
      e.preventDefault(); down = true; try { pad.setPointerCapture(e.pointerId); } catch (er) {}
      const p = pos(e); prev = p; lastMid = p; bump(p); ink.n++;
      pc.fillStyle = '#0b0b0b'; pc.beginPath(); pc.arc(p.x, p.y, lw() / 2, 0, 7); pc.fill();
      $('#csPh', sign).hidden = true;
    });
    pad.addEventListener('pointermove', e => {
      if (!down) return; e.preventDefault();
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      (evs.length ? evs : [e]).forEach(ev => {
        const p = pos(ev), mid = { x: (prev.x + p.x) / 2, y: (prev.y + p.y) / 2 };
        pc.strokeStyle = '#0b0b0b'; pc.lineWidth = lw(); pc.lineCap = 'round'; pc.lineJoin = 'round';
        pc.beginPath(); pc.moveTo(lastMid.x, lastMid.y); pc.quadraticCurveTo(prev.x, prev.y, mid.x, mid.y); pc.stroke();
        ink.len += Math.hypot(p.x - prev.x, p.y - prev.y); bump(p);
        lastMid = mid; prev = p;
      });
    });
    const up = e => { if (!down) return; down = false; try { pad.releasePointerCapture(e.pointerId); } catch (er) {} };
    pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
  }
  function sizePad() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    const r = pad.parentElement.getBoundingClientRect();
    const h = Math.round(Math.max(300, Math.min(520, window.innerHeight * 0.46)));   // 서명판은 화면의 거의 절반 — 손가락으로 크게 쓰기 편하게
    pad.width = Math.max(300, Math.round(r.width * dpr)); pad.height = Math.round(h * dpr);
    pad.style.height = h + 'px';
    clearPad();
  }
  function clearPad() {
    pc.clearRect(0, 0, pad.width, pad.height);
    ink = { n: 0, len: 0, x0: 1e9, y0: 1e9, x1: -1, y1: -1 };
    const ph = $('#csPh', sign); if (ph) ph.hidden = false;
  }
  const hasInk = () => ink.n > 0 && ink.len > 40 * dpr && (ink.x1 - ink.x0) > 24 * dpr;
  function padPng() {   // 서명이 있는 부분만 잘라 투명 배경 PNG 로
    const m = 10 * dpr, x = Math.max(0, ink.x0 - m), y = Math.max(0, ink.y0 - m);
    const w = Math.min(pad.width - x, ink.x1 - ink.x0 + m * 2), h = Math.min(pad.height - y, ink.y1 - ink.y0 + m * 2);
    const sc = Math.min(1, 900 / w);
    const o = document.createElement('canvas'); o.width = Math.max(1, Math.round(w * sc)); o.height = Math.max(1, Math.round(h * sc));
    o.getContext('2d').drawImage(pad, x, y, w, h, 0, 0, o.width, o.height);
    return o.toDataURL('image/png');
  }

  function sync() {
    $$('[data-cs]', panel).forEach(inp => { if (document.activeElement !== inp) inp.value = P[inp.dataset.cs] || ''; });
    const n1 = $('[data-csname]', panel), n2 = $('[data-csname2]', sign);
    if (document.activeElement !== n1) n1.value = C.custName;
    if (document.activeElement !== n2) n2.value = C.custName;
    $$('.pick button', panel).concat($$('.pick button', sign)).forEach(b => b.setAttribute('aria-pressed', String(C.role === b.dataset.v)));
  }
  function status() {
    if (!panel) return;
    blink();
    const warn = $('#csWarn'), ok = $('#csOkMsg'), btn = $('#csSignBtn');
    const st = stale();
    warn.hidden = !st; ok.hidden = !(signed() && !st);
    if (st) {
      const nowT = live().total;
      warn.textContent = '서명한 뒤 내용이 바뀌었어요' + (nowT !== C.snap.total ? ` (금액 ${num(C.snap.total)}원 → ${num(nowT)}원)` : '') + '. 바뀐 내용으로 다시 서명을 받아 주세요.';
    }
    if (signed() && !st) ok.textContent = '서명 받음 · ' + stamp(C.signedAt) + ' · ' + C.custName + '(' + C.role + ') · 총 ' + num(C.snap.total) + '원';
    btn.firstChild.textContent = signed() ? '다시 서명 받기' : '고객 서명 받기';
    const sent = signed() && !st, ft = $('.dact', panel), nx = $('#csNext', panel);
    if (ft) ft.style.display = sent ? '' : 'none';   // 서명 전에는 동의서만 — 보내기 버튼은 서명을 받은 뒤에 나온다
    if (nx) nx.style.display = sent ? '' : 'none';
    stageSync();
  }

  function open() {
    if (!panel) build();
    fromCs = false; dockSync();
    sync(); status();
    panel.hidden = false;
    document.documentElement.classList.add('doc-open');
    try { history.pushState({ cs: 1 }, ''); } catch (e) {}
    paint();
    $('#csClose', panel).focus();
  }
  function hide() { panel.hidden = true; document.documentElement.classList.remove('doc-open'); }
  function close() { if (history.state && history.state.cs) history.back(); else hide(); }

  function openSign() {
    const L = live();
    if (L.need || !(L.total > 0)) {
      A.toast(L.need ? '먼저 계산기에서 ' + L.need : '먼저 계산기에서 금액을 계산해 주세요');
      if (window.TowNav && TowNav.view() !== 'calc') { close(); setTimeout(() => { TowNav.go('calc'); fromCs = true; dockSync(); }, 350); }   // 홈에서 눌렀으면 계산 화면으로 보내 준다(계산이 끝나면 아래 버튼으로 돌아온다)
      return;
    }
    sign.hidden = false;
    try { history.pushState({ cs: 2 }, ''); } catch (e) {}
    $('#csAmt', sign).textContent = num(L.total) + '원';
    const route = [P.from, P.via, P.to].filter(Boolean).join(' → ');
    $('#csRoute', sign).textContent = route; $('#csRoute', sign).hidden = !route;
    $('#csLines', sign).innerHTML = L.lines.map(l => `<div class="${l.kind || ''}"><span>${l.label}${l.sub ? `<small>${l.sub}</small>` : ''}</span><b>${num(l.amount)}원</b></div>`).join('');
    $('#csA1', sign).checked = false; $('#csA2', sign).checked = false;
    sync(); sizePad();
    $('.dbody', sign).scrollTop = 0;
  }
  function hideSign() { sign.hidden = true; }
  function closeSign() { if (history.state && history.state.cs === 2) history.back(); else hideSign(); }
  function finishSign() {
    const name = (C.custName || '').trim();
    const miss = [];
    if (!$('#csA1', sign).checked || !$('#csA2', sign).checked) miss.push('동의 두 가지를 체크');
    if (!name) miss.push('성명 입력');
    if (!hasInk()) miss.push('서명');
    if (miss.length) { A.toast(miss.join(', ') + '해 주세요'); return; }
    const L = live();
    C.custName = name;
    C.snap = { total: L.total, km: L.km, manual: !!L.manual, lines: L.lines, fp: '' };
    C.snap.fp = fp(L);
    C.sig = padPng(); C.signedAt = new Date().toISOString();
    save();
    loadSig().then(() => {
      closeSign(); sync(); status(); paint();
      A.toast('서명을 받았습니다. 서류함에도 저장했어요');
      if (!(window.TowBox && TowBox.editing && TowBox.editing('consent'))) setTimeout(openRec, 350);   // 서명이 끝나면 바로 구난 기록 화면을 새로 연다(저장한 서류를 고쳐 다시 서명한 때는 열지 않는다)
      if (window.TowBox) U.fonts().then(() => { const oc = document.createElement('canvas'); draw(oc); TowBox.saveConsent(oc); });
    });
  }


  /* ── 구난 기록 — 서명이 끝난 뒤 작업하면서 적는 화면(작업 내용·시각·현장 사진). 적은 내용은 표준계산서에 그대로 들어간다 ── */
  const RLS = 'tc.rec';
  let rc = null, rphui = null;
  const recDone = () => { try { const s = JSON.parse(localStorage.getItem(RLS) || 'null'); return !!(s && s.day === U.today() && s.done); } catch (e) { return false; } };
  const setDone = v => { try { localStorage.setItem(RLS, JSON.stringify({ day: U.today(), done: !!v })); } catch (e) {} stageSync(); };
  D.hooks.push(() => { setDone(false); if (rc) rsync(); });
  const RF = [['startDT', '견인 시작 일시', 'dt'], ['endDT', '견인 도착 일시', 'dt'], ['lowerWork', '하체작업 내용', 'text', ''], ['safetyNote', '안전조치 내용', 'text', '비우면 자동으로 적어요'], ['craneState', '구난 상태', 'sel'], ['winchNote', '윈치 작업 내용', 'text', '']];
  const CRANE = ['전복', '전도', '추락'];
  const nowLocal = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()); };
  const rfield = f => f[2] === 'sel'
    ? `<div class="fld"><span class="fl">${f[1]}</span><div class="pick" data-rsel="${f[0]}">${CRANE.map(o => `<button type="button" data-v="${o}" aria-pressed="false">${o}</button>`).join('')}</div></div>`
    : `<label class="fld" for="rc_${f[0]}"><span class="fl">${f[1]}</span><span class="fi"><input id="rc_${f[0]}" data-rc="${f[0]}" type="${f[2] === 'dt' ? 'datetime-local' : 'text'}"${f[3] ? ` placeholder="${f[3]}"` : ''} autocomplete="off">${f[2] === 'dt' ? `<button type="button" class="rc-now" data-now="${f[0]}">지금</button>` : ''}</span></label>`;
  function rsync() {
    if (!rc) return;
    $$('[data-rc]', rc).forEach(inp => { if (document.activeElement !== inp) inp.value = P[inp.dataset.rc] || ''; });
    $$('[data-rsel]', rc).forEach(box => $$('button', box).forEach(b => b.setAttribute('aria-pressed', String(P[box.dataset.rsel] === b.dataset.v))));
    const el = $('#rcSum', rc), L = signed() ? C.snap : live();
    const top = [String(P.carNo || '').trim() || '차량번호 미입력', [P.from, P.to].filter(Boolean).join(' → ')].filter(Boolean).join(' · ');
    el.innerHTML = '<span><b></b><small></small></span><strong></strong>';
    $('b', el).textContent = top;
    $('small', el).textContent = signed() ? (stale() ? '서명 뒤 금액이 바뀌었어요 · 다시 서명 필요' : '서명 받음 · ' + stamp(C.signedAt) + ' · ' + C.custName) : '아직 서명 전';
    $('strong', el).textContent = num(L.total) + '원';
  }
  function buildRec() {
    rc = document.createElement('section');
    rc.id = 'rc'; rc.className = 'docpanel'; rc.hidden = true;
    rc.setAttribute('role', 'dialog'); rc.setAttribute('aria-modal', 'true'); rc.setAttribute('aria-label', '구난 기록');
    rc.innerHTML = `
      <header class="dtop"><button type="button" class="tbtn sq" id="rcClose" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button><h2>구난 기록</h2></header>
      <div class="dbody">
        <div class="dsum" id="rcSum" aria-live="polite"></div>
        <p class="rc-t">작업하면서 적는 화면이에요. 사진과 내용은 이 폰에 저장되고, 계산서를 만들 때 그대로 들어가요.</p>
        <div id="rcPho" class="dpho"></div>
        <div class="dform"><details class="dg" open><summary>작업 기록</summary><div class="dfs">${RF.map(rfield).join('')}</div></details></div>
      </div>
      <footer class="dact two"><button type="button" class="btn ghost" id="rcLater">닫기</button><button type="button" class="btn" id="rcDone">작업 끝 · 계산서 만들기</button></footer>`;
    document.body.appendChild(rc);
    $$('[data-rc]', rc).forEach(inp => inp.addEventListener('input', () => { P[inp.dataset.rc] = inp.value; D.save(); }));
    rc.addEventListener('click', e => {
      const n = e.target.closest('[data-now]');
      if (n) { const k = n.dataset.now; P[k] = nowLocal(); D.save(); rsync(); return; }
      const b = e.target.closest('[data-rsel] button'); if (!b) return;
      const k = b.parentElement.dataset.rsel; P[k] = P[k] === b.dataset.v ? '' : b.dataset.v; D.save(); rsync();
    });
    $('#rcClose', rc).addEventListener('click', closeRec);
    $('#rcLater', rc).addEventListener('click', closeRec);
    $('#rcDone', rc).addEventListener('click', () => { setDone(true); D.open(); });
    rc.addEventListener('keydown', e => { if (e.key === 'Escape') closeRec(); });
    window.addEventListener('popstate', () => {
      const s = history.state || {};
      if (rc && !rc.hidden && !s.rc) hideRec();
      else if (rc && !rc.hidden) setTimeout(() => document.documentElement.classList.add('doc-open'), 0);
    });
  }
  function openRec() {
    if (!rc) buildRec();
    rsync();
    if (!rphui && window.TowBox && TowBox.photoUI) rphui = TowBox.photoUI($('#rcPho', rc), () => 'draft');
    if (rphui) rphui.render();
    rc.hidden = false;
    document.documentElement.classList.add('doc-open');
    try { history.pushState({ rc: 1 }, ''); } catch (e) {}
    $('.dbody', rc).scrollTop = 0;
    $('#rcClose', rc).focus();
  }
  function hideRec() { rc.hidden = true; if (!document.querySelector('.docpanel:not([hidden])')) document.documentElement.classList.remove('doc-open'); }
  function closeRec() { if (history.state && history.state.rc) history.back(); else hideRec(); }

  /* 홈의 「구난동의서 · 구난 기록」 줄에 지금 상태를 보여 준다 */
  function stageSync() {
    const a = $('#hCsSub'), b = $('#hRecSub');
    if (a) a.textContent = signed() ? (stale() ? '금액이 바뀌었어요 · 다시 서명' : '서명 받음 · ' + (C.custName || '')) : '출발 전 · 고객 서명';
    if (b) b.textContent = recDone() ? '기록 완료' : '작업 중 · 사진 · 내용';
  }
  /* 계산 화면 아래는 「계산서 만들기」 하나만 둔다. 홈에서 구난동의서를 열었다가 금액이 없어 계산 화면으로 온 경우에만 「구난동의서로 돌아가기」를 보여 준다 */
  let fromCs = false;
  function dockSync() { const a = $('#csBtn'), b = $('#docBtn'); if (a) a.hidden = !fromCs; if (b) b.hidden = fromCs; }
  (function () {
    const dk = $('#dock');
    if (dk && window.MutationObserver) new MutationObserver(() => { if (dk.hidden) fromCs = false; dockSync(); }).observe(dk, { attributes: true, attributeFilter: ['hidden'] });
  })();

  window.TowConsent = { open, close, draw, live, state: C, stage: stageSync };
  window.TowRec = { open: openRec, close: closeRec };
  const btn = $('#csBtn');
  if (btn) btn.addEventListener('click', open);
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#csNext')) openRec(); });
  stageSync(); dockSync();
})();
