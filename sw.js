/* 견인비 계산기 서비스워커 — 인터넷이 약한 현장에서도 열리도록 화면·요금표·아이콘을 저장해 둔다.
   내용을 고치면 CACHE 이름(tow-calc-vN)과 app.js 의 APP_VERSION 을 같이 올린다. */
const CACHE = 'tow-calc-v10-7';
const ASSETS = [
  './',
  './index.html',
  './calc.css',
  './brand.js',
  './fee.js',
  './app.js',
  './geo.js',
  './print.js',
  './quote.js',
  './consent.js',
  './box.js',
  './tax.js',
  './contacts.js',
  './home.js',
  './weather.js',
  './setup.js',
  './tour.js',
  './changelog.js',
  './whatsnew.js',
  './whatsnew.css',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './fonts/Pretendard-Regular.woff2',
  './fonts/Pretendard-Medium.woff2',
  './fonts/Pretendard-SemiBold.woff2',
  './fonts/Pretendard-Bold.woff2',
  './fonts/Pretendard-ExtraBold.woff2'
];

self.addEventListener('install', event => {
  // 브라우저 HTTP 캐시에 남은 옛 파일이 새 캐시에 들어가지 않도록 매번 서버에서 새로 받는다.
  event.waitUntil(caches.open(CACHE).then(c => Promise.all(ASSETS.map(a =>
    fetch(new Request(a, { cache: 'reload' })).then(r => { if (!r.ok) throw new Error(a); return c.put(a, r); })
  ))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    // 같은 주소의 다른 앱 캐시는 건드리지 않는다 — 이 앱(tow-calc-)의 옛 버전만 지운다.
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('tow-calc-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // 화면·코드·요금표는 '네트워크 먼저' — 온라인이면 새로고침 한 번에 새 버전.
  // 3.5초 안에 못 받거나 오프라인이면 저장해 둔 것으로 연다.
  if (req.mode === 'navigate' || /\.(?:js|css|json|html)$/.test(url.pathname) || url.pathname.endsWith('/')) {
    event.respondWith(networkFirst(req));
    return;
  }
  // 글꼴·아이콘 등은 저장본 먼저
  event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  })));
});

/* 서버가 주소를 다른 주소로 넘겨 준(리다이렉트) 응답은 화면 요청에 그대로 돌려주면 크롬이 거부한다
   (Cloudflare Pages 는 /index.html 을 / 로 넘긴다). 내용만 꺼내 새 응답으로 감싸서 쓴다. */
function clean(res) {
  if (!res || !res.redirected) return res;
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

function networkFirst(req) {
  // 화면 요청은 모두 앱 메인('./')으로 연다. 단, 공유 시험 페이지(sharetest.html)는 그대로 열어 준다.
  const nav = req.mode === 'navigate' && !/\/sharetest\.html$/.test(new URL(req.url).pathname);
  const key = nav ? './' : req;
  return new Promise(resolve => {
    let done = false;
    const finish = r => { if (!done) { done = true; clearTimeout(timer); resolve(r); } };
    const fromCache = () => caches.match(key).then(clean);
    const timer = setTimeout(() => { fromCache().then(hit => { if (hit) finish(hit); }); }, 3500);
    // 첫 화면(navigate)도 브라우저 HTTP 캐시를 거치지 않고 서버에 새 것이 있는지 확인한다.
    fetch(nav ? new Request(key, { cache: 'no-cache' }) : req, nav ? undefined : { cache: 'no-cache' }).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      finish(clean(res));
    }).catch(() => fromCache().then(hit => finish(hit || Response.error())));
  });
}
