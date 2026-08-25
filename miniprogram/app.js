App({
  globalData: {
    apiBase: "",
  },
  onLaunch() {
    const apiBase = wx.getStorageSync("apiBase") || "";
    this.globalData.apiBase = apiBase;
  },
});
