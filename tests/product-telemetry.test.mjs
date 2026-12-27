import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";

const storePath = join(tmpdir(), `ai-companion-product-telemetry-${process.pid}.json`);
process.env.AI_COMPANION_STORE_PATH = storePath;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const { recordFirstChat, recordProductEvent, sanitizeProductEvent } = await import("../server/telemetry.js");
const { readStore } = await import("../server/models/jsonStore.js");

test("product telemetry stores only bounded anonymous dimensions", () => {
  const event = sanitizeProductEvent({
    userId: "user-private-id",
    eventName: "content_completed",
    eventKey: "content:user-private-id:mission-1:2026-07-16",
    contentId: "mission-1",
    scene: "kitchen",
    occurredOn: "2026-07-16",
    metadata: { source: "remote", chatText: "这段原始聊天不应被保存" },
  });

  assert.match(event.subject_hash, /^[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(event).includes("user-private-id"), false);
  assert.deepEqual(event.metadata, { source: "remote" });
  assert.equal(event.event_name, "content_completed");
});

test("product telemetry is idempotent for local and dual-device retries", async () => {
  const input = {
    userId: "user-1",
    eventName: "return_day",
    eventKey: "return:user-1:2026-07-16",
    occurredOn: "2026-07-16",
  };

  assert.equal(await recordProductEvent(input), true);
  assert.equal(await recordProductEvent(input), true);

  const store = await readStore();
  assert.equal(store.productEvents.length, 1);
  assert.equal(store.productEvents[0].event_name, "return_day");
});

test("anonymous chat does not collapse into a shared product user", async () => {
  assert.equal(await recordFirstChat(""), false);
  const store = await readStore();
  assert.equal(store.productEvents.some((event) => event.event_name === "first_chat_complete"), false);
});

test.after(async () => {
  await rm(storePath, { force: true });
});
