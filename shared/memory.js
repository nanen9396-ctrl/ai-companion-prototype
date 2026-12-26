// Only accept a small vocabulary of everyday preferences in the local prototype.
const topics = [
  ["饮品", /喝|饮品|饮料|口味/, "咖啡|美式|拿铁|奶茶|红茶|绿茶|乌龙茶|柠檬茶|茶|热水|牛奶|果汁"],
  ["音乐", /听|音乐|歌单/, "轻音乐|古典音乐|摇滚乐|爵士乐|音乐|钢琴曲"],
  ["活动", /活动|爱好|做什么|周末/, "散步|看电影|看书|阅读|画画|跑步|旅行|听音乐"],
  ["颜色", /颜色|配色/, "蓝色|绿色|紫色|白色|粉色|黑色|红色"],
].map(([label, match, words]) => ({
  label, match,
  accepts: new RegExp("^(?:我)?(?:今天|最近|明天)?(?:不喜欢|喜欢|想|爱|偏爱|准备|计划)(?:喝|听)?(?:" + words + ")$"),
}));

export function memoryRequest(message) {
  const prefix = /^(?:请)?(?:帮我)?记住[：:，,\s]*/;
  if (!prefix.test(message)) return null;
  const text = message.replace(prefix, "").replace(/[。！!]$/, "").trim();
  const topic = topics.find(item => item.accepts.test(text));
  return topic ? { text, topic: topic.label } : { blocked: true };
}

const day = 86400000;

export function readMemories(store, key, now = Date.now()) {
  const items = JSON.parse(store.getItem(key) || "[]");
  const current = items.filter(item =>
    item && typeof item.text === "string" && typeof item.topic === "string" &&
    memoryRequest("记住" + item.text)?.topic === item.topic &&
    Number.isFinite(item.saved) && item.saved <= now &&
    (item.term === "long" || (item.term === "short" && now - item.saved < day)));
  if (items.length !== current.length) store.setItem(key, JSON.stringify(current));
  return current;
}

export function changeMemory(store, key, candidate, term, now = Date.now()) {
  const entry = memoryRequest("记住" + candidate.text);
  if (!entry?.topic || entry.text !== candidate.text) throw new Error("Invalid preference");
  const next = readMemories(store, key, now).filter(item => item.text !== entry.text);
  if (term) {
    if (!["short", "long"].includes(term)) throw new Error("Invalid term");
    next.unshift({ ...entry, term, saved: now });
  }
  store.setItem(key, JSON.stringify(next));
  return next;
}

export function relevantMemory(items, message, now = Date.now()) {
  return items.find(item => {
    const topic = topics.find(entry => entry.label === item.topic);
    if (!topic) return false;
    const age = now - item.saved;
    const direct = message.includes(item.topic);
    if (item.term === "long") return direct || topic.match.test(message);
    return age < day && (direct || (age < day / 2 && topic.match.test(message)));
  });
}
