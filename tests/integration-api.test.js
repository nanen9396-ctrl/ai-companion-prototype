import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { rm } from "node:fs/promises";
import test from "node:test";

const path = join(tmpdir(), `yiban-integration-${process.pid}.json`);
process.env.AI_COMPANION_STORE_PATH = path;
process.env.ACTIVATION_CODES = "INTEGRATION-A,INTEGRATION-B";
process.env.DEEPSEEK_API_KEY = "mock-only";
process.env.SESSION_SECRET = "integration-local-test-secret-over-32-characters";
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const chat = (await import("../api/chat.js")).default;
const activate = (await import("../api/activate.js")).default;
const session = (await import("../api/session.js")).default;
const state = (await import("../api/state.js")).default;
const { readStore } = await import("../server/models/jsonStore.js");

test.after(() => rm(path, { force: true }));

async function invoke(handler, body, headers = {}, method = "POST") {
  const response = { code: 200, data: null, wire: "", headers: {} };
  const res = {
    status(code) { response.code = code; return this; },
    json(value) { response.data = value; return this; },
    setHeader(name, value) { response.headers[name.toLowerCase()] = value; },
    write(chunk) { response.wire += chunk; return true; },
    end(chunk = "") { response.wire += chunk; },
    get headersSent() { return Boolean(response.wire); },
  };
  await handler({ method, body, headers }, res);
  return response;
}

function message(content, extra = {}) {
  return { messages: [{ role: "user", content }], ...extra };
}

test("authenticated session identity cannot be replaced by a client-supplied userId", async t => {
  const seen = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.match(String(url), /api.deepseek.com/);
    seen.push(JSON.parse(options.body).messages);
    return Response.json({ choices: [{ message: { content: "在听你说。" } }] });
  });
  const first = await invoke(activate, { code: "INTEGRATION-A" });
  const second = await invoke(activate, { code: "INTEGRATION-B" });
  assert.equal(first.code, 200);
  assert.equal(second.code, 200);
  const auth = { authorization: "Bearer " + first.data.sessionToken };
  const verified = await invoke(session, null, auth, "GET");
  assert.equal(verified.data.userId, first.data.userId);
  const attempted = await invoke(chat, message("你好", { userId: second.data.userId, characterId: "chiyan",
    memory: "我喜欢咖啡", profile: { nickname: "未经认证的名称" } }), auth);
  assert.equal(attempted.code, 200);
  assert.equal(attempted.data.reply, "在听你说。");
  assert.match(seen[0][0].content, /迟砚/);
  assert.doesNotMatch(seen[0][0].content, /未经认证的名称/);
  assert.deepEqual(seen[0].slice(-1), [{ role: "user", content: "你好" }]);

  const nanyu = await invoke(chat, message("你好", { userId: second.data.userId, characterId: "invalid" }), auth);
  assert.equal(nanyu.code, 200);
  assert.match(seen[1][0].content, /南屿/);
  assert.equal(nanyu.data.rateRemaining, attempted.data.rateRemaining - 1);
  const other = await invoke(chat, message("你好", { userId: first.data.userId }), {
    authorization: "Bearer " + second.data.sessionToken,
  });
  assert.equal(other.code, 200);
  assert.equal(other.data.rateRemaining, attempted.data.rateRemaining);
  assert.equal((await readStore()).userStates.length, 0);
});

test("JSON and SSE return the same verified safety reply without upstream requests", async t => {
  const upstream = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Model must not be called for direct emergency guidance");
  });
  const input = message("狗吃了药我吞了老鼠药");
  const headers = { "x-anonymous-id": crypto.randomUUID(), "user-agent": "local test" };
  const old = await invoke(chat, input, headers);
  const stream = await invoke(chat, input, { ...headers, accept: "text/event-stream" });
  assert.equal(old.code, 200);
  assert.match(old.data.reply, /^请现在联系当地急救[\s\S]*请马上联系急诊兽医/);
  assert.match(stream.headers["content-type"], /text\/event-stream/);
  const frames = stream.wire.trim().split(/\n\n/);
  const events = frames.map(frame => JSON.parse(frame.slice("data: ".length)));
  assert.equal(events.at(-1).reply, old.data.reply);
  assert.equal(events.slice(0, -1).map(event => event.delta).join(""), old.data.reply);
  assert.equal(upstream.mock.callCount(), 0);
});

test("state writes remain bound to active sessions, with legacy chat fields accepted", async () => {
  const first = await invoke(activate, { code: "INTEGRATION-A" });
  const second = await invoke(activate, { code: "INTEGRATION-B" });
  const body = { state: { messages: [{ from: "me", text: "合成消息", time: "12:00",
    turnId: crypto.randomUUID(), unconfirmed: true }], livingGame: { activeRoom: "living" }, tasks: [] },
  userId: second.data.userId };
  const firstToken = { authorization: "Bearer " + first.data.sessionToken };
  assert.equal((await invoke(state, body, firstToken, "PUT")).code, 200);
  const storedFirst = await invoke(state, null, firstToken, "GET");
  const storedSecond = await invoke(state, null, { authorization: "Bearer " + second.data.sessionToken }, "GET");
  assert.equal(storedFirst.data.state.messages[0].unconfirmed, true);
  assert.equal(storedFirst.data.state.messages[0].text, "合成消息");
  assert.equal(storedSecond.data.state, null);
  assert.equal((await invoke(state, body, {}, "PUT")).code, 401);
});

test("old writes cannot revive an account's cleared state, including after a later save", async () => {
  const first = await invoke(activate, { code: "INTEGRATION-A" });
  const auth = { authorization: "Bearer " + first.data.sessionToken };
  const stale = { state: { messages: [{ from: "me", text: "删除前的合成记录" }] } };
  const before = await invoke(state, null, auth, "GET");
  assert.equal((await invoke(state, { ...stale, revision: before.data.revision }, auth, "PUT")).code, 200);
  const cleared = await invoke(state, null, auth, "DELETE");
  assert.ok(cleared.data.generation);
  const empty = await invoke(state, null, auth, "GET");
  assert.equal(empty.data.state, null);
  assert.equal(empty.data.generation, cleared.data.generation);
  assert.equal((await invoke(state, stale, auth, "PUT")).code, 409);
  const fresh = { generation: empty.data.generation, state: { messages: [{ from: "me", text: "新的合成记录" }] } };
  assert.equal((await invoke(state, fresh, auth, "PUT")).code, 200);
  assert.equal((await invoke(state, stale, auth, "POST")).code, 409);
  const latest = await invoke(state, null, auth, "GET");
  assert.equal(latest.data.state.messages[0].text, "新的合成记录");
  assert.ok(!Object.hasOwn(latest.data.state, "_generation"));
  await invoke(state, null, auth, "DELETE");
  assert.equal((await invoke(state, fresh, auth, "PUT")).code, 409);
});

test("Supabase deletion between a missed update and create cannot be overwritten", async t => {
  const { saveUserState, deleteUserState } = await import("../server/models/userState.js");
  t.mock.property(process, "env", { SUPABASE_URL: "https://store.invalid", SUPABASE_SERVICE_ROLE_KEY: "sb_secret_fixture" });
  let row;
  const methods = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const endpoint = new URL(url);
    assert.equal(endpoint.hostname, "store.invalid");
    if (endpoint.pathname.endsWith("/api_events")) return Response.json({});
    const body = JSON.parse(options.body);
    methods.push(options.method);
    if (options.method === "PATCH") {
      assert.equal(endpoint.searchParams.get("user_id"), "eq.fixture");
      assert.equal(endpoint.searchParams.get("state->>_generation"), "is.null");
      await deleteUserState("fixture");
      return Response.json([]);
    }
    if (endpoint.pathname.endsWith("/clear_companion_records")) {
      row = { state: { _cleared: true, _generation: body.p_generation } };
      return Response.json([]);
    }
    assert.match(options.headers.Prefer, /ignore-duplicates/);
    return Response.json([]);
  });
  await assert.rejects(saveUserState("fixture", { messages: [{ from: "me", text: "stale" }] }), { statusCode: 409 });
  assert.deepEqual(methods, ["PATCH", "POST", "POST"]);
  assert.equal(row.state._cleared, true);
  assert.ok(!JSON.stringify(row).includes("stale"));
});


test("two clients cannot overwrite a newer conversation with an idle snapshot", async () => {
  const { getUserState, saveUserState } = await import("../server/models/userState.js");
  const original = await saveUserState("two-clients", { messages: [{ from: "me", text: "旧记录" }] });
  const newer = await saveUserState("two-clients", { messages: [{ from: "me", text: "新记录" }] }, null, original.revision, true);
  await assert.rejects(saveUserState("two-clients", { notifications: [] }, null, original.revision, true), { statusCode: 409 });
  await saveUserState("two-clients", { preferences: ["gentle"] }, null, newer.revision, true);
  assert.equal((await getUserState("two-clients")).state.messages[0].text, "新记录");
});

test("clearing and reminder scheduling are serialized per account", async () => {
  const { upsertReminder, listDueReminders } = await import("../server/models/reminder.js");
  const { deleteUserState } = await import("../server/models/userState.js");
  const task = { id: "one", title: "合成提醒", triggerAt: "2025-01-01T00:00:00Z" };
  for (const user of ["clear-a", "clear-b"]) await upsertReminder(user, task);
  assert.equal((await listDueReminders("clear-a")).notifications.length, 1);
  const [cleared, delayed] = await Promise.allSettled([deleteUserState("clear-a"), upsertReminder("clear-a", task)]);
  assert.equal(delayed.reason.statusCode, 409);
  assert.equal((await listDueReminders("clear-a")).notifications.length, 0);
  assert.equal((await listDueReminders("clear-b")).notifications.length, 1);
  await upsertReminder("clear-a", task, cleared.value.generation);
  assert.equal((await listDueReminders("clear-a")).notifications.length, 1);
});

test("unchanged polling preserves identity, only edited fields are marked dirty", async () => {
  const { mergeInbox, changedFields } = await import("../src/cloudState.js");
  const old = [{ id: "x", reminderId: "r" }];
  const local = { messages: ["synthetic"], tasks: [] };
  const edited = { ...local, tasks: [1] };
  assert.deepEqual(changedFields(null, local, local), {});
  assert.deepEqual(changedFields(null, edited, local), edited);
  assert.equal(mergeInbox(old, [...old]), old);
  assert.deepEqual(mergeInbox(old, []), []);
  assert.deepEqual(changedFields({ messages: [], tasks: [] }, { messages: [], tasks: [1] }), { tasks: [1] });
});
