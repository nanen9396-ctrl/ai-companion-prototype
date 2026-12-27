import { createHash } from "node:crypto";
import { livingMissions, missionLocations } from "../../src/livingGame.js";
import { hasSupabase, supabaseRequest } from "./supabase.js";

export const contentScenes = new Set(["living", "kitchen", "wardrobe", "balcony", "bedroom"]);

const builtInContentItems = livingMissions.map((mission) => ({
  id: mission.id,
  content_type: mission.category,
  scene: missionLocations[mission.id]?.room || "living",
  title: mission.title,
  payload: {
    ...mission,
    location: missionLocations[mission.id],
  },
  tags: [mission.kind],
  weight: 100,
  cooldown_days: 1,
  relationship_min: 0,
  enabled: true,
  start_at: null,
  end_at: null,
  version: 1,
}));

const builtInById = new Map(builtInContentItems.map((item) => [item.id, item]));

function seededRandom(seed) {
  let state = createHash("sha256").update(seed).digest().readUInt32BE(0);
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function weightedSample(items, limit, seed) {
  const pool = [...items].sort((left, right) => left.id.localeCompare(right.id));
  const selected = [];
  const random = seededRandom(seed);

  while (pool.length && selected.length < limit) {
    const total = pool.reduce((sum, item) => sum + Math.max(1, Number(item.weight) || 1), 0);
    let roll = random() * total;
    let index = 0;
    for (; index < pool.length - 1; index += 1) {
      roll -= Math.max(1, Number(pool[index].weight) || 1);
      if (roll < 0) break;
    }
    selected.push(pool.splice(index, 1)[0]);
  }

  return selected;
}

function availableAt(item, now, relationshipStage) {
  if (item.enabled === false || Number(item.relationship_min) > relationshipStage) return false;
  if (item.start_at && Date.parse(item.start_at) > now.getTime()) return false;
  if (item.end_at && Date.parse(item.end_at) < now.getTime()) return false;
  return true;
}

export function selectContentItems(items, exposures = [], options = {}) {
  const now = options.now instanceof Date ? options.now : new Date(options.now || Date.now());
  const scene = String(options.scene || "");
  const relationshipStage = Math.max(0, Number(options.relationshipStage) || 0);
  const limit = Math.max(0, Math.min(4, Number(options.limit) || 4));
  const recent = [...exposures]
    .sort((left, right) => Date.parse(right.shown_at || 0) - Date.parse(left.shown_at || 0))
    .slice(0, 30);
  const today = now.toISOString().slice(0, 10);
  const recentIds = new Set(recent
    .filter((entry) => entry.completed_at || String(entry.shown_at || "").slice(0, 10) !== today)
    .map((entry) => entry.content_id));
  const latestById = new Map();

  for (const exposure of recent) {
    if (!latestById.has(exposure.content_id)) latestById.set(exposure.content_id, exposure);
  }

  const eligible = items.filter((item) => {
    if (item.scene !== scene || !availableAt(item, now, relationshipStage)) return false;
    const cooldownDays = Math.max(0, Number(item.cooldown_days) || 0);
    const exposure = latestById.get(item.id);
    const completedAt = exposure?.completed_at ? Date.parse(exposure.completed_at) : 0;
    return !cooldownDays || !completedAt || now.getTime() - completedAt >= cooldownDays * 86400000;
  });
  const fresh = eligible.filter((item) => !recentIds.has(item.id));
  const reused = eligible.filter((item) => recentIds.has(item.id));
  const seed = `${options.userId || "anonymous"}|${now.toISOString().slice(0, 10)}|${scene}`;
  const selected = weightedSample(fresh, limit, `${seed}|rank`);

  if (selected.length < limit) {
    selected.push(...weightedSample(reused, limit - selected.length, `${seed}|rank`));
  }

  return selected;
}

function hydrateContentItem(item) {
  const builtIn = builtInById.get(item.id);
  if (!builtIn) return item;
  return {
    ...builtIn,
    ...item,
    payload: { ...builtIn.payload, ...(item.payload || {}) },
  };
}

function clientContentItem(item) {
  const payload = item.payload && typeof item.payload === "object" && !Array.isArray(item.payload)
    ? item.payload
    : {};
  return {
    ...payload,
    id: item.id,
    title: item.title,
    category: payload.category || item.content_type,
    location: payload.location || { room: item.scene },
    catalog: {
      version: item.version || 1,
      tags: Array.isArray(item.tags) ? item.tags : [],
    },
  };
}

function exposureIdentity(userId, contentId, scene, now) {
  const day = now.toISOString().slice(0, 10);
  return createHash("sha256").update(`${userId}|${contentId}|${scene}|${day}`).digest("hex").slice(0, 40);
}

async function recordShownItems(userId, items, now) {
  if (!hasSupabase() || !items.length) return;
  const rows = items.map((item) => {
    const idempotencyKey = exposureIdentity(userId, item.id, item.scene, now);
    return {
      id: `exp_${idempotencyKey}`,
      user_id: userId,
      content_id: item.id,
      scene: item.scene,
      idempotency_key: idempotencyKey,
      shown_at: now.toISOString(),
    };
  });
  await supabaseRequest("content_exposures?on_conflict=idempotency_key", {
    method: "POST",
    body: rows,
    prefer: "resolution=ignore-duplicates,return=minimal",
  });
}

export async function selectContent(userId, scene, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date(options.now || Date.now());
  const relationshipStage = Math.max(0, Number(options.relationshipStage) || 0);

  if (!hasSupabase()) {
    return {
      items: selectContentItems(builtInContentItems, [], { userId, scene, now, relationshipStage }).map(clientContentItem),
      source: "fallback",
      degraded: false,
    };
  }

  try {
    const rows = await supabaseRequest(
      `content_items?enabled=eq.true&scene=eq.${encodeURIComponent(scene)}&select=*&order=weight.desc,title.asc`,
    );
    const exposures = await supabaseRequest(
      `content_exposures?user_id=eq.${encodeURIComponent(userId)}&select=content_id,shown_at,completed_at&order=shown_at.desc&limit=30`,
    );
    const selected = selectContentItems((rows || []).map(hydrateContentItem), exposures || [], {
      userId,
      scene,
      now,
      relationshipStage,
    });
    await recordShownItems(userId, selected, now);
    return { items: selected.map(clientContentItem), source: "remote", degraded: false };
  } catch {
    return {
      items: selectContentItems(builtInContentItems, [], { userId, scene, now, relationshipStage }).map(clientContentItem),
      source: "fallback",
      degraded: true,
    };
  }
}

export async function recordContentEvent(userId, input, options = {}) {
  const contentId = String(input.contentId || "").trim();
  const eventType = String(input.eventType || "").trim();
  const outcome = input.outcome && typeof input.outcome === "object" && !Array.isArray(input.outcome)
    ? input.outcome
    : {};
  if (!/^[a-z0-9][a-z0-9-]{1,79}$/i.test(contentId)) throw new Error("内容 ID 无效");
  if (!new Set(["shown", "completed"]).has(eventType)) throw new Error("内容事件类型无效");
  if (JSON.stringify(outcome).length > 8192) throw new Error("内容结果数据过大");
  if (!hasSupabase()) return { recorded: false, source: "fallback" };

  const rows = await supabaseRequest(
    `content_items?id=eq.${encodeURIComponent(contentId)}&select=id,scene&limit=1`,
  );
  const content = rows?.[0];
  if (!content) {
    const error = new Error("内容不存在或已下线");
    error.statusCode = 404;
    throw error;
  }
  const now = options.now instanceof Date ? options.now : new Date(options.now || Date.now());
  const idempotencyKey = exposureIdentity(userId, contentId, content.scene, now);
  const body = {
    id: `exp_${idempotencyKey}`,
    user_id: userId,
    content_id: contentId,
    scene: content.scene,
    idempotency_key: idempotencyKey,
    shown_at: now.toISOString(),
    ...(eventType === "completed" ? { completed_at: now.toISOString(), outcome } : {}),
  };
  const exposure = await supabaseRequest("content_exposures?on_conflict=idempotency_key", {
    method: "POST",
    body,
    prefer: "resolution=merge-duplicates,return=representation",
  });
  return { recorded: true, source: "remote", exposure: exposure?.[0] || body };
}
