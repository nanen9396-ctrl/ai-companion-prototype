import { makeId, nowIso, readStore, writeStore } from "./jsonStore.js";
import { hasSupabase, supabaseRequest } from "./supabase.js";

const defaultActivationCodes = ["NANYU-2026", "NANEN-2026", "AI-COMPANION-001"];

export function normalizeActivationCode(code) {
  return String(code || "").trim().toUpperCase();
}

export function validActivationCodes() {
  const source = process.env.ACTIVATION_CODES || (process.env.NODE_ENV === "production" ? "" : defaultActivationCodes.join(","));
  return source
    .split(",")
    .map((code) => normalizeActivationCode(code))
    .filter(Boolean);
}

export function tierForActivationCode(code) {
  const premiumCodes = String(process.env.PREMIUM_ACTIVATION_CODES || "")
    .split(",")
    .map(normalizeActivationCode)
    .filter(Boolean);
  return premiumCodes.includes(normalizeActivationCode(code)) ? "premium" : "standard";
}

export function entitlementsForTier(tier) {
  return tier === "premium"
    ? ["unlimited_chat", "living_game", "memory_sync", "premium_preview"]
    : ["unlimited_chat", "living_game", "memory_sync"];
}

export async function activateUser(code) {
  const activationCode = normalizeActivationCode(code);

  if (hasSupabase()) {
    const rows = await supabaseRequest("rpc/redeem_activation_code", {
      method: "POST",
      body: { p_code: activationCode, p_user_id: makeId("user") },
    });
    return rows?.[0] || null;
  }

  const store = await readStore();
  const storedCode = store.activationCodes.find(
    (item) => item.code === activationCode && item.status === "active",
  );
  if (!validActivationCodes().includes(activationCode) && !storedCode) return null;

  let user = store.users.find((item) => item.activation_code === activationCode);
  if (!user) {
    const now = nowIso();
    user = {
      id: makeId("user"),
      activation_code: activationCode,
      tier: storedCode?.tier || tierForActivationCode(activationCode),
      created_at: now,
      updated_at: now,
    };
    store.users.push(user);
    if (storedCode) {
      storedCode.assigned_user_id = user.id;
      storedCode.used_at = now;
      storedCode.updated_at = now;
    }
    await writeStore(store);
  }
  return user;
}

export async function getUserProfile(userId) {
  if (!userId) return null;
  if (hasSupabase()) {
    const rows = await supabaseRequest(
      `user_profiles?user_id=eq.${encodeURIComponent(userId)}&select=*&limit=1`,
    );
    return rows?.[0] || null;
  }
  const store = await readStore();
  return store.profiles.find((profile) => profile.user_id === userId) || null;
}

export async function getUserById(userId) {
  if (!userId) return null;
  if (hasSupabase()) {
    const rows = await supabaseRequest(
      `users?id=eq.${encodeURIComponent(userId)}&status=eq.active&select=*&limit=1`,
    );
    return rows?.[0] || null;
  }
  const store = await readStore();
  return store.users.find((user) => user.id === userId && user.status !== "revoked") || null;
}

export async function saveUserProfile(userId, profile) {
  const nextProfile = {
    user_id: userId,
    nickname: String(profile?.nickname || "").trim(),
    location: String(profile?.location || "").trim(),
    conversation_style: String(profile?.conversation_style || "").trim(),
    updated_at: nowIso(),
  };

  if (hasSupabase()) {
    const rows = await supabaseRequest("user_profiles?on_conflict=user_id", {
      method: "POST",
      body: nextProfile,
      prefer: "resolution=merge-duplicates,return=representation",
    });
    return rows?.[0] || nextProfile;
  }

  const store = await readStore();
  const existingIndex = store.profiles.findIndex((item) => item.user_id === userId);

  if (existingIndex >= 0) {
    store.profiles[existingIndex] = { ...store.profiles[existingIndex], ...nextProfile };
  } else {
    store.profiles.push(nextProfile);
  }
  await writeStore(store);
  return nextProfile;
}

export async function deleteUserAccount(userId) {
  if (!userId) return false;
  if (hasSupabase()) {
    await supabaseRequest(`users?id=eq.${encodeURIComponent(userId)}`, { method: "DELETE" });
    return true;
  }
  const store = await readStore();
  const existed = store.users.some((user) => user.id === userId);
  store.users = store.users.filter((user) => user.id !== userId);
  store.profiles = store.profiles.filter((profile) => profile.user_id !== userId);
  store.devices = store.devices.filter((device) => device.user_id !== userId);
  store.userStates = store.userStates.filter((state) => state.user_id !== userId);
  store.reports = store.reports.filter((report) => report.user_id !== userId);
  store.sessions = store.sessions.filter((session) => session.user_id !== userId);
  store.privacyJobs = store.privacyJobs.map((job) => job.user_id === userId ? { ...job, user_id: null } : job);
  await writeStore(store);
  return existed;
}
