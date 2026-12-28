import { createHash, randomBytes } from "node:crypto";

import { makeId, readStore, writeStore, withLocalLock } from "./jsonStore.js";
import { hasSupabase, supabaseRequest } from "./supabase.js";

const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TOUCH_INTERVAL_MS = 15 * 60 * 1000;

export function createOpaqueToken(bytes = randomBytes(32)) {
  return Buffer.from(bytes).toString("base64url");
}

export function hashSessionToken(token) {
  return createHash("sha256").update(String(token || "")).digest("hex");
}

export function isSessionActive(session, now = Date.now()) {
  return Boolean(session && !session.revoked_at && Date.parse(session.expires_at) > now);
}

export function publicSession(session) {
  return {
    id: session.id,
    deviceLabel: session.device_label || "未知设备",
    createdAt: session.created_at,
    lastUsedAt: session.last_used_at,
    expiresAt: session.expires_at,
  };
}

export function sessionDeviceLabel(userAgent = "") {
  const value = String(userAgent);
  if (/iPhone|iPad|iPod/i.test(value)) return "iPhone";
  if (/Android/i.test(value)) return "Android";
  if (/Windows/i.test(value)) return "Windows";
  if (/Macintosh|Mac OS/i.test(value)) return "Mac";
  if (/Linux/i.test(value)) return "Linux";
  return "未知设备";
}

function migrationId(token) {
  return "ses_migrated_" + hashSessionToken(token);
}

export async function hasMigrated(token) {
  const id = migrationId(token);
  if (hasSupabase()) {
    const rows = await supabaseRequest(`sessions?id=eq.${id}&select=id&limit=1`);
    return Boolean(rows?.length);
  }
  return (await readStore()).sessions.some(row => row.id === id);
}

export async function createSession(userId, options = {}) {
  const now = options.now ?? Date.now();
  const token = createOpaqueToken(options.bytes);
  const createdAt = new Date(now).toISOString();
  const record = {
    id: options.legacyToken ? migrationId(options.legacyToken) : makeId("ses"),
    user_id: userId,
    token_hash: hashSessionToken(token),
    device_label: String(options.deviceLabel || "未知设备").slice(0, 40),
    created_at: createdAt,
    last_used_at: createdAt,
    expires_at: new Date(now + (options.ttlMs || DEFAULT_TTL_MS)).toISOString(),
    revoked_at: options.revoke ? createdAt : null,
  };

  if (hasSupabase()) {
    const rows = await supabaseRequest("sessions", {
      method: "POST",
      body: record,
      prefer: "return=representation",
    });
    return { token, session: rows?.[0] || record };
  }

  return withLocalLock(async () => {
    const store = await readStore();
    if (store.sessions.some(row => row.id === record.id)) {
      throw Object.assign(new Error("会话已更新，请刷新。"), { statusCode: 409 });
    }
    store.sessions.push(record);
    await writeStore(store);
    return { token, session: record };
  });
}

export async function findSessionByToken(token, options = {}) {
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  let session;

  if (hasSupabase()) {
    const rows = await supabaseRequest(
      `sessions?token_hash=eq.${tokenHash}&select=*&limit=1`,
    );
    session = rows?.[0] || null;
  } else {
    const store = await readStore();
    session = store.sessions.find((item) => item.token_hash === tokenHash) || null;
  }

  if (!isSessionActive(session, options.now ?? Date.now())) return null;
  return session;
}

export async function touchSession(session, options = {}) {
  const now = options.now ?? Date.now();
  if (!session || now - Date.parse(session.last_used_at) < TOUCH_INTERVAL_MS) return session;
  const lastUsedAt = new Date(now).toISOString();

  if (hasSupabase()) {
    const rows = await supabaseRequest(`sessions?id=eq.${encodeURIComponent(session.id)}`, {
      method: "PATCH",
      body: { last_used_at: lastUsedAt },
      prefer: "return=representation",
    });
    return rows?.[0] || { ...session, last_used_at: lastUsedAt };
  }

  const store = await readStore();
  const index = store.sessions.findIndex((item) => item.id === session.id);
  if (index >= 0) store.sessions[index] = { ...store.sessions[index], last_used_at: lastUsedAt };
  await writeStore(store);
  return index >= 0 ? store.sessions[index] : session;
}

export async function renewSession(token, options = {}) {
  const session = await findSessionByToken(token, options);
  if (!session) return null;
  const now = options.now ?? Date.now();
  const next = {
    expires_at: new Date(now + (options.ttlMs || DEFAULT_TTL_MS)).toISOString(),
    last_used_at: new Date(now).toISOString(),
  };

  if (hasSupabase()) {
    const rows = await supabaseRequest(`sessions?id=eq.${encodeURIComponent(session.id)}`, {
      method: "PATCH",
      body: next,
      prefer: "return=representation",
    });
    return { token, session: rows?.[0] || { ...session, ...next } };
  }

  const store = await readStore();
  const index = store.sessions.findIndex((item) => item.id === session.id);
  if (index < 0) return null;
  store.sessions[index] = { ...store.sessions[index], ...next };
  await writeStore(store);
  return { token, session: store.sessions[index] };
}

export async function listSessions(userId, options = {}) {
  const now = options.now ?? Date.now();
  let sessions;

  if (hasSupabase()) {
    const after = encodeURIComponent(new Date(now).toISOString());
    sessions = await supabaseRequest(
      `sessions?user_id=eq.${encodeURIComponent(userId)}&revoked_at=is.null&expires_at=gt.${after}&select=*&order=last_used_at.desc`,
    );
  } else {
    const store = await readStore();
    sessions = store.sessions.filter((item) => item.user_id === userId);
  }

  return (sessions || []).filter((item) => isSessionActive(item, now));
}

async function revokeWhere(userId, query, predicate, options = {}) {
  const revokedAt = new Date(options.now ?? Date.now()).toISOString();
  if (hasSupabase()) {
    const rows = await supabaseRequest(`sessions?user_id=eq.${encodeURIComponent(userId)}&${query}`, {
      method: "PATCH",
      body: { revoked_at: revokedAt },
      prefer: "return=representation",
    });
    return Boolean(rows?.length);
  }

  const store = await readStore();
  const session = store.sessions.find((item) => item.user_id === userId && predicate(item));
  if (!session) return false;
  session.revoked_at = revokedAt;
  await writeStore(store);
  return true;
}

export function revokeSessionById(userId, sessionId, options) {
  return revokeWhere(
    userId,
    `id=eq.${encodeURIComponent(sessionId)}`,
    (item) => item.id === sessionId,
    options,
  );
}

export function revokeSessionByToken(userId, token, options) {
  const tokenHash = hashSessionToken(token);
  return revokeWhere(userId, `token_hash=eq.${tokenHash}`, (item) => item.token_hash === tokenHash, options);
}
