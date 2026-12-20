const api = require('../../utils/api');

function mapDevice(device) {
  return {
    mac: device.mac,
    name: device.name || '体脂秤',
    active: device.active !== false,
    created_at: device.created_at ? String(device.created_at).slice(0, 16) : '--',
    last_seen: device.last_seen ? String(device.last_seen).slice(0, 16) : ''
  };
}

Page({
  data: {
    theme: 'dark',
    isDemo: false,
    loading: true,
    error: '',
    activeDevices: [],
    inactiveDevices: []
  },

  onShow() {
    const app = typeof getApp === 'function' ? getApp() : null;
    const theme = app && app.getTheme ? app.getTheme() : 'dark';
    const isDemo = Boolean(app && app.globalData && app.globalData.demoMode);
    if (theme !== this.data.theme || isDemo !== this.data.isDemo) {
      this.setData({ theme, isDemo });
    }
    this.load();
  },

  syncTheme(theme) {
    if (theme && theme !== this.data.theme) this.setData({ theme });
  },

  load() {
    const app = typeof getApp === 'function' ? getApp() : null;
    if (app && app.globalData && app.globalData.demoMode && app.getDemoState) {
      const all = (app.getDemoState().devices || []).map(mapDevice);
      this.setData({
        isDemo: true,
        activeDevices: all.filter((d) => d.active),
        inactiveDevices: all.filter((d) => !d.active),
        loading: false,
        error: ''
      });
      return;
    }
    this.setData({ loading: true, error: '', isDemo: false });
    api.getDevices().then((res) => {
      const all = ((res && res.devices) || []).map(mapDevice);
      this.setData({
        activeDevices: all.filter((d) => d.active),
        inactiveDevices: all.filter((d) => !d.active),
        loading: false
      });
    }).catch((err) => {
      this.setData({ loading: false, error: (err && err.message) || '读取设备列表失败' });
    });
  },

  addDevice() {
    wx.navigateTo({ url: '/pages/provision/provision?bind=1' });
  },

  rename(e) {
    const mac = e.currentTarget.dataset.mac;
    const currentName = e.currentTarget.dataset.name || '脂商秤';
    const app = typeof getApp === 'function' ? getApp() : null;
    wx.showModal({
      title: '重命名设备',
      editable: true,
      content: currentName,
      placeholderText: '例如：主卧脂商秤（最多 24 字）',
      confirmText: '保存',
      confirmColor: '#0891B2',
      success: (res) => {
        if (!res.confirm) return;
        const nextName = String(res.content || '').trim();
        if (!nextName) {
          wx.showToast({ title: '名称不能为空', icon: 'none' });
          return;
        }
        if (app && app.globalData && app.globalData.demoMode && app.getDemoState) {
          app.globalData.demoDevices = app.getDemoState().devices.map((d) => (
            d.mac === mac ? Object.assign({}, d, { name: nextName }) : d
          ));
          wx.showToast({ title: '已重命名', icon: 'success' });
          this.load();
          return;
        }
        api.bindDevice(mac, nextName).then(() => {
          wx.showToast({ title: '已重命名', icon: 'success' });
          this.load();
        }).catch((err) => {
          wx.showToast({ title: (err && err.message) || '重命名失败', icon: 'none' });
        });
      }
    });
  },

  reactivate(e) {
    const mac = e.currentTarget.dataset.mac;
    const name = e.currentTarget.dataset.name || '脂商秤';
    const app = typeof getApp === 'function' ? getApp() : null;
    if (app && app.globalData && app.globalData.demoMode && app.getDemoState) {
      app.globalData.demoDevices = app.getDemoState().devices.map((d) => (
        d.mac === mac ? Object.assign({}, d, { active: true }) : d
      ));
      wx.showToast({ title: '已重新激活', icon: 'success' });
      this.load();
      return;
    }
    api.bindDevice(mac, name).then(() => {
      if (app && app.markDataDirty) {
        app.markDataDirty();
      }
      wx.showToast({ title: '已重新激活', icon: 'success' });
      this.load();
    }).catch((err) => {
      wx.showToast({ title: (err && err.message) || '重新激活失败', icon: 'none' });
    });
  },

  unbind(e) {
    const mac = e.currentTarget.dataset.mac;
    const name = e.currentTarget.dataset.name || mac;
    const app = typeof getApp === 'function' ? getApp() : null;
    wx.showModal({
      title: '解绑设备',
      content: '解绑后“' + name + '”的新测量将被忽略，历史记录暂时隐藏；下方“曾绑定的设备”中可随时一键重新激活。',
      confirmText: '确认解绑',
      confirmColor: '#DC2626',
      success: (res) => {
        if (!res.confirm) return;
        if (app && app.globalData && app.globalData.demoMode && app.getDemoState) {
          app.globalData.demoDevices = app.getDemoState().devices.map((d) => (
            d.mac === mac ? Object.assign({}, d, { active: false }) : d
          ));
          wx.showToast({ title: '已解绑（演示）', icon: 'success' });
          this.load();
          return;
        }
        api.unbindDevice(mac).then(() => {
          if (app && app.markDataDirty) {
            app.markDataDirty();
          }
          wx.showToast({ title: '已解绑', icon: 'success' });
          this.load();
        }).catch((err) => {
          wx.showToast({ title: (err && err.message) || '解绑失败', icon: 'none' });
        });
      }
    });
  }
});
