import { createHmac, timingSafeEqual } from "node:crypto";
import { getUserById } from "./models/user.js";
import {
  createSession,
  findSessionByToken,
  hasMigrated,
  sessionDeviceLabel,
  touchSession,
} from "./models/session.js";

const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function configuredSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  return process.env.NODE_ENV === "production" ? "" : "local-development-session-secret-change-before-release";
}

function signature(payload, secret) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSessionToken(user, options = {}) {
  const secret = options.secret || configuredSecret();
  if (secret.length < 32) throw new Error("SESSION_SECRET 必须至少 32 个字符");
  const now = options.now ?? Date.now();
  const payload = Buffer.from(
    JSON.stringify({ userId: user.id, tier: user.tier || "standard", iat: now, exp: now + (options.ttlMs || DEFAULT_TTL_MS) }),
  ).toString("base64url");
  return `${payload}.${signature(payload, secret)}`;
}

export function verifySessionToken(token, options = {}) {
  try {
    const secret = options.secret || configuredSecret();
    if (!secret || !token) return null;
    const parts = String(token).split(".");
    if (parts.length !== 2) return null;
    const [payload, providedSignature] = parts;
    if (!payload || !providedSignature) return null;
    const expected = Buffer.from(signature(payload, secret));
    const provided = Buffer.from(providedSignature);
    if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) return null;
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const now = options.now ?? Date.now();
    if (!session.userId || !session.exp || session.exp < now) return null;
    return session;
  } catch {
    return null;
  }
}

export function sessionTokenFromRequest(req) {
  const authorization = String(req.headers?.authorization || "");
  if (authorization.toLowerCase().startsWith("bearer ")) return authorization.slice(7).trim();
  return String(req.headers?.["x-session-token"] || "").trim();
}

export async function createUserSession(user, req, options = {}) {
  const created = await createSession(user.id, {
    ...options,
    deviceLabel: options.deviceLabel || sessionDeviceLabel(req?.headers?.["user-agent"]),
  });
  return {
    token: created.token,
    sessionId: created.session.id,
    expiresAt: created.session.expires_at,
  };
}

export async function resolveSessionToken(token, options = {}) {
  if (token?.includes(".")) {
    const legacy = verifySessionToken(token, options);
    if (!legacy || await hasMigrated(token)) return null;
    return { ...legacy, sessionId: null, expiresAt: new Date(legacy.exp).toISOString(), legacy: true };
  }
  const opaque = await findSessionByToken(token, options);
  if (opaque) {
    const session = await touchSession(opaque, options);
    return {
      userId: session.user_id,
      sessionId: session.id,
      expiresAt: session.expires_at,
      legacy: false,
    };
  }

  return null;
}

export async function requireUser(req) {
  const session = await resolveSessionToken(sessionTokenFromRequest(req));
  if (session) return session;
  const error = new Error("登录状态已失效，请重新输入激活码");
  error.statusCode = 401;
  throw error;
}

export async function requireActiveUser(req) {
  const session = await requireUser(req);
  const user = await getUserById(session.userId);
  if (user) return { ...session, tier: user.tier || session.tier || "standard" };
  const error = new Error("登录状态已失效，请重新输入激活码");
  error.statusCode = 401;
  throw error;
}
