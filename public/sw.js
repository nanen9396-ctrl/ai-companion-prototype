const CACHE_NAME = "ai-companion-shell-v3";
const BUNDLE = /^\/assets\/[\w.-]+-[\w-]{8,}\.(js|css)$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const pending = new Map();

function cacheable(response) {
  return response.status === 200 && !response.redirected &&
    !/\b(no-store|private)\b/i.test(response.headers.get("Cache-Control") || "");
}

async function readCache(key) {
  const cache = await caches.open(CACHE_NAME).catch(() => null);
  const cached = await cache?.match(key).catch(() => null);
  return { cache, cached };
}

async function loadBundle(path) {
  const { cache, cached } = await readCache(path);
  if (cached) return { response: cached, saved: true };

  // The first page has already downloaded these content-hashed files before registration.
  const response = await fetch(path, { cache: "force-cache" });
  const type = response.headers.get("Content-Type") || "";
  const valid = path.endsWith(".js") ? /^(text|application)\/javascript\b/i : /^text\/css\b/i;
  if (!cache || !cacheable(response) || !valid.test(type)) return { response, saved: false };
  const saved = await cache.put(path, response.clone()).then(() => true, () => false);
  return { response, saved };
}

// A navigation and the browser's module loader can request the same new build together.
function bundle(path) {
  if (!pending.has(path)) {
    pending.set(path, loadBundle(path).finally(() => pending.delete(path)));
  }
  return pending.get(path);
}

async function saveShell(response) {
  if (!cacheable(response) || !/^text\/html\b/i.test(response.headers.get("Content-Type"))) {
    throw new Error("Invalid app shell");
  }
  // Only follow the local script and stylesheet tags emitted by Vite.
  const html = await response.clone().text();
  const paths = [...html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)=["']([^"']+)["']/gi)]
    .map((match) => match[1]).filter((path) => BUNDLE.test(path));
  if (!paths.some((path) => path.endsWith(".js")) || !paths.some((path) => path.endsWith(".css"))) {
    throw new Error("Missing app entry");
  }
  const assets = await Promise.all(paths.map(bundle));
  if (!assets.every(({ saved }) => saved)) throw new Error("Incomplete app shell");
  const cache = await caches.open(CACHE_NAME);
  await cache.put("/", response);
}

self.addEventListener("install", (event) => {
  event.waitUntil(Promise.all([
    fetch("/", { cache: "no-cache" }).then(saveShell),
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(["/manifest.webmanifest", "/assets/app-icon-192.png"]))
      .catch(() => {}),
  ]).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => /^ai-companion-shell-v\d+$/.test(key) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function navigate(event, url) {
  const { request } = event;
  const response = await fetch(request).catch(() => null);
  if (!response || response.status >= 500) {
    const { cached } = await readCache("/");
    return cached || response || Response.error();
  }
  if ((url.pathname === "/" || url.pathname === "/index.html") && !url.search && response.ok) {
    event.waitUntil(saveShell(response.clone()).catch(() => {}));
  }
  return response;
}

async function staticAsset(event) {
  const { request } = event;
  const { cache, cached } = await readCache(request);
  const date = Date.parse(cached?.headers.get("Date"));
  if (cached && Date.now() - date < DAY_MS && request.cache !== "reload") return cached;

  const network = fetch(request).then((response) => {
    if (cache && cacheable(response) && !/^text\/html\b/i.test(response.headers.get("Content-Type"))) {
      event.waitUntil(cache.put(request, response.clone()).catch(() => {}));
    }
    return response;
  });
  if (!cached) return network;
  event.waitUntil(network.catch(() => {}));
  return cached;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname === "/api" ||
      url.pathname.startsWith("/api/") || request.headers.has("Range") || request.headers.has("Authorization")) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(navigate(event, url));
  } else if (BUNDLE.test(url.pathname) && !url.search) {
    event.respondWith(bundle(url.pathname).then(({ response }) => response.clone()));
  } else if (url.pathname === "/manifest.webmanifest" ||
      (url.pathname.startsWith("/assets/") && ["image", "font"].includes(request.destination))) {
    event.respondWith(staticAsset(event));
  }
});
