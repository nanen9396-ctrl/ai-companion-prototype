const { media } = require("../../config");
const { request } = require("../../utils/request");
const storage = require("../../utils/storage");

const rooms = [
  { id: "living", label: "客厅" },
  { id: "kitchen", label: "厨房" },
  { id: "wardrobe", label: "衣帽间" },
  { id: "bedroom", label: "卧室" },
  { id: "balcony", label: "阳台" },
];

function decorateMission(item) {
  return {
    ...item,
    options: (item.options || []).map((label, index) => ({ index, label, selected: false })),
  };
}

Page({
  data: {
    activated: false,
    rooms,
    room: "living",
    items: [],
    activeMission: null,
    loading: false,
    houseImage: new Date().getHours() >= 7 && new Date().getHours() < 18 ? media.houseDay : media.houseNight,
    poseImage: media.livingPose,
  },

  onShow() {
    const activated = Boolean(storage.get(storage.keys.activation, null)?.sessionToken);
    this.setData({ activated });
    if (activated && !this.data.items.length) this.loadScene();
  },

  onPullDownRefresh() {
    Promise.resolve(this.data.activated ? this.loadScene() : null).finally(() => wx.stopPullDownRefresh());
  },

  openActivation() {
    wx.switchTab({ url: "/pages/me/index" });
  },

  async changeRoom(event) {
    const room = event.currentTarget.dataset.room;
    if (room === this.data.room) return;
    this.setData({ room, items: [], activeMission: null });
    await this.loadScene();
  },

  async loadScene() {
    this.setData({ loading: true });
    try {
      const data = await request(`/api/content?scene=${this.data.room}&relationshipStage=20`);
      const items = (data.items || []).slice(0, 4).map(decorateMission);
      this.setData({ items, activeMission: items[0] || null });
    } catch (error) {
      wx.showToast({ title: error.message, icon: "none" });
    } finally {
      this.setData({ loading: false });
    }
  },

  chooseMission(event) {
    const mission = this.data.items.find((item) => item.id === event.currentTarget.dataset.id);
    if (mission) this.setData({ activeMission: mission });
  },

  toggleOption(event) {
    if (!this.data.activeMission) return;
    const optionIndex = Number(event.currentTarget.dataset.index);
    const activeMission = {
      ...this.data.activeMission,
      options: this.data.activeMission.options.map((option) => (
        option.index === optionIndex ? { ...option, selected: !option.selected } : option
      )),
    };
    const items = this.data.items.map((item) => (item.id === activeMission.id ? activeMission : item));
    this.setData({ activeMission, items });
  },

  async completeMission() {
    const mission = this.data.activeMission;
    if (!mission) return;
    const selected = mission.options.filter((option) => option.selected).map((option) => option.label);
    if (mission.options.length && !selected.length) {
      wx.showToast({ title: "先做出你的选择", icon: "none" });
      return;
    }
    try {
      await request("/api/content", {
        method: "POST",
        data: { contentId: mission.id, eventType: "completed", outcome: { selected } },
      });
      const memories = storage.get(storage.keys.memories, []);
      const memory = {
        id: `memory_${Date.now().toString(36)}`,
        text: mission.memory || `我们一起完成了「${mission.title}」。`,
        time: new Date().toLocaleString("zh-CN", { hour12: false }),
      };
      storage.set(storage.keys.memories, [memory, ...memories].slice(0, 80));
      const items = this.data.items.filter((item) => item.id !== mission.id);
      this.setData({ items, activeMission: items[0] || null });
      wx.showToast({ title: "已写进记忆", icon: "success" });
    } catch (error) {
      wx.showToast({ title: error.message, icon: "none" });
    }
  },
});
