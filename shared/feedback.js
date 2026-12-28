export const feedbackChoices = { like: "喜欢", unlike: "不像他" };

// Only turn IDs and the selected label are retained.
export function rateReply(store, key, turnId, choice) {
  if (!/^(?:\d{13}\.)?[0-9a-f-]{36}$/.test(turnId) || (choice !== null && !Object.hasOwn(feedbackChoices, choice))) {
    throw new Error("Invalid feedback");
  }
  const previous = JSON.parse(store.getItem(key) || "{}");
  if (previous[turnId] === choice) return previous;
  const next = { ...previous, [turnId]: choice };
  if (choice === null) delete next[turnId];
  store.setItem(key, JSON.stringify(next));
  return next;
}
