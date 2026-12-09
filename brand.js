/* 판매판·전용판 설정 — 이 파일만 바꿔서 회사별로 배포한다(tools/make_product.py 가 만들어 준다).
   defaultCompany : 처음 열 때 상호 칸에 미리 넣을 이름(비우면 '회사 정보 설정' 화면이 먼저 나온다)
   buyer / licenseId : 사용자 이름·사용 번호('앱 정보'에 표시) / support : 문의처('앱 정보'에 표시)
   geo : 「내 위치로 채우기」
         'off' = 켜지 않음(판매 기본값·권장 — 보험 서류에 틀린 위치가 들어가면 부당청구로 볼 수 있음)
         'kr'  = 카카오 지도로 주소 변환(법정동 기준으로 정확). 아래 kakaoKey 가 있어야 버튼이 나온다
         'osm' = OpenStreetMap(목포 등 일부 지역에서 동 이름이 틀릴 수 있어 권장하지 않음)
   kakaoKey : 카카오디벨로퍼스 JavaScript 키 — 콘솔 [플랫폼 키 > JavaScript 키]에 이 사이트 주소를 등록한 키.
              도메인 제한이 걸린 공개용 키라 코드에 두어도 되지만, REST API 키·네이티브 앱 키·어드민 키는 절대 넣지 않는다.
              ※ 내 계정의 키를 여러 구매자에게 같이 쓰게 하지 말 것(카카오 약관·한도 공유). 판매본은 구매자가 자기 키를
                앱의 「회사 정보」에서 직접 넣게 하거나 geo:'off' 로 판다.
              kakaoKey 가 비어 있으면 버튼은 보이지 않는다(배포할 때 키를 채워 넣는다).
   weatherApi : 홈 「날씨 · 기상특보」 카드의 중계기 주소(tools/kma_worker.js 를 Cloudflare Worker 로 올린 주소, 끝에 / 없이).
                비우면 카드에 「중계기 연결 전」이라고 나오고 기상청 링크만 보인다. 기상청 인증키는 Worker 에만 둔다.
   weather : false 로 두면 날씨 카드를 숨긴다.
   boardApi : 홈 「질문·건의」 게시판 서버 주소(tools/board_worker.js 를 Cloudflare Worker + D1 로 올린 주소, 끝에 / 없이).
              비우면 홈에 「질문·건의」 단추가 나오지 않는다. 관리자 키는 Worker 에만 둔다(앱·저장소에 넣지 않는다). */
window.TC_BRAND = {
  edition: 'own',
  defaultCompany: '경신공업사',
  buyer: '',
  licenseId: '',
  support: '',
  geo: 'kr',
  weatherApi: 'https://tc-weather.zzghdwn0405.workers.dev',
  boardApi: 'https://tc-board.zzghdwn0405.workers.dev',
  kakaoKey: '4c211b46db7ad1e02e52e1133b6509b9'
};
