/* 보험사 긴급출동 연락처 — 눌러서 바로 전화. 번호는 바뀔 수 있어서 직접 고치고 추가·삭제할 수 있다(이 폰에만 저장). */
(function () {
  'use strict';
  const KEY = 'tc.contacts';
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DEFAULTS = [
    ['삼성화재', '1588-5114'], ['현대해상', '1588-5656'], ['DB손해보험', '1588-0100'], ['KB손해보험', '1544-0114'],
    ['메리츠화재', '1566-7711'], ['한화손해보험', '1566-8000'], ['롯데손해보험', '1588-3344'], ['흥국화재', '1688-1688'],
    ['농협손해보험', '1644-9000'], ['하나손해보험', '1566-3000'], ['캐롯손해보험', '1566-0300'], ['한국도로공사 긴급견인', '1588-2504']
  ].map(a => ({ n: a[0], t: a[1] }));
  const telOf = t => String(t || '').replace(/[^\d+*#]/g, '');

  let list = null, panel = null, editing = false;
  function load() {
    try {
      const j = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (Array.isArray(j) && j.every(x => x && typeof x.n === 'string' && typeof x.t === 'string')) return j;
    } catch (e) {}
    return DEFAULTS.map(x => Object.assign({}, x));
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {} }

  function paint() {
    const box = $('#ctList', panel);
    if (!list.length) { box.innerHTML = '<p class="rempty">연락처가 없어요. 아래에서 추가하거나 처음 목록으로 되돌리세요.</p>'; return; }
    box.innerHTML = list.map((c, i) => editing
      ? `<div class="cted"><label class="fld"><span class="fl">이름</span><span class="fi"><input data-i="${i}" data-k="n" type="text" value="${esc(c.n)}" autocomplete="off"></span></label><label class="fld"><span class="fl">전화번호</span><span class="fi"><input data-i="${i}" data-k="t" type="tel" inputmode="tel" value="${esc(c.t)}" autocomplete="off"></span></label><button type="button" class="ctdel" data-del="${i}">이 연락처 지우기</button></div>`
      : `<a class="ctrow" href="tel:${esc(telOf(c.t))}"><span class="ctn"><b>${esc(c.n)}</b><small>${esc(c.t)}</small></span><span class="ctcall"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/></svg>전화</span></a>`).join('');
    $('#ctAdd', panel).hidden = !editing;
    $('#ctReset', panel).hidden = !editing;
    $('#ctEdit', panel).textContent = editing ? '완료' : '고치기';
    $('#ctEdit', panel).setAttribute('aria-pressed', String(editing));
  }

  function build() {
    list = load();
    panel = document.createElement('section');
    panel.id = 'ct'; panel.className = 'docpanel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-label', '보험사 연락처');
    panel.innerHTML = `
      <header class="dtop"><button type="button" class="tbtn sq" id="ctClose" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button><h2>보험사 연락처</h2><button type="button" class="pill ctedit" id="ctEdit" aria-pressed="false">고치기</button></header>
      <div class="dbody"><div class="dform">
        <p class="dnote">보험사 긴급출동(사고·고장 접수) 번호예요. 눌러서 바로 전화를 걸 수 있어요. 번호는 회사 사정으로 바뀔 수 있으니 이상하면 「고치기」로 수정하세요.</p>
        <div class="ctlist" id="ctList"></div>
        <div class="dg ctadd" id="ctAdd" hidden><div class="dfs"><label class="fld" for="ctN"><span class="fl">새 이름</span><span class="fi"><input id="ctN" type="text" placeholder="예: ○○보험 담당자" autocomplete="off"></span></label><label class="fld" for="ctT"><span class="fl">전화번호</span><span class="fi"><input id="ctT" type="tel" inputmode="tel" placeholder="숫자와 -만" autocomplete="off"></span></label><button type="button" class="btn" id="ctPlus">추가하기</button></div></div>
        <button type="button" class="dclear" id="ctReset" hidden>처음 목록으로 되돌리기</button>
      </div></div>`;
    document.body.appendChild(panel);
    $('#ctClose', panel).addEventListener('click', close);
    $('#ctEdit', panel).addEventListener('click', () => { editing = !editing; paint(); });
    $('#ctList', panel).addEventListener('input', e => {
      const i = e.target.dataset && e.target.dataset.i; if (i == null) return;
      list[+i][e.target.dataset.k] = e.target.value; save();   // 입력 중에는 다시 그리지 않는다(커서 유지)
    });
    $('#ctList', panel).addEventListener('click', e => {
      const b = e.target.closest('[data-del]'); if (!b) return;
      if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = '한 번 더 누르면 지워요'; setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = '이 연락처 지우기'; } }, 3000); return; }
      list.splice(+b.dataset.del, 1); save(); paint();
    });
    $('#ctPlus', panel).addEventListener('click', () => {
      const n = $('#ctN', panel).value.trim(), t = $('#ctT', panel).value.trim();
      if (!n || !telOf(t)) { if (window.TowApp) TowApp.toast('이름과 전화번호를 적어 주세요'); return; }
      list.push({ n, t }); save(); $('#ctN', panel).value = ''; $('#ctT', panel).value = ''; paint();
      const body = $('.dbody', panel); body.scrollTop = 0;
      if (window.TowApp) TowApp.toast('추가했습니다');
    });
    let rt = 0;
    $('#ctReset', panel).addEventListener('click', e => {
      const b = e.currentTarget;
      if (!rt) { b.textContent = '한 번 더 누르면 처음 목록으로'; b.classList.add('armed'); rt = setTimeout(() => { rt = 0; b.textContent = '처음 목록으로 되돌리기'; b.classList.remove('armed'); }, 3000); return; }
      clearTimeout(rt); rt = 0; b.textContent = '처음 목록으로 되돌리기'; b.classList.remove('armed');
      list = DEFAULTS.map(x => Object.assign({}, x)); save(); paint();
      if (window.TowApp) TowApp.toast('처음 목록으로 되돌렸습니다');
    });
    window.addEventListener('popstate', () => { if (panel && !panel.hidden && !(history.state && history.state.ct)) hide(); });
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  }

  function open() {
    if (!panel) build();
    editing = false; list = load(); paint();
    panel.hidden = false;
    document.documentElement.classList.add('doc-open');
    try { history.pushState({ ct: 1 }, ''); } catch (e) {}
    $('.dbody', panel).scrollTop = 0;
    $('#ctClose', panel).focus();
  }
  function hide() { panel.hidden = true; if (!document.querySelector('.docpanel:not([hidden])')) document.documentElement.classList.remove('doc-open'); }
  function close() { if (history.state && history.state.ct) history.back(); else hide(); }

  window.TowContacts = { open, close, defaults: DEFAULTS };
})();
