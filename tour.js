/* 사용법 안내 — 실제 화면의 입력칸을 하나씩 짚어 주면서 설명한다. 헤더의 「사용법」 버튼, 처음 실행 때 한 번 권유. */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const KEY = 'tc.tourSeen';
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* 각 단계: sel(짚을 곳, 여러 개면 한 덩어리로), t(제목), d(설명), panel(표준계산서 화면 안인지), open(펼칠 묶음) */
  const STEPS = [
    { sel: 'section[aria-labelledby="h-veh"]', t: '① 차량 고르기', d: '승용·12인승 이하 승합은 위쪽, 화물·그 밖의 차량은 아래쪽을 누르고 톤급(공차 중량)을 고르세요. 승용은 무게와 관계없이 1구간이에요.' },
    { sel: 'section[aria-labelledby="h-mode"]', t: '② 작업 고르기', d: '견인했으면 「견인」, 하체작업만 하고 견인하지 않았으면 「회차」를 누르세요.' },
    { sel: '#secDist', t: '③ 거리 넣기', d: '실차거리(편도)를 km로 넣어요. 막대를 밀어서 고르거나, 「직접 입력」을 눌러 숫자를 쓰면 돼요. 100km가 넘으면 숫자로 쓰세요.' },
    { sel: '#secExtra', t: '④ 부대요금 체크', d: '하체작업·안전조치·구난장비·윈치·보관처럼 실제로 한 것만 체크하세요. 구난장비와 보관은 체크하면 시간·일수 칸이 열려요.' },
    { sel: '#secSur', t: '⑤ 할증 체크', d: '야간·휴일, 기상특보처럼 해당되는 것만 체크하세요. 노란 %가 붙는 할증률이에요.' },
    { sel: 'section[aria-labelledby="h-real"]', t: '⑥ 실비 적기', d: '도선료·통행료·기타는 금액을 직접 적어요. 실비에는 할증이 붙지 않아요.' },
    { sel: '#plate', top: true, t: '합계는 여기', d: '위쪽 큰 숫자가 합계(부가세 포함)예요. 화면을 내려도 위에 따라와요.' },
    { sel: '#homeBtn', top: true, t: '홈으로 가기', d: '계산 화면에서 왼쪽 위 「홈」을 누르면 처음 화면으로 돌아가요. 계산하던 내용은 그대로 남아 있어요.' },
    { sel: '#ovBtn', t: '금액 직접 수정', d: '현장에서 합의한 금액이 다르면 「금액 수정」을 눌러 줄마다 금액을 바로 고쳐요. 고친 줄에는 「수정」 표시가 붙고, 표준계산서·구난동의서에도 그 금액이 들어가요. 차량·작업·거리를 바꾸면 수정은 지워져요.' },
    { sel: '.ract', t: '내역 보내기', d: '「내역 복사」·「공유」는 글자로 보내요. 「처음부터 다시」는 두 번 눌러야 지워져서 실수로 지워지지 않아요.' },
    { sel: '#docBtn', t: '계산서 만들기', d: '작업이 끝난 뒤 청구할 때 쓰세요. 계산한 금액이 양식 칸에 들어간 표준계산서를 만들어요. 다음 화면부터 정보 칸과 보내는 방법을 안내해 드려요.' },
    { panel: true, sel: '.dpv', t: '표준계산서 미리보기', d: '계산한 금액이 양식 칸에 자동으로 들어가요. 「크게 보기」를 누르면 확대해서 볼 수 있어요.' },
    { panel: true, open: ['g1', 'g2', 'g3'], sel: ['[data-g="g1"]', '[data-g="g2"]', '[data-g="g3"]'], t: '정보 적는 칸', d: '피견인차(견인일자·차명·차량번호·연락처), 견인 정보(접수번호·견인지·도착지·시각), 작업 내용을 적어요. 안 적은 칸은 인쇄한 뒤 손으로 쓰면 돼요.' },
    { panel: true, open: ['g4'], sel: '[data-g="g4"]', t: '회사 정보는 한 번만', d: '상호·대표자·사업자번호·주소·연락처·계좌번호를 한 번 적어 두면 저장돼서 다음부터 그대로 나와요.' },
    { panel: true, sel: '.dact', t: '보내기', d: '「스캔본 보내기」는 양식을 이미지로 만들어 카톡 등으로 바로 보내요. 「저장하기」는 보내지 않고 내 서류함에만 보관, 「인쇄」는 A5 한 장으로 뽑아요.' },
    { panel: true, open: ['g4'], sel: '#docClear', t: '다음 건 시작', d: '적은 내용은 자동 저장돼요. 새 건은 이 버튼을 두 번 눌러 이번 건 정보를 지우세요. 회사 정보·견인차·작업자는 남아요.' },
    { view: 'home', sel: '#hCs', t: '① 구난동의서 · ② 구난 기록', d: '홈의 ① 줄이에요. 구난(운송)을 시작하기 전에 누르세요. 총 운임·요금을 고객에게 보여 주고, 두 가지 동의를 체크한 뒤 성명을 적고 손가락으로 서명하면 돼요. 서명이 끝나면 ② 「구난 기록」 화면이 새로 열려요. 거기서 현장 사진과 작업 내용을 적고, 작업이 끝나면 ③ 계산서로 넘어가요.' },
    { view: 'home', sel: '#hBox', t: '내 서류함', d: '서명받은 구난동의서와 보낸 표준계산서가 이 폰에 자동으로 쌓여요. 차량번호나 이름으로 찾고, 다시 보내거나 인쇄하고, 계산서는 「입금 처리」로 입금 여부를 표시해요. 기간별 합계와 엑셀(CSV) 저장도 돼요.' },
    { view: 'home', sel: '#hMn', t: '정산 · 현장 사진 · 요금표', d: '「정산」은 미입금 계산서를 모아 보고 입금 처리해요. 「현장 사진」은 계산서에 붙인 사진을 차량번호별 폴더로 보여 주고, 「요금표·할증」은 계산기에 쓰는 요금표를 그대로 보여 줘요. 보험사 긴급출동 번호는 「보험담당자」 화면 맨 위에 있어요.' },
    { view: 'home', sel: '#hCalc', t: '홈에서 시작', d: '앞으로는 앱을 열면 이 홈 화면이 나와요. 「견인비 계산하기」를 눌러 새 건을 시작하세요. 이어서 하던 건은 금액이 함께 보여요.' }
  ];

  let root = null, hole = null, card = null, steps = [], idx = 0, token = 0, openedPanel = false;
  const markSeen = () => { try { localStorage.setItem(KEY, '1'); } catch (e) {} };
  const panelEl = () => $('#doc');
  const panelOpen = () => { const p = panelEl(); return !!p && !p.hidden; };

  function cardHtml(i, n, s) {
    return '<div class="tr-n">' + (i + 1) + ' / ' + n + '</div><h3>' + s.t + '</h3><p>' + s.d + '</p>' +
      '<div class="tr-b"><button type="button" class="tr-prev"' + (i === 0 ? ' disabled' : '') + '>이전</button>' +
      '<button type="button" class="tr-next">' + (i === n - 1 ? '끝' : '다음') + '</button></div>' +
      '<button type="button" class="tr-x">건너뛰기</button>';
  }
  function build() {
    root = document.createElement('div');
    root.className = 'tr'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', '사용법 안내');
    hole = document.createElement('div'); hole.className = 'tr-hole';
    card = document.createElement('div'); card.className = 'tr-card';
    root.appendChild(hole); root.appendChild(card);
    document.body.appendChild(root);
    card.addEventListener('click', e => {
      if (e.target.closest('.tr-next')) next();
      else if (e.target.closest('.tr-prev')) go(idx - 1, -1);
      else if (e.target.closest('.tr-x')) end();
    });
  }
  const targetsOf = s => [].concat(s.sel).flatMap(q => $$(q)).filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });

  async function prepare(s) {
    const nav = window.TowNav;
    if (s.panel) {
      if (nav && nav.view() !== 'calc' && !panelOpen()) { nav.go('calc'); await sleep(140); }
      if (!panelOpen()) { if (window.TowDoc) window.TowDoc.open(); openedPanel = true; await sleep(320); }
      (s.open || []).forEach(g => { const d = $('[data-g="' + g + '"]', panelEl()); if (d) d.open = true; });
      await sleep(60);
    } else {
      if (panelOpen()) {
        if (window.TowDoc && window.TowDoc.close) window.TowDoc.close();
        await sleep(260);
      }
      const want = s.view || 'calc';
      if (nav && nav.view() !== want) { nav.go(want); await sleep(160); }   // 홈 ↔ 계산 화면
    }
  }
  function bring(els, s) {
    const r = els[0].getBoundingClientRect();
    if (s.panel) {
      const sc = $('.dbody', panelEl());
      if (sc && !(s.sel === '.dact')) sc.scrollTop += r.top - 76;
    } else if (s.top) window.scrollTo(0, 0);
    else if (!(els[0].closest && els[0].closest('#dock'))) window.scrollTo(0, Math.max(0, window.scrollY + r.top - 150));   // 아래 고정 바는 화면을 옮기지 않는다
  }
  function layout(s) {
    const els = targetsOf(s);
    if (!els.length) return;
    const vh = window.innerHeight, vw = window.innerWidth, P = 8;
    let L = 1e9, T = 1e9, R = -1e9, B = -1e9;
    els.forEach(el => { const r = el.getBoundingClientRect(); L = Math.min(L, r.left); T = Math.min(T, r.top); R = Math.max(R, r.right); B = Math.max(B, r.bottom); });
    L = Math.max(6, L - P); R = Math.min(vw - 6, R + P); T = T - P; B = B + P;
    const tall = (B - T) > vh * 0.45;                         // 긴 영역은 위쪽부터 보이게 하고 설명은 아래에 둔다
    const pos = (!tall && (T + B) / 2 > vh * 0.5) ? 'top' : 'bottom';
    card.style.top = card.style.bottom = '';
    card.style[pos] = pos === 'top' ? 'calc(10px + env(safe-area-inset-top))' : 'calc(12px + env(safe-area-inset-bottom))';
    const ch = card.getBoundingClientRect().height;
    const minT = pos === 'top' ? ch + 24 : 6, maxB = pos === 'bottom' ? vh - ch - 24 : vh - 6;
    T = Math.max(minT, T); B = Math.min(maxB, B);
    if (B - T < 40) { T = Math.max(minT, Math.min(T, maxB - 40)); B = T + 40; }
    hole.style.left = L + 'px'; hole.style.top = T + 'px'; hole.style.width = (R - L) + 'px'; hole.style.height = (B - T) + 'px';
  }
  async function go(i, dir) {
    dir = dir || 1;
    const my = ++token;
    if (i < 0) return;
    if (i >= steps.length) { end(true); return; }
    idx = i;
    const s = steps[i];
    await prepare(s);
    if (my !== token) return;
    const els = targetsOf(s);
    if (!els.length) { go(i + dir, dir); return; }   // 지금 화면에 없는 단계는 건너뛴다
    bring(els, s);
    await sleep(40);
    if (my !== token) return;
    card.innerHTML = cardHtml(i, steps.length, s);
    layout(s);
    $('.tr-next', card).focus({ preventScroll: true });
  }
  const next = () => go(idx + 1);
  function begin() {
    if (root) return;
    document.documentElement.classList.add('tr-open');
    build();
    steps = STEPS.slice(); idx = 0; openedPanel = false;
    hole.style.transition = 'none';
    go(0).then(() => { requestAnimationFrame(() => { hole.style.transition = ''; }); });
    window.addEventListener('resize', relayout);
    document.addEventListener('keydown', keys, true);
  }
  function relayout() { if (root && steps[idx]) { bring(targetsOf(steps[idx]), steps[idx]); layout(steps[idx]); } }
  function keys(e) {
    if (!root) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1, -1); }
  }
  function end() {
    if (!root) return;
    token++;
    markSeen();
    window.removeEventListener('resize', relayout);
    document.removeEventListener('keydown', keys, true);
    root.remove(); root = hole = card = null;
    document.documentElement.classList.remove('tr-open');
    if (panelOpen() && window.TowDoc && window.TowDoc.close) {
      window.TowDoc.close();
      setTimeout(() => window.scrollTo(0, 0), 350);   // 패널을 닫으면 브라우저가 예전 스크롤 위치로 되돌리므로 그 뒤에 맨 위로
    } else window.scrollTo(0, 0);
  }

  /* 처음 쓰는 사람에게 한 번만 권한다(업데이트 안내창이 떠 있으면 겹치지 않게 건너뜀) */
  function ask() {
    let seen = false;
    try { seen = !!localStorage.getItem(KEY); } catch (e) {}
    if (seen || document.querySelector('.tr-ask') || document.documentElement.classList.contains('wn-open') || document.documentElement.classList.contains('doc-open')) return;
    const a = document.createElement('div');
    a.className = 'tr-ask'; a.setAttribute('role', 'dialog'); a.setAttribute('aria-label', '사용법 안내');
    a.innerHTML = '<b>처음 쓰시나요?</b><span>입력칸을 하나씩 짚어 가며 1분 안에 알려 드려요.</span><div><button type="button" class="tr-go">사용법 보기</button><button type="button" class="tr-later">나중에</button></div>';
    document.body.appendChild(a);
    a.addEventListener('click', e => {
      if (e.target.closest('.tr-go')) { a.remove(); markSeen(); begin(); }
      else if (e.target.closest('.tr-later')) { a.remove(); markSeen(); }
    });
  }

  const btn = $('#tourBtn');
  if (btn) btn.addEventListener('click', begin);
  window.TowTour = { begin, end, ask, steps: STEPS };
  setTimeout(ask, 900);
})();
