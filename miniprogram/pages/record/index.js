const { request } = require("../../utils/request");
const storage = require("../../utils/storage");

function localDate(offsetDays = 0) {
  const date = new Date(Date.now() + offsetDays * 86400000);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function nextHour() {
  const date = new Date(Date.now() + 3600000);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function sortTasks(tasks) {
  return [...tasks].sort((left, right) => String(left.triggerAt).localeCompare(String(right.triggerAt)));
}

Page({
  data: {
    activeView: "schedule",
    activated: false,
    tasks: [],
    memories: [],
    title: "",
    date: localDate(),
    time: nextHour(),
  },

  onShow() {
    const activated = Boolean(storage.get(storage.keys.activation, null)?.sessionToken);
    this.setData({
      activated,
      tasks: sortTasks(storage.get(storage.keys.tasks, [])),
      memories: storage.get(storage.keys.memories, []),
    });
    if (activated) this.loadDueReminders();
  },

  onPullDownRefresh() {
    Promise.resolve(this.data.activated ? this.loadDueReminders() : null).finally(() => wx.stopPullDownRefresh());
  },

  switchView(event) {
    this.setData({ activeView: event.currentTarget.dataset.view });
  },

  updateTitle(event) {
    this.setData({ title: event.detail.value });
  },

  chooseDate(event) {
    this.setData({ date: event.detail.value });
  },

  chooseTime(event) {
    this.setData({ time: event.detail.value });
  },

  openActivation() {
    wx.switchTab({ url: "/pages/me/index" });
  },

  async addTask() {
    const title = this.data.title.trim();
    if (!title) {
      wx.showToast({ title: "请填写安排内容", icon: "none" });
      return;
    }
    const triggerAt = new Date(`${this.data.date}T${this.data.time}:00+08:00`).toISOString();
    const task = {
      id: `task_${Date.now().toString(36)}`,
      title,
      note: "",
      date: this.data.date,
      time: this.data.time,
      triggerAt,
      timezone: "Asia/Shanghai",
    };
    const tasks = sortTasks([...this.data.tasks, task]);
    this.setData({ tasks, title: "", time: nextHour() });
    storage.set(storage.keys.tasks, tasks);
    try {
      await request("/api/reminders", { method: "POST", data: { action: "upsert", task } });
      wx.showToast({ title: "安排已保存", icon: "success" });
    } catch (error) {
      wx.showToast({ title: error.message, icon: "none" });
    }
  },

  async removeTask(event) {
    const id = event.currentTarget.dataset.id;
    const tasks = this.data.tasks.filter((task) => task.id !== id);
    this.setData({ tasks });
    storage.set(storage.keys.tasks, tasks);
    try {
      await request(`/api/reminders?taskId=${encodeURIComponent(id)}`, { method: "DELETE" });
    } catch (error) {
      wx.showToast({ title: "本地已删除，云端稍后同步", icon: "none" });
    }
  },

  async loadDueReminders() {
    try {
      const dueBefore = encodeURIComponent(new Date().toISOString());
      const data = await request(`/api/reminders?dueBefore=${dueBefore}`);
      const notification = (data.notifications || []).find((item) => !item.readAt);
      if (!notification || this.lastNoticeId === notification.id) return;
      this.lastNoticeId = notification.id;
      wx.showModal({
      title: "南屿来提醒你",
        content: notification.text,
        confirmText: "我知道了",
        cancelText: "稍后提醒",
        success: async (result) => {
          await request("/api/reminders", {
            method: "POST",
            data: {
              action: result.confirm ? "acknowledge" : "snooze",
              reminderId: notification.reminderId,
              ...(result.confirm ? {} : { minutes: 10 }),
            },
          }).catch(() => null);
        },
      });
    } catch (error) {
      wx.showToast({ title: "提醒将在网络恢复后同步", icon: "none" });
    }
  },
});
