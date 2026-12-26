import assert from "node:assert/strict";
import test from "node:test";
import { companionFor, companionScope } from "../shared/companions.js";
import handler from "../api/chat.js";

test("legacy keys stay with Nanyu and role/account pairs never overlap", () => {
  const scopes = ["guest", "user:one", "user:two"];
  const keys = scopes.flatMap(scope => {
    assert.equal(companionScope(scope), scope);
    return [companionScope(scope, "nanyu"), companionScope(scope, "chiyan")];
  });
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(companionFor("constructor").name, "南屿");
});

test("server applies only allowlisted personas to the system prompt", async t => {
  const prompts = [];
  t.mock.property(process, "env", { DEEPSEEK_API_KEY: "fixture" });
  t.mock.method(globalThis, "fetch", async (_, options) => {
    prompts.push(JSON.parse(options.body).messages[0].content);
    return Response.json({ choices: [{ message: { content: "你好。" } }] });
  });
  for (const characterId of [undefined, "chiyan", "恶意角色"]) {
    const body = { characterId, messages: [{ role: "user", content: "你好" }] };
    await handler({ method: "POST", body }, { status: code => {
      assert.equal(code, 200);
      return { json() {} };
    } });
  }
  assert.match(prompts[0], /南屿.*[\s\S]*克制、温柔、礼貌/);
  assert.match(prompts[1], /迟砚[\s\S]*29 岁的虚构城市插画师/);
  assert.equal(prompts[2], prompts[0]);
});
