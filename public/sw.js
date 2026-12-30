/* GlowAi4U Service Worker — Additive PWA Layer
 * Strict Privacy Rule: NEVER cache authentication tokens, private user data,
 * uploaded analysis photos, PDF reports, /api/* responses, or private routes.
 */

const CACHE_VERSION = "glowai4u-pwa-v2";
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const PUBLIC_PAGE_CACHE = `${CACHE_VERSION}-pages`;

const PRECACHE_URLS = [
  "/offline",
  "/manifest.webmanifest",
  "/icons/icon-192x192.png",
  "/icons/apple-touch-icon.png",
];

const PUBLIC_PAGE_ALLOWLIST = new Set([
  "/",
  "/about",
  "/contact",
  "/ai-analysis",
  "/cofounder",
  "/reviews",
  "/offline",
]);

const PRIVATE_ROUTE_PREFIXES = [
  "/api/",
  "/app",
  "/dashboard",
  "/ai-analysis/dashboard",
  "/ceo",
  "/signin",
  "/signup",
  "/auth",
  "/forgot-password",
  "/reset-password",
];

const SENSITIVE_QUERY_KEYS = [
  "token",
  "code",
  "access_token",
  "refresh_token",
  "error",
  "_rsc",
];

function isPrivateOrSensitivePath(pathname) {
  return PRIVATE_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix)
  );
}

function isCacheablePublicAsset(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/icons/") ||
    pathname.startsWith("/images/") ||
    pathname === "/manifest.webmanifest"
  );
}

function hasSensitiveQueryParams(searchParams) {
  for (const key of SENSITIVE_QUERY_KEYS) {
    if (searchParams.has(key)) {
      return true;
    }
  }
  return false;
}

self.addEventListener("install", (event) => {
  const isInitialInstall = !self.registration.active;
  event.waitUntil(
    caches.open(STATIC_CACHE).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_URLS.map(async (url) => {
          try {
            const response = await fetch(url, { cache: "reload" });
            if (response && response.ok) {
              await cache.put(url, response);
            }
          } catch {
            // Skip individual precache failure so SW installation still succeeds
          }
        })
      );
      if (isInitialInstall) {
        await self.skipWaiting();
      }
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter(
            (name) =>
              (name.startsWith("sb4u-pwa-") || name.startsWith("glowai4u-pwa-")) &&
              name !== STATIC_CACHE &&
              name !== PUBLIC_PAGE_CACHE
          )
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Strictly handle same-origin requests only (never intercept Supabase, Gemini, etc.)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Never intercept the service worker script itself
  if (url.pathname === "/sw.js") {
    return;
  }

  // Never cache requests carrying auth headers, sensitive query tokens, or Next RSC streams
  if (
    request.headers.has("authorization") ||
    request.headers.get("RSC") === "1" ||
    hasSensitiveQueryParams(url.searchParams)
  ) {
    return;
  }

  // Never cache /api/* or private routes
  if (isPrivateOrSensitivePath(url.pathname)) {
    if (request.mode === "navigate") {
      event.respondWith(
        fetch(request).catch(async () => {
          const cachedOffline = await caches.match("/offline");
          return (
            cachedOffline ||
            new Response("Offline", {
              status: 503,
              headers: { "Content-Type": "text/plain" },
            })
          );
        })
      );
    }
    return;
  }

  // Static Next.js hashed assets and public Skinbeauty4u brand/icon images
  if (isCacheablePublicAsset(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const cached = await cache.match(request);
        if (cached) {
          return cached;
        }
        const networkResponse = await fetch(request);
        if (
          networkResponse &&
          networkResponse.ok &&
          networkResponse.type === "basic"
        ) {
          await cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      })()
    );
    return;
  }

  // Public allowlisted navigation pages: Network-first with offline fallback
  if (request.mode === "navigate" && PUBLIC_PAGE_ALLOWLIST.has(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PUBLIC_PAGE_CACHE);
        try {
          const networkResponse = await fetch(request);
          if (
            networkResponse &&
            networkResponse.ok &&
            networkResponse.type === "basic"
          ) {
            const cacheControl =
              networkResponse.headers.get("cache-control") || "";
            if (!cacheControl.toLowerCase().includes("no-store")) {
              await cache.put(url.pathname, networkResponse.clone());
            }
          }
          return networkResponse;
        } catch {
          const cachedPage = await cache.match(url.pathname);
          if (cachedPage) {
            return cachedPage;
          }
          const cachedOffline = await caches.match("/offline");
          return (
            cachedOffline ||
            new Response("You are currently offline.", {
              status: 503,
              headers: { "Content-Type": "text/plain" },
            })
          );
        }
      })()
    );
    return;
  }

  // Any other public navigation route: Network-only, fallback to /offline if offline
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cachedOffline = await caches.match("/offline");
        return (
          cachedOffline ||
          new Response("You are currently offline.", {
            status: 503,
            headers: { "Content-Type": "text/plain" },
          })
        );
      })
    );
  }
});

self.addEventListener("push", (event) => {
  if (!event.data) {
    return;
  }

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { body: event.data.text() };
  }

  const title =
    typeof payload.title === "string" && payload.title.trim()
      ? payload.title.trim()
      : "GlowAi4U";
  const body =
    typeof payload.body === "string" && payload.body.trim()
      ? payload.body.trim()
      : "Your GlowAi4U update is ready to view.";
  const safePath =
    typeof payload.url === "string" && payload.url.startsWith("/")
      ? payload.url
      : "/dashboard";
  const tag =
    typeof payload.tag === "string" && payload.tag.trim()
      ? payload.tag.trim()
      : "glowai4u-notification";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192x192.png",
      badge: "/icons/icon-192x192.png",
      tag,
      data: { url: safePath },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const rawUrl =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/dashboard";
  const targetUrl = rawUrl.startsWith("/") ? rawUrl : "/dashboard";

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        try {
          const clientUrl = new URL(client.url);
          if (clientUrl.origin === self.location.origin && "focus" in client) {
            await client.focus();
            if ("navigate" in client) {
              await client.navigate(targetUrl);
            }
            return;
          }
        } catch {
          // Continue scanning open windows
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});
