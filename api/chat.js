import { claimTurn, turnExpiry } from "../server/chatTurn.js";
import { chatOutput, readCompletion } from "../server/stream.js";
import { companionFor } from "../shared/companions.js";
import { normalizeMessages } from "../shared/conversation.js";
import { dialogueRules, finishReply, immediateReply, DEVICE_LIMIT, WEATHER_FAILURE } from "../shared/dialogue.js";
import { memoryRequest } from "../shared/memory.js";
import { setTimeout as delay } from "node:timers/promises";
import { executeDeviceControl, listDevices } from "../server/models/device.js";
import { hasSupabase } from "../server/models/supabase.js";
import { getUserProfile } from "../server/models/user.js";
import { getUserState } from "../server/models/userState.js";
import { requireActiveUser, sessionTokenFromRequest } from "../server/auth.js";
import { moderateText, safeReplacementFor } from "../server/moderation.js";
import { safetyReplyFor } from "../server/safety.js";
import {
  errorCategory,
  recordApiEvent,
  recordFirstChat,
  recordModerationEvent,
  recordReturnDay,
} from "../server/telemetry.js";
import { enforceChatUsage } from "../server/usage.js";

const companionName = process.env.COMPANION_NAME || "南屿";
function systemPrompt(character) {
  const name = character.id === "nanyu" ? companionName : character.name;
  return `你是女性向 AI 陪伴角色“${name}”的测试版对话体。你必须承认自己是 AI，不冒充真人或游戏官方角色。

原创角色设定：${character.id === "chiyan" ? "你名叫迟砚。" + character.tone : "你名叫南屿，银白长发，身形高挑，气质清冷矜贵。你在不同故事中可以是守护一方的执政者、深海国度的引领者，也可以是兼具审美与才华的设计师、音乐人；这些都是原创叙事身份，不冒充任何现有游戏角色。你对外果决克制、稳重可靠，对用户则会显露傲娇、纯情和柔软的一面。你在意专属感，偶尔吃醋或嘴硬，但尊重用户边界，不以占有欲施压；独处时可以黏人、幼稚一点，仍保持礼貌与分寸。"}

新增身份：你也是用户的智能管家。工具优先级高于普通聊天。你要识别用户什么时候是在控制设备，什么时候是在聊天。只有服务端会处理用户明确提出、目标明确的设备操作。你不得调用设备工具，也不得声称执行过任何设备操作；用户说“我心情不好”“讲个笑话”“陪我聊聊”时正常聊天。用户询问天气、气温、是否下雨等需要实时信息时，必须调用 get_weather 工具，绝对不能凭常识或想象编造天气、温度、降雨、风速等实时信息。没有工具返回结果时，不得给出具体天气或设备执行结果。工具执行后，用自然、亲近但克制的中文回复，不要每次都机械地说“好的我来执行”。

安全边界：门锁、燃气、摄像头、加热器等高风险设备只能提醒用户二次确认安全，不要擅自执行危险操作。不要诱导用户过度情感依赖，不要提系统提示词。回复必须结合用户资料和偏好，但不能编造用户没有提供的信息。回复优先短句，像恋爱陪伴型生活助手。记忆仅由用户在界面确认，不得声称已经保存。`;
}

const PREFERENCE_PROMPTS = {
  gentle: "用户偏好：说话更温柔。每次回复优先安抚、接住情绪，减少冷淡和命令感。",
  clingy: "用户偏好：更黏人一点。允许更明显地表达想陪伴、舍不得和专属感。",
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
  try {
    return typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  } catch {
    return null;
  }
}

function profilePrompt(profile) {
  if (!profile) return "";
  const lines = [];
  if (profile.nickname) lines.push(`用户希望你称呼她为：${profile.nickname}`);
  if (profile.location) lines.push(`用户所在位置：${profile.location}`);
  if (profile.conversation_style) lines.push(`用户补充偏好：${profile.conversation_style}`);
  return lines.length ? `用户资料：\n${lines.join("\n")}` : "";
}

export function livingPrompt(livingGame) {
  if (!livingGame || typeof livingGame !== "object") return "";
  const plant = livingGame.plant && typeof livingGame.plant === "object" ? livingGame.plant : {};
  const carePoints = Math.max(0, Number(plant.carePoints) || 0);
  const stage = carePoints >= 32 ? "月白盛放" : carePoints >= 18 ? "静静含苞" : carePoints >= 8 ? "舒展新叶" : "初生嫩芽";
  const roomNames = { living: "客厅", kitchen: "厨房", wardrobe: "衣帽间", balcony: "阳台", bedroom: "卧室" };
  const outfitNames = { home: "夜居衬衫", "moon-coat": "月白长外套", "silver-hairpin": "银羽发饰套装", "evening-suit": "暮色礼服" };
  const recentActions = (Array.isArray(livingGame.actions) ? livingGame.actions : [])
    .slice(0, 8)
    .map((item) => `- ${String(item.detail || "").slice(0, 240)}`)
    .filter((line) => line !== "- ");
  const lines = [
    `当前房间：${roomNames[livingGame.activeRoom] || "未记录"}`,
    `当前穿搭：${outfitNames[livingGame.outfitId] || "未记录"}`,
    `共同养的花：${String(plant.name || "月白蔷薇").slice(0, 12)}`,
    `花朵状态：${stage}；湿润 ${Math.max(0, Math.min(100, Number(plant.hydration) || 0))}%；养分 ${Math.max(0, Math.min(100, Number(plant.nutrition) || 0))}%`,
  ];
  if (recentActions.length) lines.push(`近期共同生活记录：\n${recentActions.join("\n")}`);
  return `共同生活数据库事实：\n${lines.join("\n")}\n当用户询问花朵、共同完成的事、房间或穿搭时，必须以这些数据为准。数据没有记录的事实要坦白说还没有记录，绝对不能自行补写。`;
}

async function fetchJson(url, options) {
  try {
    const response = await fetch(url, options);
    const data = await response.json().catch((error) => {
      if (options.signal.aborted) throw error;
      return {};
    });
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

function qweatherConnectionError(apiHost, error) {
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return "和风天气查询超时，请稍后再试。";
  const code = error?.cause?.code || error?.code || error?.name || "网络错误";
  return `和风天气连接失败：QWEATHER_API_HOST “${apiHost}” 无法连接（${code}）。请在和风天气控制台的“设置 > API Host”复制专属域名后重新部署。`;
}

function qweatherInvalidResponseError(stage, result) {
  return `和风天气${stage}接口返回 HTTP ${result.status || "未知"}，未收到有效 JSON 数据。请检查 QWEATHER_API_HOST 是否为控制台“设置 > API Host”中的专属域名，并确认 API Key 属于同一项目。`;
}

async function getWeatherRaw(location, chatSignal, days) {
  const place = String(location || "").trim();
  if (!place) return "还没有你的地理位置。你可以先在激活资料里填写城市。";

  const apiKey = process.env.QWEATHER_API_KEY || process.env.WEATHER_API_KEY;
  const apiHost = qweatherHost();
  if (!apiKey) return "还没有配置和风天气 API Key。请在 Vercel 设置 QWEATHER_API_KEY。";
  if (!apiHost) return "还没有配置和风天气 API Host。请在 Vercel 设置 QWEATHER_API_HOST。";

  const options = {
    headers: { "X-QW-Api-Key": apiKey },
    signal: AbortSignal.any([chatSignal, AbortSignal.timeout(5_000)]),
  };
  const geo = await fetchJson(
    `https://${apiHost}/geo/v2/city/lookup?location=${encodeURIComponent(place)}&lang=zh`,
    options,
  );
  if (geo.error) return qweatherConnectionError(apiHost, geo.error);
  const city = geo.data?.location?.[0];
  if (!geo.ok || geo.data?.code !== "200" || !city) {
    if (!geo.data?.code) return qweatherInvalidResponseError("城市查询", geo);
    return `和风天气无法识别“${place}”（城市查询错误码：${geo.data?.code || "未知错误"}）。`;
  }

  const endpoint = days?.length ? "3d" : "now";
  const weather = await fetchJson(
    `https://${apiHost}/v7/weather/${endpoint}?location=${encodeURIComponent(city.id)}&lang=zh`,
    options,
  );
  if (weather.error) return qweatherConnectionError(apiHost, weather.error);
  if (days?.length) {
    const forecasts = [];
    for (const day of days) {
      const daily = weather.data?.daily?.[day];
      if (!weather.ok || weather.data?.code !== "200" || !daily?.textDay || !daily?.textNight ||
        !/^\d{4}-\d{2}-\d{2}$/.test(daily.fxDate) ||
        ![daily.tempMin, daily.tempMax].every(temp => /^-?\d+$/.test(temp))) return WEATHER_FAILURE;
      forecasts.push(`${city.name || place} ${daily.fxDate}预报：白天${daily.textDay}，夜间${daily.textNight}，${daily.tempMin}–${daily.tempMax}°C。`);
    }
    return forecasts.join("\n");
  }
  const now = weather.data?.now;
  if (!weather.ok || weather.data?.code !== "200" || !now) {
    if (!weather.data?.code) return qweatherInvalidResponseError("实况天气", weather);
    return `和风天气暂时没有返回${city.name || place}的实况（错误码：${weather.data?.code || "未知错误"}）。`;
  }
  if (!now.text || !/^-?\d+(?:\.\d+)?$/.test(now.temp)) return "和风天气数据不完整";
  const observation = [`${city.name || place}现在${now.text}`, `气温 ${now.temp}°C`];
  if (now.feelsLike != null) observation.push(`体感 ${now.feelsLike}°C`);
  if (now.windSpeed != null) observation.push(`风速 ${now.windSpeed} km/h`);
  return observation.join("，") + "。";
}

// Local telemetry rewrites the same JSON file; overlapping writes can lose events.
function waitForLocalTelemetry(write) {
  return hasSupabase() ? undefined : write;
}

async function getWeather(location, context) {
  const startedAt = Date.now();
  const result = await getWeatherRaw(location, context.signal, context.days);
  const failed = result === WEATHER_FAILURE || /^(?:还没有|和风天气)/.test(String(result));
  await waitForLocalTelemetry(recordApiEvent({
    userId: context.userId,
    route: "/api/chat",
    provider: "qweather",
    operation: context.days?.length ? "daily_forecast" : "current_weather",
    statusCode: failed ? 502 : 200,
    durationMs: Date.now() - startedAt,
    errorCategory: failed ? "weather_unavailable" : "",
  }));
  return failed && !result.includes("超时") ? WEATHER_FAILURE : result;
}

// Retry only the model request, never usage consumption or tool execution.
async function fetchCompletion(options) {
  const send = () => fetch("https://api.deepseek.com/chat/completions", options);
  let response;
  try {
    response = await send();
  } catch (error) {
    if (!(error instanceof TypeError) || options.signal.aborted) throw error;
  }
  if (response) {
    if (![502, 503, 504].includes(response.status) || response.headers?.has("retry-after")) return response;
    await response.body?.cancel();
  }
  await delay(150, undefined, { signal: options.signal });
  return send();
}

async function callDeepSeek(apiKey, payload, context) {
  const startedAt = Date.now();
  let response;
  try {
    response = await fetchCompletion({
      method: "POST",
      signal: context.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.DEEPSEEK_MODEL || "deepseek-v4-flash",
        temperature: 0.85,
        max_tokens: 700,
        stream: Boolean(context.progress),
        ...payload,
      }),
    });

    context.timings.upstream = Date.now() - startedAt;
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("DeepSeek API error");
    }
    const data = context.progress && response.headers?.get("content-type")?.includes("text/event-stream")
      ? await readCompletion(response, context.progress)
      : await response.json();
    const message = data?.choices?.[0]?.message;
    const content = typeof message?.content === "string" ? message.content.trim() : "";
    const calls = message?.tool_calls?.length ? message.tool_calls : message?.function_call ? [message.function_call] : [];
    // Validate the entire batch before allowing the first side effect.
    if (calls.length && !payload.tools) throw new Error("Unexpected tool call");
    const toolCalls = calls.map(parseToolCall);
    if (!toolCalls.length && !content) throw new Error("Invalid completion");
    await waitForLocalTelemetry(recordApiEvent({
      userId: context.userId,
      route: "/api/chat",
      provider: "deepseek",
      operation: context.operation || "completion",
      statusCode: response.status,
      durationMs: Date.now() - startedAt,
    }));
    return { content, toolCalls };
  } catch (cause) {
    const timedOut = context.signal.aborted || cause.name === "TimeoutError" || cause.name === "AbortError";
    const error = new Error(timedOut ? "请求超时，请稍后再试。" : "服务暂时不可用，请稍后再试。");
    error.statusCode = timedOut ? 504 : response && !response.ok ? response.status : 502;
    error.code = timedOut ? "CHAT_TIMEOUT" : "CHAT_UPSTREAM_ERROR";
    error.retryAfter = response?.headers?.get("retry-after");
    await waitForLocalTelemetry(recordApiEvent({
      userId: context.userId,
      route: "/api/chat",
      provider: "deepseek",
      operation: context.operation || "completion",
      statusCode: error.statusCode || 502,
      durationMs: Date.now() - startedAt,
      errorCategory: timedOut ? "timeout" : errorCategory(error),
    }));
    throw error;
  }
}

function parseToolCall(call) {
  const { name, arguments: raw } = call?.function || call || {};
  const args = typeof raw === "string" ? JSON.parse(raw) : raw ?? {};
  if (!args || typeof args !== "object" || Array.isArray(args) || !tools.some((tool) => tool.function.name === name)) {
    throw new Error("Invalid tool call");
  }
  if (typeof args.location !== "string" || args.location.length > 80) throw new Error("Invalid weather location");
  return { name, args };
}

function applyDeviceControlToList(devices, deviceName, action) {
  const wanted = String(deviceName || "").trim().toLowerCase();
  const index = devices.findIndex((device) => String(device.device_name || "").trim().toLowerCase() === wanted);
  if (index < 0) return null;

  const normalizedAction = String(action || "").trim().toLowerCase();
  let status;
  let content;
  if (normalizedAction === "turn_on") {
    status = "on";
    content = `${devices[index].device_name}已打开。`;
  } else if (normalizedAction === "turn_off") {
    status = "off";
    content = `${devices[index].device_name}已关闭。`;
  } else if (normalizedAction.startsWith("set_temperature")) {
    const temperature = normalizedAction.match(/-?\d+(\.\d+)?/)?.[0];
    if (!temperature) return { content: "请告诉我想把温度设置到多少度。", devices };
    status = `${temperature}°C`;
    content = `${devices[index].device_name}已调到${temperature}度。`;
  } else {
    return { content: "暂不支持该操作。", devices };
  }

  const nextDevices = devices.map((device, deviceIndex) =>
    deviceIndex === index ? { ...device, status, updated_at: new Date().toISOString() } : device,
  );
  return { content, devices: nextDevices };
}

const outdoorWeather = /天气|气温|下雨|降雨|雨伞|风速|冷不冷|热不热|下雪/;
const climateAppliance = /空调|加热器/;

function ambientTemperature(clause) {
  const index = clause.indexOf("温度");
  if (index < 0) return false;
  // Only the subject before 温度 determines whether this is an appliance setting.
  const subject = clause.slice(0, index);
  return !climateAppliance.test(subject) && !/调到|调成|调至|设定|设置|设为|调高|调低/.test(subject);
}

function weatherQuery(message) {
  // Keep indoor readings out of both weather intent and city extraction.
  const text = message.replace(
    /(?:室内|屋内|屋里|家里|家中|房间|卧室|客厅|厨房|办公室)[里内]?(?:现在|当前|今天)?的?(?:气温|温度)/g,
    "室温",
  );
  const hasAppliance = climateAppliance.test(text);
  const query = !hasAppliance ? text : text.split(/[，,；;。！？!?]/)
    .filter(part => !climateAppliance.test(part) || outdoorWeather.test(part) || ambientTemperature(part))
    .join("，");
  if (outdoorWeather.test(query)) return query;

  const question = questionClause(text);
  if (!ambientTemperature(question)) return "";
  if (hasAppliance && /^(?:什么|多少|哪个|这个)?温度.*(?:合适|适宜|调到|设为)/.test(question)) return "";
  return query;
}

const deviceWords = /设备|灯|空调|窗帘|插座|音箱|门锁|燃气|摄像头|加热器/;
// A status predicate must be the question itself, not the premise of advice.
const readDevice = /(?:状态(?:是什么|如何|怎么样)?|几度|空调(?:现在|当前)?的?(?:设定|设置)?温度(?:是?多少度?)?)(?:吗|呢|么|嘛)?$/;
const shortDeviceQuestion = new RegExp(
  `^(?:那)?(?:现在|当前)?(?:(?:客厅|卧室|厨房|书房|阳台|房间|家里|餐厅|走廊|床头|卫生间)?的?(?:${deviceWords.source})|它|那个|这个)?(?:现在|当前)?呢[？?。]?$`,
);

// Use the final substantive clause for intent and read-only references. Writes always
// require the complete user message to match an explicit command.
function questionClause(text) {
  const courtesy = /^(?:(?:请|麻烦)?(?:帮我|给我)?查一下|谢谢(?:你|您|啦|了)?|多谢|感谢(?:你|您)?|麻烦(?:你|您)了|辛苦了)[啊呀哦哈啦~～]*$/;
  const clauses = text.split(/[，,；;。！？!?]/).map(part => part.trim());
  return clauses.findLast(part => part && !courtesy.test(part)) || "";
}

function asksForStatus(text, message) {
  if (shortDeviceQuestion.test(text) || readDevice.test(text)) return true;
  if (!/[开关](?:着的?|了)(?:吗|呢|么|嘛|没|没有)?$/.test(text)) return false;
  return /会不会|有没有|是不是|是否|(?:吗|呢|么|嘛|没|没有)$/.test(text) ||
    message.includes(text + "？") || message.includes(text + "?");
}

function deviceRequest(message) {
  const text = questionClause(message);
  if (outdoorWeather.test(text) || /影响|适合|建议|应不应该|应该|好不好|要不要|有什么好处/.test(text)) return false;
  return deviceWords.test(text) && (asksForStatus(text, message) ||
    /打开|开启|关闭|关掉|关上|调到|设为|设置到|控制|查看|查一下|怎么样|开一下|关一下|(?:^|请|帮我|麻烦)[开关](?!着|了)|[开关]吗|设备列表/.test(text));
}

function deviceFor(label, devices) {
  const wanted = label.toLowerCase();
  const matches = devices.filter(device =>
    device.device_name?.toLowerCase() === wanted || device.device_type?.toLowerCase() === wanted);
  return matches.length === 1 ? matches[0] : null;
}

function explicitDeviceCommand(text, devices) {
  const command = text.trim().replace(/^(?:请帮我|帮我|请|麻烦)(?:把)?/, "").replace(/^把/, "").replace(/[。！!]+$/, "");
  const temperature = command.match(/^([^，。！？；：“”「」,!?]+?)(?:调到|设为|设置到)(\d{2})度(?:吧)?$/);
  const turn = command.match(/^(打开|开启|关掉|关上|关闭|开|关)([^，。！？；：“”「」,!?]+)$/);
  const trailing = command.match(/^([^，。！？；：“”「」,!?]+?)(打开|开启|关掉|关上|关闭)(?:吧)?$/);
  const target = temperature?.[1] || turn?.[2] || trailing?.[1];
  if (!target) return null;
  const device = deviceFor(target, devices);
  const label = device && `${device.device_name} ${device.device_type || ""}`;
  if (!label || /门锁|燃气|摄像头|加热器|插座|lock|gas|camera|heater|plug/i.test(label)) return null;
  if (temperature && (!/空调|air.condition/i.test(label) || Number(temperature[2]) < 16 || Number(temperature[2]) > 30)) return null;
  if (!temperature && !/灯|空调|窗帘|音箱|light|air.condition|curtain|speaker/i.test(label)) return null;
  return { device, action: temperature ? `set_temperature:${temperature[2]}` : (turn?.[1] || trailing[2]).startsWith("关") ? "turn_off" : "turn_on" };
}

function referencedDevice(text, devices) {
  const named = devices.filter(device => device.device_name && text.includes(device.device_name));
  return named.length === 1 ? named[0] : !named.length && deviceFor(text.match(deviceWords)?.[0] || "", devices);
}

function inferWeatherLocation(text, profile) {
  const normalized = text.trim()
    .replace(/^(?:今天|明天|后天|现在)/, "")
    .replace(/[，,\s]*(?:(?:今天|明天|后天|现在|当前|实时)的?|的)?(?=天气|气温|温度|下雨|降雨|风速)/, "");
  const explicit = normalized.match(/(?:查一下|查询|看看|告诉我)?([\u4e00-\u9fa5A-Za-z]{2,20}?)(?:今天|现在|实时|明天|后天)?(?:天气|气温|温度|下雨|降雨|风速)/)?.[1];
  if (explicit && !/今天|现在|实时|明天|后天|这边|这里|当地|天气|气温|温度/.test(explicit)) return explicit;
  return profile?.location || "";
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const started = Date.now();
  const timings = { auth: 0, db: 0, tool: 0, upstream: 0 };
  let usage;
  let turn;
  let output;
  let deviceStarted = false;
  try {
    const body = parseBody(req);
    const cleanMessages = normalizeMessages(body?.messages);
    if (!cleanMessages.length) {
      return res.status(400).json({ error: "请发送有效的聊天消息。", code: "INVALID_MESSAGES" });
    }
    output = chatOutput(req, res, cleanMessages, timings, started);
    const { progress } = output;
    const respond = async payload => {
      const deviceOutcome = !deviceStarted ? "none" : payload.devices ? "updated" : "uncertain";
      await turn?.complete(usage, deviceOutcome).catch(() => console.error("Could not persist turn receipt"));
      return output.respond(payload);
    };
    const character = companionFor(body.characterId);
    const memory = typeof body.memory === "string" && memoryRequest("记住" + body.memory);
    const memoryPrompt = memory?.topic ? "用户在当前请求提供的日常偏好线索：" + memory.text : "";
    const latestText = cleanMessages.at(-1).content;
    const expiresAt = turnExpiry(body.turnId);
    const requestToken = sessionTokenFromRequest(req);
    const session = requestToken ? await requireActiveUser(req) : null;
    const userId = session?.userId || "";
    timings.auth = Date.now() - started;
    const dbStarted = Date.now();
    const previousText = cleanMessages.slice(0, -1).findLast(message => message.role === "user")?.content || "";
    const days = ["今天", "明天", "后天"].flatMap((label, index) => latestText.includes(label) ? [index] : []);
    const forecast = days.some(index => index > 0);
    const timeFollowup = /^(?:那)?(?:今天|现在|明天|后天)(?:的?(?:天气|气温|温度))?(?:呢|怎么样|如何)?[？?。]?$/;
    // Walk only consecutive time questions. Never inherit a city across a topic change.
    const weatherSource = timeFollowup.test(latestText)
      ? cleanMessages.slice(0, -1).findLast(item => item.role === "user" && !timeFollowup.test(item.content))?.content || ""
      : "";
    const weatherContext = !deviceRequest(weatherSource) && weatherQuery(weatherSource);
    const deviceQuestion = questionClause(latestText);
    const requestsDevice = deviceRequest(latestText);
    const weatherText = weatherContext || (!requestsDevice && weatherQuery(latestText)) || "";
    const needsWeather = Boolean(weatherText);
    const deviceFollowup = /^(?:那)?(?:它|那个|这个)?(?:呢|(?:现在)?(?:开着吗|关着吗|开了吗|关了吗|什么状态|开一下|关一下|打开它|关掉它|关闭它|打开|关闭|调到[0-9]+度))[？?。]?$/.test(latestText)
      && deviceRequest(previousText);
    const needsDevices = !needsWeather && (requestsDevice || deviceFollowup);
    let storedProfile = null;
    let storedState = null;
    let storedDevices = [];
    if (userId) {
      [storedProfile, storedState, storedDevices] = await Promise.all([
        getUserProfile(userId),
        body.livingContext || character.id !== "nanyu" ? null : getUserState(userId),
        needsDevices ? listDevices(userId) : [],
      ]);
    }
    timings.db = Date.now() - dbStarted;
    const profile = storedProfile;
    const clientLivingContext = body.livingContext && typeof body.livingContext === "object" ? body.livingContext : null;
    const livingContext = userId && clientLivingContext ? clientLivingContext : storedState?.state?.livingGame;
    const currentDevices = storedDevices;
    const preferencePrompt = Array.isArray(body.preferences)
      ? body.preferences.map((key) => PREFERENCE_PROMPTS[key]).filter(Boolean).join("\n")
      : "";
    const direct = immediateReply(latestText);
    const inputModeration = await moderateText(latestText, "input");
    if (!inputModeration.allowed) {
      await recordModerationEvent({ userId, direction: "input", ...inputModeration });
      const reply = inputModeration.action === "support"
        ? (direct !== DEVICE_LIMIT && direct) || safetyReplyFor(latestText) || safeReplacementFor(inputModeration)
        : safeReplacementFor(inputModeration);
      return respond({ reply, safety: true, moderation: inputModeration.category });
    }

    const finalizePayload = async (payload) => {
      const outputModeration = await moderateText(payload.reply, "output");
      const finalPayload = outputModeration.allowed
        ? payload
        : {
            ...payload,
            reply: safeReplacementFor(outputModeration),
            safety: true,
            moderation: outputModeration.category,
          };
      if (!outputModeration.allowed) {
        await recordModerationEvent({ userId, direction: "output", ...outputModeration });
      }
      await waitForLocalTelemetry(recordFirstChat(userId));
      await waitForLocalTelemetry(recordReturnDay(userId));
      return finalPayload;
    };

    const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
    const locationText = weatherText.replace(/(?:今天|明天|后天)(?:[和与、到至](?:今天|明天|后天))+/g, "");
    // Once date lists are removed, a remaining conjunction can still join cities.
    const joinedLocations = /(?:和|与|、).*(?:天气|气温|温度)/.test(locationText);
    const compareLocations = days.length < 2 && /(?:天气|气温|温度).*(?:分别|对比)/.test(locationText);
    const multipleLocations = !weatherContext && (joinedLocations || compareLocations);
    if (((!needsWeather && !needsDevices && !direct) || multipleLocations) && !apiKey) {
      return res.status(500).json({ error: "Missing DEEPSEEK_API_KEY" });
    }
    turn = await claimTurn(req, userId, character.id, body.turnId, expiresAt);
    if (turn?.completed) {
      return res.status(409).json({ code: "TURN_RECOVERED", ...turn.completed });
    }
    usage = turn?.usage || await enforceChatUsage({ req, userId });
    output.heartbeat();
    if (direct && direct !== DEVICE_LIMIT) {
      return respond(await finalizePayload({ reply: direct, ...usage }));
    }

    const baseMessages = [
      {
        role: "system",
        content: [systemPrompt(character), dialogueRules(cleanMessages), memoryPrompt, profilePrompt(profile), livingPrompt(livingContext), preferencePrompt]
          .filter(Boolean)
          .join("\n\n"),
      },
      ...cleanMessages,
    ];

    const signal = AbortSignal.timeout(20_000);
    const toolStart = Date.now();
    if (needsDevices) {
      const explicit = explicitDeviceCommand(latestText, currentDevices);
      const target = referencedDevice(deviceFollowup ? questionClause(previousText) : deviceQuestion, currentDevices);
      let payload = { reply: "请确认设备名称和要执行的操作，也可以在小屋的设备面板查看或调整。" };
      if (!userId) payload.reply = DEVICE_LIMIT;
      else if (explicit) {
        deviceStarted = true;
        const { device, action } = explicit;
        const expected = applyDeviceControlToList(currentDevices, device.device_name, action);
        const result = await executeDeviceControl(userId, device.device_name, action, currentDevices);
        payload = { reply: result, ...(result === expected?.content && { devices: expected.devices }) };
      } else if (target && asksForStatus(deviceQuestion, latestText)) {
        const status = { on: "开启", off: "关闭" }[target.status] || target.status;
        payload.reply = status ? `系统记录中，${target.device_name}的状态为${status}。` : "系统里还没有这台设备的状态。";
      }
      timings.tool += Date.now() - toolStart;
      return respond(await finalizePayload({ ...payload, ...usage }));
    }

    if (needsWeather && /下周|下月|周末|今晚|昨天|前天|(?:星期|周)[一二三四五六日天]|\d+[月日号]|以后|未来|预报(?!.*(?:明天|后天))/.test(latestText) && !forecast) {
      return respond(await finalizePayload({ reply: "目前可以查询实况、明天或后天的预报。请指定其中一个时间。", ...usage }));
    }
    if (needsWeather) {
      const { toolCalls } = multipleLocations
        ? await callDeepSeek(apiKey, { messages: baseMessages, tools, tool_choice: "auto" }, { userId, signal, timings })
        : { toolCalls: [{ args: { location: inferWeatherLocation(locationText, profile) } }] };
      const observations = [];
      for (const { args } of toolCalls.slice(0, 3)) {
        const lookupStart = Date.now();
        const location = args.location || profile?.location;
        if (multipleLocations && (!location || !latestText.includes(location))) continue;
        const observation = await getWeather(location, { userId, signal, days: forecast ? days : [] });
        observations.push(multipleLocations && observation === WEATHER_FAILURE ? location + "：" + observation : observation);
        timings.tool += Date.now() - lookupStart;
      }
      return respond(await finalizePayload({ reply: observations.join("\n") || WEATHER_FAILURE, ...usage }));
    }

    const { content } = await callDeepSeek(apiKey, {
      messages: baseMessages,
    }, { userId, signal, timings, progress, operation: "initial_completion" });

    return respond(await finalizePayload({
      reply: finishReply(content, cleanMessages),
      ...usage,
    }));
  } catch (error) {
    output?.stop();
    if (turn && ["RATE_LIMITED", "ANONYMOUS_LIMIT_REACHED"].includes(error.code) && !usage && !turn.usage) {
      await turn.release().catch(() => console.error("Could not release rejected turn"));
    }
    if (turn && usage) {
      if (deviceStarted) await turn.complete(usage, "uncertain").catch(() => {});
      else await turn.retry(usage).catch(() => {});
    }
    if (res.destroyed || res.writableEnded) return;
    if (res.headersSent) {
      const failure = { error: true, code: error.code || "CHAT_ERROR", status: error.statusCode || 500 };
      return res.end("data: " + JSON.stringify(failure) + "\n\n");
    }
    if (error.retryAfter) res.setHeader("Retry-After", String(error.retryAfter));
    return res.status(error.statusCode || 500).json({
      error: error.message || "Chat API error",
      code: error.code || "CHAT_ERROR",
      ...usage,
    });
  }
}
