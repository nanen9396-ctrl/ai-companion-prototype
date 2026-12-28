import { createHmac } from "node:crypto";
import { hasSupabase, supabaseRequest } from "./models/supabase.js";
import { fingerprintRequest } from "./usage.js";

const localTurns = new Map();
const windowMs = 15 * 60_000;
const clockSkewMs = 2 * 60_000;
const turnPattern = /^(\d{13})\.[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

function expiredTurn() {
  return Object.assign(new Error("这条消息的重试窗口已结束，请先核对结果。"), {
    statusCode: 409, code: "TURN_EXPIRED",
  });
}

export function turnExpiry(turnId, now = Date.now()) {
  if (turnId === undefined) return null; // Older JSON clients can omit the identifier.
  const issued = Number(typeof turnId === "string" && turnPattern.exec(turnId)?.[1]);
  if (!issued || issued + windowMs <= now || issued > now + clockSkewMs) throw expiredTurn();
  return issued + windowMs;
}

export async function claimTurn(req, userId, character, turnId, expiresAt) {
  if (!expiresAt) return null;
  if (expiresAt <= Date.now()) throw expiredTurn();
  const owner = userId ? "user:" + userId : "anon:" + fingerprintRequest(req);
  const key = createHmac("sha256", process.env.SESSION_SECRET || "local-turn")
    .update(JSON.stringify([owner, character, turnId.toLowerCase()])).digest("hex");

  const remote = hasSupabase();
  let claim;
  if (remote) {
    claim = await supabaseRequest("rpc/claim_chat_turn", {
      method: "POST", body: { p_key: key, p_expires_at: new Date(expiresAt).toISOString() },
    });
  } else {
    for (const [id, entry] of localTurns) {
      if (entry.expiresAt <= Date.now()) localTurns.delete(id);
    }
    claim = localTurns.get(key) || { fresh: true };
    if (!claim.completed) localTurns.set(key, { expiresAt });
  }
  if (claim?.expired) throw expiredTurn();
  if (!claim?.fresh && !claim?.usage && !claim?.completed) {
    throw Object.assign(new Error("此轮已受理，暂未确认结果。"), { statusCode: 409, code: "TURN_ACCEPTED" });
  }

  async function save(localEntry, patch) {
    if (expiresAt <= Date.now()) return;
    if (!remote) {
      localTurns.set(key, { ...localEntry, expiresAt });
      return;
    }
    await supabaseRequest("chat_turns?turn_key=eq." + key, {
      method: "PATCH", body: patch, prefer: "return=minimal",
    });
  }

  return {
    usage: claim.usage,
    completed: claim.completed,
    async release() {
      if (!remote) return localTurns.delete(key);
      await supabaseRequest("chat_turns?turn_key=eq." + key, {
        method: "DELETE", prefer: "return=minimal",
      });
    },
    async retry(usage) {
      if (claim.fresh) await save({ usage }, { retry_usage: usage });
    },
    async complete(usage, deviceOutcome) {
      const completed = { ...usage, deviceOutcome };
      await save({ completed }, { completed });
    },
  };
}
