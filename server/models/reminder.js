import { createHash } from "node:crypto";

import { nowIso, readStore, writeStore, withLocalLock } from "./jsonStore.js";
import { hasSupabase, supabaseRequest } from "./supabase.js";

function text(value, max) {
  return String(value || "").trim().slice(0, max);
}

function taskId(value) {
  const result = text(value, 80);
  if (!/^[A-Za-z0-9_-]+$/.test(result)) throw new Error("安排 ID 无效");
  return result;
}

function triggerTime(value) {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new Error("提醒时间无效");
  return new Date(parsed).toISOString();
}

function identity(...parts) {
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 40);
}

function publicNotification(item) {
  return {
    id: item.id,
    reminderId: item.reminder_id,
    type: item.type,
    title: item.title,
    text: item.body,
    metadata: item.metadata || {},
    createdAt: item.created_at,
    readAt: item.read_at,
  };
}

export async function upsertReminder(userId, input, generation = null) {
  const task = input?.task || input || {};
  const id = taskId(task.id);
  const title = text(task.title, 80);
  if (!title) throw new Error("安排内容不能为空");
  const triggerAt = triggerTime(task.triggerAt);
  const idempotencyKey = identity(userId, id, triggerAt, ...(generation ? [generation] : []));
  const record = {
    id: `rem_${identity(userId, id, ...(generation ? [generation] : []))}`,
    user_id: userId,
    task_id: id,
    title,
    note: text(task.note, 160),
    timezone: text(task.timezone || "Asia/Shanghai", 64),
    trigger_at: triggerAt,
    status: "pending",
    snooze_count: 0,
    idempotency_key: idempotencyKey,
    updated_at: nowIso(),
  };

  if (hasSupabase()) {
    const rows = await supabaseRequest("rpc/schedule_companion_reminder", {
      method: "POST",
      body: { p_job: record, p_generation: generation },
    });
    if (!rows?.length) throw Object.assign(new Error("安排已在其它设备清空。"), { statusCode: 409 });
    return rows[0];
  }

  return withLocalLock(async () => {
    const store = await readStore();
    if ((store.userStates.find(row => row.user_id === userId)?.state?._generation || null) !== generation) {
      throw Object.assign(new Error("安排已在其它设备清空。"), { statusCode: 409 });
    }
    const index = store.reminderJobs.findIndex(item => item.id === record.id);
    const previous = store.reminderJobs[index];
    const same = previous?.trigger_at === triggerAt && previous.status !== "cancelled";
    const next = { ...previous, ...record, created_at: previous?.created_at || nowIso(),
      ...(same && { status: previous.status, snooze_count: previous.snooze_count }) };
    if (index >= 0) store.reminderJobs[index] = next;
    else store.reminderJobs.push(next);
    await writeStore(store);
    return next;
  });
}

function notificationRecord(userId, reminder, now) {
  return {
    id: `notice_${reminder.id}`,
    user_id: userId,
    reminder_id: reminder.id,
    type: "schedule_reminder",
    title: "今日安排提醒",
    body: `${reminder.title} · ${new Date(reminder.trigger_at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false })}`,
    source_id: reminder.task_id,
    metadata: { taskId: reminder.task_id, title: reminder.title, note: reminder.note, triggerAt: reminder.trigger_at },
    created_at: now,
    read_at: null,
    cancelled_at: null,
  };
}

async function createNotification(userId, reminder, now) {
  const notification = notificationRecord(userId, reminder, now);

  if (hasSupabase()) {
    await supabaseRequest("user_notifications?on_conflict=id", {
      method: "POST",
      body: notification,
      prefer: "resolution=merge-duplicates,return=minimal",
    });
    return;
  }
  const store = await readStore();
  const index = store.userNotifications.findIndex((item) => item.id === notification.id);
  if (index >= 0) store.userNotifications[index] = notification;
  else store.userNotifications.push(notification);
  await writeStore(store);
}

export async function listDueReminders(userId, dueBefore = new Date()) {
  const before = new Date(dueBefore);
  if (!Number.isFinite(before.getTime())) throw new Error("到期查询时间无效");
  const now = nowIso();
  let due;

  if (hasSupabase()) {
    due = await supabaseRequest(`reminder_jobs?user_id=eq.${encodeURIComponent(userId)}&status=eq.pending&trigger_at=lte.${encodeURIComponent(before.toISOString())}&select=*&order=trigger_at.asc`);
    for (const reminder of due || []) {
      const fired = await supabaseRequest(`reminder_jobs?id=eq.${encodeURIComponent(reminder.id)}&user_id=eq.${encodeURIComponent(userId)}&status=eq.pending`, {
        method: "PATCH",
        body: { status: "fired", updated_at: now },
        prefer: "return=representation",
      });
      if (fired?.length) {
        try { await createNotification(userId, fired[0], now); }
        catch (error) { if (error.statusCode !== 409) throw error; }
      }
    }
    const notifications = await supabaseRequest(`user_notifications?user_id=eq.${encodeURIComponent(userId)}&cancelled_at=is.null&select=*&order=created_at.desc&limit=30`);
    return { notifications: (notifications || []).map(publicNotification), dueCount: due?.length || 0 };
  }

  return withLocalLock(async () => {
    const store = await readStore();
    due = store.reminderJobs.filter((item) => item.user_id === userId && item.status === "pending" && Date.parse(item.trigger_at) <= before.getTime());
    for (const reminder of due) {
      reminder.status = "fired";
      reminder.updated_at = now;
      const notification = notificationRecord(userId, reminder, now);
      const index = store.userNotifications.findIndex((item) => item.id === notification.id);
      if (index >= 0) store.userNotifications[index] = notification;
      else store.userNotifications.push(notification);
    }
    if (due.length) await writeStore(store);
    return {
      notifications: store.userNotifications.filter((item) => item.user_id === userId && !item.cancelled_at).map(publicNotification),
      dueCount: due.length,
    };
  });
}

async function findReminder(userId, reminderId) {
  if (hasSupabase()) {
    const rows = await supabaseRequest(`reminder_jobs?id=eq.${encodeURIComponent(reminderId)}&user_id=eq.${encodeURIComponent(userId)}&select=*&limit=1`);
    return rows?.[0] || null;
  }
  const store = await readStore();
  return store.reminderJobs.find((item) => item.id === reminderId && item.user_id === userId) || null;
}

export async function snoozeReminder(userId, reminderId, minutes = 10) {
  const reminder = await findReminder(userId, text(reminderId, 80));
  if (!reminder) throw Object.assign(new Error("提醒不存在"), { statusCode: 404 });
  if (Number(reminder.snooze_count) >= 3) throw new Error("这条安排已经稍后提醒三次了");
  const triggerAt = new Date(Date.now() + Math.max(1, Math.min(60, Number(minutes) || 10)) * 60_000).toISOString();
  const patch = {
    status: "pending",
    trigger_at: triggerAt,
    snooze_count: Number(reminder.snooze_count) + 1,
    idempotency_key: identity(userId, reminder.task_id, triggerAt),
    updated_at: nowIso(),
  };
  if (hasSupabase()) {
    const rows = await supabaseRequest(`reminder_jobs?id=eq.${encodeURIComponent(reminder.id)}&user_id=eq.${encodeURIComponent(userId)}`, { method: "PATCH", body: patch, prefer: "return=representation" });
    await supabaseRequest(`user_notifications?reminder_id=eq.${encodeURIComponent(reminder.id)}&user_id=eq.${encodeURIComponent(userId)}`, { method: "PATCH", body: { cancelled_at: nowIso() }, prefer: "return=minimal" });
    return rows?.[0] || { ...reminder, ...patch };
  }
  const store = await readStore();
  const index = store.reminderJobs.findIndex((item) => item.id === reminder.id);
  store.reminderJobs[index] = { ...reminder, ...patch };
  store.userNotifications.forEach((item) => { if (item.reminder_id === reminder.id && item.user_id === userId) item.cancelled_at = nowIso(); });
  await writeStore(store);
  return store.reminderJobs[index];
}

export async function acknowledgeReminder(userId, reminderId) {
  const reminder = await findReminder(userId, text(reminderId, 80));
  if (!reminder) throw Object.assign(new Error("提醒不存在"), { statusCode: 404 });
  const updatedAt = nowIso();
  if (hasSupabase()) {
    const rows = await supabaseRequest(`reminder_jobs?id=eq.${encodeURIComponent(reminder.id)}&user_id=eq.${encodeURIComponent(userId)}`, { method: "PATCH", body: { status: "acknowledged", updated_at: updatedAt }, prefer: "return=representation" });
    await supabaseRequest(`user_notifications?reminder_id=eq.${encodeURIComponent(reminder.id)}&user_id=eq.${encodeURIComponent(userId)}`, { method: "PATCH", body: { read_at: updatedAt }, prefer: "return=minimal" });
    return rows?.[0] || { ...reminder, status: "acknowledged", updated_at: updatedAt };
  }
  const store = await readStore();
  const index = store.reminderJobs.findIndex((item) => item.id === reminder.id);
  store.reminderJobs[index] = { ...reminder, status: "acknowledged", updated_at: updatedAt };
  store.userNotifications.forEach((item) => { if (item.reminder_id === reminder.id && item.user_id === userId) item.read_at = updatedAt; });
  await writeStore(store);
  return store.reminderJobs[index];
}

export async function cancelTaskReminders(userId, rawTaskId) {
  const id = taskId(rawTaskId);
  const cancelledAt = nowIso();
  if (hasSupabase()) {
    const rows = await supabaseRequest(`reminder_jobs?user_id=eq.${encodeURIComponent(userId)}&task_id=eq.${encodeURIComponent(id)}&status=in.(pending,fired)`, { method: "PATCH", body: { status: "cancelled", updated_at: cancelledAt }, prefer: "return=representation" });
    await supabaseRequest(`user_notifications?user_id=eq.${encodeURIComponent(userId)}&source_id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: { cancelled_at: cancelledAt }, prefer: "return=minimal" });
    return Boolean(rows?.length);
  }
  const store = await readStore();
  let changed = false;
  store.reminderJobs.forEach((item) => {
    if (item.user_id === userId && item.task_id === id && ["pending", "fired"].includes(item.status)) {
      item.status = "cancelled";
      item.updated_at = cancelledAt;
      changed = true;
    }
  });
  store.userNotifications.forEach((item) => { if (item.user_id === userId && item.source_id === id) item.cancelled_at = cancelledAt; });
  await writeStore(store);
  return changed;
}
