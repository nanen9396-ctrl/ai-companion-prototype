export function hasSupabase() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function validateSupabaseConfig(
  url = process.env.SUPABASE_URL,
  key = process.env.SUPABASE_SERVICE_ROLE_KEY,
) {
  if (!url || !key) return false;
  if (!/^(?:sb_secret_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(key)) {
    const error = new Error("SUPABASE_SERVICE_ROLE_KEY 格式无效，请重新复制项目 Secret Key");
    error.statusCode = 500;
    throw error;
  }
  return true;
}

function telemetryOperation(path) {
  const clean = String(path || "").split("?")[0];
  return clean.startsWith("rpc/") ? clean.slice(0, 80) : clean.split("/")[0].slice(0, 80);
}

async function recordSupabaseEvent(path, statusCode, durationMs, errorCategory = "") {
  if (!hasSupabase() || String(path).startsWith("api_events") || String(path).startsWith("moderation_events")) return;
  try {
    await fetch(`${process.env.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/api_events`, {
      method: "POST",
      headers: {
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        route: "/supabase",
        provider: "supabase",
        operation: telemetryOperation(path),
        status_code: statusCode,
        duration_ms: Math.max(0, Math.min(300_000, Math.round(durationMs))),
        error_category: String(errorCategory || "").slice(0, 80),
      }),
    });
  } catch {
    // Telemetry must never break the product request.
  }
}

export async function supabaseRequest(path, options = {}) {
  if (!hasSupabase()) throw new Error("Supabase 未配置");
  validateSupabaseConfig();
  const startedAt = Date.now();
  try {
    const response = await fetch(`${process.env.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/${path}`, {
      method: options.method || "GET",
      headers: {
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json",
        ...(options.prefer ? { Prefer: options.prefer } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const data = await response.json().catch(() => null);
    if (!options.skipTelemetry) {
      void recordSupabaseEvent(path, response.status, Date.now() - startedAt, response.ok ? "" : `http_${response.status}`);
    }
    if (!response.ok) {
      const error = new Error(data?.message || `Supabase 请求失败（HTTP ${response.status}）`);
      error.statusCode = response.status;
      throw error;
    }
    return data;
  } catch (error) {
    if (!options.skipTelemetry && !error.statusCode) {
      void recordSupabaseEvent(path, 503, Date.now() - startedAt, error.code || error.name || "network_error");
    }
    throw error;
  }
}
