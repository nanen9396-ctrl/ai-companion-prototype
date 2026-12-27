import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

test("web entry declares an installable standalone app", async () => {
  const [html, manifestText] = await Promise.all([
    readFile(new URL("../index.html", import.meta.url), "utf8"),
    readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"),
  ]);
  const manifest = JSON.parse(manifestText);

  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html, /apple-mobile-web-app-capable/);
  assert.match(html, /apple-touch-icon/);
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.scope, "/");
  assert.ok(manifest.icons.some((icon) => icon.purpose.includes("maskable")));
});

test("production entry registers an update-safe service worker", async () => {
  const [main, serviceWorker] = await Promise.all([
    readFile(new URL("../src/main.jsx", import.meta.url), "utf8"),
    readFile(new URL("../public/sw.js", import.meta.url), "utf8"),
  ]);

  assert.match(main, /registerPwa\(\)/);
  assert.match(serviceWorker, /pathname\.startsWith\("\/api\/"\)/);
  assert.match(serviceWorker, /request\.mode === "navigate"/);
  assert.match(serviceWorker, /fetch\(request\)/);
  assert.match(serviceWorker, /clients\.claim\(\)/);
});

test("personal center exposes an accessible install command", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

  assert.match(source, /aria-label="安装网页版应用"/);
  assert.match(source, /安装到手机/);
  assert.match(source, /requestPwaInstall/);
});

const origin = "https://app.test";
const js = "/assets/main-BXp1etcQ.js";
const css = "/assets/main-DCyZaOcN.css";
const html = (script = js) => `<script type="module" crossorigin src="${script}"></script>
  <link rel="stylesheet" crossorigin href="${css}">`;
const page = (body) => new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8" } });

// Run the real worker handlers, including work kept alive after respondWith.
async function worker() {
  const events = {};
  const stores = new Map();
  const calls = [];
  const files = new Map([
    ["/", page(html())],
    [js, new Response("v1", { headers: { "Content-Type": "text/javascript" } })],
    [css, new Response("body {}", { headers: { "Content-Type": "text/css" } })],
    ["/manifest.webmanifest", new Response("{}")],
    ["/assets/app-icon-192.png", new Response("icon")],
  ]);
  const path = (input) => new URL(input.url || input, origin).href.slice(origin.length);
  async function fetch(input) {
    const key = path(input);
    calls.push(key);
    if (!files.has(key)) throw new TypeError("offline");
    return files.get(key).clone();
  }
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        match: async (input) => store.get(path(input))?.clone(),
        put: async (input, response) => store.set(path(input), response.clone()),
        addAll: (inputs) => Promise.all(inputs.map(async (input) => store.set(path(input), await fetch(input)))),
      };
    },
  };
  const self = {
    location: new URL(origin),
    addEventListener: (type, handler) => { events[type] = handler; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  runInNewContext(await readFile(new URL("../public/sw.js", import.meta.url), "utf8"), {
    self, caches, fetch, URL, Request, Response,
  });
  async function dispatch(type, request) {
    const tasks = [];
    let result;
    events[type]({ request, waitUntil: (task) => tasks.push(task), respondWith: (task) => { result = task; } });
    const response = await result;
    while (tasks.length) await Promise.all(tasks.splice(0));
    return response;
  }
  const get = (url, destination = "document", method = "GET") => dispatch("fetch", {
    url: new URL(url, origin).href, method, destination, headers: new Headers(),
    mode: destination === "document" ? "navigate" : "cors",
  });
  return { caches, files, calls, dispatch, get };
}

test("first install saves the Vite entry, not the image library; offline launch needs no asset fetch", async () => {
  const { files, calls, dispatch, get } = await worker();
  await dispatch("install");
  assert.equal(calls.filter((url) => url === js).length, 1);
  assert.equal(calls.filter((url) => url === css).length, 1);
  assert.ok(calls.every((url) => files.has(url)));
  files.clear();
  calls.length = 0;
  assert.equal(await (await get("/room")).text(), html());
  assert.equal(await (await get(js, "script")).text(), "v1");
  assert.equal(await (await get(css, "style")).text(), "body {}");
  assert.deepEqual(calls, ["/room"]);
});

test("activation removes only old companion caches and reads only its own shell", async () => {
  const { caches, dispatch, get, files } = await worker();
  await (await caches.open("other-app")).put("/", page("foreign"));
  await caches.open("ai-companion-shell-v1");
  await dispatch("install");
  await dispatch("activate");
  const keys = await caches.keys();
  assert.ok(keys.includes("other-app"));
  assert.ok(!keys.includes("ai-companion-shell-v1"));
  files.clear();
  assert.equal(await (await get("/")).text(), html());
});

test("a broken release or unrelated navigation cannot replace a working offline shell", async () => {
  const { files, dispatch, get } = await worker();
  await dispatch("install");
  const next = "/assets/main-Qwerty12.js";
  files.set("/", page(html(next)));
  files.set(next, page("SPA fallback"));
  await get("/");
  files.set("/account", page(html() + "private"));
  await get("/account");
  files.set("/?token=abc", page(html() + "private"));
  await get("/?token=abc");
  files.clear();
  assert.equal(await (await get("/")).text(), html());
});

test("a new build refreshes the offline shell without downloading unchanged CSS or racing the browser", async () => {
  const { files, dispatch, get, calls } = await worker();
  await dispatch("install");
  const next = "/assets/main-Qwerty12.js";
  files.set("/", page(html(next)));
  files.set(next, new Response("v2", { headers: { "Content-Type": "application/javascript" } }));
  calls.length = 0;
  await Promise.all([get("/"), get(next, "script")]);
  assert.deepEqual(calls.sort(), ["/", next]);
  files.clear();
  assert.equal(await (await get("/")).text(), html(next));
  assert.equal(await (await get(next, "script")).text(), "v2");
});

test("fresh images are reused; API, foreign and non-GET requests bypass the worker", async () => {
  const { files, calls, get } = await worker();
  const url = "/assets/home-scene-day.png";
  files.set(url, new Response("image", { headers: { "Content-Type": "image/png", Date: new Date().toUTCString() } }));
  assert.equal(await (await get(url, "image")).text(), "image");
  assert.equal(await (await get(url, "image")).text(), "image");
  assert.equal(await get("/api/chat"), undefined);
  assert.equal(await get("https://example.org/image", "image"), undefined);
  assert.equal(await get("/", "document", "POST"), undefined);
  assert.deepEqual(calls, [url]);
});

test("a missing optional icon does not block install, but missing entry CSS does", async () => {
  const { dispatch, files } = await worker();
  files.delete("/assets/app-icon-192.png");
  files.delete(css);
  await assert.rejects(dispatch("install"), /offline/);
  files.set(css, new Response("body {}", { headers: { "Content-Type": "text/css" } }));
  await dispatch("install");
});

test("a cache read error still allows online scripts, images and server responses", async () => {
  const { caches, get, files } = await worker();
  caches.open = async () => ({
    match: async () => { throw new Error("storage unavailable"); },
    put: async () => { throw new Error("quota"); },
  });
  files.set("/", new Response("busy", { status: 503 }));
  assert.equal(await (await get(js, "script")).text(), "v1");
  assert.equal(await (await get("/assets/app-icon-192.png", "image")).text(), "icon");
  assert.equal((await get("/")).status, 503);
});

test("expired images refresh once in the background and survive offline revalidation", async () => {
  const { files, get, calls } = await worker();
  const path = "/assets/home-scene-day.png";
  files.set(path, new Response("old", { headers: { Date: new Date(0).toUTCString() } }));
  await get(path, "image");
  files.clear();
  assert.equal(await (await get(path, "image")).text(), "old");
  files.set(path, new Response("new", { headers: { Date: new Date().toUTCString() } }));
  assert.equal(await (await get(path, "image")).text(), "old");
  assert.equal(await (await get(path, "image")).text(), "new");
  assert.equal(calls.length, 3);
});
