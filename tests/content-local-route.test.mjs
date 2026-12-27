import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("local Vite server exposes session, content and payment APIs used by the app", async () => {
  const config = await readFile(new URL("../vite.config.mjs", import.meta.url), "utf8");
  assert.match(config, /import contentHandler from "\.\/api\/content\.js"/);
  assert.match(config, /import sessionHandler from "\.\/api\/session\.js"/);
  assert.match(config, /import paymentHandler from "\.\/api\/payment\.js"/);
  assert.match(config, /"\/api\/content": contentHandler/);
  assert.match(config, /"\/api\/session": sessionHandler/);
  assert.match(config, /"\/api\/payment": paymentHandler/);
  assert.match(config, /send\(data\)/);
});

test("Vite config does not turn missing optional env values into the string undefined", async () => {
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  const configure = (await import("../vite.config.mjs")).default;
  configure({ mode: "development", command: "serve" });

  assert.equal(process.env.SUPABASE_URL, undefined);
  assert.equal(process.env.SUPABASE_SERVICE_ROLE_KEY, undefined);

  if (previousUrl === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = previousUrl;
  if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
});
