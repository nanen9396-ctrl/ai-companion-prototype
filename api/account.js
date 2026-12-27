import { requireActiveUser } from "../server/auth.js";
import { listDevices } from "../server/models/device.js";
import { getUserProfile, saveUserProfile } from "../server/models/user.js";
import { getUserState } from "../server/models/userState.js";
import { buildUserExport, deleteUserAccountWithAudit } from "../server/privacy.js";

function parseBody(req) {
  return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
}

function query(req) {
  return new URL(req.url || "/api/account", "http://localhost").searchParams;
}

export default async function handler(req, res) {
  try {
    const { userId } = await requireActiveUser(req);
    if (req.method === "GET") {
      if (query(req).get("export") === "1") {
        const data = await buildUserExport(userId);
        res.setHeader("Content-Disposition", 'attachment; filename="companion-data.json"');
        return res.status(200).json(data);
      }
      const [profile, state, devices] = await Promise.all([
        getUserProfile(userId),
        getUserState(userId),
        listDevices(userId),
      ]);
      return res.status(200).json({ profile, state: state?.state || null, devices });
    }
    if (req.method === "PATCH" || req.method === "PUT") {
      const profile = await saveUserProfile(userId, parseBody(req).profile);
      return res.status(200).json({ profile });
    }
    if (req.method === "DELETE") {
      if (parseBody(req).confirmation !== "DELETE") {
        return res.status(400).json({ error: "请确认永久删除账号" });
      }
      const deletion = await deleteUserAccountWithAudit(userId);
      return res.status(200).json({ ok: true, deletion });
    }
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ error: error.message });
  }
}
