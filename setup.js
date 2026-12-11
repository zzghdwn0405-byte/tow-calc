/* 회사 정보 설정(처음 실행 때 자동 + 홈의 「회사 정보」)과 앱 정보·유의사항.
   적은 내용은 표준계산서 「공급자」 칸에 들어가고 이 폰에만 저장된다. */
(function () {
  'use strict';
  const D = window.TowDoc, B = window.TC_BRAND || {};
  if (!D) return;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const KEY = 'tc.setup';
  const KKEY = 'tc.kakaoKey';   // 구매자가 직접 넣은 카카오 JavaScript 키(이 폰에만 저장)
  const storedKey = () => { try { return (localStorage.getItem(KKEY) || '').trim(); } catch (e) { return ''; } };
  const krOn = () => B.geo === 'kr' && !!(String(B.kakaoKey || '').trim() || (B.geoKeyInput && storedKey()));
  const needsKey = () => B.geo === 'kr' && !!B.geoKeyInput && !String(B.kakaoKey || '').trim();   // 판매본(구매자별 키)만: 키가 brand.js 에 없으면 사용자가 직접 넣는다
  const FIELDS = [
    ['sName', '상호 (회사 이름)', 'text', '필수'], ['sRep', '대표자', 'text', ''], ['sReg', '사업자번호', 'text', '000-00-00000'],
    ['sAddr', '사업장 소재지', 'text', ''], ['sBiz', '업태', 'text', ''], ['sItem', '종목', 'text', ''],
    ['sTel', '연락처', 'tel', ''], ['sEmail', '이메일 (세금계산서 보낼 때 써요)', 'email', ''], ['account', '계좌번호 (은행 포함)', 'text', '']
  ];
  const NOTICE = [
    '요금은 국토교통부 신고·수리 「구난형 특수자동차 운임·요금표」(2020.10.1 시행)를 기준으로 계산하는 보조 도구예요. 요금표가 바뀌었거나 신고한 요금이 다르면 실제와 다를 수 있으니, 청구 전에 금액을 확인해 주세요.',
    '구난동의서·표준계산서는 현장에서 쓰기 편하게 만든 참고용 양식이에요. 법령 별지 서식 그 자체가 아니며, 전자서명의 효력이나 제출 가능 여부는 관할 관청에 확인해 주세요.',
    '입력한 정보와 서류함의 서류(서명·연락처 포함)는 이 폰 안에만 저장되고 서버로 보내지 않아요. 폰의 데이터를 지우거나 앱을 삭제하면 같이 사라지니 필요한 서류는 따로 보관해 주세요.',
    (window.TC_BRAND && TC_BRAND.geo === 'osm')
      ? '「내 위치로 채우기」는 누를 때만 현재 좌표를 주소로 바꾸려고 지도 서비스(OpenStreetMap)로 보내요. 저장하지 않고, 넣어진 주소는 근처 주소이니 꼭 확인해 주세요.'
      : krOn()
      ? '「내 위치로 채우기」는 누를 때만 현재 좌표를 주소로 바꾸려고 지도 서비스(카카오 지도)로 보내요. 좌표를 저장하지 않고, 넣어진 주소는 근처 주소이니 화면에 같이 나오는 좌표·오차·지도로 꼭 확인해 주세요.'
      : '견인 출발지·도착지 주소는 사용자가 직접 적는 내용이에요. 이 앱은 폰의 위치(GPS)로 주소를 자동 입력하지 않고, 위치 정보를 읽지도 않아요.',
    '보험사 연락처 번호는 바뀔 수 있어요. 통화 전에 확인하시고, 다르면 직접 고쳐 주세요.',
    (window.TC_BRAND && TC_BRAND.boardApi) ? '「질문·건의」 게시판에 올린 글(이름·분류·내용)은 서버에 저장되고 다른 사용자에게도 보여요. 번호판·전화번호 같은 개인 정보는 적지 마세요. 서류·연락처는 게시판으로 보내지 않아요.' : '',
    '계산 결과와 서류의 정확성·법적 효력은 제작자가 보증하지 않으며, 최종 청구와 서류 보관의 책임은 사용자에게 있어요.'
  ];
  let su = null, ab = null, first = false;
  /* 뒤로 가기로 설정·앱 정보 화면 닫기 — 처음 한 번만 걸어 둔다(앱 정보만 열어도 닫히도록 화면을 만들 때가 아니라 여기서) */
  window.addEventListener('popstate', () => { const k = history.state && history.state.su; if (su && !su.hidden && !k) hideSu(); if (ab && !ab.hidden && !k) hideAb(); });

  const getSetup = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
  const setSetup = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} };
  const closeSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>';

  function buildSetup() {
    su = document.createElement('section');
    su.id = 'su'; su.className = 'docpanel'; su.hidden = true;
    su.setAttribute('role', 'dialog'); su.setAttribute('aria-modal', 'true'); su.setAttribute('aria-label', '회사 정보 설정');
    su.innerHTML = `
      <header class="dtop"><button type="button" class="tbtn sq" id="suClose" aria-label="닫기">${closeSvg}</button><h2 id="suT">회사 정보</h2></header>
      <div class="dbody"><div class="dform">
        <p class="dnote" id="suNote">표준계산서 「공급자」 칸에 들어가는 우리 회사 정보예요. 한 번 적어 두면 이 폰에 저장돼서 다음부터 그대로 나와요. 안 적은 칸은 인쇄 후 손으로 쓰면 돼요.</p>
        <div class="dg open sufields"><div class="dfs">${FIELDS.map(f => `<label class="fld" for="su_${f[0]}"><span class="fl">${f[1]}</span><span class="fi"><input id="su_${f[0]}" data-k="${f[0]}" type="${f[2]}"${f[2] === 'tel' ? ' inputmode="tel"' : f[0] === 'sReg' ? ' inputmode="numeric" maxlength="12"' : ''} placeholder="${esc(f[3])}" autocomplete="off"></span></label>`).join('')}</div></div>
        <div class="dg open" id="suTax"><div class="dfs"><div class="fld"><span class="fl">과세 유형 (세무 자료 저장에 써요)</span><div class="pick" id="suType" role="group" aria-label="과세 유형"><button type="button" data-v="general" aria-pressed="true">일반과세자</button><button type="button" data-v="simple" aria-pressed="false">간이과세자</button></div></div>
          <p class="hint">잘 모르면 일반과세자로 두세요. 사업자등록증에 적혀 있어요.</p></div></div>
        <div class="dg open" id="suKey" hidden><div class="dfs">
          <label class="fld" for="su_kkey"><span class="fl">카카오 지도 키 (선택)</span><span class="fi"><input id="su_kkey" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="JavaScript 키 32자리"></span></label>
          <p class="hint">「내 위치로 채우기」를 쓰려면 본인 카카오디벨로퍼스 계정에서 만든 JavaScript 키를 넣고, 콘솔의 해당 키에 이 앱 주소를 등록해야 해요. 비워 두면 위치 기능은 꺼져 있어요.</p>
        </div></div>
        <div id="suFirst" hidden>
          <h3 class="suh">쓰기 전에 읽어 주세요</h3>
          <ul class="sunote">${NOTICE.filter(Boolean).map(n => '<li>' + esc(n) + '</li>').join('')}</ul>
          <label class="cs-ck" for="suAgree"><input id="suAgree" type="checkbox"><span class="ckb"></span><span class="cst">위 안내를 읽었어요.</span></label>
        </div>
      </div></div>
      <footer class="dact two" id="suAct"><button type="button" class="btn ghost" id="suLater">나중에</button><button type="button" class="btn" id="suSave">저장</button></footer>`;
    document.body.appendChild(su);
    $('#su_sReg', su).addEventListener('input', e => {   // 사업자번호: 숫자만 쳐도 하이픈이 알아서 들어가고, 하이픈을 직접 쳐도 남는다
      const raw = e.target.value, d = raw.replace(/\D/g, '').slice(0, 10);
      let v = d.length > 5 ? d.slice(0, 3) + '-' + d.slice(3, 5) + '-' + d.slice(5) : d.length > 3 ? d.slice(0, 3) + '-' + d.slice(3) : d;
      if (/-$/.test(raw) && (d.length === 3 || d.length === 5)) v += '-';
      if (raw !== v) e.target.value = v;
    });
    $('#suClose', su).addEventListener('click', () => closeSu(true));
    $('#suLater', su).addEventListener('click', () => closeSu(true));
    $('#suSave', su).addEventListener('click', save);
    $('#suType', su).addEventListener('click', e => { const b = e.target.closest('button'); if (b) typeSet(b.dataset.v); });
    su.addEventListener('keydown', e => { if (e.key === 'Escape') closeSu(true); });
  }

  const typeSet = v => { Array.from(su.querySelectorAll('#suType button')).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v))); su.dataset.tt = v; };
  function openSetup(isFirst) {
    if (!su) buildSetup();
    first = !!isFirst;
    FIELDS.forEach(f => { $('#su_' + f[0], su).value = D.P[f[0]] || ''; });
    typeSet(window.TowTax ? TowTax.getType() : 'general');
    $('#suKey', su).hidden = !needsKey();
    if (needsKey()) $('#su_kkey', su).value = storedKey();
    $('#suFirst', su).hidden = !first;
    $('#suAgree', su).checked = false;
    $('#suT', su).textContent = first ? '처음 설정' : '회사 정보';
    $('#suLater', su).hidden = !first;
    $('#suAct', su).classList.toggle('two', first);
    $('#suSave', su).textContent = first ? '저장하고 시작' : '저장';
    su.hidden = false;
    document.documentElement.classList.add('doc-open');
    try { history.pushState({ su: 1 }, ''); } catch (e) {}
    $('.dbody', su).scrollTop = 0;
    setTimeout(() => $('#su_sName', su).focus({ preventScroll: true }), 50);
  }
  function save() {
    const name = $('#su_sName', su).value.trim();
    if (first && !name) { toast('상호(회사 이름)를 적어 주세요'); $('#su_sName', su).focus(); return; }
    if (first && !$('#suAgree', su).checked) { toast('안내를 읽고 체크해 주세요'); return; }
    let reload = false;
    if (needsKey()) {
      const k = $('#su_kkey', su).value.replace(/\s+/g, '');
      if (k && !/^[0-9a-fA-F]{32}$/.test(k)) { toast('카카오 키는 영문·숫자 32자리예요. JavaScript 키가 맞는지 확인해 주세요'); $('#su_kkey', su).focus(); return; }
      if (k !== storedKey()) { try { if (k) localStorage.setItem(KKEY, k); else localStorage.removeItem(KKEY); reload = true; } catch (e) {} }
    }
    FIELDS.forEach(f => { D.P[f[0]] = $('#su_' + f[0], su).value.trim(); });
    D.save();
    if (window.TowTax && su.dataset.tt) TowTax.setType(su.dataset.tt);
    setSetup({ at: new Date().toISOString(), agreed: first ? true : !!(getSetup() && getSetup().agreed) });
    toast(reload ? '저장했습니다 — 위치 설정을 적용하려고 앱을 다시 불러와요' : '저장했습니다');
    closeSu(false);
    if (reload) setTimeout(() => location.reload(), 900);
  }
  const toast = m => { if (window.TowApp) TowApp.toast(m); };
  function hideSu() { su.hidden = true; document.documentElement.classList.remove('doc-open'); }
  function closeSu(skipped) {
    if (first && skipped && !getSetup()) setSetup({ at: new Date().toISOString(), skipped: true });
    const was = first; first = false;
    if (history.state && history.state.su) history.back(); else hideSu();
    if (was && window.TowTour && TowTour.ask) setTimeout(TowTour.ask, 500);   // 설정을 마치면 사용법 권유
  }

  /* ── 앱 정보 ── */
  function buildAbout() {
    const ver = ($('#ver') && $('#ver').textContent) || '';
    const rows = [['앱', '견인비 계산기 ' + ver]];
    if (B.buyer) rows.push(['사용자', B.buyer]);
    if (B.licenseId) rows.push(['사용 번호', B.licenseId]);
    if (B.support) rows.push(['문의', B.support]);
    ab = document.createElement('section');
    ab.id = 'ab'; ab.className = 'docpanel'; ab.hidden = true;
    ab.setAttribute('role', 'dialog'); ab.setAttribute('aria-modal', 'true'); ab.setAttribute('aria-label', '앱 정보');
    ab.innerHTML = `
      <header class="dtop"><button type="button" class="tbtn sq" id="abClose" aria-label="닫기">${closeSvg}</button><h2>앱 정보 · 유의사항</h2></header>
      <div class="dbody"><div class="dform">
        <dl class="abrows">${rows.map(r => '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>').join('')}</dl>
        <h3 class="suh">유의사항</h3>
        <ul class="sunote">${NOTICE.filter(Boolean).map(n => '<li>' + esc(n) + '</li>').join('')}</ul>
        <h3 class="suh">출처와 글꼴</h3>
        <ul class="sunote"><li>요금: 국토교통부 신고·수리 구난형 특수자동차 운임·요금표(2020.10.1 시행).</li>${(window.TC_BRAND && TC_BRAND.geo === 'osm') ? '<li>주소 변환: © OpenStreetMap contributors (Nominatim).</li>' : (krOn() ? '<li>주소 변환: 카카오 지도 API.</li>' : '')}<li>글꼴: Pretendard (SIL Open Font License 1.1, © Kil Hyung-jin · Adobe).</li></ul>
        <button type="button" class="btn ghost bxbtn" id="abLog">업데이트 내역 보기</button>
      </div></div>`;
    document.body.appendChild(ab);
    $('#abClose', ab).addEventListener('click', closeAb);
    $('#abLog', ab).addEventListener('click', () => { if (window.WhatsNew) WhatsNew.history(); });
    ab.addEventListener('keydown', e => { if (e.key === 'Escape') closeAb(); });
  }
  function openAbout() {
    if (!ab) buildAbout();
    ab.hidden = false;
    document.documentElement.classList.add('doc-open');
    try { history.pushState({ su: 2 }, ''); } catch (e) {}
    $('.dbody', ab).scrollTop = 0;
    $('#abClose', ab).focus();
  }
  function hideAb() { ab.hidden = true; document.documentElement.classList.remove('doc-open'); }
  function closeAb() { if (history.state && history.state.su) history.back(); else hideAb(); }

  function open(which) { if (which === 'about') openAbout(); else openSetup(false); }

  /* 처음 쓰는 폰: 상호가 비어 있고 아직 설정을 건너뛰지도 않았으면 설정 화면을 먼저 보여 준다 */
  function autoStart() {
    if (D.P.sName || getSetup()) return;
    openSetup(true);
  }
  setTimeout(autoStart, 450);

  window.TowSetup = { open, state: getSetup };
})();
