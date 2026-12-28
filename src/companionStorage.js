import { local as localStorage } from "./browserStorage.js";
import { useEffect, useState } from "react";

const prefix = "yi.companion:v1:";

export function accountScope(userId) {
  return userId ? "account:" + encodeURIComponent(userId) : "guest";
}

export function scopedKey(scope, name) {
  return prefix + scope + ":" + name;
}

export function readLocal(key, fallback, store = localStorage) {
  try {
    const value = store.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

export function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Chat can continue in memory when browser storage is restricted.
  }
}

function recordKeys(scope) {
  const prefix = scopedKey(scope, "");
  return [...localStorage.keys()].filter(key => key.startsWith(prefix) && !key.endsWith(":shopOrder"));
}

export function localCompanionData(scope) {
  const prefix = scopedKey(scope, "");
  return Object.fromEntries(recordKeys(scope).map(key => [key.slice(prefix.length), readLocal(key, null)]));
}

export function removeCompanionRecords(scope, { retainProfile = false } = {}) {
  const profile = scopedKey(scope, "userProfile");
  let persisted = true;
  for (const key of recordKeys(scope)) {
    if (retainProfile && key === profile) continue;
    if (!localStorage.removeItem(key)) persisted = false;
  }
  return persisted;
}

const unchanged = value => value;

export function useRoleValue(scope, characterId, field, createDefault, serialize = unchanged) {
  const nanyuKey = scopedKey(scope, "nanyu:" + field);
  const chiyanKey = scopedKey(scope, "chiyan:" + field);
  const [primary, setPrimary] = useState(() => readLocal(nanyuKey, null) ?? createDefault("nanyu"));
  const [secondary, setSecondary] = useState(() => readLocal(chiyanKey, null) ?? createDefault("chiyan"));
  useEffect(() => { writeLocal(nanyuKey, serialize(primary)); }, [nanyuKey, primary, serialize]);
  useEffect(() => { writeLocal(chiyanKey, serialize(secondary)); }, [chiyanKey, secondary, serialize]);
  return characterId === "chiyan" ? [secondary, setSecondary, primary, setPrimary] : [primary, setPrimary, primary, setPrimary];
}
