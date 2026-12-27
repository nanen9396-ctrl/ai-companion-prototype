import { requireActiveUser } from "../server/auth.js";
import { deleteUserState, getUserState, saveUserState } from "../server/models/userState.js";

function parseBody(req) {
  return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
}

export default async function handler(req, res) {
  try {
    const { userId } = await requireActiveUser(req);
    if (req.method === "GET") {
      const record = await getUserState(userId);
      return res.status(200).json({ state: record?.state || null, updatedAt: record?.updated_at || null });
    }
    if (req.method === "PUT" || req.method === "POST") {
      const record = await saveUserState(userId, parseBody(req).state);
      return res.status(200).json({ state: record.state, updatedAt: record.updated_at });
    }
    if (req.method === "DELETE") {
      await deleteUserState(userId);
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ error: error.message });
  }
}
