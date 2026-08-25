const { request } = require("../../utils/api");

Page({
  data: { shifts: [] },
  onShow() {
    if (typeof this.getTabBar === "function") this.getTabBar().setData({ selected: 2 });
    this.reload();
  },
  reload() {
    request("/api/state")
      .then((data) => this.setData({ shifts: data.shifts }))
      .catch((err) => wx.showToast({ title: err.message, icon: "none" }));
  },
  addShift() {
    wx.showModal({
      title: "新增班次",
      editable: true,
      placeholderText: "名称 09:00 18:00",
      success: (res) => {
        if (!res.confirm) return;
        const parts = (res.content || "").trim().split(/\s+/);
        if (parts.length < 3) {
          wx.showToast({ title: "格式：名称 开始 结束", icon: "none" });
          return;
        }
        const next = {
          id: `shift-${Date.now()}`,
          name: parts[0],
          startTime: parts[1],
          endTime: parts[2],
          color: "#12805c",
          enabled: true,
        };
        request("/api/state", {
          method: "PUT",
          data: { shifts: this.data.shifts.concat(next) },
        }).then(() => this.reload());
      },
    });
  },
});
