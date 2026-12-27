export const weatherTool = {
  type: "function",
  function: {
    name: "get_weather",
    description: "查询指定城市或地区的实时天气。涉及天气、气温、降雨或风速的问题必须使用此工具。",
    parameters: {
      type: "object",
      properties: {
        location: { type: "string", description: "城市或地区名称，例如北京、郑州、灵宝" },
      },
      required: ["location"],
      additionalProperties: false,
    },
  },
};

export function isWeatherQuestion(text) {
  return /天气|气温|温度|下雨|降雨|雨伞|风速|冷不冷|热不热|weather|temperature|rain|wind/i.test(String(text || ""));
}

export function inferWeatherLocation(text, profile = {}) {
  const english = String(text || "").match(/(?:weather|temperature|rain|wind).*?\b(?:in|for)\s+([A-Za-z ]{2,30})/i)?.[1]
    ?.replace(/\b(?:today|now|please)\b.*$/i, "").trim();
  const cleaned = String(text || "")
    .replace(/帮我|查一下|查询|看看|告诉我|今天|现在|实时|当地|那边|这里|那儿/g, "")
    .replace(/的/g, "")
    .trim();
  const explicit = cleaned.match(/([\u4e00-\u9fa5A-Za-z]{2,20})(?:天气|气温|温度|会不会下雨|降雨|风速)/)?.[1];
  return String(explicit || english || profile.location || "").trim();
}

function normalizedMessages(messages) {
  return (Array.isArray(messages) ? messages : [])
    .filter((message) => ["user", "assistant"].includes(message?.role))
    .map((message) => ({ role: message.role, content: String(message.content || "").slice(0, 4000) }))
    .filter((message) => message.content.trim())
    .slice(-20);
}

export function buildDeepSeekRequest(messages, profile = {}, model = "deepseek-v4-flash") {
  const normalized = normalizedMessages(messages);
  const latest = [...normalized].reverse().find((message) => message.role === "user")?.content || "";
  const profileLine = [
    profile.nickname ? `用户希望被称为：${profile.nickname}` : "",
    profile.location ? `用户常住地：${profile.location}` : "",
    profile.conversation_style ? `用户偏好的交流方式：${profile.conversation_style}` : "",
  ].filter(Boolean).join("；");
  return {
    model,
    thinking: { type: "disabled" },
    temperature: 0.8,
    max_tokens: 700,
    messages: [
      {
        role: "system",
        content: `你是克制、可靠、亲近的恋爱陪伴型生活助手。回复必须结合已提供的用户资料，但绝不能编造用户信息。用户询问天气、气温、降雨或风速时必须调用 get_weather，绝对不能自己编造实时数据；没有工具结果就明确说暂时无法取得。${profileLine ? `\n${profileLine}` : ""}`,
      },
      ...normalized,
    ],
    tools: [weatherTool],
    tool_choice: isWeatherQuestion(latest)
      ? { type: "function", function: { name: "get_weather" } }
      : "auto",
  };
}
