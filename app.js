/* 견인비 계산기 — 화면. 계산은 fee.js(TowFee)가 한다. */
/* 아주 넓은 창(삼성 덱스·PC 모니터)에서만 폰과 같은 폭(430)의 틀 안에 앱을 담는다. 틀 안은 따로 열린 화면(iframe)이라 폰 폭 그대로 동작한다.
   폰(닫은 화면·펼친 화면)은 폭이 1200보다 좁거나 세로가 더 길어서 틀 없이 그대로 쓴다. 배율은 쓰지 않는다.
   주소 뒤에 ?nf=1 을 붙이면 틀 없이 본다(점검용). */
(function () {
  try {
    if (window.top !== window.self || /[?&]nf=1/.test(location.search)) return;
    var W = 1200, wide = function () { return window.innerWidth >= W && window.innerWidth > window.innerHeight; }, tm = 0;
    var later = function (want) { clearTimeout(tm); tm = setTimeout(function () { if (wide() === want) location.reload(); }, 500); };   // 창 크기가 기준을 넘나들면 다시 연다
    if (!wide()) { window.addEventListener('resize', function () { if (wide()) later(true); }); return; }
    window.__tcFramed = true; window.stop();   // 뒤에 올 화면 코드는 틀 안에서 돌린다
    document.body.innerHTML = '';
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.documentElement.style.background = dark ? '#000' : '#D9DEE3';
    document.body.style.cssText = 'margin:0;padding:0;overflow:hidden;background:transparent';
    var f = document.createElement('iframe');
    f.src = location.href; f.title = '견인비 계산기';
    f.setAttribute('allow', 'geolocation; camera; microphone; clipboard-read; clipboard-write; web-share; fullscreen');
    f.style.cssText = 'display:block;width:430px;max-width:100%;height:100vh;height:100dvh;border:0;margin:0 auto;background:' + (dark ? '#0B0F14' : '#F2F4F6');
    document.body.appendChild(f);
    window.addEventListener('resize', function () { if (!wide()) later(false); });
  } catch (e) {}
})();
(function () {
  'use strict';
  if (window.__tcFramed) return;   // 큰 창 바깥 쪽 — 앱은 안쪽 틀에서 돈다
  const F = window.TowFee;
  const APP_VERSION = 'v13';   // sw.js 캐시 이름(tow-calc-vN)·index.html 의 app-ver 와 항상 같이 올린다
  /* 옛 화면 자동 해제 — 첫 화면(index.html)만 옛 캐시에 묶여 새 코드와 안 맞으면(app-ver 가 다르면) 이 앱의 저장된 캐시와 서비스워커를
     지우고 딱 한 번만 새로고침한다. 온라인일 때만 하고, 서류·내 정보(localStorage·IndexedDB)는 건드리지 않는다. */
  try {
    const mv = document.querySelector('meta[name="app-ver"]');
    if (!(mv && mv.content === APP_VERSION) && navigator.onLine !== false && !sessionStorage.getItem('tc.heal')) {
      sessionStorage.setItem('tc.heal', '1');
      Promise.all([
        window.caches ? caches.keys().then(ks => Promise.all(ks.filter(k => k.indexOf('tow-calc-') === 0).map(k => caches.delete(k)))) : 0,
        navigator.serviceWorker ? navigator.serviceWorker.getRegistrations().then(rs => Promise.all(rs.map(r => r.unregister()))) : 0
      ]).catch(() => {}).then(() => location.reload());
    }
  } catch (e) {}
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const won = F.won;

  /* 사용 횟수 — 저장·스캔본 보내기·PDF·인쇄를 눌렀다는 「횟수」만 세어 서버(brand.js 의 boardApi)로 보낸다. 서류 내용·금액·번호·사진은 보내지 않는다.
     폰에 잠시 쌓았다가 보내고, 못 보내면 다음에 다시 보낸다. boardApi 가 비어 있으면 아무것도 안 한다. */
  window.TowStat = (function () {
    const K = 'tc.stq', EV = ['save', 'share', 'pdf', 'print'];
    let tm = 0, busy = false;
    const api = () => { const b = window.TC_BRAND; return b && b.boardApi ? String(b.boardApi).replace(/\/+$/, '') : ''; };
    const get = () => { try { const o = JSON.parse(localStorage.getItem(K) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } };
    const put = o => { try { localStorage.setItem(K, JSON.stringify(o)); } catch (e) {} };
    function flush() {
      const u = api(); if (!u || busy || navigator.onLine === false) return;
      const q = get(), c = {}; let any = false;
      EV.forEach(k => { const n = Math.floor(q[k]); if (n > 0) { c[k] = Math.min(n, 50); any = true; } });
      if (!any) return;
      busy = true;
      fetch(u + '/board/stat', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ c, lid: (window.TC_BRAND && TC_BRAND.licenseId) || '' }), keepalive: true })
        .then(r => { if (r.ok || r.status === 400 || r.status === 403) { const q2 = get(); EV.forEach(k => { if (c[k]) q2[k] = Math.max(0, (q2[k] || 0) - c[k]); if (!q2[k]) delete q2[k]; }); put(q2); } })
        .catch(() => {}).then(() => { busy = false; });
    }
    function hit(ev) {
      try {
        if (EV.indexOf(ev) < 0 || !api()) return;
        const q = get(); q[ev] = Math.min(500, (q[ev] || 0) + 1); put(q);
        clearTimeout(tm); tm = setTimeout(flush, 4000);
      } catch (e) {}
    }
    window.addEventListener('pagehide', flush);
    setTimeout(flush, 6000);
    return { hit, flush };
  })();

  const S = {
    passenger: true, tier: 1, mode: 'tow', km: '',
    lower: false, safety: false, flare: false, dolly: false,
    crane: false, craneHours: 4, chem: false, winch: false, storage: false, storageDays: 1,
    surcharge: {}, wxNote: '', hwText: '', ferry: '', toll: '', other: '', ov: {},
    multi: { on: false, n: 1, rigs: ['crane', 'crane', 'crane'], reason: '', reasonText: '' }
  };
  let editAmt = false;
  const fresh = () => JSON.parse(JSON.stringify({
    passenger: true, tier: 1, mode: 'tow', km: '',
    lower: false, safety: false, flare: false, dolly: false,
    crane: false, craneHours: 4, chem: false, winch: false, storage: false, storageDays: 1,
    surcharge: {}, wxNote: '', hwText: '', ferry: '', toll: '', other: '', ov: {},
    multi: { on: false, n: 1, rigs: ['crane', 'crane', 'crane'], reason: '', reasonText: '' }
  }));

  const tierNo = () => (S.passenger ? 1 : S.tier);
  const I = () => tierNo() - 1;

  /* 부대요금 줄 정의 — price() 는 지금 톤급의 금액을 보여 주기만 한다(계산은 fee.js) */
  const EXTRAS = [
    { k: 'lower',   label: '하체작업', sub: '작업 소요시간 무관', price: () => F.EXTRA.lower[I()] },
    { k: 'safety',  label: '안전조치', sub: '후방 안전조치·잔존물 청소 (일괄)', price: () => F.EXTRA.safety[I()] },
    { k: 'flare',   label: '불꽃신호기 사용', sub: '야간 고속도로·자동차전용도로 · 개수 무관', price: () => '+' + won(F.FLARE) },
    { k: 'dolly',   label: '견인장비(돌리) 사용', sub: '돌리(Dolly) 사용', price: () => F.EXTRA.dolly[I()] },
    { k: 'crane',   label: '구난장비 사용', sub: '크레인 등 · 기본 4시간', price: () => F.EXTRA.crane[I()], sub2: 'hours' },
    { k: 'chem',    label: '화학물질 단독 구난 · 장비 손상', sub: '염산·황산·질산·페놀수지류 — 구난장비사용료 30%까지 가산 (구난장비 켠 경우)', price: () => '+' + won(F.round100(F.EXTRA.crane[I()] * 0.3)), needs: 'crane' },
    { k: 'winch',   label: '윈치 사용', sub: '전도·전복·추락·도로이탈 구난에만 적용 (단순 위치이동 제외)', price: () => F.EXTRA.winch[I()] },
    { k: 'storage', label: '보관', sub: '견인 후 72시간 초과분', price: () => won(F.EXTRA.storage[I()]) + '/일', sub2: 'days' }
  ];

  /* ── 화면 뼈대 만들기(한 번) ── */
  function buildTiers() {
    $('#tiers').innerHTML = F.TIERS.map(t => `<button type="button" class="tier" data-tier="${t.id}" aria-pressed="false"><b>${t.name}</b><span>${t.range}</span></button>`).join('');
  }
  function toggleRow(k, label, sub, extraHtml) {
    return `<div class="tgrow" data-row="${k}">
      <label class="tg"><input type="checkbox" data-t="${k}"><span class="tgt"><b>${label}</b><em>${sub}</em></span><span class="tgp" data-price="${k}"></span><span class="ck" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12.8 4.4 4.4L19 6.8"/></svg></span></label>
      ${extraHtml || ''}
    </div>`;
  }
  const stepperHtml = (id, step, unit, label) => `<div class="sub" data-sub="${id}" hidden>
      <span class="lbl">${label}</span>
      <div class="dist"><button type="button" class="stp" data-hstep="${id}:-1" aria-label="줄이기">−</button>
      <label class="num"><input id="${id}" type="text" inputmode="numeric" aria-label="${label}"><span>${unit}</span></label>
      <button type="button" class="stp" data-hstep="${id}:1" aria-label="늘리기">+</button></div>
      <p class="hint" data-hint="${id}"></p></div>`;
  /* 복수 렉카 투입 — 같은 차 1대에 렉카 2대 이상이 구난장비를 쓴 경우(요금표 적용기준). 사유를 꼭 골라야 금액이 들어간다 */
  function multiHtml() {
    const R = F.MULTI_REASONS;
    const body = `<div class="sub msub" data-sub="multi" hidden>
      <p class="mwarn"><b>인정되는 경우에만 쓰세요.</b> 농로·수로 등 협소한 도로, 추락 등 고공 구난의 안전사고 우려, 그에 준해 2대 이상이 불가피한 작업에만 인정돼요. 실제와 다르면 부당청구가 될 수 있어요. 2대가 함께 작업한 사진을 남겨 두세요(권장).</p>
      <span class="lbl">추가로 투입한 렉카 (처음 렉카는 빼고)</span>
      <div class="dist"><button type="button" class="stp" data-mn="-1" aria-label="줄이기">−</button>
      <span class="mn"><b id="multiN">1</b><span>대</span></span>
      <button type="button" class="stp" data-mn="1" aria-label="늘리기">+</button></div>
      <div id="multiRigs"></div>
      <span class="lbl mlb">사유 (꼭 고르세요)</span>
      <div class="mreasons">${Object.keys(R).map(k => `<button type="button" class="mr" data-reason="${k}" aria-pressed="false">${R[k].label}</button>`).join('')}</div>
      <label class="mtx" id="multiTxW" hidden><span>내용을 적어 주세요</span><input id="multiText" type="text" maxlength="40" placeholder="예) 갯벌에 빠져 렉카 1대로는 인양 불가"></label>
    </div>`;
    return toggleRow('multi', '복수 렉카 투입', '같은 차 1대에 렉카 2대 이상 · 구난장비사용료 중복 청구', body).replace('data-price="multi"></span>', 'data-price="multi"></span>');
  }
  function buildLists() {
    $('#extras').innerHTML = EXTRAS.map(e => toggleRow(e.k, e.label, e.sub,
      e.sub2 === 'hours' ? stepperHtml('craneHours', 1, '시간', '총 작업 시간 (기본 4시간 포함)')
        : e.sub2 === 'days' ? stepperHtml('storageDays', 1, '일', '보관 일수 (72시간 초과분, 24시간 = 1일)') : '')).join('') + multiHtml();
    /* 고속도로 작업 — 체크 대신 직접 적는 칸. 적으면 10% 할증이 붙고, 적은 내용이 계산서에 그대로 찍힌다 */
    const hwRow = s => `<div class="tgrow hwrow" data-row="s:${s.id}"><input type="checkbox" data-t="s:${s.id}" hidden tabindex="-1" aria-hidden="true">
      <label class="hwbox"><textarea id="hwText" rows="2" maxlength="60" aria-label="고속도로 작업 내용" placeholder="고속도로 작업 시 여기를 눌러 직접 작성하세요&#10;(예시: 자동차전용도로)"></textarea></label></div>`;
    const row = s => s.id === 'highway' ? hwRow(s) : toggleRow('s:' + s.id, s.ui || s.label, s.uiDesc || s.desc);
    $('#surs').innerHTML = F.SURCHARGES.filter(s => !s.hazard).map(row).join('')
      + `<details class="rare" id="rareSur"><summary>그 밖의 할증 <small>위험물·화약류·방사선</small><em id="rareCnt"></em></summary>${F.SURCHARGES.filter(s => s.hazard).map(row).join('')}</details>`;
    $$('#surs [data-price]').forEach(p => {
      const id = p.dataset.price.slice(2);
      p.textContent = '+' + F.SURCHARGES.find(s => s.id === id).rate + '%';
      p.classList.add('pct');
    });
  }

  /* ── 입력 읽기 ── */
  const cleanKm = v => {
    v = String(v).replace(/[^\d.]/g, '');
    const i = v.indexOf('.');
    if (i >= 0) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, '').slice(0, 1);
    return v.slice(0, 7);
  };
  const cleanInt = (v, max) => String(v).replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, max || 9);
  const kmNum = () => { const n = parseFloat(S.km); return isFinite(n) ? n : 0; };

  function inputForCalc() {
    return {
      passenger: S.passenger, tier: S.tier, mode: S.mode, km: kmNum(),
      lower: S.lower, safety: S.safety, flare: S.flare, dolly: S.dolly,
      crane: S.crane, craneHours: S.craneHours, chem: S.crane && S.chem, winch: S.winch,
      storage: S.storage, storageDays: S.storageDays,
      surcharge: S.surcharge, hwText: S.hwText, ferry: S.ferry, toll: S.toll, other: S.other,
      multi: S.multi
    };
  }

  /* ── 금액 직접 수정 — 계산한 줄의 금액을 현장 합의 금액으로 바꾼다. 표준계산서·구난동의서에도 그대로 들어간다 ── */
  function calcAll() {
    const auto = F.calc(inputForCalc());
    const have = {}; auto.lines.forEach(l => { have[l.key] = true; });
    Object.keys(S.ov).forEach(k => { if (!have[k]) delete S.ov[k]; });   // 줄이 없어지면 수정값도 버린다
    const r = Object.assign({}, auto);
    r.lines = auto.lines.map(l => (S.ov[l.key] != null ? Object.assign({}, l, { amount: S.ov[l.key], manual: true, autoAmount: l.amount }) : l));
    r.total = r.lines.reduce((s, l) => s + l.amount, 0);
    r.manual = r.lines.some(l => l.manual);
    r.wxNote = S.surcharge.weather ? String(S.wxNote || '').trim() : '';   // 기상특보 할증 근거(없으면 빈 문자열)
    return r;
  }
  // 차량·작업·거리처럼 계산의 바탕이 바뀌면 직접 수정한 금액은 맞지 않으므로 지운다
  function baseChanged() {
    if (Object.keys(S.ov).length) { S.ov = {}; toast('계산 조건이 바뀌어 직접 수정한 금액을 지웠습니다'); }
  }

  /* ── 화면 갱신 ── */
  function update() {
    const tow = S.mode === 'tow';
    $$('[data-vehicle]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.vehicle === 'passenger') === S.passenger)));
    $$('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === S.mode)));
    $('#tiers').hidden = S.passenger;
    $('#tierHint').hidden = S.passenger;
    $$('[data-tier]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.tier === S.tier)));
    ['secDist', 'secExtra', 'secSur'].forEach(id => { $('#' + id).hidden = !tow; });

    // 거리 — 슬라이더는 0~100km, 그보다 멀면 오른쪽 끝에 두고 숫자는 그대로 쓴다
    const kr = $('#kmRange');
    if (kr) { kr.value = Math.min(100, Math.round(kmNum())); kr.style.setProperty('--p', Math.min(100, kmNum()) + '%'); }
    const ki = $('#km'); ki.style.width = (Math.max(1, String(S.km || '').length) * 0.6 + 0.15) + 'em';
    const di = F.distanceInfo(kmNum());
    const hint = $('#kmHint');
    if (!di) hint.innerHTML = '경로가 둘 이상이면 <b>최단거리</b>, 화주가 지정하면 지정 경로 기준입니다.';
    else if (di.over) hint.innerHTML = `<b>100km 초과</b> — 100km 운임에 10km마다 <b>${won(F.OVER_PER_10KM[I()])}</b>씩 ${di.over}번 가산`;
    else hint.innerHTML = `<b>${di.upto}km 까지</b> 구간 요금을 적용합니다 (10km 이하는 10km 구간, 그 위는 5km 단위로 올림).`;

    // 부대요금·할증
    const sel = S.surcharge;
    const hazard = F.SURCHARGES.some(s => s.hazard && sel[s.id]);
    EXTRAS.forEach(e => {
      const row = $(`[data-row="${e.k}"]`);
      const cb = $(`[data-t="${e.k}"]`);
      const blocked = e.needs && !S[e.needs];
      if (blocked && S[e.k]) S[e.k] = false;
      cb.checked = !!S[e.k];
      cb.disabled = !!blocked;
      row.classList.toggle('on', !!S[e.k]);
      row.classList.toggle('off', !!blocked);
      const pv = e.price();
      $(`[data-price="${e.k}"]`).textContent = typeof pv === 'number' ? won(pv) : pv;
    });
    $('[data-sub="craneHours"]').hidden = !S.crane;
    $('[data-sub="storageDays"]').hidden = !S.storage;
    $('#craneHours').value = S.craneHours;
    $('#storageDays').value = S.storageDays;
    $('[data-hint="craneHours"]').textContent = S.passenger
      ? '승용·12인승 이하 승합은 기본 4시간만 인정 — 초과 사용료를 청구할 수 없습니다.'
      : `기본 4시간 초과 시 1시간마다 ${won(F.EXTRA.craneOver[I()])}`;
    // 복수 렉카
    {
      const M = S.multi, row = $('[data-row="multi"]');
      $('[data-t="multi"]').checked = !!M.on;
      row.classList.toggle('on', !!M.on);
      $('[data-price="multi"]').textContent = M.on ? '+' + M.n + '대' : '';
      $('[data-sub="multi"]').hidden = !M.on;
      $('#multiN').textContent = M.n;
      $('#multiRigs').innerHTML = Array.from({ length: M.n }, (_, k) => `<div class="mrig"><b>추가 렉카 ${k + 1}</b>
        <button type="button" class="chip" data-rig="${k}:crane" aria-pressed="${M.rigs[k] !== 'winch'}">크레인 ${won(F.EXTRA.crane[I()])}</button>
        <button type="button" class="chip" data-rig="${k}:winch" aria-pressed="${M.rigs[k] === 'winch'}">윈치만 ${won(F.EXTRA.winch[I()])}</button></div>`).join('');
      $$('[data-reason]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.reason === M.reason)));
      $('#multiTxW').hidden = M.reason !== 'other';
      if (document.activeElement !== $('#multiText')) $('#multiText').value = M.reasonText;
      $('.msub .lbl.mlb').classList.toggle('need', !M.reason);
    }
    $('[data-hint="storageDays"]').textContent = `1일 ${won(F.EXTRA.storage[I()])} · 최대 ${won(F.STORAGE_MAX)}`;
    if (sel.highway && !String(S.hwText || '').trim()) S.hwText = '고속도로 작업';   // 예전에 체크로 저장한 서류
    if (!sel.highway && String(S.hwText || '').trim()) sel.highway = true;
    { const t = $('#hwText'); if (t && document.activeElement !== t) t.value = S.hwText || ''; }
    F.SURCHARGES.forEach(s => {
      const row = $(`[data-row="s:${s.id}"]`);
      const cb = $(`[data-t="s:${s.id}"]`);
      const blocked = s.noWithHazard && hazard;
      if (blocked && sel[s.id]) sel[s.id] = false;
      cb.checked = !!sel[s.id];
      cb.disabled = !!blocked;
      row.classList.toggle('on', !!sel[s.id]);
      row.classList.toggle('off', !!blocked);
    });

    // 기상특보 할증 — 근거 칸(영수증에 같이 적힘). 홈 날씨 카드에서 받아 둔 경보가 있으면 자동으로 채운다
    {
      const on = !!sel.weather, w = $('#wxNoteW');
      w.hidden = !on;
      if (!on) { S.wxNote = ''; delete S.wxNoteTouched; }
      else if (!S.wxNote && !S.wxNoteTouched && window.TowWx && TowWx.basis) S.wxNote = TowWx.basis() || '';
      if (document.activeElement !== $('#wxNote')) $('#wxNote').value = S.wxNote;
    }

    // 결과
    const r = calcAll();
    const rareOn = F.SURCHARGES.filter(s => s.hazard && sel[s.id]).length;
    if (rareOn) $('#rareSur').open = true;
    $('#rareCnt').textContent = rareOn ? rareOn + '개 선택' : '';
    setTotal(r.total);
    const sub = $('#plateSub');
    if (r.need) { sub.textContent = r.need; sub.className = 'warn'; }
    else {
      const T = F.TIERS[r.tier - 1];
      const km = kmNum();
      const parts = [T.name];
      if (r.mode === 'return') parts.push('회차'); else if (km) parts.push(km + 'km');
      if (r.rateSum) parts.push('할증 +' + r.rateSum + '%');
      if (r.manual) parts.push('금액 수정');
      sub.textContent = r.total ? parts.join(', ') : '';
      sub.className = '';
    }
    const editingNow = editAmt && document.activeElement && document.activeElement.closest && document.activeElement.closest('#lines');
    const mk = l => l.manual ? '<mark>수정</mark>' : '';
    const viewRow = l => `<div class="rl ${l.kind}${l.manual ? ' man' : ''}"><div class="rr"><b>${l.label}${mk(l)}</b><i class="lead"></i><span class="a">${won(l.amount)}</span></div>${l.sub ? `<small>${l.sub}</small>` : ''}</div>`;
    const editRow = l => `<div class="rl ${l.kind}${l.manual ? ' man' : ''}"><div class="rr"><b>${l.label}${mk(l)}</b><i class="lead"></i><label class="ov"><input data-ov="${l.key}" type="text" inputmode="numeric" value="${l.amount}" aria-label="${l.label} 금액"><u>원</u></label></div><small>${l.manual ? '자동 계산 ' + won(l.autoAmount) : (l.sub || '')}</small></div>`;
    const totRow = `<div class="rl tot"><div class="rr"><b>합계</b><i class="lead"></i><span class="a">${won(r.total)}</span></div></div>`;
    if (editingNow) { const t = $('#lines .rl.tot .a'); if (t) t.textContent = won(r.total); }
    else $('#lines').innerHTML = r.lines.length
      ? r.lines.map(editAmt ? editRow : viewRow).join('') + totRow
      : '<p class="rempty">거리를 넣으면 내역이 여기에 쌓입니다.</p>';
    const ob = $('#ovBtn');
    ob.hidden = !r.lines.length; ob.setAttribute('aria-pressed', String(editAmt)); ob.textContent = editAmt ? '수정 끝' : '금액 수정';
    $('#ovReset').hidden = !r.manual;
    $('#lines').classList.toggle('editing', editAmt);
    $('#notes').innerHTML = (editAmt || r.manual ? ['<p class="rwarn"><b>법정 기준 외 수정 금액은 보험사 협의 및 현장 사진 증빙이 필요합니다.</b></p>'] : []).concat(editAmt ? ['<p>줄마다 따로 고쳐요. 견인운임을 바꿔도 할증 금액은 따라 바뀌지 않으니, 필요하면 할증 줄도 고쳐 주세요. 칸을 비우면 자동 계산 금액으로 돌아가요.</p>'] : []).concat(r.manual ? ['<p class="man">직접 수정한 금액이 들어 있어요. 표준계산서·구난동의서에도 이 금액이 그대로 들어가요.</p>'] : []).concat(r.notes.map(n => `<p>${n}</p>`)).join('');
    window.__calc = r;   // 테스트용
  }

  /* ── 이벤트 ── */
  function bind() {
    document.addEventListener('click', e => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.dataset.vehicle) { baseChanged(); S.passenger = t.dataset.vehicle === 'passenger'; update(); return; }
      if (t.dataset.mode) { baseChanged(); S.mode = t.dataset.mode; update(); return; }
      if (t.dataset.tier) { baseChanged(); S.tier = +t.dataset.tier; update(); return; }
      if (t.dataset.mn) { S.multi.n = Math.max(1, Math.min(3, S.multi.n + (+t.dataset.mn))); update(); return; }
      if (t.dataset.rig) { const [k, v] = t.dataset.rig.split(':'); S.multi.rigs[+k] = v; update(); return; }
      if (t.dataset.reason) { S.multi.reason = t.dataset.reason; update(); return; }
      if (t.dataset.hstep) {
        const [id, d] = t.dataset.hstep.split(':');
        if (id === 'craneHours') S.craneHours = Math.max(1, Math.min(240, (+S.craneHours || 4) + (+d)));
        else S.storageDays = Math.max(1, Math.min(365, (+S.storageDays || 1) + (+d)));
        update(); return;
      }
    });
    $('#km').addEventListener('input', e => { baseChanged(); S.km = cleanKm(e.target.value); e.target.value = S.km; update(); });
    $('#kmRange').addEventListener('input', e => { baseChanged(); const n = +e.target.value; S.km = n ? String(n) : ''; $('#km').value = S.km; update(); });
    $('#kmType').addEventListener('click', () => { const k = $('#km'); k.focus(); try { k.select(); } catch (e) {} });
    $('#craneHours').addEventListener('input', e => { const v = cleanInt(e.target.value, 3); e.target.value = v; S.craneHours = +v || 4; update2(); });
    $('#hwText').addEventListener('input', e => { S.hwText = e.target.value.replace(/\s*\n\s*/g, ' ').slice(0, 60); S.surcharge.highway = !!S.hwText.trim(); update(); });
    $('#wxNote').addEventListener('input', e => { S.wxNote = e.target.value.slice(0, 160); S.wxNoteTouched = true; update(); });
    $('#multiText').addEventListener('input', e => { S.multi.reasonText = e.target.value.slice(0, 40); update(); });
    $('#storageDays').addEventListener('input', e => { const v = cleanInt(e.target.value, 3); e.target.value = v; S.storageDays = +v || 1; update2(); });
    $$('[data-real]').forEach(inp => inp.addEventListener('input', e => {
      S[inp.dataset.real] = cleanInt(e.target.value, 9); e.target.value = S[inp.dataset.real]; update();
    }));
    $('#form').addEventListener('change', e => {
      const k = e.target && e.target.dataset && e.target.dataset.t;
      if (!k) return;
      if (k === 'multi') S.multi.on = e.target.checked;
      else if (k.indexOf('s:') === 0) S.surcharge[k.slice(2)] = e.target.checked;
      else S[k] = e.target.checked;
      update();
    });
    const rb = $('#resetBtn'); let rarm = 0;
    rb.addEventListener('click', () => {
      if (!rarm) {
        rb.textContent = '한 번 더 누르면 처음부터'; rb.classList.add('armed');
        rarm = setTimeout(() => { rarm = 0; rb.textContent = '처음부터 다시'; rb.classList.remove('armed'); }, 3000);
        return;
      }
      clearTimeout(rarm); rarm = 0; rb.textContent = '처음부터 다시'; rb.classList.remove('armed');
      resetAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast('처음 상태로 돌렸습니다');
    });
    $('#smsBtn').addEventListener('click', sendSms);
    $('#ovBtn').addEventListener('click', () => { editAmt = !editAmt; update(); });
    $('#ovReset').addEventListener('click', () => { S.ov = {}; update(); toast('자동 계산 금액으로 되돌렸습니다'); });
    $('#lines').addEventListener('input', e => {
      const inp = e.target.closest && e.target.closest('[data-ov]'); if (!inp) return;
      const v = cleanInt(inp.value, 9); inp.value = v;
      const auto = F.calc(inputForCalc()).lines.find(l => l.key === inp.dataset.ov);
      if (v === '' || !auto || +v === auto.amount) delete S.ov[inp.dataset.ov]; else S.ov[inp.dataset.ov] = +v;
      update();
    });
    $('#lines').addEventListener('focusout', e => { if (e.target.closest && e.target.closest('[data-ov]')) setTimeout(update, 0); });
    $('#themeBtn').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('tc.theme', next); } catch (e) {}
      const m = document.querySelector('meta[name="theme-color"]');
      if (m) m.content = next === 'dark' ? '#0D1012' : '#EEF0EA';
    });
    $('#copyBtn').addEventListener('click', copyText);
    $('#shareBtn').addEventListener('click', shareText);
    window.addEventListener('scroll', () => { $('#plate').classList.toggle('small', window.scrollY > 90); }, { passive: true });
  }
  /* 저장한 서류를 계산 화면으로 불러온다 — 금액은 카운트업 없이 바로 */
  function loadState(s) {
    Object.keys(S).forEach(k => delete S[k]); Object.assign(S, fresh(), JSON.parse(JSON.stringify(s || {}))); editAmt = false;
    $('#km').value = S.km || '';
    $$('[data-real]').forEach(i => { i.value = S[i.dataset.real] || ''; });
    totCur = null; update();
  }
  function resetAll() {
    Object.assign(S, fresh()); delete S.wxNoteTouched; editAmt = false;
    if (window.TowBox && TowBox.editEnd) TowBox.editEnd();
    $('#km').value = '';
    $$('[data-real]').forEach(i => { i.value = ''; });
    update();
  }
  /* 문자 보내기 — 휴대폰 문자 앱에 내역을 채워서 연다(받는 번호는 표준계산서 칸의 연락처). 글자만 가고 이미지는 안 간다 */
  function smsHref() {
    const D = window.TowDoc, ph = String((D && D.P && D.P.phone) || '').replace(/[^\d+]/g, '');
    return 'sms:' + ph + '?body=' + encodeURIComponent(summaryText());
  }
  function sendSms() {
    const r = calcAll();
    if (!(r.total > 0)) { toast('먼저 금액을 계산해 주세요'); return; }
    const a = document.createElement('a'); a.href = smsHref();
    document.body.appendChild(a); a.click(); a.remove();
  }
  // 시간·일수 입력 중에는 입력칸 값을 덮어쓰지 않는다(지우고 다시 쓰는 중에 '4'로 돌아가는 걸 막음)
  function update2() {
    const keepC = $('#craneHours').value, keepS = $('#storageDays').value;
    update();
    if (document.activeElement === $('#craneHours')) $('#craneHours').value = keepC;
    if (document.activeElement === $('#storageDays')) $('#storageDays').value = keepS;
  }

  /* ── 복사·공유 ── */
  function summaryText() {
    const r = calcAll();
    const T = F.TIERS[r.tier - 1];
    const head = [`[견인비 견적] 구난형 특수자동차 요금표 (2020.10.1 시행) 기준`,
      `피견인차: ${r.passenger ? '승용·12인승 이하 승합' : '화물·기타'} (${T.name} ${T.range})`];
    if (r.mode === 'tow') head.push(`작업: 견인${kmNum() ? ` · ${kmNum()}km` : ''}`); else head.push('작업: 회차(하체작업 후 견인 안 함)');
    const body = r.lines.map(l => `${l.label}${l.sub ? ` (${l.sub})` : ''}  ${won(l.amount)}`);
    return [...head, '', ...body, '', `합계 ${won(r.total)} (부가세 포함)`, ...(r.notes.length ? ['', ...r.notes.map(n => '※ ' + n)] : [])].join('\n');
  }
  async function copyText() {
    const text = summaryText();
    try { await navigator.clipboard.writeText(text); toast('내역을 복사했습니다'); }
    catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (er) {}
      ta.remove();
      toast(ok ? '내역을 복사했습니다' : '복사하지 못했습니다');
    }
  }
  async function shareText() {
    const text = summaryText();
    if (navigator.share) {
      try { await navigator.share({ title: '견인비 견적', text }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    copyText();
  }
  let tt = 0;
  function toast(msg) {
    const el = $('#toast'); el.textContent = msg;
    el.classList.toggle('ok', !/못|않|먼저|없|오류|실패|바뀌어/.test(msg));   // 잘 끝난 알림에만 체크 표시
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(tt); tt = setTimeout(() => el.classList.remove('show'), 1800);
  }

  /* 합계 금액 — 바뀌면 숫자가 올라가고(0.36초) 금액 줄이 톡 커졌다 돌아온다. 움직임 줄이기·화면에 안 보일 때는 바로 바꾼다 */
  let totCur = null, totShow = 0, totRaf = 0;
  function setTotal(n) {
    const el = $('#total'), pl = $('.pl-amt'), put = v => { totShow = v; el.textContent = Math.round(v).toLocaleString('ko-KR'); };
    cancelAnimationFrame(totRaf);
    const first = totCur === null, from = totShow; totCur = n;
    const still = first || from === n || !el.offsetParent || (window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches);
    if (still) { put(n); $('#plate').removeAttribute('aria-busy'); return; }
    if (pl) { pl.classList.remove('pulse'); void pl.offsetWidth; pl.classList.add('pulse'); }
    $('#plate').setAttribute('aria-busy', 'true');   // 올라가는 동안에는 숫자를 읽어 주지 않고 끝난 뒤 한 번만
    const t0 = performance.now(), D = 360;
    (function step(t) {
      const p = Math.max(0, Math.min(1, (t - t0) / D)), e = 1 - Math.pow(1 - p, 3);
      put(from + (n - from) * e);
      if (p < 1) totRaf = requestAnimationFrame(step); else { put(n); $('#plate').removeAttribute('aria-busy'); }
    })(t0);
  }

  window.TowApp = { load: loadState, result: calcAll, state: S, km: kmNum, toast, reset: resetAll, smsHref, summaryText };

  /* ── 시작 ── */
  buildTiers(); buildLists(); bind(); update();
  (function showVersion() {
    $('#ver').textContent = APP_VERSION;
    if (window.WhatsNew && window.APP_CHANGELOG) WhatsNew.init({ list: window.APP_CHANGELOG, version: APP_VERSION, key: 'tc.ver' });
  })();

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    const hadCtl = !!navigator.serviceWorker.controller;
    let reloaded = false;
    /* 새 버전이 받아졌을 때: 홈 화면이면 바로 새로고침, 일하는 중(계산·서류·세무 화면 등)이면 건드리지 않고
       홈으로 돌아왔을 때 새로고침한다 — 쓰는 도중에 첫 화면으로 튕기지 않도록. */
    const idle = () => { try { return (!window.TowNav || TowNav.view() === 'home') && !document.querySelector('.docpanel:not([hidden])') && !document.documentElement.classList.contains('wn-open') && document.visibilityState === 'visible'; } catch (e) { return true; } };
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadCtl || reloaded) return;
      reloaded = true;
      if (idle()) { location.reload(); return; }
      const t = setInterval(() => { if (idle()) { clearInterval(t); location.reload(); } }, 2000);
    });
    window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
  }
})();
