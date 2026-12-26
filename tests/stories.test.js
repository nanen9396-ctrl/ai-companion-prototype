import test from "node:test";
import assert from "node:assert/strict";
import { stories, storyChoice, storyScene } from "../shared/stories.js";

test("the postcard ending does not award a puzzle the player left unsolved", () => {
  let story = storyChoice({ id: "night", step: 0, choices: [] }, 1);
  assert.equal(storyScene(story).choices[1], "请店员辨字");
  story = storyChoice(story, 1);
  assert.match(storyScene(story).text, /店员辨认出旧码头/);
  while (storyScene(story).choices.length) story = storyChoice(story, 0);
  assert.match(storyScene(story).text, /灯塔明信片/);
  assert.doesNotMatch(storyScene(story).text, /拼好/);
});

for (const id of Object.keys(stories)) {
  test(id + " branches before the ending and preserves the first route with identical later choices", () => {
    const start = { id, step: 0, choices: [] };
    const left = storyChoice(start, 0);
    const right = storyChoice(start, 1);
    assert.notDeepEqual(storyScene(left).choices, storyScene(right).choices);
    const finish = state => {
      while (storyScene(state).choices.length) state = storyChoice(state, 0);
      return storyScene(state).text;
    };
    assert.notEqual(finish(left), finish(right));
    assert.equal(start.step, 0);
  });

  test(id + " every path has distinct consequences or an immediate exit", () => {
    function visit(state) {
      const scene = storyScene(state);
      assert.doesNotMatch(scene.text, /undefined/);
      if (!scene.choices.length) {
        assert.equal(state.step, 10);
        assert.throws(() => storyChoice(state, 0));
        return;
      }
      const next = scene.choices.map((label, index) => {
        const child = storyChoice(state, index);
        if (label === "关上故事") return assert.equal(child, null);
        visit(child);
        return storyScene(child).text;
      });
      assert.notEqual(next[0], next[1]);
    }
    visit({ id, step: 0, choices: [] });
  });
}
