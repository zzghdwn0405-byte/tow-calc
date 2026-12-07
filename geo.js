/* 내 위치로 견인지 채우기 — 폰의 위치(GPS)를 읽어 도로명 주소로 바꿔 입력칸에 넣는다.
   geo:'kr'  = 카카오 지도 JavaScript SDK(services.Geocoder.coord2Address)로 좌표를 도로명·지번 주소로 바꾼다.
               키는 콘솔에 사이트 도메인을 등록한 공개용 JavaScript 키만 쓴다.
               ① brand.js 의 kakaoKey 에 적어 두거나(직원용 앱·단일 도메인) ② brand.js 에 geoKeyInput:true 이고 kakaoKey 가 비어 있으면
               앱의 「회사 정보」에서 사용자가 자기 키를 적는다(구매자별 키 — 판매본). 키가 없으면 geo:'kr' 이어도 버튼을 아예 보이지 않는다.
               버튼을 누를 때 한 번만 보내고 좌표를 저장하지 않는다.
   geo:'osm' = OpenStreetMap Nominatim(무료 공개 서버). 공개 서버는 앱 전체 합계 초당 1건 이하·출처 표시를 요구한다.
   geo:'off' = 위치를 읽지 않는다(기본값). */
(function () {
  'use strict';
  const B = window.TC_BRAND || {};
  const KEYSTORE = 'tc.kakaoKey';
  const storedKey = () => { try { return (localStorage.getItem(KEYSTORE) || '').trim(); } catch (e) { return ''; } };
  const key = () => String(B.kakaoKey || '').trim() || (B.geoKeyInput ? storedKey() : '');   // 사용자가 직접 넣는 키는 geoKeyInput:true 인 판매본에서만
  const mode = () => B.geo === 'kr' ? (key() ? 'kr' : 'off') : (B.geo === 'osm' ? 'osm' : 'off');
  const on = () => mode() !== 'off';
  const $ = s => document.querySelector(s);
  const toast = m => { if (window.TowApp) TowApp.toast(m); };
  let busy = false, busyId = '', last = 0, cache = null;

  /* OSM 주소 항목 → 한국식 도로명주소: 시도 시군구 도로명 번지 (법정동) */
  function compose(a) {
    if (!a) return '';
    const top = a.province || '';                       // 경기도 / (특별시·광역시는 city 가 시도)
    const parts = [];
    if (top) parts.push(top);
    if (a.city) parts.push(a.city);
    const gu = a.borough || a.city_district || a.county || a.town || '';
    if (gu && gu !== a.city) parts.push(gu);
    const dong = a.quarter || a.suburb || a.village || a.hamlet || a.neighbourhood || '';
    const road = a.road ? a.road + (a.house_number ? ' ' + a.house_number : '') : '';
    if (road) { parts.push(road); if (dong) parts.push('(' + dong + ')'); }
    else if (dong) parts.push(dong);
    const out = parts.filter((v, i) => v && parts.indexOf(v) === i).join(' ').replace(/\s+\(/, ' (').trim();
    return out.length >= 4 ? out : '';
  }

  /* 카카오 좌표→주소 결과 → "도로명주소 (법정동)" 또는 "지번주소".
     도로명 주소가 없으면(리 단위 등) 지번주소를 그대로 쓴다. 법정동은 도로명/지번 양쪽의 region_3depth_name. */
  function composeKr(addr, road) {
    addr = addr || {}; road = road || {};
    const jibun = String(addr.address_name || '').trim();
    const roadName = String(road.address_name || '').trim();
    const dong = String(road.region_3depth_name || addr.region_3depth_name || '').trim();
    if (roadName) return roadName + (dong && roadName.indexOf(dong) < 0 ? ' (' + dong + ')' : '');
    return jibun;
  }

  /* 위치는 한 번 읽고 끝내지 않고 최대 12초 동안 계속 받아서 가장 정확한 값을 쓴다.
     (처음 값은 기지국·와이파이로 잡은 부정확한 위치일 때가 많다. 오차가 30m 이하가 되면 바로 끝낸다.) */
  function position(onTick) {
    return new Promise((res, rej) => {
      if (!navigator.geolocation) { rej({ code: 0 }); return; }
      let best = null, done = false, id = null, timer = 0;
      const stop = () => { clearTimeout(timer); if (id != null) { try { navigator.geolocation.clearWatch(id); } catch (e) {} } };
      const finish = () => { if (done) return; done = true; stop(); if (best) res(best); else rej({ code: 3 }); };
      id = navigator.geolocation.watchPosition(p => {
        if (done) return;
        const c = p.coords;
        if (!best || c.accuracy < best.accuracy) best = { latitude: c.latitude, longitude: c.longitude, accuracy: c.accuracy };
        if (onTick) onTick(best.accuracy);
        if (best.accuracy <= 30) finish();
      }, e => { if (!done && e && e.code === 1) { done = true; stop(); rej(e); } },   // 권한 거부는 바로 끝, 그 밖의 오류는 시간 안에 다시 잡히길 기다린다
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
      timer = setTimeout(finish, 12000);
    });
  }

  /* 카카오 지도 SDK 는 필요할 때 한 번만 불러온다(services 라이브러리만). 지도 화면은 만들지 않는다. */
  let sdk = null;
  function geocoder() {
    if (sdk) return sdk;
    sdk = new Promise((res, rej) => {
      const k = key();
      if (!k) { rej(new Error('no-key')); return; }
      const ready = () => {
        try {
          if (!window.kakao || !kakao.maps || !kakao.maps.services) throw new Error('sdk');
          res(new kakao.maps.services.Geocoder());
        } catch (e) { rej(e); }
      };
      if (window.kakao && window.kakao.maps && window.kakao.maps.services) { ready(); return; }
      const s = document.createElement('script');
      let done = false;
      const fail = () => { if (done) return; done = true; sdk = null; rej(new Error('sdk-load')); };
      s.async = true;
      s.src = 'https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&libraries=services&appkey=' + encodeURIComponent(k);
      s.onload = () => { if (done) return; done = true; try { kakao.maps.load(ready); } catch (e) { sdk = null; rej(e); } };
      s.onerror = fail;
      setTimeout(() => { if (!done) fail(); }, 12000);
      document.head.appendChild(s);
    }).catch(e => { sdk = null; throw e; });   // 실패하면 다음 눌림에서 다시 시도한다
    return sdk;
  }
  function krReverse(lat, lon) {
    return geocoder().then(g => new Promise((res, rej) => {
      g.coord2Address(Number(lon), Number(lat), (result, status) => {
        if (status !== kakao.maps.services.Status.OK || !result || !result.length) { rej(new Error('none')); return; }
        const r = result[0] || {};
        const text = composeKr(r.address, r.road_address);
        if (!text) { rej(new Error('empty')); return; }
        res({ addr: text, jibun: (r.address && r.address.address_name) || '' });
      });
    }));
  }
  async function reverse(lat, lon) {
    const key = lat.toFixed(4) + ',' + lon.toFixed(4);
    if (cache && cache.key === key && Date.now() - cache.at < 60000) return cache.addr;
    let out;
    if (mode() === 'kr') out = await krReverse(lat, lon);
    else {
      const wait = 1500 - (Date.now() - last); if (wait > 0) await new Promise(r => setTimeout(r, wait));
      last = Date.now();
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
      try {
        const r = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=ko&lat=' + lat + '&lon=' + lon, { signal: ctl.signal });
        if (!r.ok) throw new Error('http ' + r.status);
        const j = await r.json();
        out = { addr: compose(j && j.address), jibun: '' };
      } finally { clearTimeout(t); }
    }
    cache = { key, at: Date.now(), addr: out };
    return out;
  }

  function setValue(id, v) {
    const inp = document.getElementById(id); if (!inp) return false;
    inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true }));   // 입력칸이 알아서 저장·미리보기를 갱신한다
    return true;
  }

  /* 입력칸 아래 안내 — 좌표·오차·지도 링크를 눈으로 확인하라고 화면에만 보여 준다(서류 출력물에는 안 들어간다). */
  function info(id, html) {
    const el = document.querySelector('[data-geo-info="' + id + '"]'); if (!el) return;
    if (!html) { el.hidden = true; el.textContent = ''; return; }
    el.innerHTML = html; el.hidden = false;
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function infoHtml(c, r) {
    const lat = Number(c.latitude).toFixed(6), lon = Number(c.longitude).toFixed(6);
    const acc = Math.round(c.accuracy);
    const url = 'https://maps.google.com/?q=' + c.latitude + ',' + c.longitude;
    const jibun = (r && r.jibun && r.jibun !== r.addr) ? '<br>지번 ' + esc(r.jibun) : '';
    return '좌표 ' + lat + ', ' + lon + ' · 오차 약 ' + acc + 'm · <a href="' + url + '" target="_blank" rel="noopener">지도로 확인</a>' + jibun;
  }

  const LOW = 50;   // 오차가 이보다 크면 주소를 넣지 않는다(엉뚱한 주소가 서류에 들어가는 걸 막음)
  const mapUrl = (lat, lon) => 'https://maps.google.com/?q=' + lat + ',' + lon;
  async function fromHere(btn) {
    if (busy) return;
    const id = btn.dataset.for;
    busy = true; busyId = id; const label = btn.textContent; btn.disabled = true; btn.textContent = '위치 찾는 중…';
    info(id, '');   // 지난번 안내는 지운다(이번 위치로 새로 채운다)
    try {
      let c;
      try { c = await position(acc => { btn.textContent = '위치 찾는 중… 오차 ' + Math.round(acc) + 'm'; }); }
      catch (e) {
        toast(e && e.code === 1 ? '위치 권한이 꺼져 있어요. 폰 설정에서 이 앱(브라우저)의 위치를 「정확한 위치」로 허용해 주세요' : '위치를 못 찾았어요. 하늘이 트인 곳에서 다시 눌러 주세요');
        return;
      }
      const acc = Math.round(c.accuracy);
      if (c.accuracy > LOW) { info(id, ''); toast('위치 정확도가 낮아요(오차 약 ' + acc + 'm). 50m 안으로 잡힐 때 다시 눌러 주세요 — 주소는 넣지 않았어요'); return; }
      let r = null;
      try { r = await reverse(c.latitude, c.longitude); } catch (e) { r = null; }
      if (!r || !r.addr) {
        info(id, '');
        toast(mode() === 'kr'
          ? '주소를 못 찾았어요. 인터넷을 확인하거나(키·사이트 주소 등록 문제일 수도 있어요) 직접 적어 주세요'
          : '주소를 못 찾았어요. 인터넷을 확인하거나 직접 적어 주세요');
        return;
      }
      setValue(id, r.addr);
      const row = btn.closest('.geor'), m = row && row.querySelector('[data-geo="map"]');
      if (m) { m.hidden = false; m.dataset.url = mapUrl(c.latitude, c.longitude); }
      info(id, infoHtml(c, r));
      toast('근처 주소를 넣었어요 (오차 약 ' + acc + 'm)' + (c.accuracy > 35 ? ' — 정확도가 낮으니 꼭 확인하세요' : ' — 맞는지 확인하세요'));
    } finally { busy = false; busyId = ''; btn.textContent = label; btn.disabled = false; }
  }
  function company(btn) {
    const a = window.TowDoc && TowDoc.P && TowDoc.P.sAddr;
    if (!a) { toast('표준계산서의 「공급자」에 회사 주소를 먼저 적어 주세요'); return; }
    setValue(btn.dataset.for, a);
    toast('우리 회사 주소를 넣었어요');
  }

  /* 입력칸 아래에 붙는 버튼 줄(표준계산서·구난동의서가 입력칸을 그릴 때 부른다) */
  function chips(k, id) {
    if (k !== 'from' && k !== 'to') return '';
    const co = k === 'to' ? '<button type="button" class="geob" data-geo="co" data-for="' + id + '">우리 회사</button>' : '';   // 회사 주소는 직접 적어 둔 값이라 GPS 와 무관
    if (!on()) return co ? '<div class="geor">' + co + '</div>' : '';
    return '<div class="geor">' +
      '<button type="button" class="geob" data-geo="loc" data-for="' + id + '">내 위치로 채우기</button>' +
      '<button type="button" class="geob" data-geo="map" data-for="' + id + '" hidden>지도로 확인</button>' + co + '</div>' +
      '<div data-geo-info="' + id + '" hidden style="font-size:12.5px;line-height:1.65;color:#5b5f57;margin:-4px 0 10px;word-break:break-all"></div>';
  }
  /* 주소를 손으로 고치면 위에 보이던 좌표 안내는 더 이상 맞지 않으니 지운다 */
  document.addEventListener('input', e => {
    const t = e.target; if (t && t.id && t.id !== busyId) info(t.id, '');
  });
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-geo]'); if (!b) return;
    if (b.dataset.geo === 'loc') fromHere(b);
    else if (b.dataset.geo === 'map') { if (b.dataset.url) window.open(b.dataset.url, '_blank', 'noopener'); }
    else company(b);
  });

  window.TowGeo = { chips, compose, composeKr, reverse, enabled: on, mode, key, KEYSTORE };
})();
