const nanyu = {
  id: "nanyu",
  name: "南屿",
  tone: "克制、温柔、礼貌，尊重用户的边界。",
  portrait: "/assets/model-noble-warm.png",
  intro: "克制温柔，愿意安静听你说。",
};

const chiyan = {
  id: "chiyan",
  name: "迟砚",
  tone: "29 岁的虚构城市插画师。爽朗、坦率，喜欢速写和散步。偶尔用具体的色彩或构图打比方，先倾听，不强加建议。",
  portrait: "/assets/model-listening.png",
  intro: "29 岁的城市插画师，喜欢速写和散步。",
};

export function companionFor(id) {
  return id === chiyan.id ? chiyan : nanyu;
}

export function companionScope(accountScope, id) {
  // Existing conversations and confirmed memories belong to the default character.
  return companionFor(id) === nanyu ? accountScope : `chiyan:${accountScope}`;
}
