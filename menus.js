/* 홈의 세 메뉴 — 정산(미입금 모아보기 + 월별·보험사별) · 현장 사진(차량별 폴더) · 요금표·할증(조회 전용).
   처음 누를 때 불러오고, 데이터는 내 서류함(TowBox)과 계산기의 요금표(TowFee)를 그대로 읽는다. 새로 저장하는 정보는 없다. */
(function () {
  'use strict';
  const A = window.TowApp, F = window.TowFee;
  const $ = (s, r) => (r || document).querySelector(s);
  const num = n => Number(n || 0).toLocaleString('ko-KR');
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const md = ts => { const d = new Date(ts); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; };
  const X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>';
  const CHEV = '<svg class="hchev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  const FOLDER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2.2H19A1.5 1.5 0 0 1 20.5 9.2V17A1.5 1.5 0 0 1 19 18.5H5A1.5 1.5 0 0 1 3.5 17Z"/></svg>';
  const noDoc = () => !document.querySelector('.docpanel:not([hidden])');

  /* ── 공통 화면 틀 + 뒤로 가기 ── */
  const panels = {};
  function mk(id, title, label) {
    const p = document.createElement('section');
    p.id = id; p.className = 'docpanel mnp'; p.hidden = true;
    p.setAttribute('role', 'dialog'); p.setAttribute('aria-modal', 'true'); p.setAttribute('aria-label', label || title);
    p.innerHTML = '<header class="dtop"><button type="button" class="tbtn sq" data-x aria-label="닫기">' + X + '</button><h2 data-ti>' + esc(title) + '</h2></header><div class="dbody"><div class="dform" data-b></div></div>';
    document.body.appendChild(p);
    $('[data-x]', p).addEventListener('click', back);
    p.addEventListener('keydown', e => { if (e.key === 'Escape') back(); });
    panels[id] = p;
    return p;
  }
  function openP(p, depth) {
    p.hidden = false; document.documentElement.classList.add('doc-open');
    try { history.pushState({ mn: depth || 1 }, ''); } catch (e) {}
    const b = $('.dbody', p); if (b) b.scrollTop = 0;
  }
  function hideP(p) { p.hidden = true; if (noDoc()) document.documentElement.classList.remove('doc-open'); }
  function back() { if (history.state && history.state.mn) history.back(); else Object.keys(panels).forEach(k => { if (!panels[k].hidden) { if (k === 'mnP') showFolders(); else hideP(panels[k]); } }); }
  let folderOpen = false;
  window.addEventListener('popstate', () => {
    const s = history.state || {}, k = s.mn | 0;
    Object.keys(panels).forEach(id => { const p = panels[id]; if (!p.hidden && !k) { hideP(p); if (id === 'mnP') clearUrls(); } });
    if (panels.mnP && !panels.mnP.hidden && k === 1 && folderOpen) showFolders();
  });
  const toast = m => { if (A && A.toast) A.toast(m); };
  const items = async () => (window.TowBox ? await TowBox.list() : []);

  /* ── 정산 ── */
  const monthKey = ts => { const d = new Date(ts); return d.getFullYear() * 12 + d.getMonth(); };
  async function paintSettle() {
    const p = panels.mnS, host = $('[data-b]', p);
    const bills = (await items()).filter(m => m.type === 'bill');
    const un = bills.filter(m => !m.paid).sort((a, b) => a.ts - b.ts);
    const now = new Date(), mk0 = now.getFullYear() * 12 + now.getMonth();
    const inM = k => bills.filter(m => monthKey(m.ts) === mk0 - k);
    const sum = a => a.reduce((t, m) => t + (m.total || 0), 0);
    const thisM = inM(0), paidM = thisM.filter(m => m.paid);
    let h = '<div class="mnsum"><div><small>이번 달 입금</small><b>' + num(sum(paidM)) + '원</b></div><div><small>미입금 ' + un.length + '건 (전체 기간)</small><b>' + num(sum(un)) + '원</b></div></div>';
    h += '<h3 class="mnh">미입금 · 오래된 순</h3>';
    h += un.length ? '<div class="mnl">' + un.map(m => '<div class="mnit"><button type="button" class="mnit-m" data-open="' + esc(m.id) + '"><b>' + esc(m.carNo || '차량번호 없음') + (m.carName ? ' · ' + esc(m.carName) : '') + '</b><small>' + esc([m.insurer, md(m.ts)].filter(Boolean).join(' · ')) + '</small></button><span class="mnit-a">' + num(m.total) + '원</span><button type="button" class="mnit-p" data-pay="' + esc(m.id) + '" aria-label="' + esc(m.carNo || '이 계산서') + ' 입금 처리">입금</button></div>').join('') + '</div>'
      : '<p class="rempty">미입금 계산서가 없어요.</p>';
    [0, 1].forEach(k => {
      const a = inM(k), d = new Date(now.getFullYear(), now.getMonth() - k, 1);
      h += '<h3 class="mnh">' + (d.getMonth() + 1) + '월 · ' + (k ? '지난달' : '이번 달') + '</h3>';
      if (!a.length) { h += '<p class="mnnone">만든 계산서가 없어요.</p>'; return; }
      const pd = a.filter(m => m.paid);
      h += '<p class="mnline">계산서 <b>' + a.length + '건</b> · 합계 <b>' + num(sum(a)) + '원</b><br>입금 ' + num(sum(pd)) + '원 · 미입금 ' + num(sum(a) - sum(pd)) + '원</p>';
      const g = new Map(); a.forEach(m => { const n = (m.insurer || '').trim() || '보험사 미입력'; const e = g.get(n) || { n, c: 0, t: 0 }; e.c++; e.t += m.total || 0; g.set(n, e); });
      const rows = Array.from(g.values()).sort((x, y) => y.t - x.t), mx = Math.max.apply(null, rows.map(r => r.t)) || 1;
      h += '<div class="mnbars">' + rows.map(r => '<div class="mnbar"><span class="mnbn">' + esc(r.n) + '</span><i style="width:' + Math.max(4, Math.round(r.t / mx * 100)) + '%"></i><em>' + r.c + '건 · ' + num(r.t) + '원</em></div>').join('') + '</div>';
    });
    host.innerHTML = h;
  }
  async function settle() {
    if (!panels.mnS) {
      const p = mk('mnS', '정산');
      $('[data-b]', p).addEventListener('click', async e => {
        const pay = e.target.closest('[data-pay]');
        if (pay) { pay.disabled = true; const ok = await TowBox.setPaid(pay.dataset.pay, true); if (ok) toast('입금 처리했습니다'); await paintSettle(); return; }
        const o = e.target.closest('[data-open]'); if (o && window.TowBox) TowBox.openView(o.dataset.open);
      });
      document.addEventListener('tc:box', () => { if (panels.mnS && !panels.mnS.hidden) paintSettle(); });
    }
    await paintSettle();
    openP(panels.mnS);
  }

  /* ── 현장 사진: 처음에는 차량별 폴더 목록만(사진은 읽지 않는다). 폴더를 열면 그 차의 미리보기만, 화면에 보일 때 12장씩 ── */
  const PAGE = 12;
  let urls = [], io = null;
  function clearUrls() { urls.splice(0).forEach(u => URL.revokeObjectURL(u)); if (io) { io.disconnect(); io = null; } }
  let groups = [];
  const keyOf = m => String(m.carNo || '').replace(/\s/g, '') || String(m.carName || '').trim() || '';
  async function loadGroups() {
    const [all, counts] = await Promise.all([items(), TowBox.photos.counts()]);
    const g = new Map();
    all.filter(m => m.type === 'bill' && counts.get(m.id)).sort((a, b) => b.ts - a.ts).forEach(m => {
      const k = keyOf(m), e = g.get(k) || { k, carNo: m.carNo || '', carName: m.carName || '', docs: [], n: 0, last: m.ts };
      e.docs.push({ id: m.id, ts: m.ts, total: m.total, n: counts.get(m.id) }); e.n += counts.get(m.id);
      if (!e.carName && m.carName) e.carName = m.carName;
      g.set(k, e);
    });
    groups = Array.from(g.values()).sort((a, b) => b.last - a.last);
  }
  const labelOf = g => g.carNo ? g.carNo + (g.carName ? ' · ' + g.carName : '') : (g.carName || '차량번호 없음');
  async function showFolders() {
    const p = panels.mnP; if (!p) return;
    folderOpen = false; clearUrls();
    $('[data-ti]', p).textContent = '현장 사진';
    const host = $('[data-b]', p);
    host.innerHTML = '<p class="mnnone">불러오는 중…</p>';
    try { await loadGroups(); } catch (e) { groups = []; }
    host.innerHTML = groups.length
      ? '<div class="mnl">' + groups.map((g, i) => '<button type="button" class="mnfd" data-f="' + i + '"><span class="mnfi">' + FOLDER + '</span><span class="mnft"><b>' + esc(labelOf(g)) + '</b><small>계산서 ' + g.docs.length + '건 · 사진 ' + g.n + '장 · 마지막 ' + md(g.last) + '</small></span>' + CHEV + '</button>').join('') + '</div><p class="mnhint">계산서에 붙인 현장 사진을 차량번호별로 모았어요. 폴더를 누르면 그 차의 사진만 불러와요.</p>'
      : '<p class="rempty">아직 계산서에 붙인 현장 사진이 없어요. 표준계산서 화면에서 「현장 사진」을 붙이면 여기에 차량별로 모여요.</p>';
  }
  function loadSection(sec) {
    if (sec.dataset.ld) return; sec.dataset.ld = '1';
    sec.dataset.off = '0'; more(sec);
  }
  async function more(sec) {
    const off = +sec.dataset.off || 0, grid = $('.mng', sec), btn = $('.mnmore', sec), total = +sec.dataset.n;
    if (btn) btn.disabled = true;
    let page = [];
    try { page = await TowBox.photos.page(sec.dataset.doc, off, PAGE); } catch (e) { page = []; }
    page.forEach(r => {
      const u = URL.createObjectURL(r.th); urls.push(u);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'mnth'; b.dataset.doc = sec.dataset.doc; b.setAttribute('aria-label', '현장 사진, 계산서 열기');
      const im = document.createElement('img'); im.alt = '현장 사진'; im.src = u; b.appendChild(im); grid.appendChild(b);
    });
    const next = off + page.length; sec.dataset.off = String(next);
    if (btn) { btn.hidden = next >= total || !page.length; btn.disabled = false; btn.textContent = '더 보기 (' + (total - next) + '장 남음)'; }
  }
  function openFolder(g) {
    const p = panels.mnP, host = $('[data-b]', p);
    clearUrls(); folderOpen = true;
    $('[data-ti]', p).textContent = labelOf(g);
    host.innerHTML = g.docs.map(d => '<section class="mnsec" data-doc="' + esc(d.id) + '" data-n="' + d.n + '"><div class="mngh"><b>' + md(d.ts) + ' 계산서 · ' + num(d.total) + '원</b><small>사진 ' + d.n + '장</small></div><div class="mng"></div><button type="button" class="btn ghost mnmore" hidden>더 보기</button></section>').join('');
    try { history.pushState({ mn: 2 }, ''); } catch (e) {}
    $('.dbody', p).scrollTop = 0;
    const secs = Array.prototype.slice.call(host.querySelectorAll('.mnsec'));
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { io.unobserve(en.target); loadSection(en.target); } }), { root: $('.dbody', p), rootMargin: '200px' });
      secs.forEach(s => io.observe(s));
    } else secs.forEach(loadSection);
  }
  async function photos() {
    if (!panels.mnP) {
      const p = mk('mnP', '현장 사진');
      $('[data-b]', p).addEventListener('click', e => {
        const f = e.target.closest('[data-f]'); if (f) { openFolder(groups[+f.dataset.f]); return; }
        const m = e.target.closest('.mnmore'); if (m) { more(m.closest('.mnsec')); return; }
        const t = e.target.closest('.mnth'); if (t && window.TowBox) TowBox.openView(t.dataset.doc);
      });
    }
    openP(panels.mnP);
    await showFolders();
  }

  /* ── 요금표·할증 (계산기의 요금표를 그대로 읽는다) ── */
  let tier = 1;
  function paintFees() {
    const host = $('[data-b]', panels.mnF), i = tier - 1, won = F.won;
    const rows = F.FARE_ROWS.map(r => '<div><span>' + r[0] + 'km까지</span><span>' + won(r[1][i]) + '</span></div>').join('')
      + '<div><span>100km 초과 시 매 10km마다</span><span>+' + won(F.OVER_PER_10KM[i]) + '</span></div>';
    const E = F.EXTRA;
    const ex = [['하체작업비', won(E.lower[i]), '작업 소요시간 무관'], ['견인장비사용료(돌리)', won(E.dolly[i]), ''], ['안전조치비', won(E.safety[i]), '후방 안전조치·잔존물 청소'], ['불꽃신호기', '+' + won(F.FLARE), '야간 고속도로·자동차전용도로, 개수 무관'],
      ['구난장비사용료', won(E.crane[i]), '기본 ' + F.CRANE_BASE_HOURS + '시간'], ['구난장비 초과사용료', won(E.craneOver[i]), '기본 시간 초과, 매 1시간'], ['윈치사용료', won(E.winch[i]), '전도·전복·추락·도로이탈 구난'], ['보관료', won(E.storage[i]) + '/일', '72시간 초과분, 최대 ' + won(F.STORAGE_MAX)]]
      .map(r => '<div><span>' + r[0] + (r[2] ? '<small>' + r[2] + '</small>' : '') + '</span><span>' + r[1] + '</span></div>').join('');
    const sc = F.SURCHARGES.map(s => '<div><span>' + esc(s.label) + '<small>' + esc(s.desc) + '</small></span><span>' + s.rate + '%</span></div>').join('');
    host.innerHTML = '<div class="mnpl" role="group" aria-label="구간">' + F.TIERS.map(t => '<button type="button" data-t="' + t.id + '" aria-pressed="' + (t.id === tier) + '">' + t.name + ' <small>' + t.range + '</small></button>').join('') + '</div>'
      + '<h3 class="mnh">견인운임 · 거리별</h3><div class="mntb">' + rows + '</div>'
      + '<h3 class="mnh">부대요금</h3><div class="mntb">' + ex + '</div>'
      + '<h3 class="mnh">할증</h3><div class="mntb">' + sc + '</div>'
      + '<p class="mnhint">부가가치세 포함, 100원 단위입니다. 승용·12인승 이하 승합은 톤급과 관계없이 1구간입니다. 할증은 견인운임·하체작업비·안전조치비 합계에만 붙고, 항목별로 각각 더합니다(견인·구난장비사용료 제외). 국토교통부 신고·수리 구난형 특수자동차 운임·요금표(2020. 10. 1. 시행) 기준입니다.</p>';
  }
  function fees() {
    if (!F) { toast('요금표를 불러오지 못했습니다'); return; }
    if (!panels.mnF) {
      const p = mk('mnF', '요금표·할증');
      $('[data-b]', p).addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { tier = +b.dataset.t; paintFees(); } });
    }
    paintFees();
    openP(panels.mnF);
  }

  window.TowMenus = { settle, photos, fees };
})();
