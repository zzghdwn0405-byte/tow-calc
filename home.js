/* 홈 화면과 화면 이동 — 앱을 열면 홈(계산하기 · 구난동의서 · 표준계산서 · 내 서류함 · 보험사 연락처)이 나오고,
   「계산하기」를 누르면 계산 화면으로 간다. 뒤로가기는 계산 → 홈 순서로 돌아온다. */
(function () {
  'use strict';
  const A = window.TowApp, D = window.TowDoc;
  const $ = s => document.querySelector(s);
  const num = n => Number(n).toLocaleString('ko-KR');
  let cur = 'home';

  function show(v) {
    cur = v;
    $('#home').hidden = v !== 'home';
    if (v !== 'home') closeGear();
    $('#main').hidden = v !== 'calc';
    $('#dock').hidden = v !== 'calc';
    $('#homeBtn').hidden = v === 'home';
    $('#calcReset').hidden = v !== 'calc';
    document.documentElement.setAttribute('data-view', v);
    window.scrollTo(0, 0);
    if (v === 'home') renderHome();
  }
  function go(v) {
    if (v === cur) return;
    if (v === 'calc') {
      try { history.pushState({ v: 'calc' }, ''); } catch (e) {}
      show('calc');
    } else if (history.state && history.state.v === 'calc') history.back();
    else show('home');
  }

  const inProgress = () => {
    const r = A.result(), C = window.TowConsent && TowConsent.state;
    return (r && r.total > 0) || !!(D && D.P && D.P.carNo) || !!(C && C.sig);
  };

  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DAY = ['일', '월', '화', '수', '목', '금', '토'];
  const md = ts => { const d = new Date(ts); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; };
  /* 최근 서류 한 줄 — 왼쪽에 차량번호·보험사·날짜, 오른쪽에 금액 */
  const recentRow = m => '<button type="button" class="hr2" data-id="' + esc(m.id) + '"><span class="hr2m"><b>' + esc(m.carNo || '차량번호 없음') + '</b><small>' +
    [m.insurer || m.name, md(m.ts), m.type === 'consent' ? '구난동의서' : (m.paid ? '입금완료' : '미입금')].filter(Boolean).map(esc).join(' · ') +
    '</small></span><span class="hr2a ' + (m.type === 'bill' && !m.paid ? 'un' : '') + '">' + num(m.total) + '원</span></button>';

  async function renderHome() {
    const r = A.result(), now = new Date();
    $('#hDate').textContent = (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + DAY[now.getDay()] + '요일';
    $('#hCalcT').textContent = r.total > 0 ? '계산 이어서 하기' : '견인비 계산하기';
    const sub = $('#hCalcSub');
    sub.hidden = !(r.total > 0);
    sub.textContent = r.total > 0 ? '지금 ' + num(r.total) + '원 (부가세 포함)' : '';
    $('#hNew').hidden = !inProgress();
    if (window.TowConsent && TowConsent.stage) TowConsent.stage();
    if (!window.TowBox) return;
    const items = await TowBox.list();
    $('#hBoxSub').textContent = items.length ? items.length + '건 저장됨' : '서명받은 서류가 여기에 쌓여요';
    const box = $('#hRecent');
    box.hidden = !items.length;
    $('#hRecentList').innerHTML = items.slice(0, 3).map(recentRow).join('');
    /* 이번 달 정산 = 이번 달에 만든 계산서 중 입금 완료만 */
    const m0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const bills = items.filter(m => m.type === 'bill' && m.ts >= m0);
    const paid = bills.filter(m => m.paid), un = bills.filter(m => !m.paid);
    $('#hSumN').textContent = num(paid.reduce((t, m) => t + m.total, 0));
    $('#hSumS').innerHTML = paid.length ? '입금 완료 <b>' + paid.length + '건</b> · ' + (now.getMonth() + 1) + '월 1일~오늘' : '이번 달 입금 완료된 계산서가 아직 없어요';
    if (un.length) $('#hSumS').innerHTML += '<br>미입금 <b>' + un.length + '건</b> · ' + num(un.reduce((t, m) => t + m.total, 0)) + '원';
  }

  /* 설정 시트 — 회사 정보 · 앱 정보 · 사용법 · 화면 밝기 · 업데이트 내역 */
  let gear = null;
  function closeGear() { if (gear) { gear.hidden = true; document.documentElement.classList.remove('hg-open'); } }
  function openGear() {
    if (!gear) {
      gear = document.createElement('div');
      gear.className = 'hgs'; gear.hidden = true;
      gear.setAttribute('role', 'dialog'); gear.setAttribute('aria-modal', 'true'); gear.setAttribute('aria-label', '설정');
      gear.innerHTML = '<div class="hgs-back" data-x></div><div class="hgs-card"><i class="hgs-bar" aria-hidden="true"></i>' +
        '<button type="button" data-a="setup">회사 정보<small>영수증·계산서에 들어가는 우리 회사 정보</small></button>' +
        '<button type="button" data-a="about">앱 정보 · 유의사항</button>' +
        '<button type="button" data-a="tour">사용법 보기</button>' +
        '<button type="button" data-a="theme">화면 밝기 바꾸기<small id="hgsTheme"></small></button>' +
        '<button type="button" data-a="ver">업데이트 내역<small id="hgsVer"></small></button>' +
        '<button type="button" class="hgs-close" data-x>닫기</button></div>';
      document.body.appendChild(gear);
      gear.addEventListener('click', e => {
        if (e.target.closest('[data-x]')) { closeGear(); return; }
        const b = e.target.closest('[data-a]'); if (!b) return;
        const a = b.dataset.a;
        closeGear();
        if (a === 'setup') { if (window.TowSetup) TowSetup.open('setup'); }
        else if (a === 'about') { if (window.TowSetup) TowSetup.open('about'); }
        else if (a === 'tour') { const t = $('#tourBtn'); if (t) t.click(); }
        else if (a === 'theme') { const t = $('#themeBtn'); if (t) t.click(); }
        else if (a === 'ver') { if (window.WhatsNew) WhatsNew.history(); }
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && gear && !gear.hidden) closeGear(); });
    }
    $('#hgsTheme').textContent = document.documentElement.getAttribute('data-theme') === 'dark' ? '지금 어두운 화면' : '지금 밝은 화면';
    const v = $('#ver'); $('#hgsVer').textContent = v ? '지금 버전 ' + v.textContent : '';
    gear.hidden = false; document.documentElement.classList.add('hg-open');
    const f = gear.querySelector('[data-a]'); if (f) f.focus();
  }

  /* 「질문·건의」 알약 — 날짜 줄 오른쪽(톱니바퀴 왼쪽). brand.js 의 boardApi 가 있을 때만 나오고, board.js 는 처음 누를 때 불러온다 */
  function mountBoard() {
    const B = window.TC_BRAND || {}, g = $('#hGear');
    if (!B.boardApi || !g || $('#hBoard')) return;
    const w = document.createElement('span'); w.className = 'hhr';
    g.parentNode.replaceChild(w, g);
    w.insertAdjacentHTML('beforeend', '<button type="button" class="hboard" id="hBoard"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4Z"/><path d="M8.5 9.5h7M8.5 12.5h4"/></svg>질문·건의</button>');
    w.appendChild(g);
    let busy = false;
    $('#hBoard').addEventListener('click', () => {
      if (window.TowBoard) { TowBoard.open(); return; }
      if (busy) return; busy = true;
      const s = document.createElement('script'); s.src = 'board.js';
      s.onload = () => { busy = false; if (window.TowBoard) TowBoard.open(); };
      s.onerror = () => { busy = false; s.remove(); A.toast('게시판을 불러오지 못했습니다. 인터넷을 확인해 주세요'); };
      document.head.appendChild(s);
    });
  }

  function bind() {
    $('#hCalc').addEventListener('click', () => go('calc'));
    $('#homeBtn').addEventListener('click', () => go('home'));
    $('#hCs').addEventListener('click', () => { if (window.TowConsent) TowConsent.open(); });
    $('#hRec').addEventListener('click', () => { if (window.TowRec) TowRec.open(); });
    $('#hDoc').addEventListener('click', () => { if (D) D.open(); });
    $('#hBox').addEventListener('click', () => { if (window.TowBox) TowBox.open(); });
    $('#hMore').addEventListener('click', () => { if (window.TowBox) TowBox.open(); });
    $('#hGear').addEventListener('click', openGear);
    /* 계산 화면 위쪽 「초기화」 — 실수로 지우지 않게 두 번 눌러야 한다 */
    const cr = $('#calcReset'); let carm = 0;
    cr.addEventListener('click', () => {
      const rb = $('#resetBtn');
      if (!carm) { cr.textContent = '한 번 더'; cr.classList.add('armed'); carm = setTimeout(() => { carm = 0; cr.textContent = '초기화'; cr.classList.remove('armed'); }, 3000); return; }
      clearTimeout(carm); carm = 0; cr.textContent = '초기화'; cr.classList.remove('armed');
      rb.click(); rb.click();
    });
    $('#hTax').addEventListener('click', () => { if (window.TowTax) TowTax.open(); });
    $('#hCt').addEventListener('click', () => { if (window.TowContacts) TowContacts.open(); });
    $('#hRecentList').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b && window.TowBox) TowBox.openView(b.dataset.id); });
    let t = 0;
    const nb = $('#hNew');
    nb.addEventListener('click', () => {
      if (!t) { nb.textContent = '한 번 더 누르면 이번 건을 지워요'; nb.classList.add('armed'); t = setTimeout(() => { t = 0; nb.textContent = '새 건 시작'; nb.classList.remove('armed'); }, 3000); return; }
      clearTimeout(t); t = 0; nb.textContent = '새 건 시작'; nb.classList.remove('armed');
      A.reset(); if (D && D.clearCase) D.clearCase();
      renderHome(); A.toast('새 건을 시작합니다');
    });
    window.addEventListener('popstate', () => {
      const s = history.state || {};
      if (s.tcRoot) { onRoot(); return; }
      if (s.doc || s.cs || s.rc || s.bx || s.ct || s.su || s.qs || s.tx || s.bd) return;   // 서류 화면은 각자 닫는다
      const v = s.v === 'calc' ? 'calc' : 'home';
      if (v !== cur) show(v);
    });
    document.addEventListener('tc:box', () => { if (cur === 'home') renderHome(); });
  }

  /* 삼성 인터넷으로 열었을 때만 홈 위에 한 번 알려 준다 (연락처 가져오기 등 일부 기능이 안 될 수 있다). 크롬이나 설치한 앱에서는 보이지 않는다. */
  function browserNote() {
    try {
      if (!/SamsungBrowser/i.test(navigator.userAgent) || (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || localStorage.getItem('tc.sbNote') === '1') return;
    } catch (e) { return; }
    const d = document.createElement('div'); d.className = 'hbn'; d.setAttribute('role', 'note');
    d.innerHTML = '<p>크롬으로 열어 설치해 주세요. 삼성 인터넷에서는 연락처 가져오기 등 일부 기능이 작동하지 않을 수 있습니다.</p><button type="button" aria-label="안내 닫기">×</button>';
    d.querySelector('button').addEventListener('click', () => { d.remove(); try { localStorage.setItem('tc.sbNote', '1'); } catch (e) {} });
    const h = $('#home .hhead'); if (h) h.after(d);
  }

  /* ── 홈에서 뒤로 가기 한 번에 꺼지지 않게 — 맨 아래에 받침 기록(tcRoot)을 깔아 두고 그 위에 실제 화면(tcTop)을 올린다.
        받침까지 내려오면(홈에서 뒤로 가기) 종료 확인창을 띄우고, 종료를 눌러야 앱에서 나간다. ── */
  let xd = null, leaving = false;
  const topPush = () => { try { history.pushState({ tcTop: 1 }, ''); } catch (e) {} };
  function closeExit() { if (xd) { xd.hidden = true; document.documentElement.classList.remove('hx-open'); } }
  function openExit() {
    if (!xd) {
      xd = document.createElement('div');
      xd.className = 'hxd'; xd.hidden = true;
      xd.setAttribute('role', 'alertdialog'); xd.setAttribute('aria-modal', 'true'); xd.setAttribute('aria-labelledby', 'hxT');
      xd.innerHTML = '<div class="hxd-card"><p id="hxT">종료하시겠습니까?</p><div class="hxd-row"><button type="button" data-x="no">취소</button><button type="button" data-x="yes" class="go">종료</button></div></div>';
      document.body.appendChild(xd);
      xd.addEventListener('click', e => {
        const b = e.target.closest('[data-x]');
        if (b && b.dataset.x === 'yes') leaveApp(); else if (b || e.target === xd) closeExit();
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && xd && !xd.hidden) closeExit(); });
    }
    xd.hidden = false; document.documentElement.classList.add('hx-open');
    const f = xd.querySelector('[data-x="no"]'); if (f) f.focus();
  }
  function leaveApp() {
    closeExit(); leaving = true;
    try { window.close(); } catch (e) {}                          // 누르자마자 닫기부터 시도(설치된 앱에서는 이게 가장 빠르다)
    try { history.go(-2); } catch (e) {}                          // 안 닫히면 기록(tcTop·tcRoot) 두 칸을 한 번에 건너뛰어 앱 밖으로 나간다
    setTimeout(() => { if (document.visibilityState === 'visible') { leaving = false; if (history.state && history.state.tcRoot) topPush(); } }, 1200);
  }
  function onRoot() {
    if (leaving) return;
    topPush();                                                    // 받침에 내려왔으니 화면 기록을 다시 올려 둔다(앱은 그대로 떠 있음)
    if (xd && !xd.hidden) { closeExit(); return; }                // 확인창이 떠 있을 때 뒤로 가기 = 취소
    if (gear && !gear.hidden) { closeGear(); return; }            // 설정 시트가 열려 있으면 시트만 닫는다
    if (document.querySelector('.docpanel:not([hidden])') || document.documentElement.classList.contains('wn-open')) return;
    if (cur !== 'home') { show('home'); return; }
    openExit();
  }
  /* 받침 기록은 손가락으로 화면을 한 번 누른 뒤에 깐다 — 크롬은 화면을 만지기 전에 쌓은 기록을 뒤로 가기에서 건너뛰어 버린다 */
  function guard() {
    try {
      const s = history.state;
      if (s && s.tcTop) return;
      if (s && s.tcRoot) { topPush(); return; }
      history.replaceState({ tcRoot: 1 }, ''); topPush();
    } catch (e) {}
  }
  const GT = ['pointerdown', 'touchstart', 'keydown'];
  function firstTouch(e) {
    if (e.isTrusted === false) return;
    GT.forEach(x => window.removeEventListener(x, firstTouch, true));
    guard();
  }
  GT.forEach(t => window.addEventListener(t, firstTouch, true));
  try { if (history.state && !history.state.tcRoot && !history.state.tcTop) history.replaceState(null, ''); } catch (e) {}
  browserNote();
  mountBoard();
  bind();
  show('home');
  window.TowNav = { go, view: () => cur, refresh: renderHome };
})();
