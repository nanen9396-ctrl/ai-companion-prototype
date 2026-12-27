const { media } = require("../../config");
const { request } = require("../../utils/request");
const storage = require("../../utils/storage");

const comfortActions = [
  { key: "hug", label: "抱抱我", memory: "我抱了抱你" },
  { key: "hand", label: "牵牵手", memory: "我牵了牵你的手" },
  { key: "pat", label: "摸摸头", memory: "我摸了摸你的头" },
  { key: "stay", label: "陪我一会儿", memory: "我靠近你，安静地陪了你一会儿" },
];

const emojiOptions = ["😊", "🥺", "❤️", "✨", "🌙", "☕"];

function nowLabel() {
  const date = new Date();
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function initialMessages() {
  return [
    { id: "welcome-1", from: "him", text: "今天过得怎么样？我在这里听你说。", time: nowLabel() },
  ];
}

function getHomeTimePhase(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 10) return "morning";
  if (hour >= 10 && hour < 17) return "day";
  if (hour >= 17 && hour < 20) return "dusk";
  return "night";
}

function inferHomeWeather(messages = []) {
  const replies = messages.filter((message) => message?.from === "him").slice(-6).reverse();
  for (const message of replies) {
    const text = String(message.text || "");
    if (/放晴|转晴|晴天|阳光|太阳/.test(text)) return "clear";
    if (/下雪|降雪|雪花|小雪|大雪|暴雪/.test(text)) return "snow";
    if (/下雨|降雨|阵雨|小雨|中雨|大雨|暴雨|雷雨|雷阵雨/.test(text)) return "rain";
    if (/多云|阴天|阴转|云层|阴云/.test(text)) return "cloud";
  }
  return "clear";
}

function toneFor(text) {
  const value = String(text || "");
  if (/难过|累|不舒服|害怕|焦虑|对不起/.test(value)) return "concern";
  if (/打开|关闭|保护|危险|别怕/.test(value)) return "guard";
  if (/喜欢|想你|抱|开心|爱/.test(value)) return "warm";
  return "calm";
}

Page({
  data: {
    companionName: "南屿",
    scenePhase: getHomeTimePhase(),
    sceneImage: media.homeScenes[getHomeTimePhase()],
    characterImage: media.homeCharacters.calm,
    weather: "clear",
    portraitResponding: false,
    comfortActions,
    emojiOptions,
    extrasOpen: false,
    actionEffect: null,
    messages: [],
    draft: "",
    typing: false,
    scrollTarget: "",
    noticeAccepted: false,
    activated: false,
  },

  onLoad() {
    const messages = storage.get(storage.keys.messages, initialMessages());
    const safeMessages = Array.isArray(messages) && messages.length ? messages : initialMessages();
    this.setData({
      messages: safeMessages,
      noticeAccepted: Boolean(storage.get(storage.keys.aiNotice, false)),
      weather: inferHomeWeather(safeMessages),
    });
    this.sceneTimer = setInterval(() => this.updateHomeScene(), 60000);
    this.scrollToLatest();
  },

  onShow() {
    this.setData({ activated: Boolean(storage.get(storage.keys.activation, null)?.sessionToken) });
  },

  onUnload() {
    if (this.replyTimer) clearInterval(this.replyTimer);
    if (this.sceneTimer) clearInterval(this.sceneTimer);
    if (this.portraitTimer) clearTimeout(this.portraitTimer);
    if (this.actionTimer) clearTimeout(this.actionTimer);
  },

  updateHomeScene() {
    const scenePhase = getHomeTimePhase();
    if (scenePhase !== this.data.scenePhase) {
      this.setData({ scenePhase, sceneImage: media.homeScenes[scenePhase] });
    }
  },

  respondToPortrait() {
    if (this.portraitTimer) clearTimeout(this.portraitTimer);
    this.setData({ portraitResponding: false });
    setTimeout(() => this.setData({ portraitResponding: true }), 16);
    this.portraitTimer = setTimeout(() => this.setData({ portraitResponding: false }), 950);
  },

  toggleExtras() {
    this.setData({ extrasOpen: !this.data.extrasOpen });
  },

  appendEmoji(event) {
    const emoji = String(event.currentTarget.dataset.emoji || "");
    if (!emoji) return;
    this.setData({ draft: `${this.data.draft}${emoji}` });
  },

  triggerComfortAction(event) {
    const action = comfortActions.find((item) => item.key === event.currentTarget.dataset.action);
    if (!action) return;
    const memories = storage.get(storage.keys.memories, []);
    const memory = {
      id: `memory_${Date.now().toString(36)}`,
      text: `${nowLabel()}，${action.memory}`,
      time: new Date().toLocaleString("zh-CN", { hour12: false }),
    };
    storage.set(storage.keys.memories, [memory, ...memories].slice(0, 80));
    if (this.actionTimer) clearTimeout(this.actionTimer);
    this.setData({
      extrasOpen: false,
      actionEffect: { ...action, image: media.chibi[action.key] },
    });
    this.actionTimer = setTimeout(() => this.setData({ actionEffect: null }), 3200);
  },

  acceptNotice() {
    storage.set(storage.keys.aiNotice, true);
    this.setData({ noticeAccepted: true });
  },

  updateDraft(event) {
    this.setData({ draft: event.detail.value });
  },

  scrollToLatest() {
    const latest = this.data.messages[this.data.messages.length - 1];
    if (latest) this.setData({ scrollTarget: `message-${latest.id}` });
  },

  persistMessages(messages) {
    storage.set(storage.keys.messages, messages.slice(-80));
  },

  typeReply(text) {
    return new Promise((resolve) => {
      const id = `reply-${Date.now()}`;
      const chars = Array.from(text || "我在。你慢慢说。");
      let index = 0;
      const messages = [...this.data.messages, { id, from: "him", text: "", time: nowLabel() }];
      this.setData({ messages, scrollTarget: `message-${id}` });
      this.replyTimer = setInterval(() => {
        index = Math.min(chars.length, index + 2);
        const next = this.data.messages.map((message) => (
          message.id === id ? { ...message, text: chars.slice(0, index).join("") } : message
        ));
        this.setData({ messages: next, scrollTarget: `message-${id}` });
        if (index >= chars.length) {
          clearInterval(this.replyTimer);
          this.replyTimer = null;
          this.persistMessages(next);
          resolve();
        }
      }, 42);
    });
  },

  async sendMessage() {
    const text = this.data.draft.trim();
    if (!text || this.data.typing) return;
    const outgoing = { id: `user-${Date.now()}`, from: "me", text, time: nowLabel() };
    const messages = [...this.data.messages, outgoing];
    this.setData({ messages, draft: "", typing: true, scrollTarget: `message-${outgoing.id}` });
    this.persistMessages(messages);

    try {
      const activation = storage.get(storage.keys.activation, null);
      const data = await request("/api/chat", {
        method: "POST",
        data: {
          messages: messages.slice(-14).map((message) => ({
            role: message.from === "him" ? "assistant" : "user",
            content: message.text,
          })),
          profile: activation?.profile || null,
          preferences: activation?.preferences || [],
        },
      });
      const character = toneFor(data.reply);
      this.setData({
        characterImage: media.homeCharacters[character],
        weather: inferHomeWeather([...messages, { from: "him", text: data.reply }]),
      });
      await this.typeReply(data.reply);
    } catch (error) {
      const system = {
        id: `system-${Date.now()}`,
        from: "system",
        text: error.message || "网络暂时断开了，恢复后请再发一次。",
        time: nowLabel(),
      };
      const next = [...this.data.messages, system];
      this.setData({ messages: next, scrollTarget: `message-${system.id}` });
      this.persistMessages(next);
    } finally {
      this.setData({ typing: false });
    }
  },
});
