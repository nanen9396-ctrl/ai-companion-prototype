import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import test from "node:test";

Object.assign(process.env, {
  SUPABASE_URL: "https://db.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test_only",
  SESSION_SECRET: "local-chat-reliability-test-only-secret",
  DEEPSEEK_API_KEY: "test-only",
  QWEATHER_API_HOST: "weather.invalid",
  QWEATHER_API_KEY: "test-only",
});
const { default: handler } = await import("../api/chat.js");
const { createSessionToken } = await import("../server/auth.js");

const completion = (content) => Response.json({ choices: [{ message: { content } }] });
const message = (content) => ({ messages: [{ role: "user", content }] });

const turnIdAt = (time = Date.now()) => `${time}.${crypto.randomUUID()}`;

function offline(t, model, { productGate, weather, devices, exhausted = false } = {}) {
  const turns = new Map();
  const scopes = [];
  const products = [];
  const attempts = [];
  const deviceWrites = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const { hostname, pathname } = new URL(url);
    if (hostname === "api.deepseek.com") {
      attempts.push(options);
      return model(options, attempts.length);
    }
    if (hostname === "weather.invalid") return weather(options, new URL(url));
    assert.equal(hostname, "db.invalid");
    if (pathname.endsWith("/devices")) {
      if (options.method === "PATCH") {
        const { status } = JSON.parse(options.body);
        deviceWrites.push(status);
        return Response.json([{ id: "lamp", status }]);
      }
      return Response.json(devices || [{ id: "lamp", device_name: "客厅灯", status: "off" }]);
    }
    if (pathname.endsWith("/claim_chat_turn")) {
      const { p_key } = JSON.parse(options.body);
      const result = turns.get(p_key) || { fresh: true };
      if (!result.completed) turns.set(p_key, { duplicate: true });
      return Response.json(result);
    }
    if (pathname.endsWith("/chat_turns")) {
      const key = new URL(url).searchParams.get("turn_key").slice(3);
      if (options.method === "DELETE") turns.delete(key);
      else {
        const { retry_usage: usage, completed } = JSON.parse(options.body);
        turns.set(key, completed ? { completed } : { usage });
      }
      return Response.json({});
    }
    if (pathname.endsWith("/consume_api_usage")) {
      const { p_scope, p_limit } = JSON.parse(options.body);
      scopes.push(p_scope);
      if (exhausted && p_scope === "anonymous_chat_total") return Response.json([{ allowed: false }]);
      return Response.json([{ allowed: true, remaining: p_limit - 1 }]);
    }
    if (pathname.endsWith("/product_events")) {
      products.push(JSON.parse(options.body).event_name);
      await productGate;
    }
    return Response.json(pathname.endsWith("/users") ? [{ id: "test" }] : []);
  });
  return { scopes, products, attempts, deviceWrites, turns };
}

async function chat(body = message("你好"), signedIn = false) {
  const headers = signedIn ? { "x-session-token": createSessionToken({ id: "test" }) } : {};
  const result = { headers: {} };
  await handler({ method: "POST", headers, body }, {
    status(code) { result.status = code; return this; },
    json(value) { result.body = value; },
    setHeader(name, value) { result.headers[name] = value; },
  });
  return result;
}

test("invalid requests never consume a trial turn", async (t) => {
  const { scopes, attempts } = offline(t, () => completion("unexpected"));
  for (const body of ["{", "null", {}, { messages: [null] }, message("  ")]) {
    assert.equal((await chat(body)).status, 400);
  }
  assert.deepEqual(scopes, []);
  assert.equal(attempts.length, 0);
});

test("missing model configuration does not consume usage", async (t) => {
  const { scopes } = offline(t);
  delete process.env.DEEPSEEK_API_KEY;
  t.after(() => { process.env.DEEPSEEK_API_KEY = "test-only"; });
  assert.equal((await chat()).status, 500);
  assert.deepEqual(scopes, []);
});

test("failed signed-in chats do not record first_chat_complete", async (t) => {
  const { products, attempts } = offline(t, () => new Response(null, { status: 401 }));
  assert.notEqual((await chat(undefined, true)).status, 200);
  assert.equal(attempts.length, 1);
  assert.ok(!products.includes("first_chat_complete"));
});

test("slow product analytics cannot hold up a completed reply", async (t) => {
  const { promise: productGate, resolve } = Promise.withResolvers();
  const { products } = offline(t, () => completion("你好"), { productGate });
  const pending = chat(undefined, true);
  try {
    const result = await Promise.race([pending, setImmediate("blocked")]);
    assert.notEqual(result, "blocked");
    assert.equal(result.body.reply, "你好");
    assert.deepEqual(products.sort(), ["first_chat_complete", "return_day"]);
  } finally {
    resolve();
    await pending;
  }
});

test("one transient gateway failure retries within the same deadline and usage charge", async (t) => {
  const { scopes, attempts } = offline(t, (_, n) =>
    n === 1 ? new Response(null, { status: 503 }) : completion("恢复了"));
  const result = await chat();
  assert.equal(result.status, 200);
  assert.equal(result.body.reply, "恢复了");
  assert.equal(result.body.anonymousRemaining, 9);
  assert.deepEqual(scopes, ["chat_minute", "anonymous_chat_total"]);
  assert.equal(attempts.length, 2);
  assert.ok(attempts[0].signal instanceof AbortSignal);
  assert.equal(attempts[1].signal, attempts[0].signal);
});

test("network failure stops after one retry and reports the charged balance", async (t) => {
  const { scopes, attempts } = offline(t, () => { throw new TypeError("internal network details"); });
  const result = await chat();
  assert.equal(result.status, 502);
  assert.equal(attempts.length, 2);
  assert.equal(result.body.anonymousRemaining, 9);
  assert.deepEqual(scopes, ["chat_minute", "anonymous_chat_total"]);
  assert.doesNotMatch(result.body.error, /internal/);
});

test("provider throttling passes through Retry-After without retrying or exposing diagnostics", async (t) => {
  const { attempts } = offline(t, () => Response.json({ error: { message: "internal details" } },
    { status: 429, headers: { "Retry-After": "12" } }));
  const result = await chat();
  assert.equal(result.status, 429);
  assert.equal(result.headers["Retry-After"], "12");
  assert.equal(attempts.length, 1);
  assert.doesNotMatch(result.body.error, /internal/);
});

test("deadline during response body read is a timeout, not a successful fallback", async (t) => {
  const controller = new AbortController();
  t.mock.method(AbortSignal, "timeout", () => controller.signal);
  const { attempts } = offline(t, ({ signal }) => ({
    ok: true, status: 200,
    async json() {
      controller.abort(new DOMException("deadline", "TimeoutError"));
      signal?.throwIfAborted();
      return {};
    },
  }));
  const result = await chat();
  assert.equal(result.status, 504);
  assert.equal(attempts.length, 1);
  assert.equal(result.body.anonymousRemaining, 9);
});

test("invalid JSON and empty completions are not successful replies", async (t) => {
  const responses = [new Response("{"), completion("   "), completion({})];
  const { attempts } = offline(t, () => responses.shift());
  for (let i = 0; i < 3; i++) {
    const result = await chat();
    assert.equal(result.status, 502);
    assert.equal(result.body.reply, undefined);
  }
  assert.equal(attempts.length, 3);
});

test("only an explicit device command changes the stored state", async t => {
  const { attempts, deviceWrites } = offline(t, () => completion("我在。"));
  for (const text of ["如果要打开客厅灯呢？", "不要打开客厅灯", "我昨晚说打开客厅灯", "它开一下", "不要把客厅灯关掉", "客厅灯关掉吗？"]) {
    await chat({ messages: [message("客厅灯状态").messages[0], { role: "assistant", content: "系统记录为关闭。" }, message(text).messages[0]] }, true);
  }
  assert.deepEqual(deviceWrites, []);
  assert.equal(attempts.length, 0);
  const result = await chat(message("打开客厅灯"), true);
  assert.equal(result.body.reply, "客厅灯已打开。");
  assert.equal(result.body.devices[0].status, "on");
  assert.deepEqual(deviceWrites, ["on"]);
  await chat(message("请把客厅灯关掉"), true);
  assert.deepEqual(deviceWrites, ["on", "off"]);
});

test("an omitted device name resolves to a read-only lookup", async t => {
  const { deviceWrites } = offline(t, () => completion("unexpected"));
  const result = await chat({ messages: [
    { role: "user", content: "客厅灯怎么样？" },
    { role: "assistant", content: "客厅灯已经开启。" },
    { role: "user", content: "它开着吗？" },
  ] }, true);
  assert.match(result.body.reply, /客厅灯.*关闭/);
  assert.match((await chat(message("客厅灯呢？"), true)).body.reply, /客厅灯.*关闭/);
  assert.deepEqual(deviceWrites, []);
});

test("tomorrow follows the last weather city and uses the provider forecast", async t => {
  delete process.env.DEEPSEEK_API_KEY;
  t.after(() => { process.env.DEEPSEEK_API_KEY = "test-only"; });
  const { attempts } = offline(t, () => completion("unexpected"), {
    weather(_, url) {
      if (url.pathname.includes("/geo/")) {
        assert.equal(url.searchParams.get("location"), "上海");
        return Response.json({ code: "200", location: [{ id: "1", name: "上海" }] });
      }
      assert.equal(url.pathname, "/v7/weather/3d");
      return Response.json({ code: "200", daily: [{
        fxDate: "2027-01-03", textDay: "晴", textNight: "阴", tempMin: "1", tempMax: "5",
      }, {
        fxDate: "2027-01-04", textDay: "小雨", textNight: "多云", tempMin: "3", tempMax: "6",
      }, {
        fxDate: "2027-01-05", textDay: "晴", textNight: "阴", tempMin: "2", tempMax: "8",
      }] });
    },
  });
  const comparison = await chat(message("上海今天和明天的温度分别是多少？"));
  assert.match(comparison.body.reply, /上海.*01-03.*1–5°C.*\n上海.*01-04.*3–6°C/);
  const forecast = await chat(message("上海温度太高想开空调，明天天气怎么样？"));
  assert.match(forecast.body.reply, /上海.*01-04.*小雨/);
  const both = await chat(message("上海明天和后天的天气"));
  for (const query of ["上海，明天和后天的天气", "上海, 明天和后天的天气"]) {
    assert.equal((await chat(message(query))).body.reply, both.body.reply);
  }
  assert.match(both.body.reply, /上海.*01-04.*小雨.*\n上海.*01-05.*晴/);
  const result = await chat({ messages: [
    { role: "user", content: "上海天气" },
    { role: "assistant", content: "上海现在晴。" },
    { role: "user", content: "明天呢？" },
  ] });
  assert.match(result.body.reply, /上海.*预报.*小雨/);
  assert.equal(attempts.length, 0);
});

test("anonymous tool denial never sends a fabricated device update", async (t) => {
  const { deviceWrites } = offline(t, () => completion("无法操作。"));
  const result = await chat({ ...message("打开客厅灯"), devices: [{ device_name: "客厅灯", status: "off" }] });
  assert.equal(result.body.devices, undefined);
  assert.deepEqual(deviceWrites, []);
});

test("weather lookup and observation share a timeout and skip summarization on abort", async (t) => {
  const controller = new AbortController();
  t.mock.method(AbortSignal, "timeout", () => controller.signal);
  const signals = [];
  const { attempts } = offline(t, () => completion("unexpected"), {
    weather({ signal }) {
      signals.push(signal);
      if (signals.length === 1) return Response.json({ code: "200", location: [{ id: "1", name: "上海" }] });
      controller.abort(new DOMException("deadline", "TimeoutError"));
      signal?.throwIfAborted();
      return Response.json({ code: "200", now: {} });
    },
  });
  const result = await chat(message("上海天气"));
  assert.equal(signals.length, 2);
  assert.equal(signals[0], signals[1]);
  assert.equal(attempts.length, 0);
  assert.match(result.body.reply, /超时/);
});

test("an exhausted trial still blocks the initial request", async (t) => {
  const { attempts, turns } = offline(t, () => completion("unexpected"), { exhausted: true });
  const request = { ...message("你好"), turnId: turnIdAt() };
  const result = await chat(request);
  assert.equal(turns.size, 0);
  assert.equal((await chat(request)).status, 403);
  assert.equal(result.status, 403);
  assert.equal(result.body.code, "ANONYMOUS_LIMIT_REACHED");
  assert.equal(attempts.length, 0);
});

test("a malformed tool batch cannot partially execute a valid device command", async (t) => {
  const { deviceWrites } = offline(t, () => Response.json({ choices: [{ message: { tool_calls: [
    { function: { name: "control_device", arguments: '{"device_name":"客厅灯","action":"turn_on"}' } },
    null,
  ] } }] }));
  const result = await chat(message("陪我聊聊"), true);
  assert.deepEqual(deviceWrites, []);
  assert.equal(result.status, 502);
});

test("a retry reuses the charged balance and a replay cannot repeat a device write", async t => {
  const { scopes, deviceWrites } = offline(t, (_, attempt) =>
    attempt === 1 ? new Response("invalid") : completion("收到。"));
  const request = { ...message("你好"), turnId: turnIdAt() };
  assert.equal((await chat(request)).status, 502);
  assert.equal((await chat(request)).status, 200);
  const recovered = await chat({ ...request, messages: message("改过的内容").messages });
  assert.equal(recovered.status, 409);
  assert.equal(recovered.body.code, "TURN_RECOVERED");
  assert.equal(recovered.body.anonymousRemaining, 9);
  assert.equal(recovered.body.reply, undefined);
  assert.deepEqual(scopes, ["chat_minute", "anonymous_chat_total"]);
  const device = { ...message("打开客厅灯"), turnId: turnIdAt() };
  const results = await Promise.all([chat(device, true), chat(device, true)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.deepEqual(deviceWrites, ["on"]);
  const receipt = await chat(device, true);
  assert.equal(receipt.body.code, "TURN_RECOVERED");
  assert.equal(receipt.body.deviceOutcome, "updated");
  assert.equal(receipt.body.devices, undefined);
});

test("expired turns cannot run or charge after their reservation is cleaned up", async t => {
  const { attempts, scopes, deviceWrites } = offline(t, () => completion("unexpected"));
  const expired = turnIdAt(Date.now() - 16 * 60_000);
  for (const [text, signedIn] of [["打开客厅灯", true], ["你好", false]]) {
    const result = await chat({ ...message(text), turnId: expired }, signedIn);
    assert.equal(result.status, 409);
    assert.equal(result.body.code, "TURN_EXPIRED");
  }
  assert.deepEqual([scopes, deviceWrites, attempts], [[], [], []]);
});

test("a paid turn only reuses its balance for one retry", async t => {
  const { attempts, scopes } = offline(t, () => new Response("invalid"));
  const request = { ...message("你好"), turnId: turnIdAt() };
  assert.equal((await chat(request)).status, 502);
  assert.equal((await chat(request)).status, 502);
  assert.equal((await chat(request)).body.code, "TURN_ACCEPTED");
  assert.equal(attempts.length, 2);
  assert.deepEqual(scopes, ["chat_minute", "anonymous_chat_total"]);
});

test("slow upstream emits a heartbeat before safe SSE text and reports phase durations", async t => {
  offline(t, async () => {
    await new Promise(resolve => setTimeout(resolve, 4150));
    return completion("我在听。");
  });
  const started = Date.now();
  const events = [];
  await handler({ method: "POST", headers: { accept: "text/event-stream", "x-session-token": createSessionToken({ id: "test" }) },
    body: message("今天过得不错") }, {
    setHeader() {},
    write(frame) { events.push({ frame, ms: Date.now() - started }); },
    end(frame) { events.push({ frame, ms: Date.now() - started }); },
  });
  assert.match(events[0].frame, /^: keep-alive/);
  assert.match(events[1].frame, /delta/);
  const { timings } = JSON.parse(events.at(-1).frame.slice(6));
  assert.ok(timings.first >= 4100 && timings.total >= timings.first);
  console.log("Synthetic slow SSE (ms)", { ttfb: events[0].ms, ...timings });
});

test("synthetic streaming records phase timings for a signed-in device action", async t => {
  offline(t, async () => {
    await new Promise(resolve => setTimeout(resolve, 250));
    return completion("客厅灯已打开。");
  });
  const started = Date.now();
  let ttfb;
  let result;
  await handler({ method: "POST", headers: { accept: "text/event-stream", "x-session-token": createSessionToken({ id: "test" }) },
    body: message("打开客厅灯") }, {
    setHeader() {},
    write() { ttfb ??= Date.now() - started; },
    end(frame) { result = JSON.parse(frame.slice(6)); },
  });
  assert.equal(result.devices[0].status, "on");
  assert.ok(result.timings.total >= result.timings.first);
  console.log("Synthetic device SSE (ms)", { ttfb, ...result.timings });
});

test("a failure after heartbeat terminates SSE with the upstream status", async t => {
  offline(t, async () => {
    await new Promise(resolve => setTimeout(resolve, 4100));
    return new Response("invalid");
  });
  let terminal;
  await handler({ method: "POST", headers: { accept: "text/event-stream" }, body: message("你好") }, {
    setHeader() {},
    write(frame) {
      assert.match(frame, /^: keep-alive/);
      this.headersSent = true;
    },
    end(frame) { terminal = JSON.parse(frame.slice(6)); },
  });
  assert.equal(terminal.error, true);
  assert.equal(terminal.status, 502);
});

test("chained forecast questions keep the city, stop at a topic change and reject incomplete observations", async t => {
  let valid = true;
  const { attempts } = offline(t, () => completion("继续聊。"), {
    weather(_, url) {
      if (url.pathname.includes("/geo/")) {
        assert.equal(url.searchParams.get("location"), "上海");
        return Response.json({ code: "200", location: [{ id: "1", name: "上海" }] });
      }
      return Response.json({ code: "200", daily: [{}, {}, {
        fxDate: "2027-01-05", textDay: "小雪", textNight: "阴", tempMin: "-1", tempMax: valid ? "2" : null,
      }] });
    },
  });
  const messages = ["上海的天气", "明天天气怎么样？", "后天呢"].flatMap(text => [
    { role: "assistant", content: "上一轮" }, { role: "user", content: text },
  ]).slice(1);
  assert.match((await chat({ messages })).body.reply, /上海.*小雪/);
  valid = false;
  assert.doesNotMatch((await chat({ messages })).body.reply, /小雪|°C/);
  assert.equal(attempts.length, 0);
  messages[2].content = "我想吃面";
  await chat({ messages });
  assert.equal(attempts.length, 1);
});

test("ordinary stories about lanterns stay in conversation", async t => {
  const { attempts, deviceWrites } = offline(t, () => completion("花灯好看吗？"));
  await chat(message("你喜欢什么样的花灯呢？"), true);
  const result = await chat(message("我昨晚去看了花灯"), true);
  assert.match(result.body.reply, /花灯/);
  assert.equal(attempts.length, 2);
  assert.deepEqual(deviceWrites, []);
});

test("weather advice mentioning an appliance uses observations and never acts", async t => {
  const { deviceWrites } = offline(t, () => completion("unexpected"), {
    weather(_, url) {
      if (url.pathname.includes("/geo/")) {
        assert.equal(url.searchParams.get("location"), "上海");
        return Response.json({ code: "200", location: [{ id: "1", name: "上海" }] });
      }
      return Response.json({ code: "200", now: { text: "晴", temp: "28" } });
    },
  });
  for (const query of [
    "上海今天天气适合开空调呢？",
    "空调关了，上海温度多少？",
    "空调温度刚调低，上海温度多少？",
    "上海温度多少，帮我查一下？",
    "空调开着，上海现在的温度跑步合适吗？",
    "空调开着，上海当前温度适宜跑步吗？",
    "上海温度适合开空调吗？",
    "室内温度很高，上海现在气温多少？",
  ]) {
    const result = await chat(message(query), true);
    assert.match(result.body.reply, /上海.*晴.*28°C/);
  }
  assert.deepEqual(deviceWrites, []);
});

test("short status requests read recorded AC settings and lamp state", async t => {
  const { attempts, deviceWrites } = offline(t, () => completion("unexpected"), {
    devices: [
      { id: "ac", device_name: "空调", status: "24°C" },
      { id: "lamp", device_name: "客厅灯", status: "off" },
    ],
  });
  for (const query of ["空调温度呢？", "空调温度是多少度？", "空调现在的设定温度是多少？"]) {
    assert.match((await chat(message(query), true)).body.reply, /空调.*24°C/);
  }
  for (const query of ["客厅灯会不会还开着？", "客厅灯关了没", "客厅灯现在呢？", "外面下雨了，客厅灯开着吗？", "空调关了，客厅灯呢？", "客厅灯开着吗？谢谢！", "客厅灯现在呢，多谢。"]) {
    assert.match((await chat(message(query), true)).body.reply, /客厅灯.*关闭/);
  }
  await chat(message("不要执行，打开客厅灯"), true);
  assert.deepEqual(attempts, []);
  assert.deepEqual(deviceWrites, []);
});

test("a device state used as the premise of advice stays in ordinary chat", async t => {
  const { attempts, deviceWrites } = offline(t, () => completion("可以考虑调暗光线。"));
  const questions = ["客厅灯开着会影响睡眠吗？谢谢！", "开着客厅灯睡觉好吗？", "要不要打开客厅灯？谢谢！"];
  for (const text of questions) {
    assert.match((await chat(message(text), true)).body.reply, /调暗光线/);
  }
  assert.equal(attempts.length, questions.length);
  assert.deepEqual(deviceWrites, []);
});

test("AC advice does not query outdoor weather or adjust the device", async t => {
  const { deviceWrites } = offline(t, () => completion("看你觉得舒适的程度。"));
  for (const query of [
    "空调温度应该设为多少度？",
    "空调开着，调到什么温度合适？",
    "室内温度太高想开空调怎么办？",
    "房间里的温度太高怎么办？",
    "屋里气温太高了怎么办？",
  ]) {
    const result = await chat(message(query), true);
    assert.match(result.body.reply, /舒适/);
  }
  assert.deepEqual(deviceWrites, []);
});

test("reports of completed actions are not requests for device status", async t => {
  const { deviceWrites } = offline(t, () => completion("知道啦。"));
  for (const report of ["我刚把客厅灯关了。", "客厅灯开着。", "我把灯开了，谢谢。"]) {
    assert.equal((await chat(message(report), true)).body.reply, "知道啦。");
  }
  assert.deepEqual(deviceWrites, []);
});

test("an indoor remark leaves two city temperature lookups separate", async t => {
  const cities = ["上海", "北京"];
  const lookups = [];
  const calls = cities.map(location => ({
    function: { name: "get_weather", arguments: JSON.stringify({ location }) },
  }));
  const model = () => Response.json({ choices: [{ message: { tool_calls: calls } }] });
  offline(t, model, {
    weather(_, url) {
      const location = url.searchParams.get("location");
      if (url.pathname.includes("/geo/")) {
        lookups.push(location);
        const id = String(cities.indexOf(location) + 1);
        return Response.json({ code: "200", location: [{ id, name: location }] });
      }
      return Response.json({ code: "200", now: { text: "晴", temp: location === "1" ? "28" : "18" } });
    },
  });
  const result = await chat(message("屋里气温太高，上海和北京温度分别多少？"));
  assert.deepEqual(lookups, cities);
  assert.match(result.body.reply, /上海.*28°C.*\n北京.*18°C/);
});
