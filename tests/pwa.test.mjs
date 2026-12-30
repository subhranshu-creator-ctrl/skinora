import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { registerHooks } from "node:module";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import vm from "node:vm";

const projectRoot = process.cwd();

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase/server") {
      return {
        url: "data:text/javascript,export async function createClient(){return null;}",
        shortCircuit: true,
      };
    }
    if (specifier === "next/headers") {
      return {
        url: "data:text/javascript,export async function cookies(){return {getAll:()=>[]};}",
        shortCircuit: true,
      };
    }
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export {};", shortCircuit: true };
    }
    if (specifier.startsWith("@/")) {
      const targetNoExt = path.join(projectRoot, "src", specifier.slice(2));
      return { url: pathToFileURL(targetNoExt + ".ts").href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { default: manifest } = await import(
  pathToFileURL(path.join(projectRoot, "src/app/manifest.ts")).href
);
const {
  getWebPushPublicConfig,
  normalizePushSubscriptionInput,
} = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/push/server.ts")).href
);

function readPngDimensions(buffer) {
  assert.equal(
    buffer.subarray(0, 8).toString("hex"),
    "89504e470d0a1a0a",
    "Expected valid PNG magic bytes"
  );
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

test("manifest.ts exposes complete GlowAi4U PWA metadata and existing PNG icons", async () => {
  const data = manifest();
  assert.equal(data.name, "GlowAi4U");
  assert.equal(data.short_name, "GlowAi4U");
  assert.equal(data.id, "/app");
  assert.equal(data.start_url, "/app");
  assert.equal(data.scope, "/");
  assert.equal(data.display, "standalone");
  assert.equal(data.prefer_related_applications, false);
  assert.equal(data.background_color, "#FAF6F0");
  assert.equal(data.theme_color, "#FAF6F0");

  const requiredIcons = [
    { src: "/icons/icon-192x192.png", width: 192, height: 192, purpose: "any" },
    { src: "/icons/icon-512x512.png", width: 512, height: 512, purpose: "any" },
    {
      src: "/icons/icon-maskable-192x192.png",
      width: 192,
      height: 192,
      purpose: "maskable",
    },
    {
      src: "/icons/icon-maskable-512x512.png",
      width: 512,
      height: 512,
      purpose: "maskable",
    },
  ];

  for (const expected of requiredIcons) {
    const entry = data.icons?.find(
      (i) => i.src === expected.src && i.purpose === expected.purpose
    );
    assert.ok(entry, `Missing icon entry ${expected.src} (${expected.purpose})`);
    const fileBuf = await fs.readFile(
      path.join(projectRoot, "public", expected.src.slice(1))
    );
    const dims = readPngDimensions(fileBuf);
    assert.equal(dims.width, expected.width);
    assert.equal(dims.height, expected.height);
  }

  const appleTouch = await fs.readFile(
    path.join(projectRoot, "public/icons/apple-touch-icon.png")
  );
  const appleDims = readPngDimensions(appleTouch);
  assert.deepEqual(appleDims, { width: 180, height: 180 });
});

test("sw.js never caches private/API/auth/Supabase requests and safely isolates public assets", async () => {
  const swSource = await fs.readFile(
    path.join(projectRoot, "public/sw.js"),
    "utf8"
  );

  const listeners = new Map();
  const cacheStore = new Map();
  const openedCaches = new Map();

  function makeCache(name) {
    if (!openedCaches.has(name)) {
      const store = new Map();
      cacheStore.set(name, store);
      openedCaches.set(name, {
        async match(req) {
          const key = typeof req === "string" ? req : req.url;
          return store.get(key) ?? store.get(new URL(key, "https://skinora-sand.vercel.app").pathname);
        },
        async put(req, res) {
          const key = typeof req === "string" ? req : req.url;
          store.set(key, res);
        },
      });
    }
    return openedCaches.get(name);
  }

  const cachesMock = {
    async open(name) {
      return makeCache(name);
    },
    async keys() {
      return Array.from(cacheStore.keys());
    },
    async delete(name) {
      return cacheStore.delete(name);
    },
    async match(key) {
      for (const cache of openedCaches.values()) {
        const hit = await cache.match(key);
        if (hit) return hit;
      }
      return undefined;
    },
  };

  let failNetwork = false;
  const fetchMock = async (req) => {
    if (failNetwork) {
      throw new Error("Network offline");
    }
    const urlStr = typeof req === "string" ? req : req.url;
    return {
      ok: true,
      type: "basic",
      url: urlStr,
      headers: new Map(),
      clone() {
        return this;
      },
      async text() {
        return `ok:${urlStr}`;
      },
    };
  };

  const sandbox = {
    URL,
    Response: class MockResponse {
      constructor(body, init = {}) {
        this.body = body;
        this.status = init.status ?? 200;
        this.ok = this.status >= 200 && this.status < 300;
        this.type = "basic";
        this.headers = new Map(Object.entries(init.headers ?? {}));
      }
      clone() {
        return this;
      }
    },
    caches: cachesMock,
    fetch: fetchMock,
    self: {
      location: { origin: "https://skinora-sand.vercel.app" },
      addEventListener(type, fn) {
        listeners.set(type, fn);
      },
      skipWaiting() {},
      clients: {
        async claim() {},
        async matchAll() {
          return [];
        },
        async openWindow() {},
      },
      registration: {
        async showNotification() {},
      },
    },
  };

  vm.runInNewContext(swSource, sandbox);

  const fetchListener = listeners.get("fetch");
  assert.ok(fetchListener, "sw.js must register fetch listener");

  const dispatchFetch = (url, options = {}) => {
    let responded = null;
    const req = {
      url,
      method: options.method || "GET",
      mode: options.mode || "cors",
      headers: new Map(Object.entries(options.headers || {})),
    };
    fetchListener({
      request: req,
      respondWith(promise) {
        responded = promise;
      },
    });
    return responded;
  };

  // Sensitive requests MUST NOT be intercepted or cached
  assert.equal(
    dispatchFetch("https://skinora-sand.vercel.app/api/analysis", {
      method: "POST",
    }),
    null
  );
  assert.equal(
    dispatchFetch("https://skinora-sand.vercel.app/api/analysis/123/pdf"),
    null
  );
  assert.equal(
    dispatchFetch("https://skinora-sand.vercel.app/api/credits"),
    null
  );
  assert.equal(
    dispatchFetch("https://skinora-sand.vercel.app/dashboard"),
    null
  );
  assert.equal(
    dispatchFetch("https://skinora-sand.vercel.app/app"),
    null
  );
  assert.equal(
    dispatchFetch("https://skinora-sand.vercel.app/app?tab=progress"),
    null
  );
  assert.equal(
    dispatchFetch("https://skinora-sand.vercel.app/ceo"),
    null
  );
  assert.equal(
    dispatchFetch("https://kjweccrnrldmhbemnbjc.supabase.co/auth/v1/user"),
    null
  );
  assert.equal(
    dispatchFetch("https://skinora-sand.vercel.app/about", {
      headers: { authorization: "Bearer secret" },
    }),
    null
  );
  assert.equal(
    dispatchFetch("https://skinora-sand.vercel.app/auth/callback?code=abc"),
    null
  );

  // Static assets ARE cached
  const staticPromise = dispatchFetch(
    "https://skinora-sand.vercel.app/_next/static/chunks/app.js"
  );
  assert.ok(staticPromise, "Expected SW to handle static JS chunk");
  const staticRes = await staticPromise;
  assert.equal(staticRes.ok, true);

  // Private navigation offline returns /offline fallback without storing private HTML
  failNetwork = true;
  const offlineCache = await cachesMock.open("glowai4u-pwa-v2-static");
  await offlineCache.put(
    "/offline",
    new sandbox.Response("offline-shell", { status: 200 })
  );
  const dashboardOfflinePromise = dispatchFetch(
    "https://skinora-sand.vercel.app/dashboard",
    { mode: "navigate" }
  );
  assert.ok(dashboardOfflinePromise);
  const dashboardOfflineRes = await dashboardOfflinePromise;
  assert.equal(dashboardOfflineRes.body, "offline-shell");

  const appOfflinePromise = dispatchFetch(
    "https://skinora-sand.vercel.app/app?tab=progress",
    { mode: "navigate" }
  );
  assert.ok(appOfflinePromise);
  const appOfflineRes = await appOfflinePromise;
  assert.equal(appOfflineRes.body, "offline-shell");
});

test("Push subscription validation and VAPID public config never expose private keys", () => {
  const prevPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const prevPriv = process.env.VAPID_PRIVATE_KEY;

  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "BTestPublicVapidKey123";
  process.env.VAPID_PRIVATE_KEY = "SecretPrivateVapidKeyXYZ";

  try {
    const config = getWebPushPublicConfig();
    assert.equal(config.configured, true);
    assert.equal(config.publicKey, "BTestPublicVapidKey123");
    assert.equal("privateKey" in config, false);
  } finally {
    if (prevPub === undefined) delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    else process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = prevPub;
    if (prevPriv === undefined) delete process.env.VAPID_PRIVATE_KEY;
    else process.env.VAPID_PRIVATE_KEY = prevPriv;
  }

  assert.equal(
    normalizePushSubscriptionInput({
      endpoint: "http://insecure.example/push",
      keys: { p256dh: "abc", auth: "def" },
    }),
    null
  );

  const valid = normalizePushSubscriptionInput({
    endpoint: "https://fcm.googleapis.com/fcm/send/sample-token",
    keys: { p256dh: "BNcRdreALRFX", auth: "tBHItJI5svbp" },
  });
  assert.ok(valid);
  assert.equal(
    valid.endpoint,
    "https://fcm.googleapis.com/fcm/send/sample-token"
  );
});

test("push_notifications SQL migration enforces per-user RLS and revokes anon", async () => {
  const sql = await fs.readFile(
    path.join(
      projectRoot,
      "supabase/migrations/20261230_push_notifications.sql"
    ),
    "utf8"
  );
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /auth\.uid\(\)\s*=\s*user_id/i);
  assert.match(sql, /REVOKE ALL ON TABLE public\.push_subscriptions FROM anon/i);

  const pushTestRouteSrc = await fs.readFile(
    path.join(projectRoot, "src/app/api/push/test/route.ts"),
    "utf8"
  );
  assert.match(pushTestRouteSrc, /GlowAi4U Notifications Active/);
  assert.match(pushTestRouteSrc, /glowai4u-test/);
  assert.equal(pushTestRouteSrc.includes("skinbeauty4u-test"), false);
});
