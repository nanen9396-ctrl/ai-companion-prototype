import { makeId, nowIso, readStore, writeStore } from "./jsonStore.js";
import { hasSupabase, supabaseRequest } from "./supabase.js";

export async function createReport(userId, input = {}) {
  const detail = String(input.detail || "").trim().slice(0, 2000);
  if (!detail) throw new Error("请填写需要反馈的内容");
  const report = {
    id: makeId("report"),
    user_id: userId,
    category: String(input.category || "内容问题").trim().slice(0, 40),
    detail,
    status: "open",
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  if (hasSupabase()) {
    const rows = await supabaseRequest("content_reports", {
      method: "POST",
      body: report,
      prefer: "return=representation",
    });
    return rows?.[0] || report;
  }
  const store = await readStore();
  store.reports.push(report);
  await writeStore(store);
  return report;
}

export async function listReportsForUser(userId) {
  if (hasSupabase()) {
    return (await supabaseRequest(
      `content_reports?user_id=eq.${encodeURIComponent(userId)}&select=*&order=created_at.desc`,
    )) || [];
  }
  const store = await readStore();
  return store.reports.filter((report) => report.user_id === userId);
}
