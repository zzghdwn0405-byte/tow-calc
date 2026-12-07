/* 계산기 첫 화면의 「이미지로 보내기」·「이미지 저장」 — 견인비 영수증을 카드 모양 이미지(PNG)로 만든다.
   공유: Web Share API(files)로 폰의 공유 창을 열어 문자·카톡으로 바로 보낸다. 안 되는 환경은 이미지 파일 저장으로 바꾼다.
   표준계산서·구난동의서의 「스캔본 보내기」와는 별개다(그쪽 파일·서류함 저장은 건드리지 않는다). */
(function () {
  'use strict';
  const A = window.TowApp, D = window.TowDoc;
  const $ = s => document.querySelector(s);
  if (!A || !D || !D.util) { ['#imgBtn'].forEach(s => { const b = $(s); if (b) b.hidden = true; }); return; }
  const U = D.util, FONT = U.FONT;
  const W = 1080, PAD = 40, CW = W - PAD * 2, IN = 56;      // 이미지 너비 · 바깥 여백 · 카드 너비 · 카드 안쪽 여백
  const C = { bg: '#E9ECE4', card: '#FFFFFF', head: '#0A6B47', ink: '#14191C', ink2: '#434B51', ink3: '#6A737A', line: '#D5D9D0', wash: '#F1F3EE' };
  const won = n => Number(n || 0).toLocaleString('ko-KR') + '원';

  function dateText(s) {
    const m = String(s || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    return m ? m[1] + '년 ' + (+m[2]) + '월 ' + (+m[3]) + '일' : String(s || '');
  }
  const footer = manual => (manual
    ? '※ 기본 산출은 국토교통부 고시 구난형 특수자동차 운임·요금표(2020.10.1. 시행) 기준 · 일부 수정 항목은 현장 협의·증빙 기준 · 금액은 부가가치세 포함'
    : '※ 국토교통부 고시 구난형 특수자동차 운임·요금표(2020.10.1. 시행) 기준 · 금액은 부가가치세 포함');

  function rr(c, x, y, w, h, r, tl, tr, bl, br) {   // 모서리를 따로 둥글게 하는 사각형 경로
    c.beginPath();
    c.moveTo(x + (tl ? r : 0), y); c.lineTo(x + w - (tr ? r : 0), y);
    if (tr) c.arcTo(x + w, y, x + w, y + r, r); else c.lineTo(x + w, y);
    c.lineTo(x + w, y + h - (br ? r : 0));
    if (br) c.arcTo(x + w, y + h, x + w - r, y + h, r); else c.lineTo(x + w, y + h);
    c.lineTo(x + (bl ? r : 0), y + h);
    if (bl) c.arcTo(x, y + h, x, y + h - r, r); else c.lineTo(x, y + h);
    c.lineTo(x, y + (tl ? r : 0));
    if (tl) c.arcTo(x, y, x + r, y, r); else c.lineTo(x, y);
    c.closePath();
  }

  /* 한 번은 높이만 재고(draw=false), 한 번은 실제로 그린다. 같은 코드가 두 번 돌아서 높이가 어긋나지 않는다. */
  function layout(c, draw, d) {
    const font = (sz, w) => { c.font = (w || 500) + ' ' + sz + 'px ' + FONT; };
    const text = (s, x, y, sz, w, color, align) => {
      font(sz, w);
      if (!draw) return;
      c.fillStyle = color; c.textAlign = align || 'left'; c.textBaseline = 'alphabetic'; c.fillText(s, x, y);
    };
    const wrap = (s, maxW, sz, w) => {   // 띄어쓰기에서 줄을 바꾸고, 한 낱말이 너무 길 때만 글자 단위로 자른다
      font(sz, w); const out = [];
      String(s).split('\n').forEach(par => {
        let cur = '';
        par.split(/(\s+)/).forEach(tok => {
          if (!tok) return;
          if (c.measureText(cur + tok).width <= maxW) { cur += tok; return; }
          if (cur.trim()) { out.push(cur.trimEnd()); cur = ''; }
          if (!tok.trim()) return;
          if (c.measureText(tok).width <= maxW) { cur = tok; return; }
          for (const ch of tok) { if (c.measureText(cur + ch).width > maxW && cur) { out.push(cur); cur = ch; } else cur += ch; }
        });
        out.push(cur.trimEnd());
      });
      return out;
    };
    const rule = (y, dash, color, wd) => {
      if (!draw) return;
      c.save(); c.strokeStyle = color || C.line; c.lineWidth = wd || 2; c.setLineDash(dash ? [10, 9] : []);
      c.beginPath(); c.moveTo(PAD + IN, y); c.lineTo(PAD + CW - IN, y); c.stroke(); c.restore();
    };
    const L = PAD + IN, R = PAD + CW - IN, IW = R - L;
    let y = PAD;

    // ── 머리띠: 상호·연락처·날짜
    const headH = d.tel ? 216 : 190;
    if (draw) { c.fillStyle = C.head; rr(c, PAD, y, CW, headH, 36, true, true, false, false); c.fill(); }
    text('견인비 영수증', L, y + 62, 30, 600, 'rgba(255,255,255,.8)');
    text(d.name, L, y + 128, 56, 800, '#FFFFFF');
    if (d.tel) text(d.tel, L, y + 176, 32, 500, 'rgba(255,255,255,.85)');
    text(d.date, R, y + 62, 30, 600, 'rgba(255,255,255,.8)', 'right');
    y += headH;
    const bodyTop = y;
    if (draw) { c.fillStyle = C.card; rr(c, PAD, bodyTop, CW, d.cardBottom - bodyTop, 36, false, false, true, true); c.fill(); }   // 흰 카드 바탕은 글자보다 먼저

    // ── 개요(차량·구간)
    y += 50;
    d.info.forEach(([k, v]) => {
      const lines = wrap(v, IW - 210, 34, 700);
      text(k, L, y + 34, 30, 500, C.ink3);
      lines.forEach((ln, i) => text(ln, R, y + 34 + i * 46, 34, 700, C.ink, 'right'));
      y += Math.max(1, lines.length) * 46 + 14;
    });
    y += 14; rule(y, true); y += 46;

    // ── 항목별 금액
    d.lines.forEach(l => {
      const lw = IW - 280;
      const lab = wrap(l.label, lw, 36, 700);
      lab.forEach((ln, i) => text(ln, L, y + 36 + i * 46, 36, 700, C.ink));
      text(won(l.amount), R, y + 36 + (lab.length - 1) * 46, 36, 700, C.ink, 'right');
      y += lab.length * 46;
      if (l.sub) { wrap(l.sub, IW - 40, 27, 500).forEach(ln => { text(ln, L, y + 28, 27, 500, C.ink3); y += 38; }); }
      y += 26;
    });
    rule(y, false, C.ink, 4); y += 62;

    // ── 합계
    text('합계', L, y + 28, 40, 800, C.ink);
    text(won(d.total), R, y + 34, 76, 800, C.head, 'right');
    y += 76;
    text('부가가치세 포함', R, y + 22, 28, 500, C.ink3, 'right');
    y += 70; rule(y, true); y += 40;

    // ── 안내
    const notes = [footer(d.manual)];
    notes.forEach(n => wrap(n, IW, 26, 500).forEach(ln => { text(ln, W / 2, y + 26, 26, 500, C.ink3, 'center'); y += 38; }));
    y += 34;
    return { bodyTop, bottom: y };
  }

  function data() {
    const r = A.result(), P = D.P, T = window.TowFee.TIERS[r.tier - 1];
    const info = [];
    const car = [String(P.carName || '').trim(), String(P.carNo || '').trim()].filter(Boolean).join(' ');
    if (car) info.push(['차량', car]);
    info.push(['피견인차', (r.passenger ? '승용·12인승 이하 승합' : '화물·기타') + ' (' + T.name + ' ' + T.range + ')']);
    info.push(['작업', r.mode === 'tow' ? '견인' + (A.km() ? ' · ' + A.km() + 'km' : '') : '회차 (하체작업 후 견인 안 함)']);
    return {
      name: String(P.sName || '').trim() || '견인 요금',
      tel: String(P.sTel || '').trim(),
      date: dateText(P.date || U.today()),
      info, lines: r.lines, total: r.total, manual: !!r.manual
    };
  }

  /* 카드 이미지를 canvas 에 그린다 */
  function draw(cv) {
    const d = data();
    const m = document.createElement('canvas').getContext('2d');
    const bottom = layout(m, false, d).bottom;
    cv.width = W; cv.height = Math.ceil(bottom + PAD);
    const c = cv.getContext('2d');
    c.fillStyle = C.bg; c.fillRect(0, 0, W, cv.height);
    d.cardBottom = bottom;
    layout(c, true, d);
    return cv;
  }

  const fileName = () => {
    const P = D.P, dt = String(P.date || U.today()).replace(/\D/g, '').slice(0, 8);
    const no = String(P.carNo || '').replace(/[^0-9A-Za-zㄱ-힝]/g, '');
    return '견인비영수증_' + dt + (no ? '_' + no : '') + '.png';
  };
  function save(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  let busy = false;
  async function receipt(share) {
    const cv = draw(document.createElement('canvas'));
    const blob = await U.toBlob(cv, 'image/png');
    if (!blob) throw new Error('blob');
    const name = fileName();
    if (share) {
      const r = await U.deliver(blob, name, '견인비 영수증');
      if (r === 'saved') A.toast('공유가 안 되는 기기라 이미지로 저장했어요');
    } else { save(blob, name); A.toast('영수증 이미지를 저장했어요'); }
  }

  /* ── 종류 고르는 아래 창: ① 견인비 영수증(고객 안내용) ② 표준계산서 스캔본(보험사 제출용) ── */
  const closeSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>';
  let sh = null;
  function build() {
    sh = document.createElement('div');
    sh.id = 'qsheet'; sh.className = 'qsheet'; sh.hidden = true;
    sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true'); sh.setAttribute('aria-label', '이미지로 보내기');
    sh.innerHTML = `<div class="qback" data-q="close"></div><div class="qpanel">
      <div class="qh"><b>어떤 이미지를 보낼까요?</b><button type="button" class="tbtn sq" data-q="close" aria-label="닫기">${closeSvg}</button></div>
      <section class="qopt rc"><div class="qt"><b>견인비 영수증</b><small>고객 안내용 · 폰에서 한눈에 보기 좋은 카드</small></div>
        <div class="qb"><button type="button" class="btn" data-q="receipt:share">보내기</button><button type="button" class="btn ghost" data-q="receipt:save">저장</button></div></section>
      <section class="qopt"><div class="qt"><b>표준계산서 스캔본</b><small>보험사 제출용 · 기존 A5 표 양식 그대로</small></div>
        <div class="qb"><button type="button" class="btn" data-q="scan:share">보내기</button><button type="button" class="btn ghost" data-q="scan:save">저장</button></div></section>
      <p class="qn">「보내기」는 폰의 공유 창이 열려서 문자·카톡으로 바로 보낼 수 있어요. 공유가 안 되는 기기에서는 이미지 파일로 저장돼요.</p></div>`;
    document.body.appendChild(sh);
    sh.addEventListener('click', e => {
      const b = e.target.closest('[data-q]'); if (!b) return;
      const q = b.dataset.q;
      if (q === 'close') { closeSheet(); return; }
      const [kind, how] = q.split(':');
      closeSheet();
      go(kind, how === 'share');
    });
    sh.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
    window.addEventListener('popstate', () => { if (sh && !sh.hidden && !(history.state && history.state.qs)) sh.hidden = true; });
  }
  function openSheet() {
    if (!(A.result().total > 0)) { A.toast('먼저 금액을 계산해 주세요'); return; }
    if (!sh) build();
    sh.hidden = false;
    try { history.pushState({ v: 'calc', qs: 1 }, ''); } catch (e) {}
    const f = sh.querySelector('[data-q="receipt:share"]'); if (f) f.focus();
  }
  function closeSheet() {
    if (!sh || sh.hidden) return;
    sh.hidden = true;
    if (history.state && history.state.qs) history.back();
  }
  async function go(kind, share) {
    if (busy) return;
    if (!(A.result().total > 0)) { A.toast('먼저 금액을 계산해 주세요'); return; }
    busy = true;
    try {
      await U.fonts();
      if (kind === 'scan') await D.scan(share); else await receipt(share);
    } catch (e) { A.toast('이미지를 만들지 못했어요. 다시 눌러 주세요'); }
    finally { busy = false; }
  }
  const b1 = $('#imgBtn');
  if (b1) b1.addEventListener('click', openSheet);

  window.TowQuote = { draw, data, fileName, receipt, openSheet, closeSheet };
})();
