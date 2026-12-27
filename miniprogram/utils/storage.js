const keys = {
  activation: "companion_activation_v1",
  anonymousId: "companion_anonymous_id_v1",
  messages: "companion_messages_v1",
  tasks: "companion_tasks_v1",
  memories: "companion_memories_v1",
  aiNotice: "companion_ai_notice_v1",
};

function get(key, fallback) {
  try {
    const value = wx.getStorageSync(key);
    return value === "" || value === undefined ? fallback : value;
  } catch (error) {
    return fallback;
  }
}

function set(key, value) {
  wx.setStorageSync(key, value);
  return value;
}

function remove(key) {
  wx.removeStorageSync(key);
}

function ensureAnonymousId() {
  const existing = get(keys.anonymousId, "");
  if (existing) return existing;
  const id = `mini_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return set(keys.anonymousId, id);
}

module.exports = { keys, get, set, remove, ensureAnonymousId };
