/* 내 서류함 — 서명받은 구난동의서와 보낸 표준계산서를 이 폰(IndexedDB)에 이미지로 남겨 두고,
   차량번호·이름으로 찾아 다시 보내거나(스캔본·PDF) 인쇄·삭제한다. 서버로는 아무것도 보내지 않는다. */
(function () {
  'use strict';
  const A = window.TowApp, D = window.TowDoc;
  if (!A || !D || !D.util) return;
  const U = D.util;
  const $ = (s, r) => (r || document).querySelector(s);
  const stat = ev => { try { if (window.TowStat) TowStat.hit(ev); } catch (e) {} };   // 사용 횟수만 센다(내용은 안 보냄)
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
  const noDoc = () => !document.querySelector('.docpanel:not([hidden])');   // 열려 있는 전체 화면이 없을 때만 배경 스크롤 잠금을 푼다(홈의 정산·현장 사진 화면도 같은 방식)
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
  /* 홈의 정산·현장 사진 화면이 쓰는 보조 함수 — 사진은 키만 읽어 개수를 세고, 미리보기는 한 번에 몇 장씩만 읽는다 */
  const phCounts = () => run('readonly', s => s.getAllKeys(), PH).then(ks => { const m = new Map(); (ks || []).forEach(k => { const id = String(k), i = id.lastIndexOf('#'); if (i > 0) { const d = id.slice(0, i); m.set(d, (m.get(d) || 0) + 1); } }); return m; }).catch(() => new Map());
  const phPage = (docId, off, lim) => db().then(d => new Promise((res, rej) => {
    const t = d.transaction(PH, 'readonly'), out = []; let skipped = !(off > 0);
    const c = t.objectStore(PH).index('doc').openCursor(IDBKeyRange.only(docId));
    c.onsuccess = () => {
      const k = c.result; if (!k) return;
      if (!skipped) { skipped = true; k.advance(off); return; }
      out.push({ id: k.value.id, ts: k.value.ts, th: k.value.th || k.value.blob });
      if (out.length < lim) k.continue();
    };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
  let lastId = '';   // 방금 서류함에 저장한 서류 번호 — 보낸 뒤 「발송함」 표시를 붙일 때 쓴다
  async function markSent(id) {   // 공유창으로 실제 넘겼을 때(취소·파일 저장은 제외) 보낸 시각을 남긴다
    if (!id) return false;
    try {
      const m = await run('readonly', s => s.get(id)); if (!m) return false;
      m.sent = Date.now(); await put(m);
      const i = recs.findIndex(x => x.id === id); if (i >= 0) recs[i] = m;
      if (cur && cur.id === id) { cur.sent = m.sent; sentLine(); }
      if (panel) paintList();
      document.dispatchEvent(new CustomEvent('tc:box'));
      return true;
    } catch (e) { return false; }
  }
  async function setPaid(id, paid) {
    const m = await run('readonly', s => s.get(id)); if (!m || m.type !== 'bill') return false;
    m.paid = !!paid; m.paidAt = paid ? Date.now() : 0;
    await put(m);
    const i = recs.findIndex(x => x.id === id); if (i >= 0) recs[i] = m;
    if (panel) paintList();
    document.dispatchEvent(new CustomEvent('tc:box'));
    return true;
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
      if (old && old.sent && old.text === meta.text) meta.sent = old.sent;   // 내용이 그대로면 「발송함」 표시 유지, 고쳤으면 지운다(다시 보내야 하니까)
      lastId = meta.id;
      await put(meta);
      if (meta.type === 'bill' && !old) stat('save');   // 새 계산서가 서류함에 처음 저장될 때 한 번(같은 계산서를 다시 보내거나 고쳐 저장해도 늘지 않는다)
      if (meta.type === 'bill') await phMove('draft', meta.id).catch(() => 0);   // 계산서 화면에서 붙인 사진을 이 계산서로 옮긴다
      refresh(); return true;
    } catch (e) { return false; }
  }
  /* ── 저장한 계산서 수정 ── 불러온 서류를 계산 화면에 되살려 고친 뒤 다시 저장하면 같은 서류가 바뀐다 */
  let editId = '', editTs = 0, editType = '';
  const editEnd = () => { editId = ''; editTs = 0; editType = ''; editRow(); };
  /* 수정 중일 때 계산 화면 맨 위에 「보험사」 줄을 띄운다(index.html 은 건드리지 않고 여기서 만든다) */
  const INS_FB = ['현대해상', 'DB손해보험', '삼성화재', 'KB손해보험', '메리츠화재', '한화손해보험', '롯데손해보험', '흥국화재', '하나손해보험'];
  function editRow() {
    let r = document.getElementById('editIns');
    editDock();
    if (!editId) { if (r) r.remove(); return; }
    const f = document.getElementById('form'); if (!f) return;
    const INS = (D && D.INS) || INS_FB, cur0 = String(D.P.insurer || '');
    const own = !!cur0 && INS.indexOf(cur0) < 0;
    /* 보험사 칸은 계산서 화면과 같은 「버튼 + 목록」 — 이미 고른 보험사를 다시 눌러도 자차/대물 창이 다시 뜬다 */
    if (!r) {
      r = document.createElement('div'); r.id = 'editIns'; r.className = 'editins';
      const li = n => '<button type="button" role="option" data-ins="' + esc(n) + '">' + esc(n) + '<i>✓</i></button>';
      r.innerHTML = '<span class="eil" id="editInsL">보험사</span><button type="button" class="eibtn" id="editInsBtn" aria-expanded="false" aria-controls="editInsList" aria-labelledby="editInsL editInsVal"><b id="editInsVal"></b><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>'
        + '<div class="dinslist eilist" id="editInsList" role="listbox" aria-label="보험사" hidden>'
        + (D.INS_CO ? '<p class="dinsg">손해보험사</p>' + D.INS_CO.map(li).join('') + '<p class="dinsg">공제조합</p>' + D.INS_GJ.map(li).join('') : INS.map(li).join(''))
        + '<button type="button" role="option" data-ins="">기타 (직접 입력)<i>✓</i></button></div>'
        + '<input id="editInsIn" type="text" placeholder="보험사 이름 직접 입력" autocomplete="off" hidden>';
      f.insertBefore(r, f.firstChild);
      const list = r.querySelector('#editInsList'), btn = r.querySelector('#editInsBtn'), inp = r.querySelector('#editInsIn');
      btn.addEventListener('click', () => { const o = list.hidden; list.hidden = !o; btn.setAttribute('aria-expanded', String(o)); });
      list.addEventListener('click', e => {
        const b = e.target.closest('[data-ins]'); if (!b) return;
        list.hidden = true; btn.setAttribute('aria-expanded', 'false');
        const v = b.dataset.ins;
        if (v && D.askCov) { inp.hidden = true; D.askCov(v, () => editRow()); return; }   // 계산서 화면과 같은 「자차 / 대물 / ○○만」 창 — 닫히면 칸을 다시 그린다
        D.P.insurer = ''; D.P.insCov = ''; D.save(); inp.value = ''; inp.hidden = false; inp.focus(); editRow(true);
      });
      inp.addEventListener('input', () => { D.P.insurer = inp.value.trim(); D.P.insCov = ''; D.save(); editRow(true); });
    }
    const inp = r.querySelector('#editInsIn'), cov = D.insLine ? D.insLine() : cur0;
    const ownNow = own || (!inp.hidden && !cur0);
    r.querySelector('#editInsVal').textContent = cov || (ownNow ? '기타 (직접 입력)' : '선택하기');
    r.querySelectorAll('#editInsList [data-ins]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.ins ? b.dataset.ins === cur0 : ownNow)));
    if (arguments[0] !== true) { inp.hidden = !own; if (own) inp.value = cur0; }
  }
  /* 서류함 「수정」으로 들어온 계산 화면에서는 아래 버튼이 「저장」 — 서류함의 그 서류에 바로 저장하고 홈으로 */
  let dockOrig = null;
  function editDock() {
    const b = document.getElementById('docBtn'); if (!b) return;
    if (!dockOrig) {
      dockOrig = [b.querySelector('b').textContent, b.querySelector('small').textContent];
      b.addEventListener('click', e => {
        if (!(editId && editType === 'bill')) return;
        e.stopImmediatePropagation(); e.preventDefault();
        if (b.disabled || !D.saveCase) return;
        b.disabled = true;
        Promise.resolve(D.saveCase()).then(ok => { b.disabled = false; if (ok && window.TowNav) TowNav.go('home'); }, () => { b.disabled = false; });
      }, true);
    }
    const on = !!(editId && editType === 'bill');
    b.querySelector('b').textContent = on ? '저장' : dockOrig[0];
    b.querySelector('small').textContent = on ? '서류함의 이 서류에 바로 저장' : dockOrig[1];
  }
  /* 입력 내용을 같이 저장하기 전에 만든 옛 서류 — 줄 이름·금액으로 톤급·거리·작업·할증을 거꾸로 맞춰 본다. 맞추지 못한 금액은 직접 수정한 값으로 둔다 */
  function rebuild(m) {
    const F = window.TowFee, lines = m.lines || [], by = {}; lines.forEach(l => { by[l.label] = l.amount; });
    const has = k => by[k] != null, nm = Object.keys(by);
    const base = { mode: has('회차비') ? 'return' : 'tow', km: '', lower: has('하체작업비'), safety: has('안전조치비'), flare: has('불꽃신호기 추가'), dolly: has('견인장비사용료'),
      crane: has('구난장비사용료'), craneHours: 4, chem: has('화학물질 구난 가산(최대)'), winch: has('윈치사용료'), storage: has('보관료'), storageDays: 1,
      surcharge: {}, wxNote: '', ferry: has('도선료') ? by['도선료'] : '', toll: has('통행료') ? by['통행료'] : '', other: has('기타 실비') ? by['기타 실비'] : '', ov: {},
      multi: { on: false, n: 1, rigs: ['crane', 'crane', 'crane'], reason: '', reasonText: '' } };
    F.SURCHARGES.forEach(s => { if (has('할증 · ' + s.label)) base.surcharge[s.id] = true; });
    { const known = F.SURCHARGES.map(s => '할증 · ' + s.label), hw = nm.find(k => k.indexOf('할증 · ') === 0 && known.indexOf(k) < 0);   // 고속도로 작업(직접 적은 내용)
      if (hw) { base.surcharge.highway = true; base.hwText = hw === '할증 · 고속도로 본선구간 작업' ? '고속도로 작업' : hw.slice(5); } }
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
  function startEdit(opt) {
    const m = cur; if (!m || (m.type !== 'bill' && m.type !== 'consent')) return;
    const snap = m.snap && m.snap.S ? { S: m.snap.S, P: m.snap.P || {}, exact: true } : rebuild(m);
    D.clearCase();   // 지금 작성 중이던 이번 건 내용은 비우고(회사·견인차 정보는 그대로) 이 서류 내용으로 채운다
    Object.keys(snap.P).forEach(k => { if (k in D.P && D.P[k] !== undefined) D.P[k] = snap.P[k]; });
    D.save(); A.load(snap.S);
    if (window.TowNav && TowNav.clean) TowNav.clean();   // 불러온 내용이 기준 — 계산 화면 나가기 확인창이 잘못 뜨지 않게
    editId = m.id; editTs = m.ts; editType = m.type;
    if (m.type === 'consent' && window.TowConsent && TowConsent.state) { TowConsent.state.custName = m.name || ''; TowConsent.state.role = m.role || '소유자'; }   // 성명·관계는 채워 두고 서명만 새로 받는다
    const n = (history.state && history.state.bx) || 0;
    if (n) history.go(-n); else { hideView(); hide(); }
    setTimeout(() => {
      if (window.TowNav) { TowNav.go('calc'); if (TowNav.clean) TowNav.clean(); }
      editRow();
      const hint = m.type === 'consent'
        ? (snap.exact ? '서류를 불러왔습니다. 고친 뒤 「구난동의서」에서 서명을 다시 받으세요' : '이전에 저장한 서류라 거리 등은 비슷하게 채웠어요. 확인하고 고친 뒤 서명을 다시 받으세요')
        : (snap.exact ? '서류를 불러왔습니다. 고친 뒤 아래 「저장」을 누르세요' : '이전에 저장한 서류라 거리 등은 비슷하게 채웠어요. 확인하고 고쳐 주세요');
      A.toast(hint);
      if (opt && opt.ins && m.type === 'bill' && window.TowDoc) setTimeout(() => { TowDoc.open(); setTimeout(() => { const b = document.getElementById('docInsBtn'); if (b && b.getAttribute('aria-expanded') !== 'true') b.click(); }, 250); }, 500);
    }, n ? 250 : 0);
  }
  function saveConsent(cv) {
    const C = window.TowConsent && TowConsent.state;
    if (!C || !C.sig || !C.snap) return false;
    const P = D.P;
    const snap = { S: JSON.parse(JSON.stringify(A.state)), P: JSON.parse(JSON.stringify(P)) };   // 나중에 「수정」으로 입력 내용까지 되살리려고 같이 저장
    delete snap.S.wxNoteTouched;
    return store({ id: editId && editType === 'consent' ? editId : 'cs-' + C.signedAt, type: 'consent', ts: Date.parse(C.signedAt) || Date.now(), carNo: P.carNo, carName: P.carName,
      name: C.custName, role: C.role, phone: P.phone, insurer: P.insurer, total: C.snap.total, lines: C.snap.lines, snap }, cv);
  }
  function saveBill(cv) {
    const r = A.result(), P = D.P;
    if (!(r.total > 0) && !P.carNo) return false;
    const now = Date.now();
    const snap = { S: JSON.parse(JSON.stringify(A.state)), P: JSON.parse(JSON.stringify(P)) };   // 나중에 「수정」으로 거리·할증·장비·입력칸까지 되살리려고 입력 내용을 같이 저장
    delete snap.S.wxNoteTouched;
    const eb = editId && editType === 'bill';
    return store({ id: eb ? editId : 'bill-' + ymd(now) + '-' + (String(P.carNo || '').replace(/\s/g, '') || 'x'), type: 'bill', ts: eb ? editTs : now, carNo: P.carNo, carName: P.carName,
      name: '', phone: P.phone, insurer: P.insurer, paid: false, total: r.total, lines: r.lines.map(l => ({ label: l.label, amount: l.amount })), snap }, cv);
  }

  /* ── 목록 화면 ── */
  let panel, view, filter = 'all', q = '', cur = null, curUrl = '', recs = [], phui = null;
  const itemHtml = m => `<div class="bxrow"><button type="button" class="bxit" data-id="${esc(m.id)}"><span class="bxtag ${m.type}">${m.type === 'consent' ? '동의서' : '계산서'}</span><span class="bxmain"><b>${esc(m.carNo || '차량번호 없음')}</b>${m.carName ? ' ' + esc(m.carName) : ''}<small>${stamp(m.ts)}${m.name ? ' · ' + esc(m.name) : ''}${m.insurer ? ' · ' + esc(m.insurer) : ''}</small></span><span class="bxamt">${num(m.total)}원${m.sent ? '<small class="sent">발송함</small>' : ''}${m.type === 'bill' ? `<small class="${m.paid ? 'paid' : 'unpaid'}">${m.paid ? '입금완료' : '미입금'}</small>` : ''}</span></button><button type="button" class="bxdel" data-del="${esc(m.id)}" aria-label="${esc((m.carNo || '차량번호 없음') + ' 서류 지우기')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/></svg><b>지우기</b></button></div>`;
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
        <div class="dform"><div class="bxins" id="bxIns" hidden><span class="eil">보험사</span><button type="button" id="bxInsBtn"><b id="bxInsVal"></b><i>바꾸기</i></button></div><p class="dnote" id="bxInfo"></p><p class="bxsent" id="bxSent" hidden></p>
          <div id="bxPho" hidden></div>
          <button type="button" class="btn bxbtn" id="bxPay" hidden>입금 처리</button>
          <button type="button" class="btn ghost bxbtn" id="bxTaxOne" hidden>이 계산서만 세무 자료로 <small>한 건만 골라서 엑셀·홈택스 양식으로</small></button>
          <button type="button" class="dclear" id="bxDel">이 서류 지우기</button></div></div>
      <footer class="dact"><button type="button" class="btn dsend2" id="bxSend">스캔본 보내기<small>카톡·문자로 담당자 전송</small></button><button type="button" class="btn ghost" id="bxPdf">PDF</button><button type="button" class="btn ghost" id="bxPrint">인쇄</button></footer>`;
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
    let dT = 0, dB = null;   // 목록에서 바로 지우기 — 한 번 누르면 「한 번 더」, 3초 안에 다시 누르면 지운다
    const dReset = () => { clearTimeout(dT); dT = 0; if (dB) { dB.classList.remove('armed'); dB.querySelector('b').textContent = '지우기'; dB = null; } };
    $('#bxList', panel).addEventListener('click', async e => {
      const x = e.target.closest('.bxdel');
      if (x) {
        if (dB !== x) { dReset(); dB = x; x.classList.add('armed'); x.querySelector('b').textContent = '한 번 더'; dT = setTimeout(dReset, 3000); return; }
        const id = x.dataset.del; dReset();
        await del(id); await phDelDoc(id).catch(() => 0); await refresh(); A.toast('서류를 지웠습니다'); return;
      }
      dReset();
      const b = e.target.closest('.bxit'); if (b) openView(b.dataset.id);
    });
    arm($('#bxAll', panel), '서류함 전체 지우기', async () => { await clearAll(); await refresh(); A.toast('서류함을 비웠습니다'); });

    $('#bxvClose', view).addEventListener('click', closeView);
    $('#bxSend', view).addEventListener('click', () => send('png'));
    $('#bxPdf', view).addEventListener('click', () => send('pdf'));
    $('#bxEdit', view).addEventListener('click', () => startEdit());
    $('#bxInsBtn', view).addEventListener('click', () => startEdit({ ins: true }));
    $('#bxPrint', view).addEventListener('click', doPrint);
    $('#bxMgr', panel).addEventListener('click', () => openMg());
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
  function hide() { panel.hidden = true; if (noDoc()) document.documentElement.classList.remove('doc-open'); }
  function close() { if (history.state && history.state.bx) history.back(); else hide(); }

  /* ── 서류 한 장 보기 ── */
  const nameOf = m => (m.type === 'consent' ? '구난동의서' : '견인계산서') + '_' + ymd(m.ts) + (m.carNo ? '_' + String(m.carNo).replace(/[^0-9A-Za-zㄱ-힝]/g, '') : '');
  async function openView(id) {
    if (!panel) build();
    let m = recs.find(x => x.id === id);
    if (!m) { recs = await list(); m = recs.find(x => x.id === id); }
    if (!m) return;
    cur = m;
    if (curUrl) URL.revokeObjectURL(curUrl);
    curUrl = URL.createObjectURL(m.blob);
    $('#bxImg', view).src = curUrl;
    $('#bxvT', view).textContent = KIND[m.type];
    $('#bxInfo', view).textContent = [stamp(m.ts), m.carNo, m.carName, m.name ? m.name + (m.role ? '(' + m.role + ')' : '') : '', '총 ' + num(m.total) + '원'].filter(Boolean).join(' · ');
    sentLine(); payBtn();
    $('#bxPho', view).hidden = m.type !== 'bill'; if (m.type === 'bill') phui.render(); $('#bxEdit', view).hidden = false;
    $('#bxIns', view).hidden = m.type !== 'bill'; $('#bxInsVal', view).textContent = m.insurer || '선택하기';
    view.hidden = false;
    document.documentElement.classList.add('doc-open');
    try { history.pushState({ bx: 2 }, ''); } catch (e) {}
    $('.dbody', view).scrollTop = 0;
  }
  function sentLine() {
    const e = $('#bxSent', view); if (!e) return;
    if (!cur || !cur.sent) { e.hidden = true; e.textContent = ''; return; }
    e.hidden = false; e.textContent = '발송: ' + stamp(cur.sent) + (cur.insurer ? ' · ' + cur.insurer : '');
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
    if (noDoc()) document.documentElement.classList.remove('doc-open');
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
        if (r !== 'cancel') stat('share');
        if (r === 'shared') await markSent(cur.id);
      } else {
        const bmp = await createImageBitmap(cur.blob);
        const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0);
        const jb = await U.toBlob(c, 'image/jpeg', 0.92);
        const pdf = U.pdfFromJpeg(new Uint8Array(await jb.arrayBuffer()), c.width, c.height);
        const r = await U.deliver(pdf, nameOf(cur) + '.pdf', title);
        if (r === 'saved') A.toast('PDF를 저장했습니다');
        if (r !== 'cancel') stat('pdf');
        if (r === 'shared') await markSent(cur.id);
      }
    } catch (e) { A.toast('만들지 못했습니다. 다시 눌러 주세요'); }
  }
  function doPrint() {
    if (!cur) return;
    stat('print');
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
  let mg = null, mgEdit = null;
  const MGF = [['insurer', '보험사명', 'text', '예) 현대해상'], ['name', '이름', 'text', '담당자 이름'], ['mobile', '휴대폰', 'tel', '010-0000-0000'], ['fax', '팩스번호', 'tel', ''], ['tel', '전화번호', 'tel', '']];
  const mgSub = m => [m.mobile, m.fax ? '팩스 ' + m.fax : '', m.tel ? '전화 ' + m.tel : ''].filter(Boolean).join(' · ');
  /* 담당자 카드 오른쪽 「문자」「전화」 버튼 — 휴대폰 번호로 문자, 휴대폰(없으면 일반 전화번호)으로 전화. 팩스 번호는 쓰지 않는다.
     번호가 하나도 없으면 버튼을 그리지 않고, 문자 번호만 없으면 문자 버튼은 흐리게 두고 누르면 안내만 띄운다. */
  const MG_SMS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1Z"/></svg>';
  const MG_TEL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/></svg>';
  function mgBtns(m) {
    const sms = telOf(m.mobile), call = telOf(m.mobile) || telOf(m.tel);
    if (!call) return '';
    return '<span class="mgbt">'
      + (sms ? `<a class="mgb sms" href="sms:${esc(sms)}" aria-label="${esc(m.name)}에게 문자">${MG_SMS}<em>문자</em></a>` : `<button type="button" class="mgb sms off" data-off="1" aria-label="문자 (휴대폰 번호 없음)">${MG_SMS}<em>문자</em></button>`)
      + `<a class="mgb tel" href="tel:${esc(call)}" aria-label="${esc(m.name)}에게 전화">${MG_TEL}<em>전화</em></a></span>`;
  }
  function buildMg() {
    mg = document.createElement('section');
    mg.id = 'mg'; mg.className = 'docpanel'; mg.hidden = true;
    mg.setAttribute('role', 'dialog'); mg.setAttribute('aria-modal', 'true'); mg.setAttribute('aria-label', '보험담당자');
    mg.innerHTML = `
      <header class="dtop"><button type="button" class="tbtn sq" id="mgClose" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button><h2 id="mgT">보험담당자</h2></header>
      <div class="dbody">
        <div class="dform" id="mgListV"><p class="dnote" id="mgHint"></p><button type="button" class="btn ghost bxbtn" id="mgIns">보험사 긴급출동 번호 <small>보험사 대표 번호를 눌러서 바로 전화</small></button><button type="button" class="btn ghost bxbtn" id="mgAdd">담당자 추가</button><div class="bxlist" id="mgList"></div>
          </div>
        <div class="dform" id="mgEditV" hidden><p class="dwarn" id="mgErr" role="alert" hidden></p>
          ${MGF.map(f => `<label class="fld" for="mgF_${f[0]}"><span class="fl">${f[1]}</span><span class="fi"><input id="mgF_${f[0]}" data-k="${f[0]}" type="${f[2]}" placeholder="${f[3]}" autocomplete="off"></span></label>`).join('')}
          <label class="fld" for="mgF_memo"><span class="fl">메모</span><span class="fi"><textarea id="mgF_memo" data-k="memo" rows="3" placeholder="예) 평일 오전 연락"></textarea></span></label>
          <button type="button" class="dclear" id="mgDel">이 담당자 지우기</button></div>
      </div>
      <footer class="dact one" id="mgFoot" hidden></footer>`;
    document.body.appendChild(mg);
    $('#mgClose', mg).addEventListener('click', closeMg);
    $('#mgAdd', mg).addEventListener('click', () => showMgEdit(null));
    $('#mgIns', mg).addEventListener('click', () => { if (window.TowContacts) TowContacts.open(); });
    $('#mgList', mg).addEventListener('click', e => {
      if (e.target.closest('[data-off]')) { A.toast('문자를 보낼 휴대폰 번호가 없어요'); return; }
      if (e.target.closest('.mgb')) return;   // 문자·전화 링크는 폰 앱으로 넘기고 수정 화면은 열지 않는다
      const b = e.target.closest('.bxit'); if (!b) return;
      showMgEdit(mgGet().find(x => x.id === b.dataset.id) || null);
    });
    arm($('#mgDel', mg), '이 담당자 지우기', () => {
      if (!mgEdit || !mgEdit.id) return;
      mgSet(mgGet().filter(x => x.id !== mgEdit.id));
      A.toast('담당자를 지웠습니다'); showMgList(); history.back();
    });
    $('#mgFoot', mg).addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'mgSave') saveMg();
    });
    mg.addEventListener('keydown', e => { if (e.key === 'Escape') closeMg(); });
    window.addEventListener('popstate', () => {   // 홈에서 바로 열 때는 서류함 화면이 없어서 여기서 직접 닫는다
      const s = history.state || {};
      if (!mg.hidden && !(s.bx >= 3)) hideMg();
      else if (!mg.hidden && s.bx === 3 && mgEdit) showMgList();
    });
  }
  function foot(html, cls) { const f = $('#mgFoot', mg); f.hidden = !html; f.className = 'dact ' + (cls || 'one'); f.innerHTML = html || ''; }
  function paintMg() {
    const a = mgGet();
    $('#mgT', mg).textContent = '보험담당자';
    $('#mgHint', mg).textContent = '자주 연락하는 보험담당자의 이름과 번호를 저장해 두는 곳이에요. 이 폰에만 저장돼요.';
    $('#mgList', mg).innerHTML = a.length ? a.map(m => `<div class="mgrow"><button type="button" class="bxit mgit" data-id="${esc(m.id)}"><span class="bxmain"><b>${esc(m.name)}${m.insurer ? ' · ' + esc(m.insurer) : ''}</b><small>${esc(mgSub(m)) || '번호 없음'}</small></span></button>${mgBtns(m)}</div>`).join('')
      : '<p class="rempty">아직 저장한 담당자가 없어요. 위의 「담당자 추가」로 만들어 주세요.</p>';
    foot('');
  }
  function showMgList() { mgEdit = null; $('#mgEditV', mg).hidden = true; $('#mgListV', mg).hidden = false; paintMg(); }
  function showMgEdit(m) {
    mgEdit = m ? Object.assign({}, m) : { id: '' };
    $('#mgListV', mg).hidden = true; $('#mgEditV', mg).hidden = false;
    $('#mgT', mg).textContent = m ? '담당자 수정' : '담당자 추가';
    $$('[data-k]', mg).forEach(i => { i.value = mgEdit[i.dataset.k] || (i.dataset.k === 'insurer' && !m && cur && cur.insurer ? cur.insurer : ''); });
    $('#mgErr', mg).hidden = true; $('#mgDel', mg).hidden = !m;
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
    A.toast('담당자를 저장했습니다');
    showMgList(); history.back();   // 목록부터 바로 다시 그리고, 화면 기록은 한 칸 뒤로
  }
  function openMg() {
    if (!mg) buildMg();
    showMgList();
    mg.hidden = false; document.documentElement.classList.add('doc-open');
    try { history.pushState({ bx: 3 }, ''); } catch (e) {}
    $('.dbody', mg).scrollTop = 0;
  }
  function hideMg() { mg.hidden = true; mgEdit = null; if (noDoc()) document.documentElement.classList.remove('doc-open'); }
  function closeMg() { if (history.state && history.state.bx >= 3) history.back(); else hideMg(); }

  window.TowBox = { setPaid, markSent, lastId: () => lastId, consentId: () => { const C = window.TowConsent && TowConsent.state; return editId && editType === 'consent' ? editId : (C && C.sig && C.signedAt ? 'cs-' + C.signedAt : ''); }, openMg, editEnd, editing: t => (t ? (editType === t ? editId : '') : editId), open, openView, list, saveConsent, saveBill, photoUI, phName, photos: { count: phCount, delDoc: phDelDoc, all: phAll, counts: phCounts, page: phPage }, count: async () => (await list()).length, KIND, itemHtml, stamp };
})();
