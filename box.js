/* 내 서류함 — 서명받은 구난동의서와 보낸 표준계산서를 이 폰(IndexedDB)에 이미지로 남겨 두고,
   차량번호·이름으로 찾아 다시 보내거나(스캔본·PDF·문자) 인쇄·삭제한다. 서버로는 아무것도 보내지 않는다. */
(function () {
  'use strict';
  const A = window.TowApp, D = window.TowDoc;
  if (!A || !D || !D.util) return;
  const U = D.util;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const num = n => Number(n).toLocaleString('ko-KR');
  const KIND = { consent: '구난동의서', bill: '표준계산서' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const p2 = n => String(n).padStart(2, '0');
  const stamp = ts => { const d = new Date(ts); return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '. ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); };
  const ymd = ts => { const d = new Date(ts); return d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()); };

  /* ── 저장소 ── */
  const DBN = 'tc-box', ST = 'docs', PH = 'photos';
  let dbp = null;
  const has = () => typeof indexedDB !== 'undefined';
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const q = indexedDB.open(DBN, 2);   // v2: 현장 사진 저장소(photos)가 늘었다
      q.onupgradeneeded = () => {
        const d = q.result;
        if (!d.objectStoreNames.contains(ST)) d.createObjectStore(ST, { keyPath: 'id' });
        if (!d.objectStoreNames.contains(PH)) d.createObjectStore(PH, { keyPath: 'id' }).createIndex('doc', 'doc');
      };
      q.onsuccess = () => { q.result.onversionchange = () => { q.result.close(); dbp = null; }; res(q.result); };
      q.onerror = () => rej(q.error);
    });
    return dbp;
  }
  const run = (mode, fn, st) => db().then(d => new Promise((res, rej) => {
    const t = d.transaction(st || ST, mode), r = fn(t.objectStore(st || ST), t);
    t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
  const put = rec => run('readwrite', s => s.put(rec));
  const del = id => run('readwrite', s => s.delete(id));
  const clearAll = () => Promise.all([run('readwrite', s => s.clear()), run('readwrite', s => s.clear(), PH)]);

  /* ── 현장 사진 — 계산서(docId)마다 여러 장. 크기를 줄여(긴 쪽 2000px) 이 폰에만 저장하고,
        스캔본을 보낼 때 체크한 사진만 계산서 뒤에 붙여 한 번에 보낸다. 날짜·주소가 찍힌 사진도 글자가 그대로 남는다. ── */
  const MAXPH = 20;
  const phAll = docId => run('readonly', s => s.index('doc').getAll(docId), PH).then(a => (a || []).sort((x, y) => x.ts - y.ts));
  const phDel = id => run('readwrite', s => s.delete(id), PH);
  const phDelDoc = docId => run('readwrite', s => { const c = s.index('doc').openKeyCursor(IDBKeyRange.only(docId)); c.onsuccess = () => { const k = c.result; if (k) { s.delete(k.primaryKey); k.continue(); } }; }, PH);
  const phMove = async (from, to) => { if (from === to) return 0; const a = await phAll(from); if (!a.length) return 0; await run('readwrite', s => { a.forEach(r => { r.doc = to; s.put(r); }); }, PH); return a.length; };
  const phCount = docId => run('readonly', s => s.index('doc').count(docId), PH).then(n => n || 0).catch(() => 0);
  async function shrink(file, side, q) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { bmp = await createImageBitmap(file); }
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp.close) bmp.close();
    return U.toBlob(c, 'image/jpeg', q);
  }
  async function phAdd(docId, files) {
    const room = MAXPH - await phCount(docId), arr = Array.from(files || []).slice(0, Math.max(0, room));
    let ok = 0, fail = 0; const t0 = Date.now();
    for (let i = 0; i < arr.length; i++) {
      try {
        const blob = await shrink(arr[i], 2000, 0.85), th = await shrink(arr[i], 320, 0.7);
        await run('readwrite', s => s.put({ id: docId + '#' + (t0 + i), doc: docId, ts: t0 + i, blob, th }), PH); ok++;
      } catch (e) { fail++; }
    }
    return { ok, fail, over: Math.max(0, Array.from(files || []).length - arr.length) };
  }
  async function list() {
    if (!has()) return [];
    try { return ((await run('readonly', s => s.getAll())) || []).sort((a, b) => b.ts - a.ts); } catch (e) { return []; }
  }


  /* 사진 칸(계산서 화면·서류함 상세에서 같이 쓴다). 체크한 사진만 보낼 때 같이 간다. 사진은 합치지 않고 한 장씩 따로 보낸다. */
  function photoUI(host, getDoc) {
    host.innerHTML = '<div class="pho"><div class="pho-h"><b>현장 사진</b><small class="pho-n"></small></div><div class="pho-g"></div>'
      + '<div class="pho-b"><button type="button" class="btn ghost" data-a="add">사진 추가</button><button type="button" class="btn ghost" data-a="cam">사진 찍기</button></div>'
      + '<p class="hint pho-t"></p>'
      + '<input type="file" accept="image/*" multiple hidden data-i="add"><input type="file" accept="image/*" capture="environment" hidden data-i="cam"></div>';
    const g = $('.pho-g', host), n = $('.pho-n', host), t = $('.pho-t', host), off = new Set(), urls = [];
    let items = [];
    const clearUrls = () => { urls.splice(0).forEach(u => URL.revokeObjectURL(u)); };
    async function render() {
      clearUrls();
      try { items = await phAll(getDoc()); } catch (e) { items = []; }
      g.innerHTML = '';
      items.forEach(r => {
        const u = URL.createObjectURL(r.th || r.blob); urls.push(u);
        const c = document.createElement('div'); c.className = 'pho-c'; c.dataset.id = r.id;
        c.innerHTML = '<button type="button" class="pho-s" aria-label="보낼 사진 선택" aria-pressed="' + (off.has(r.id) ? 'false' : 'true') + '"><img alt="현장 사진"></button><button type="button" class="pho-x" aria-label="사진 지우기">×</button>';
        $('img', c).src = u; g.appendChild(c);
      });
      const sel = items.filter(r => !off.has(r.id)).length;
      n.textContent = items.length ? items.length + '장 · 보낼 사진 ' + sel + '장' : '';
      t.textContent = items.length ? '체크한 사진이 스캔본과 함께 한 장씩 따로 가요. PDF·인쇄에는 들어가지 않아요.' : '사진을 붙여 두면 스캔본을 보낼 때 같이 보낼 수 있어요. 이 폰에만 저장돼요.';
      $('[data-a="add"]', host).disabled = items.length >= MAXPH; $('[data-a="cam"]', host).disabled = items.length >= MAXPH;
    }
    async function add(files) {
      if (!files || !files.length) return;
      const r = await phAdd(getDoc(), files); await render();
      if (r.fail) A.toast('열지 못한 사진이 ' + r.fail + '장 있어요');
      else if (r.over) A.toast('사진은 한 건에 ' + MAXPH + '장까지 붙일 수 있어요');
      else if (r.ok) A.toast('사진 ' + r.ok + '장을 붙였습니다');
    }
    host.addEventListener('change', e => { const i = e.target.closest('input[type=file]'); if (!i) return; const f = Array.from(i.files); i.value = ''; add(f); });
    host.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.a) { $('input[data-i="' + b.dataset.a + '"]', host).click(); return; }
      const c = b.closest('.pho-c'); if (!c) return;
      if (b.classList.contains('pho-s')) { const id = c.dataset.id; if (off.has(id)) off.delete(id); else off.add(id); b.setAttribute('aria-pressed', String(!off.has(id))); const k = items.filter(r => !off.has(r.id)).length; n.textContent = items.length + '장 · 보낼 사진 ' + k + '장'; return; }
      if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = '삭제'; setTimeout(() => { b.classList.remove('armed'); b.textContent = '×'; }, 2500); return; }
      phDel(c.dataset.id).then(render);
    });
    return { render, selected: async () => (await phAll(getDoc())).filter(r => !off.has(r.id)) };
  }
  const phName = (m, i) => '현장사진_' + ymd(m.ts) + (m.carNo ? '_' + String(m.carNo).replace(/[^0-9A-Za-zㄱ-힝]/g, '') : '') + '_' + (i + 1) + '.jpg';

  /* ── 저장하기 (구난동의서: 서명할 때 / 표준계산서: 보내기·PDF·인쇄할 때) ── */
  const textOf = m => {
    const head = '[' + (m.type === 'consent' ? '구난동의서' : '견인 요금 내역') + '] ' + [m.carNo, m.carName].filter(Boolean).join(' ');
    return head + '\n' + (m.lines || []).map(l => l.label + ' ' + num(l.amount) + '원').join('\n') + '\n합계 ' + num(m.total) + '원 (부가세 포함)';
  };
  async function store(meta, cv) {
    if (!has()) return false;
    try {
      const blob = await U.toBlob(cv, 'image/png');
      meta.blob = blob; meta.text = textOf(meta);
      const old = await run('readonly', s => s.get(meta.id));   // 같은 계산서를 다시 보내도 입금 상태는 그대로 둔다
      if (old && old.paid) { meta.paid = old.paid; meta.paidAt = old.paidAt; }
      await put(meta);
      if (meta.type === 'bill') await phMove('draft', meta.id).catch(() => 0);   // 계산서 화면에서 붙인 사진을 이 계산서로 옮긴다
      refresh(); return true;
    } catch (e) { return false; }
  }
  function saveConsent(cv) {
    const C = window.TowConsent && TowConsent.state;
    if (!C || !C.sig || !C.snap) return false;
    const P = D.P;
    return store({ id: 'cs-' + C.signedAt, type: 'consent', ts: Date.parse(C.signedAt) || Date.now(), carNo: P.carNo, carName: P.carName,
      name: C.custName, role: C.role, phone: P.phone, insurer: P.insurer, total: C.snap.total, lines: C.snap.lines }, cv);
  }
  function saveBill(cv) {
    const r = A.result(), P = D.P;
    if (!(r.total > 0) && !P.carNo) return false;
    const now = Date.now();
    return store({ id: 'bill-' + ymd(now) + '-' + (String(P.carNo || '').replace(/\s/g, '') || 'x'), type: 'bill', ts: now, carNo: P.carNo, carName: P.carName,
      name: '', phone: P.phone, insurer: P.insurer, paid: false, total: r.total, lines: r.lines.map(l => ({ label: l.label, amount: l.amount })) }, cv);
  }

  /* ── 목록 화면 ── */
  let panel, view, filter = 'all', q = '', cur = null, curUrl = '', recs = [], phui = null;
  const itemHtml = m => `<button type="button" class="bxit" data-id="${esc(m.id)}"><span class="bxtag ${m.type}">${m.type === 'consent' ? '동의서' : '계산서'}</span><span class="bxmain"><b>${esc(m.carNo || '차량번호 없음')}</b>${m.carName ? ' ' + esc(m.carName) : ''}<small>${stamp(m.ts)}${m.name ? ' · ' + esc(m.name) : ''}${m.insurer ? ' · ' + esc(m.insurer) : ''}</small></span><span class="bxamt">${num(m.total)}원${m.type === 'bill' ? `<small class="${m.paid ? 'paid' : 'unpaid'}">${m.paid ? '입금완료' : '미입금'}</small>` : ''}</span></button>`;
  let dFrom = '', dTo = '';
  const dayStart = s => (s ? new Date(s + 'T00:00:00').getTime() : 0), dayEnd = s => (s ? new Date(s + 'T23:59:59').getTime() : Infinity);
  const filtered = () => recs.filter(m => (filter === 'all' || (filter === 'unpaid' ? m.type === 'bill' && !m.paid : m.type === filter))
    && m.ts >= dayStart(dFrom) && m.ts <= dayEnd(dTo)
    && (!q || (String(m.carNo || '') + ' ' + (m.carName || '') + ' ' + (m.name || '') + ' ' + (m.phone || '') + ' ' + (m.insurer || '')).replace(/\s/g, '').toLowerCase().indexOf(q.replace(/\s/g, '').toLowerCase()) >= 0));
  function paintList() {
    if (!panel) return;
    const f = filtered();
    $('#bxList').innerHTML = f.length ? f.map(itemHtml).join('') : '<p class="rempty">' + (recs.length ? '찾는 서류가 없어요.' : '아직 저장된 서류가 없어요. 구난동의서에 서명을 받거나 표준계산서를 보내면 여기에 쌓여요.') + '</p>';
    $('#bxCount').textContent = recs.length ? '전체 ' + recs.length + '건' : '';
    $('#bxAll').hidden = !recs.length;
    const bills = f.filter(m => m.type === 'bill'), sum = bills.reduce((s, m) => s + m.total, 0), un = bills.filter(m => !m.paid).reduce((s, m) => s + m.total, 0);
    const sm = $('#bxSum'); sm.hidden = !bills.length;
    sm.innerHTML = bills.length ? `계산서 <b>${bills.length}건</b> · 합계 <b>${num(sum)}원</b><br>미입금 <b>${num(un)}원</b> · 입금완료 <b>${num(sum - un)}원</b>` : '';
    $('#bxCsv').hidden = !f.length;
    $('#bxTax').hidden = !recs.some(m => m.type === 'bill');
  }
  async function refresh() { recs = await list(); paintList(); document.dispatchEvent(new CustomEvent('tc:box')); }

  function build() {
    panel = document.createElement('section');
    panel.id = 'bx'; panel.className = 'docpanel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-label', '내 서류함');
    panel.innerHTML = `
      <header class="dtop"><button type="button" class="tbtn sq" id="bxClose" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button><h2>내 서류함</h2><span class="bxn" id="bxCount"></span></header>
      <div class="dbody"><div class="dform">
        <label class="fld srch" for="bxQ"><span class="fi"><input id="bxQ" type="search" placeholder="차량번호·이름·연락처로 찾기" autocomplete="off"></span></label>
        <div class="pick" id="bxFilter" role="group" aria-label="종류"><button type="button" data-f="all" aria-pressed="true">전체</button><button type="button" data-f="consent" aria-pressed="false">구난동의서</button><button type="button" data-f="bill" aria-pressed="false">표준계산서</button><button type="button" data-f="unpaid" aria-pressed="false">미입금</button></div>
        <details class="dg" id="bxRange"><summary>기간으로 찾기</summary><div class="dfs"><label class="fld" for="bxFrom"><span class="fl">시작일</span><span class="fi"><input id="bxFrom" type="date"></span></label><label class="fld" for="bxTo"><span class="fl">끝일</span><span class="fi"><input id="bxTo" type="date"></span></label></div></details>
        <p class="bxsum" id="bxSum" hidden></p>
        <div class="bxlist" id="bxList"></div>
        <button type="button" class="btn ghost bxbtn" id="bxCsv" hidden>엑셀로 저장 <small>지금 보이는 목록을 CSV 파일로</small></button>
        <button type="button" class="btn ghost bxbtn" id="bxTax" hidden>세무 자료로 저장 <small>기간·입금 골라 엑셀 / 홈택스 양식으로</small></button>
        <p class="dnote">서류는 이 폰에만 저장돼요. 서명과 연락처가 들어 있으니 필요 없어진 서류는 지워 주세요. 휴대폰 데이터를 지우거나 앱을 삭제하면 같이 사라져요.</p>
        <button type="button" class="dclear" id="bxAll" hidden>서류함 전체 지우기</button>
      </div></div>`;
    document.body.appendChild(panel);

    view = document.createElement('section');
    view.id = 'bxView'; view.className = 'docpanel csign'; view.hidden = true;
    view.setAttribute('role', 'dialog'); view.setAttribute('aria-modal', 'true'); view.setAttribute('aria-label', '서류 보기');
    view.innerHTML = `
      <header class="dtop"><button type="button" class="tbtn sq" id="bxvClose" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button><h2 id="bxvT">서류</h2></header>
      <div class="dbody"><div class="dpv"><div class="pvbox"><img id="bxImg" alt="저장된 서류" style="display:block;width:100%;height:auto;background:#fff"></div></div>
        <div class="dform"><p class="dnote" id="bxInfo"></p>
          <div id="bxPho" hidden></div>
          <button type="button" class="btn bxbtn" id="bxPay" hidden>입금 처리</button>
          <button type="button" class="btn ghost bxbtn" id="bxTaxOne" hidden>이 계산서만 세무 자료로 <small>한 건만 골라서 엑셀·홈택스 양식으로</small></button>
          <button type="button" class="btn ghost bxbtn" id="bxSms">문자 보내기 <small>내역을 글자로 (이미지는 안 가요)</small></button>
          <button type="button" class="dclear" id="bxDel">이 서류 지우기</button></div></div>
      <footer class="dact"><button type="button" class="btn" id="bxSend">스캔본 보내기</button><button type="button" class="btn ghost" id="bxPdf">PDF</button><button type="button" class="btn ghost" id="bxPrint">인쇄</button></footer>`;
    document.body.appendChild(view);

    phui = photoUI($('#bxPho', view), () => (cur ? cur.id : ''));
    $('#bxClose', panel).addEventListener('click', close);
    $('#bxQ', panel).addEventListener('input', e => { q = e.target.value; paintList(); });
    $('#bxFilter', panel).addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      filter = b.dataset.f; $$('#bxFilter button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); paintList();
    });
    $('#bxFrom', panel).addEventListener('input', e => { dFrom = e.target.value; paintList(); });
    $('#bxTo', panel).addEventListener('input', e => { dTo = e.target.value; paintList(); });
    $('#bxCsv', panel).addEventListener('click', exportCsv);
    $('#bxTax', panel).addEventListener('click', () => { if (window.TowTax) TowTax.open(); else A.toast('세무 자료 기능을 불러오지 못했어요. 앱을 다시 열어 주세요'); });
    $('#bxList', panel).addEventListener('click', e => { const b = e.target.closest('.bxit'); if (b) openView(b.dataset.id); });
    arm($('#bxAll', panel), '서류함 전체 지우기', async () => { await clearAll(); await refresh(); A.toast('서류함을 비웠습니다'); });

    $('#bxvClose', view).addEventListener('click', closeView);
    $('#bxSend', view).addEventListener('click', () => send('png'));
    $('#bxPdf', view).addEventListener('click', () => send('pdf'));
    $('#bxPrint', view).addEventListener('click', doPrint);
    $('#bxSms', view).addEventListener('click', () => {
      if (!cur) return;
      const a = document.createElement('a'); a.href = 'sms:' + String(cur.phone || '').replace(/[^\d+]/g, '') + '?body=' + encodeURIComponent(cur.text || textOf(cur));
      document.body.appendChild(a); a.click(); a.remove();
    });
    $('#bxTaxOne', view).addEventListener('click', () => { if (cur && window.TowTax) TowTax.open({ ids: [cur.id] }); });
    $('#bxPay', view).addEventListener('click', async () => {
      if (!cur) return;
      cur.paid = !cur.paid; cur.paidAt = cur.paid ? Date.now() : 0;
      await put(cur); payBtn(); await refresh();
      A.toast(cur.paid ? '입금 처리했습니다' : '입금 처리를 취소했습니다');
    });
    arm($('#bxDel', view), '이 서류 지우기', async () => { if (!cur) return; const id = cur.id; await del(id); await phDelDoc(id).catch(() => 0); closeView(); await refresh(); A.toast('서류를 지웠습니다'); });
    window.addEventListener('popstate', () => {
      const s = history.state || {};
      if (view && !view.hidden && s.bx !== 2) hideView();
      if (panel && !panel.hidden && !s.bx) hide();
    });
    panel.addEventListener('keydown', e => { if (e.key === 'Escape' && view.hidden) close(); });
  }
  function arm(btn, label, fn) {   // 두 번 눌러야 실행(실수 방지)
    let t = 0;
    btn.addEventListener('click', () => {
      if (!t) { btn.textContent = '한 번 더 누르면 지워요'; btn.classList.add('armed'); t = setTimeout(() => { t = 0; btn.textContent = label; btn.classList.remove('armed'); }, 3000); return; }
      clearTimeout(t); t = 0; btn.textContent = label; btn.classList.remove('armed'); fn();
    });
  }

  async function open() {
    if (!panel) build();
    await refresh();
    panel.hidden = false;
    document.documentElement.classList.add('doc-open');
    try { history.pushState({ bx: 1 }, ''); } catch (e) {}
    $('#bxClose', panel).focus();
  }
  function hide() { panel.hidden = true; document.documentElement.classList.remove('doc-open'); }
  function close() { if (history.state && history.state.bx) history.back(); else hide(); }

  /* ── 서류 한 장 보기 ── */
  const nameOf = m => (m.type === 'consent' ? '구난동의서' : '견인계산서') + '_' + ymd(m.ts) + (m.carNo ? '_' + String(m.carNo).replace(/[^0-9A-Za-zㄱ-힝]/g, '') : '');
  async function openView(id) {
    if (!panel) build();
    if (!recs.length) recs = await list();
    const m = recs.find(x => x.id === id); if (!m) return;
    cur = m;
    if (curUrl) URL.revokeObjectURL(curUrl);
    curUrl = URL.createObjectURL(m.blob);
    $('#bxImg', view).src = curUrl;
    $('#bxvT', view).textContent = KIND[m.type];
    $('#bxInfo', view).textContent = [stamp(m.ts), m.carNo, m.carName, m.name ? m.name + (m.role ? '(' + m.role + ')' : '') : '', '총 ' + num(m.total) + '원'].filter(Boolean).join(' · ');
    payBtn();
    $('#bxPho', view).hidden = m.type !== 'bill'; if (m.type === 'bill') phui.render();
    view.hidden = false;
    document.documentElement.classList.add('doc-open');
    try { history.pushState({ bx: 2 }, ''); } catch (e) {}
    $('.dbody', view).scrollTop = 0;
  }
  function payBtn() {
    const pb = $('#bxPay', view); if (!cur) return;
    pb.hidden = cur.type !== 'bill';
    const tb = $('#bxTaxOne', view); if (tb) tb.hidden = cur.type !== 'bill';
    pb.textContent = cur.paid ? '입금 처리 취소 (입금완료 ' + (cur.paidAt ? stamp(cur.paidAt) : '') + ')' : '입금 처리';
    pb.classList.toggle('ghost', !!cur.paid);
  }
  async function exportCsv() {
    const f = filtered(), q2 = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['종류', '일시', '차량번호', '차명', '고객명', '청구기관(보험사)', '연락처', '금액', '입금']].concat(f.map(m => [KIND[m.type], stamp(m.ts), m.carNo, m.carName, m.name, m.insurer, m.phone, m.total, m.type === 'bill' ? (m.paid ? '입금완료' : '미입금') : '']));
    const blob = new Blob(['\ufeff' + rows.map(r => r.map(q2).join(',')).join('\r\n')], { type: 'text/csv' });
    try { const r = await U.deliver(blob, '서류함_' + ymd(Date.now()) + '.csv', '내 서류함'); if (r === 'saved') A.toast('CSV 파일을 저장했습니다'); } catch (e) { A.toast('만들지 못했습니다. 다시 눌러 주세요'); }
  }
  function hideView() {
    view.hidden = true;
    if (panel.hidden) document.documentElement.classList.remove('doc-open');
    if (curUrl) { URL.revokeObjectURL(curUrl); curUrl = ''; }
  }
  function closeView() { if (history.state && history.state.bx === 2) history.back(); else hideView(); }

  async function send(kind) {
    if (!cur) return;
    try {
      const title = KIND[cur.type];
      if (kind === 'png') {
        const ph = cur.type === 'bill' ? await phui.selected() : [];
        const r = ph.length ? await U.deliverMany([{ blob: cur.blob, name: nameOf(cur) + '.png' }].concat(ph.map((p, i) => ({ blob: p.blob, name: phName(cur, i) }))), title)
          : await U.deliver(cur.blob, nameOf(cur) + '.png', title);
        if (r === 'saved') A.toast(ph.length ? '스캔본과 사진 ' + ph.length + '장을 저장했습니다' : '스캔본 이미지를 저장했습니다');
      } else {
        const bmp = await createImageBitmap(cur.blob);
        const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0);
        const jb = await U.toBlob(c, 'image/jpeg', 0.92);
        const pdf = U.pdfFromJpeg(new Uint8Array(await jb.arrayBuffer()), c.width, c.height);
        const r = await U.deliver(pdf, nameOf(cur) + '.pdf', title);
        if (r === 'saved') A.toast('PDF를 저장했습니다');
      }
    } catch (e) { A.toast('만들지 못했습니다. 다시 눌러 주세요'); }
  }
  function doPrint() {
    if (!cur) return;
    let pa = $('#printArea');
    if (!pa) { pa = document.createElement('div'); pa.id = 'printArea'; pa.innerHTML = '<img id="printImg" alt="">'; document.body.appendChild(pa); }
    const img = $('#printImg'), url = URL.createObjectURL(cur.blob);
    img.onload = () => { setTimeout(() => window.print(), 50); };
    window.addEventListener('afterprint', () => URL.revokeObjectURL(url), { once: true });
    img.src = url;
  }

  window.TowBox = { open, openView, list, saveConsent, saveBill, photoUI, phName, photos: { count: phCount, delDoc: phDelDoc, all: phAll }, count: async () => (await list()).length, KIND, itemHtml, stamp };
})();
