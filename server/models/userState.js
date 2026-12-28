import { randomUUID } from "node:crypto";
import { nowIso, readStore, writeStore, withLocalLock } from "./jsonStore.js";
import { hasSupabase, supabaseRequest } from "./supabase.js";

const MAX_STATE_BYTES = 256 * 1024;
const preferenceKeys = new Set(["gentle", "clingy", "concise", "ritual", "jealous", "protective"]);

function text(value, max = 1600) {
  return String(value || "").slice(0, max);
}

function compact(items, limit, map) {
  return Array.isArray(items) ? items.slice(0, limit).map(map).filter(Boolean) : [];
}

export function sanitizeUserState(input = {}) {
  if (JSON.stringify(input).length > MAX_STATE_BYTES) throw new Error("陪伴数据过大，请先清理较早记录");
  const state = {
    messages: compact(Array.isArray(input.messages) ? input.messages.slice(-80) : [], 80, (item) => {
      if (!item || !["me", "him", "system"].includes(item.from)) return null;
      return {
        from: item.from, text: text(item.text), time: text(item.time, 12),
        ...(item.type ? { type: text(item.type, 24) } : {}),
        ...(typeof item.turnId === "string" && { turnId: text(item.turnId, 64) }),
        ...(item.unconfirmed === true && { unconfirmed: true }),
        ...(item.boundary === true && { boundary: true }),
      };
    }),
    memories: compact(input.memories, 30, (item) =>
      item?.text ? { date: text(item.date, 32), text: text(item.text, 500) } : null,
    ),
    notifications: compact(input.notifications, 30, (item) =>
      item?.title
        ? {
            id: typeof item.id === "string" ? text(item.id, 100) : Number(item.id) || Date.now(),
            time: text(item.time, 12),
            read: Boolean(item.read),
            title: text(item.title, 80),
            text: text(item.text, 240),
            ...(item.tab ? { tab: text(item.tab, 16) } : {}),
            ...(item.view ? { view: text(item.view, 16) } : {}),
            ...(item.actionType ? { actionType: text(item.actionType, 24) } : {}),
            ...(item.sceneId ? { sceneId: text(item.sceneId, 40) } : {}),
            ...(item.previousScene ? { previousScene: text(item.previousScene, 40) } : {}),
            ...(item.cancelable ? { cancelable: true } : {}),
            ...(item.reminderId ? { reminderId: text(item.reminderId, 100) } : {}),
            ...(item.taskId ? { taskId: text(item.taskId, 80) } : {}),
          }
        : null,
    ),
    preferences: [...new Set(Array.isArray(input.preferences) ? input.preferences : [])]
      .filter((key) => preferenceKeys.has(key))
      .slice(0, preferenceKeys.size),
    tasks: compact(input.tasks, 40, (item) =>
      item?.title
        ? {
            id: typeof item.id === "number" ? item.id : text(item.id, 64),
            time: /^\d{2}:\d{2}$/.test(item.time) ? item.time : "20:00",
            title: text(item.title, 80),
            note: text(item.note, 160),
            done: Boolean(item.done),
          }
        : null,
    ),
    livingGame: input.livingGame && typeof input.livingGame === "object" ? JSON.parse(JSON.stringify(input.livingGame)) : {},
    modelTone: text(input.modelTone, 24),
    appearance: text(input.appearance, 32),
    freeMessagesSent: Math.max(0, Math.min(10, Number(input.freeMessagesSent) || 0)),
  };
  if (JSON.stringify(state).length > MAX_STATE_BYTES) throw new Error("陪伴数据过大，请先清理较早记录");
  return state;
}

// Keep the deletion generation in the existing JSONB row. Old writers have
// no generation and may only update rows that have never been cleared.
function publicRecord(record) {
  if (!record) return null;
  const { _generation, _cleared, _revision, ...state } = record.state || {};
  return { state: _cleared ? null : state, generation: _generation || null, revision: _revision || null, updated_at: record.updated_at };
}

function staleState() {
  const error = new Error("记录已在其它页面更新，请先核对最新记录。");
  error.statusCode = 409;
  return error;
}

export async function getUserState(userId) {
  if (hasSupabase()) {
    const rows = await supabaseRequest(`user_states?user_id=eq.${encodeURIComponent(userId)}&select=state,updated_at&limit=1`);
    return publicRecord(rows?.[0]);
  }
  const store = await readStore();
  return publicRecord(store.userStates.find(item => item.user_id === userId));
}

function saveLocal(record, generation, revision, clearing = false) {
  return withLocalLock(async () => {
    const store = await readStore();
    const index = store.userStates.findIndex(item => item.user_id === record.user_id);
    const current = store.userStates[index]?.state;
    if (!clearing && ((current?._generation || null) !== generation || (current?._revision || null) !== revision)) {
      throw staleState();
    }
    if (index >= 0) store.userStates[index] = record;
    else store.userStates.push(record);
    if (clearing) {
      store.reminderJobs = store.reminderJobs.filter(row => row.user_id !== record.user_id);
      store.userNotifications = store.userNotifications.filter(row => row.user_id !== record.user_id);
    }
    await writeStore(store);
    return publicRecord(record);
  });
}

function validVersion(value) {
  return value === null || (typeof value === "string" && /^[a-f0-9-]{36}$/.test(value));
}

export async function saveUserState(userId, input, generation = null, revision = null, changes = false) {
  if (!validVersion(generation) || !validVersion(revision)) throw staleState();
  const current = changes ? await getUserState(userId) : null;
  if (changes && ((current?.generation || null) !== generation || (current?.revision || null) !== revision)) throw staleState();
  const state = sanitizeUserState(changes ? { ...current?.state, ...input } : input);
  if (generation) state._generation = generation;
  state._revision = randomUUID();
  const record = { user_id: userId, state, updated_at: nowIso() };
  if (!hasSupabase()) return saveLocal(record, generation, revision);

  const match = generation ? "eq." + generation : "is.null";
  const version = revision ? "eq." + revision : "is.null";
  const rows = await supabaseRequest(
    `user_states?user_id=eq.${encodeURIComponent(userId)}&state->>_generation=${match}&state->>_revision=${version}`,
    { method: "PATCH", body: { state, updated_at: record.updated_at }, prefer: "return=representation" },
  );
  if (rows?.length) return publicRecord(rows[0]);
  if (!generation && !revision) {
    const inserted = await supabaseRequest("user_states?on_conflict=user_id", {
      method: "POST", body: record, prefer: "resolution=ignore-duplicates,return=representation",
    });
    if (inserted?.length) return publicRecord(inserted[0]);
  }
  throw staleState();
}

export async function deleteUserState(userId) {
  const state = { _generation: randomUUID(), _cleared: true };
  const record = { user_id: userId, state, updated_at: nowIso() };
  if (!hasSupabase()) return saveLocal(record, null, null, true);
  await supabaseRequest("rpc/clear_companion_records", {
    method: "POST", body: { p_user_id: userId, p_generation: state._generation },
  });
  return publicRecord(record);
}
