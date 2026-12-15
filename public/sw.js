const VERSION = "saroak-v3-1";
const FONT_CACHE = `${VERSION}-fonts`;
const STATIC_CACHE = `${VERSION}-static`;
const PAGE_CACHE = `${VERSION}-pages`;

const PRECACHE_ASSETS = [
  "/icon.svg",
  "/manifest.webmanifest",
  "/theme-init.js",
  "/fonts/noto-sans-myanmar-myanmar.woff2",
  "/fonts/noto-sans-myanmar-latin.woff2",
  "/fonts/noto-sans-myanmar-latin-ext.woff2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(FONT_CACHE);
        await cache.addAll(PRECACHE_ASSETS);
      } catch {
        // Precache best-effort on first boot
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => !key.startsWith(VERSION))
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_USER_CACHE") {
    event.waitUntil(
      (async () => {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({ ok: true });
        }
      })()
    );
  }
});

function isBypassPath(pathname) {
  return (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/mcp") ||
    pathname.startsWith("/.well-known/")
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (isBypassPath(url.pathname)) return;

  if (
    url.pathname.startsWith("/fonts/") ||
    url.pathname === "/icon.svg" ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/theme-init.js"
  ) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.ok && response.type === "basic") {
          const cache = await caches.open(FONT_CACHE);
          await cache.put(request, response.clone());
        }
        return response;
      })()
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const cached = await cache.match(request);
        const fetchPromise = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === "basic") {
              void cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })()
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (
            response &&
            response.ok &&
            response.type === "basic" &&
            !response.redirected
          ) {
            const cache = await caches.open(PAGE_CACHE);
            await cache.put(request, response.clone());
          }
          return response;
        } catch {
          const cached = await caches.match(request);
          if (cached) return cached;
          const homeCached = await caches.match("/");
          if (homeCached) return homeCached;
          return new Response(
            "Offline — အင်တာနက်မရှိသေးသော်လည်း သိမ်းဆည်းထားသော အခန်းများကို စာအုပ်စင်မှ ဆက်ဖတ်နိုင်ပါသည်။",
            {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            }
          );
        }
      })()
    );
  }
});
