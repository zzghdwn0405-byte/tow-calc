/* 홈 화면 「오늘 유가」 접이식 카드 — 전국 평균(fuel.json)과 16개 시·도 평균(fuel-regions.json)을 읽어 보여 준다.
   · 접힌 상태: 경유·휘발유 한 줄 요약 + 기준일·지역 배지 + 지도·오피넷 링크
   · 펼친 상태: 유종 탭(경유/휘발유/LPG) · 지역 고르기 · 시·도 순위 막대 · 유류비 간단 계산
   · 마지막으로 받은 가격은 폰에 저장해 두고, 인터넷이 없으면 그걸 날짜와 함께 보여 준다.
   · 지역(고른 시·도)과 연비는 이 폰에만 저장한다. LPG 는 지역 자료가 없어 전국 평균만 쓴다.
   brand.js 의 fuel:false 로 카드를 끌 수 있고, fuelBase 로 자료 주소를 바꿀 수 있다. */
(function () {
  'use strict';
  const B = window.TC_BRAND || {};
  const root = document.getElementById('hFuel');
  if (!root) return;
  if (B.fuel === false) { root.hidden = true; return; }
  const BASE = B.fuelBase || 'https://zzghdwn0405-byte.github.io/driver-30s/data/';
  const $ = s => root.querySelector(s);
  const CK = 'tc.fuel', RK = 'tc.fuelRegion', EK = 'tc.fuelEff';
  const TYPES = [['diesel', '경유'], ['gasoline', '휘발유'], ['lpg', 'LPG']];
  const won = n => Math.round(n).toLocaleString('ko-KR');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = v => { const n = Number(v); return isFinite(n) && n > 300 && n < 10000 ? n : null; };
  const lsGet = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const lsSet = (k, v) => { try { if (v === '' || v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };

  let D = { f: null, r: null, at: 0 };          // 받아 둔 자료(전국 / 지역)
  let tab = 'diesel', open = false, region = lsGet(RK), online = true, loading = true, lastTry = 0;
  try { const c = JSON.parse(lsGet(CK) || 'null'); if (c && typeof c === 'object') D = { f: c.f || null, r: c.r || null, at: c.at || 0 }; } catch (e) {}

  /* ── 자료 정리 ── */
  function national(id) {
    const g = D.f && Array.isArray(D.f.grades) ? D.f.grades.find(x => x && x.id === id) : null;
    return g ? num(g.price) : null;
  }
  const regions = () => (D.r && Array.isArray(D.r.regions) ? D.r.regions.filter(x => x && x.id && x.name) : []);
  const regionRow = id => regions().find(x => x.id === id) || null;
  if (region && !regionRow(region) && regions().length) region = '';
  /* 고른 지역이 있고 그 지역 자료가 있으면 지역 평균, 아니면 전국 평균 */
  function price(id) {
    if (id !== 'lpg' && region) { const r = regionRow(region), p = r ? num(r[id]) : null; if (p) return { p, scope: r.name }; }
    const p = national(id);
    return p ? { p, scope: '전국' } : null;
  }
  const dateOf = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  const short = s => { const d = dateOf(s); return d ? (d.getMonth() + 1) + '/' + d.getDate() : ''; };
  function age(s) { const d = dateOf(s); if (!d) return 0; const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((t - d) / 86400000); }
  const stamp = () => (region && D.r && D.r.updated) ? D.r.updated : (D.f && D.f.updated) || (D.r && D.r.updated) || '';

  /* ── 화면 ── */
  function badges() {
    const u = stamp(), a = age(u), sc = region && regionRow(region) ? regionRow(region).name : '전국 평균';
    const old = a >= 4;
    return (u ? '<i class="hfb' + (old ? ' old' : '') + '">' + esc(short(u)) + ' 기준' + (old ? ' · ' + a + '일 전' : '') + '</i>' : '') +
      '<i class="hfb">' + esc(sc) + '</i>' + (!online && D.at ? '<i class="hfb off">저장된 가격</i>' : '');
  }
  function summary() {
    const d = price('diesel'), g = price('gasoline');
    const t = $('#hFuelT');
    if (d || g) t.textContent = '오늘 ' + (d ? '경유 ' + won(d.p) + '원/L' : '') + (d && g ? ' · ' : '') + (g ? '휘발유 ' + won(g.p) + '원' : '');
    else t.textContent = loading ? '오늘 유가 불러오는 중…' : '유가를 불러오지 못했어요';
    $('#hFuelB').innerHTML = (d || g) ? badges() : (loading ? '' : '<i class="hfb off">인터넷을 확인해 주세요</i>');
  }
  function body() {
    const rs = regions(), p = price(tab), nat = national(tab);
    $('#hFuelTabs').innerHTML = TYPES.map(t => '<button type="button" role="tab" data-ft="' + t[0] + '" aria-selected="' + (t[0] === tab) + '">' + t[1] + (t[0] === 'lpg' ? '<small>전국</small>' : '') + '</button>').join('');
    let big = '자료가 없어요';
    if (p) {
      const diff = (tab !== 'lpg' && region && nat && p.scope !== '전국') ? p.p - nat : null;
      big = '<small>' + esc(p.scope) + ' ' + esc(TYPES.find(t => t[0] === tab)[1]) + ' 평균</small><b>' + won(p.p) + '<u>원/L</u></b>' +
        (diff != null ? '<em class="' + (diff > 0.5 ? 'up' : diff < -0.5 ? 'dn' : '') + '">전국 평균보다 ' + (Math.abs(diff) < 0.5 ? '같아요' : won(Math.abs(diff)) + '원 ' + (diff > 0 ? '비싸요' : '싸요')) + '</em>' : '');
    }
    $('#hFuelBig').innerHTML = big;
    const sel = $('#hFuelSel');
    sel.innerHTML = '<option value="">전국 평균</option>' + rs.map(r => '<option value="' + esc(r.id) + '">' + esc(r.name) + '</option>').join('');
    sel.value = region && regionRow(region) ? region : '';
    // 시·도 순위(싼 곳이 위) — 막대는 가장 싼 곳을 짧게, 가장 비싼 곳을 길게
    const box = $('#hFuelRank');
    if (tab === 'lpg') box.innerHTML = '<p class="hfn">LPG는 시·도별 자료가 없어서 전국 평균만 보여요.</p>';
    else {
      const list = rs.map(r => ({ id: r.id, name: r.name, p: num(r[tab]) })).filter(r => r.p).sort((a, b) => a.p - b.p);
      if (!list.length) box.innerHTML = '<p class="hfn">시·도별 자료를 아직 못 받았어요.</p>';
      else {
        const lo = list[0].p, hi = list[list.length - 1].p, span = Math.max(hi - lo, 1);
        box.innerHTML = '<h3 class="hfh">시·도별 평균 (싼 순)</h3>' + list.map((r, i) =>
          '<button type="button" class="hfr' + (r.id === region ? ' me' : '') + '" data-fr="' + esc(r.id) + '"><span class="hfk">' + (i + 1) + '</span><span class="hfname">' + esc(r.name) + '</span>' +
          '<span class="hfbar"><span style="width:' + (28 + 72 * (r.p - lo) / span).toFixed(1) + '%"></span></span><span class="hfp">' + won(r.p) + '</span></button>').join('');
      }
    }
    calc();
    const u = stamp();
    $('#hFuelNote').textContent = '오피넷 기준 평균가예요. 주유소마다 가격이 달라서 실제와 다를 수 있어요.' + (u ? ' (' + short(u) + ' 기준' + (!online ? ' · 인터넷이 없어 저장된 가격' : '') + ')' : '');
  }
  /* 유류비 간단 계산 — 거리와 연비를 적으면 고른 유종·지역 평균가로 어림한다 */
  function calc() {
    const p = price(tab), km = parseFloat($('#hFuelKm').value), eff = parseFloat($('#hFuelEff').value), out = $('#hFuelOut');
    if (!p) { out.textContent = ''; return; }
    if (km > 0 && eff > 0) out.innerHTML = '약 <b>' + won(km / eff * p.p) + '원</b> <small>(' + (km / eff).toFixed(1) + 'L)</small>';
    else out.textContent = '거리와 연비를 적으면 어림 유류비가 나와요';
  }
  function paint() { summary(); if (open) body(); }
  function setOpen(v) {
    open = v;
    $('#hFuelBtn').setAttribute('aria-expanded', String(v));
    $('#hFuelBody').hidden = !v;
    root.classList.toggle('open', v);
    if (v) {
      const k = window.TowApp && TowApp.km ? TowApp.km() : 0;
      if (!$('#hFuelKm').value && k > 0) $('#hFuelKm').value = String(k);
      if (!$('#hFuelEff').value) $('#hFuelEff').value = lsGet(EK);
      body();
    }
  }

  /* ── 받아 오기 ── */
  function get(name) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
    return fetch(BASE + name, { signal: ctl.signal, cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }).finally(() => clearTimeout(t));
  }
  function load() {
    lastTry = Date.now(); loading = true; paint();
    Promise.allSettled([get('fuel.json'), get('fuel-regions.json')]).then(([f, r]) => {
      let ok = false;
      if (f.status === 'fulfilled' && f.value && Array.isArray(f.value.grades) && f.value.grades.some(g => num(g && g.price))) { D.f = f.value; ok = true; }
      if (r.status === 'fulfilled' && r.value && Array.isArray(r.value.regions) && r.value.regions.length) { D.r = r.value; ok = true; }
      online = ok;
      if (ok) { D.at = Date.now(); lsSet(CK, JSON.stringify({ f: D.f, r: D.r, at: D.at })); }
      if (region && !regionRow(region) && regions().length) region = '';
      loading = false; paint();
    });
  }

  /* ── 이벤트 ── */
  $('#hFuelBtn').addEventListener('click', () => setOpen(!open));
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-ft]');
    if (t) { tab = t.dataset.ft; body(); return; }
    const r = e.target.closest('[data-fr]');
    if (r) { region = region === r.dataset.fr ? '' : r.dataset.fr; lsSet(RK, region); paint(); }
  });
  $('#hFuelSel').addEventListener('change', e => { region = e.target.value; lsSet(RK, region); paint(); });
  $('#hFuelKm').addEventListener('input', calc);
  $('#hFuelEff').addEventListener('input', e => { lsSet(EK, e.target.value.replace(/[^\d.]/g, '')); calc(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastTry > 20 * 60000) load(); });
  window.addEventListener('online', () => { if (Date.now() - lastTry > 30000) load(); });

  /* 처음엔 저장해 둔 값을 바로 보여 주고(없으면 불러오는 중), 이어서 새로 받는다 */
  root.hidden = false;
  loading = !(D.f || D.r);
  summary();
  load();
  window.TowFuel = { reload: load, price, state: () => ({ tab, region, open, online }) };
})();
