import assert from "node:assert/strict";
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
