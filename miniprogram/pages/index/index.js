const api = require('../../utils/api');
const cache = require('../../utils/cache');
const metrics = require('../../utils/metrics');
const measurements = require('../../utils/measurements');

const POLL_MS = 8000;
const COMPARE_MODES = [
  { key: 'prev', label: '较上次', shortLabel: '上次' },
  { key: '7d', label: '较7天前', shortLabel: '7天' },
  { key: '30d', label: '较30天前', shortLabel: '30天' }
];

function sortAsc(items) {
  return (items || []).slice().sort((a, b) => {
    const byTime = String(a.measured_at).localeCompare(String(b.measured_at));
    return byTime || (Number(a.id) - Number(b.id));
  });
}

function findCompareAsc(records, cursor, mode) {
  if (!records || !records.length || cursor <= 0) return null;
  if (!mode || mode === 'prev') return records[cursor - 1] || null;
  const cur = records[cursor];
  const curTs = metrics.timestampMs(cur && cur.measured_at);
  if (isNaN(curTs)) return null;
  const DAY = 86400 * 1000;
  const targetDays = mode === '30d' ? 30 : 7;
  const minDays = mode === '30d' ? 18 : 4;
  const maxDays = mode === '30d' ? 45 : 14;
  const targetTs = curTs - targetDays * DAY;

  let best = null;
  let bestDelta = Infinity;
  for (let i = cursor - 1; i >= 0; i -= 1) {
    const ts = metrics.timestampMs(records[i].measured_at);
    if (isNaN(ts)) continue;
    const ageDays = (curTs - ts) / DAY;
    if (ageDays < minDays) continue;
    if (ageDays > maxDays) break;
    const delta = Math.abs(ts - targetTs);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = records[i];
    }
  }
  return best;
}

function compareLabelFor(mode) {
  const found = COMPARE_MODES.find((item) => item.key === mode);
  return found ? found.label : '较上次';
}

Page({
  data: {
    theme: 'dark',
    demoMode: false,
    hasGateway: false,
    gatewayDisplay: '',
    weightUnit: 'kg',
    compareMode: 'prev',
    compareModes: COMPARE_MODES,
    loading: true,
    refreshing: false,
    error: '',
    offlineCached: false,
    offlineCachedAt: '',
    deviceOnline: false,
    statusText: '',
    statusTone: '',
    latest: null,
    profile: {},
    view: null,
    records: [],
    cursor: 0,
    isLatest: true,
    canPrev: false,
    canNext: false,
    isEmpty: false,
    orbScanSeq: 1,
    dragX: 0,
    dragging: false,
    slideClass: '',
    dateAnimClass: '',
    deletingOutlier: false,
    sheetVisible: false,
    activeMetric: null,
    skeletons: [1, 2, 3, 4],
    /* Quick gateway setup sheet */
    gwSheetVisible: false,
    gwKeyboardHeight: 0,
    gwUrlInput: '',
    gwTokenInput: '',
    gwTesting: false,
    gwTestMsg: '',
    gwTestOk: false
  },

  onLoad() {
    this.loadedBaseUrl = '';
    this.loadedVersion = -1;
    this.pollTimer = null;
    this.pollBusy = false;
    this.animSeq = 0;
    this.lastDragX = 0;
  },

  syncTheme(theme) {
    const app = getApp();
    const resolved = theme || (app && app.getTheme ? app.getTheme() : 'dark');
    if (resolved !== this.data.theme) {
      this.setData({ theme: resolved });
    }
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ theme: resolved });
    }
  },

  onThemeToggled(e) {
    const next = (e && e.detail && e.detail.theme) || getApp().getTheme();
    this.syncTheme(next);
  },

  setTabBarHidden(hidden) {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ hidden: !!hidden });
    }
  },

  onShow() {
    const app = getApp();
    const theme = app && app.getTheme ? app.getTheme() : 'dark';
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({
        selected: 0,
        theme,
        hidden: !!(this.data.sheetVisible || this.data.gwSheetVisible)
      });
    }
    const unit = (app.globalData && app.globalData.weightUnit) || 'kg';
    const patch = { theme };
    if (unit !== this.data.weightUnit) patch.weightUnit = unit;
    this.setData(patch);

    if (app.globalData && app.globalData.demoMode) {
      this.loadDemo(false);
      this.stopPolling();
      return;
    }

    if (unit !== this.data.weightUnit && this.data.records.length) {
      this.rebuildView(this.data.cursor, unit);
    }
    this.load(this.data.records.length > 0 && !this.data.demoMode);
    this.startPolling();
  },

  onHide() {
    this.stopPolling();
    this.setTabBarHidden(false);
  },

  onUnload() {
    this.stopPolling();
  },

  onPullDownRefresh() {
    if (this.data.demoMode) {
      this.setData({ orbScanSeq: this.data.orbScanSeq + 1 });
      wx.stopPullDownRefresh();
      wx.showToast({ title: '演示数据已刷新', icon: 'none' });
      return;
    }
    this.load(true).then(() => wx.stopPullDownRefresh()).catch(() => wx.stopPullDownRefresh());
  },

  startDemoMode() {
    const app = getApp();
    if (app && app.enterDemoMode) app.enterDemoMode();
    this.stopPolling();
    this.loadDemo(true);
    wx.showToast({ title: '已开启演示模式', icon: 'none' });
  },

  exitDemoMode() {
    const app = getApp();
    if (app && app.exitDemoMode) app.exitDemoMode();
    this.setData({ demoMode: false, records: [], view: null, latest: null });
    wx.showToast({ title: '已退出演示模式', icon: 'none' });
    this.load(false);
    this.startPolling();
  },

  loadDemo(jumpLatest) {
    const app = getApp();
    const ds = app.getDemoState();
    const records = sortAsc(ds.records || []);
    const profile = ds.profile || {};
    const unitMode = (app.globalData && app.globalData.weightUnit) || 'kg';
    let cursor = Math.max(0, records.length - 1);
    if (!jumpLatest && this.data.demoMode && this.data.cursor >= 0 && this.data.cursor < records.length) {
      cursor = this.data.cursor;
    }
    const view = this.buildCurrentView(records, cursor, profile, unitMode, this.data.compareMode);
    this.setData({
      demoMode: true,
      hasGateway: !!(app.globalData && app.globalData.baseUrl),
      gatewayDisplay: (app.globalData && app.globalData.gatewayDisplay) || '',
      weightUnit: unitMode,
      latest: records[records.length - 1] || null,
      profile,
      records,
      cursor,
      isLatest: records.length ? cursor === records.length - 1 : true,
      canPrev: cursor > 0,
      canNext: cursor < records.length - 1,
      view,
      isEmpty: !records.length,
      offlineCached: false,
      error: '',
      loading: false,
      refreshing: false,
      statusText: '演示在线',
      statusTone: 'demo',
      orbScanSeq: this.data.orbScanSeq + 1
    });
  },

  simulateWeighIn() {
    if (!this.data.demoMode) return;
    const app = getApp();
    const rec = app.simulateDemoWeighIn();
    const ds = app.getDemoState();
    const records = sortAsc(ds.records || []);
    const cursor = records.length - 1;
    const unitMode = this.data.weightUnit;
    const view = this.buildCurrentView(records, cursor, ds.profile, unitMode, this.data.compareMode);
    this.animSeq = (this.animSeq || 0) + 1;
    const parity = this.animSeq % 2 ? 'a' : 'b';
    try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
    this.setData({
      latest: rec,
      profile: ds.profile,
      records,
      cursor,
      isLatest: true,
      canPrev: cursor > 0,
      canNext: false,
      view,
      slideClass: 'rec-enter-next-' + parity,
      dateAnimClass: 'rec-date-next-' + parity,
      orbScanSeq: this.data.orbScanSeq + 1
    });
    wx.showToast({ title: '收到模拟上秤：' + view.weightText + ' ' + view.weightUnitLabel, icon: 'none' });
  },

  startPolling() {
    this.stopPolling();
    const app = getApp();
    if (!app.globalData || !app.globalData.baseUrl || app.globalData.demoMode) return;
    this.pollTimer = setInterval(() => this.pollTick(), POLL_MS);
  },

  stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  },

  async pollTick() {
    if (this.pollBusy || this.data.loading || this.data.refreshing || this.data.gwSheetVisible || this.data.demoMode) return;
    const app = getApp();
    if (!app.globalData || !app.globalData.baseUrl) return;
    this.pollBusy = true;
    try {
      const res = await api.getLatest();
      const latest = res && res.latest;
      const device = (res && res.device) || {};
      const deviceOnline = !!device.online;

      const prevLatest = this.data.latest;
      const gotNewRecord = latest && (!prevLatest || latest.id !== prevLatest.id);
      const gotImpedanceUpgrade = latest && prevLatest && latest.id === prevLatest.id
        && Number(latest.impedance_ohm || 0) > 0 && Number(prevLatest.impedance_ohm || 0) <= 0;

      if (gotNewRecord || gotImpedanceUpgrade) {
        await this.load(true, true);
        if (gotNewRecord && prevLatest) {
          wx.vibrateShort({ type: 'light' });
          wx.showToast({ title: '收到新的测量记录', icon: 'none' });
        } else if (gotImpedanceUpgrade) {
          wx.showToast({ title: '体成分数据已补充完成', icon: 'none' });
        }
      } else if (deviceOnline !== this.data.deviceOnline || this.data.offlineCached || this.data.error) {
        this.setData({
          deviceOnline,
          offlineCached: false,
          error: '',
          statusText: deviceOnline ? '秤在线' : '网关已连接',
          statusTone: deviceOnline ? 'online' : 'connected'
        });
      }
    } catch (e) {
      // silent
    } finally {
      this.pollBusy = false;
    }
  },

  buildCurrentView(records, cursor, profile, unitMode, compareMode) {
    if (!records || !records.length) return null;
    const cur = records[cursor];
    const cmp = findCompareAsc(records, cursor, compareMode);
    return measurements.buildView(cur, cmp, profile, {
      unitMode,
      compareLabel: compareLabelFor(compareMode),
      recentRecords: records
    });
  },

  rebuildView(index, nextUnit, nextCompare) {
    const records = this.data.records;
    if (!records.length || index < 0 || index >= records.length) return;
    const unitMode = nextUnit || this.data.weightUnit;
    const compareMode = nextCompare || this.data.compareMode;
    const view = this.buildCurrentView(records, index, this.data.profile || {}, unitMode, compareMode);
    this.setData({
      cursor: index,
      weightUnit: unitMode,
      compareMode,
      isLatest: index === records.length - 1,
      canPrev: index > 0,
      canNext: index < records.length - 1,
      view
    });
  },

  async load(silent, forceJumpLatest) {
    const app = getApp();
    if (app.globalData && app.globalData.demoMode) {
      this.loadDemo(!!forceJumpLatest);
      return;
    }
    const baseUrl = (app.globalData && app.globalData.baseUrl) || '';
    const hasGateway = !!baseUrl;
    const gatewayDisplay = (app.globalData && app.globalData.gatewayDisplay) || '';
    const unitMode = (app.globalData && app.globalData.weightUnit) || 'kg';
    const gatewayChanged = baseUrl !== this.loadedBaseUrl || this.data.demoMode;

    if (gatewayChanged) {
      this.loadedBaseUrl = baseUrl;
      this.setData({
        demoMode: false,
        records: [],
        latest: null,
        view: null,
        cursor: 0,
        isLatest: true,
        canPrev: false,
        canNext: false,
        offlineCached: false,
        offlineCachedAt: '',
        sheetVisible: false,
        activeMetric: null
      });
      silent = false;
    }

    this.setData({
      demoMode: false,
      hasGateway,
      gatewayDisplay,
      weightUnit: unitMode,
      loading: !silent,
      refreshing: !!silent
    });

    if (!hasGateway) {
      this.stopPolling();
      this.setData({
        loading: false,
        refreshing: false,
        error: '',
        offlineCached: false,
        isEmpty: true,
        statusText: '未配置',
        statusTone: ''
      });
      return;
    }

    if (!silent) this.setData({ loading: true, error: '' });
    try {
      const results = await Promise.all([
        api.getLatest(),
        api.getRecords({ limit: 150 })
      ]);
      const res = results[0] || {};
      const recs = results[1] || {};
      const profile = res.profile || {};
      const device = res.device || {};
      const deviceOnline = !!device.online;

      let records = sortAsc(recs.items || []);
      if (res.latest && !records.some((record) => record.id === res.latest.id)) {
        records.push(res.latest);
        records = sortAsc(records);
      }

      cache.saveSnapshot(baseUrl, 'index', {
        latest: res.latest || null,
        profile,
        records: records.slice(-120)
      });

      const prevCount = this.data.records.length;
      const wasLatest = forceJumpLatest || this.data.isLatest || prevCount === 0;
      let cursor = Math.max(0, records.length - 1);
      if (!wasLatest && this.data.view && this.data.view.id) {
        const keepIdx = records.findIndex((r) => r.id === this.data.view.id);
        if (keepIdx >= 0) cursor = keepIdx;
      }

      const view = this.buildCurrentView(records, cursor, profile, unitMode, this.data.compareMode);
      this.loadedVersion = (app.globalData && app.globalData.dataVersion) || 0;

      this.setData({
        latest: res.latest || null,
        profile,
        records,
        cursor,
        isLatest: records.length ? cursor === records.length - 1 : true,
        canPrev: cursor > 0,
        canNext: cursor < records.length - 1,
        view,
        isEmpty: !records.length,
        deviceOnline,
        offlineCached: false,
        offlineCachedAt: '',
        statusText: deviceOnline ? '秤在线' : '网关已连接',
        statusTone: deviceOnline ? 'online' : 'connected',
        loading: false,
        refreshing: false,
        error: '',
        orbScanSeq: this.data.orbScanSeq + (forceJumpLatest ? 1 : 0)
      });
    } catch (err) {
      const msg = (err && err.message) || '暂时无法连接到本地网关';
      if (!this.data.records.length) {
        const snap = cache.loadSnapshot(baseUrl, 'index');
        if (snap && snap.data && Array.isArray(snap.data.records) && snap.data.records.length) {
          const cachedRecords = sortAsc(snap.data.records);
          const cachedProfile = snap.data.profile || {};
          const cursor = cachedRecords.length - 1;
          const view = this.buildCurrentView(cachedRecords, cursor, cachedProfile, unitMode, this.data.compareMode);
          this.setData({
            latest: snap.data.latest || cachedRecords[cursor],
            profile: cachedProfile,
            records: cachedRecords,
            cursor,
            isLatest: true,
            canPrev: cursor > 0,
            canNext: false,
            view,
            isEmpty: false,
            offlineCached: true,
            offlineCachedAt: snap.savedTimeText || '',
            statusText: '离线缓存',
            statusTone: 'offline',
            loading: false,
            refreshing: false,
            error: msg
          });
          return;
        }
      }
      this.setData({
        loading: false,
        refreshing: false,
        statusText: '连接异常',
        statusTone: 'offline',
        error: msg,
        isEmpty: !this.data.records.length
      });
    }
  },

  applyRecord(index, explicitDir) {
    const records = this.data.records;
    if (index < 0 || index >= records.length) return;
    const prevCursor = this.data.cursor;
    const dir = explicitDir || (index < prevCursor ? 'prev' : 'next');
    this.animSeq = (this.animSeq || 0) + 1;
    const parity = this.animSeq % 2 ? 'a' : 'b';
    this.lastDragX = 0;
    try { wx.vibrateShort({ type: 'light' }); } catch (e) {}

    this.setTabBarHidden(this.data.gwSheetVisible);
    const view = this.buildCurrentView(records, index, this.data.profile || {}, this.data.weightUnit, this.data.compareMode);
    this.setData({
      cursor: index,
      isLatest: index === records.length - 1,
      canPrev: index > 0,
      canNext: index < records.length - 1,
      view,
      dragX: 0,
      dragging: false,
      slideClass: 'rec-enter-' + dir + '-' + parity,
      dateAnimClass: 'rec-date-' + dir + '-' + parity,
      sheetVisible: false,
      activeMetric: null,
      orbScanSeq: this.data.orbScanSeq + 1
    });
  },

  prevRecord() {
    if (!this.data.canPrev) {
      wx.showToast({ title: '已是更早的一条', icon: 'none' });
      return;
    }
    this.applyRecord(this.data.cursor - 1, 'prev');
  },

  nextRecord() {
    if (!this.data.canNext) {
      wx.showToast({ title: '已是最新记录', icon: 'none' });
      return;
    }
    this.applyRecord(this.data.cursor + 1, 'next');
  },

  jumpLatest() {
    if (this.data.isLatest || !this.data.records.length) return;
    this.applyRecord(this.data.records.length - 1, 'next');
  },

  toggleUnit() {
    const app = getApp();
    const next = app.toggleWeightUnit ? app.toggleWeightUnit() : (this.data.weightUnit === 'jin' ? 'kg' : 'jin');
    try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
    this.rebuildView(this.data.cursor, next, this.data.compareMode);
    wx.showToast({ title: next === 'jin' ? '已切换为 斤' : '已切换为 公斤', icon: 'none' });
  },

  selectCompareMode(e) {
    const mode = e.currentTarget.dataset.mode;
    if (!mode || mode === this.data.compareMode) return;
    this.rebuildView(this.data.cursor, this.data.weightUnit, mode);
  },

  onOrbTap() {
    const map = this.data.view && this.data.view.metricMap;
    const metric = map && map.body_score;
    if (!metric) return;
    this.setTabBarHidden(true);
    this.setData({ activeMetric: metric, sheetVisible: true });
  },

  confirmDeleteOutlier() {
    const view = this.data.view;
    if (!view || !view.id || this.data.deletingOutlier) return;
    wx.showModal({
      title: '移除异常记录',
      content: '确认删除 ' + view.fullTime + '（' + view.weightText + ' ' + view.weightUnitLabel + '）这条测量记录吗？',
      confirmText: '确认删除',
      confirmColor: '#DC2626',
      success: (res) => {
        if (!res.confirm) return;
        if (this.data.demoMode) {
          getApp().deleteDemoRecord(view.id);
          wx.showToast({ title: '已从演示记录中移除', icon: 'success' });
          this.loadDemo(true);
          return;
        }
        this.setData({ deletingOutlier: true });
        api.deleteRecord(view.id).then(() => {
          getApp().markDataDirty();
          wx.showToast({ title: '已移除', icon: 'success' });
          this.setData({ deletingOutlier: false });
          this.load(false, true);
        }).catch((err) => {
          this.setData({ deletingOutlier: false });
          wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' });
        });
      }
    });
  },

  onTouchStart(e) {
    if (this.data.sheetVisible || this.data.gwSheetVisible || !this.data.view) return;
    const touch = e.touches && e.touches[0];
    if (!touch) return;
    this.touch = { x: touch.clientX, y: touch.clientY, locked: '' };
    this.lastDragX = 0;
  },

  onTouchMove(e) {
    if (!this.touch || this.touch.locked === 'y') return;
    const touch = e.touches && e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - this.touch.x;
    const dy = touch.clientY - this.touch.y;
    if (!this.touch.locked) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        this.touch.locked = 'y';
        return;
      }
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        this.touch.locked = 'x';
      } else {
        return;
      }
    }
    const allowed = dx > 0 ? this.data.canPrev : this.data.canNext;
    const rawOffset = allowed ? (dx * 0.42) : (dx * 0.14);
    const limit = allowed ? 58 : 20;
    const nextX = Math.round(Math.max(-limit, Math.min(limit, rawOffset)));
    if (Math.abs(nextX - this.lastDragX) >= 2) {
      this.lastDragX = nextX;
      this.setData({ dragX: nextX, dragging: true });
    }
  },

  onTouchEnd(e) {
    if (!this.touch) return;
    const info = this.touch;
    this.touch = null;
    const touch = e.changedTouches && e.changedTouches[0];
    if (!touch || info.locked === 'y') {
      if (this.data.dragging || this.data.dragX) {
        this.lastDragX = 0;
        this.setData({ dragX: 0, dragging: false });
      }
      return;
    }
    const dx = touch.clientX - info.x;
    const dy = touch.clientY - info.y;
    const isSwipe = info.locked === 'x'
      ? Math.abs(dx) >= 52
      : (Math.abs(dx) >= 64 && Math.abs(dx) >= Math.abs(dy) * 1.5);
    if (!isSwipe) {
      if (this.data.dragging || this.data.dragX) {
        this.lastDragX = 0;
        this.setData({ dragX: 0, dragging: false });
      }
      return;
    }
    if (dx < 0) {
      if (this.data.canNext) {
        this.applyRecord(this.data.cursor + 1, 'next');
      } else {
        this.lastDragX = 0;
        this.setData({ dragX: 0, dragging: false });
        wx.showToast({ title: '已是最新记录', icon: 'none' });
      }
    } else if (this.data.canPrev) {
      this.applyRecord(this.data.cursor - 1, 'prev');
    } else {
      this.lastDragX = 0;
      this.setData({ dragX: 0, dragging: false });
      wx.showToast({ title: '没有更早记录了', icon: 'none' });
    }
  },

  onTouchCancel() {
    this.touch = null;
    if (this.data.dragging || this.data.dragX) {
      this.lastDragX = 0;
      this.setData({ dragX: 0, dragging: false });
    }
  },

  openMetric(e) {
    const key = e.currentTarget.dataset.key;
    const map = this.data.view && this.data.view.metricMap;
    const metric = map && map[key];
    if (!metric) return;
    this.setTabBarHidden(true);
    this.setData({
      activeMetric: metric,
      sheetVisible: true
    });
  },

  closeMetric() {
    this.setData({ sheetVisible: false });
    this.setTabBarHidden(this.data.gwSheetVisible);
  },

  refresh() {
    if (this.data.demoMode) {
      this.setData({ orbScanSeq: this.data.orbScanSeq + 1 });
      wx.showToast({ title: '演示数据已刷新', icon: 'none' });
      return;
    }
    if (this.data.refreshing || this.data.loading) return;
    this.load(true).then(() => {
      if (!this.data.error && !this.data.offlineCached) {
        wx.showToast({ title: '数据已更新', icon: 'none' });
      } else if (this.data.offlineCached) {
        wx.showToast({ title: '仍无法连接网关', icon: 'none' });
      }
    }).catch(() => {});
  },

  openGatewaySheet() {
    const app = getApp();
    const g = app.globalData || {};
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
    this.setTabBarHidden(this.data.sheetVisible);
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
    this.setData({ gwTesting: true, gwTestMsg: '正在连接网关…', gwTestOk: false });
    api.checkHealth(parsed.baseUrl, this.data.gwTokenInput).then((res) => {
      const authNote = res.authRequired ? ' · 口令已验证' : '';
      this.setData({
        gwTesting: false,
        gwTestOk: true,
        gwTestMsg: '连接成功（v' + (res.version || '1.1') + ' · ' + res.latencyMs + 'ms' + authNote + '）'
      });
    }).catch((err) => {
      this.setData({
        gwTesting: false,
        gwTestOk: false,
        gwTestMsg: (err && err.message) || '连接失败，请确认网关地址与网络'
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
    this.setTabBarHidden(this.data.sheetVisible);
    wx.showToast({ title: '网关已保存', icon: 'success' });
    this.load(false);
    this.startPolling();
  },

  goProvision() {
    wx.navigateTo({ url: '/pages/provision/provision?bind=1' });
  },

  goProfile() {
    wx.navigateTo({ url: '/pages/profile/profile' });
  },

  goTrends() {
    wx.switchTab({ url: '/pages/history/history' });
  },

  noop() {}
});
