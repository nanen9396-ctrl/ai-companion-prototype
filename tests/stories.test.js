import test from "node:test";
import assert from "node:assert/strict";
import { stories, storyChoice, storyScene } from "../shared/stories.js";

test("both authored stories have choices, distinct endings and a reachable reset point", () => {
  for (const id of Object.keys(stories)) {
    let first = { id, step: 0, choices: [] };
    let second = { id, step: 0, choices: [] };
    for (const scene of stories[id].scenes) {
      assert.equal(scene.choices.length, 2);
      first = storyChoice(first, 0);
      second = storyChoice(second, 1);
    }
    assert.notEqual(storyScene(first).text, storyScene(second).text);
    assert.deepEqual(storyScene(first).choices, []);
    assert.throws(() => storyChoice(first, 0));
    assert.equal(storyScene({ id, step: 0, choices: [] }).text, stories[id].scenes[0].text);
  }
  assert.equal(storyScene({ id: "unknown", step: 0 }), null);
});
