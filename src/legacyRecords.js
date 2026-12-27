// Unscoped records have no reliable owner. Import only on this device after
// explicit confirmation. Never add archived text to prompts or cloud PUTs.
const sourceKeys = ["ai-companion.messages", "ai-companion.memories"];

export function legacyRecords(store) {
  return sourceKeys.map(key => {
    const raw = store.getItem(key);
    if (!raw) return [];
    const rows = JSON.parse(raw);
    if (!Array.isArray(rows) || rows.some(row => typeof row?.text !== "string")) {
      throw new Error("旧记录格式无法识别，原件已保留。");
    }
    return rows;
  });
}

export function importLegacy(store, destination) {
  const [messages, memories] = legacyRecords(store);
  if (!messages.length && !memories.length) return null;
  const archive = { messages, memories };
  const data = JSON.stringify(archive);
  const existing = store.getItem(destination);
  if (existing && existing !== data) throw new Error("本账号已有归档，未覆盖旧记录。");
  store.setItem(destination, data);
  if (store.getItem(destination) !== data) throw new Error("无法核对本机归档，原件已保留。");
  for (const [index, key] of sourceKeys.entries()) {
    const current = store.getItem(key);
    if (current && JSON.stringify(JSON.parse(current)) === JSON.stringify([messages, memories][index])) {
      store.removeItem(key);
    }
  }
  return archive;
}
