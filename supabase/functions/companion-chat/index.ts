import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { buildDeepSeekRequest, inferWeatherLocation } from "./core.js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: corsHeaders });
}

function secretKey() {
  const mapped = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (mapped) {
    try {
      const values = Object.values(JSON.parse(mapped));
      const first = values.find((value) => typeof value === "string") as string | undefined;
      if (first) return first;
    } catch {
      // Fall through to legacy hosted secret.
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}

async function adminRequest(path: string, options: { method?: string; body?: unknown } = {}) {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = secretKey();
  if (!url || !key) throw new Error("Supabase 服务端配置不可用");
  const response = await fetch(`${url}/rest/v1/${path}`, {
    method: options.method || "GET",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message || `Supabase HTTP ${response.status}`);
  return data;
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function authenticate(req: Request) {
  const authorization = req.headers.get("authorization") || "";
  const token = authorization.toLowerCase().startsWith("bearer ") ? authorization.slice(7).trim() : "";
  if (!token) return null;
  const tokenHash = await sha256(token);
  const now = encodeURIComponent(new Date().toISOString());
  const sessions = await adminRequest(
    `sessions?token_hash=eq.${tokenHash}&revoked_at=is.null&expires_at=gt.${now}&select=user_id&limit=1`,
  );
  return sessions?.[0]?.user_id || null;
}

async function userProfile(userId: string) {
  const profiles = await adminRequest(
    `user_profiles?user_id=eq.${encodeURIComponent(userId)}&select=nickname,location,conversation_style&limit=1`,
  );
  return profiles?.[0] || {};
}

function qweatherHost(value = Deno.env.get("QWEATHER_API_HOST") || "") {
  return String(value)
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "");
}

async function providerConfig() {
  const direct = {
    DEEPSEEK_API_KEY: Deno.env.get("DEEPSEEK_API_KEY") || "",
    DEEPSEEK_MODEL: Deno.env.get("DEEPSEEK_MODEL") || "",
    QWEATHER_API_KEY: Deno.env.get("QWEATHER_API_KEY") || Deno.env.get("WEATHER_API_KEY") || "",
    QWEATHER_API_HOST: Deno.env.get("QWEATHER_API_HOST") || "",
  };
  if (direct.DEEPSEEK_API_KEY && direct.QWEATHER_API_KEY && direct.QWEATHER_API_HOST) {
    return { ...direct, source: "edge-secrets" };
  }
  const vault = await adminRequest("rpc/get_provider_secrets", { method: "POST", body: {} });
  return {
    DEEPSEEK_API_KEY: direct.DEEPSEEK_API_KEY || vault?.DEEPSEEK_API_KEY || "",
    DEEPSEEK_MODEL: direct.DEEPSEEK_MODEL || vault?.DEEPSEEK_MODEL || "deepseek-v4-flash",
    QWEATHER_API_KEY: direct.QWEATHER_API_KEY || vault?.QWEATHER_API_KEY || "",
    QWEATHER_API_HOST: direct.QWEATHER_API_HOST || vault?.QWEATHER_API_HOST || "",
    source: "vault",
  };
}

async function currentWeather(location: string, config: Record<string, string>) {
  const place = String(location || "").trim();
  const key = config.QWEATHER_API_KEY || "";
  const host = qweatherHost(config.QWEATHER_API_HOST);
  if (!place) throw new Error("请先告诉我想查询的城市");
  if (!key || !host) throw new Error("实时天气服务尚未完成配置");
  const headers = { "X-QW-Api-Key": key };
  const geoResponse = await fetch(
    `https://${host}/geo/v2/city/lookup?location=${encodeURIComponent(place)}&number=1&lang=zh`,
    { headers },
  );
  const geo = await geoResponse.json().catch(() => null);
  const city = geo?.location?.[0];
  if (!geoResponse.ok || geo?.code !== "200" || !city) throw new Error(`暂时无法识别“${place}”的实时天气位置`);
  const weatherResponse = await fetch(`https://${host}/v7/weather/now?location=${city.id}&lang=zh`, { headers });
  const weather = await weatherResponse.json().catch(() => null);
  if (!weatherResponse.ok || weather?.code !== "200" || !weather?.now) throw new Error(`暂时没有取得${city.name || place}的实时天气`);
  return {
    location: city.name || place,
    text: weather.now.text,
    temperature: weather.now.temp,
    feelsLike: weather.now.feelsLike,
    windSpeed: weather.now.windSpeed,
  };
}

async function deepSeek(payload: Record<string, unknown>, config: Record<string, string>) {
  const key = config.DEEPSEEK_API_KEY || "";
  if (!key) throw new Error("DeepSeek 服务尚未完成配置");
  const response = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message || `DeepSeek HTTP ${response.status}`);
  return data;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const userId = await authenticate(req);
    if (!userId) return json({ error: "登录状态已失效" }, 401);
    const body = await req.json().catch(() => ({}));
    const config = await providerConfig();
    const configured = {
      deepseek: Boolean(config.DEEPSEEK_API_KEY),
      weatherKey: Boolean(config.QWEATHER_API_KEY),
      weatherHost: Boolean(qweatherHost(config.QWEATHER_API_HOST)),
    };
    if (body.mode === "health") return json({ ok: Object.values(configured).every(Boolean), configured, source: config.source });
    if (!Array.isArray(body.messages) || !body.messages.length) return json({ error: "messages 不能为空" }, 400);

    const profile = await userProfile(userId);
    const initialRequest = buildDeepSeekRequest(
      body.messages,
      profile,
      config.DEEPSEEK_MODEL || "deepseek-v4-flash",
    );
    const initial = await deepSeek(initialRequest, config);
    const assistant = initial?.choices?.[0]?.message || {};
    const toolCalls = Array.isArray(assistant.tool_calls) ? assistant.tool_calls : [];
    if (!toolCalls.length) return json({ reply: String(assistant.content || "").trim(), source: "deepseek", toolCalls: [] });

    const toolMessages = [];
    for (const toolCall of toolCalls) {
      if (toolCall?.function?.name !== "get_weather") throw new Error("模型请求了不受支持的工具");
      let args = {};
      try { args = JSON.parse(toolCall.function.arguments || "{}"); } catch { args = {}; }
      const latestUserMessage = [...body.messages].reverse().find((message) => message?.role === "user")?.content;
      const location = String(args.location || inferWeatherLocation(latestUserMessage, profile)).slice(0, 40);
      const result = await currentWeather(location, config);
      toolMessages.push({ role: "tool", tool_call_id: toolCall.id, content: JSON.stringify(result) });
    }

    const final = await deepSeek({
      model: initialRequest.model,
      thinking: initialRequest.thinking,
      temperature: initialRequest.temperature,
      max_tokens: initialRequest.max_tokens,
      messages: [...initialRequest.messages, assistant, ...toolMessages, {
        role: "system",
        content: "天气工具结果是唯一可信的实时事实。用 2 至 3 句自然中文回答，给一条具体生活建议；不得添加工具未返回的数据。",
      }],
    }, config);
    return json({
      reply: String(final?.choices?.[0]?.message?.content || "").trim(),
      source: "deepseek",
      toolCalls: ["get_weather"],
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "对话服务暂时不可用" }, 502);
  }
});
