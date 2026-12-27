import { requireActiveUser } from "../server/auth.js";
import { contentScenes, recordContentEvent, selectContent } from "../server/models/content.js";
import { recordProductEvent, recordReturnDay } from "../server/telemetry.js";

function parseBody(req) {
  return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
}

function queryFrom(req) {
  return new URL(req.url || "/api/content", "http://localhost").searchParams;
}

export default async function handler(req, res) {
  try {
    const { userId } = await requireActiveUser(req);

    if (req.method === "GET") {
      const query = queryFrom(req);
      const scene = String(query.get("scene") || "").trim();
      if (!contentScenes.has(scene)) throw new Error("共同生活场景无效");
      const relationshipStage = Math.max(0, Math.min(100, Number(query.get("relationshipStage")) || 0));
      const result = await selectContent(userId, scene, { relationshipStage });
      const occurredOn = new Date().toISOString().slice(0, 10);
      await recordReturnDay(userId, occurredOn);
      for (const item of result.items) {
        await recordProductEvent({
          userId,
          eventName: "content_shown",
          eventKey: `content_shown|${userId}|${item.id}|${scene}|${occurredOn}`,
          contentId: item.id,
          scene,
          occurredOn,
          metadata: { source: result.source },
        });
      }
      return res.status(200).json(result);
    }

    if (req.method === "POST") {
      const body = parseBody(req);
      const result = await recordContentEvent(userId, body);
      const occurredOn = new Date().toISOString().slice(0, 10);
      await recordReturnDay(userId, occurredOn);
      if (body.eventType === "completed") {
        await recordProductEvent({
          userId,
          eventName: "content_completed",
          eventKey: `content_completed|${userId}|${body.contentId}|${occurredOn}`,
          contentId: body.contentId,
          scene: result.exposure?.scene,
          occurredOn,
          metadata: { source: result.source },
        });
      }
      return res.status(200).json(result);
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ error: error.message });
  }
}
