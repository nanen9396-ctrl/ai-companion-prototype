export const feedbackChoices = { like: "喜欢", unlike: "不像他" };

// Only turn IDs and the selected label are retained.
export function rateReply(store, key, turnId, choice) {
  if (!/^[0-9a-f-]{36}$/.test(turnId) || !Object.hasOwn(feedbackChoices, choice)) {
    throw new Error("Invalid feedback");
  }
  const previous = JSON.parse(store.getItem(key) || "{}");
  if (previous[turnId] === choice) return previous;
  const tail = Object.entries(previous).filter(([id]) => id !== turnId).slice(-79);
  const next = { ...Object.fromEntries(tail), [turnId]: choice };
  store.setItem(key, JSON.stringify(next));
  return next;
}
