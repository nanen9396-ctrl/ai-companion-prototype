import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { livingMissions } from "../src/livingGame.js";

const origin = process.env.YIBAN_FIXTURE_ORIGIN || "http://127.0.0.1:4188";
let browser;
before(async () => {
  browser = await chromium.connectOverCDP(process.env.CHROME_CDP || "http://127.0.0.1:29229");
});
after(() => browser?.close());

async function fixture(width, roomCatalog = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", acceptDownloads: true });
  const requests = [];
  const unexpected = [];
  const states = new Map();
  let stateRead = 0;
  let chatMode = "normal";
  let remaining = 10;
  let abortResponse;
  await context.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) {
      unexpected.push(url.origin);
      return route.abort();
    }
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const headers = req.headers();
    const body = req.postData() ? req.postDataJSON() : null;
    const account = headers.authorization === "Bearer fixture-session-a" ? "account-a"
      : headers.authorization === "Bearer fixture-session-b" ? "account-b" : null;
    requests.push({ path: url.pathname, method: req.method(), body, headers, query: url.search });
    const reply = (json, status = 200) => route.fulfill({ status, json });

    if (url.pathname === "/api/session") {
      if (!account) return reply({}, 401);
      if (req.method() === "DELETE") return reply({ ok: true });
      return reply({ active: true, userId: account, sessionExpiresAt: "2099-12-01", sessions: [] });
    }
    if (url.pathname === "/api/activate") {
      const first = body.code === "FIXTURE-A";
      return reply({ userId: first ? "account-a" : "account-b", sessionToken: first ? "fixture-session-a" : "fixture-session-b",
        sessionExpiresAt: "2099-12-01", profile: { nickname: first ? "合成账号甲" : "合成账号乙" }, needsProfile: false });
    }
    if (url.pathname === "/api/state") {
      if (!account) return reply({}, 401);
      if (req.method() === "PUT") {
        states.set(account, body.changes ? { ...states.get(account), ...body.state } : body.state);
        return reply({ state: body.state });
      }
      if (req.method() === "DELETE") {
        states.delete(account);
        return reply({ ok: true });
      }
      stateRead++;
      return reply({ state: states.get(account) || null });
    }
    if (url.pathname === "/api/account") {
      if (!account) return reply({}, 401);
      if (req.method() === "DELETE") {
        assert.equal(body.confirmation, "DELETE");
        states.delete(account);
        return reply({ ok: true });
      }
      if (url.searchParams.has("export")) return reply({ profile: { nickname: "合成导出" }, data: [] });
      return reply({ profile: { nickname: account === "account-a" ? "合成账号甲" : "合成账号乙" } });
    }
    if (url.pathname === "/api/chat") {
      if (chatMode === "broken") return route.fulfill({ status: 502, contentType: "text/html", body: "<h1>mock gateway response</h1>" });
      if (chatMode === "pending") return new Promise(resolve => {
        abortResponse = () => route.abort().catch(() => {}).finally(resolve);
      });
      if (!account) remaining--;
      const text = body.messages.at(-1).content;
      const value = { reply: (body.characterId === "chiyan" ? "迟砚" : "南屿") + "示例答复：" + text, ...(!account && { anonymousRemaining: remaining }) };
      if (chatMode === "sse") return route.fulfill({
        contentType: "text/event-stream",
        body: "data: " + JSON.stringify({ delta: "示例" }) + "\n\ndata: " + JSON.stringify({ ...value, done: true }) + "\n\n",
      });
      return reply(value);
    }
    if (url.pathname === "/api/payment") {
      return reply({ status: "fulfilled", activationCode: "FIXTURE-B" });
    }
    if (url.pathname === "/api/devices") return reply({ devices: [{ id: "fixture-light", device_name: "合成灯", device_type: "灯", status: "off" }] });
    if (url.pathname === "/api/shop") return reply({ catalog: [], purchases: [] });
    if (url.pathname === "/api/reminders") return reply({ reminders: [], notifications: [], jobs: [] });
    if (url.pathname === "/api/content") {
      const ids = roomCatalog[url.searchParams.get("scene")] || [];
      return reply({ items: livingMissions.filter(mission => ids.includes(mission.id)), missions: [] });
    }
    unexpected.push(url.pathname);
    return reply({}, 404);
  });
  const errors = [];
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem("ai-companion.privacyAccepted", "true");
    localStorage.setItem("ai-companion.home-bgm-muted", "true");
  });
  return { context, page, requests, unexpected, states, errors, stateReads: () => stateRead,
    setMode: mode => { chatMode = mode; }, release: () => abortResponse?.() };
}

function nav(page, name) {
  return page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name, exact: true }).click();
}
async function send(page, message) {
  const input = page.getByRole("textbox", { name: /^输入给/ });
  await input.fill(message);
  await input.press("Enter");
}
async function expectText(page, text) {
  await page.getByText(text, { exact: true }).first().waitFor();
}
async function localSetup(page, storage) {
  await page.goto(origin);
  await page.evaluate(values => {
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, JSON.stringify(value));
  }, storage);
  await page.reload();
}
function activation(userId, token) {
  return { userId, sessionToken: token, cloudDurable: true };
}

for (const width of [390, 1440]) {
  test(`integration on ${width}px keeps role isolation, records, mock chat and scenes`, { timeout: 85000 }, async () => {
    const f = await fixture(width);
    const { page, requests } = f;
    try {
      await page.goto(origin);
      await page.getByRole("button", { name: "更多对话选项" }).click();
      await page.getByRole("button", { name: "想听你的声音" }).click();
      await expectText(page, "语音点播暂未接入。");
      assert.equal(requests.filter(req => req.path === "/api/chat").length, 0);
      f.setMode("sse");
      await send(page, "记住我喜欢绿茶");
      await page.getByRole("button", { name: "长期记住" }).click();
      await send(page, "你推荐什么饮品");
      await expectText(page, "南屿示例答复：你推荐什么饮品");
      assert.equal(requests.at(-1).body.memory, "我喜欢绿茶");
      assert.ok(requests.at(-1).headers["x-anonymous-id"]);
      assert.equal(requests.at(-1).headers.accept, "text/event-stream");
      const anonymous = requests.at(-1).headers["x-anonymous-id"];
      await page.getByRole("button", { name: "喜欢", exact: true }).click();
      assert.equal(await page.getByRole("button", { name: "喜欢", exact: true }).getAttribute("aria-pressed"), "true");
      await page.getByRole("combobox", { name: "切换角色" }).selectOption("chiyan");
      await page.getByText("换装与场景", { exact: true }).click();
      await page.getByRole("combobox", { name: "换装" }).selectOption("vest");
      await page.getByRole("combobox", { name: "场景" }).selectOption("night");
      assert.match(await page.locator(".model-stage img.home-scene-character").getAttribute("src"), /home-chiyan-vest-/);
      assert.match(await page.locator(".model-stage img.home-scene-background").getAttribute("src"), /night/);
      await page.reload();
      assert.equal(await page.getByRole("combobox", { name: "切换角色" }).inputValue(), "chiyan");
      await page.getByText("换装与场景", { exact: true }).click();
      assert.equal(await page.getByRole("combobox", { name: "换装" }).inputValue(), "vest");
      assert.equal(await page.getByRole("combobox", { name: "场景" }).inputValue(), "night");
      await page.getByRole("button", { name: "撤销场景" }).click();
      assert.equal(await page.getByRole("combobox", { name: "场景" }).inputValue(), "auto");
      await page.getByRole("button", { name: "恢复默认" }).click();
      assert.equal(await page.getByRole("combobox", { name: "场景" }).inputValue(), "auto");

      f.setMode("normal");
      await send(page, "你推荐什么饮品");
      await expectText(page, "迟砚示例答复：你推荐什么饮品");
      const chiyan = requests.filter(request => request.path === "/api/chat").at(-1);
      assert.equal(chiyan.headers["x-anonymous-id"], anonymous);
      assert.equal(chiyan.body.characterId, "chiyan");
      assert.equal(chiyan.body.memory, undefined);
      assert.equal(chiyan.body.messages.length, 1);

      await nav(page, "记录");
      await page.getByRole("button", { name: "状态打卡" }).click();
      await page.getByRole("region", { name: "自愿打卡" }).getByRole("combobox", { name: "心情" }).selectOption({ index: 1 });
      await page.getByRole("button", { name: "保存今日状态" }).click();
      await expectText(page, "已保存今天的状态");
      await page.getByRole("button", { name: "删除状态" }).click();

      await page.getByRole("button", { name: "模拟语音", exact: true }).click();
      await page.getByRole("button", { name: "开始模拟录音" }).click();
      await page.getByRole("button", { name: "结束并查看示例转写" }).click();
      await page.getByText(/^示例转写 ·/).waitFor();
      await page.getByRole("button", { name: "退出模拟语音" }).click();

      await page.getByRole("button", { name: "分支故事" }).click();
      await page.getByRole("button", { name: "南屿 · 雨天咖啡馆" }).click();
      await page.getByRole("button", { name: "坐在窗边" }).click();
      await page.getByRole("button", { name: "画鸟屋" }).waitFor();
      await page.getByRole("button", { name: "重新开始" }).click();
      await page.getByRole("button", { name: "看看书架" }).click();
      await page.getByRole("button", { name: "辨认站名" }).waitFor();
      await page.getByRole("button", { name: "退出故事" }).click();

      await nav(page, "首页");
      await page.getByRole("combobox", { name: "切换角色" }).selectOption("nanyu");
      await expectText(page, "南屿示例答复：你推荐什么饮品");
      await nav(page, "记录");
      await page.getByRole("button", { name: "记忆时间线" }).click();
      await page.getByRole("button", { name: "记忆相册", exact: true }).click();
      const downloaded = page.waitForEvent("download");
      await page.getByRole("button", { name: "导出相册 JSON" }).click();
      const entry = JSON.parse(await readFile(await (await downloaded).path(), "utf8")).entries[0];
      assert.equal(entry.text, "我喜欢绿茶");
      await page.getByRole("button", { name: "从相册和提示中删除" }).click();
      await expectText(page, "这条记忆已删除。");
      await nav(page, "首页");
      await page.getByRole("button", { name: "新对话" }).click();
      f.setMode("broken");
      await send(page, "失败用例");
      await page.getByText(/HTTP 502/).waitFor();
      const attempt = requests.filter(request => request.path === "/api/chat").at(-1);
      assert.equal(attempt.body.memory, undefined);
      assert.equal(attempt.body.messages.length, 1);
      f.setMode("normal");
      await page.getByRole("button", { name: "手动重试" }).click();
      await expectText(page, "南屿示例答复：失败用例");
      assert.equal(await page.getByText("失败用例", { exact: true }).count(), 1);
      assert.deepEqual(f.errors, []);
      assert.deepEqual(f.unexpected, []);
    } finally {
      await f.context.close();
    }
  });
}

test("verified account owns local state, preserves cloud records and supports privacy operations", { timeout: 75000 }, async () => {
  const f = await fixture(390);
  const { page, requests, states } = f;
  states.set("account-a", { messages: [{ from: "him", text: "甲的历史云记录", time: "12:00" }],
    memories: [], preferences: ["gentle"], tasks: [{ id: "fixture-task", title: "原有待办", time: "12:50", done: false }] });
  try {
    await localSetup(page, {
      "ai-companion.activation": activation("unverified-id", "fixture-session-a"),
      "ai-companion.messages": [{ from: "him", text: "无归属的旧缓存" }],
    });
    await expectText(page, "甲的历史云记录");
    assert.equal(await page.getByText("无归属的旧缓存").count(), 0);
    await page.getByRole("combobox", { name: "切换角色" }).selectOption("chiyan");
    await send(page, "甲迟砚的本机记录");
    await expectText(page, "迟砚示例答复：甲迟砚的本机记录");
    assert.equal(await page.getByText("甲的历史云记录").count(), 0);
    const chat = requests.filter(request => request.path === "/api/chat").at(-1);
    assert.equal(chat.headers.authorization, "Bearer fixture-session-a");
    assert.ok(!Object.hasOwn(chat.body, "userId"));
    assert.equal(chat.body.livingContext.activeRoom, "living");
    await nav(page, "记录");
    await page.getByRole("button", { name: "今日安排" }).first().click();
    await expectText(page, "原有待办");
    await nav(page, "我的");
    await page.getByRole("button", { name: "数据", exact: true }).click();
    const claim = page.getByRole("button", { name: "迁入本机归档" });
    await claim.waitFor();
    assert.equal(await claim.isDisabled(), true);
    await page.getByRole("checkbox", { name: "我确认这些旧记录属于我" }).check();
    await claim.click();
    await expectText(page, "已归档在本机，可随账号数据导出。");
    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: "导出我的数据" }).click();
    const exported = JSON.parse(await readFile(await (await downloaded).path(), "utf8"));
    assert.ok(JSON.stringify(exported.localDeviceState.companions).includes("甲迟砚的本机记录"));
    assert.ok(!JSON.stringify(exported).includes("fixture-session-a"));
    assert.equal(exported.localDeviceState.companions["nanyu:archive"].messages[0].text, "无归属的旧缓存");
    assert.ok(!JSON.stringify(states.get("account-a")).includes("无归属的旧缓存"));
    assert.ok(!JSON.stringify(states.get("account-a")).includes("甲迟砚的本机记录"));
    await page.getByRole("button", { name: "退出当前账号" }).click();
    await page.waitForFunction(() => !localStorage.getItem("ai-companion.activation"));
    await localSetup(page, { "ai-companion.activation": activation("account-b", "fixture-session-b") });
    await page.getByRole("combobox", { name: "切换角色" }).selectOption("chiyan");
    assert.equal(await page.getByText("迟砚示例答复：甲迟砚的本机记录").count(), 0);
    await send(page, "乙迟砚的本机记录");
    await expectText(page, "迟砚示例答复：乙迟砚的本机记录");
    await nav(page, "我的");
    await page.getByRole("button", { name: "数据", exact: true }).click();
    await page.getByRole("button", { name: "清空陪伴记录", exact: true }).click();
    await page.waitForFunction(() => !Object.entries(localStorage).some(([key, value]) =>
      key.includes("account:account-b:") && value.includes("乙迟砚的本机记录")));
    assert.ok(requests.some(request => request.path === "/api/state" && request.method === "DELETE"));
    assert.ok(await page.evaluate(() => Object.entries(localStorage).some(([key, value]) =>
      key.includes("account:account-a:") && value.includes("甲迟砚的本机记录"))));
    assert.deepEqual(f.errors, []);
    assert.deepEqual(f.unexpected, []);
  } finally {
    await f.context.close();
  }
});

test("cancellation and payment return retain the original protocol", { timeout: 30000 }, async () => {
  const f = await fixture(390);
  try {
    const { page, requests } = f;
    await page.goto(origin);
    f.setMode("pending");
    await send(page, "等一个较长的回复");
    await page.getByRole("button", { name: "停止接收" }).click();
    f.release();
    await page.getByText(/已停止接收/).waitFor();
    assert.equal(await page.getByText("等一个较长的回复", { exact: true }).count(), 1);
    f.setMode("normal");
    await page.getByRole("button", { name: "手动重试" }).click();
    await expectText(page, "南屿示例答复：等一个较长的回复");
    assert.equal(requests.filter(request => request.path === "/api/chat").length, 2);
    await page.evaluate(() => localStorage.setItem("ai-companion.paymentOrder", JSON.stringify({
      orderId: "synthetic-purchase", checkoutToken: "synthetic-return-token", kind: "activation", status: "pending",
    })));
    await page.goto(origin + "/?payment=return");
    await page.getByText("已激活专属席位").waitFor();
    const order = requests.find(request => request.path === "/api/payment" && request.query.includes("verify=1"));
    assert.ok(order);
    assert.match(order.query, /synthetic-return-token/);
    assert.equal(await page.evaluate(() => localStorage.getItem("ai-companion.paymentOrder")), null);
    assert.deepEqual(f.errors, []);
    assert.deepEqual(f.unexpected, []);
  } finally {
    f.release();
    await f.context.close();
  }
});

test("schedule conflicts retain the local copy and keep polling unrelated reminders", async () => {
  const { page, context } = await fixture(390);
  try {
    const gate = Promise.withResolvers();
    await page.route("**/api/state", async route => {
      if (route.request().method() !== "PUT") return route.fallback();
      await gate.promise;
      return route.fulfill({ status: 409, json: {} });
    });
    await localSetup(page, {
      "ai-companion.activation": activation("account-a", "fixture-session-a"),
      "yi.companion:v1:account:account-a:nanyu:messages": [{ from: "him", text: "本机历史", time: "12:00" }],
    });
    await expectText(page, "本机历史");
    await nav(page, "记录");
    await page.getByLabel("安排内容").fill("合成安排");
    await page.getByLabel("安排内容").press("Enter");
    const first = await page.waitForRequest(req => req.url().endsWith("/api/state") && req.method() === "PUT");
    await page.getByLabel("安排内容").fill("第二条安排");
    await page.getByLabel("安排内容").press("Enter");
    await expectText(page, "第二条安排");
    gate.resolve();
    await page.getByText("导出未同步记录").waitFor();
    assert.equal(first.postDataJSON().state.messages[0].text, "本机历史");
    await page.route("**/api/reminders?*", route => route.fulfill({ json: { notifications: [
      { id: "n", reminderId: "r", metadata: { title: "其他提醒" }, title: "提醒", text: "其他提醒" },
    ] } }));
    await page.evaluate(() => document.dispatchEvent(new window.Event("visibilitychange")));
    await page.getByRole("dialog", { name: "今日安排提醒" }).waitFor();
    await page.route("**/api/reminders?*", route => route.fulfill({ json: { notifications: [] } }));
    await page.reload();
    await page.getByText("导出未同步记录").waitFor();
    await nav(page, "记录");
    await page.getByLabel("安排内容").fill("第三条安排");
    await page.getByLabel("安排内容").press("Enter");
    await page.waitForFunction(() => localStorage.getItem("yi.companion:v1:account:account-a:unsynced")?.includes("第三条安排"));
    const download = page.waitForEvent("download");
    await page.getByText("导出未同步记录").click();
    const data = JSON.parse(await readFile(await (await download).path(), "utf8"));
    assert.match(JSON.stringify(data.earlier), /第二条安排/);
    assert.match(JSON.stringify(data.tasks), /第三条安排/);
  } finally {
    await context.close();
  }
});

test("a stalled session exposes only the shell until a verified retry", async () => {
  const { page, context } = await fixture(390);
  try {
    await page.route("**/api/session", () => {}, { times: 1 });
    await localSetup(page, {
      "ai-companion.activation": activation("account-a", "fixture-session-a"),
      "yi.companion:v1:account:account-a:nanyu:messages": [{ from: "him", text: "已验证记录", time: "12:00" }],
    });
    await page.getByRole("button", { name: "重试", exact: true }).waitFor({ timeout: 12000 });
    assert.equal(await page.locator(".chat-window").count(), 0);
    await page.getByRole("button", { name: "重试", exact: true }).click();
    await expectText(page, "已验证记录");
  } finally {
    await context.close();
  }
});

test("a blocked deletion marker resets the account without a reload loop", async () => {
  const { page, context } = await fixture(390);
  try {
    await page.addInitScript(() => {
      const save = window.Storage.prototype.setItem;
      window.Storage.prototype.setItem = function (key, value) {
        if (key.endsWith(":stateGeneration")) throw new Error("storage full");
        save.call(this, key, value);
      };
    });
    await page.route("**/api/state", route => route.fulfill({ json: {
      generation: "cleared", state: { messages: [{ from: "him", text: "清空后新记录", time: "10:00" }] },
    } }));
    await localSetup(page, { "ai-companion.activation": activation("account-a", "fixture-session-a") });
    await expectText(page, "清空后新记录");
  } finally {
    await context.close();
  }
});

test("checkout stops before redirect when order storage fails", async () => {
  const { page, context } = await fixture(390);
  try {
    await page.route("**/api/payment", route => route.fulfill({ json: {
      orderId: "mock", checkoutToken: "fixture", paymentHtml: "<form></form>",
    } }));
    await page.goto(origin);
    await page.evaluate(() => {
      const save = window.Storage.prototype.setItem;
      window.Storage.prototype.setItem = function (key, value) {
        if (key === "ai-companion.paymentOrder") throw new Error("storage full");
        save.call(this, key, value);
      };
    });
    await nav(page, "我的");
    await page.getByText("支付宝安全支付").click({ timeout: 5000 });
    await expectText(page, "无法保存订单，请允许浏览器存储后再付款。");
  } finally {
    await context.close();
  }
});

test("cross-device clear removes both roles and scene records but retains account and orders", async () => {
  const { page, context } = await fixture(390);
  const prefix = "yi.companion:v1:account:account-a:";
  try {
    await page.route("**/api/state", route => route.fulfill({ json: {
      generation: "cleared-another-device",
      state: { messages: [{ from: "him", text: "云端新记录", time: "10:00" }] },
    } }));
    await localSetup(page, {
      "ai-companion.activation": activation("account-a", "fixture-session-a"),
      [prefix + "nanyu:messages"]: [{ from: "him", text: "旧南屿", time: "10:00" }],
      [prefix + "chiyan:messages"]: [{ from: "him", text: "旧迟砚", time: "10:00" }],
      [prefix + "chiyan:bedroomLayers"]: { blanket: true, lamp: true },
      [prefix + "chiyan:feedback"]: { old: "like" },
      [prefix + "nanyu:shopOrder"]: { orderId: "test-order", status: "pending" },
    });
    await expectText(page, "云端新记录");
    const saved = await page.evaluate(prefix => Object.fromEntries(Object.entries(localStorage)
      .filter(([key]) => key.startsWith(prefix) || key === "ai-companion.activation")), prefix);
    assert.ok(!saved[prefix + "nanyu:messages"]?.includes("旧南屿"));
    assert.ok(!saved[prefix + "chiyan:messages"]?.includes("旧迟砚"));
    assert.ok(!saved[prefix + "chiyan:bedroomLayers"]?.includes("true"));
    assert.ok(!saved[prefix + "chiyan:feedback"]?.includes("old"));
    assert.match(saved[prefix + "nanyu:shopOrder"], /test-order/);
    assert.match(saved["ai-companion.activation"], /fixture-session-a/);
  } finally {
    await context.close();
  }
});

for (const width of [390, 1440]) {
  test("bedroom task changes drive all lamp states, replacements, refresh and role isolation " + width, async () => {
    const { page, context } = await fixture(width, {
      bedroom: ["blanket-fort"],
      balcony: ["balcony-herbs", "window-vase"],
      kitchen: ["midnight-pasta"],
    });
    const blanket = page.locator(".bed-surface-blanket");
    const lamp = page.locator(".room-canvas img[src*='placed-bedroom-lamp']");
    const glow = page.locator(".bed-front-lamp-preview");
    const closeTask = () => page.getByRole("button", { name: "收起当前事件" }).click();
    const openTask = () => page.getByRole("button", { name: /床边毛毯/ }).click();
    const choose = name => page.getByRole("button", { name, exact: true }).click();
    const enterRoom = async name => {
      await nav(page, "共同生活");
      await Promise.all([
        page.waitForResponse(response => response.url().includes("/api/content?scene=")),
        choose(name),
      ]);
      await page.getByText("点击画面中发光的物件开始。", { exact: true }).waitFor();
    };
    try {
      await localSetup(page, { "ai-companion.activation": activation("account-a", "fixture-session-a") });
      await enterRoom("卧室");
      assert.equal(await lamp.count(), 0);
      await openTask();
      await choose("小夜灯");
      await glow.waitFor();
      await choose("小夜灯");
      assert.equal(await lamp.count(), 0);
      await choose("柔软毛毯");
      await blanket.waitFor();
      await closeTask();
      assert.equal(await blanket.count(), 0);

      await openTask();
      await choose("柔软毛毯");
      await choose("小夜灯");
      await glow.waitFor();
      await choose("会议文件");
      assert.equal(await blanket.count(), 0);
      await page.locator("[data-task-slot=bed] img[alt='会议文件']").waitFor();
      await choose("柔软毛毯");
      assert.equal(await lamp.count(), 0);
      await choose("小夜灯");
      assert.equal(await page.locator("[data-task-slot=bed] img[alt='会议文件']").count(), 0);
      await choose("柔软毛毯");
      assert.equal(await blanket.count(), 0);
      await closeTask();
      await blanket.waitFor();

      await page.reload();
      await enterRoom("卧室");
      await glow.waitFor();
      await blanket.waitFor();
      await choose("床前灯");
      assert.match(await lamp.getAttribute("src"), /lamp-off/);
      assert.equal(await glow.count(), 0);
      assert.equal(await blanket.count(), 1);
      await page.reload();
      await enterRoom("卧室");
      assert.match(await lamp.getAttribute("src"), /lamp-off/);
      assert.equal(await blanket.count(), 1);

      await nav(page, "首页");
      await page.getByRole("combobox", { name: "切换角色" }).selectOption("chiyan");
      await enterRoom("卧室");
      assert.equal(await lamp.count(), 0);
      assert.equal(await blanket.count(), 0);
      await openTask();
      await choose("小夜灯");
      await choose("会议文件");
      await closeTask();
      await glow.waitFor();
      assert.equal(await blanket.count(), 0);
      await nav(page, "首页");
      await page.getByRole("combobox", { name: "切换角色" }).selectOption("nanyu");
      await enterRoom("卧室");
      assert.match(await lamp.getAttribute("src"), /lamp-off/);
      assert.equal(await blanket.count(), 1);
      await choose("床前灯");
      await glow.waitFor();
      if (process.env.YIBAN_SCENE_SCREENSHOTS) {
        await page.locator(".living-house-stage").evaluate(stage => stage.scrollIntoView({ block: "start" }));
        await page.locator(".room-canvas img").evaluateAll(images => Promise.all(images.map(img => img.decode())));
        await page.screenshot({ path: `/tmp/bedroom-tasks-${width}.png`, animations: "disabled" });
      }

      await enterRoom("阳台");
      await page.getByRole("button", { name: /香草盆/ }).click();
      const waterSaved = page.waitForResponse(response => {
        const request = response.request();
        return response.url().endsWith("/api/state") && request.method() === "PUT" &&
          request.postDataJSON().state.livingGame?.plant?.log[0]?.action === "water";
      });
      await choose("给香草盆浇水");
      const stream = page.locator(".room-canvas img[src*='water-stream-nanyu']");
      await stream.waitFor();
      await choose("罗勒");
      await page.locator("[data-task-slot=herb-planter] img[alt='罗勒']").waitFor();
      await choose("迷迭香");
      await choose("回到小屋");
      await waterSaved;
      if (process.env.YIBAN_SCENE_SCREENSHOTS) {
        await page.locator(".living-house-stage").evaluate(stage => stage.scrollIntoView({ block: "start" }));
        await page.locator(".room-canvas img").evaluateAll(images => Promise.all(images.map(img => img.decode())));
        await page.screenshot({ path: `/tmp/balcony-tasks-${width}.png`, animations: "disabled" });
      }
      await page.reload();
      await enterRoom("阳台");
      await stream.waitFor();
      await page.locator("[data-task-slot=herb-planter] img[alt='罗勒']").waitFor();
      await choose("收起水壶");
      assert.equal(await stream.count(), 0);
      await page.getByRole("button", { name: /月白蔷薇/ }).click();
      assert.match(await page.locator("[data-plant-action=water]").innerText(), /1\/2/);
      await choose("收起花朵照料");
      await page.getByRole("button", { name: /窗边花器/ }).click();
      await choose("白玫瑰");
      await page.locator("[data-task-slot=flower-vase]").getByText("白玫瑰 · 待素材").waitFor();
      assert.equal(await page.locator("[data-task-slot=flower-vase] img").count(), 0);
      await closeTask();
      assert.equal(await page.locator("[data-task-slot=flower-vase]").count(), 0);
      await nav(page, "首页");
      await page.getByRole("combobox", { name: "切换角色" }).selectOption("chiyan");
      await enterRoom("阳台");
      assert.equal(await page.locator(".room-canvas img[src*='water-stream']").count(), 0);
      assert.equal(await page.locator("[data-task-slot=herb-planter]").count(), 0);
      await page.getByRole("button", { name: /香草盆/ }).click();
      await choose("给香草盆浇水");
      await page.locator(".room-canvas img[src*='water-stream-chiyan']").waitFor();
      await closeTask();
      await enterRoom("厨房");
      await page.getByRole("button", { name: /灶台上的锅/ }).click();
      const ingredient = page.locator(".cooking-ingredient").filter({ hasText: "意面" });
      const pasta = page.locator("[data-task-slot=stove-pot] img[alt='意面']");
      await ingredient.click();
      await pasta.waitFor();
      await page.getByRole("button", { name: /灶台上的锅/ }).click();
      assert.equal(await ingredient.getAttribute("aria-pressed"), "true");
      await pasta.waitFor();
      await closeTask();
      await page.getByRole("button", { name: /灶台上的锅/ }).click();
      assert.equal(await ingredient.getAttribute("aria-pressed"), "false");
      assert.equal(await pasta.count(), 0);
      await ingredient.click();
      await ingredient.click();
      assert.equal(await pasta.count(), 0);
      await ingredient.click();
      await page.locator(".cooking-ingredient").filter({ hasText: "口蘑" }).click();
      await page.locator(".cooking-technique").first().click();
      await choose("和他一起开火");
      await choose("一起尝尝");
      await choose("回到小屋");
      await pasta.waitFor();
      await page.locator("[data-task-slot=stove-pot] img[alt='口蘑']").waitFor();
    } finally {
      await context.close();
    }
  });
}
