const api = require('../../utils/api');
const cache = require('../../utils/cache');
const metrics = require('../../utils/metrics');
const measurements = require('../../utils/measurements');

Page({
  data: {
    theme: 'light',
    themeMode: 'auto',
    demoMode: false,
    hasGateway: false,
    gatewayDisplay: '',
    hasToken: false,
    weightUnit: 'kg',
    gatewayState: 'unset',
    gatewayStatusText: '未配置',
    gatewayVersion: '',
    scaleOnline: false,
    recordCount: 0,
    profile: {},
    displayName: '我',
    avatarText: '我',
    heightText: '身高未设置',
    ageText: '',
    sexText: '男',
    idealWeightText: '',
    deviceSummary: '暂未绑定设备',
    deviceCount: 0,
    version: '开发版',
    /* Gateway sheet state */
    gwSheetVisible: false,
    gwKeyboardHeight: 0,
    gwUrlInput: '',
    gwTokenInput: '',
    gwTesting: false,
    gwTestMsg: '',
    gwTestOk: false
  },

  syncTheme(theme, themeMode) {
    const app = getApp();
    const resolved = theme || (app && app.getTheme ? app.getTheme() : 'light');
    const mode = themeMode || (app && app.globalData && app.globalData.themeMode) || 'auto';
    this.setData({ theme: resolved, themeMode: mode });
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ theme: resolved });
    }
  },

  onThemeToggled(e) {
    const app = getApp();
    const next = (e && e.detail && e.detail.theme) || app.getTheme();
    this.syncTheme(next, app.globalData.themeMode);
  },

  setTabBarHidden(hidden) {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ hidden: !!hidden });
    }
  },

  onShow() {
    const app = getApp();
    const theme = app && app.getTheme ? app.getTheme() : 'light';
    const themeMode = (app.globalData && app.globalData.themeMode) || 'auto';
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({
        selected: 2,
        theme,
        hidden: !!this.data.gwSheetVisible
      });
    }
    this.setData({ theme, themeMode });
    this.load();
  },

  onHide() {
    this.setTabBarHidden(false);
  },

  applyStatusData(res, unitMode, state, statusText) {
    const profile = (res && res.profile) || {};
    const allDevices = (res && res.devices) || [];
    const activeDevices = allDevices.filter((device) => device.active);
    const devStatus = (res && res.device) || {};
    const age = metrics.ageFromProfile(profile);
    let idealWeightText = '';
    const idealKg = measurements.computeIdealWeightKg(profile);
    if (idealKg !== null) {
      const f = metrics.unitFactor('weight_kg', unitMode);
      const u = metrics.displayUnit('weight_kg', unitMode);
      idealWeightText = '理想 ' + (idealKg * f).toFixed(1) + ' ' + u;
    }

    this.setData({
      profile,
      gatewayState: state,
      gatewayStatusText: statusText,
      gatewayVersion: (res && res.version) || '',
      scaleOnline: state === 'ok' && !!devStatus.online,
      recordCount: Number(devStatus.count) || 0,
      displayName: profile.name || '我',
      avatarText: String(profile.name || '我').slice(0, 1),
      heightText: profile.height_cm ? (profile.height_cm + ' cm') : '身高未设置',
      ageText: age !== null ? (age + ' 岁') : ((profile.birth_date || '').slice(0, 7) || ''),
      sexText: profile.sex === 'female' ? '女' : '男',
      idealWeightText,
      deviceCount: activeDevices.length,
      deviceSummary: activeDevices.length
        ? ('已绑定 ' + activeDevices.length + ' 台 · ' + activeDevices[0].name)
        : '添加与管理体脂秤（2.4G 配网）'
    });
  },

  load() {
    const app = getApp();
    const g = (app && app.globalData) || {};
    const baseUrl = g.baseUrl || '';
    const hasGateway = !!baseUrl;
    const demoMode = !!g.demoMode;
    const weightUnit = g.weightUnit === 'jin' ? 'jin' : 'kg';

    this.setData({
      demoMode,
      hasGateway,
      gatewayDisplay: g.gatewayDisplay || baseUrl,
      hasToken: !!g.gatewayToken,
      weightUnit,
      gatewayState: hasGateway ? this.data.gatewayState : 'unset',
      gatewayStatusText: hasGateway ? (this.data.gatewayStatusText || '连接中') : '未配置'
    });

    try {
      const info = wx.getAccountInfoSync ? wx.getAccountInfoSync() : null;
      const version = info && info.miniProgram && info.miniProgram.version;
      this.setData({ version: version || '开发版' });
    } catch (err) {}

    if (demoMode) {
      const ds = app.getDemoState();
      this.applyStatusData({
        profile: ds.profile,
        devices: ds.devices,
        device: { online: true, count: (ds.records || []).length },
        version: '演示'
      }, weightUnit, 'ok', '演示模式');
      return;
    }

    if (!hasGateway) return;

    api.getStatus().then((res) => {
      cache.saveSnapshot(baseUrl, 'status', res);
      this.applyStatusData(res, weightUnit, 'ok', '已连接');
    }).catch(() => {
      const snap = cache.loadSnapshot(baseUrl, 'status');
      if (snap && snap.data) {
        this.applyStatusData(snap.data, weightUnit, 'err', '离线缓存');
      } else {
        this.setData({
          gatewayState: 'err',
          gatewayStatusText: '连接失败',
          scaleOnline: false
        });
      }
    });
  },

  selectThemeMode(e) {
    const mode = e.currentTarget.dataset.mode;
    if (!mode || mode === this.data.themeMode) return;
    const app = getApp();
    const resolved = app.setThemeMode ? app.setThemeMode(mode) : 'dark';
    try { wx.vibrateShort({ type: 'light' }); } catch (err) {}
    this.syncTheme(resolved, mode);
    const label = mode === 'dark' ? '深色模式' : (mode === 'light' ? '浅色模式' : '跟随系统');
    wx.showToast({ title: '已切换为' + label, icon: 'none' });
  },

  toggleDemoMode() {
    const app = getApp();
    if (this.data.demoMode) {
      app.exitDemoMode();
      wx.showToast({ title: '已退出演示模式', icon: 'none' });
      this.load();
    } else {
      app.enterDemoMode();
      wx.showToast({ title: '已开启演示模式', icon: 'none' });
      this.load();
    }
  },

  selectUnit(e) {
    const unit = e.currentTarget.dataset.unit;
    if (!unit || unit === this.data.weightUnit) return;
    const app = getApp();
    const next = app.setWeightUnit ? app.setWeightUnit(unit) : unit;
    try { wx.vibrateShort({ type: 'light' }); } catch (err) {}
    this.setData({ weightUnit: next });
    const idealKg = measurements.computeIdealWeightKg(this.data.profile);
    if (idealKg !== null) {
      const f = metrics.unitFactor('weight_kg', next);
      const u = metrics.displayUnit('weight_kg', next);
      this.setData({
        idealWeightText: '理想 ' + (idealKg * f).toFixed(1) + ' ' + u
      });
    }
    wx.showToast({ title: next === 'jin' ? '已切换为 斤' : '已切换为 公斤', icon: 'none' });
  },

  goProfile() {
    if (!this.data.hasGateway && !this.data.demoMode) {
      wx.showToast({ title: '请先配置网关地址', icon: 'none' });
      this.openGatewaySheet();
      return;
    }
    wx.navigateTo({ url: '/pages/profile/profile' });
  },

  goDevices() {
    if (!this.data.hasGateway && !this.data.demoMode) {
      wx.showToast({ title: '请先配置网关地址', icon: 'none' });
      this.openGatewaySheet();
      return;
    }
    wx.navigateTo({ url: '/pages/devices/devices' });
  },

  goAbout() {
    wx.navigateTo({ url: '/pages/about/about' });
  },

  openGatewaySheet() {
    const app = getApp();
    const g = (app && app.globalData) || {};
    this.setTabBarHidden(true);
    this.setData({
      gwSheetVisible: true,
      gwKeyboardHeight: 0,
      gwUrlInput: g.gatewayDisplay || g.baseUrl || '',
      gwTokenInput: g.gatewayToken || '',
      gwTesting: false,
      gwTestMsg: '',
      gwTestOk: false
    });
  },

  closeGatewaySheet() {
    this.setData({ gwSheetVisible: false, gwKeyboardHeight: 0 });
    this.setTabBarHidden(false);
  },

  onGwKeyboardHeight(e) {
    const h = (e && e.detail && e.detail.height) || 0;
    if (h !== this.data.gwKeyboardHeight) {
      this.setData({ gwKeyboardHeight: h });
    }
  },

  onGwUrlInput(e) {
    this.setData({ gwUrlInput: e.detail.value, gwTestMsg: '' });
  },

  onGwTokenInput(e) {
    this.setData({ gwTokenInput: e.detail.value, gwTestMsg: '' });
  },

  testGateway() {
    const parsed = api.parseGateway(this.data.gwUrlInput, 8088);
    if (!parsed.ok) {
      this.setData({ gwTestMsg: parsed.error, gwTestOk: false });
      return;
    }
    this.setData({ gwTesting: true, gwTestMsg: '正在测试连接…', gwTestOk: false });
    api.checkHealth(parsed.baseUrl, this.data.gwTokenInput).then((res) => {
      const authNote = res.authRequired ? ' · 口令已验证' : '';
      this.setData({
        gwTesting: false,
        gwTestOk: true,
        gwTestMsg: '连接正常（网关 v' + (res.version || '1.1') + ' · ' + res.latencyMs + 'ms' + authNote + '）'
      });
    }).catch((err) => {
      this.setData({
        gwTesting: false,
        gwTestOk: false,
        gwTestMsg: (err && err.message) || '无法连接网关，请确认地址与网络'
      });
    });
  },

  saveGateway() {
    const parsed = api.parseGateway(this.data.gwUrlInput, 8088);
    if (!parsed.ok) {
      this.setData({ gwTestMsg: parsed.error, gwTestOk: false });
      return;
    }
    getApp().setGateway(parsed.baseUrl, parsed.port, this.data.gwTokenInput);
    this.setData({ gwSheetVisible: false, gwKeyboardHeight: 0, demoMode: false });
    this.setTabBarHidden(false);
    wx.showToast({ title: '已保存', icon: 'success' });
    this.load();
  },

  noop() {}
});
