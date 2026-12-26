import { relevantMemory } from "./memory.js";

const dayParts = [
  { name: "morning", greeting: "早安", topic: "饮品" },
  { name: "evening", greeting: "晚安", topic: "音乐" },
];

export function nextRitual(settings, sent, memories, now = new Date()) {
  if (!settings?.enabled) return null;
  const minute = now.getHours() * 60 + now.getMinutes();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].join("-");
  if ((sent?.displayed?.[today] || 0) >= 2) return null;
  for (const part of dayParts) {
    const time = settings[part.name];
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) continue;
    const [hour, minutes] = time.split(":").map(Number);
    const start = hour * 60 + minutes;
    if ((part.name === "morning" && hour >= 12) || (part.name === "evening" && hour < 12)) continue;
    const afterMidnight = part.name === "evening" && start + 30 > 1440 && minute < start + 30 - 1440;
    const dayDate = afterMidnight
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
      : now;
    const day = [dayDate.getFullYear(), dayDate.getMonth() + 1, dayDate.getDate()].join("-");
    const withinWindow = afterMidnight || (minute >= start && minute < start + 30);
    if (!withinWindow || sent?.[part.name] === day) continue;
    const memory = relevantMemory(memories, part.topic, now.getTime());
    if (memory) return { day, delivered: today, slot: part.name, text: part.greeting + "。你之前确认过「" + memory.text + "」。" };
  }
  return null;
}
