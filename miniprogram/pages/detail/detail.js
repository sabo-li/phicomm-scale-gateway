const api = require('../../utils/api');
const measurements = require('../../utils/measurements');

function sortAsc(items) {
  return (items || []).slice().sort((a, b) => {
    const byTime = String(a.measured_at).localeCompare(String(b.measured_at));
    return byTime || (Number(a.id) - Number(b.id));
  });
}

Page({
  data: {
    theme: 'dark',
    weightUnit: 'kg',
    loading: true,
    deleting: false,
    error: '',
    records: [],
    profile: {},
    cursor: 0,
    canPrev: false,
    canNext: false,
    view: null,
    orbScanSeq: 1,
    dragX: 0,
    dragging: false,
    slideClass: '',
    dateAnimClass: '',
    sheetVisible: false,
    activeMetric: null
  },

  async onLoad(query) {
    this.targetId = Number(query && query.id) || 0;
    this.animSeq = 0;
    this.lastDragX = 0;
    const app = getApp();
    this.setData({
      theme: app && app.getTheme ? app.getTheme() : 'dark',
      weightUnit: (app.globalData && app.globalData.weightUnit) || 'kg'
    });
    this.loadData();
  },

  syncTheme(theme) {
    const app = getApp();
    const resolved = theme || (app && app.getTheme ? app.getTheme() : 'dark');
    if (resolved !== this.data.theme) this.setData({ theme: resolved });
  },

  onShow() {
    const app = getApp();
    const theme = app && app.getTheme ? app.getTheme() : 'dark';
    const unit = (app.globalData && app.globalData.weightUnit) || 'kg';
    if (theme !== this.data.theme) this.setData({ theme });
    if (unit !== this.data.weightUnit) {
      this.setData({ weightUnit: unit });
      if (this.data.records.length) {
        this.applyCursor(this.data.cursor, unit);
      }
    }
  },

  async loadData() {
    const app = getApp();
    const unitMode = (app.globalData && app.globalData.weightUnit) || 'kg';
    this.setData({ loading: true, error: '', weightUnit: unitMode });

    if (app.globalData && app.globalData.demoMode) {
      const ds = app.getDemoState();
      const records = sortAsc(ds.records || []);
      const profile = ds.profile || {};
      if (!records.length) {
        this.setData({ records: [], profile, view: null, loading: false });
        return;
      }
      let cursor = records.findIndex((r) => r.id === this.targetId);
      if (cursor < 0) cursor = records.length - 1;
      const view = measurements.buildView(records[cursor], records[cursor - 1], profile, {
        unitMode,
        recentRecords: records
      });
      this.setData({
        records,
        profile,
        cursor,
        canPrev: cursor > 0,
        canNext: cursor < records.length - 1,
        view,
        loading: false,
        error: '',
        orbScanSeq: this.data.orbScanSeq + 1
      });
      return;
    }

    try {
      const results = await Promise.all([api.getAllRecords(), api.getProfile()]);
      const records = sortAsc(results[0] || []);
      const profile = (results[1] && results[1].profile) || {};
      if (!records.length) {
        this.setData({ records: [], profile, view: null, loading: false });
        return;
      }
      let cursor = records.findIndex((r) => r.id === this.targetId);
      if (cursor < 0) cursor = records.length - 1;
      const view = measurements.buildView(records[cursor], records[cursor - 1], profile, {
        unitMode,
        recentRecords: records
      });
      this.setData({
        records,
        profile,
        cursor,
        canPrev: cursor > 0,
        canNext: cursor < records.length - 1,
        view,
        loading: false,
        error: '',
        orbScanSeq: this.data.orbScanSeq + 1
      });
    } catch (err) {
      this.setData({ loading: false, error: (err && err.message) || '加载详情失败' });
    }
  },

  applyCursor(index, overrideUnit, explicitDir) {
    const records = this.data.records;
    if (index < 0 || index >= records.length) return;
    const prevCursor = this.data.cursor;
    const unitMode = overrideUnit || this.data.weightUnit;
    const view = measurements.buildView(records[index], records[index - 1], this.data.profile, {
      unitMode,
      recentRecords: records
    });
    const patch = {
      cursor: index,
      weightUnit: unitMode,
      canPrev: index > 0,
      canNext: index < records.length - 1,
      view,
      dragX: 0,
      dragging: false,
      sheetVisible: false,
      activeMetric: null,
      orbScanSeq: this.data.orbScanSeq + 1
    };
    if (explicitDir || index !== prevCursor) {
      const dir = explicitDir || (index < prevCursor ? 'prev' : 'next');
      this.animSeq = (this.animSeq || 0) + 1;
      const parity = this.animSeq % 2 ? 'a' : 'b';
      patch.slideClass = 'rec-enter-' + dir + '-' + parity;
      patch.dateAnimClass = 'rec-date-' + dir + '-' + parity;
      try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
    }
    this.lastDragX = 0;
    this.setData(patch);
  },

  toggleUnit() {
    const app = getApp();
    const next = app.toggleWeightUnit ? app.toggleWeightUnit() : (this.data.weightUnit === 'jin' ? 'kg' : 'jin');
    try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
    this.applyCursor(this.data.cursor, next);
    wx.showToast({ title: next === 'jin' ? '已切换为 斤' : '已切换为 公斤', icon: 'none' });
  },

  onOrbTap() {
    const map = this.data.view && this.data.view.metricMap;
    const metric = map && map.body_score;
    if (!metric) return;
    this.setData({ activeMetric: metric, sheetVisible: true });
  },

  prevRecord() {
    if (!this.data.canPrev) {
      wx.showToast({ title: '已是更早的一条', icon: 'none' });
      return;
    }
    this.applyCursor(this.data.cursor - 1, null, 'prev');
  },

  nextRecord() {
    if (!this.data.canNext) {
      wx.showToast({ title: '已是最新一条', icon: 'none' });
      return;
    }
    this.applyCursor(this.data.cursor + 1, null, 'next');
  },

  onTouchStart(e) {
    if (this.data.sheetVisible || !this.data.view) return;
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
        this.applyCursor(this.data.cursor + 1, null, 'next');
      } else {
        this.lastDragX = 0;
        this.setData({ dragX: 0, dragging: false });
        wx.showToast({ title: '已是最新一条', icon: 'none' });
      }
    } else if (this.data.canPrev) {
      this.applyCursor(this.data.cursor - 1, null, 'prev');
    } else {
      this.lastDragX = 0;
      this.setData({ dragX: 0, dragging: false });
      wx.showToast({ title: '已是更早的一条', icon: 'none' });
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
    this.setData({ activeMetric: metric, sheetVisible: true });
  },

  closeMetric() {
    this.setData({ sheetVisible: false });
  },

  confirmDelete() {
    const view = this.data.view;
    if (!view || !view.id || this.data.deleting) return;
    wx.showModal({
      title: '删除此条测量记录',
      content: '将永久删除 ' + view.fullTime + '（' + view.weightText + ' ' + view.weightUnitLabel + '）的记录，删除后无法恢复。',
      confirmText: '确认删除',
      confirmColor: '#DC2626',
      success: (res) => {
        if (!res.confirm) return;
        this.deleteCurrent(view.id);
      }
    });
  },

  deleteCurrent(id) {
    const app = getApp();
    if (app.globalData && app.globalData.demoMode) {
      const nextRecords = sortAsc(app.deleteDemoRecord(id));
      wx.showToast({ title: '已从演示记录中移除', icon: 'success' });
      if (!nextRecords.length) {
        setTimeout(() => wx.navigateBack({ delta: 1 }), 400);
        return;
      }
      const nextCursor = Math.min(this.data.cursor, nextRecords.length - 1);
      const nextView = measurements.buildView(
        nextRecords[nextCursor],
        nextRecords[nextCursor - 1],
        this.data.profile,
        { unitMode: this.data.weightUnit, recentRecords: nextRecords }
      );
      this.setData({
        records: nextRecords,
        cursor: nextCursor,
        canPrev: nextCursor > 0,
        canNext: nextCursor < nextRecords.length - 1,
        view: nextView
      });
      return;
    }

    this.setData({ deleting: true });
    api.deleteRecord(id).then(() => {
      if (typeof getApp === 'function' && getApp().markDataDirty) {
        getApp().markDataDirty();
      }
      const nextRecords = this.data.records.filter((r) => r.id !== id);
      wx.showToast({ title: '已删除', icon: 'success' });
      if (!nextRecords.length) {
        setTimeout(() => wx.navigateBack({ delta: 1 }), 400);
        return;
      }
      const nextCursor = Math.min(this.data.cursor, nextRecords.length - 1);
      const nextView = measurements.buildView(
        nextRecords[nextCursor],
        nextRecords[nextCursor - 1],
        this.data.profile,
        { unitMode: this.data.weightUnit, recentRecords: nextRecords }
      );
      this.setData({
        deleting: false,
        records: nextRecords,
        cursor: nextCursor,
        canPrev: nextCursor > 0,
        canNext: nextCursor < nextRecords.length - 1,
        view: nextView
      });
    }).catch((err) => {
      this.setData({ deleting: false });
      wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' });
    });
  }
});
