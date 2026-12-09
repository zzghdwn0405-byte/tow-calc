/* 질문·건의 게시판 — 홈 위쪽 「질문·건의」 단추로 열린다. 처음 누를 때 home.js 가 이 파일을 불러온다.
   자주 묻는 질문(앱 안에 들어 있음) + 다른 기사님들의 질문·답변(서버: tools/board_worker.js) + 질문 남기기.
   서류·차량번호·연락처 같은 폰 안의 자료는 여기로 보내지 않는다. 서버로 가는 것은 사용자가 이 화면에 적은 이름·분류·내용뿐이다.
   brand.js 의 boardApi 가 비어 있으면 홈에 단추가 나오지 않는다. */
(function () {
  'use strict';
  const B = window.TC_BRAND || {};
  const API = String(B.boardApi || '').replace(/\/+$/, '');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = m => { if (window.TowApp && TowApp.toast) TowApp.toast(m); };

  const CATS = [['use', '사용법 질문'], ['bug', '오류 신고'], ['idea', '기능 건의']];
  const CATNAME = { use: '사용법 질문', bug: '오류 신고', idea: '기능 건의' };
  const MAXLEN = 500, NAMELEN = 12, GAP = 60, PAGE = 10;
  const NAMEKEY = 'tc.boardName', LASTKEY = 'tc.boardLast';
  const FAQ = [
    { q: '스캔본 보내기 누르면 어떻게 보내지나요?', a: '계산서가 사진(이미지)으로 만들어져서 <b>카카오톡 같은 공유창</b>으로 넘어가요. 공유창에서 카카오톡이나 문자 앱을 고르고 받을 사람(보험담당자 등)을 고르면 돼요. 현장 사진을 체크해 두었다면 사진도 한 장씩 같이 가요.' },
    { q: '야간·휴일 할증은 몇 시부터인가요?', a: '저녁 8시부터 다음 날 오전 6시까지, 그리고 휴일·법정공휴일에는 <b>30%</b> 할증이 붙어요. 계산 화면의 「할증」에서 「야간 · 휴일」을 켜면 자동으로 계산해요. 할증은 견인운임·하체작업비·안전조치비에만 붙고 견인·구난장비사용료에는 붙지 않아요.' },
    { q: '이름을 꼭 써야 하나요?', a: '아니요. 질문을 남길 때 이름은 <b>안 써도 돼요</b>. 남긴 글은 다른 기사님들도 보니까 이름은 닉네임으로 적고, 번호판·전화번호 같은 개인 정보는 적지 마세요.' }
  ];
  const svg = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const ICON = { x: svg('<path d="M5 5l14 14M19 5L5 19"/>'), back: svg('<path d="M15 5l-7 7 7 7"/>'), plus: svg('<path d="M12 5v14M5 12h14"/>'), down: svg('<path d="m6 9 6 6 6-6"/>'), right: svg('<path d="m9 6 6 6-6 6"/>'), warn: svg('<path d="M12 4 3 20h18Z"/><path d="M12 10v4.5M12 17.5v.1"/>') };

  let el = null, items = [], more = false, loaded = false, loading = false, err = '', openFaq = 0, cat = 'use', posting = false, token = 0;

  /* ── 서버 ── */
  async function api(path, opt) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 12000);
    try {
      const r = await fetch(API + path, Object.assign({ signal: ac.signal, cache: 'no-store' }, opt));
      let j = null; try { j = await r.json(); } catch (e) {}
      return { st: r.status, j: j || {} };
    } finally { clearTimeout(t); }
  }
  const NET = '인터넷이 약하거나 서버가 응답하지 않아요. 잠시 뒤 다시 눌러 주세요.';

  /* ── 글 검사(서버와 같은 기준 — 올리기 전에 바로 알려 주려는 것) ── */
  const URL_RE = /(?:https?:\/\/|ftp:\/\/|www\.|:\/\/)|(?:[a-z0-9-]{2,}\.(?:com|net|org|kr|co|io|me|app|xyz|link|ly|gl|cc|tv|info|biz|shop|site|top|vip|club|online)\b)/i;
  const PHONE_RE = /01[016789]\D{0,3}\d{3,4}\D{0,3}\d{4}|\+?82[\s.-]?\(?0?1[016789]\D{0,3}\d{3,4}\D{0,3}\d{4}|(?:\+?82[\s.-]?)?0\d{1,2}[\s.-]?\d{3,4}[\s.-]?\d{4}/;
  const PLATE_RE = /\d{2,3}\s?[가-힣]\s?\d{4}/;
  function problem(name, text) {
    const t = String(text || '').trim();
    if (Array.from(t).length < 2) return '내용을 적어 주세요.';
    if (Array.from(t).length > MAXLEN) return '내용은 ' + MAXLEN + '자까지 적을 수 있어요.';
    for (const [lab, s] of [['이름', name], ['내용', t]]) {
      if (!s) continue;
      if (URL_RE.test(s)) return lab + '에 인터넷 주소(링크)는 넣을 수 없어요.';
      if (PHONE_RE.test(s)) return '전화번호는 빼고 적어 주세요.';
      if (PLATE_RE.test(s)) return '차량 번호판은 빼고 적어 주세요.';
    }
    return '';
  }

  const dateOf = ms => { const d = new Date(ms); return String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0'); };
  const lineOf = t => String(t || '').replace(/\s+/g, ' ').trim();

  /* ── 화면 만들기 ── */
  function build() {
    el = document.createElement('section');
    el.id = 'bd'; el.className = 'docpanel'; el.hidden = true;
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '질문·건의 게시판');
    el.innerHTML = `
      <div class="bdv" id="bdMain">
        <header class="dtop"><button type="button" class="tbtn sq" id="bdClose" aria-label="닫기">${ICON.x}</button><h2>질문·건의 게시판</h2><button type="button" class="bdplus" id="bdNew">${ICON.plus}질문하기</button></header>
        <div class="dbody"><div class="dform">
          <p class="dnote bdintro">같은 궁금증이 많아서 <b>자주 묻는 질문</b>을 먼저 모았어요. 없으면 편하게 남겨 주세요.</p>
          <section class="bdcard"><div class="bdch"><h3>자주 묻는 질문</h3><span>${FAQ.length}개</span></div><div id="bdFaq"></div></section>
          <section class="bdcard"><div class="bdch"><h3>최근 질문·답변</h3></div><div id="bdList" aria-live="polite"></div><button type="button" class="bdmore" id="bdMore" hidden>이전 질문 더 보기</button></section>
        </div></div>
        <footer class="dact one"><button type="button" class="btn bdask" id="bdAsk">궁금한 점이나 고칠 점 남기기</button></footer>
      </div>
      <div class="bdv" id="bdView" hidden>
        <header class="dtop"><button type="button" class="tbtn sq" id="bdVBack" aria-label="뒤로">${ICON.back}</button><h2>질문과 답변</h2></header>
        <div class="dbody"><div class="dform" id="bdVBody"></div></div>
      </div>
      <div class="bdv" id="bdWrite" hidden>
        <header class="dtop"><button type="button" class="tbtn sq" id="bdWBack" aria-label="뒤로">${ICON.back}</button><h2>질문 남기기</h2></header>
        <div class="dbody"><div class="dform">
          <p class="dnote bdintro">회원가입·비밀번호 없이 바로 올라가요.<br>남긴 글은 <b>다른 기사님들도 함께 봐요.</b></p>
          <section class="bdcard"><div class="bdch"><h3><label for="bdName">이름 (또는 닉네임)</label></h3><span>안 써도 돼요</span></div>
            <input id="bdName" class="bdinp" type="text" maxlength="${NAMELEN}" placeholder="예) 목포 홍기사" autocomplete="off"></section>
          <section class="bdcard"><div class="bdch"><h3 id="bdCatL">어떤 이야기인가요?</h3><span>하나만 골라 주세요</span></div>
            <div class="bdchips" id="bdCats" role="radiogroup" aria-labelledby="bdCatL">${CATS.map(c => `<button type="button" role="radio" data-c="${c[0]}" aria-checked="${c[0] === 'use'}">${c[1]}</button>`).join('')}</div></section>
          <section class="bdcard"><div class="bdch"><h3><label for="bdText">내용</label></h3><span>${MAXLEN}자까지</span></div>
            <div class="bdta"><textarea id="bdText" rows="8" maxlength="${MAXLEN}" placeholder="궁금한 점이나 불편한 점을 편하게 적어 주세요."></textarea><span class="bdcnt" id="bdCnt">0 / ${MAXLEN}</span></div>
            <p class="bdwarn">${ICON.warn}<span>번호판·전화번호는 빼고 적어 주세요.</span></p>
            <p class="bderr" id="bdErr" role="alert" hidden></p>
            <input class="bdhp" id="bdHp" type="text" tabindex="-1" autocomplete="off" aria-hidden="true"></section>
        </div></div>
        <footer class="dact one"><button type="button" class="btn" id="bdPost">올리기</button></footer>
      </div>`;
    document.body.appendChild(el);

    $('#bdClose', el).addEventListener('click', close);
    $('#bdNew', el).addEventListener('click', openWrite);
    $('#bdAsk', el).addEventListener('click', openWrite);
    $('#bdVBack', el).addEventListener('click', back);
    $('#bdWBack', el).addEventListener('click', back);
    $('#bdMore', el).addEventListener('click', () => load(false));
    $('#bdFaq', el).addEventListener('click', e => {
      const b = e.target.closest('[data-q]'); if (!b) return;
      const i = +b.dataset.q; openFaq = openFaq === i ? -1 : i; paintFaq();
    });
    $('#bdList', el).addEventListener('click', e => {
      if (e.target.closest('[data-retry]')) { load(true); return; }
      const b = e.target.closest('[data-id]'); if (!b) return;
      const it = items.find(x => String(x.id) === b.dataset.id); if (it) openItem(it);
    });
    $('#bdCats', el).addEventListener('click', e => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      cat = b.dataset.c; $$('#bdCats [data-c]', el).forEach(x => x.setAttribute('aria-checked', String(x.dataset.c === cat)));
    });
    $('#bdText', el).addEventListener('input', () => { cnt(); hideErr(); });
    $('#bdName', el).addEventListener('input', hideErr);
    $('#bdPost', el).addEventListener('click', post);
    el.addEventListener('keydown', e => { if (e.key === 'Escape') back(); });
    window.addEventListener('popstate', sync);
  }

  /* ── 그리기 ── */
  function paintFaq() {
    $('#bdFaq', el).innerHTML = FAQ.map((f, i) => `<div class="bdq${openFaq === i ? ' on' : ''}"><button type="button" data-q="${i}" aria-expanded="${openFaq === i}" aria-controls="bdA${i}"><span>${esc(f.q)}</span>${ICON.down}</button><div class="bda" id="bdA${i}" role="region"${openFaq === i ? '' : ' hidden'}><p>${f.a}</p></div></div>`).join('');
  }
  function row(it) {
    const done = !!it.answer;
    return `<button type="button" class="bdit" data-id="${esc(it.id)}"><span class="bdmain"><b>${esc(lineOf(it.text))}</b><span class="bdmeta"><i class="bdb ${done ? 'ok' : 'wait'}">${done ? '답변완료' : '확인중'}</i><small>${esc(it.name || '이름 없음')} · ${dateOf(it.at)}</small></span></span>${ICON.right}</button>`;
  }
  function paintList() {
    const box = $('#bdList', el);
    if (!loaded && loading) box.innerHTML = '<p class="bdempty">불러오는 중…</p>';
    else if (!loaded && err) box.innerHTML = `<p class="bdempty">${esc(err)}</p><button type="button" class="bdretry" data-retry>다시 불러오기</button>`;
    else if (!items.length) box.innerHTML = '<p class="bdempty">아직 올라온 질문이 없어요.<br>첫 질문을 남겨 보세요.</p>';
    else box.innerHTML = items.map(row).join('');
    const mb = $('#bdMore', el); mb.hidden = !(loaded && more); mb.disabled = loading; mb.textContent = loading ? '불러오는 중…' : '이전 질문 더 보기';
  }
  async function load(reset) {
    if (loading) return;
    loading = true; err = ''; const my = ++token;
    paintList();
    try {
      const before = reset || !items.length ? '' : '&before=' + items[items.length - 1].id;
      const r = await api('/board/list?limit=' + PAGE + before);
      if (my !== token) return;
      if (r.st !== 200 || !r.j.ok) throw new Error('bad');
      items = reset ? r.j.items : items.concat(r.j.items.filter(x => !items.some(y => y.id === x.id)));
      more = !!r.j.more; loaded = true;
    } catch (e) {
      if (my !== token) return;
      err = '목록을 불러오지 못했어요. ' + NET;
      if (loaded) toast('목록을 불러오지 못했습니다');
    } finally { if (my === token) { loading = false; paintList(); } }
  }
  function openItem(it) {
    const done = !!it.answer;
    $('#bdVBody', el).innerHTML = `
      <section class="bdcard">
        <div class="bdvh"><i class="bdchip">${esc(CATNAME[it.cat] || '질문')}</i><small>${esc(it.name || '이름 없음')} · ${dateOf(it.at)}</small></div>
        <p class="bdvt">${esc(it.text)}</p>
      </section>
      <section class="bdcard bdans${done ? ' on' : ''}">
        <div class="bdch"><h3>${done ? '답변' : '확인 중이에요'}</h3>${done && it.answerAt ? '<span>' + dateOf(it.answerAt) + '</span>' : ''}</div>
        <p class="bdvt">${done ? esc(it.answer) : '답변이 달리면 여기에 보여요.'}</p>
      </section>`;
    show('bdView'); push(3); $('.dbody', $('#bdView', el)).scrollTop = 0; $('#bdVBack', el).focus();
  }

  /* ── 화면 전환(뒤로가기 단추와 맞춘다) ── */
  const ids = ['bdMain', 'bdView', 'bdWrite'];
  function show(id) { ids.forEach(i => { $('#' + i, el).hidden = i !== id; }); }
  function push(n) { try { history.pushState({ bd: n }, ''); } catch (e) {} }
  function sync() {
    if (!el || el.hidden) return;
    const n = history.state && history.state.bd;
    if (!n) { hide(); return; }
    show(n === 3 ? 'bdView' : n === 2 ? 'bdWrite' : 'bdMain');
  }
  function depth() { const n = history.state && history.state.bd; return n ? (n === 1 ? 1 : 2) : 0; }
  function back() { if (history.state && history.state.bd) history.back(); else hide(); }
  function close() { const d = depth(); if (d) history.go(-d); else hide(); }
  function hide() { if (!el) return; el.hidden = true; document.documentElement.classList.remove('doc-open'); show('bdMain'); }

  function open() {
    if (!API) return;
    if (!el) build();
    paintFaq(); paintList(); show('bdMain');
    el.hidden = false; document.documentElement.classList.add('doc-open');
    push(1); $('.dbody', $('#bdMain', el)).scrollTop = 0; $('#bdClose', el).focus();
    load(true);
  }

  /* ── 질문 남기기 ── */
  function cnt() { const n = Array.from($('#bdText', el).value).length; $('#bdCnt', el).textContent = n + ' / ' + MAXLEN; }
  function hideErr() { const e = $('#bdErr', el); e.hidden = true; }
  function showErr(m) { const e = $('#bdErr', el); e.textContent = m; e.hidden = false; }
  function openWrite() {
    try { $('#bdName', el).value = localStorage.getItem(NAMEKEY) || $('#bdName', el).value; } catch (e) {}
    cnt(); hideErr(); show('bdWrite'); push(2);
    $('.dbody', $('#bdWrite', el)).scrollTop = 0; setTimeout(() => $('#bdText', el).focus(), 60);
  }
  async function post() {
    if (posting) return;
    const name = $('#bdName', el).value.trim(), text = $('#bdText', el).value.trim(), btn = $('#bdPost', el);
    const p = problem(name, text); if (p) { showErr(p); return; }
    let last = 0; try { last = +localStorage.getItem(LASTKEY) || 0; } catch (e) {}
    const wait = Math.ceil(GAP - (Date.now() - last) / 1000);
    if (wait > 0 && wait <= GAP) { showErr('방금 올리셨어요. ' + wait + '초 뒤에 다시 올려 주세요.'); return; }
    posting = true; btn.disabled = true; btn.textContent = '올리는 중…'; hideErr();
    try {
      const r = await api('/board/post', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, cat, text, hp: $('#bdHp', el).value }) });
      if (r.st === 200 && r.j.ok) {
        try { localStorage.setItem(LASTKEY, String(Date.now())); localStorage.setItem(NAMEKEY, name); } catch (e) {}
        if (r.j.item) { items = [r.j.item].concat(items.filter(x => x.id !== r.j.item.id)); loaded = true; }
        $('#bdText', el).value = ''; cat = 'use'; $$('#bdCats [data-c]', el).forEach(x => x.setAttribute('aria-checked', String(x.dataset.c === 'use')));
        back(); paintList(); toast('질문을 올렸습니다'); load(true);
      } else showErr(r.j.message || '올리지 못했어요. 잠시 뒤 다시 눌러 주세요.');
    } catch (e) { showErr(NET); }
    finally { posting = false; btn.disabled = false; btn.textContent = '올리기'; }
  }

  window.TowBoard = { open, available: !!API };
})();
