import {
  createUserSession,
  requireActiveUser,
  sessionTokenFromRequest,
} from "../server/auth.js";
import {
  listSessions,
  publicSession,
  renewSession,
  revokeSessionById,
  revokeSessionByToken,
} from "../server/models/session.js";

function parseBody(req) {
  return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
}

export default async function handler(req, res) {
  try {
    const auth = await requireActiveUser(req);
    const requestToken = sessionTokenFromRequest(req);

    const migrate = (revoke = false) => createUserSession({ id: auth.userId }, req, {
      legacyToken: requestToken, revoke,
    });

    if (req.method === "GET") {
      const upgraded = auth.legacy
        ? await migrate()
        : null;
      const currentSessionId = upgraded?.sessionId || auth.sessionId;
      const sessions = (await listSessions(auth.userId)).map((session) => ({
        ...publicSession(session),
        current: session.id === currentSessionId,
      }));
      return res.status(200).json({
        active: true,
        userId: auth.userId,
        tier: auth.tier,
        sessionToken: upgraded?.token || null,
        sessionExpiresAt: upgraded?.expiresAt || auth.expiresAt,
        sessions,
      });
    }

    if (req.method === "PATCH" || req.method === "PUT") {
      const renewed = auth.legacy
        ? await migrate()
        : await renewSession(requestToken);
      if (!renewed) return res.status(401).json({ error: "会话已失效，请重新激活" });
      return res.status(200).json({
        sessionToken: renewed.token,
        sessionId: renewed.sessionId || renewed.session.id,
        sessionExpiresAt: renewed.expiresAt || renewed.session.expires_at,
      });
    }

    if (req.method === "DELETE") {
      const body = parseBody(req);
      const revoked = body.id
        ? await revokeSessionById(auth.userId, String(body.id))
        : auth.legacy
          ? Boolean(await migrate(true))
          : await revokeSessionByToken(auth.userId, requestToken);
      if (!revoked) return res.status(404).json({ error: "会话不存在或已经退出" });
      return res.status(200).json({ ok: true, current: !body.id || body.id === auth.sessionId });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ error: error.message });
  }
}
