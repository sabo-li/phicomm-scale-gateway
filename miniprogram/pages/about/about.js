Page({
  data: {
    theme: 'light',
    version: '开发版'
  },

  onLoad() {
    this._tapCount = 0;
    this._tapTimer = null;
    const app = getApp();
    this.setData({ theme: app && app.getTheme ? app.getTheme() : 'light' });
    try {
      const info = wx.getAccountInfoSync ? wx.getAccountInfoSync() : null;
      const version = info && info.miniProgram && info.miniProgram.version;
      this.setData({ version: version || '开发版' });
    } catch (err) {}
  },

  onShow() {
    const app = getApp();
    const theme = app && app.getTheme ? app.getTheme() : 'light';
    if (theme !== this.data.theme) this.setData({ theme });
  },

  syncTheme(theme) {
    if (theme && theme !== this.data.theme) this.setData({ theme });
  },

  onBrandTap() {
    this._tapCount = (this._tapCount || 0) + 1;
    if (this._tapTimer) clearTimeout(this._tapTimer);
    this._tapTimer = setTimeout(() => { this._tapCount = 0; }, 1800);
    const app = getApp();
    const isDemo = !!(app && app.globalData && app.globalData.demoMode);
    if (this._tapCount === 3 || this._tapCount === 4) {
      wx.showToast({
        title: '再点 ' + (5 - this._tapCount) + ' 次' + (isDemo ? '退出' : '开启') + '演示模式',
        icon: 'none'
      });
      return;
    }
    if (this._tapCount >= 5) {
      this._tapCount = 0;
      if (isDemo) {
        if (app && app.exitDemoMode) app.exitDemoMode();
        wx.showToast({ title: '已退出演示模式', icon: 'none' });
      } else {
        if (app && app.enterDemoMode) app.enterDemoMode();
        wx.showToast({ title: '已开启演示模式', icon: 'success' });
        setTimeout(() => wx.switchTab({ url: '/pages/index/index' }), 450);
      }
    }
  }
});
