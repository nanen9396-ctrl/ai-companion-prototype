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
      return res.status(200).json({ state: record?.state || null, generation: record?.generation || null, revision: record?.revision || null, updatedAt: record?.updated_at || null });
    }
    if (req.method === "PUT" || req.method === "POST") {
      const { state, generation, revision, changes } = parseBody(req);
      const record = await saveUserState(userId, state, generation, revision, changes === true);
      return res.status(200).json({ state: record.state, revision: record.revision, updatedAt: record.updated_at });
    }
    if (req.method === "DELETE") {
      const { generation } = await deleteUserState(userId);
      return res.status(200).json({ ok: true, generation });
    }
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ error: error.message });
  }
}
