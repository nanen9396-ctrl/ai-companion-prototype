const { media, version } = require("../../config");
const { request } = require("../../utils/request");
const storage = require("../../utils/storage");

const styles = [
  { key: "gentle", label: "更温柔" },
  { key: "concise", label: "简短回应" },
  { key: "ritual", label: "更有仪式感" },
  { key: "protective", label: "可靠护短" },
  { key: "clingy", label: "更黏人一点" },
];

Page({
  data: {
    avatar: media.avatar,
    appVersion: version,
    activated: false,
    activation: null,
    code: "",
    redeeming: false,
    profileVisible: false,
    nickname: "",
    location: "",
    styles,
    styleIndex: 0,
  },

  onShow() {
    this.loadActivation();
  },

  onShareAppMessage() {
    return {
      title: "我想购买「乙」激活码（¥5/个）",
      path: "/pages/me/index",
    };
  },

  loadActivation() {
    const activation = storage.get(storage.keys.activation, null);
    const profile = activation?.profile || {};
    const selectedKey = activation?.preferences?.[0];
    const styleIndex = Math.max(0, styles.findIndex((item) => item.key === selectedKey));
    this.setData({
      activated: Boolean(activation?.sessionToken),
      activation,
      nickname: profile.nickname || "",
      location: profile.location || "",
      styleIndex,
    });
  },

  updateCode(event) {
    this.setData({ code: event.detail.value });
  },

  updateNickname(event) {
    this.setData({ nickname: event.detail.value });
  },

  updateLocation(event) {
    this.setData({ location: event.detail.value });
  },

  chooseStyle(event) {
    this.setData({ styleIndex: Number(event.detail.value) });
  },

  async redeem() {
    const code = this.data.code.trim();
    if (!code || this.data.redeeming) return;
    this.setData({ redeeming: true });
    try {
      const data = await request("/api/activate", { method: "POST", data: { code } });
      const activation = { ...data, preferences: [], profile: data.profile || {} };
      storage.set(storage.keys.activation, activation);
      this.setData({ code: "", activation, activated: true, profileVisible: true });
      wx.showToast({ title: "激活成功", icon: "success" });
    } catch (error) {
      if (error.code === "DOMAIN_NOT_ALLOWED") {
        wx.showModal({
          title: "网络配置未完成",
          content: "开发预览请关闭“校验合法域名”；正式发布请在微信公众平台添加 Vercel 请求域名。",
          showCancel: false,
        });
        return;
      }
      wx.showToast({ title: error.message, icon: "none" });
    } finally {
      this.setData({ redeeming: false });
    }
  },

  openProfile() {
    this.setData({ profileVisible: true });
  },

  closeProfile() {
    this.setData({ profileVisible: false });
  },

  async saveProfile() {
    const nickname = this.data.nickname.trim();
    if (!nickname) {
      wx.showToast({ title: "请填写希望他如何称呼你", icon: "none" });
      return;
    }
    const style = styles[this.data.styleIndex];
    const profile = {
      nickname,
      location: this.data.location.trim(),
      conversation_style: style.label,
    };
    try {
      const data = await request("/api/account", { method: "PATCH", data: { profile } });
      const activation = {
        ...this.data.activation,
        profile: data.profile || profile,
        preferences: [style.key],
      };
      storage.set(storage.keys.activation, activation);
      this.setData({ activation, profileVisible: false });
      wx.showToast({ title: "偏好已保存", icon: "success" });
    } catch (error) {
      wx.showToast({ title: error.message, icon: "none" });
    }
  },

  logout() {
    wx.showModal({
      title: "退出当前绑定？",
      content: "本机将移除会话令牌，云端数据不会被删除。",
      success: (result) => {
        if (!result.confirm) return;
        storage.remove(storage.keys.activation);
        this.loadActivation();
        wx.switchTab({ url: "/pages/home/index" });
      },
    });
  },
});
