// Service worker: lets the installed game open and play without internet.
// Network first (so updates show up straight away), cache as the fallback.
const CACHE = 'purrfect-parlor-v1.3.4';
const TREATS = ['fish', 'yarn', 'catnip', 'milk', 'mouse'];
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/main.js', 'js/rules.js', 'js/ai.js', 'js/view.js', 'js/sound.js',
  'js/stats.js', 'js/net/link.js', 'js/net/peer.js',
  'vendor/peerjs.min.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/favicon.png', 'icons/apple-touch-icon.png',
  ...[1, 2, 3].flatMap(t => [`assets/cards/back${t}.webp`, ...TREATS.map(x => `assets/cards/t${t}-${x}.webp`)]),
  ...[...TREATS, 'gold', 'judge', 'critic', 'grandma', 'vet', 'girl', 'fisherman',
    'baker', 'gardener', 'musician', 'postwoman', 'student', 'painter', 'feather', 'sleepy', 'bowl',
    'windowsill', 'cattree', 'box', 'counter', 'hammock',
    'av-grey', 'av-calico', 'av-black', 'av-siamese', 'mascot', 'trophy'].map(n => `assets/icons/${n}.png`),
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === location.origin;
  const font = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!same && !font) return; // matchmaking and everything else go straight to the network
  e.respondWith(
    fetch(req).then(res => {
      if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
