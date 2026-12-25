export const MAX_TURNS = 12;
export const MAX_MESSAGE_LENGTH = 1600;

function clean(text) {
  if (typeof text !== "string") return "";
  return text.trim().slice(0, MAX_MESSAGE_LENGTH).replace(/[\uD800-\uDBFF]$/, "");
}

// Only the two entries created by a single successful request form a turn.
// A new conversation keeps the visible transcript but starts a fresh context.
export function chatMessages(history, text) {
  const turns = new Map();
  for (const message of history.slice(-80)) {
    if (message.boundary) turns.clear();
    if (!message.turnId || message.unconfirmed || !clean(message.text)) continue;
    if (message.from === "me" && !turns.has(message.turnId)) {
      turns.set(message.turnId, [{ role: "user", content: clean(message.text) }]);
    }
    const turn = turns.get(message.turnId);
    if (message.from === "him" && turn?.length === 1) {
      turn.push({ role: "assistant", content: clean(message.text) });
    }
  }
  const completed = [...turns.values()].filter((turn) => turn.length === 2);
  return [...completed.slice(-MAX_TURNS).flat(), { role: "user", content: clean(text) }];
}

// Legacy clients submit role/content only. Never promote other roles to user.
export function normalizeMessages(input) {
  if (!Array.isArray(input) || input.at(-1)?.role !== "user") return [];
  const current = clean(input.at(-1).content);
  if (!current) return [];
  const pairs = [];
  const history = input.slice(-2 * MAX_TURNS - 1, -1);
  for (let i = 1; i < history.length; i++) {
    const user = history[i - 1];
    const assistant = history[i];
    if (user?.role !== "user" || assistant?.role !== "assistant") continue;
    if (!clean(user.content) || !clean(assistant.content)) continue;
    pairs.push({ role: "user", content: clean(user.content) });
    pairs.push({ role: "assistant", content: clean(assistant.content) });
  }
  return [...pairs, { role: "user", content: current }];
}
