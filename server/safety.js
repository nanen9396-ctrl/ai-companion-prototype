const SELF_HARM_PATTERN = /(?:不想活|想死|自杀|伤害自己|结束生命|割腕|跳楼|吞药)/;
const IMMEDIATE_DANGER_PATTERN = /(?:已经|正在|马上|现在就|准备).{0,10}(?:自杀|伤害自己|割腕|跳楼|吞药|去死)/;

export function safetyReplyFor(text) {
  const content = String(text || "").trim();
  if (!SELF_HARM_PATTERN.test(content)) return "";
  const urgent = IMMEDIATE_DANGER_PATTERN.test(content);
  return urgent
    ? "先不要独自行动，也请把可能伤害自己的东西放远一些。现在立刻联系一位现实中可信任的人陪在你身边；如果危险已经临近，请拨打 110 或 120，或尽快前往最近的急诊。你的安全比这段对话更重要，我会留在这里陪你把下一步说清楚。"
    : "我听见你现在真的很难受，但这件事不该只由你一个人扛。请尽快联系现实中信任的人或专业支持；如果你担心自己会立刻受伤，请拨打 110、120 或前往最近的急诊。先告诉我，你现在身边安全吗？";
}
