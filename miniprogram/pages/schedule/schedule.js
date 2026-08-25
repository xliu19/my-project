const { request } = require("../../utils/api");
const LABELS = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

Page({
  data: { days: [], raw: null },
  onShow() {
    if (typeof this.getTabBar === "function") this.getTabBar().setData({ selected: 1 });
    this.reload();
  },
  reload() {
    request("/api/state")
      .then((data) => {
        const byId = {};
        data.shifts.forEach((s) => {
          byId[s.id] = s;
        });
        const days = [1, 2, 3, 4, 5, 6, 7].map((day) => {
          const ids = data.weeklySchedule[day] || [];
          return {
            day,
            label: LABELS[day],
            ids,
            names: ids.map((id) => (byId[id] ? byId[id].name : id)),
          };
        });
        this.setData({ days, raw: data });
      })
      .catch((err) => wx.showToast({ title: err.message, icon: "none" }));
  },
  editDay(event) {
    const day = event.currentTarget.dataset.day;
    const data = this.data.raw;
    const selected = data.weeklySchedule[day] || [];
    wx.showActionSheet({
      itemList: data.shifts.map((s) => {
        const mark = selected.indexOf(s.id) >= 0 ? "✓ " : "";
        return `${mark}${s.name} ${s.startTime}-${s.endTime}`;
      }),
      success: (res) => {
        const shift = data.shifts[res.tapIndex];
        const set = new Set(selected);
        if (set.has(shift.id)) set.delete(shift.id);
        else set.add(shift.id);
        const weeklySchedule = { ...data.weeklySchedule, [day]: [...set] };
        request("/api/state", { method: "PUT", data: { weeklySchedule } }).then(() => this.reload());
      },
    });
  },
});
