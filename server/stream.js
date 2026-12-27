import { finishReply } from "../shared/dialogue.js";
import { moderateText } from "./moderation.js";

export async function readCompletion(response, progress) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let pending = "";
  let content = "";
  let reason;
  const calls = [];
  for await (const bytes of response.body) {
    pending += decoder.decode(bytes, { stream: true });
    const lines = pending.split(/\r?\n/);
    pending = lines.pop();
    if (pending.length > 65536) throw new Error("Oversized event");
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") {
        if (reason !== (calls.length ? "tool_calls" : "stop")) throw new Error("Incomplete reply");
        return { choices: [{ message: { content, tool_calls: Array.from(calls) } }] };
      }
      const event = JSON.parse(data);
      if (event.error) throw new Error("Upstream error");
      const choice = event.choices?.[0];
      if (!choice) continue;
      const delta = choice.delta || {};
      for (const part of delta.tool_calls || []) {
        if (!Number.isInteger(part.index) || part.index < 0 || part.index > 15) throw new Error("Invalid tool");
        const call = calls[part.index] ??= { function: { name: "", arguments: "" } };
        call.function.name += part.function?.name || "";
        call.function.arguments += part.function?.arguments || "";
      }
      if (delta.content) {
        content += delta.content;
        if (content.length > 16000) throw new Error("Oversized reply");
        if (!calls.length) await progress(content);
      }
      reason = choice.finish_reason || reason;
    }
  }
  throw new Error("Missing completion");
}

export function chatOutput(req, res, messages) {
  const streaming = req.headers?.accept?.includes("text/event-stream") && typeof res.write === "function";
  let sent = "";
  function publish(reply) {
    if (!reply.startsWith(sent)) return;
    if (!sent) {
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-store, no-transform");
    }
    for (const delta of reply.slice(sent.length).match(/[\s\S]{1,12}/gu) || []) {
      res.write("data: " + JSON.stringify({ delta }) + "\n\n");
    }
    sent = reply;
  }
  async function progress(content) {
    const end = Math.max(content.lastIndexOf("。"), content.lastIndexOf("！"), content.lastIndexOf("？"));
    if (end < sent.length) return;
    const prefix = content.slice(0, end + 1);
    if (/[（(*]/.test(prefix) || finishReply(prefix, messages) !== prefix.trim()) return;
    if ((await moderateText(prefix, "output")).allowed) publish(prefix);
  }
  function respond(payload) {
    if (!streaming) return res.status(200).json(payload);
    publish(payload.reply);
    res.end("data: " + JSON.stringify({ ...payload, done: true }) + "\n\n");
  }
  return { respond, progress: streaming ? progress : undefined };
}
