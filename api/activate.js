import { createUserSession } from "../server/auth.js";
import { activateUser, entitlementsForTier, getUserProfile, saveUserProfile } from "../server/models/user.js";
import { hasSupabase } from "../server/models/supabase.js";

function parseBody(req) {
  return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
}

export default async function handler(req, res) {
  try {
    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method not allowed" });
    }

    const body = parseBody(req);
    const user = await activateUser(body.code);
    if (!user) {
      return res.status(403).json({ error: "激活码无效" });
    }

    const profile = body.profile ? await saveUserProfile(user.id, body.profile) : await getUserProfile(user.id);
    const session = await createUserSession(user, req);
    return res.status(200).json({
      active: true,
      userId: user.id,
      sessionToken: session.token,
      sessionId: session.sessionId,
      sessionExpiresAt: session.expiresAt,
      tier: user.tier || "standard",
      entitlements: entitlementsForTier(user.tier),
      cloudDurable: hasSupabase(),
      profile,
      needsProfile: !profile?.nickname && !profile?.location,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ error: error.message || "激活服务暂时不可用" });
  }
}
