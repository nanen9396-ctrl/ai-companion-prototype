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
  rateReply(store, "B", id, "unlike");
  assert.equal(JSON.parse(values.get("A"))[id], "like");
  assert.throws(() => rateReply(store, "B", "personal notes", "like"));
});
