import test from "node:test";
import assert from "node:assert/strict";
import { localDay, readJournal, saveJournal } from "../shared/checkin.js";

test("voluntary status stays local, scoped and removable, including partial fields", () => {
  const items = new Map();
  const store = { getItem: k => items.get(k), setItem: (k, v) => items.set(k, v), removeItem: k => items.delete(k) };
  assert.equal(localDay(new Date(2026, 0, 3, 0, 5)), "2026-01-03");
  assert.throws(() => saveJournal(store, "a", { type: "save" }));
  assert.throws(() => saveJournal(store, "a", { type: "save", mood: "private text" }));
  for (const action of [{ mood: "平静" }, { routine: "早睡" }]) {
    saveJournal(store, "a", { type: "save", ...action });
    assert.deepEqual(readJournal(store, "b").entries, {});
    assert.equal(Object.keys(readJournal(store, "a").entries).length, 1);
    saveJournal(store, "a", { type: "delete", day: localDay() });
    assert.equal(items.size, 0);
  }
});

test("one goal mark per local day, no streak reset, and exit clears history", () => {
  let raw;
  const store = { getItem: () => raw, setItem: (_, value) => { raw = value; }, removeItem: () => { raw = null; } };
  saveJournal(store, "a", { type: "goal", goal: "一起观察天空" });
  for (const day of ["2026-02-01", "2026-02-01", "2026-02-10"]) saveJournal(store, "a", { type: "done" }, day);
  assert.equal(readJournal(store, "a").days.length, 2);
  saveJournal(store, "a", { type: "undo", day: "2026-02-10" });
  assert.deepEqual(readJournal(store, "a").days, ["2026-02-01"]);
  saveJournal(store, "a", { type: "exit" });
  assert.equal(raw, null);
});
