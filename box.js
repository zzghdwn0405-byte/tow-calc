/* 내 서류함 — 서명받은 구난동의서와 보낸 표준계산서를 이 폰(IndexedDB)에 이미지로 남겨 두고,
   차량번호·이름으로 찾아 다시 보내거나(스캔본·PDF) 인쇄·삭제한다. 서버로는 아무것도 보내지 않는다. */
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
    let items = [], seenIds = null;
    const clearUrls = () => { urls.splice(0).forEach(u => URL.revokeObjectURL(u)); };
    async function render() {
      clearUrls();
      try { items = await phAll(getDoc()); } catch (e) { items = []; }
      g.innerHTML = '';
      const prev = seenIds; seenIds = new Set(items.map(r => r.id));   // 새로 붙인 사진만 톡 나타나게 한다(처음 그릴 때는 그대로)
      items.forEach(r => {
        const u = URL.createObjectURL(r.th || r.blob); urls.push(u);
        const c = document.createElement('div'); c.className = 'pho-c' + (prev && !prev.has(r.id) ? ' pho-new' : ''); c.dataset.id = r.id;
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
  /* ── 저장한 계산서 수정 ── 불러온 서류를 계산 화면에 되살려 고친 뒤 다시 저장하면 같은 서류가 바뀐다 */
  let editId = '', editTs = 0;
  const editEnd = () => { editId = ''; editTs = 0; };
  /* 입력 내용을 같이 저장하기 전에 만든 옛 서류 — 줄 이름·금액으로 톤급·거리·작업·할증을 거꾸로 맞춰 본다. 맞추지 못한 금액은 직접 수정한 값으로 둔다 */
  function rebuild(m) {
    const F = window.TowFee, lines = m.lines || [], by = {}; lines.forEach(l => { by[l.label] = l.amount; });
    const has = k => by[k] != null, nm = Object.keys(by);
    const base = { mode: has('회차비') ? 'return' : 'tow', km: '', lower: has('하체작업비'), safety: has('안전조치비'), flare: has('불꽃신호기 추가'), dolly: has('견인장비사용료'),
      crane: has('구난장비사용료'), craneHours: 4, chem: has('화학물질 구난 가산(최대)'), winch: has('윈치사용료'), storage: has('보관료'), storageDays: 1,
      surcharge: {}, wxNote: '', ferry: has('도선료') ? by['도선료'] : '', toll: has('통행료') ? by['통행료'] : '', other: has('기타 실비') ? by['기타 실비'] : '', ov: {},
      multi: { on: false, n: 1, rigs: ['crane', 'crane', 'crane'], reason: '', reasonText: '' } };
    F.SURCHARGES.forEach(s => { if (has('할증 · ' + s.label)) base.surcharge[s.id] = true; });
    const xs = nm.filter(k => /\(추가 렉카 \d\)$/.test(k));
    if (xs.length) { base.multi.on = true; base.multi.n = Math.min(3, xs.length); xs.forEach(k => { const n = +k.slice(-2, -1); base.multi.rigs[n - 1] = k.indexOf('윈치') === 0 ? 'winch' : 'crane'; }); base.multi.reason = 'other'; base.multi.reasonText = '이전 서류(사유 확인)'; }
    const cands = [];   // [passenger, tier, km]
    const kms = []; for (let k = 10; k <= 100; k += 5) kms.push(k); for (let k = 110; k <= 600; k += 10) kms.push(k);
    if (base.mode === 'return') { for (let t = 1; t <= 5; t++) { cands.push([t === 1, t, '']); if (t === 1) cands.push([false, 1, '']); } }
    else if (has('견인운임')) kms.forEach(km => { for (let t = 1; t <= 5; t++) if (F.fareOf(t, km) === by['견인운임']) { if (t === 1) cands.push([true, 1, km]); cands.push([false, t, km]); } });
    let best = null;
    (cands.length ? cands : [[true, 1, '']]).forEach(c => {
      if (best && best.exact) return;
      const S = JSON.parse(JSON.stringify(base)); S.passenger = c[0]; S.tier = c[1]; S.km = c[2] === '' ? '' : String(c[2]);
      const i = S.tier - 1;
      if (S.crane && has('구난장비 초과사용료')) S.craneHours = 4 + Math.round(by['구난장비 초과사용료'] / F.EXTRA.craneOver[i]);
      if (S.storage) S.storageDays = Math.max(1, Math.ceil(by['보관료'] / F.EXTRA.storage[i]));
      const r = F.calc(Object.assign({}, S, { km: parseFloat(S.km) || 0 }));
      r.lines.forEach(l => { if (by[l.label] != null && by[l.label] !== l.amount) S.ov[l.key] = by[l.label]; });
      const sum = r.lines.reduce((s, l) => s + (S.ov[l.key] != null ? S.ov[l.key] : l.amount), 0);
      const exact = sum === m.total && r.lines.length === lines.length;
      if (!best || (exact && !best.exact) || (!best.exact && Object.keys(S.ov).length < Object.keys(best.S.ov).length)) best = { S, exact };
    });
    const d = new Date(m.ts), p = n => String(n).padStart(2, '0');
    best.P = { carNo: m.carNo || '', carName: m.carName || '', phone: m.phone || '', insurer: m.insurer || '', date: d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) };
    return best;
  }
  function startEdit() {
    const m = cur; if (!m || m.type !== 'bill') return;
    const snap = m.snap && m.snap.S ? { S: m.snap.S, P: m.snap.P || {}, exact: true } : rebuild(m);
    D.clearCase();   // 지금 작성 중이던 이번 건 내용은 비우고(회사·견인차 정보는 그대로) 이 서류 내용으로 채운다
    Object.keys(snap.P).forEach(k => { if (k in D.P && D.P[k] !== undefined) D.P[k] = snap.P[k]; });
    D.save(); A.load(snap.S);
    editId = m.id; editTs = m.ts;
    const n = (history.state && history.state.bx) || 0;
    if (n) history.go(-n); else { hideView(); hide(); }
    setTimeout(() => {
      if (window.TowNav) TowNav.go('calc');
      A.toast(snap.exact ? '서류를 불러왔습니다. 고친 뒤 「계산서 만들기」에서 저장하세요' : '이전에 저장한 서류라 거리 등은 비슷하게 채웠어요. 확인하고 고쳐 주세요');
    }, n ? 250 : 0);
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
    const snap = { S: JSON.parse(JSON.stringify(A.state)), P: JSON.parse(JSON.stringify(P)) };   // 나중에 「수정」으로 거리·할증·장비·입력칸까지 되살리려고 입력 내용을 같이 저장
    delete snap.S.wxNoteTouched;
    return store({ id: editId || 'bill-' + ymd(now) + '-' + (String(P.carNo || '').replace(/\s/g, '') || 'x'), type: 'bill', ts: editId ? editTs : now, carNo: P.carNo, carName: P.carName,
      name: '', phone: P.phone, insurer: P.insurer, paid: false, total: r.total, lines: r.lines.map(l => ({ label: l.label, amount: l.amount })), snap }, cv);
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
        <button type="button" class="btn ghost bxbtn" id="bxMgr">보험담당자 <small>담당자 이름·번호를 저장해 두는 주소록</small></button>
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
      <header class="dtop"><button type="button" class="tbtn sq" id="bxvClose" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button><h2 id="bxvT">서류</h2><button type="button" class="bxedit" id="bxEdit" hidden>수정</button></header>
      <div class="dbody"><div class="dpv"><div class="pvbox"><img id="bxImg" alt="저장된 서류" style="display:block;width:100%;height:auto;background:#fff"></div></div>
        <div class="dform"><p class="dnote" id="bxInfo"></p>
          <div id="bxPho" hidden></div>
          <button type="button" class="btn bxbtn" id="bxPay" hidden>입금 처리</button>
          <button type="button" class="btn ghost bxbtn" id="bxTaxOne" hidden>이 계산서만 세무 자료로 <small>한 건만 골라서 엑셀·홈택스 양식으로</small></button>
          <button type="button" class="btn bxbtn" id="bxMgSend" hidden>담당자에게 파일전송</button>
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
    $('#bxEdit', view).addEventListener('click', startEdit);
    $('#bxPrint', view).addEventListener('click', doPrint);
    $('#bxMgr', panel).addEventListener('click', () => openMg('manage'));
    $('#bxMgSend', view).addEventListener('click', () => { if (cur) openMg('pick'); });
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
      if (mg && !mg.hidden && !(s.bx >= 3)) hideMg();
      else if (mg && !mg.hidden && s.bx === 3 && mgEdit) showMgList();
      if (view && !view.hidden && !(s.bx >= 2)) hideView();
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
  function hide() { panel.hidden = true; if (!view || view.hidden) document.documentElement.classList.remove('doc-open'); }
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
    $('#bxPho', view).hidden = m.type !== 'bill'; if (m.type === 'bill') phui.render(); $('#bxEdit', view).hidden = m.type !== 'bill';
    view.hidden = false;
    document.documentElement.classList.add('doc-open');
    try { history.pushState({ bx: 2 }, ''); } catch (e) {}
    $('.dbody', view).scrollTop = 0;
  }
  function payBtn() {
    const pb = $('#bxPay', view); if (!cur) return;
    pb.hidden = cur.type !== 'bill';
    const tb = $('#bxTaxOne', view); if (tb) tb.hidden = cur.type !== 'bill';
    const mb = $('#bxMgSend', view); if (mb) mb.hidden = cur.type !== 'bill';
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
    if (panel.hidden && (!mg || mg.hidden)) document.documentElement.classList.remove('doc-open');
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


  /* ── 보험담당자 주소록 — 이름·번호를 이 폰에만 저장해 두고, 서류를 열어 문자·스캔본을 바로 보낸다.
        (웹앱이라 앱 안에서 문자를 직접 보내지는 못한다 — 문자 앱이 그 번호와 내용이 채워진 채로 열린다. 이미지는 공유창으로 따로 보낸다.) ── */
  const MGK = 'tc.mgr';
  const mgGet = () => { try { const a = JSON.parse(localStorage.getItem(MGK) || '[]'); return Array.isArray(a) ? a.filter(x => x && x.id) : []; } catch (e) { return []; } };
  const mgSet = a => { try { localStorage.setItem(MGK, JSON.stringify(a)); return true; } catch (e) { return false; } };
  const telOf = s => String(s || '').replace(/[^\d+]/g, '');
  let mg = null, mgPh = null, mgMode = 'manage', mgSel = '', mgEdit = null;
  const MGF = [['insurer', '보험사명', 'text', '예) 현대해상'], ['name', '이름', 'text', '담당자 이름'], ['mobile', '휴대폰', 'tel', '010-0000-0000'], ['fax', '팩스번호', 'tel', ''], ['tel', '전화번호', 'tel', '']];
  const mgSub = m => [m.mobile, m.fax ? '팩스 ' + m.fax : '', m.tel ? '전화 ' + m.tel : ''].filter(Boolean).join(' · ');
  function buildMg() {
    mg = document.createElement('section');
    mg.id = 'mg'; mg.className = 'docpanel'; mg.hidden = true;
    mg.setAttribute('role', 'dialog'); mg.setAttribute('aria-modal', 'true'); mg.setAttribute('aria-label', '보험담당자');
    mg.innerHTML = `
      <header class="dtop"><button type="button" class="tbtn sq" id="mgClose" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button><h2 id="mgT">보험담당자</h2></header>
      <div class="dbody">
        <div class="dform" id="mgListV"><p class="dnote" id="mgHint"></p><button type="button" class="btn ghost bxbtn" id="mgAdd">담당자 추가</button><div class="bxlist" id="mgList"></div>
          <div id="mgWhat" hidden><p class="dnote">보낼 것을 확인하세요. 체크한 것이 공유창으로 한 번에 넘어가요.</p>
            <div class="bxlist"><button type="button" class="bxit mgbill" id="mgBill" aria-pressed="true"><span class="bxmain"><b>견인비 계산서 (스캔본)</b><small id="mgBillS"></small></span><span class="mgck" aria-hidden="true">✓</span></button></div>
            <div id="mgPho"></div></div></div>
        <div class="dform" id="mgEditV" hidden><button type="button" class="btn ghost bxbtn" id="mgPick" hidden>연락처에서 가져오기 <small>여러 명을 골라 한꺼번에 저장할 수 있어요. 아래 보험사명이 모두에게 붙어요</small></button><div id="mgImp"><button type="button" class="btn ghost bxbtn" id="mgVcf">연락처 파일(.vcf)로 가져오기 <small>폰 연락처에서 여러 명을 골라 파일로 저장·공유한 뒤 여기서 고르세요. 아래 보험사명이 모두에게 붙어요</small></button><input type="file" id="mgVcfIn" accept=".vcf,text/vcard,text/x-vcard,text/directory,text/plain" multiple hidden>
            <button type="button" class="btn ghost bxbtn" id="mgPaste">여러 명 붙여넣기 <small>한 줄에 한 명씩 「이름 번호」를 적거나 붙여넣어요</small></button>
            <div id="mgPasteW" hidden><textarea id="mgPasteBox" rows="6" placeholder="홍길동 010-1234-5678&#10;김담당 010-9876-5432" aria-label="이름과 번호 목록"></textarea><button type="button" class="btn bxbtn" id="mgPasteGo">이 목록으로 저장</button></div></div><p class="dwarn" id="mgErr" role="alert" hidden></p>
          ${MGF.map(f => `<label class="fld" for="mgF_${f[0]}"><span class="fl">${f[1]}</span><span class="fi"><input id="mgF_${f[0]}" data-k="${f[0]}" type="${f[2]}" placeholder="${f[3]}" autocomplete="off"></span></label>`).join('')}
          <label class="fld" for="mgF_memo"><span class="fl">메모</span><span class="fi"><textarea id="mgF_memo" data-k="memo" rows="3" placeholder="예) 평일 오전 연락"></textarea></span></label>
          <button type="button" class="dclear" id="mgDel">이 담당자 지우기</button></div>
      </div>
      <footer class="dact one" id="mgFoot" hidden></footer>`;
    document.body.appendChild(mg);
    $('#mgClose', mg).addEventListener('click', closeMg);
    $('#mgAdd', mg).addEventListener('click', () => showMgEdit(null));
    $('#mgBill', mg).addEventListener('click', e => { const b = e.currentTarget, on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); });
    mgPh = photoUI($('#mgPho', mg), () => cur && cur.id);
    $('#mgPick', mg).addEventListener('click', pickContact);
    $('#mgVcf', mg).addEventListener('click', () => $('#mgVcfIn', mg).click());
    $('#mgVcfIn', mg).addEventListener('change', async e => {
      const fs = Array.from(e.target.files || []); e.target.value = ''; if (!fs.length) return;
      $('#mgErr', mg).hidden = true;
      try { const all = []; for (const f of fs) all.push(...parseVcf(await f.text())); if (!all.length) { mgWarn('파일에서 연락처를 찾지 못했어요. 연락처 앱에서 「내보내기」한 .vcf 파일인지 확인해 주세요.'); return; } importMany(all); }
      catch (er) { mgWarn('파일을 읽지 못했어요. 다시 골라 주세요.'); }
    });
    $('#mgPaste', mg).addEventListener('click', () => { const w = $('#mgPasteW', mg); w.hidden = !w.hidden; if (!w.hidden) $('#mgPasteBox', mg).focus(); });
    $('#mgPasteGo', mg).addEventListener('click', () => {
      $('#mgErr', mg).hidden = true;
      const arr = parseLines($('#mgPasteBox', mg).value);
      if (!arr.length) { mgWarn('이름과 번호를 한 줄에 한 명씩 적어 주세요.'); return; }
      importMany(arr);
    });
    $('#mgList', mg).addEventListener('click', e => {
      const b = e.target.closest('.bxit'); if (!b) return;
      if (mgMode === 'pick') { mgSel = b.dataset.id; paintMg(); }
      else showMgEdit(mgGet().find(x => x.id === b.dataset.id) || null);
    });
    arm($('#mgDel', mg), '이 담당자 지우기', () => {
      if (!mgEdit || !mgEdit.id) return;
      mgSet(mgGet().filter(x => x.id !== mgEdit.id)); if (mgSel === mgEdit.id) mgSel = '';
      A.toast('담당자를 지웠습니다'); showMgList(); history.back();
    });
    $('#mgFoot', mg).addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'mgSave') saveMg(); else if (b.id === 'mgSend') mgSend();
    });
    mg.addEventListener('keydown', e => { if (e.key === 'Escape') closeMg(); });
  }
  function foot(html, cls) { const f = $('#mgFoot', mg); f.hidden = !html; f.className = 'dact ' + (cls || 'one'); f.innerHTML = html || ''; }
  function paintMg() {
    const a = mgGet(), pick = mgMode === 'pick', ins = cur && cur.insurer ? String(cur.insurer).replace(/\s/g, '') : '';
    if (pick && ins) a.sort((x, y) => (String(y.insurer || '').replace(/\s/g, '') === ins) - (String(x.insurer || '').replace(/\s/g, '') === ins));
    $('#mgT', mg).textContent = pick ? '담당자 선택' : '보험담당자';
    $('#mgHint', mg).textContent = pick ? '받을 담당자를 고르고, 보낼 것을 확인한 뒤 「보내기」를 누르세요. 공유창에서 카카오톡이나 문자 앱을 고르면 돼요.' : '담당자를 저장해 두면 서류함에서 계산서를 열어 「담당자에게 파일전송」으로 바로 보낼 수 있어요. 이 폰에만 저장돼요.';
    $('#mgList', mg).innerHTML = a.length ? a.map(m => `<button type="button" class="bxit mgit" data-id="${esc(m.id)}" aria-pressed="${pick && m.id === mgSel}"><span class="bxmain"><b>${esc(m.name)}${m.insurer ? ' · ' + esc(m.insurer) : ''}</b><small>${esc(mgSub(m)) || '번호 없음'}</small></span>${pick && m.id === mgSel ? '<span class="mgck" aria-hidden="true">✓</span>' : ''}</button>`).join('')
      : '<p class="rempty">아직 저장한 담당자가 없어요. 위의 「담당자 추가」로 만들어 주세요.</p>';
    $('#mgWhat', mg).hidden = !pick;
    if (pick) { const ok = !!a.find(m => m.id === mgSel); foot(`<button type="button" class="btn" id="mgSend"${ok ? '' : ' disabled'}>보내기</button>`, 'one'); }
    else foot('');
  }
  function showMgList() { mgEdit = null; $('#mgEditV', mg).hidden = true; $('#mgListV', mg).hidden = false; paintMg(); }
  function showMgEdit(m) {
    mgEdit = m ? Object.assign({}, m) : { id: '' };
    $('#mgListV', mg).hidden = true; $('#mgEditV', mg).hidden = false;
    $('#mgT', mg).textContent = m ? '담당자 수정' : '담당자 추가';
    $$('[data-k]', mg).forEach(i => { i.value = mgEdit[i.dataset.k] || (i.dataset.k === 'insurer' && !m && cur && cur.insurer ? cur.insurer : ''); });
    $('#mgErr', mg).hidden = true; $('#mgDel', mg).hidden = !m;
    $('#mgPick', mg).hidden = !('contacts' in navigator && window.ContactsManager);
    $('#mgImp', mg).hidden = !!m; $('#mgPasteW', mg).hidden = true; $('#mgPasteBox', mg).value = '';   // 새로 추가할 때만 파일·붙여넣기 가져오기를 보인다   // 안드로이드 크롬 등에서만 지원
    foot('<button type="button" class="btn" id="mgSave">저장</button>');
    try { history.pushState({ bx: 4 }, ''); } catch (e) {}
    $('.dbody', mg).scrollTop = 0; setTimeout(() => $('#mgF_name', mg).focus(), 50);
  }
  function saveMg() {
    const v = {}; $$('[data-k]', mg).forEach(i => { v[i.dataset.k] = i.value.trim(); });
    const er = $('#mgErr', mg);
    if (!v.name) { er.textContent = '이름은 꼭 적어 주세요.'; er.hidden = false; $('#mgF_name', mg).focus(); return; }
    if (!v.mobile && !v.fax && !v.tel) { er.textContent = '번호를 하나 이상 적어 주세요.'; er.hidden = false; $('#mgF_mobile', mg).focus(); return; }
    const a = mgGet(), id = mgEdit && mgEdit.id ? mgEdit.id : 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), rec = Object.assign({ id }, v);
    const i = a.findIndex(x => x.id === id); if (i >= 0) a[i] = rec; else a.push(rec);
    if (!mgSet(a)) { er.textContent = '저장하지 못했어요. 다시 눌러 주세요.'; er.hidden = false; return; }
    if (mgMode === 'pick') mgSel = id;
    A.toast('담당자를 저장했습니다');
    showMgList(); history.back();   // 목록부터 바로 다시 그리고, 화면 기록은 한 칸 뒤로
  }
  const isMobNo = t => /^(\+?82)?0?1[016789]\d{7,8}$/.test(telOf(t).replace(/^\+82/, '0'));
  const fmtNo = t => { const d = telOf(t).replace(/^\+82/, '0'); return /^01\d{8,9}$/.test(d) ? d.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3') : String(t).trim(); };
  /* 폰 주소록에서 고른다. 한 명이면 이름·번호 칸을 채우고(보험사명·메모는 그대로),
     여러 명이면 아래 「보험사명」 칸의 값을 모두에게 붙여 한꺼번에 저장한다. 같은 이름·번호는 건너뛴다. */
  /* 폰 주소록 창 — 일부 폰의 크롬은 창이 뜨자마자 빈 목록을 돌려주기도 하고(피클 진단), 창이 응답하지 않기도 한다.
     창이 떠 있는 동안은 시간을 세지 않고, 돌아온 뒤 10초 안에 결과가 없으면 시간초과로 본다 */
  function selectContacts() {
    return new Promise((resolve, reject) => {
      let done = false, t = 0;
      const vis = () => { if (document.visibilityState === 'visible') arm(); else clearTimeout(t); };
      const fin = (fn, v) => { if (done) return; done = true; clearTimeout(t); document.removeEventListener('visibilitychange', vis); fn(v); };
      const arm = () => { clearTimeout(t); t = setTimeout(() => fin(reject, Object.assign(new Error('timeout'), { name: 'TimeoutError' })), 10000); };
      document.addEventListener('visibilitychange', vis);
      navigator.contacts.select(['name', 'tel'], { multiple: true }).then(r => fin(resolve, r), e => fin(reject, e));
      if (document.visibilityState === 'visible') arm();
    });
  }
  const HOW = ' 아래 「연락처 파일로 가져오기」나 「여러 명 붙여넣기」를 써 주세요.';
  const mgWarn = t => { const er = $('#mgErr', mg); er.textContent = t; er.hidden = false; };
  const parseTel = c => {
    const tels = (c.tel || []).map(x => String(x).trim()).filter(Boolean), mob = tels.find(isMobNo), other = tels.find(x => x !== mob);
    return { name: String(c.name || '').trim(), mobile: mob ? fmtNo(mob) : '', tel: other ? fmtNo(other) : '' };
  };
  /* 여러 명을 한꺼번에 저장 — 위 「보험사명」을 모두에게 붙이고, 이름·번호가 없거나 이미 있는 사람은 건너뛴다 */
  function importMany(arr) {
    const ins = $('#mgF_insurer', mg).value.trim(), list = mgGet(); let add = 0, skip = 0;
    arr.forEach(v => {
      if (!v.name || (!v.mobile && !v.tel)) { skip++; return; }
      if (list.some(x => x.name === v.name && (v.mobile ? (x.mobile || '') === v.mobile : (x.tel || '') === v.tel))) { skip++; return; }   // 이름과 대표번호가 같으면 같은 사람
      list.push({ id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + add, insurer: ins, name: v.name, mobile: v.mobile, tel: v.tel }); add++;
    });
    if (!add) { mgWarn('새로 저장할 연락처가 없어요(이름이나 번호가 없거나 이미 저장돼 있어요).'); return false; }
    if (!mgSet(list)) { mgWarn('저장하지 못했어요. 다시 눌러 주세요.'); return false; }
    A.toast(add + '명을 저장했습니다' + (skip ? ' (' + skip + '명은 건너뜀)' : ''));
    showMgList(); history.back();
    return true;
  }
  let picking = false;
  async function pickContact() {
    if (picking) return;
    picking = true; const btn = $('#mgPick', mg); btn.disabled = true; $('#mgErr', mg).hidden = true;
    try {
      const r = await selectContacts();
      if (!r || !r.length) { mgWarn('선택된 연락처가 없어요. 이 폰은 연락처 창이 바로 닫힐 수 있어요.' + HOW); return; }
      const arr = r.map(c => parseTel({ name: c.name && c.name[0], tel: c.tel }));
      if (arr.length === 1) {
        const v = arr[0], set = (k, x) => { if (x) $('#mgF_' + k, mg).value = x; };
        set('name', v.name); set('mobile', v.mobile); set('tel', v.tel);
        if (!v.mobile && !v.tel) mgWarn('그 연락처에는 번호가 없어요.');
        else A.toast('연락처를 가져왔습니다. 보험사명을 확인해 주세요');
        return;
      }
      importMany(arr);
    } catch (e) {
      const n = e && e.name;
      if (n === 'AbortError') mgWarn('선택된 연락처가 없어요.' + HOW);
      else if (n === 'TimeoutError') mgWarn('연락처 창이 응답하지 않았어요.' + HOW);
      else if (n === 'InvalidStateError') mgWarn('연락처 창이 이미 열려 있어요. 잠시 뒤 다시 눌러 주세요.');
      else mgWarn('연락처를 열지 못했어요' + (n ? '(' + n + ')' : '') + '.' + HOW);
    } finally { picking = false; btn.disabled = false; }
  }
  /* 연락처 파일(.vcf) — 삼성 연락처 등에서 여러 명을 골라 내보낸 vCard. 줄 이어쓰기와 한글 인코딩(QUOTED-PRINTABLE)도 읽는다 */
  function parseVcf(text) {
    const qp = (s, cs) => {
      try {
        const by = [], enc = new TextEncoder();
        for (let i = 0; i < s.length; i++) {
          if (s[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(s.substr(i + 1, 2))) { by.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; }
          else enc.encode(s[i]).forEach(x => by.push(x));
        }
        return new TextDecoder(/euc|ks_c|949/i.test(cs || '') ? 'euc-kr' : 'utf-8').decode(Uint8Array.from(by));
      } catch (e) { return s; }
    };
    const raw = String(text || '').replace(/\r\n?/g, '\n').split('\n'), lines = [];
    for (let i = 0; i < raw.length; i++) {
      let ln = raw[i];
      if (/QUOTED-PRINTABLE/i.test(ln)) while (/=$/.test(ln) && i + 1 < raw.length) ln = ln.slice(0, -1) + raw[++i];   // QP 줄 이어쓰기
      else while (i + 1 < raw.length && /^[ \t]/.test(raw[i + 1])) ln += raw[++i].slice(1);                              // 일반 줄 이어쓰기
      lines.push(ln);
    }
    const out = []; let cur = null;
    lines.forEach(line => {
      if (/^BEGIN:VCARD/i.test(line)) { cur = { fn: '', n: '', tels: [] }; return; }
      if (/^END:VCARD/i.test(line)) { if (cur) out.push(parseTel({ name: cur.fn || cur.n, tel: cur.tels })); cur = null; return; }
      if (!cur) return;
      const i = line.indexOf(':'); if (i < 0) return;
      const key = line.slice(0, i), val = line.slice(i + 1), K = key.split(';')[0].toUpperCase();
      if (K !== 'FN' && K !== 'N' && K !== 'TEL') return;
      const dec = /QUOTED-PRINTABLE/i.test(key) ? qp(val, (key.match(/CHARSET=([^;:]+)/i) || [])[1]) : val;
      if (K === 'FN') cur.fn = dec.trim();
      else if (K === 'N') cur.n = dec.split(';').map(s => s.trim()).filter(Boolean).join('');
      else cur.tels.push(dec.trim());
    });
    return out;
  }
  /* 붙여넣은 목록 — 한 줄에 한 명. 번호와 이름의 순서·구분(공백·쉼표·탭)은 가리지 않는다 */
  function parseLines(text) {
    return String(text || '').split(/\n/).map(s => s.trim()).filter(Boolean).map(s => {
      const m = s.match(/(\+?\d[\d\- ().]{7,}\d)/), no = m ? m[1].trim() : '';
      const name = s.replace(no, ' ').replace(/[,;\t|]+/g, ' ').replace(/\s+/g, ' ').trim();
      return parseTel({ name, tel: no ? [no] : [] });
    });
  }
  const mgCur = () => mgGet().find(x => x.id === mgSel);
  async function mgSend() {
    const m = mgCur(); if (!m || !cur) return;
    const withBill = $('#mgBill', mg).getAttribute('aria-pressed') === 'true';
    const ph = await mgPh.selected().catch(() => []);
    if (!withBill && !ph.length) { A.toast('보낼 것을 하나 이상 체크해 주세요'); return; }
    try {
      const items = (withBill ? [{ blob: cur.blob, name: nameOf(cur) + '.png' }] : []).concat(ph.map((p, i) => ({ blob: p.blob, name: phName(cur, i) })));
      const r = items.length > 1 ? await U.deliverMany(items, KIND[cur.type]) : await U.deliver(items[0].blob, items[0].name, KIND[cur.type]);
      if (r === 'saved') A.toast(items.length > 1 ? '파일 ' + items.length + '개를 저장했습니다' : '이미지를 저장했습니다');
    } catch (e) { A.toast('만들지 못했습니다. 다시 눌러 주세요'); }
  }
  function openMg(mode) {
    if (!mg) buildMg();
    mgMode = mode; if (mode === 'manage') mgSel = '';
    if (mode === 'pick' && cur) { $('#mgBill', mg).setAttribute('aria-pressed', 'true'); $('#mgBillS', mg).textContent = [cur.carNo, cur.total ? num(cur.total) + '원' : ''].filter(Boolean).join(' · '); mgPh.render(); }
    showMgList();
    mg.hidden = false; document.documentElement.classList.add('doc-open');
    try { history.pushState({ bx: 3 }, ''); } catch (e) {}
    $('.dbody', mg).scrollTop = 0;
  }
  function hideMg() { mg.hidden = true; mgEdit = null; if (panel && panel.hidden && (!view || view.hidden)) document.documentElement.classList.remove('doc-open'); }
  function closeMg() { if (history.state && history.state.bx >= 3) history.back(); else hideMg(); }

  window.TowBox = { editEnd, editing: () => editId, open, openView, list, saveConsent, saveBill, photoUI, phName, photos: { count: phCount, delDoc: phDelDoc, all: phAll }, count: async () => (await list()).length, KIND, itemHtml, stamp };
})();
