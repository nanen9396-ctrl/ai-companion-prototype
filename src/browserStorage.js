// Mirror failed writes for this page only, including failed removals.
function safeStore(name) {
  const temporary = new Map();
  return {
    getItem(key) {
      if (temporary.has(key)) return temporary.get(key);
      try { return window[name].getItem(key); }
      catch { return null; }
    },
    setItem(key, value) {
      try {
        window[name].setItem(key, value);
        temporary.delete(key);
      } catch {
        temporary.set(key, String(value));
        window.dispatchEvent(new window.Event("storage-unavailable"));
      }
    },
    removeItem(key) {
      try {
        window[name].removeItem(key);
        temporary.delete(key);
      } catch {
        temporary.set(key, null);
        window.dispatchEvent(new window.Event("storage-unavailable"));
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
