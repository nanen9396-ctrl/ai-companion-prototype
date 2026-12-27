import test from "node:test";
import assert from "node:assert/strict";
import { changeMemory, memoryRequest, readMemories, relevantMemory } from "../shared/memory.js";

test("only explicit everyday preferences qualify", () => {
  assert.equal(memoryRequest("我喜欢茶"), null);
  for (const text of ["我喜欢茶，密码123", "我的住址", "我的病史", "我的电话"]) {
    assert.ok(memoryRequest("记住" + text).blocked);
  }
  assert.throws(() => changeMemory({ setItem() { throw new Error("full"); }, getItem() {} },
    "a", memoryRequest("记住我喜欢蓝色"), "long"), /full/);
});

test("memory is scoped, decays, expires and can be removed", () => {
  const data = new Map();
  const store = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const tea = memoryRequest("记住我喜欢绿茶");
  const blue = memoryRequest("记住我喜欢蓝色");
  changeMemory(store, "A", tea, "short", 0);
  const items = changeMemory(store, "A", blue, "long", 0);
  assert.deepEqual(readMemories(store, "B"), []);
  assert.equal(relevantMemory(items, "喝什么", 1).text, tea.text);
  assert.equal(relevantMemory(items, "喝什么", 50000000), undefined);
  assert.equal(relevantMemory(items, "饮品", 50000000).text, tea.text);
  assert.deepEqual(readMemories(store, "A", 86400000).map(item => item.text), [blue.text]);
  changeMemory(store, "A", blue);
  assert.deepEqual(readMemories(store, "A"), []);
});

test("long and short preferences survive a backwards clock correction", () => {
  let value;
  const store = { getItem: () => value, setItem(_key, next) { value = next; } };
  changeMemory(store, "A", memoryRequest("记住我喜欢绿茶"), "short", 200);
  changeMemory(store, "A", memoryRequest("记住我喜欢蓝色"), "long", 201);
  assert.equal(readMemories(store, "A", 100).length, 2);
});
