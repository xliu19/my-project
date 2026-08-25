const { request, getApiBase } = require("../../utils/api");

Page({
  data: { apiBase: "", webhook: "", logs: [] },
  onShow() {
    if (typeof this.getTabBar === "function") this.getTabBar().setData({ selected: 3 });
    this.setData({ apiBase: getApiBase() });
    request("/api/state")
      .then((data) => this.setData({ logs: data.logs, webhook: data.settings.webhookUrl }))
      .catch(() => {});
  },
  onApiBase(event) {
    this.setData({ apiBase: event.detail.value });
  },
  onWebhook(event) {
    this.setData({ webhook: event.detail.value });
  },
  save() {
    const apiBase = this.data.apiBase.trim();
    wx.setStorageSync("apiBase", apiBase);
    getApp().globalData.apiBase = apiBase;
    request("/api/state", {
      method: "PUT",
      data: { settings: { webhookUrl: this.data.webhook } },
    })
      .then(() => wx.showToast({ title: "已保存" }))
      .catch((err) => wx.showToast({ title: err.message, icon: "none" }));
  },
  testSend() {
    request("/api/test-send", { method: "POST", data: {} })
      .then((res) => {
        wx.showToast({ title: res.result.ok ? "已发送" : res.result.error, icon: "none" });
      })
      .catch((err) => wx.showToast({ title: err.message, icon: "none" }));
  },
});
