import test from "node:test";
import assert from "node:assert/strict";
import { albumEntries, albumExport } from "../shared/album.js";
import { changeMemory, memoryRequest } from "../shared/memory.js";

test("album exports only current confirmed preferences for its owner", () => {
  const data = new Map();
  const store = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const tea = memoryRequest("记住我喜欢绿茶");
  const blue = memoryRequest("记住我喜欢蓝色");
  changeMemory(store, "guest", tea, "short", 0);
  changeMemory(store, "guest", blue, "long", 1);
  assert.deepEqual(albumEntries(store, "another", 2), []);
  assert.deepEqual(albumEntries(store, "guest", 2).map(entry => entry.text), [blue.text, tea.text]);
  assert.deepEqual(JSON.parse(albumExport(store, "guest", 86400000)).entries.map(entry => entry.text), [blue.text]);
  changeMemory(store, "guest", blue, undefined, 86400001);
  assert.deepEqual(JSON.parse(albumExport(store, "guest", 86400001)).entries, []);
});
