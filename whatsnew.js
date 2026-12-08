/* 업데이트 안내 — 앱이 새 버전으로 바뀐 첫 실행에 '바뀐 내용'을 보여 주고, 버전을 누르면 지난 내역도 볼 수 있다.
   카투가이드와 견인비 계산기가 같이 쓴다. 앱마다 changelog.js 에 내역(최신이 맨 위)을 적는다.
   WhatsNew.init({ list, version, key })  — key: 마지막으로 본 버전을 적어 둘 localStorage 이름 */
(function () {
  'use strict';
  let CFG = null, el = null, lastFocus = null, mustAck = false;   // mustAck: 새 버전 안내는 「확인」을 누를 때까지 안 닫히고, 읽었다는 기록도 그때 남긴다
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function build() {
    el = document.createElement('div');
    el.className = 'wn'; el.hidden = true;
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'wn-h');
    el.innerHTML = '<div class="wn-back" data-wn-close></div><div class="wn-card"><div class="wn-head"><h2 id="wn-h"></h2><p class="wn-sub"></p></div><div class="wn-body"></div><button type="button" class="wn-ok" data-wn-close>확인</button></div>';
    document.body.appendChild(el);
    el.addEventListener('click', e => { const t = e.target.closest('[data-wn-close]'); if (!t) return; if (mustAck && t.classList.contains('wn-back')) return; close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && el && !el.hidden && !mustAck) close(); });
  }
  function entryHtml(e, fresh) {
    return '<section class="wn-e' + (fresh ? ' fresh' : '') + '"><div class="wn-t"><b class="wn-v">' + esc(e.v) + '</b>' +
      (e.date ? '<span>' + esc(e.date) + '</span>' : '') + (fresh ? '<i>NEW</i>' : '') + '</div>' +
      (e.title ? '<h3>' + esc(e.title) + '</h3>' : '') +
      '<ul>' + e.items.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul></section>';
  }
  function show(title, sub, entries, freshCount) {
    if (!el) build();
    mustAck = freshCount > 0;
    el.querySelector('#wn-h').textContent = title;
    el.querySelector('.wn-sub').textContent = sub || '';
    el.querySelector('.wn-sub').hidden = !sub;
    el.querySelector('.wn-body').innerHTML = entries.length ? entries.map((e, i) => entryHtml(e, i < freshCount)).join('') : '<p class="wn-empty">아직 업데이트 내역이 없어요. 새 버전이 나오면 여기에 쌓여요.</p>';
    el.querySelector('.wn-body').scrollTop = 0;
    lastFocus = document.activeElement;
    el.hidden = false;
    document.documentElement.classList.add('wn-open');
    el.querySelector('.wn-ok').focus();
  }
  function close() {
    if (!el || el.hidden) return;
    if (mustAck) { mustAck = false; try { localStorage.setItem(CFG.key, CFG.version); } catch (e) {} }
    el.hidden = true;
    document.documentElement.classList.remove('wn-open');
    if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (e) {}
  }
  /* 지난번에 본 버전 이후의 내역만 모은다. 지난 버전이 목록에 없으면 최신 한 건만. */
  function since(prev) {
    const L = CFG.list;
    const i = L.findIndex(e => e.v === prev);
    return i > 0 ? L.slice(0, i) : (i === 0 ? [] : L.slice(0, 1));
  }
  function init(cfg) {
    CFG = cfg;
    let prev = null;
    try { prev = localStorage.getItem(cfg.key); if (!prev) localStorage.setItem(cfg.key, cfg.version); } catch (e) {}
    if (prev && prev !== cfg.version) {
      const fresh = since(prev);
      if (fresh.length) show('업데이트됐어요', prev + ' → ' + cfg.version, fresh, fresh.length);
      else { try { localStorage.setItem(cfg.key, cfg.version); } catch (e) {} }   // 보여 줄 새 내역이 없으면 기록만 맞춘다
    }
  }
  function history() {
    if (!CFG) return;
    show('업데이트 내역', '지금 버전 ' + CFG.version, CFG.list, 0);
  }
  window.WhatsNew = { init, history, close };
  document.addEventListener('click', e => { if (e.target.closest('[data-wn-open]')) history(); });
})();
