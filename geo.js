/* 내 위치로 견인지 채우기 — 폰의 위치(GPS)를 읽어 도로명 주소로 바꿔 입력칸에 넣는다.
   주소 변환은 OpenStreetMap Nominatim(무료 공개 서버)에 좌표를 보내서 한다. 버튼을 누를 때 한 번만 보내고 저장하지 않는다.
   공개 서버는 앱 전체 합계 초당 1건 이하·출처 표시를 요구한다(operations.osmfoundation.org/policies/nominatim).
   사용자가 많아지면 상용 주소 변환 서비스로 바꾸거나 brand.js 의 geo 를 'off' 로 끈다. */
(function () {
  'use strict';
  const B = window.TC_BRAND || {};
  const on = () => B.geo !== 'off';
  const $ = s => document.querySelector(s);
  const toast = m => { if (window.TowApp) TowApp.toast(m); };
  let busy = false, last = 0, cache = null;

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
  async function reverse(lat, lon) {
    const key = lat.toFixed(4) + ',' + lon.toFixed(4);
    if (cache && cache.key === key && Date.now() - cache.at < 60000) return cache.addr;
    const wait = 1500 - (Date.now() - last); if (wait > 0) await new Promise(r => setTimeout(r, wait));
    last = Date.now();
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=ko&lat=' + lat + '&lon=' + lon, { signal: ctl.signal });
      if (!r.ok) throw new Error('http ' + r.status);
      const j = await r.json();
      const addr = compose(j && j.address);
      cache = { key, at: Date.now(), addr };
      return addr;
    } finally { clearTimeout(t); }
  }

  function setValue(id, v) {
    const inp = document.getElementById(id); if (!inp) return false;
    inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true }));   // 입력칸이 알아서 저장·미리보기를 갱신한다
    return true;
  }

  const LOW = 300;   // 오차가 이보다 크면 주소를 넣지 않는다(엉뚱한 주소가 서류에 들어가는 걸 막음)
  const mapUrl = (lat, lon) => 'https://maps.google.com/?q=' + lat + ',' + lon;
  async function fromHere(btn) {
    if (busy) return;
    busy = true; const label = btn.textContent; btn.disabled = true; btn.textContent = '위치 찾는 중…';
    try {
      let c;
      try { c = await position(acc => { btn.textContent = '위치 찾는 중… 오차 ' + Math.round(acc) + 'm'; }); }
      catch (e) {
        toast(e && e.code === 1 ? '위치 권한이 꺼져 있어요. 폰 설정에서 이 앱(브라우저)의 위치를 「정확한 위치」로 허용해 주세요' : '위치를 못 찾았어요. 하늘이 트인 곳에서 다시 눌러 주세요');
        return;
      }
      const acc = Math.round(c.accuracy);
      if (c.accuracy > LOW) { toast('위치 정확도가 낮아요(오차 약 ' + acc + 'm). 하늘이 트인 곳에서 잠시 후 다시 눌러 주세요'); return; }
      let addr = '';
      try { addr = await reverse(c.latitude, c.longitude); } catch (e) { addr = ''; }
      if (!addr) { toast('주소를 못 찾았어요. 인터넷을 확인하거나 직접 적어 주세요'); return; }
      setValue(btn.dataset.for, addr);
      const row = btn.closest('.geor'), m = row && row.querySelector('[data-geo="map"]');
      if (m) { m.hidden = false; m.dataset.url = mapUrl(c.latitude, c.longitude); }
      toast('근처 주소를 넣었어요 (오차 약 ' + acc + 'm)' + (c.accuracy > 100 ? ' — 정확도가 낮으니 꼭 확인하세요' : ' — 맞는지 확인하세요'));
    } finally { busy = false; btn.textContent = label; btn.disabled = false; }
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
      '<button type="button" class="geob" data-geo="map" data-for="' + id + '" hidden>지도로 확인</button>' + co + '</div>';
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-geo]'); if (!b) return;
    if (b.dataset.geo === 'loc') fromHere(b);
    else if (b.dataset.geo === 'map') { if (b.dataset.url) window.open(b.dataset.url, '_blank', 'noopener'); }
    else company(b);
  });

  window.TowGeo = { chips, compose, enabled: on };
})();
