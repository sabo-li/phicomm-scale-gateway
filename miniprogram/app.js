const { parseGateway } = require('./utils/api');
const demo = require('./utils/demo');

function detectSystemTheme() {
  try {
    const info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : (wx.getSystemInfoSync ? wx.getSystemInfoSync() : null);
    if (info && (info.theme === 'light' || info.theme === 'dark')) {
      return info.theme;
    }
  } catch (e) {}
  return 'light';
}

App({
  globalData: {
    baseUrl: '',
    gatewayDisplay: '',
    gatewayIp: '',
    gatewayPort: 8088,
    gatewayToken: '',
    weightUnit: 'kg',
    themeMode: 'auto', // 'auto' (default follow system) | 'light' | 'dark'
    theme: 'light',    // resolved 'dark' | 'light'
    demoMode: false,
    demoProfile: null,
    demoDevices: null,
    demoRecords: null,
    dataVersion: 0
  },

  onLaunch() {
    const savedUrl = wx.getStorageSync('gatewayUrl') || '';
    const legacyIp = wx.getStorageSync('gatewayIp') || '';
    const legacyPort = Number(wx.getStorageSync('gatewayPort')) || 8088;
    const token = String(wx.getStorageSync('gatewayToken') || '').trim();
    const unit = wx.getStorageSync('weightUnit') === 'jin' ? 'jin' : 'kg';
    const savedThemeMode = wx.getStorageSync('themeMode') || 'auto';
    const themeMode = (savedThemeMode === 'light' || savedThemeMode === 'dark' || savedThemeMode === 'auto')
      ? savedThemeMode
      : 'auto';
    const savedDemo = wx.getStorageSync('demoMode') === '1';

    this.globalData.gatewayToken = token;
    this.globalData.weightUnit = unit;
    this.globalData.themeMode = themeMode;
    this.globalData.theme = this.resolveTheme(themeMode);

    const raw = savedUrl || (legacyIp ? (legacyIp + ':' + legacyPort) : '');
    if (raw) {
      const parsed = parseGateway(raw, legacyPort);
      if (parsed.ok) {
        this.globalData.baseUrl = parsed.baseUrl;
        this.globalData.gatewayDisplay = parsed.display;
        this.globalData.gatewayIp = parsed.host;
        this.globalData.gatewayPort = parsed.port;
      }
    }

    if (savedDemo) {
      this.ensureDemoData();
      this.globalData.demoMode = true;
    }

    this.applyWindowChrome(this.globalData.theme);

    if (wx.onThemeChange) {
      wx.onThemeChange((res) => {
        if (this.globalData.themeMode !== 'auto') return;
        const resolved = (res && res.theme === 'light') ? 'light' : 'dark';
        this.globalData.theme = resolved;
        this.applyWindowChrome(resolved);
        this.notifyCurrentPageTheme(resolved);
      });
    }
  },

  resolveTheme(mode) {
    if (mode === 'light') return 'light';
    if (mode === 'dark') return 'dark';
    return detectSystemTheme();
  },

  applyWindowChrome(theme) {
    const isDark = theme !== 'light';
    try {
      if (wx.setBackgroundColor) {
        wx.setBackgroundColor({
          backgroundColor: isDark ? '#050811' : '#EDF2F9',
          backgroundColorTop: isDark ? '#050811' : '#EDF2F9',
          backgroundColorBottom: isDark ? '#050811' : '#EDF2F9'
        });
      }
    } catch (e) {}
    try {
      if (wx.setBackgroundTextStyle) {
        wx.setBackgroundTextStyle({ textStyle: isDark ? 'light' : 'dark' });
      }
    } catch (e) {}
  },

  notifyCurrentPageTheme(resolved) {
    try {
      const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
      pages.forEach((p) => {
        if (p && typeof p.syncTheme === 'function') {
          p.syncTheme(resolved, this.globalData.themeMode);
        } else if (p && typeof p.setData === 'function') {
          p.setData({ theme: resolved, themeMode: this.globalData.themeMode });
        }
        if (p && typeof p.getTabBar === 'function' && p.getTabBar()) {
          p.getTabBar().setData({ theme: resolved });
        }
      });
    } catch (e) {}
  },

  getTheme() {
    return this.globalData.theme === 'light' ? 'light' : 'dark';
  },

  setThemeMode(mode) {
    const nextMode = (mode === 'light' || mode === 'dark') ? mode : 'auto';
    this.globalData.themeMode = nextMode;
    this.globalData.theme = this.resolveTheme(nextMode);
    try { wx.setStorageSync('themeMode', nextMode); } catch (e) {}
    this.applyWindowChrome(this.globalData.theme);
    this.notifyCurrentPageTheme(this.globalData.theme);
    return this.globalData.theme;
  },

  toggleTheme() {
    const cur = this.getTheme();
    return this.setThemeMode(cur === 'dark' ? 'light' : 'dark');
  },

  ensureDemoData() {
    if (!this.globalData.demoProfile) {
      this.globalData.demoProfile = demo.defaultProfile();
    }
    if (!this.globalData.demoDevices) {
      this.globalData.demoDevices = demo.defaultDevices();
    }
    if (!this.globalData.demoRecords || !this.globalData.demoRecords.length) {
      this.globalData.demoRecords = demo.buildDemoRecords(this.globalData.demoProfile);
    }
  },

  enterDemoMode() {
    this.ensureDemoData();
    this.globalData.demoMode = true;
    this.globalData.dataVersion += 1;
    try { wx.setStorageSync('demoMode', '1'); } catch (e) {}
    return this.getDemoState();
  },

  exitDemoMode() {
    this.globalData.demoMode = false;
    this.globalData.dataVersion += 1;
    try { wx.removeStorageSync('demoMode'); } catch (e) {}
  },

  getDemoState() {
    this.ensureDemoData();
    return {
      profile: this.globalData.demoProfile,
      devices: this.globalData.demoDevices,
      records: this.globalData.demoRecords
    };
  },

  simulateDemoWeighIn() {
    this.ensureDemoData();
    const rec = demo.buildNextDemoRecord(this.globalData.demoRecords, this.globalData.demoProfile);
    this.globalData.demoRecords = this.globalData.demoRecords.concat([rec]);
    this.globalData.dataVersion += 1;
    return rec;
  },

  deleteDemoRecord(id) {
    this.ensureDemoData();
    this.globalData.demoRecords = this.globalData.demoRecords.filter((r) => String(r.id) !== String(id));
    this.globalData.dataVersion += 1;
    return this.globalData.demoRecords;
  },

  updateDemoProfile(payload) {
    this.ensureDemoData();
    this.globalData.demoProfile = Object.assign({}, this.globalData.demoProfile, payload);
    this.globalData.demoRecords = demo.buildDemoRecords(this.globalData.demoProfile);
    this.globalData.dataVersion += 1;
    return this.globalData.demoProfile;
  },

  setGateway(rawOrIp, port, token) {
    const raw = String(rawOrIp || '').trim();
    const nextToken = token !== undefined
      ? String(token || '').trim()
      : this.globalData.gatewayToken;
    this.globalData.gatewayToken = nextToken;
    wx.setStorageSync('gatewayToken', nextToken);

    if (!raw) {
      this.globalData.baseUrl = '';
      this.globalData.gatewayDisplay = '';
      this.globalData.gatewayIp = '';
      this.globalData.gatewayPort = 8088;
      this.globalData.dataVersion += 1;
      wx.removeStorageSync('gatewayUrl');
      wx.removeStorageSync('gatewayIp');
      return { ok: true, baseUrl: '' };
    }

    const parsed = parseGateway(raw, port || 8088);
    if (!parsed.ok) return parsed;

    this.globalData.baseUrl = parsed.baseUrl;
    this.globalData.gatewayDisplay = parsed.display;
    this.globalData.gatewayIp = parsed.host;
    this.globalData.gatewayPort = parsed.port;
    this.globalData.demoMode = false;
    this.globalData.dataVersion += 1;

    wx.setStorageSync('gatewayUrl', parsed.baseUrl);
    wx.setStorageSync('gatewayIp', parsed.host);
    wx.setStorageSync('gatewayPort', parsed.port);
    try { wx.removeStorageSync('demoMode'); } catch (e) {}
    return parsed;
  },

  setWeightUnit(unit) {
    const next = unit === 'jin' ? 'jin' : 'kg';
    if (this.globalData.weightUnit === next) return next;
    this.globalData.weightUnit = next;
    wx.setStorageSync('weightUnit', next);
    return next;
  },

  toggleWeightUnit() {
    return this.setWeightUnit(this.globalData.weightUnit === 'jin' ? 'kg' : 'jin');
  },

  markDataDirty() {
    this.globalData.dataVersion += 1;
  }
});
