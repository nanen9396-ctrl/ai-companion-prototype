import test from "node:test";
import assert from "node:assert/strict";
import { rateReply } from "../shared/feedback.js";

test("feedback is idempotent and isolated, and contains only ID plus choice", () => {
  const values = new Map();
  let writes = 0;
  const store = { getItem: key => values.get(key), setItem(key, value) { writes++; values.set(key, value); } };
  const id = "00000000-0000-0000-0000-000000000011";
  assert.deepEqual(rateReply(store, "A", id, "like"), { [id]: "like" });
  assert.deepEqual(rateReply(store, "A", id, "like"), { [id]: "like" });
  assert.equal(writes, 1);
  const current = "1798460100000." + id;
  assert.deepEqual(rateReply(store, "A", current, "unlike"), { [id]: "like", [current]: "unlike" });
  assert.deepEqual(rateReply(store, "A", current, null), { [id]: "like" });
  rateReply(store, "B", id, "unlike");
  assert.equal(JSON.parse(values.get("A"))[id], "like");
  assert.throws(() => rateReply(store, "B", "personal notes", "like"));
});

test("rating a new turn does not clear a previous visible turn's rating", () => {
  let value;
  const store = { getItem: () => value, setItem(_key, next) { value = next; } };
  for (let index = 0; index < 81; index++) {
    rateReply(store, "A", "00000000-0000-0000-0000-" + String(index).padStart(12, "0"), "like");
  }
  assert.equal(Object.keys(JSON.parse(value)).length, 81);
});

test("undo removes just the selected reply", () => {
  const id = "00000000-0000-0000-0000-000000000011";
  let value;
  const store = { getItem: () => value, setItem(_key, next) { value = next; } };
  rateReply(store, "A", id, "like");
  assert.deepEqual(rateReply(store, "A", id, null), {});
  assert.equal(value, "{}");
});
