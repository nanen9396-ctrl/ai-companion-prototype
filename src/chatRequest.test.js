import assert from "node:assert/strict";
import test from "node:test";
import { requestChat } from "./chatRequest.js";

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
  await assert.rejects(requestChat(payload, 10), /超时/);
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.deepEqual(await requestChat(payload), reply);
  assert.equal(fetchMock.mock.callCount(), 2);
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
