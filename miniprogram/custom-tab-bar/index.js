Component({
  data: {
    selected: 0,
    list: [
      { pagePath: "/pages/today/today", text: "今日" },
      { pagePath: "/pages/schedule/schedule", text: "排班" },
      { pagePath: "/pages/shifts/shifts", text: "班次" },
      { pagePath: "/pages/settings/settings", text: "设置" },
    ],
  },
  methods: {
    switchTab(event) {
      const index = event.currentTarget.dataset.index;
      const item = this.data.list[index];
      wx.switchTab({ url: item.pagePath });
    },
  },
});
