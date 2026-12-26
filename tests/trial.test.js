import test from "node:test";
import assert from "node:assert/strict";
import { trialDay, trialLimit, trialWindow } from "../shared/trial.js";

test("the 24-hour allowance is opt-in for development only", () => {
  assert.equal(trialLimit(true, "30"), 30);
  for (const value of ["-1", "3.5", "", "31", "no"]) assert.equal(trialLimit(true, value), 0);
  assert.equal(trialLimit(false, "30"), 0);
  const spent = { count: 30, started: 200 };
  assert.deepEqual(trialWindow(spent, 199 + trialDay), spent);
  assert.deepEqual(trialWindow(spent, 200 + trialDay), { count: 0, started: 200 + trialDay });
});
