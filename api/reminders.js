import { requireActiveUser } from "../server/auth.js";
import {
  acknowledgeReminder,
  cancelTaskReminders,
  listDueReminders,
  snoozeReminder,
  upsertReminder,
} from "../server/models/reminder.js";

function parseBody(req) {
  return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
}

function queryFrom(req) {
  return new URL(req.url || "/api/reminders", "http://localhost").searchParams;
}

export default async function handler(req, res) {
  try {
    const { userId } = await requireActiveUser(req);
    if (req.method === "GET") {
      const dueBefore = queryFrom(req).get("dueBefore") || new Date().toISOString();
      return res.status(200).json(await listDueReminders(userId, dueBefore));
    }
    if (req.method === "POST") {
      const body = parseBody(req);
      if (body.action === "upsert") return res.status(200).json({ reminder: await upsertReminder(userId, body, body.generation ?? null) });
      if (body.action === "snooze") return res.status(200).json({ reminder: await snoozeReminder(userId, body.reminderId, body.minutes) });
      if (body.action === "acknowledge") return res.status(200).json({ reminder: await acknowledgeReminder(userId, body.reminderId) });
      return res.status(400).json({ error: "提醒操作无效" });
    }
    if (req.method === "DELETE") {
      const taskId = queryFrom(req).get("taskId");
      return res.status(200).json({ cancelled: await cancelTaskReminders(userId, taskId) });
    }
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ error: error.message || "提醒服务暂不可用" });
  }
}
