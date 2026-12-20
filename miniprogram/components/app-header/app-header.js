Component({
  options: { multipleSlots: true },
  properties: {
    title: { type: String, value: '脂商秤' },
    mode: { type: String, value: 'tab' },
    statusText: { type: String, value: '' },
    statusTone: { type: String, value: '' },
    sticky: { type: Boolean, value: true },
    theme: { type: String, value: 'light' },
    showThemeToggle: { type: Boolean, value: false }
  },
  data: {
    statusBarHeight: 20,
    navHeight: 44,
    rightPad: 96
  },
  lifetimes: {
    attached() {
      let info = {};
      try {
        info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      } catch (err) {
        info = {};
      }
      const statusBarHeight = info.statusBarHeight || 20;
      const screenWidth = info.screenWidth || info.windowWidth || 375;
      let navHeight = 44;
      let rightPad = 96;
      try {
        const menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
        if (menu && menu.top && menu.height) {
          navHeight = Math.max(44, (menu.top - statusBarHeight) * 2 + menu.height);
          rightPad = Math.max(96, screenWidth - menu.left + 12);
        }
      } catch (err) {}
      this.setData({ statusBarHeight, navHeight, rightPad });
    }
  },
  methods: {
    onBack() {
      const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
      if (pages.length > 1) {
        wx.navigateBack({ delta: 1 });
      } else {
        wx.switchTab({ url: '/pages/index/index' });
      }
    },
    onToggleTheme() {
      const app = typeof getApp === 'function' ? getApp() : null;
      const next = app && app.toggleTheme ? app.toggleTheme() : (this.properties.theme === 'dark' ? 'light' : 'dark');
      try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
      wx.showToast({ title: next === 'dark' ? '已切换为深色模式' : '已切换为浅色模式', icon: 'none' });
      this.triggerEvent('toggletheme', { theme: next });
    }
  }
});
