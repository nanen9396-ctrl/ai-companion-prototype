import { companionFor } from "../shared/companions.js";
import { memoryRequest } from "../shared/memory.js";
import { normalizeMessages } from "../shared/conversation.js";
import { dialogueRules, finishReply, immediateReply, DEVICE_LIMIT, WEATHER_FAILURE } from "../shared/dialogue.js";
import { getUserProfile } from "./models/user.js";

function systemPrompt(character) {
  return `你是女性向虚构 AI 陪伴角色“${character.name}”的测试版对话体。你必须承认自己是 AI，不冒充真人或游戏官方角色。

角色语气：${character.tone}角色风格和偏好只能用于润色。
记忆由界面另行确认，禁止声称已记住或已保存。涉及实时天气时使用 get_weather，不得猜测天气。没有设备执行能力。请用简短自然的中文回复。`;
}

const PREFERENCE_PROMPTS = {
  gentle: "用户偏好：说话温柔，减少命令感。",
  clingy: "用户偏好：更黏人一点。可以主动表达陪伴意愿，尊重独处。",
  concise: "用户偏好：回复更简短。控制在 2-4 句，避免长篇解释。",
  ritual: "用户偏好：加强仪式感。适度加入早晚安、纪念日、回访和专属称呼。",
  jealous: "用户偏好：吃醋感更强。可以嘴硬、别扭，但结尾要回到温柔确认爱意。",
  protective: "用户偏好：护短更明显。遇到压力、冲突、安排和家居安全时更可靠、更有行动感。",
};

const tools = [
  {
    type: "function",
    function: {
      name: "get_weather",
      description: "查询指定城市或地区的实时天气。",
      parameters: {
        type: "object",
        properties: {
          location: {
            type: "string",
            description: "城市或地区名。如果用户没说地点，使用用户资料里的地理位置。",
          },
        },
        required: ["location"],
      },
    },
  },
];

function parseBody(req) {
  return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
}

async function fetchJson(url, options) {
  try {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data };
  } catch (error) {
    return { ok: false, data: {}, error };
  }
}

function qweatherHost() {
  const rawHost = String(process.env.QWEATHER_API_HOST || "")
    .trim()
    .replace(/^(["'])(.*)\1$/, "$2");
  if (!rawHost) return "";

  try {
    return new URL(/^https?:\/\//i.test(rawHost) ? rawHost : `https://${rawHost}`).host;
  } catch {
    return "";
  }
}

async function getWeather(location) {
  const place = String(location || "").trim();
  if (!place) return "想查哪个城市的天气？也可以先看看手机天气应用。";

  const apiKey = process.env.QWEATHER_API_KEY || process.env.WEATHER_API_KEY;
  const apiHost = qweatherHost();
  if (!apiKey || !apiHost) return WEATHER_FAILURE;

  const options = { headers: { "X-QW-Api-Key": apiKey }, signal: AbortSignal.timeout(6000) };
  const geo = await fetchJson(
    `https://${apiHost}/geo/v2/city/lookup?location=${encodeURIComponent(place)}&lang=zh`,
    options,
  );
  const city = geo.data?.location?.[0];
  if (!geo.ok || geo.data?.code !== "200" || !city?.id || !city.name) return WEATHER_FAILURE;

  const weather = await fetchJson(
    `https://${apiHost}/v7/weather/now?location=${city.id}&lang=zh`,
    options,
  );
  const now = weather.data?.now;
  if (!weather.ok || weather.data?.code !== "200" || !now?.text || !/^-?\d+(?:\.\d+)?$/.test(now.temp)) {
    return WEATHER_FAILURE;
  }
  return `${city.name}现在${now.text}，气温 ${now.temp}°C。`;
}

async function callDeepSeek(apiKey, payload, signal, progress) {
  const response = await fetch("https://api.deepseek.com/chat/completions", {
    signal,
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.DEEPSEEK_MODEL || "deepseek-v4-flash",
      temperature: 0.85,
      max_tokens: 700,
      stream: Boolean(progress),
      ...payload,
    }),
  });

  if (response.ok && progress && response.headers.get("content-type")?.includes("text/event-stream")) {
    return readCompletion(response, progress);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error?.message || "DeepSeek API error");
  }
  return data;
}

async function readCompletion(response, progress) {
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
        return { choices: [{ message: { content, tool_calls: calls } }] };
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
        if (!calls.length) progress(content);
      }
      reason = choice.finish_reason || reason;
    }
  }
  throw new Error("Missing completion");
}

function parseToolArgs(raw) {
  if (!raw) return {};
  if (typeof raw === "object") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function inferWeatherLocation(text, profile) {
  const normalized = String(text || "").trim();
  const explicit = normalized.match(/(?:查一下|查询|看看|告诉我)?([\u4e00-\u9fa5A-Za-z]{2,20}?)(?:今天|现在|实时)?(?:天气|气温|温度|下雨|降雨|风速)/)?.[1];
  if (explicit && !/今天|现在|实时|这边|这里|当地|天气|气温|温度/.test(explicit)) return explicit;
  return profile?.location || "";
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body = parseBody(req);
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const cleanMessages = normalizeMessages(messages);
    if (!cleanMessages.length) return res.status(400).json({ error: "请输入有效消息" });

    const text = cleanMessages.at(-1).content;
    const controller = new AbortController();
    res.once?.("close", () => controller.abort());
    const streaming = req.headers?.accept === "text/event-stream";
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
    function progress(content) {
      // Check the cumulative prefix so action limits apply across chunks.
      const end = Math.max(content.lastIndexOf("。"), content.lastIndexOf("！"), content.lastIndexOf("？"));
      if (end < sent.length || controller.signal.aborted) return;
      const prefix = content.slice(0, end + 1);
      if (/[（(*]/.test(prefix)) return;
      const checked = finishReply(prefix, cleanMessages);
      if (checked === prefix.trim()) publish(checked);
    }
    function respond(reply) {
      if (controller.signal.aborted) return;
      if (!streaming) return res.status(200).json({ reply });
      if (sent && !reply.startsWith(sent)) {
        return res.end("data: " + JSON.stringify({ done: true, reply }) + "\n\n");
      }
      publish(reply);
      res.end('data: {"done":true}\n\n');
    }
    const direct = immediateReply(text);
    if (direct) return respond(direct);

    const userId = String(body.userId || req.headers?.["x-user-id"] || "").trim();
    const storedProfile = userId ? await getUserProfile(userId) : null;
    const profile = storedProfile || body.profile;
    if (/天气|气温|下雨|降雨|雨伞|风速|冷不冷|热不热/.test(text) && !/心情|难过|累|烦|和|与|、|对比|比较|分别|哪个/.test(text)) {
      const reply = await getWeather(inferWeatherLocation(text, profile));
      return respond(reply);
    }

    const preferences = Array.isArray(body.preferences)
      ? body.preferences.filter((key) => Object.hasOwn(PREFERENCE_PROMPTS, key)).slice(0, 6)
      : [];
    const instructions = [
      dialogueRules(cleanMessages),
      systemPrompt(companionFor(body.characterId)),
      ...preferences.map((key) => PREFERENCE_PROMPTS[key]),
    ].join("\n");
    const messagesForModel = [{ role: "system", content: instructions }];
    if (profile) {
      const details = {
        nickname: String(profile.nickname || "").slice(0, 50),
        style: String(profile.conversation_style || "").slice(0, 200),
      };
      messagesForModel.push({ role: "user", content: `用户资料（仅供参考）${JSON.stringify(details)}` });
    }
    const preference = memoryRequest("记住" + body.confirmedPreference);
    if (preference?.topic) {
      messagesForModel.push({ role: "user", content: "已确认的相关偏好（仅供参考）" + preference.text });
    }
    const apiKey = process.env.DEEPSEEK_API_KEY;
    if (!apiKey) return res.status(500).json({ error: "对话服务暂时不可用" });
    const result = await callDeepSeek(apiKey, {
      messages: [...messagesForModel, ...cleanMessages],
      tools,
      tool_choice: "auto",
    }, controller.signal, streaming ? progress : null);
    const assistant = result?.choices?.[0]?.message;
    const toolsRequested = assistant?.tool_calls?.length
      ? assistant.tool_calls.map((call) => call.function)
      : [assistant?.function_call].filter(Boolean);
    if (toolsRequested.length > 4) {
      return respond("一次最多能查四个地方，想先看哪几个城市？");
    }
    if (toolsRequested.length) {
      const results = await Promise.all(toolsRequested.map(async (tool) => {
        if (tool?.name !== "get_weather") return DEVICE_LIMIT;
        const args = parseToolArgs(tool.arguments);
        const city = args?.location || profile?.location;
        const result = await getWeather(city);
        return result === WEATHER_FAILURE && city ? `${city}：${result}` : result;
      }));
      return respond(results.join("\n"));
    }
    return respond(finishReply(assistant?.content, cleanMessages));
  } catch {
    if (res.headersSent || res.destroyed) return res.end();
    return res.status(500).json({ error: "对话服务暂时不可用" });
  }
}
