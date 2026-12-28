// Mirror failed writes for this page only, including failed removals.
function safeStore(name) {
  const temporary = new Map();
  return {
    getItem(key) {
      if (temporary.has(key)) return temporary.get(key);
      try { return window[name].getItem(key); }
      catch { return null; }
    },
    setItem(key, value, { requirePersistence = false, inMemoryOnly = false } = {}) {
      if (inMemoryOnly) {
        temporary.set(key, String(value));
        return;
      }
      try {
        window[name].setItem(key, value);
        temporary.delete(key);
      } catch {
        if (requirePersistence) throw new Error("无法保存订单，请允许浏览器存储后再付款。");
        temporary.set(key, String(value));
        window.dispatchEvent(new window.Event("storage-unavailable"));
      }
    },
    removeItem(key) {
      try {
        window[name].removeItem(key);
        temporary.delete(key);
        return true;
      } catch {
        temporary.set(key, null);
        window.dispatchEvent(new window.Event("storage-unavailable"));
        return false;
      }
    },
    keys() {
      const keys = new Set(temporary.keys());
      try { Object.keys(window[name]).forEach(key => keys.add(key)); }
      catch { /* Only in-memory entries are available. */ }
      return keys;
    },
  };
}

export const local = safeStore("localStorage");
export const sessionStore = safeStore("sessionStorage");
