import { defaultCache } from '@serwist/turbopack/worker';
import { NetworkOnly, type PrecacheEntry, Serwist, type SerwistGlobalConfig } from 'serwist';

// D95 / PRD §12: the service worker. It precaches the app shell, the offline page, the device workout page (P4-05b),
// the device run page (P4-06b) and the programme's exercise media, and keeps pages already visited for offline use
// (network first, so online is always fresh). A page never opened falls back to the offline page. Built by app/serwist/[path]/route.ts.

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: WorkerGlobalScope;

const serwist = new Serwist({
  // Under `next dev` Serwist leaves the manifest out, so only the offline and device pages are kept there.
  precacheEntries: self.__SW_MANIFEST ?? [
    { url: '/offline', revision: 'dev' },
    { url: '/train/device', revision: 'dev' },
    { url: '/train/run/device', revision: 'dev' },
  ],
  // P4-05b: `/train/device?session=<id>` is the one precached page for every session started on the device, and
  // P4-06b: `/train/run/device?date=<day>` the one for every run logged on it.
  precacheOptions: { ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^session$/, /^date$/] },
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // P4-09 · D92: the data export is personal data, so it's never kept in a cache (Serwist's default keeps `/api/`
    // answers for a day, and would serve an old copy when the network is slow or gone).
    {
      matcher: ({ sameOrigin, url: { pathname } }) => sameOrigin && pathname === '/api/export',
      handler: new NetworkOnly(),
    },
    ...defaultCache,
  ],
  fallbacks: {
    entries: [{ url: '/offline', matcher: ({ request }) => request.destination === 'document' }],
  },
});

serwist.addEventListeners();
