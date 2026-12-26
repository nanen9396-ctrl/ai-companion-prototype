import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { preview } from "vite";
import handler from "../api/chat.js";

let browser;
let server;
let origin;
const output = process.env.E2E_OUTPUT;
const font = process.env.E2E_FONT;

before(async () => {
  server = await preview({
    configFile: false,
    envFile: false,
    preview: { host: "127.0.0.1", port: 0 },
  });
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.connectOverCDP(process.env.CHROME_CDP || "http://localhost:29229");
});

after(async () => {
  await browser?.close();
  server?.httpServer.close();
});

for (const width of [390, 1440]) {
  test(`local conversation and recovery at ${width}px`, async (t) => {
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 900 },
      serviceWorkers: "block",
    });
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const posts = [];
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));

    // This test worker never contacts an upstream service.
    t.mock.property(process, "env", { DEEPSEEK_API_KEY: "fixture" });
    t.mock.method(globalThis, "fetch", async (_url, options) => {
      const { messages } = JSON.parse(options.body);
      const knowsCat = messages.some((item) => item.content === "我的猫叫桃子");
      const content = knowsCat ? "它叫桃子。" : "我还不知道。";
      return Response.json({ choices: [{ message: { content } }] });
    });
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (font && url.pathname === "/fixture.woff2") return route.fulfill({ path: font });
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (url.pathname !== "/api/chat") return route.fulfill({ json: { devices: [] } });
      assert.equal(request.method(), "POST");
      const body = request.postDataJSON();
      posts.push(body);
      const text = body.messages.at(-1).content;
      if (text === "网关") return route.fulfill({ status: 502, body: "<html>bad gateway</html>" });
      if (text === "断网") return route.abort();
      if (text === "超时") return;
      await handler({ method: "POST", body }, {
        status(code) {
          return { json: (data) => route.fulfill({ status: code, json: data }) };
        },
      });
    });
    await page.goto(origin);
    const input = page.locator(".composer input");
    const last = page.locator(".chat-window .message p").last();
    async function send(text, expected) {
      const count = posts.length;
      await input.fill(text);
      await input.press("Enter");
      await page.waitForFunction((previous) => {
        const node = document.querySelector(".chat-window .message:last-child");
        return node?.innerText && !node.classList.contains("me") &&
          !document.querySelector(".composer input").disabled && node.innerText !== previous;
      }, text, { timeout: 35000 });
      assert.match(await last.innerText(), expected);
      assert.equal(posts.length, count + 1);
    }

    await send("我的猫叫桃子", /桃子/);
    assert.equal(posts[0].messages.length, 1);
    await page.reload();
    await send("它叫什么？", /桃子/);
    assert.equal(posts[1].messages.length, 3);
    await send("我累了", /^今天辛苦了。/);
    if (output) {
      if (font) {
        await page.addStyleTag({ content: `
          @font-face { font-family: Fixture; src: url(/fixture.woff2); }
          * { font-family: Fixture, sans-serif !important; }
        ` });
        await page.evaluate(() => document.fonts.ready);
      }
      await last.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.screenshot({ path: `${output}/p0-${width}.png` });
    }
    await send("网关", /HTTP 502/);
    await send("断网", /网络/);
    await send("超时", /超时/);
    await send("它叫什么？", /桃子/);
    assert.equal(posts.at(-1).messages.length, 7);
    assert.equal(await page.evaluate(() => Number(localStorage.getItem("ai-companion.freeMessagesSent"))), 4);

    await page.getByRole("button", { name: "查看全部对话" }).click();
    await page.getByRole("button", { name: "开启新对话" }).click();
    await send("它叫什么？", /不知道/);
    assert.equal(posts.at(-1).messages.length, 1);
    await send("打开空调", /不能读取或控制/);
    await send("上海天气", /没查到实时天气/);

    const other = await context.newPage();
    await other.goto(origin);
    await other.evaluate(() => localStorage.setItem("ai-companion.activation", JSON.stringify({ userId: "fixture-B" })));
    await page.waitForFunction(() => !document.body.innerText.includes("上海天气"));
    await send("它叫什么？", /不知道/);
    assert.equal(posts.at(-1).userId, "fixture-B");
    assert.equal(posts.at(-1).messages.length, 1);
    for (let i = 1; i <= 13; i++) await send(`第${i}轮`, /不知道/);
    const recent = posts.at(-1).messages;
    assert.equal(recent.length, 25);
    assert.equal(recent[0].content, "第1轮");
    assert.equal(recent.at(-1).content, "第13轮");
    assert.ok(recent.every((item, i) => item.role === (i % 2 ? "assistant" : "user")));
    assert.deepEqual(errors, []);
  });
}

for (const width of [390, 1440]) {
  test("SSE recovery " + width, async t => {
    const context = await browser.newContext({ viewport: { width, height: 844 } });
    t.after(() => context.close());
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith("/api/")) return route.fulfill({ json: {} });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(4000);
    await page.addInitScript(() => {
      const original = window.fetch;
      window.posts = [];
      window.fetch = async (url, options) => {
        if (url !== "/api/chat") return original(url, options);
        const { messages } = JSON.parse(options.body);
        window.posts.push(messages);
        return new Response(new ReadableStream({
          start(controller) {
            window.emit = data => controller.enqueue(new TextEncoder().encode("data: " + JSON.stringify(data) + "\n\n"));
            window.emit({ delta: "第一句。" });
            if (messages.at(-1).content === "断流") controller.close();
          },
        }), { headers: { "Content-Type": "text/event-stream" } });
      };
    });
    await page.goto(origin);
    const input = page.locator(".composer input");
    for (const text of ["取消", "断流", "恢复"]) {
      await input.fill(text);
      const start = performance.now();
      await input.press("Enter");
      if (text !== "断流") {
        await page.locator(".typing").getByText("第一句。").waitFor();
        const latency = performance.now() - start;
        t.diagnostic("first visible delta " + latency.toFixed(1) + "ms");
        assert.ok(latency < 1500);
        if (text === "取消") await page.getByLabel("停止接收").click();
        else await page.evaluate(() => window.emit({ done: true }));
      }
      await page.locator(".composer input:enabled").waitFor();
    }
    const posts = await page.evaluate(() => window.posts);
    assert.equal(posts.length, 3);
    assert.equal(posts[2].length, 1);
  });
}

for (const width of [390, 1440]) {
  test("memory confirmation " + width, async t => {
    const context = await browser.newContext({ viewport: { width, height: 844 } });
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(4000);
    const posts = [];
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (url.pathname === "/api/chat") posts.push(route.request().postDataJSON());
      return route.fulfill({ json: { reply: "好。" } });
    });
    await page.goto(origin);
    const input = page.locator(".composer input");
    async function enter(text) {
      await input.fill(text);
      await input.press("Enter");
    }
    await enter("记住我喜欢绿茶");
    await page.locator(".preference-card").getByText("取消").click();
    await page.evaluate(() => {
      const record = { text: "合成记录", date: "10:30" };
      localStorage.setItem("ai-companion.memories:guest", JSON.stringify([record, record]));
    });
    await enter("记住我的密码");
    await page.getByText(/暂未保存/).first().waitFor();
    await enter("记住我喜欢绿茶");
    await page.getByText("长期记住").click();
    assert.equal(posts.length, 0);
    await page.reload();
    await enter("喝什么");
    await page.locator(".composer input:enabled").waitFor();
    assert.equal(posts[0].confirmedPreference, "我喜欢绿茶");
    const like = page.locator(".chat-window").getByRole("button", { name: "喜欢", exact: true }).last();
    await like.click();
    await like.click();
    assert.equal(await like.getAttribute("aria-pressed"), "true");
    const ratings = await page.evaluate(() => JSON.parse(sessionStorage.getItem("ai-companion.feedback:guest")));
    assert.deepEqual(Object.values(ratings), ["like"]);
    await page.goto(origin + "/?tab=record&view=memory");
    await page.getByText("删除记录").first().click();
    await page.getByText("删除记录").nth(1).waitFor({ state: "detached" });
    assert.equal(await page.getByText("删除记录").count(), 1);
    await page.getByText("删除记忆").click();
    await page.goto(origin);
    await enter("喝什么");
    await page.locator(".composer input:enabled").waitFor();
    assert.equal(posts[1].confirmedPreference, undefined);
  });
}

test("authorizing a foreground ritual shows one greeting in its window", async t => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  t.after(() => context.close());
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || url.pathname.startsWith("/api/")) return route.abort();
    return route.continue();
  });
  const page = await context.newPage();
  const time = new Date(2026, 11, 26, 8, 5);
  await page.clock.setFixedTime(time);
  await page.goto(origin + "/?tab=me");
  await page.evaluate(() => sessionStorage.setItem("ai-companion.memories:guest:confirmed", JSON.stringify([
    { text: "我喜欢绿茶", topic: "饮品", term: "long", saved: Date.now() },
  ])));
  await page.getByText("每日仪式与关系进度").click();
  await page.getByText("开启关系进度").click();
  await page.getByText("初识进度 0/3").waitFor();
  await page.getByText("关闭并清除关系进度").click();
  await page.getByLabel("允许在首页显示早晚问候").check();
  await page.getByText("保存问候设置").click();
  await page.goto(origin);
  await page.getByText(/早安。你之前确认过/).waitFor({ timeout: 6000 });
  await page.reload();
  await page.locator(".chat-preview").waitFor();
  assert.equal(await page.getByText(/早安。你之前确认过/).count(), 0);
});

for (const width of [390, 1440]) {
  test(`private confirmed album ${width}`, async t => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: "block", acceptDownloads: true });
    t.after(() => context.close());
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || url.pathname.startsWith("/api/")) return route.abort();
      return route.continue();
    });
    const page = await context.newPage();
    await page.goto(origin);
    const input = page.locator(".composer input");
    await input.fill("记住我喜欢绿茶");
    await input.press("Enter");
    await page.getByText("长期记住").click();
    await page.goto(origin + "/?tab=record&view=memory");
    await page.getByRole("button", { name: "记忆相册" }).click();
    const album = page.getByRole("region", { name: "已确认记忆相册" });
    await album.getByText("我喜欢绿茶").waitFor();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "导出相册 JSON" }).click(),
    ]);
    const data = JSON.parse(await readFile(await download.path(), "utf8"));
    assert.deepEqual(data.entries.map(entry => entry.text), ["我喜欢绿茶"]);
    await album.getByRole("button", { name: "从相册和提示中删除" }).click();
    await album.getByText("暂无已确认的记忆。").waitFor();
    const [deleted] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "导出相册 JSON" }).click()]);
    const empty = JSON.parse(await readFile(await deleted.path(), "utf8"));
    assert.deepEqual(empty.entries, []);
    await page.reload();
    await page.getByRole("button", { name: "记忆相册" }).click();
    await page.getByText("暂无已确认的记忆。").waitFor();
  });
}

for (const width of [390, 1440]) {
  test(`two optional fiction paths ${width}`, async t => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: "block" });
    t.after(() => context.close());
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || url.pathname.startsWith("/api/")) return route.abort();
      return route.continue();
    });
    const page = await context.newPage();
    await page.goto(origin + "/?tab=record&view=story");
    for (const title of ["南屿 · 雨天咖啡馆", "南屿 · 深夜便利店"]) {
      await page.getByRole("button", { name: title }).click();
      const story = page.getByRole("region", { name: "虚构分支故事" });
      await story.getByText(/AI 虚构情境/).waitFor();
      const panel = story.locator(".story-scene");
      const choices = panel.locator("button");
      const start = await panel.locator("p").innerText();
      const routes = [];
      const endings = [];
      for (const first of [0, 1]) {
        await choices.nth(first).click();
        routes.push(await choices.first().innerText());
        for (let step = 1; step < 10; step++) await choices.first().click();
        assert.equal(await choices.count(), 2);
        endings.push(await panel.locator("p").innerText());
        await story.getByRole("button", { name: "重新开始" }).click();
        assert.equal(await panel.locator("p").innerText(), start);
      }
      assert.notEqual(routes[0], routes[1]);
      assert.notEqual(endings[0], endings[1]);
      if (title.includes("便利店")) {
        for (let step = 0; step < 4; step++) await choices.first().click();
        await story.getByText("关上故事", { exact: true }).click();
      } else {
        await choices.first().click();
        await story.getByText("退出故事").click();
      }
      await story.getByRole("button", { name: title }).waitFor();
      assert.equal(await panel.count(), 0);
    }
    await page.reload();
    await page.getByRole("button", { name: "南屿 · 雨天咖啡馆" }).waitFor();
  });
}

async function localRecordPage(t, width, view) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: "block" });
  t.after(() => context.close());
  const requests = [];
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || url.pathname.startsWith("/api/")) {
      requests.push(url.pathname);
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5500);
  await page.goto(origin + "/?tab=record&view=" + view);
  return { page, requests };
}

for (const width of [390, 1440]) {
  test("optional journal " + width, async t => {
    const { page, requests } = await localRecordPage(t, width, "checkin");
    const panel = page.getByRole("region", { name: "自愿打卡" });
    const button = name => panel.getByRole("button", { name, exact: true });
    await panel.getByLabel("心情").selectOption("轻松");
    await button("跳过并退出").click();
    await page.reload();
    assert.equal(await panel.getByLabel("心情").inputValue(), "");
    await panel.getByLabel("作息").selectOption("早睡");
    await button("保存今日状态").click();
    await button("一起观察天空").click();
    await button("今天完成了").click();
    await button("今天完成了").click();
    await page.reload();
    await panel.getByText(/共 1 天/).waitFor();
    await panel.getByText(/· 早睡/).waitFor();
    await button("删除状态").click();
    await button("撤销打卡").click();
    await button("退出并清除目标").click();
    await page.reload();
    await button("一起观察天空").waitFor();
    assert.equal(await button("删除状态").count(), 0);
    assert.ok(!requests.includes("/api/chat"));
  });

  test("local voice demo " + width, async t => {
    const { page, requests } = await localRecordPage(t, width, "memory");
    await page.addInitScript(() => {
      window.voiceCaptureCalls = 0;
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        value: () => {
          window.voiceCaptureCalls++;
          throw new Error("The voice demo must not capture audio");
        },
      });
    });
    await page.reload();
    await page.getByRole("button", { name: "模拟语音", exact: true }).click();
    const panel = page.getByRole("region", { name: "本地模拟语音" });
    const button = name => panel.getByRole("button", { name, exact: true });
    const start = button("开始模拟录音");
    await start.click();
    await panel.getByRole("status").getByText("正在模拟录音…").waitFor();
    await button("结束并查看示例转写").click();
    await panel.getByText(/示例转写 · 今天想聊一聊下雨的声音/).waitFor();
    await panel.getByText(/示例回复 · 听起来很适合慢下来/).waitFor();
    const play = button("模拟播放回复");
    await play.click();
    await panel.getByRole("status").getByText("正在模拟播放…").waitFor();
    await play.waitFor();
    await play.click();
    await button("停止模拟播放").click();
    await play.click();
    await button("清除模拟记录").click();
    await start.waitFor();
    assert.equal(await panel.getByText(/示例转写 ·/).count(), 0);
    await start.click();
    await button("退出模拟语音").click();
    assert.equal(await panel.count(), 0);
    await page.getByRole("button", { name: "模拟语音", exact: true }).click();
    await start.waitFor();
    assert.equal(await page.evaluate(() => window.voiceCaptureCalls), 0);
    assert.ok(!requests.some(path => path.startsWith("/api/")));
  });
}

for (const width of [390, 1440]) {
  test(`companion conversation and memory separation ${width}`, async t => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: "block" });
    t.after(() => context.close());
    const posts = [];
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (url.pathname === "/api/chat") posts.push(route.request().postDataJSON());
      return route.fulfill({ json: { reply: "合成回复" } });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    await page.goto(origin);
    const picker = page.getByLabel("切换角色");
    const input = page.locator(".composer input");
    async function enter(text) {
      await input.fill(text);
      await input.press("Enter");
      if (text.startsWith("记住")) await page.getByText("长期记住").click();
      else await page.locator(".composer input:enabled").waitFor();
    }
    assert.equal(await picker.inputValue(), "nanyu");
    await enter("记住我喜欢绿茶");
    await enter("南屿喝什么");
    assert.equal(posts[0].confirmedPreference, "我喜欢绿茶");
    await picker.selectOption("chiyan");
    assert.equal(await page.locator(".chat-window .message").count(), 0);
    await enter("迟砚喝什么");
    assert.equal(posts[1].characterId, "chiyan");
    assert.equal(posts[1].messages.length, 1);
    assert.equal(posts[1].confirmedPreference, undefined);
    await enter("记住我喜欢咖啡");
    await page.reload();
    assert.equal(await picker.inputValue(), "chiyan");
    await enter("喝什么好");
    assert.equal(posts[2].confirmedPreference, "我喜欢咖啡");
    assert.deepEqual(posts[2].messages.map(m => m.content), ["迟砚喝什么", "合成回复", "喝什么好"]);
    await picker.selectOption("nanyu");
    await enter("喝什么呢");
    assert.equal(posts[3].confirmedPreference, "我喜欢绿茶");
    assert.deepEqual(posts[3].messages.map(m => m.content), ["南屿喝什么", "合成回复", "喝什么呢"]);
    assert.equal(await page.evaluate(() => Number(localStorage.getItem("ai-companion.freeMessagesSent"))), 4);
  });
}

for (const width of [390, 1440]) {
  test(`outfit and background persistence and reset ${width}`, async t => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: "block" });
    t.after(() => context.close());
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      return url.origin === origin && !url.pathname.startsWith("/api/") ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    await page.goto(origin);
    const picker = page.getByLabel("切换角色");
    const stage = page.locator(".model-stage");
    const click = name => stage.getByRole("button", { name, exact: true }).click();
    async function check(image, scene) {
      const portrait = stage.locator("img");
      await portrait.evaluate(img => img.decode());
      assert.equal(await portrait.getAttribute("src"), "/assets/" + image + ".png");
      const css = await stage.evaluate(el => window.getComputedStyle(el).backgroundImage);
      if (scene) {
        assert.ok(css.includes(scene));
        await stage.evaluate(async (_, asset) => {
          const background = new window.Image();
          background.src = "/assets/" + asset + ".png";
          await background.decode();
        }, scene);
      } else assert.ok(!css.includes("url("));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    }
    await check("smart-butler-xiaxiaoyin");
    await click("换装与场景");
    await click("月夜贵族");
    await click("日光客厅");
    await click("完成");
    await check("model-noble-hero", "living-house-day");
    await picker.selectOption("chiyan");
    await check("model-listening");
    await click("换装与场景");
    await click("叠穿马甲");
    await click("夜色厨房");
    await page.reload();
    await check("model-concern", "living-kitchen");
    await click("换装与场景");
    await click("恢复默认");
    await check("model-listening");
    await picker.selectOption("nanyu");
    await check("model-noble-hero", "living-house-day");
    await click("换装与场景");
    await click("恢复默认");
    await page.reload();
    await check("smart-butler-xiaxiaoyin");
  });
}

test("switching roles retains the account's schedule, setup and full in-memory transcript", async t => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/activate") {
      const profile = route.request().postDataJSON().profile;
      return route.fulfill({ json: { userId: "fixture-account", needsProfile: !profile, profile } });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { reply: "合成回复" } });
    return route.continue();
  });
  await page.goto(origin);
  await page.getByRole("button", { name: "我的" }).click();
  await page.locator("#activation-code").fill("FIXTURE");
  await page.getByRole("button", { name: "兑换" }).click();
  await page.getByRole("dialog", { name: "完善陪伴资料" }).getByPlaceholder("例如：南南").fill("合成昵称");
  await page.getByRole("button", { name: "保存并开始" }).click();
  await page.getByRole("button", { name: "记录", exact: true }).click();
  await page.getByRole("button", { name: "今日安排", exact: true }).click();
  await page.getByLabel("安排内容").fill("模拟散步");
  await page.locator(".schedule-add").getByRole("button", { name: "添加" }).click();
  await page.getByRole("button", { name: "首页", exact: true }).click();
  await page.getByLabel("切换角色").selectOption("chiyan");
  assert.equal(await page.getByRole("dialog", { name: "完善陪伴资料" }).count(), 0);
  await page.getByRole("button", { name: "记录", exact: true }).click();
  await page.getByRole("button", { name: "今日安排", exact: true }).click();
  await page.locator(".task-list").getByText("模拟散步").waitFor();
  await page.getByRole("button", { name: "首页", exact: true }).click();
  await page.getByLabel("切换角色").selectOption("nanyu");
  await page.getByRole("button", { name: "记录", exact: true }).click();
  await page.locator(".task-list").getByText("模拟散步").waitFor();

  await page.evaluate(() => {
    const messages = Array.from({ length: 85 }, (_, i) => ({
      from: i % 2 ? "him" : "me", text: "合成消息 " + i, time: "10:00",
    }));
    sessionStorage.setItem("ai-companion.messages:user:fixture-account", JSON.stringify(messages));
  });
  await page.reload();
  await page.getByRole("button", { name: "查看全部对话" }).click();
  await page.getByRole("dialog", { name: "全部对话" }).getByText("合成消息 84").waitFor();
  await page.getByRole("dialog", { name: "全部对话" }).getByRole("button", { name: "关闭" }).click();
  await page.getByLabel("切换角色").selectOption("chiyan");
  await page.getByLabel("切换角色").selectOption("nanyu");
  await page.getByRole("button", { name: "查看全部对话" }).click();
  await page.getByRole("dialog", { name: "全部对话" }).getByText("合成消息 5", { exact: true }).waitFor();
});
