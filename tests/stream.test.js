import test from "node:test";
import assert from "node:assert/strict";
import { requestChat } from "../src/chatRequest.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rm } from "node:fs/promises";

process.env.AI_COMPANION_STORE_PATH = join(tmpdir(), 'companion-fixture-' + process.pid + '.json');
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
const handler = (await import("../api/chat.js")).default;
test.after(() => rm(process.env.AI_COMPANION_STORE_PATH, { force: true }));

const body = { messages: [{ role: "user", content: "我好累" }] };
const headers = { "Content-Type": "text/event-stream" };
const encoder = new TextEncoder();

test("real handler SSE and JSON have identical verified content", async t => {
  let wire = "";
  await handler({ method: "POST", body, headers: { accept: "text/event-stream" } }, {
    setHeader() {},
    write(chunk) { wire += chunk; },
    end(chunk) { wire += chunk; },
  });
  let expected;
  await handler({ method: "POST", body, headers: {} }, {
    status() { return this; },
    json(data) { expected = data.reply; },
  });
  const progress = [];
  t.mock.method(globalThis, "fetch", async () => new Response(new ReadableStream({
    start(controller) {
      for (const byte of encoder.encode(wire)) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  }), { headers }));
  const result = await requestChat(body, { onProgress: text => progress.push(text) });
  assert.ok(progress.length > 1);
  assert.equal(result.reply, expected);
});

for (const mode of ["finish", "cancel", "timeout", "disconnect"]) {
  test("stream " + mode + " does not retry", async t => {
    const stop = new AbortController();
    let first;
    const start = performance.now();
    const fetch = t.mock.method(globalThis, "fetch", async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"delta":"在"}\r\n\r\n'));
        if (mode === "finish") controller.enqueue(encoder.encode('data: {"delta":"呢"}\n\ndata: {"done":true,"anonymousRemaining":8}\n\n'));
        if (mode === "disconnect") controller.close();
      },
    }), { headers }));
    const result = requestChat(body, {
      signal: stop.signal, timeoutMs: 100,
      onProgress() {
        first ??= performance.now() - start;
        if (mode === "cancel") stop.abort();
      },
    });
    if (mode === "finish") {
      assert.deepEqual(await result, { done: true, reply: "在呢", anonymousRemaining: 8 });
      t.diagnostic("fixture first delta " + first.toFixed(2) + "ms");
      assert.ok(first < 1500);
    } else {
      await assert.rejects(result, { cancel: /停止/, timeout: /超时/, disconnect: /网络/ }[mode]);
    }
    assert.equal(fetch.mock.callCount(), 1);
  });
}

test("verified sentence arrives before upstream completion", async t => {
  t.mock.property(process, "env", { DEEPSEEK_API_KEY: "fixture" });
  let upstream;
  const send = (content, finish_reason = null) => {
    const event = { choices: [{ delta: { content }, finish_reason }] };
    upstream.enqueue(encoder.encode("data: " + JSON.stringify(event) + "\n\n"));
  };
  t.mock.method(globalThis, "fetch", async () => new Response(new ReadableStream({
    start(controller) {
      upstream = controller;
      send("你好。");
    },
  }), { headers }));
  let wire = "";
  await handler({ method: "POST", headers: { accept: "text/event-stream" },
    body: { messages: [{ role: "user", content: "你好" }] } }, {
    setHeader() {},
    write(chunk) {
      if (!wire) {
        send("今天好吗？", "stop");
        upstream.enqueue(encoder.encode("data: [DONE]\n\n"));
      }
      wire += chunk;
    },
    end(chunk) { wire += chunk; },
  });
  assert.match(wire, /你好。.*今天好吗？.*done/s);
});

test("a final checked reply supersedes a provisional sentence", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response(
    'data: {"delta":"你好。"}\n\ndata: {"done":true,"reply":"我只能读到文字。"}\n\n',
    { headers },
  ));
  assert.equal((await requestChat(body, { signal: new AbortController().signal })).reply, "我只能读到文字。");
});
