/* 판매판·전용판 설정 — 이 파일만 바꿔서 회사별로 배포한다(tools/make_product.py 가 만들어 준다).
   defaultCompany : 처음 열 때 상호 칸에 미리 넣을 이름(비우면 '회사 정보 설정' 화면이 먼저 나온다)
   buyer / licenseId : 사용자 이름·사용 번호('앱 정보'에 표시) / support : 문의처('앱 정보'에 표시)
   geo : 'off' = 위치(GPS)로 주소를 채우지 않음(기본·권장 — 보험 서류에 틀린 위치가 들어가면 부당청구로 볼 수 있음), 'osm' = 「내 위치로 채우기」 켬(OpenStreetMap 주소 변환) */
window.TC_BRAND = {
  edition: 'own',
  defaultCompany: '경신공업사',
  buyer: '',
  licenseId: '',
  support: '',
  geo: 'off'
};
