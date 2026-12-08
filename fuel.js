/* 홈 화면 「유가」 접이식 카드 — 「내 위치 기준 가까운 주유소를 싼 순」으로 보여 주는 게 중심이다.
   · 자료: stations.json(주유소별 가격·좌표) + 평균 시세 fuel.json·fuel-regions.json (모두 폰에서 읽어 옴)
   · 접힌 상태: `내 주변 최저 경유 1,789원/L` + 주유소 이름·거리 + 기준일 / 위치를 아직 모르면 평균 시세 한 줄 + 「내 주변 최저가 찾기」
   · 펼친 상태: 유종 탭 · 찾을 거리(1·3·5km) · 싼 순/가까운 순 목록(눌러서 길찾기) · 넣을 양에 따른 절약액 · (접어 둔) 시·도 평균 비교
   · 위치는 버튼을 누를 때만 묻는다. 이미 허용돼 있으면 앱을 열 때 자동으로 잡는다. 위치는 이 폰에만 저장하고 어디에도 보내지 않는다.
   · 받은 자료는 폰에 저장해 두고, 인터넷이 없으면 그걸 날짜와 함께 보여 준다.
   brand.js 의 fuel:false 로 카드를 끌 수 있고, fuelBase 로 자료 주소를 바꿀 수 있다. */
(function () {
  'use strict';
  const B = window.TC_BRAND || {};
  const root = document.getElementById('hFuel');
  if (!root) return;
  if (B.fuel === false) { root.hidden = true; return; }
  const API = String(B.fuelApi || '').replace(/\/+$/, '');          // 주변 주유소 중계기(tools/opinet_worker.js) 주소 — 있으면 전국 어디서든 내 위치 주변을 그때그때 받아 온다
  const BASE = B.fuelBase || 'https://zzghdwn0405-byte.github.io/driver-30s/data/';
  const $ = s => root.querySelector(s);
  const CK = 'tc.fuel', SK = 'tc.fuelSt', RK = 'tc.fuelRegion', EK = 'tc.fuelEff', PK = 'tc.fuelPos', TK = 'tc.fuelTab', NK = 'tc.fuelNav', FK = 'tc.fuelFav', DK = 'tc.fuelRad', LK = 'tc.fuelL', SOK = 'tc.fuelSort';
  const TYPES = [['diesel', '경유', 'd'], ['gasoline', '휘발유', 'g'], ['lpg', 'LPG', 'l']];
  const RADS = [1, 3, 5];
  const SORTS = [['cheap', '싼 순'], ['near', '가까운 순']];              // 목록 차례 — 싼 순(가격 오름차순) / 가까운 순(도로 거리 오름차순)
  /* 길찾기 앱 — 목적지(주유소)를 그 앱으로 넘긴다. 앱 주소(tmap:// 등)가 안 열리면(앱이 없으면) 웹 주소로 대신 연다 */
  const NAVS = [
    ['ask', '매번 선택', (n, la, lo) => ({ app: 'geo:' + la + ',' + lo + '?q=' + la + ',' + lo + '(' + encodeURIComponent(n) + ')', web: 'https://map.kakao.com/link/to/' + encodeURIComponent(n) + ',' + la + ',' + lo })],
    ['kakao', '카카오맵', (n, la, lo) => ({ web: 'https://map.kakao.com/link/to/' + encodeURIComponent(n) + ',' + la + ',' + lo })],
    ['tmap', '티맵', (n, la, lo) => ({ app: 'tmap://route?goalname=' + encodeURIComponent(n) + '&goalx=' + lo + '&goaly=' + la, web: 'https://map.kakao.com/link/to/' + encodeURIComponent(n) + ',' + la + ',' + lo })],
    ['naver', '네이버', (n, la, lo) => ({ app: 'nmap://route/car?dlat=' + la + '&dlng=' + lo + '&dname=' + encodeURIComponent(n) + '&appname=' + encodeURIComponent(location.hostname || 'towcalc'), web: 'https://map.naver.com/p/directions/-/' + lo + ',' + la + ',' + encodeURIComponent(n) + '/-/car' })],
    ['google', '구글', (n, la, lo) => ({ web: 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + la + ',' + lo })]
  ];
  const won = n => Math.round(n).toLocaleString('ko-KR');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = v => { const n = Number(v); return isFinite(n) && n > 300 && n < 10000 ? n : null; };
  const lsGet = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const lsSet = (k, v) => { try { if (v === '' || v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  const jget = k => { try { const v = JSON.parse(lsGet(k) || 'null'); return v && typeof v === 'object' ? v : null; } catch (e) { return null; } };

  let D = { f: null, r: null, st: null, at: 0 };           // 받아 둔 자료: 전국 평균 / 시·도 평균 / 주유소별
  let tab = lsGet(TK), region = lsGet(RK), open = false, online = true, loading = true, lastTry = 0;
  if (!TYPES.some(t => t[0] === tab)) tab = 'diesel';
  let fav = {}; { const a = jget(FK); if (a && !Array.isArray(a)) fav = a; else if (Array.isArray(a)) a.forEach(i => { fav[i] = 1; }); }   // 내 카드 되는 주유소(★) — 이 폰에만 저장
  let favOnly = lsGet(FK + 'On') === '1';
  const favN = () => Object.keys(fav).length;
  let nav = lsGet(NK); if (!NAVS.some(n => n[0] === nav)) nav = 'ask';
  let rad = Number(lsGet(DK)); if (RADS.indexOf(rad) < 0) rad = 3;
  let sort = lsGet(SOK); if (!SORTS.some(v => v[0] === sort)) sort = 'cheap';
  { const c = jget(CK); if (c) D = { f: c.f || null, r: c.r || null, st: null, at: c.at || 0 }; }
  { const c = jget(SK); if (c && Array.isArray(c.stations)) D.st = c; }
  let pos = null, posErr = '', busy = false, perm = false;
  let liveKey = '', liveBusy = false, liveFail = false;               // 중계기에서 받아 온 위치(약 2km 칸)
  let road = {}, roadAt = '', roadBusy = false, roadFail = false;   // 도로 거리 {주유소id: {d(km), m(분)}} — 내 위치가 바뀌면 비움   // 위치: {la,lo,at,live}
  { const c = jget(PK); if (c && isFinite(c.la) && isFinite(c.lo) && Date.now() - c.at < 24 * 3600e3) pos = { la: +c.la, lo: +c.lo, at: +c.at, live: false }; }

  /* ── 자료 정리: 평균 시세 ── */
  function national(id) {
    const g = D.f && Array.isArray(D.f.grades) ? D.f.grades.find(x => x && x.id === id) : null;
    return g ? num(g.price) : null;
  }
  const regions = () => (D.r && Array.isArray(D.r.regions) ? D.r.regions.filter(x => x && x.id && x.name) : []);
  const regionRow = id => regions().find(x => x.id === id) || null;
  if (region && !regionRow(region) && regions().length) region = '';
  function price(id) {
    if (id !== 'lpg' && region) { const r = regionRow(region), p = r ? num(r[id]) : null; if (p) return { p, scope: r.name }; }
    const p = national(id);
    return p ? { p, scope: '전국' } : null;
  }
  const dateOf = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  const short = s => { const d = dateOf(s); return d ? (d.getMonth() + 1) + '/' + d.getDate() : ''; };
  function age(s) { const d = dateOf(s); if (!d) return 0; const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((t - d) / 86400000); }
  const stamp = () => (region && D.r && D.r.updated) ? D.r.updated : (D.f && D.f.updated) || (D.r && D.r.updated) || '';
  const typeName = id => TYPES.find(t => t[0] === id)[1];

  /* ── 자료 정리: 내 주변 주유소 ── */
  const rad2 = x => x * Math.PI / 180;
  function dist(la1, lo1, la2, lo2) {                       // 직선거리(km)
    const a = Math.sin(rad2(la2 - la1) / 2) ** 2 + Math.cos(rad2(la1)) * Math.cos(rad2(la2)) * Math.sin(rad2(lo2 - lo1) / 2) ** 2;
    return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  const stations = () => (D.st && Array.isArray(D.st.stations) ? D.st.stations : []);
  function near() {
    if (!pos || !stations().length) return null;
    const k = TYPES.find(t => t[0] === tab)[2];
    let nearest = Infinity;
    const all = [];
    stations().forEach(s => {
      const la = Number(s.la), lo = Number(s.lo);
      if (!isFinite(la) || !isFinite(lo)) return;
      const d = dist(pos.la, pos.lo, la, lo);
      if (d < nearest) nearest = d;
      const p = num(s[k]);
      if (p) all.push({ s, p, d });
    });
    /* 후보: 직선으로 반경의 1.4배 안에서 싼 25곳 + 가까운 25곳 → 도로 거리를 받아 와서 도로 기준 반경으로 다시 거른다.
       (가까운 순으로 봐도 동네 바로 옆 주유소가 빠지지 않도록 두 기준을 함께 담는다)
       도로 거리를 못 받았으면 직선거리로 대신하고 화면에 「직선」이라고 적는다. */
    const pool = favOnly ? all.filter(x => fav[x.s.id]) : all;
    const inR = pool.filter(x => x.d <= rad * 1.4);
    const seen = {};
    const cand = inR.slice().sort((a, b) => a.p - b.p || a.d - b.d).slice(0, 25)
      .concat(inR.slice().sort((a, b) => a.d - b.d).slice(0, 25))
      .filter(x => { if (seen[x.s.id]) return false; seen[x.s.id] = 1; return true; });
    const need = cand.filter(x => !road[x.s.id]).map(x => x.s);
    cand.forEach(x => { const r = road[x.s.id]; x.dd = r ? r.d : x.d; x.mm = r ? r.m : 0; x.straight = !r; });
    const within = cand.filter(x => x.dd <= rad).sort((a, b) => a.p - b.p || a.dd - b.dd);   // 싼 순(기본·최저가·평균 계산 기준)
    const list = sort === 'near' ? within.slice().sort((a, b) => a.dd - b.dd || a.p - b.p) : within;   // 화면에 보이는 차례
    const avg = within.length ? within.reduce((t, x) => t + x.p, 0) / within.length : 0;
    return { within, list, avg, best: within[0] || null, covered: nearest <= 25, need, waiting: need.length > 0 && !roadFail };
  }
  function live() {
    if (!API || !pos || liveBusy || liveFail) return;
    const key = pos.la.toFixed(2) + ',' + pos.lo.toFixed(2);
    if (liveKey === key) return;
    liveBusy = true;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
    fetch(API + '/stations?lat=' + pos.la.toFixed(5) + '&lon=' + pos.lo.toFixed(5) + '&r=10', { signal: ctl.signal })
      .then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(j => {
        if (!goodStations(j)) throw new Error('empty');
        D.st = j; liveKey = key; online = true;
        const txt = JSON.stringify(j); if (txt.length < 900000) lsSet(SK, txt);
      })
      .catch(() => { liveFail = true; })
      .finally(() => { clearTimeout(t); liveBusy = false; paint(); });
  }
  /* 도로 거리 — 무료 길찾기 서비스(OSRM)에 내 위치 → 후보 주유소들을 한 번에 물어본다 */
  function ensureRoad() {
    if (!pos || roadBusy || roadFail) return;
    const n = near(); if (!n || !n.need.length) return;
    const key = pos.la.toFixed(3) + ',' + pos.lo.toFixed(3);
    if (roadAt !== key) { road = {}; roadAt = key; roadFail = false; return ensureRoad(); }
    const ids = n.need.slice(0, 40);
    const coords = [pos.lo + ',' + pos.la].concat(ids.map(s => Number(s.lo) + ',' + Number(s.la))).join(';');
    roadBusy = true;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
    fetch('https://router.project-osrm.org/table/v1/driving/' + coords + '?sources=0&annotations=distance,duration', { signal: ctl.signal })
      .then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(j => {
        const ds = j && j.distances && j.distances[0], ts = j && j.durations && j.durations[0];
        if (!ds) throw new Error('no table');
        ids.forEach((s, i) => { const m = ds[i + 1]; if (isFinite(m) && m != null) road[s.id] = { d: m / 1000, m: ts && isFinite(ts[i + 1]) ? ts[i + 1] / 60 : 0 }; else road[s.id] = null; });
        // 길이 없는 곳(null)은 직선으로 두되 다시 묻지 않도록 표시
        ids.forEach(s => { if (!road[s.id]) road[s.id] = { d: dist(pos.la, pos.lo, Number(s.la), Number(s.lo)) * 1.35, m: 0, est: true }; });
      })
      .catch(() => { roadFail = true; })
      .finally(() => { clearTimeout(t); roadBusy = false; paint(); if (!roadFail) ensureRoad(); });
  }
  const mins = m => m > 0 ? ' · 약 ' + (m < 1.5 ? 1 : Math.round(m)) + '분' : '';
  const km1 = d => d < 0.95 ? Math.max(0.1, Math.round(d * 10) / 10).toFixed(1) + 'km' : d.toFixed(1) + 'km';
  const ago = at => { const m = Math.max(0, Math.round((Date.now() - at) / 60000)); return m < 2 ? '방금' : m < 60 ? m + '분 전' : Math.round(m / 60) + '시간 전'; };
  function go(st) {
    const f = NAVS.find(n => n[0] === nav) || NAVS[0], la = Number(st.la), lo = Number(st.lo), u = f[2](String(st.n || '주유소'), la, lo);
    if (!u.app) { window.open(u.web, '_blank', 'noopener'); return; }
    let t = setTimeout(() => { if (!document.hidden) window.open(u.web, '_blank', 'noopener'); }, 1600);
    const off = () => { clearTimeout(t); document.removeEventListener('visibilitychange', off); };
    document.addEventListener('visibilitychange', off);
    location.href = u.app;
  }

  /* ── 화면 ── */
  function badge(txt, cls) { return '<i class="hfb' + (cls ? ' ' + cls : '') + '">' + esc(txt) + '</i>'; }
  function stBadge() {
    const u = D.st && D.st.updated, a = age(u), old = a >= 3;
    return u ? badge(short(u) + ' 기준' + (old ? ' · ' + a + '일 전' : ''), old ? 'old' : '') : '';
  }
  function avgBadges() {
    const u = stamp(), a = age(u), sc = region && regionRow(region) ? regionRow(region).name : '전국 평균', old = a >= 4;
    return (u ? badge(short(u) + ' 기준' + (old ? ' · ' + a + '일 전' : ''), old ? 'old' : '') : '') + badge(sc);
  }
  function summary() {
    const t = $('#hFuelT'), bs = $('#hFuelB'), n = near();
    let title = '', b = '';
    if (n && n.best) {
      title = '내 주변 최저 ' + typeName(tab) + ' ' + won(n.best.p) + '원/L';
      b = badge((fav[n.best.s.id] ? '★ ' : '') + String(n.best.s.n || '주유소') + ' · ' + (n.best.straight ? '직선 ' : '') + km1(n.best.dd)) + (favOnly ? badge('내 카드 되는 곳만') : '') + stBadge() + (pos.live ? '' : badge('마지막 위치', 'off'));
    } else {
      const d = price('diesel'), g = price('gasoline');
      if (d || g) {
        title = '오늘 ' + (d ? '경유 ' + won(d.p) + '원/L' : '') + (d && g ? ' · ' : '') + (g ? '휘발유 ' + won(g.p) + '원' : '');
        b = avgBadges();
        if (busy) b += badge('내 위치 찾는 중…', 'off');
        else if (n && !n.best) b += badge(n.covered ? '주변 ' + rad + 'km 안에 주유소 없음' : '이 지역 주유소 자료 없음', 'off');
        else if (posErr === 'denied') b += badge('위치 꺼짐', 'off');
        if (!online && D.at) b += badge('저장된 가격', 'off');
      } else {
        title = loading ? '유가 불러오는 중…' : '유가를 불러오지 못했어요';
        b = loading ? '' : badge('인터넷을 확인해 주세요', 'off');
      }
    }
    t.textContent = title; bs.innerHTML = b;
    $('#hFuelFind').textContent = busy ? '내 위치 찾는 중…' : (n && n.best ? '내 주변 다시 찾기' : '내 주변 최저가 찾기');
  }
  function posLine() {
    if (busy) return '내 위치를 찾는 중이에요…';
    if (liveBusy) return '내 주변 주유소 가격을 받는 중이에요…';
    if (posErr === 'denied') return '위치가 꺼져 있어요. 폰 설정에서 이 브라우저의 위치를 켜 주세요.';
    if (posErr === 'none') return '이 기기에서는 위치를 쓸 수 없어요.';
    if (posErr === 'fail') return '위치를 못 잡았어요. 하늘이 트인 곳에서 다시 눌러 주세요.';
    if (pos) return pos.live ? '내 위치 기준 · ' + ago(pos.at) : '마지막 위치 기준(' + ago(pos.at) + ') — 지금 위치로 다시 잡아 보세요';
    return '내 위치를 눌러 알려 주면 가까운 주유소를 싼 순으로 보여 줘요.';
  }
  function nearBody() {
    const box = $('#hFuelNear'), n = near(), list = $('#hFuelList');
    $('#hFuelPos').textContent = posLine();
    $('#hFuelLoc').textContent = busy ? '찾는 중…' : (pos ? '내 위치 다시 잡기' : '내 위치로 찾기');
    $('#hFuelLoc').disabled = busy;
    $('#hFuelRad').innerHTML = RADS.map(r => '<button type="button" data-rad="' + r + '" aria-pressed="' + (r === rad) + '">' + r + 'km</button>').join('');
    $('#hFuelSort').innerHTML = '<span class="hfnl">차례</span>' + SORTS.map(v => '<button type="button" data-sort="' + v[0] + '" aria-pressed="' + (v[0] === sort) + '">' + v[1] + '</button>').join('');
    $('#hFuelNav').innerHTML = '<span class="hfnl">길찾기 앱</span>' + NAVS.map(v => '<button type="button" data-nav="' + v[0] + '" aria-pressed="' + (v[0] === nav) + '">' + v[1] + '</button>').join('');
    $('#hFuelFavBtn').innerHTML = '★ 내 카드 되는 곳만 보기' + (favN() ? ' (' + favN() + ')' : '');
    $('#hFuelFavBtn').setAttribute('aria-pressed', String(favOnly));
    const show = !!(n && n.best);
    $('#hFuelRad').hidden = !pos || !stations().length;
    $('#hFuelSort').hidden = !pos || !stations().length;
    $('#hFuelFavBtn').hidden = !pos || !stations().length;
    $('#hFuelNav').hidden = !show;
    $('#hFuelNB').hidden = !show; $('#hFuelSave').hidden = !show; $('#hFuelNear').querySelector('.hfl').hidden = !show;
    list.innerHTML = '';
    if (!stations().length) {
      $('#hFuelPos').textContent = liveBusy ? '내 주변 주유소 가격을 받는 중이에요…' : (API && pos && liveFail ? '주변 주유소 가격을 못 받았어요. 인터넷을 확인하고 다시 눌러 주세요.' : (API ? '내 위치를 알려 주면 주변 주유소 가격을 받아 와요.' : '주변 주유소 자료를 아직 못 받았어요. 아래 평균 시세나 오피넷을 이용해 주세요.'));
      $('#hFuelLoc').hidden = !API || !!(pos && !liveFail); return;
    }
    $('#hFuelLoc').hidden = false;
    if (!pos) return;
    if (!show) {
      list.innerHTML = '<p class="hfn">' + (favOnly && n && n.covered ? '★로 표시한 주유소가 도로 기준 ' + rad + 'km 안에 없어요. 위 버튼을 눌러 전체 목록으로 돌아가서, 내 카드가 되는 주유소의 ☆를 눌러 표시해 보세요.' : n && !n.covered ? '이 지역은 아직 주유소 자료가 없어요. 오피넷에서 찾아보세요.' : '도로 기준 ' + rad + 'km 안에 ' + typeName(tab) + ' 주유소가 없어요. 거리를 넓혀 보세요.') + '</p>';
      return;
    }
    const best = n.best;
    $('#hFuelNB').innerHTML = '<small>가장 싼 곳 · ' + esc(typeName(tab)) + '</small><b>' + won(best.p) + '<u>원/L</u></b><em>' + esc(best.s.n || '주유소') + ' · ' + (best.straight ? '직선 ' : '도로 ') + km1(best.dd) + mins(best.mm) + (n.within.length > 1 && n.avg - best.p >= 1 ? ' · 평균보다 ' + won(n.avg - best.p) + '원 싸요' : '') + '</em>';
    if (!$('#hFuelL').value) $('#hFuelL').value = lsGet(LK);
    saveCalc(n);
    list.innerHTML = '<h3 class="hfh">' + rad + 'km 이내 · ' + (favOnly ? '★ 내 카드 되는 곳 · ' : '') + (sort === 'near' ? '가까운 순' : '싼 순') + ' (' + n.within.length + '곳)' + (n.waiting ? ' · 도로 거리 계산 중…' : '') + '</h3>' + n.list.slice(0, 12).map((x, i) =>
      '<div class="hnw"><button type="button" class="hstar' + (fav[x.s.id] ? ' on' : '') + '" data-star="' + esc(x.s.id) + '" aria-pressed="' + !!fav[x.s.id] + '" aria-label="' + esc(x.s.n || '주유소') + ' 내 카드 되는 곳 표시">' + (fav[x.s.id] ? '★' : '☆') + '</button>' +
      '<button type="button" class="hns' + (i === 0 && sort === 'cheap' ? ' top' : '') + '" data-go="' + i + '"><span class="hfk">' + (i + 1) + '</span>' +
      '<span class="hnm"><b>' + esc(x.s.n || '주유소') + '</b><small>' + esc(x.s.b || '') + (x.s.b ? ' · ' : '') + (x.straight ? '직선 ' : '도로 ') + km1(x.dd) + mins(x.mm) + '</small></span>' +
      '<span class="hfp">' + won(x.p) + '</span><span class="hgo">길찾기</span></button></div>').join('');
  }
  function saveCalc(n) {
    n = n || near();
    const out = $('#hFuelSave');
    if (!n || !n.best) { out.textContent = ''; return; }
    const L = parseFloat($('#hFuelL').value) || 0;
    if (L > 0 && n.within.length > 1 && n.avg - n.best.p >= 1) out.innerHTML = L + 'L 넣으면 이 주변 평균보다 약 <b>' + won((n.avg - n.best.p) * L) + '원</b> 아껴요 <small>(가는 길 기름값은 빼고 계산)</small>';
    else if (L > 0) out.innerHTML = L + 'L ≈ <b>' + won(n.best.p * L) + '원</b>';
    else out.textContent = '넣을 양을 적으면 얼마 아끼는지 보여 줘요';
  }
  function avgBody() {
    const rs = regions(), p = price(tab), nat = national(tab);
    let big = '자료가 없어요';
    if (p) {
      const diff = (tab !== 'lpg' && region && nat && p.scope !== '전국') ? p.p - nat : null;
      big = '<small>' + esc(p.scope) + ' ' + esc(typeName(tab)) + ' 평균</small><b>' + won(p.p) + '<u>원/L</u></b>' +
        (diff != null ? '<em class="' + (diff > 0.5 ? 'up' : diff < -0.5 ? 'dn' : '') + '">전국 평균보다 ' + (Math.abs(diff) < 0.5 ? '같아요' : won(Math.abs(diff)) + '원 ' + (diff > 0 ? '비싸요' : '싸요')) + '</em>' : '');
    }
    $('#hFuelBig').innerHTML = big;
    const sel = $('#hFuelSel');
    sel.innerHTML = '<option value="">전국 평균</option>' + rs.map(r => '<option value="' + esc(r.id) + '">' + esc(r.name) + '</option>').join('');
    sel.value = region && regionRow(region) ? region : '';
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
  }
  function body() {
    $('#hFuelTabs').innerHTML = TYPES.map(t => '<button type="button" role="tab" data-ft="' + t[0] + '" aria-selected="' + (t[0] === tab) + '">' + t[1] + '</button>').join('');
    nearBody(); avgBody();
    const bits = [];
    if (stations().length) bits.push('주유소 가격은 주유소가 오피넷에 올린 값이에요. 거리는 도로 기준이에요' + (roadFail ? '(도로 거리를 못 받아 직선거리로 보여요).' : '(무료 지도 서비스 계산이라 조금 다를 수 있어요).') + (tab === 'lpg' ? ' LPG는 LPG를 파는 주유소만 나와요.' : ''));
    bits.push('평균 시세는 오피넷 기준이에요.');
    const u = (D.st && D.st.updated) || stamp();
    $('#hFuelNote').textContent = bits.join(' ') + (u ? ' (' + short(u) + ' 기준' + (!online ? ' · 인터넷이 없어 저장된 가격' : '') + ')' : '');
  }
  /* 유류비 간단 계산 — 거리와 연비를 적으면 고른 유종·지역 평균가로 어림한다 */
  function calc() {
    const p = price(tab), km = parseFloat($('#hFuelKm').value), eff = parseFloat($('#hFuelEff').value), out = $('#hFuelOut');
    if (!p) { out.textContent = ''; return; }
    if (km > 0 && eff > 0) out.innerHTML = '약 <b>' + won(km / eff * p.p) + '원</b> <small>(' + (km / eff).toFixed(1) + 'L)</small>';
    else out.textContent = '거리와 연비를 적으면 어림 유류비가 나와요';
  }
  function paint() { summary(); if (open) body(); live(); ensureRoad(); }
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

  /* ── 위치 ── */
  function locate() {
    if (busy) return;
    if (!navigator.geolocation) { posErr = 'none'; paint(); return; }
    busy = true; posErr = ''; paint();
    navigator.geolocation.getCurrentPosition(p => {
      busy = false; posErr = ''; perm = true;
      pos = { la: p.coords.latitude, lo: p.coords.longitude, at: Date.now(), live: true }; roadFail = false; liveFail = false; road = {}; roadAt = '';
      lsSet(PK, JSON.stringify({ la: pos.la, lo: pos.lo, at: pos.at }));
      paint();
    }, e => {
      busy = false; posErr = e && e.code === 1 ? 'denied' : 'fail'; paint();
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  }
  function find() { setOpen(true); locate(); }

  /* ── 받아 오기 ── */
  function get(name) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
    return fetch(BASE + name, { signal: ctl.signal, cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }).finally(() => clearTimeout(t));
  }
  const goodStations = v => v && Array.isArray(v.stations) && v.stations.some(s => s && isFinite(s.la) && isFinite(s.lo));
  function load() {
    lastTry = Date.now(); loading = true; paint();
    Promise.allSettled([get('fuel.json'), get('fuel-regions.json'), API ? Promise.reject(0) : get('stations.json')]).then(([f, r, s]) => {
      let ok = false;
      if (f.status === 'fulfilled' && f.value && Array.isArray(f.value.grades) && f.value.grades.some(g => num(g && g.price))) { D.f = f.value; ok = true; }
      if (r.status === 'fulfilled' && r.value && Array.isArray(r.value.regions) && r.value.regions.length) { D.r = r.value; ok = true; }
      if (s.status === 'fulfilled' && goodStations(s.value)) {
        D.st = s.value; ok = true;
        const txt = JSON.stringify(D.st);
        if (txt.length < 900000) lsSet(SK, txt);                // 너무 크면 저장은 건너뜀
      }
      online = ok;
      if (ok) { D.at = Date.now(); lsSet(CK, JSON.stringify({ f: D.f, r: D.r, at: D.at })); }
      if (region && !regionRow(region) && regions().length) region = '';
      loading = false; paint();
    });
  }

  /* ── 이벤트 ── */
  $('#hFuelBtn').addEventListener('click', () => setOpen(!open));
  $('#hFuelFind').addEventListener('click', find);
  $('#hFuelLoc').addEventListener('click', locate);
  $('#hFuelFavBtn').addEventListener('click', () => { favOnly = !favOnly; lsSet(FK + 'On', favOnly ? '1' : ''); paint(); });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-ft]');
    if (t) { tab = t.dataset.ft; lsSet(TK, tab); paint(); return; }
    const sb = e.target.closest('[data-star]');
    if (sb) { const id = sb.dataset.star; if (fav[id]) delete fav[id]; else fav[id] = 1; lsSet(FK, JSON.stringify(fav)); paint(); return; }
    const d = e.target.closest('[data-rad]');
    if (d) { rad = +d.dataset.rad; lsSet(DK, String(rad)); paint(); return; }
    const so = e.target.closest('[data-sort]');
    if (so) { sort = so.dataset.sort === 'near' ? 'near' : 'cheap'; lsSet(SOK, sort); paint(); return; }
    const v = e.target.closest('[data-nav]');
    if (v) { nav = v.dataset.nav; lsSet(NK, nav); nearBody(); return; }
    const g = e.target.closest('[data-go]');
    if (g) { const n = near(), x = n && n.list[+g.dataset.go]; if (x) go(x.s); return; }
    const r = e.target.closest('[data-fr]');
    if (r) { region = region === r.dataset.fr ? '' : r.dataset.fr; lsSet(RK, region); paint(); }
  });
  $('#hFuelSel').addEventListener('change', e => { region = e.target.value; lsSet(RK, region); paint(); });
  $('#hFuelKm').addEventListener('input', calc);
  $('#hFuelEff').addEventListener('input', e => { lsSet(EK, e.target.value.replace(/[^\d.]/g, '')); calc(); });
  $('#hFuelL').addEventListener('input', e => { lsSet(LK, e.target.value.replace(/[^\d.]/g, '')); saveCalc(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (Date.now() - lastTry > 20 * 60000) load();
    if (perm && (!pos || Date.now() - pos.at > 10 * 60000)) locate();
  });
  window.addEventListener('online', () => { if (Date.now() - lastTry > 30000) load(); });

  /* 처음엔 저장해 둔 값을 바로 보여 주고, 이어서 새로 받는다. 위치는 이미 허용돼 있을 때만 알아서 잡는다 */
  root.hidden = false;
  loading = !(D.f || D.r || D.st);
  summary();
  load();
  try {
    if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: 'geolocation' }).then(s => { if (s.state === 'granted') { perm = true; locate(); } }, () => {});
  } catch (e) {}
  window.TowFuel = { reload: load, price, locate, near: () => { const n = near(); return n && { n: n.within.length, best: n.best && { name: n.best.s.n, p: n.best.p, d: n.best.d } }; }, state: () => ({ tab, region, rad, nav, sort, open, online, pos: !!pos }) };
})();
