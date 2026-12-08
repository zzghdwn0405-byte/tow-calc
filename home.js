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
    $('#main').hidden = v !== 'calc';
    $('#dock').hidden = v !== 'calc';
    $('#homeBtn').hidden = v === 'home';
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

  async function renderHome() {
    const r = A.result();
    $('#hCalcT').textContent = r.total > 0 ? '계산 이어서 하기' : '견인비 계산하기';
    $('#hCalcSub').textContent = r.total > 0 ? '지금 ' + num(r.total) + '원 (부가세 포함)' : '차량·거리를 고르면 바로 계산돼요';
    $('#hNew').hidden = !inProgress();
    if (!window.TowBox) return;
    const items = await TowBox.list();
    $('#hBoxSub').textContent = items.length ? items.length + '건 저장됨' : '서명받은 서류가 여기에 쌓여요';
    const box = $('#hRecent');
    box.hidden = !items.length;
    $('#hRecentList').innerHTML = items.slice(0, 3).map(TowBox.itemHtml).join('');
  }

  function bind() {
    $('#hCalc').addEventListener('click', () => go('calc'));
    $('#homeBtn').addEventListener('click', () => go('home'));
    $('#hCs').addEventListener('click', () => { if (window.TowConsent) TowConsent.open(); });
    $('#hDoc').addEventListener('click', () => { if (D) D.open(); });
    $('#hBox').addEventListener('click', () => { if (window.TowBox) TowBox.open(); });
    $('#hMore').addEventListener('click', () => { if (window.TowBox) TowBox.open(); });
    $('#hSetup').addEventListener('click', () => { if (window.TowSetup) TowSetup.open('setup'); });
    $('#hAbout').addEventListener('click', () => { if (window.TowSetup) TowSetup.open('about'); });
    $('#hTax').addEventListener('click', () => { if (window.TowTax) TowTax.open(); });
    $('#hCt').addEventListener('click', () => { if (window.TowContacts) TowContacts.open(); });
    $('#hRecentList').addEventListener('click', e => { const b = e.target.closest('.bxit'); if (b && window.TowBox) TowBox.openView(b.dataset.id); });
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
      if (s.doc || s.cs || s.bx || s.ct || s.su || s.qs || s.tx) return;   // 서류 화면은 각자 닫는다
      const v = s.v === 'calc' ? 'calc' : 'home';
      if (v !== cur) show(v);
    });
    document.addEventListener('tc:box', () => { if (cur === 'home') renderHome(); });
  }

  try { history.replaceState(null, ''); } catch (e) {}
  bind();
  show('home');
  window.TowNav = { go, view: () => cur, refresh: renderHome };
})();
