/* 홈 화면과 화면 이동 — 앱을 열면 홈(계산하기 · 구난동의서 · 표준계산서 · 내 서류함 · 정산 · 현장 사진 · 요금표)이 나오고,
   「계산하기」를 누르면 계산 화면으로 간다. 뒤로가기는 계산 → 홈 순서로 돌아온다. */
(function () {
  'use strict';
  const A = window.TowApp, D = window.TowDoc;
  const $ = s => document.querySelector(s);
  const num = n => Number(n).toLocaleString('ko-KR');
  let cur = 'home';

  /* 계산 화면에서 나갈 때 — 들어온 뒤 바꾼 것이 있으면 저장하고 나갈지 묻는다(입력은 바로바로 저장되므로 「저장 안 하고 나가기」는 들어올 때 상태로 되돌린다) */
  let calcSnap = '', calcLeaving = false, cd = null;
  const calcNow = () => { try { return JSON.stringify([A.state, D && D.P]); } catch (e) { return ''; } };   // 계산 칸과 계산서 칸(보험사 등) 둘 다 본다
  const calcDirty = () => cur === 'calc' && !calcLeaving && calcSnap !== '' && calcNow() !== calcSnap;
  function closeCalcAsk() { if (cd) { cd.hidden = true; document.documentElement.classList.remove('hx-open'); } }
  function leaveCalc() { closeCalcAsk(); calcLeaving = true; go('home'); }
  function askCalcLeave() {
    if (!cd) {
      cd = document.createElement('div');
      cd.className = 'hxd'; cd.hidden = true;
      cd.setAttribute('role', 'alertdialog'); cd.setAttribute('aria-modal', 'true'); cd.setAttribute('aria-labelledby', 'cdT'); cd.setAttribute('aria-describedby', 'cdS');
      cd.innerHTML = '<div class="hxd-card"><p id="cdT">저장하고 나갈까요?</p><p id="cdS" class="hxd-sub">저장하면 서류함에 들어가고, 어느 쪽이든 다음 계산서는 처음부터 시작합니다</p><div class="hxd-col"><button type="button" data-l="save" class="pri">저장하고 나가기</button><button type="button" data-l="drop">저장하지 않고 나가기</button><button type="button" data-l="stay">취소하기</button></div></div>';
      document.body.appendChild(cd);
      cd.addEventListener('click', e => {
        const b = e.target.closest('[data-l]'); if (!b) { if (e.target === cd) closeCalcAsk(); return; }
        const k = b.dataset.l;
        if (k === 'stay') { closeCalcAsk(); return; }
        if (k === 'drop') { if (D && D.newCase) D.newCase(); else A.reset(); leaveCalc(); return; }   // 저장하지 않고 나가기 — 이번 건을 비운다(공급자 칸은 남음)
        closeCalcAsk();
        Promise.resolve(D && D.saveCase ? D.saveCase() : false).then(ok => { if (ok) leaveCalc(); });   // 저장하고 나가기 — 서류함에 저장한 뒤 새 건으로
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && cd && !cd.hidden) closeCalcAsk(); });
    }
    cd.hidden = false; document.documentElement.classList.add('hx-open');
    const f = cd.querySelector('[data-l="save"]'); if (f) f.focus();
  }

  function show(v) {
    if (v === 'calc' && cur !== 'calc') { calcSnap = calcNow(); calcLeaving = false; }
    if (v !== 'calc') { calcLeaving = false; closeCalcAsk(); }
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
    [m.insurer || m.name, md(m.ts), m.type === 'consent' ? (m.sent ? '구난동의서 발송함' : '구난동의서') : (m.paid ? '입금완료' : (m.sent ? '발송함' : '미입금'))].filter(Boolean).map(esc).join(' · ') +
    '</small></span><span class="hr2a ' + (m.type === 'bill' && !m.paid ? 'un' : '') + '">' + num(m.total) + '원</span></button>';

  async function renderHome() {
    const r = A.result(), now = new Date();
    $('#hDate').textContent = (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + DAY[now.getDay()] + '요일';
    $('#hCalcT').textContent = '견인비 계산하기';
    const sub = $('#hCalcSub');
    sub.hidden = !(r.total > 0);
    sub.textContent = r.total > 0 ? '지금 ' + num(r.total) + '원 (부가세 포함)' : '';
    $('#hNew').hidden = !inProgress();
    if (window.TowConsent && TowConsent.stage) TowConsent.stage();
    if (!window.TowBox) return;
    const items = await TowBox.list();
    $('#hBoxSub').textContent = items.length ? items.length + '건 저장됨' : '서명받은 서류가 여기에 쌓여요';
    const ms = $('#hMnSsub'); if (ms) { const n = items.filter(m => m.type === 'bill' && !m.paid).length; ms.textContent = n ? '미입금 ' + n + '건' : '정산 보기'; ms.classList.toggle('un', n > 0); }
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

  /* 「보험담당자」 알약 — 이번 달 정산 금액 줄 오른쪽(금액과 가운데 맞춤). 누르면 서류함 안의 보험담당자 목록이 바로 열린다(index.html 은 건드리지 않고 여기서 붙인다) */
  function mountMgr() {
    const n = $('.hsum .hsn'); if (!n || $('#hMgr')) return;
    const r = document.createElement('div'); r.className = 'hsrow';
    n.parentNode.insertBefore(r, n); r.appendChild(n);
    r.insertAdjacentHTML('beforeend', '<button type="button" class="hmgr" id="hMgr"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3.5h11a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H7Z"/><path d="M7 3.5v17M4.5 8h3M4.5 12h3M4.5 16h3"/><circle cx="13.2" cy="10" r="2.1"/><path d="M9.8 16.2a3.4 3.4 0 0 1 6.8 0"/></svg>보험담당자</button>');
    $('#hMgr').addEventListener('click', () => { if (window.TowBox && TowBox.openMg) TowBox.openMg(); });
  }

  /* 홈 세 메뉴 — 서류함·세무 자료 아래 한 줄 세 칸(정산 · 현장 사진 · 요금표·할증). 옛 「보험사 연락처」 줄은 없애고 보험담당자 화면 안으로 옮겼다.
     화면 코드(menus.js)는 처음 누를 때 불러온다. index.html 은 건드리지 않고 여기서 붙인다. */
  let mnBusy = false;
  function menu(fn) {
    if (window.TowMenus) { TowMenus[fn](); return; }
    if (mnBusy) return; mnBusy = true;
    const sc = document.createElement('script'); sc.src = 'menus.js';
    sc.onload = () => { mnBusy = false; if (window.TowMenus) TowMenus[fn](); };
    sc.onerror = () => { mnBusy = false; sc.remove(); A.toast('화면을 불러오지 못했습니다. 인터넷을 확인해 주세요'); };
    document.head.appendChild(sc);
  }
  function mountMenus() {
    if ($('#hMn')) return;
    const ct = $('#hCt'), box = $('#hBox'), card = (ct || box) && (ct || box).closest('.hcard');
    if (!card) return;
    if (ct) ct.remove();
    const ic = d => '<span class="hmc"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg></span>';
    const d = document.createElement('div'); d.className = 'hmn'; d.id = 'hMn';
    d.innerHTML = '<button type="button" id="hMnS">' + ic('<rect x="3.5" y="6" width="17" height="12.5" rx="2.2"/><circle cx="12" cy="12.2" r="2.7"/><path d="M6.5 9.5h.01M17.5 15h.01"/>') + '<b>정산</b><small id="hMnSsub">정산 보기</small></button>' +
      '<button type="button" id="hMnP">' + ic('<path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2.2H19A1.5 1.5 0 0 1 20.5 9.2V17A1.5 1.5 0 0 1 19 18.5H5A1.5 1.5 0 0 1 3.5 17Z"/><circle cx="12" cy="13" r="2.4"/>') + '<b>현장 사진</b><small>차량별 폴더</small></button>' +
      '<button type="button" id="hMnF">' + ic('<path d="M4 5.5h16M4 10.5h16M4 15.5h10M4 20h6"/>') + '<b>요금표·할증</b><small>금액 근거</small></button>';
    card.parentNode.insertBefore(d, card.nextSibling);
    $('#hMnS').addEventListener('click', () => menu('settle'));
    $('#hMnP').addEventListener('click', () => menu('photos'));
    $('#hMnF').addEventListener('click', () => menu('fees'));
  }

  function bind() {
    $('#hCalc').addEventListener('click', () => go('calc'));
    $('#homeBtn').addEventListener('click', () => { if (calcDirty()) askCalcLeave(); else go('home'); });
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
      if (s.doc || s.cs || s.rc || s.bx || s.ct || s.su || s.qs || s.tx || s.bd || s.mn) return;   // 서류 화면은 각자 닫는다
      const v = s.v === 'calc' ? 'calc' : 'home';
      if (v === 'home' && calcDirty()) { try { history.pushState({ v: 'calc' }, ''); } catch (e) {} askCalcLeave(); return; }   // 폰 뒤로 가기 — 계산 화면에 남겨 두고 묻는다
      if (v !== cur) show(v);
    });
    document.addEventListener('tc:box', () => { if (cur === 'home') renderHome(); else if (cur === 'calc') calcSnap = calcNow(); });   // 서류함에 저장했으면 저장된 상태로 본다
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
  let xd = null;
  const topPush = () => { try { history.pushState({ tcTop: 1 }, ''); } catch (e) {} };
  function closeExit() { if (xd) { xd.hidden = true; document.documentElement.classList.remove('hx-open'); } }
  function cancelExit() { closeExit(); if (history.state && history.state.tcRoot) topPush(); }   // 취소하면 받침 위에 화면 기록을 다시 올려 둔다
  function openExit() {
    if (!xd) {
      xd = document.createElement('div');
      xd.className = 'hxd'; xd.hidden = true;
      xd.setAttribute('role', 'alertdialog'); xd.setAttribute('aria-modal', 'true'); xd.setAttribute('aria-labelledby', 'hxT'); xd.setAttribute('aria-describedby', 'hxS');
      xd.innerHTML = '<div class="hxd-card"><p id="hxT">종료하시겠습니까?</p><p id="hxS" class="hxd-sub">뒤로 가기를 한 번 더 누르면 종료됩니다</p><div class="hxd-row"><button type="button" data-x="no">취소</button></div></div>';
      document.body.appendChild(xd);
      xd.addEventListener('click', e => { if (e.target.closest('[data-x]') || e.target === xd) cancelExit(); });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && xd && !xd.hidden) cancelExit(); });
    }
    xd.hidden = false; document.documentElement.classList.add('hx-open');
    const f = xd.querySelector('[data-x="no"]'); if (f) f.focus();
  }
  /* 앱을 끄는 것은 폰의 「뒤로 가기」뿐이다(화면 버튼으로는 설치한 앱을 끌 수 없다). 그래서 확인창을 띄운 채 받침(tcRoot)에 머물러 두고,
     그 상태에서 뒤로 가기를 한 번 더 누르면 폰이 앱을 바로 끈다. 취소하면 화면 기록을 다시 올린다. */
  function onRoot() {
    if (xd && !xd.hidden) return;
    if (gear && !gear.hidden) { topPush(); closeGear(); return; }            // 설정 시트가 열려 있으면 시트만 닫는다
    if (document.querySelector('.docpanel:not([hidden])') || document.documentElement.classList.contains('wn-open')) { topPush(); return; }
    if (cur !== 'home') {
      topPush();
      if (calcDirty()) { try { history.pushState({ v: 'calc' }, ''); } catch (e) {} askCalcLeave(); return; }
      show('home'); return;
    }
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
  mountBoard(); mountMgr(); mountMenus();
  bind();
  show('home');
  window.TowNav = { go, view: () => cur, refresh: renderHome, clean: () => { if (cur === 'calc') calcSnap = calcNow(); } };
})();
