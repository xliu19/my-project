const { request } = require("../../utils/api");

Page({
  data: { today: [], upcoming: [], nextText: "" },
  onShow() {
    if (typeof this.getTabBar === "function") {
      this.getTabBar().setData({ selected: 0 });
    }
    request("/api/state")
      .then((data) => {
        const next = data.upcoming[0];
        this.setData({
          today: data.today,
          upcoming: data.upcoming,
          nextText: next
            ? `下一条：${next.fireStamp} ${next.shift.name}`
            : "暂无待发送提醒",
        });
      })
      .catch((err) => {
        wx.showToast({ title: err.message, icon: "none" });
      });
  },
});
