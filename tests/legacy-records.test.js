import test from "node:test";
import assert from "node:assert/strict";
import { importLegacy, legacyRecords } from "../src/legacyRecords.js";

function fixture() {
  const rows = new Map([
    ["ai-companion.messages", JSON.stringify([{ from: "me", text: "旧版消息", time: "01:02" }])],
    ["ai-companion.memories", JSON.stringify([{ date: "02/11", text: "历史活动" }])],
    ["ai-companion.activation", "excluded"],
  ]);
  return {
    getItem: key => rows.get(key) ?? null,
    setItem: (key, value) => rows.set(key, value),
    removeItem: key => rows.delete(key),
  };
}

test("one explicit import preserves both histories and excludes unrelated data", () => {
  const store = fixture();
  const original = legacyRecords(store);
  assert.equal(store.getItem("a:archive"), null);
  const saved = importLegacy(store, "a:archive");
  assert.deepEqual([saved.messages, saved.memories], original);
  assert.equal(importLegacy(store, "b:archive"), null);
  assert.equal(store.getItem("ai-companion.activation"), "excluded");
  assert.deepEqual(JSON.parse(store.getItem("a:archive")), saved);
});

test("storage limits, invalid records and a preexisting archive keep originals recoverable", () => {
  for (const failure of ["quota", "invalid", "conflict"]) {
    const store = fixture();
    if (failure === "quota") store.setItem = () => { throw new Error("quota"); };
    if (failure === "invalid") store.setItem("ai-companion.memories", "broken");
    if (failure === "conflict") store.setItem("archive", "other");
    assert.throws(() => importLegacy(store, "archive"));
    assert.ok(store.getItem("ai-companion.messages"));
    assert.ok(store.getItem("ai-companion.memories"));
  }
});
