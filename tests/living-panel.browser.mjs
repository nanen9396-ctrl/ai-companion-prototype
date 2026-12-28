import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";

// node tests/living-panel.browser.mjs with optional CHROMIUM_PATH.
const { chromium } = createRequire(import.meta.url)("playwright-core");
const { build } = createRequire(import.meta.resolve("vite"))("esbuild");
let browser;
let script;

before(async () => {
  const result = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "jsx",
      contents: `
        import { createRoot } from "react-dom/client";
        import { flushSync } from "react-dom";
        import { LivingGamePanel } from "./src/LivingGamePanel.jsx";
        import { livingMissions, livingShopItems } from "./src/livingGame.js";
        const root = createRoot(document.querySelector("main"));
        const mission = livingMissions.find(item => item.id === "window-vase");
        window.changes = [];
        window.draw = ({ active = true, room = "living", characterId, outfit, muted = true, open = false }) => {
          document.querySelector("main").hidden = !active;
          flushSync(() => root.render(<LivingGamePanel
            characterId={characterId} active={active} musicMuted={muted} onToggleMusic={() => draw({ room, muted: !muted })}
            livingGame={{ activeRoom: room, outfitId: "home", completedIds: [], giftedIds: [], keepsakes: [] }}
            giftPreview={livingShopItems.find(item => item.id === outfit)}
            mission={mission} visibleMissions={[mission]} missionOpen={open}
            view="mission" selection={[0]} onChangeRoom={id => { changes.push(id); draw({ room: id, muted }); }}
          />));
        };
      `,
    },
    bundle: true,
    write: false,
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"', "import.meta.env": "{}" },
  });
  script = result.outputFiles[0].text;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});

after(() => browser?.close());

async function panel(t) {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(4000);
  t.after(() => page.close());
  await page.route("**/*", route => {
    const path = new URL(route.request().url()).pathname;
    if (/^\/muse\/[\w/-]+\.webp$/.test(path)) return route.fulfill({ path: "public" + path });
    if (path === "/") return route.fulfill({ contentType: "text/html", body: "<main></main>" });
    if (/^\/assets\/[\w-]+\.(png|webp)$/.test(path)) return route.fulfill({ path: "public" + path });
    if (/^\/assets\/music\/[\w-]+\.mp3$/.test(path)) return route.fulfill({ path: "public" + path });
    return route.abort();
  });
  await page.goto("http://127.0.0.1/");
  await page.addStyleTag({ path: "src/living-house.css" });
  await page.addScriptTag({ content: script });
  return page;
}

test("hidden house and outfit previews do not fetch offscreen poses", async t => {
  const page = await panel(t);
  const images = [];
  page.on("request", request => {
    if (request.resourceType() === "image") images.push(new URL(request.url()).pathname);
  });
  await page.evaluate(() => draw({ active: false }));
  await page.waitForLoadState("networkidle");
  assert.deepEqual(images, []);
  await page.evaluate(() => draw({}));
  await page.locator(".house-character").evaluate(img => img.decode());
  await page.evaluate(() => draw({ outfit: "moon-coat" }));
  await page.locator(".house-character").evaluate(img => img.decode());
  await page.waitForLoadState("networkidle");
  assert.ok(images.includes("/muse/room-layers/living-nanyu-living-home-sit-layer.webp"));
  assert.ok(images.includes("/muse/props/thumbnails/thumb-moon-coat.webp"));
  assert.ok(images.every(src => !src.includes("chiyan") && !src.includes("bedroom")));
});

test("muted room changes defer audio until playback is requested", async t => {
  const page = await panel(t);
  await page.evaluate(() => draw({}));
  await page.getByRole("button", { name: "阳台", exact: true }).click();
  assert.equal(await page.locator("audio").getAttribute("src"), null);
  await page.getByRole("button", { name: "播放共同生活背景音乐" }).click();
  assert.equal(await page.locator("audio").getAttribute("src"), "/assets/music/balcony-wind-in-pines.mp3");
  assert.equal(await page.locator("audio").evaluate(audio => audio.loop), true);
  await page.waitForFunction(() => document.querySelector("audio").currentTime > 0);
  await page.getByRole("button", { name: "厨房", exact: true }).click();
  assert.match(await page.locator("audio").getAttribute("src"), /^\/assets\/music\/living-/);
  assert.equal(await page.locator("audio").evaluate(audio => audio.loop), false);
  await page.waitForFunction(() => document.querySelector("audio").currentTime > 0);
  await page.getByRole("button", { name: "静音共同生活背景音乐" }).click();
  assert.equal(await page.locator("audio").evaluate(audio => audio.paused), true);
});

test("reselecting a room keeps an unfinished mission; switching still works", async t => {
  const page = await panel(t);
  await page.evaluate(() => draw({ room: "balcony", open: true }));
  await page.getByRole("button", { name: "阳台", exact: true }).click();
  assert.deepEqual(await page.evaluate(() => changes), []);
  assert.equal(await page.locator(".mission-drawer.open .living-options .selected").count(), 1);
  await page.getByRole("button", { name: "厨房", exact: true }).click();
  assert.deepEqual(await page.evaluate(() => changes), ["kitchen"]);
  assert.equal(await page.locator(".house-character").getAttribute("src"), "/muse/room-layers/living-nanyu-kitchen-home-cook-layer.webp");
});

test("bed layers coexist, persist and stay with the selected companion", async t => {
  const page = await panel(t);
  await page.evaluate(() => draw({ room: "bedroom" }));
  await page.getByRole("button", { name: /毛毯/ }).click();
  await page.getByRole("button", { name: /床前灯/ }).click();
  const layers = page.locator(".bed-surface-blanket, .bed-front-lamp-preview");
  assert.equal(await layers.count(), 2);
  await page.evaluate(() => draw({ room: "bedroom", characterId: "chiyan" }));
  assert.equal(await layers.count(), 0);
  assert.match(await page.locator(".house-character").getAttribute("src"), /living-chiyan-bedroom-home-sit-layer/);
  await page.evaluate(() => draw({ room: "bedroom" }));
  assert.equal(await layers.count(), 2);
  assert.match(await page.evaluate(() => localStorage.getItem("yi.companion:v1:guest:nanyu:bedroomLayers")), /"lamp":true/);
  await page.getByRole("button", { name: /床前灯/ }).click();
  assert.equal(await layers.count(), 1);
});

test("both roles use aligned layers, including the V5 balcony watering sequence", async t => {
  const page = await panel(t);
  for (const characterId of ["nanyu", "chiyan"]) {
    for (const room of ["living", "bedroom", "kitchen", "wardrobe", "balcony"]) {
      await page.evaluate(options => draw(options), { characterId, room });
      const layers = page.locator(".room-canvas img");
      await layers.evaluateAll(images => Promise.all(images.map(image => image.decode())));
      assert.ok(await layers.evaluateAll(images => images.every(image =>
        image.naturalWidth === 1536 && image.naturalHeight === 1024 &&
        image.width === images[0].width && image.height === images[0].height)));
      assert.ok((await page.locator(".house-character").getAttribute("src")).includes(characterId + "-" + room));
    }
    await page.getByRole("button", { name: "展示浇水动作" }).click();
    const files = await page.locator(".room-canvas img").evaluateAll(images => images.map(img => img.src.split("/").pop()));
    assert.deepEqual(files, [
      "room-balcony-day.webp",
      "living-" + characterId + "-balcony-home-water-shadow.webp",
      "balcony-potted-rosemary-layer.webp",
      "living-" + characterId + "-balcony-home-water-char-no-can.webp",
      "balcony-watering-can-" + characterId + "-layer.webp",
      "balcony-water-stream-" + characterId + "-layer.webp",
    ]);
  }
});
