Component({
  data: {
    selected: 0,
    hidden: false,
    theme: 'light',
    list: [
      { pagePath: '/pages/index/index', text: '测量', icon: '/assets/tab/recent.png', iconOn: '/assets/tab/recent-on.png' },
      { pagePath: '/pages/history/history', text: '趋势', icon: '/assets/tab/history.png', iconOn: '/assets/tab/history-on.png' },
      { pagePath: '/pages/settings/settings', text: '我的', icon: '/assets/tab/me.png', iconOn: '/assets/tab/me-on.png' }
    ]
  },
  lifetimes: {
    attached() {
      const app = typeof getApp === 'function' ? getApp() : null;
      const theme = app && app.getTheme ? app.getTheme() : 'light';
      this.setData({ theme });
    }
  },
  methods: {
    switchTab(e) {
      const index = Number(e.currentTarget.dataset.index);
      const item = this.data.list[index];
      if (!item) return;
      if (index !== this.data.selected) {
        this.setData({ selected: index });
      }
      wx.switchTab({ url: item.pagePath });
    }
  }
});
