import { createServer } from "node:http";
import { preview } from "vite";
import { companionFor } from "../shared/companions.js";
import { immediateReply } from "../shared/dialogue.js";
import { trialLimit, trialWindow } from "../shared/trial.js";

const staticFiles = await preview({ configFile: false, envFile: false, preview: { host: "127.0.0.1", port: 0 } });
const upstream = `http://127.0.0.1:${staticFiles.httpServer.address().port}`;
const anonymous = new Map();
const limit = trialLimit(true, process.env.YIBAN_FIXTURE_LIMIT) || 30;
const port = Number(process.env.YIBAN_FIXTURE_PORT || 4189);

function respond(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}

createServer(async (req, res) => {
  const path = new URL(req.url, upstream).pathname;
  if (path.startsWith("/api/")) {
    if (path !== "/api/chat" || req.method !== "POST") {
      return respond(res, 503, { error: "本地演示仅提供模拟聊天。", code: "FIXTURE_ONLY" });
    }
    try {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 65536) return respond(res, 413, { error: "模拟请求过大。" });
      }
      const data = JSON.parse(raw);
      const text = data.messages?.at(-1)?.content;
      if (typeof text !== "string" || !text.trim()) return respond(res, 400, { error: "请输入一条消息。" });
      const id = req.headers["x-anonymous-id"] || "fixture";
      const window = trialWindow(anonymous.get(id));
      if (window.count >= limit) return respond(res, 403, { code: "ANONYMOUS_LIMIT_REACHED", error: "本地模拟额度已用完。" });
      const role = companionFor(data.characterId);
      const reply = immediateReply(text) || `我是${role.name}。我在听，按你的节奏慢慢说。`;
      anonymous.set(id, { ...window, count: window.count + 1 });
      const result = { reply, fixture: true, limit, remaining: limit - window.count - 1, resetsAt: window.started + 86400000 };
      if (!req.headers.accept?.includes("text/event-stream")) return respond(res, 200, result);
      res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" });
      for (const delta of reply.match(/[\s\S]{1,12}/gu) || []) res.write("data: " + JSON.stringify({ delta }) + "\n\n");
      return res.end("data: " + JSON.stringify({ ...result, done: true }) + "\n\n");
    } catch {
      return respond(res, 400, { error: "模拟请求格式错误。" });
    }
  }

  try {
    // Forward only static files from the local Vite preview.
    const response = await fetch(upstream + req.url, { redirect: "manual", headers: { "Accept-Encoding": "identity" } });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    for await (const chunk of response.body || []) res.write(chunk);
    res.end();
  } catch {
    respond(res, 502, { error: "本地预览暂时不可用。" });
  }
}).listen(port, "127.0.0.1", () => console.log(`Mock preview listening on http://127.0.0.1:${port}`));
