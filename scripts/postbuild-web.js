/**
 * Post-build PWA step for the Expo web export.
 *
 * Expo's `expo export` generates its own dist/index.html, so the app's PWA shell
 * (manifest, service worker, install icons, theme) is injected here instead of
 * being edited in source. This step never fails the build: a missing asset
 * degrades to the plain web app.
 */
const fs = require('fs');
const path = require('path');

const dist = path.join(__dirname, '..', 'dist');
const root = path.join(__dirname, '..');

try {
  if (!fs.existsSync(dist)) {
    console.log('postbuild-web: no dist folder, skipping.');
    return;
  }

  for (const file of ['favicon.png', 'apple-touch-icon.png']) {
    const src = path.join(root, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(dist, file));
    }
  }

  const manifest = {
    name: 'SouthGa+ | Southeast Georgia Sports Network',
    short_name: 'SouthGa+',
    description: 'Scores, schedules, stories, and school pride from across Southeast Georgia.',
    start_url: './',
    scope: './',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#04060A',
    theme_color: '#04060A',
    categories: ['sports'],
    icons: [
      { src: 'favicon.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'favicon.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'apple-touch-icon.png', sizes: '180x180', type: 'image/png', purpose: 'maskable' },
    ],
  };
  fs.writeFileSync(path.join(dist, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));

  const serviceWorker = `const CACHE = 'southga-shell-v1';
const SHELL_FILES = ['./', './index.html'];
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/_expo/static/')) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(event.request);
        if (hit) return hit;
        const response = await fetch(event.request);
        if (response && response.ok) cache.put(event.request, response.clone());
        return response;
      }).catch(() => fetch(event.request))
    );
    return;
  }
  if (url.pathname.endsWith('/index.html') || url.pathname === '/' || url.pathname.endsWith('/')) {
    event.respondWith(
      fetch(event.request).then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put('./index.html', copy));
        return response;
      }).catch(() => caches.match('./index.html').then((hit) => hit || Response.error()))
    );
  }
});
`;
  fs.writeFileSync(path.join(dist, 'sw.js'), serviceWorker);

  const demoLauncher = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SouthGa+ Demo</title></head>
<body style="background:#04060A;color:#F7F9FC;font-family:system-ui,sans-serif">
<script>
try {
  sessionStorage.setItem('southgaplus.demo', '1');
  if (location.search.includes('auth=1') || location.hash.includes('auth=1')) sessionStorage.setItem('southgaplus.demo-auth', '1');
} catch (error) {}
location.replace('./index.html');
</script>
<noscript>Enable JavaScript to open the SouthGa+ demo.</noscript>
</body></html>`;
  fs.writeFileSync(path.join(dist, 'demo.html'), demoLauncher);

  const indexPath = path.join(dist, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  if (!html.includes('manifest.webmanifest')) {
    const injection = [
      `<style>
      #root{box-sizing:border-box;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);background:#060a11;-webkit-tap-highlight-color:transparent}
      #root [role=button],#root [role=tab],#root input,#root textarea{touch-action:manipulation;transition:background-color .14s,border-color .14s,opacity .12s,transform .12s}
      #root :focus-visible{outline:2px solid #ff6378;outline-offset:2px}
      #root [role=button]:active,#root [role=tab]:active{opacity:.74}
      @media(hover:hover){#root [role=button]:hover{filter:brightness(1.16)}}
      @media(prefers-reduced-motion:no-preference){#root [role=heading]{animation:enter .18s ease-out}@keyframes enter{from{transform:translateY(3px);opacity:.8}}}
      </style>`,
      '<link rel="manifest" href="manifest.webmanifest">',
      '<meta name="theme-color" content="#04060A">',
      '<link rel="apple-touch-icon" href="apple-touch-icon.png">',
      '<meta name="apple-mobile-web-app-capable" content="yes">',
      '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
      '<meta name="apple-mobile-web-app-title" content="SouthGa+">',
      "<script>if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('sw.js').catch(function(){})})}</script>",
    ].join('\n    ');
    html = html.replace('</head>', `    ${injection}\n  </head>`);
    fs.writeFileSync(indexPath, html);
  }
  console.log('postbuild-web: PWA shell injected into dist.');
} catch (error) {
  console.error('postbuild-web failed (build continues):', error);
}
