import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = new URL("../miniprogram/", import.meta.url);

async function text(path) {
  return readFile(new URL(path, root), "utf8");
}

async function directorySize(path) {
  let total = 0;
  for (const name of await readdir(path)) {
    const item = join(path, name);
    const info = await stat(item);
    total += info.isDirectory() ? await directorySize(item) : info.size;
  }
  return total;
}

test("mini program folder can be imported directly into WeChat DevTools", async () => {
  const project = JSON.parse(await text("project.config.json"));
  const app = JSON.parse(await text("app.json"));

  assert.equal(project.compileType, "miniprogram");
  assert.equal(project.miniprogramRoot, "./");
  assert.ok(project.appid);

  for (const entry of ["app.js", "app.json", "app.wxss", "sitemap.json"]) {
    await stat(fileURLToPath(new URL(entry, root)));
  }
  for (const page of app.pages) {
    for (const extension of ["js", "json", "wxml", "wxss"]) {
      await stat(fileURLToPath(new URL(`${page}.${extension}`, root)));
    }
  }
});

test("tourist AppID imports can reach the API and surface WeChat network diagnostics", async () => {
  const project = JSON.parse(await text("project.config.json"));
  const privateProject = JSON.parse(await text("../tests/fixtures/mini-local.json"));
  const request = await text("utils/request.js");

  assert.equal(project.setting.urlCheck, false);
  assert.equal(privateProject.setting.urlCheck, false);
  assert.match(request, /fail\(failure\)/);
  assert.match(request, /failure\?\.errMsg/);
  assert.match(request, /合法域名/);
});

test("mini program home uses the latest cinematic scenes and character states", async () => {
  const config = await text("config.js");
  const logic = await text("pages/home/index.js");
  const page = await text("pages/home/index.wxml");

  for (const asset of [
    "home-scene-morning.png",
    "home-scene-day.png",
    "home-scene-dusk.png",
    "home-scene-night.png",
    "home-character-calm.png",
    "home-character-warm.png",
    "home-character-concern.png",
    "home-character-guard.png",
    "home-character-butler.png",
  ]) {
    assert.match(config, new RegExp(asset.replace(".", "\\.")));
  }
  assert.match(logic, /getHomeTimePhase/);
  assert.match(logic, /inferHomeWeather/);
  assert.match(page, /home-scene-background/);
  assert.match(page, /home-scene-character/);
  assert.match(page, /bindtap="respondToPortrait"/);
});

test("mini program home includes the latest quiet chibi actions and emoji composer", async () => {
  const config = await text("config.js");
  const logic = await text("pages/home/index.js");
  const page = await text("pages/home/index.wxml");
  const styles = await text("pages/home/index.wxss");

  for (const asset of ["chibi-nanyu.png", "chibi-hand.png", "chibi-pat.png", "chibi-stay.png"]) {
    assert.match(config, new RegExp(asset.replace(".", "\\.")));
  }
  for (const label of ["抱抱我", "牵牵手", "摸摸头", "陪我一会儿"]) assert.match(logic, new RegExp(label));
  assert.match(logic, /triggerComfortAction/);
  assert.match(logic, /storage\.keys\.memories/);
  assert.match(page, /appendEmoji/);
  assert.match(styles, /3\.2s/);
});

test("mini program exposes the four core product tabs", async () => {
  const config = JSON.parse(await text("app.json"));
  assert.deepEqual(config.pages, [
    "pages/home/index",
    "pages/record/index",
    "pages/living/index",
    "pages/me/index",
  ]);
  assert.deepEqual(config.tabBar.list.map((item) => item.text), ["首页", "记录", "共同生活", "我的"]);
});

test("mini program uses native authenticated requests for every core API", async () => {
  const request = await text("utils/request.js");
  const home = await text("pages/home/index.js");
  const record = await text("pages/record/index.js");
  const living = await text("pages/living/index.js");
  const me = await text("pages/me/index.js");

  assert.match(request, /wx\.request\s*\(/);
  assert.match(request, /Authorization/);
  assert.match(request, /x-anonymous-id/i);
  assert.match(home, /\/api\/chat/);
  assert.match(record, /\/api\/reminders/);
  assert.match(living, /\/api\/content/);
  assert.match(me, /\/api\/activate/);
  assert.doesNotMatch([request, home, record, living, me].join("\n"), /\bfetch\s*\(|localStorage|document\.|window\./);
});

test("mini program keeps its package light and remote media secure", async () => {
  const config = await text("config.js");
  assert.match(config, /https:\/\/ai-companion-prototype-eta\.vercel\.app/);
  const size = await directorySize(fileURLToPath(new URL(".", root)));
  assert.ok(size < 2 * 1024 * 1024, `mini program package is ${size} bytes`);
});

test("mini program personal center leads unactivated users to the five-yuan offer", async () => {
  const page = await text("pages/me/index.wxml");
  const logic = await text("pages/me/index.js");
  const offerIndex = page.indexOf('class="purchase-offer surface"');

  assert.ok(offerIndex >= 0, "mini program purchase offer should exist");
  assert.ok(offerIndex < page.indexOf('class="profile-hero"'));
  assert.match(page, /购买激活码/);
  assert.match(page, /¥5/);
  assert.match(page, /一次购买，永久使用/);
  assert.match(page, /open-type="share"/);
  assert.match(logic, /onShareAppMessage\(\)/);
});

test("mini program exposes a visible build version for cache diagnosis", async () => {
  const config = await text("config.js");
  const logic = await text("pages/me/index.js");
  const page = await text("pages/me/index.wxml");

  assert.match(config, /version:\s*"2026\.07\.18-mini\.2"/);
  assert.match(logic, /appVersion:\s*version/);
  assert.match(page, /\{\{appVersion\}\}/);
});
