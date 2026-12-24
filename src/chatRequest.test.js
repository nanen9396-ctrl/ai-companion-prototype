import assert from "node:assert/strict";
import test from "node:test";
import { chatMessages, requestChat } from "./chatRequest.js";

const payload = { messages: [{ role: "user", content: "你好" }] };

test("preserves the chat contract and recovers after a timeout without retrying", async (t) => {
  const reply = { reply: "收到", devices: [] };
  const fetchMock = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "/api/chat");
    assert.equal(options.method, "POST");
    assert.deepEqual(JSON.parse(options.body), payload);
    return Response.json(reply);
  });
  fetchMock.mock.mockImplementationOnce((url, { signal }) =>
    new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason));
    })
  );
  await assert.rejects(requestChat(payload, { timeoutMs: 10 }), /超时/);
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.deepEqual(await requestChat(payload), reply);
  assert.equal(fetchMock.mock.callCount(), 2);
});

test("excludes failed turns and system notices before limiting context", () => {
  const history = Array.from({ length: 12 }, (_, i) => ({ from: "him", text: String(i) }));
  history.push({ from: "me", text: "旧消息" });
  history.push({ from: "me", text: "未确认", unconfirmed: true });
  history.push({ from: "system", text: "失败" });
  const messages = chatMessages(history, "继续");
  assert.equal(messages.length, 12);
  assert.deepEqual(messages[0], { role: "assistant", content: "2" });
  assert.deepEqual(messages.slice(-2), [
    { role: "user", content: "旧消息" },
    { role: "user", content: "继续" },
  ]);
});

test("passes through caller headers, context and remaining quota", async (t) => {
  const headers = { "X-Anonymous-Id": "mock" };
  const body = { ...payload, livingContext: { room: "living" } };
  const reply = { reply: "收到", anonymousRemaining: 0 };
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json(reply));
  assert.deepEqual(await requestChat(body, { headers }), reply);
  const options = mock.mock.calls[0].arguments[1];
  assert.equal(options.headers["X-Anonymous-Id"], "mock");
  assert.deepEqual(JSON.parse(options.body), body);
});

test("retains business codes without displaying upstream details", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ code: "MOCK_LIMIT", error: "internal detail" }, { status: 429 })
  );
  await assert.rejects(requestChat(payload), {
    status: 429,
    code: "MOCK_LIMIT",
    message: /^对话服务暂时不可用（HTTP 429），请稍后再试。$/,
  });
});

test("recovers from a network failure on the next manual request", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json({ reply: "收到" }));
  mock.mock.mockImplementationOnce(async () => { throw new TypeError("Failed to fetch"); });
  await assert.rejects(requestChat(payload), /网络/);
  assert.equal((await requestChat(payload)).reply, "收到");
  assert.equal(mock.mock.callCount(), 2);
});

for (const [name, response, expected] of [
  ["HTML gateway error", new Response("<html>Bad Gateway</html>", { status: 502 }), /HTTP 502/],
  ["JSON error", Response.json({ error: "internal" }, { status: 500 }), /HTTP 500/],
  ["invalid JSON", new Response("invalid"), /格式异常/],
  ["blank reply", Response.json({ reply: " " }), /有效回复/],
]) {
  test(name, async (t) => {
    const fetchMock = t.mock.method(globalThis, "fetch", async () => response);
    await assert.rejects(requestChat(payload), expected);
    assert.equal(fetchMock.mock.callCount(), 1);
  });
}
