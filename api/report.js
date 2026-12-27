import { requireActiveUser } from "../server/auth.js";
import { createReport } from "../server/models/report.js";

function parseBody(req) {
  return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
}

export default async function handler(req, res) {
  try {
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
    const { userId } = await requireActiveUser(req);
    const report = await createReport(userId, parseBody(req));
    return res.status(201).json({ report });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ error: error.message });
  }
}
