# 견인비 계산기

구난형 특수자동차 운임·요금표(국토교통부 신고·수리, 2020.10.1 시행) 기준 견인비 계산기 + 차량 견인·구난 운임 요금 표준계산서(이미지·PDF·인쇄).
정적 PWA(GitHub Pages). 폰에서 열고 "홈 화면에 추가"로 설치한다.

- 요금 숫자·계산: `fee.js` (검증: `node tools/test_tow_calc.mjs`)
- 표준계산서: `print.js` / 화면: `index.html`, `app.js`, `calc.css`
- 앱 버전: `app.js` 의 `APP_VERSION` 과 `sw.js` 의 캐시 이름(`tow-calc-vN`)을 항상 같이 올리고, `changelog.js` 에 내역을 한 줄 적는다.
- 회사별 설정: `brand.js` (기본 상호 등). 첫 실행 때 `setup.js` 의 「회사 정보 설정」 화면이 나온다(상호가 비어 있을 때).
