// Offline support. Network first (so updates show up at once), cache as the fallback.
const CACHE = 'paper-hands-v14';
const FILES = [
  './', 'index.html', 'styles.css', 'manifest.json',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/favicon-32.png',
  'src/main.js',
  'src/content/assets.js', 'src/content/careers.js', 'src/content/social.js', 'src/content/headlines.js', 'src/content/life.js', 'src/content/lifeEvents.js', 'src/content/tickers.js', 'src/content/tree.js', 'src/content/dreams.js',
  'src/sim/career.js', 'src/sim/finance.js', 'src/sim/gamble.js', 'src/sim/people.js', 'src/sim/options.js', 'src/sim/clock.js', 'src/sim/commands.js', 'src/sim/day.js', 'src/sim/events.js', 'src/sim/life.js',
  'src/sim/market.js', 'src/sim/forecast.js', 'src/sim/alerts.js', 'src/sim/news.js', 'src/sim/orders.js', 'src/sim/portfolio.js', 'src/sim/progression.js',
  'src/sim/rng.js', 'src/sim/state.js', 'src/sim/tuning.js', 'src/sim/listings.js', 'src/sim/corporate.js', 'src/sim/plays.js', 'src/sim/world.js', 'src/content/world.js', 'src/sim/family.js',
  'src/sim/empire.js',
  'src/sim/cat.js',
  'src/ui/scenes/art.js',
  'src/ui/scenes/home.js',
  'src/ui/scenes/office.js',
  'src/ui/scenes/cat.js',
  'src/ui/scenes/view.js',
  'src/sim/capital.js',
  'src/content/empire.js',
  'src/ui/screens/empire.js', 'src/content/family.js',
  'src/ui/app.js', 'src/ui/upcoming.js', 'src/ui/optSheet.js', 'src/ui/chart.js', 'src/ui/dom.js', 'src/ui/fmt.js', 'src/ui/sound.js', 'src/ui/tradeSheet.js', 'src/ui/pager.js', 'src/ui/moments.js', 'src/ui/legacy.js',
  'src/ui/screens/market.js', 'src/ui/screens/news.js', 'src/ui/screens/me.js',
  'src/ui/shell.js', 'src/ui/pages/market.js', 'src/ui/pages/money.js', 'src/ui/pages/empire.js', 'src/ui/pages/life.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // An empty file from the host (a half-finished deploy) counts as a failure: keep the last good copy.
  const cached = () => caches.match(e.request).then((hit) => hit || caches.match('index.html'));
  e.respondWith(
    // By URL: a navigation Request can't be re-sent with new options.
    fetch(e.request.url, { cache: 'no-cache' })
      .then(async (res) => {
        if (!res.ok) return res;
        const body = await res.clone().arrayBuffer();
        if (body.byteLength === 0) return (await caches.match(e.request)) || res;
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(cached),
  );
});
