import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import test from "node:test";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

async function countFunctions(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const counts = await Promise.all(entries.map((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return countFunctions(path);
    return /\.(?:js|mjs|cjs|ts)$/.test(entry.name) ? 1 : 0;
  }));
  return counts.reduce((total, count) => total + count, 0);
}

test("api directory stays within Vercel Hobby's 12 function limit", async () => {
  const count = await countFunctions(fileURLToPath(new URL("../api", import.meta.url)));
  assert.ok(count <= 12, `api directory creates ${count} functions; expected at most 12`);
});
