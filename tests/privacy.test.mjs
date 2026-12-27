import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";

const storePath = join(tmpdir(), `ai-companion-privacy-test-${process.pid}.json`);
process.env.AI_COMPANION_STORE_PATH = storePath;
process.env.ACTIVATION_CODES = "PRIVACY-TEST-CODE";
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const { activateUser, getUserById, saveUserProfile } = await import("../server/models/user.js");
const { createSession, findSessionByToken } = await import("../server/models/session.js");
const { createDevice } = await import("../server/models/device.js");
const { createReport } = await import("../server/models/report.js");
const { saveUserState } = await import("../server/models/userState.js");
const { buildUserExport } = await import("../server/privacy.js");
const { readStore } = await import("../server/models/jsonStore.js");
const accountHandler = (await import("../api/account.js")).default;

let userId;
let sessionToken;

function invoke(handler, { method = "GET", body, token, url = "/api/account" } = {}) {
  const req = {
    method,
    body,
    url,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  };
  const result = { statusCode: 200, body: null, headers: {} };
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(value) {
      result.body = value;
      return value;
    },
    setHeader(name, value) {
      result.headers[name] = value;
    },
  };
  return Promise.resolve(handler(req, res)).then(() => result);
}

test.before(async () => {
  const user = await activateUser("PRIVACY-TEST-CODE");
  const session = await createSession(user.id, { deviceLabel: "测试设备" });
  userId = user.id;
  sessionToken = session.token;
  await saveUserProfile(user.id, { nickname: "小南", location: "郑州" });
  await saveUserState(user.id, { messages: [{ from: "me", text: "你好", time: "12:00" }] });
  await createDevice(user.id, { device_name: "客厅灯", device_type: "灯" });
  await createReport(user.id, { category: "内容问题", detail: "需要核查" });
});

test("export includes owned companion data without credentials", async () => {
  const exported = await buildUserExport(userId);
  const serialized = JSON.stringify(exported);

  assert.equal(exported.formatVersion, 1);
  assert.equal(exported.profile.nickname, "小南");
  assert.equal(exported.state.messages[0].text, "你好");
  assert.equal(exported.devices[0].device_name, "客厅灯");
  assert.equal(exported.reports[0].status, "open");
  assert.equal(serialized.includes("activation_code"), false);
  assert.equal(serialized.includes("token_hash"), false);
  assert.equal(serialized.includes(sessionToken), false);
});

test("account deletion cascades user data and revokes every session", async () => {
  assert.ok(await findSessionByToken(sessionToken));
  const rejected = await invoke(accountHandler, { method: "DELETE", token: sessionToken });
  assert.equal(rejected.statusCode, 400);

  const response = await invoke(accountHandler, {
    method: "DELETE",
    token: sessionToken,
    body: { confirmation: "DELETE" },
  });
  const storeAfter = await readStore();

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.deletion.status, "completed");
  assert.equal(await getUserById(userId), null);
  assert.equal(await findSessionByToken(sessionToken), null);
  assert.equal(storeAfter.profiles.some((item) => item.user_id === userId), false);
  assert.equal(storeAfter.devices.some((item) => item.user_id === userId), false);
  assert.equal(storeAfter.userStates.some((item) => item.user_id === userId), false);
  assert.equal(storeAfter.reports.some((item) => item.user_id === userId), false);
  assert.equal(storeAfter.sessions.some((item) => item.user_id === userId), false);
  assert.equal(storeAfter.privacyJobs.some((item) => item.id === response.body.deletion.id && item.status === "completed"), true);
});

test.after(async () => {
  await rm(storePath, { force: true });
});
