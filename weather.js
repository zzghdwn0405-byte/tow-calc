/* 홈 「날씨 · 기상특보」 카드 — 내 위치의 지금 날씨와, 지금 발효 중인 기상특보(호우·대설·강풍·태풍·폭염 등)를 보여 준다.
   자료: 기상청(공공데이터포털). 인증키는 앱에 없고 중계기(Cloudflare Worker, tools/kma_worker.js)에만 있다.
   · brand.js 의 weatherApi 에 중계기 주소를 넣으면 켜진다. weather:false 면 카드를 숨긴다.
   · 위치는 버튼을 누를 때만 묻는다(이미 허용돼 있으면 열 때 자동으로 한 번 갱신). 마지막 결과는 이 폰에만 저장한다.
   · 특보를 못 불러왔을 때 「특보 없음」이라고 하지 않는다. 모르면 모른다고 말한다.
   · 요금표(fee.js)에 「기상특보 할증 30% — 호우·대설·태풍·폭염경보 발효」가 있어, 그 경보가 떠 있으면 계산기의 할증 체크를 바로 켤 수 있게 한다. */
(function () {
  'use strict';
  const B = window.TC_BRAND || {};
  const $ = s => document.querySelector(s);
  const card = $('#hWx');
  if (!card || B.weather === false) return;
  card.hidden = false;

  const API = String(B.weatherApi || '').replace(/\/+$/, '');
  const CK = 'tc.wx', PK = 'tc.wxPos';
  const ELIG = { 호우: 1, 대설: 1, 태풍: 1, 폭염: 1 };      // 요금표 「기상특보」 할증 대상(경보)
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const jget = k => { try { return JSON.parse(lsGet(k)); } catch (e) { return null; } };
  const ago = at => { const m = Math.max(0, Math.round((Date.now() - at) / 60000)); return m < 2 ? '방금' : m < 60 ? m + '분 전' : Math.round(m / 60) + '시간 전'; };

  let saved = jget(CK);                 // { at, lat, lon, d }
  if (!saved || !saved.d) saved = null;
  let open = false, busy = false, err = '', perm = false;

  function warnInfo(d) {                // null = 특보를 확인 못 함 / [] = 없음 / [..] = 발효 중
    return d && d.warn && d.warn.ok && Array.isArray(d.warn.list) ? d.warn.list : null;
  }
  const nowLine = n => !n ? '' : [n.temp != null ? Math.round(n.temp) + '℃' : '', n.ptyText || n.skyText || ''].filter(Boolean).join(' ');
  const areaText = d => { const a = d && d.warn && d.warn.area; return a && a.length ? a.map(x => x.replace(/특별자치도|특별자치시|특별시|광역시/, '')).join('·') : ''; };

  const sidoText = d => { const a = d && d.warn && d.warn.area; return a && a.length ? a.map(x => x.split(' ')[0].replace(/특별자치도|특별자치시|특별시|광역시/, '')).join('·') : '이'; };

  function summary() {
    const t = $('#hWxT'), s = $('#hWxS');
    card.classList.remove('warn', 'adv');
    if (!API) { t.textContent = '날씨 · 기상특보'; s.textContent = '중계기 연결 전이에요. 아래에서 기상청 누리집으로 확인하세요'; return; }
    if (!saved) { t.textContent = '날씨 · 기상특보'; s.textContent = busy ? '불러오는 중…' : '눌러서 내 위치 날씨와 특보를 확인해요'; return; }
    const d = saved.d, w = warnInfo(d), age = ago(saved.at), old = Date.now() - saved.at > 3 * 3600e3;
    const line = [areaText(d), nowLine(d.now), age + ' 기준'].filter(Boolean).join(' · ');
    if (w === null) { t.textContent = '특보를 확인하지 못했어요'; s.textContent = [nowLine(d.now), '기상청에서 직접 확인하세요'].filter(Boolean).join(' · '); return; }
    if (w.length) {
      card.classList.add('warn'); if (!w.some(x => x.level === '경보')) card.classList.add('adv');
      t.textContent = '⚠ ' + w.map(x => x.kind + x.level).join(' · ');
      if (w.some(x => x.level === '경보' && ELIG[x.kind])) { const p = document.createElement('span'); p.className = 'hwpill'; p.textContent = '할증 30% 대상'; t.appendChild(p); }
    } else t.textContent = '발효 중인 특보 없음' + (d.now && d.now.temp != null ? ' · ' + nowLine(d.now) : '');
    s.textContent = (old ? '오래된 자료 · ' : '') + line;
  }

  function body() {
    $('#hWxPos').textContent = err || (saved ? '마지막 위치 기준 · ' + ago(saved.at) : '');
    const btn = $('#hWxLoc'); btn.disabled = busy || !API; btn.textContent = busy ? '불러오는 중…' : saved ? '다시 불러오기' : '내 위치 날씨·특보 보기';
    const W = $('#hWxWarn'), N = $('#hWxNow'), NT = $('#hWxNote');
    W.innerHTML = ''; N.innerHTML = ''; NT.textContent = '';
    if (!saved) { NT.textContent = API ? '위치는 버튼을 누를 때만 읽고, 이 폰에만 저장해요.' : ''; return; }
    const d = saved.d, w = warnInfo(d), n = d.now;
    if (w === null) W.innerHTML = '<p class="hwok unk">기상특보를 불러오지 못했어요. 「특보 없음」이라는 뜻이 아니니, 아래 기상청 링크로 꼭 확인하세요.</p>';
    else if (!w.length) W.innerHTML = '<p class="hwok">' + esc(areaText(d) || '이 지역') + ' · 지금 발효 중인 기상특보가 없어요.' + (d.warn.guess ? ' (가까운 시·도 기준으로 어림한 지역이에요)' : '') + '</p>';
    else {
      W.innerHTML = w.map(x => '<div class="hww' + (x.level === '경보' ? '' : ' adv') + '"><b>' + esc(x.kind + x.level) + '</b><span>' +
        (x.hit === 'exact' ? '내 지역(' + esc(areaText(d)) + ')이 포함돼요' : esc(sidoText(d)) + ' 일부 지역에 발효 중이에요. 내 지역이 들어가는지 아래 구역을 확인하세요') +
        '</span><small>' + esc(x.areas) + '</small></div>').join('');
      const el = w.filter(x => x.level === '경보' && ELIG[x.kind]);
      if (el.length) W.innerHTML += '<div class="hwsur"><p><b>' + esc(el.map(x => x.kind + x.level).join('·')) + '</b> — 요금표에 「기상특보 할증 30%」(호우·대설·태풍·폭염 경보 발효 시)가 있어요. 현장이 해당 구역인지 확인하고 적용하세요.</p><button type="button" id="hWxSur">계산기에 기상특보 할증 체크하기</button></div>';
      else if (w.some(x => x.level === '주의보')) W.innerHTML += '<p class="hwnote">요금표의 기상특보 할증은 경보 발효 기준이에요. 주의보는 대상이 아닙니다.</p>';
    }
    if (n) {
      const cells = [['기온', n.temp != null ? Math.round(n.temp) + '℃' : '-'], ['하늘', n.ptyText || n.skyText || '-'], ['바람', n.wind != null ? n.wind + ' m/s' : '-'], ['습도', n.hum != null ? n.hum + '%' : '-']];
      if (n.rain1h && n.rain1h !== '0' && n.rain1h !== '강수없음') cells.push(['1시간 강수', /mm/.test(n.rain1h) ? n.rain1h : n.rain1h + 'mm']);
      N.innerHTML = cells.map(c => '<div><small>' + c[0] + '</small><b>' + esc(c[1]) + '</b></div>').join('') + (n.soon ? '<div class="wide"><small>곧 날씨가 바뀔 수 있어요</small><b>' + esc(n.soon.at) + ' 무렵부터 ' + esc(n.soon.text) + ' 예보</b></div>' : '');
    }
    NT.textContent = '기상청 초단기실황·예보와 기상특보를 그대로 가져온 참고 자료예요. 현장 판단이 먼저예요.';
  }
  const paint = () => { summary(); body(); card.classList.toggle('open', open); $('#hWxBody').hidden = !open; $('#hWxBtn').setAttribute('aria-expanded', open ? 'true' : 'false'); };

  async function areaHint(lat, lon) {   // 카카오 지도 키가 있는 앱이면 「전남 목포시」 같은 지역 이름도 같이 보내 특보를 더 정확히 고른다
    try {
      if (!(window.TowGeo && TowGeo.enabled && TowGeo.enabled())) return '';
      const r = await Promise.race([TowGeo.reverse(lat, lon), new Promise((_, rej) => setTimeout(rej, 4000))]);
      return String((r && (r.jibun || r.addr)) || '').split(/\s+/).slice(0, 2).join(' ');
    } catch (e) { return ''; }
  }
  async function fetchWx(lat, lon) {
    const area = await areaHint(lat, lon);
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 14000);
    try {
      const r = await fetch(API + '/weather?lat=' + lat.toFixed(4) + '&lon=' + lon.toFixed(4) + (area ? '&area=' + encodeURIComponent(area) : ''), { signal: ac.signal, cache: 'no-store' });
      if (!r.ok) throw new Error('http ' + r.status);
      const d = await r.json(); if (!d || (!d.now && !(d.warn && d.warn.ok))) throw new Error('empty');
      saved = { at: Date.now(), lat, lon, d }; lsSet(CK, JSON.stringify(saved)); err = '';
    } finally { clearTimeout(to); }
  }
  function locate(auto) {
    if (busy || !API) return;
    if (!navigator.geolocation) { err = '이 폰에서는 위치를 읽을 수 없어요.'; paint(); return; }
    busy = true; err = ''; paint();
    navigator.geolocation.getCurrentPosition(async p => {
      lsSet(PK, JSON.stringify({ la: p.coords.latitude, lo: p.coords.longitude, at: Date.now() }));
      try { await fetchWx(p.coords.latitude, p.coords.longitude); }
      catch (e) { err = navigator.onLine === false ? '인터넷이 안 돼서 날씨를 못 받았어요.' + (saved ? ' 마지막 자료를 보여드려요.' : '') : '날씨 자료를 못 받았어요. 잠시 뒤 다시 눌러 보세요.' + (saved ? ' (마지막 자료를 보여드려요)' : ''); }
      busy = false; paint();
    }, e => {
      busy = false;
      err = auto ? '' : e && e.code === 1 ? '위치 허용이 꺼져 있어요. 폰 설정에서 이 앱의 위치를 허용해 주세요.' : '위치를 못 찾았어요. 하늘이 트인 곳에서 다시 눌러 보세요.';
      paint();
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: auto ? 2 * 60000 : 0 });
  }

  $('#hWxBtn').addEventListener('click', () => {
    open = !open; paint();
    if (open && API && !busy && (!saved || Date.now() - saved.at > 10 * 60000) && perm) locate(true);
  });
  $('#hWxLoc').addEventListener('click', () => locate(false));
  card.addEventListener('click', e => {
    if (!e.target.closest('#hWxSur')) return;
    const calc = $('#hCalc'); if (calc) calc.click();
    setTimeout(() => {
      const cb = document.querySelector('#form input[data-t="s:weather"]');
      if (cb) { if (!cb.checked) { cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); } if (window.TowApp && TowApp.toast) TowApp.toast('기상특보 할증 30%를 체크했어요'); }
    }, 150);
  });

  if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: 'geolocation' }).then(s => {
    perm = s.state === 'granted';
    if (perm && API && (!saved || Date.now() - saved.at > 10 * 60000)) locate(true);   // 이미 허용된 폰은 홈을 열 때 한 번 갱신
  }, () => {});
  window.addEventListener('online', () => { if (perm && API && saved && Date.now() - saved.at > 10 * 60000) locate(true); });
  setInterval(() => { if (!busy && saved) summary(); }, 60000);
  /* 계산서·영수증에 적을 「기상특보 할증 근거」 — 3시간 안에 받은 자료에 요금표 할증 대상 경보(호우·대설·태풍·폭염)가 있을 때만 만든다.
     구역은 기상청이 적은 특보 구역을 그대로 옮기고, 발표시각(tmFc)이 있으면 같이 적는다. */
  const fmtAt = v => { const m = String(v || '').match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/); return m ? m[1] + '.' + m[2] + '.' + m[3] + '. ' + m[4] + ':' + m[5] : String(v || ''); };
  function basis() {
    if (!saved || Date.now() - saved.at > 3 * 3600e3) return '';
    const w = warnInfo(saved.d); if (!w) return '';
    let el = w.filter(x => x.level === '경보' && ELIG[x.kind]);
    const ex = el.filter(x => x.hit === 'exact'); if (ex.length) el = ex;
    return el.map(x => [x.kind + x.level, x.areas ? '구역 ' + String(x.areas).slice(0, 70) : '', (x.tmFc || x.at) ? '기상청 ' + fmtAt(x.tmFc || x.at) + ' 발표' : '기상청'].filter(Boolean).join(' · ')).join(' / ').slice(0, 160);
  }
  window.TowWx = { basis, state: () => ({ open, busy, err, saved: !!saved }), reload: () => locate(false) };
  paint();
})();
