import { createHmac } from "node:crypto";
import { nowIso, readStore, writeStore } from "./models/jsonStore.js";
import { hasSupabase, supabaseRequest } from "./models/supabase.js";

function clipped(value, max) {
  return String(value || "").trim().slice(0, max);
}

export function hashTelemetrySubject(value, secret = process.env.SESSION_SECRET || "local-telemetry") {
  if (!value) return "";
  return createHmac("sha256", secret).update(String(value)).digest("hex");
}

export function sanitizeApiEvent(input = {}) {
  return {
    subject_hash: clipped(input.subjectHash || hashTelemetrySubject(input.userId), 64),
    route: clipped(input.route, 80),
    provider: clipped(input.provider, 40),
    operation: clipped(input.operation, 80),
    status_code: Math.max(100, Math.min(599, Number(input.statusCode) || 500)),
    duration_ms: Math.max(0, Math.min(300_000, Math.round(Number(input.durationMs) || 0))),
    error_category: clipped(input.errorCategory, 80),
  };
}

export function sanitizeModerationEvent(input = {}) {
  return {
    subject_hash: clipped(input.subjectHash || hashTelemetrySubject(input.userId), 64),
    direction: input.direction === "output" ? "output" : "input",
    category: clipped(input.category || "unknown", 80),
    action: ["allow", "block", "support"].includes(input.action) ? input.action : "block",
    source: clipped(input.source || "local_rules", 40),
  };
}

const productEventNames = new Set([
  "first_chat_complete",
  "return_day",
  "content_shown",
  "content_completed",
]);

function validDate(value) {
  const date = String(value || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10);
}

export function sanitizeProductEvent(input = {}) {
  const eventName = productEventNames.has(input.eventName) ? input.eventName : "return_day";
  const occurredOn = validDate(input.occurredOn);
  const rawEventKey = input.eventKey
    || [eventName, input.userId, input.contentId, input.scene, occurredOn].join("|");
  const source = clipped(input.metadata?.source, 24);
  return {
    event_key: hashTelemetrySubject(rawEventKey),
    subject_hash: clipped(input.subjectHash || hashTelemetrySubject(input.userId), 64),
    event_name: eventName,
    content_id: clipped(input.contentId, 80),
    scene: clipped(input.scene, 40),
    occurred_on: occurredOn,
    metadata: source ? { source } : {},
  };
}

export function errorCategory(error) {
  if (!error) return "unknown";
  if (error.name === "AbortError") return "timeout";
  if (error.statusCode) return `http_${error.statusCode}`;
  return clipped(error.code || error.name || "provider_error", 80).toLowerCase();
}

export async function recordApiEvent(input) {
  const event = sanitizeApiEvent(input);
  try {
    if (hasSupabase()) {
      await supabaseRequest("api_events", { method: "POST", body: event, prefer: "return=minimal", skipTelemetry: true });
    } else {
      const store = await readStore();
      store.apiEvents.push({ ...event, created_at: nowIso() });
      await writeStore(store);
    }
    return true;
  } catch {
    return false;
  }
}

export async function recordModerationEvent(input) {
  const event = sanitizeModerationEvent(input);
  try {
    if (hasSupabase()) {
      await supabaseRequest("moderation_events", { method: "POST", body: event, prefer: "return=minimal", skipTelemetry: true });
    } else {
      const store = await readStore();
      store.moderationEvents.push({ ...event, created_at: nowIso() });
      await writeStore(store);
    }
    return true;
  } catch {
    return false;
  }
}

export async function recordProductEvent(input) {
  const event = sanitizeProductEvent(input);
  try {
    if (hasSupabase()) {
      await supabaseRequest("product_events?on_conflict=event_key", {
        method: "POST",
        body: event,
        prefer: "resolution=ignore-duplicates,return=minimal",
        skipTelemetry: true,
      });
    } else {
      const store = await readStore();
      if (!store.productEvents.some((item) => item.event_key === event.event_key)) {
        store.productEvents.push({ ...event, created_at: nowIso() });
        await writeStore(store);
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function recordReturnDay(userId, occurredOn = new Date().toISOString().slice(0, 10)) {
  if (!userId) return Promise.resolve(false);
  return recordProductEvent({
    userId,
    eventName: "return_day",
    eventKey: `return_day|${userId}|${occurredOn}`,
    occurredOn,
  });
}

export function recordFirstChat(userId, occurredOn = new Date().toISOString().slice(0, 10)) {
  if (!userId) return Promise.resolve(false);
  return recordProductEvent({
    userId,
    eventName: "first_chat_complete",
    eventKey: `first_chat_complete|${userId}`,
    occurredOn,
  });
}
