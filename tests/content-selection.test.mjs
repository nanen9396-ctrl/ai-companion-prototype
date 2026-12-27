import assert from "node:assert/strict";
import test from "node:test";

import { selectContentItems } from "../server/models/content.js";

function item(id, overrides = {}) {
  return {
    id,
    content_type: "委托",
    scene: "living",
    title: id,
    payload: {},
    tags: [],
    weight: 100,
    cooldown_days: 0,
    relationship_min: 0,
    enabled: true,
    start_at: null,
    end_at: null,
    ...overrides,
  };
}

test("content selection filters scene, availability and relationship stage", () => {
  const now = new Date("2026-07-16T12:00:00.000Z");
  const selected = selectContentItems([
    item("available"),
    item("disabled", { enabled: false }),
    item("wrong-room", { scene: "kitchen" }),
    item("locked", { relationship_min: 4 }),
    item("future", { start_at: "2026-07-17T00:00:00.000Z" }),
    item("expired", { end_at: "2026-07-15T23:59:59.000Z" }),
  ], [], {
    scene: "living",
    relationshipStage: 2,
    now,
  });

  assert.deepEqual(selected.map((entry) => entry.id), ["available"]);
});

test("content selection is stable, capped at four and does not mutate input", () => {
  const items = Array.from({ length: 8 }, (_, index) => item(`mission-${index + 1}`, { weight: index + 1 }));
  const snapshot = structuredClone(items);
  const options = {
    scene: "living",
    userId: "user-1",
    now: new Date("2026-07-16T08:00:00.000Z"),
    limit: 20,
  };

  const first = selectContentItems(items, [], options).map((entry) => entry.id);
  const second = selectContentItems([...items].reverse(), [], options).map((entry) => entry.id);

  assert.equal(first.length, 4);
  assert.deepEqual(second, first);
  assert.deepEqual(items, snapshot);
});

test("content selection excludes active cooldowns and only reuses recent items when needed", () => {
  const now = new Date("2026-07-16T12:00:00.000Z");
  const items = [
    item("cooling", { cooldown_days: 2 }),
    item("recent"),
    item("fresh-a"),
    item("fresh-b"),
    item("fresh-c"),
  ];
  const exposures = [
    {
      content_id: "cooling",
      shown_at: "2026-07-16T10:00:00.000Z",
      completed_at: "2026-07-16T11:00:00.000Z",
    },
    { content_id: "recent", shown_at: "2026-07-10T12:00:00.000Z" },
  ];

  const selected = selectContentItems(items, exposures, {
    scene: "living",
    userId: "user-1",
    now,
    limit: 4,
  }).map((entry) => entry.id);

  assert.equal(selected.includes("cooling"), false);
  assert.equal(selected.includes("recent"), true);
  assert.equal(selected.slice(0, 3).every((id) => id.startsWith("fresh-")), true);
});

test("the same daily catalog keeps its order after exposures are recorded", () => {
  const now = new Date("2026-07-16T12:00:00.000Z");
  const items = Array.from({ length: 8 }, (_, index) => item(`daily-${index + 1}`));
  const options = { scene: "living", userId: "user-1", now };
  const first = selectContentItems(items, [], options);
  const exposures = first.map((entry, index) => ({
    content_id: entry.id,
    shown_at: new Date(now.getTime() - index * 1000).toISOString(),
  }));
  const second = selectContentItems(items, exposures, options);

  assert.deepEqual(second.map((entry) => entry.id), first.map((entry) => entry.id));
});

test("shown items stay eligible until the user completes them", () => {
  const now = new Date("2026-07-16T12:00:00.000Z");
  const items = Array.from({ length: 4 }, (_, index) => item(`shown-${index + 1}`, { cooldown_days: 1 }));
  const exposures = items.map((entry) => ({
    content_id: entry.id,
    shown_at: "2026-07-16T11:00:00.000Z",
    completed_at: null,
  }));

  const selected = selectContentItems(items, exposures, {
    scene: "living",
    userId: "user-1",
    now,
  });

  assert.equal(selected.length, 4);
});
