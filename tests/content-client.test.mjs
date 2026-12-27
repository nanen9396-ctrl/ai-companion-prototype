import assert from "node:assert/strict";
import test from "node:test";

import { mergeCatalogMissions } from "../src/contentCatalog.js";
import { fetchRoomContent, recordContentCompletion } from "../src/api/contentClient.js";

test("catalog missions override matching built-ins and keep new remote entries", () => {
  const merged = mergeCatalogMissions(
    [
      { id: "local-a", title: "本地标题", options: ["A"], location: { room: "living" } },
      { id: "local-b", title: "离线内容", options: ["B"] },
    ],
    [
      { id: "local-a", title: "运营标题", catalog: { version: 2 } },
      { id: "remote-c", title: "远程新内容", options: ["C"], location: { room: "living" } },
    ],
  );

  assert.deepEqual(merged.find((item) => item.id === "local-a"), {
    id: "local-a",
    title: "运营标题",
    options: ["A"],
    location: { room: "living" },
    catalog: { version: 2 },
  });
  assert.equal(merged.some((item) => item.id === "local-b"), true);
  assert.equal(merged.some((item) => item.id === "remote-c"), true);
});

test("content client authenticates room reads and completion writes", async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    return {
      ok: true,
      json: async () => url.includes("scene=")
        ? { items: [{ id: "mission-a" }], source: "remote" }
        : { recorded: true },
    };
  };

  const room = await fetchRoomContent("token-1", "living", fetchImpl);
  const completion = await recordContentCompletion("token-1", "mission-a", { choice: 2 }, fetchImpl);

  assert.equal(room.items[0].id, "mission-a");
  assert.equal(completion.recorded, true);
  assert.equal(calls[0].url, "/api/content?scene=living");
  assert.equal(calls[0].options.headers.Authorization, "Bearer token-1");
  assert.equal(calls[1].options.method, "POST");
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    contentId: "mission-a",
    eventType: "completed",
    outcome: { choice: 2 },
  });
});

test("content client exposes API errors to the offline fallback caller", async () => {
  const fetchImpl = async () => ({ ok: false, json: async () => ({ error: "目录暂不可用" }) });
  await assert.rejects(() => fetchRoomContent("token-1", "living", fetchImpl), /目录暂不可用/);
});
