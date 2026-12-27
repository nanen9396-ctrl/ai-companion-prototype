const fixedAppearanceCharacters = {
  butler: "butler",
  moon: "calm",
  warm: "warm",
  guard: "guard",
};

const modelCharacters = new Set(["calm", "warm", "concern", "guard"]);

export function getHomeTimePhase(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 10) return "morning";
  if (hour >= 10 && hour < 17) return "day";
  if (hour >= 17 && hour < 20) return "dusk";
  return "night";
}

export function inferHomeWeather(messages = []) {
  const recentReplies = messages
    .filter((message) => message?.from === "him" && typeof message.text === "string")
    .slice(-6)
    .reverse();

  for (const message of recentReplies) {
    const text = message.text;
    if (/放晴|转晴|晴天|阳光|太阳/.test(text)) return "clear";
    if (/下雪|降雪|雪花|小雪|大雪|暴雪/.test(text)) return "snow";
    if (/下雨|降雨|阵雨|小雨|中雨|大雨|暴雨|雷雨|雷阵雨/.test(text)) return "rain";
    if (/多云|阴天|阴转|云层|阴云/.test(text)) return "cloud";
  }

  return "clear";
}

export function resolveHomeCharacter(appearance, modelTone) {
  if (appearance !== "auto" && fixedAppearanceCharacters[appearance]) {
    return fixedAppearanceCharacters[appearance];
  }
  return modelCharacters.has(modelTone) ? modelTone : "calm";
}
