import { readMemories } from "./memory.js";

export function albumEntries(store, key, now = Date.now()) {
  return readMemories(store, key, now)
    .map(({ text, topic, term, saved }) => ({ text, topic, term, saved }))
    .sort((a, b) => b.saved - a.saved);
}

export function albumExport(store, key, now = Date.now()) {
  return JSON.stringify({ version: 1, entries: albumEntries(store, key, now) }, null, 2);
}
