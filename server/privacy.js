import { hashTelemetrySubject } from "./telemetry.js";
import { listDevices } from "./models/device.js";
import { makeId, nowIso, readStore, writeStore } from "./models/jsonStore.js";
import { listReportsForUser } from "./models/report.js";
import { hasSupabase, supabaseRequest } from "./models/supabase.js";
import { entitlementsForTier, getUserById, getUserProfile } from "./models/user.js";
import { getUserState } from "./models/userState.js";

function publicReport(report) {
  return {
    id: report.id,
    category: report.category,
    detail: report.detail,
    status: report.status,
    resolution: report.resolution || "",
    createdAt: report.created_at,
    resolvedAt: report.resolved_at || null,
  };
}

async function createPrivacyJob(userId, jobType, status = "completed") {
  const now = nowIso();
  const job = {
    id: makeId("privacy"),
    user_id: userId,
    subject_hash: hashTelemetrySubject(userId),
    job_type: jobType,
    status,
    requested_at: now,
    completed_at: status === "completed" ? now : null,
  };
  if (hasSupabase()) {
    const rows = await supabaseRequest("privacy_jobs", {
      method: "POST",
      body: job,
      prefer: "return=representation",
    });
    return rows?.[0] || job;
  }
  const store = await readStore();
  store.privacyJobs.push(job);
  await writeStore(store);
  return job;
}

export async function buildUserExport(userId) {
  const user = await getUserById(userId);
  if (!user) throw new Error("账号不存在");
  const [profile, stateRecord, devices, reports] = await Promise.all([
    getUserProfile(userId),
    getUserState(userId),
    listDevices(userId),
    listReportsForUser(userId),
  ]);
  await createPrivacyJob(userId, "export");
  return {
    formatVersion: 1,
    exportedAt: nowIso(),
    account: {
      userId: user.id,
      tier: user.tier || "standard",
      entitlements: entitlementsForTier(user.tier || "standard"),
      createdAt: user.created_at || null,
    },
    profile,
    state: stateRecord?.state || null,
    devices,
    reports: reports.map(publicReport),
  };
}

export async function deleteUserAccountWithAudit(userId) {
  if (!userId) throw new Error("账号不存在");
  const subjectHash = hashTelemetrySubject(userId);
  if (hasSupabase()) {
    const rows = await supabaseRequest("rpc/delete_user_account", {
      method: "POST",
      body: { p_user_id: userId, p_job_id: makeId("privacy"), p_subject_hash: subjectHash },
    });
    if (!rows?.[0]) throw new Error("账号不存在或已经删除");
    return rows[0];
  }

  const store = await readStore();
  if (!store.users.some((user) => user.id === userId)) throw new Error("账号不存在或已经删除");
  const job = {
    id: makeId("privacy"),
    user_id: null,
    subject_hash: subjectHash,
    job_type: "delete",
    status: "completed",
    requested_at: nowIso(),
    completed_at: nowIso(),
  };
  store.users = store.users.filter((item) => item.id !== userId);
  store.profiles = store.profiles.filter((item) => item.user_id !== userId);
  store.devices = store.devices.filter((item) => item.user_id !== userId);
  store.userStates = store.userStates.filter((item) => item.user_id !== userId);
  store.reports = store.reports.filter((item) => item.user_id !== userId);
  store.sessions = store.sessions.filter((item) => item.user_id !== userId);
  store.privacyJobs = store.privacyJobs.map((item) => item.user_id === userId ? { ...item, user_id: null } : item);
  store.privacyJobs.push(job);
  await writeStore(store);
  return job;
}
