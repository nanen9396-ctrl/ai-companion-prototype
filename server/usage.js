import { createHmac } from "node:crypto";
import { hasSupabase, supabaseRequest } from "./models/supabase.js";

const fallbackSecret = "local-development-usage-secret";

function usageError(message, code, statusCode, retryAfter = 0) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  error.retryAfter = retryAfter;
  return error;
}

export function fingerprintRequest(req, secret = process.env.SESSION_SECRET || fallbackSecret) {
  const anonymousId = String(req.headers?.["x-anonymous-id"] || "").trim().slice(0, 128);
  const ip = String(req.headers?.["x-forwarded-for"] || req.socket?.remoteAddress || "")
    .split(",")[0]
    .trim();
  const userAgent = String(req.headers?.["user-agent"] || "").slice(0, 256);
  return createHmac("sha256", secret).update(`${anonymousId}|${ip}|${userAgent}`).digest("hex");
}

export function createMemoryUsageStore() {
  const counters = new Map();

  return {
    async consume({ subjectHash, scope, limit, windowSeconds, now = Date.now() }) {
      const windowMs = Math.max(0, windowSeconds) * 1000;
      const bucket = windowMs ? Math.floor(now / windowMs) : 0;
      const key = `${subjectHash}:${scope}:${bucket}`;
      const count = (counters.get(key) || 0) + 1;
      counters.set(key, count);
      const allowed = count <= limit;
      const retryAfter = !allowed && windowMs ? Math.max(1, Math.ceil(((bucket + 1) * windowMs - now) / 1000)) : 0;
      return { allowed, remaining: Math.max(limit - count, 0), retryAfter };
    },
  };
}

const memoryStore = createMemoryUsageStore();

export async function consumeUsage(input) {
  if (!hasSupabase()) return memoryStore.consume(input);
  const rows = await supabaseRequest("rpc/consume_api_usage", {
    method: "POST",
    body: {
      p_subject_hash: input.subjectHash,
      p_scope: input.scope,
      p_limit: input.limit,
      p_window_seconds: input.windowSeconds,
    },
  });
  const result = Array.isArray(rows) ? rows[0] : rows;
  return {
    allowed: Boolean(result?.allowed),
    remaining: Number(result?.remaining || 0),
    retryAfter: Number(result?.retry_after || 0),
  };
}

export async function enforceChatUsage({
  req,
  userId = "",
  consume = consumeUsage,
  secret = process.env.SESSION_SECRET || fallbackSecret,
}) {
  const subjectHash = userId
    ? createHmac("sha256", secret).update(`user:${userId}`).digest("hex")
    : fingerprintRequest(req, secret);
  const minuteLimit = userId ? 30 : 8;
  const minute = await consume({ subjectHash, scope: "chat_minute", limit: minuteLimit, windowSeconds: 60 });
  if (!minute.allowed) {
    throw usageError("发送得太快了，请稍后再继续。", "RATE_LIMITED", 429, minute.retryAfter);
  }

  if (userId) return { rateRemaining: minute.remaining };

  const total = await consume({ subjectHash, scope: "anonymous_chat_total", limit: 10, windowSeconds: 0 });
  if (!total.allowed) {
    throw usageError(
      "首页 10 条免费对话已用完，请先在「我的」输入激活码。",
      "ANONYMOUS_LIMIT_REACHED",
      403,
    );
  }
  return { rateRemaining: minute.remaining, anonymousRemaining: total.remaining };
}
