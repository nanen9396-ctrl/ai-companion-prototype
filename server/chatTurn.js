import { createHmac } from "node:crypto";
import { hasSupabase, supabaseRequest } from "./models/supabase.js";
import { fingerprintRequest } from "./usage.js";

const localTurns = new Map();

// Only a failed completion before any device action can reopen a turn.
// Ambiguous outcomes stay closed even if the client disconnects mid-action.
export async function claimTurn(req, userId, character, turnId, text) {
  if (!turnId) return null;
  if (typeof turnId !== "string" || !/^[0-9a-f-]{36}$/i.test(turnId)) {
    throw Object.assign(new Error("对话编号无效"), { statusCode: 400 });
  }
  const owner = userId ? "user:" + userId : "anon:" + fingerprintRequest(req);
  const key = createHmac("sha256", process.env.SESSION_SECRET || "local-turn")
    .update(JSON.stringify([owner, character, turnId, text])).digest("hex");
  let claim;
  if (hasSupabase()) {
    claim = await supabaseRequest("rpc/claim_chat_turn", { method: "POST", body: { p_key: key } });
  } else {
    claim = localTurns.get(key) || { fresh: true };
    localTurns.set(key, { duplicate: true });
  }
  if (!claim?.fresh && !claim?.usage) {
    throw Object.assign(new Error("此轮已受理，请先核对结果。"), { statusCode: 409, code: "TURN_ACCEPTED" });
  }
  return {
    usage: claim.usage,
    async release() {
      if (!hasSupabase()) return localTurns.delete(key);
      await supabaseRequest("chat_turns?turn_key=eq." + key, {
        method: "DELETE", prefer: "return=minimal",
      });
    },
    async retry(usage) {
      if (!hasSupabase()) {
        localTurns.set(key, { usage });
        return;
      }
      await supabaseRequest("chat_turns?turn_key=eq." + key, {
        method: "PATCH", body: { retry_usage: usage }, prefer: "return=minimal",
      });
    },
  };
}
