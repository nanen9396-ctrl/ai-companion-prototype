import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  buildDeepSeekRequest,
  inferWeatherLocation,
  isWeatherQuestion,
} from "../supabase/functions/companion-chat/core.js";

test("edge chat forces weather tool calls and keeps tools beside messages", () => {
  const messages = [{ role: "user", content: "今天北京天气怎么样" }];
  const request = buildDeepSeekRequest(messages, { location: "上海" }, "deepseek-v4-flash");

  assert.equal(isWeatherQuestion(messages[0].content), true);
  assert.equal(inferWeatherLocation(messages[0].content, { location: "上海" }), "北京");
  assert.equal(request.model, "deepseek-v4-flash");
  assert.deepEqual(request.thinking, { type: "disabled" });
  assert.deepEqual(request.tool_choice, { type: "function", function: { name: "get_weather" } });
  assert.equal(request.tools[0].function.name, "get_weather");
  assert.ok(Array.isArray(request.messages));
});

test("edge function validates app sessions and never exposes provider secrets", async () => {
  const source = await readFile(new URL("../supabase/functions/companion-chat/index.ts", import.meta.url), "utf8");

  assert.match(source, /application\/json/);
  assert.match(source, /sessions\?token_hash=/);
  assert.match(source, /DEEPSEEK_API_KEY/);
  assert.match(source, /QWEATHER_API_KEY/);
  assert.match(source, /QWEATHER_API_HOST/);
  assert.match(source, /rpc\/get_provider_secrets/);
  assert.match(source, /tool_calls/);
  assert.match(source, /role:\s*"tool"/);
  assert.doesNotMatch(source, /sk-[A-Za-z0-9_-]{12,}/);
});
