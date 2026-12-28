async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "提醒服务暂不可用");
  return data;
}

function headers(token) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

export async function fetchDueReminders(token, dueBefore = new Date().toISOString(), fetchImpl = fetch) {
  const response = await fetchImpl(`/api/reminders?dueBefore=${encodeURIComponent(dueBefore)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return readJson(response);
}

export async function upsertTaskReminder(token, task, triggerAt, timezone, fetchImpl = fetch, generation) {
  const response = await fetchImpl("/api/reminders", {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({
      action: "upsert", generation,
      task: { id: String(task.id), title: task.title, note: task.note || "", triggerAt, timezone },
    }),
  });
  return readJson(response);
}

async function reminderAction(token, action, reminderId, extra = {}, fetchImpl = fetch) {
  const response = await fetchImpl("/api/reminders", {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({ action, reminderId, ...extra }),
  });
  return readJson(response);
}

export function acknowledgeTaskReminder(token, reminderId, fetchImpl = fetch) {
  return reminderAction(token, "acknowledge", reminderId, {}, fetchImpl);
}

export function snoozeTaskReminder(token, reminderId, minutes = 10, fetchImpl = fetch) {
  return reminderAction(token, "snooze", reminderId, { minutes }, fetchImpl);
}

export async function cancelTaskReminder(token, taskId, fetchImpl = fetch) {
  const response = await fetchImpl(`/api/reminders?taskId=${encodeURIComponent(String(taskId))}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  return readJson(response);
}
