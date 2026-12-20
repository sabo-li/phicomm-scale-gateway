const api = require('../../utils/api');
const cache = require('../../utils/cache');
const metrics = require('../../utils/metrics');
const measurements = require('../../utils/measurements');

const SCREEN_POINTS = 14;
const INITIAL_BATCH = SCREEN_POINTS * 2;
const OLDER_BATCH = SCREEN_POINTS * 2;
const LIST_STEP = 24;

function baseSeriesFor(theme) {
  const isLight = theme === 'light';
  return [
    {
      key: 'weight_kg',
      label: '体重',
      unit: '公斤',
      digits: 2,
      color: isLight ? '#0284C7' : '#22D3EE',
      areaTop: isLight ? 'rgba(2, 132, 199, 0.22)' : 'rgba(34, 211, 238, 0.28)',
      areaBottom: 'rgba(34, 211, 238, 0.0)',
      dash: [],
      lineStyle: 'solid'
    },
    {
      key: 'bmi',
      label: 'BMI',
      unit: '',
      digits: 1,
      color: isLight ? '#D97706' : '#FBBF24',
      areaTop: isLight ? 'rgba(217, 119, 6, 0.20)' : 'rgba(251, 191, 36, 0.24)',
      areaBottom: 'rgba(251, 191, 36, 0.0)',
      dash: [],
      lineStyle: 'solid'
    },
    {
      key: 'body_fat_percent',
      label: '体脂率',
      unit: '%',
      digits: 1,
      color: isLight ? '#D97706' : '#F59E0B',
      areaTop: isLight ? 'rgba(217, 119, 6, 0.20)' : 'rgba(245, 158, 11, 0.24)',
      areaBottom: 'rgba(245, 158, 11, 0.0)',
      dash: [5, 3],
      lineStyle: 'dashed'
    },
    {
      key: 'muscle_kg',
      label: '肌肉量',
      unit: '公斤',
      digits: 1,
      color: isLight ? '#059669' : '#34D399',
      areaTop: isLight ? 'rgba(5, 150, 105, 0.20)' : 'rgba(52, 211, 153, 0.24)',
      areaBottom: 'rgba(52, 211, 153, 0.0)',
      dash: [5, 3],
      lineStyle: 'dashed'
    },
    {
      key: 'visceral_level',
      label: '内脏脂肪',
      unit: '级',
      digits: 1,
      color: isLight ? '#7C3AED' : '#A78BFA',
      areaTop: isLight ? 'rgba(124, 58, 237, 0.18)' : 'rgba(167, 139, 250, 0.22)',
      areaBottom: 'rgba(167, 139, 250, 0.0)',
      dash: [2, 3],
      lineStyle: 'dotted'
    }
  ];
}

const METRIC_TABS = [
  { key: 'weight_kg', label: '体重', color: '#22D3EE' },
  { key: 'bmi', label: 'BMI', color: '#FBBF24' },
  { key: 'body_fat_percent', label: '体脂率', color: '#F59E0B' },
  { key: 'muscle_kg', label: '肌肉量', color: '#34D399' },
  { key: 'visceral_level', label: '内脏脂肪', color: '#A78BFA' },
  { key: 'all', label: '综合对比', color: '#94A3B8' }
];

const HISTORY_FILTERS = [
  { key: 'all', label: '全部记录' },
  { key: 'bia', label: '含体脂' },
  { key: 'weight', label: '仅测体重' }
];

function seriesListFor(unitMode, theme) {
  return baseSeriesFor(theme).map((s) => Object.assign({}, s, {
    unit: metrics.displayUnit(s.key, unitMode),
    digits: metrics.digitsFor(s.key, unitMode)
  }));
}

function sortAsc(items) {
  return (items || []).slice().sort((a, b) => {
    const byTime = String(a.measured_at).localeCompare(String(b.measured_at));
    return byTime || (Number(a.id) - Number(b.id));
  });
}

function monthTitleOf(measuredAt) {
  const dt = metrics.parsedDate(measuredAt);
  if (!dt) return '历史记录';
  return dt.getFullYear() + ' 年 ' + (dt.getMonth() + 1) + ' 月';
}

function toChartPoints(ascRecords, unitMode) {
  const wf = metrics.unitFactor('weight_kg', unitMode);
  return (ascRecords || []).map((rec) => {
    const dt = metrics.parsedDate(rec.measured_at);
    const pad = (n) => (n < 10 ? '0' + n : String(n));
    const shortDate = dt ? (pad(dt.getMonth() + 1) + '-' + pad(dt.getDate())) : '--';
    const shortTime = dt ? (pad(dt.getHours()) + ':' + pad(dt.getMinutes())) : '--';
    const w = metrics.numberValue(rec, 'weight_kg');
    const m = rec.metrics || {};
    const zeroOhm = !(Number(rec.impedance_ohm || 0) > 0) && m.has_body_fat === false;
    return {
      id: rec.id,
      ts: dt ? dt.getTime() : 0,
      shortDate,
      shortTime,
      zeroOhm,
      dateText: metrics.dateText(rec.measured_at),
      fullTime: metrics.fullTime(rec.measured_at),
      values: {
        weight_kg: w !== null ? w * wf : null,
        bmi: metrics.numberValue(rec, 'bmi'),
        body_fat_percent: metrics.numberValue(rec, 'body_fat_percent'),
        muscle_kg: metrics.numberValue(rec, 'muscle_kg'),
        visceral_level: metrics.numberValue(rec, 'visceral_level')
      }
    };
  });
}

function buildMonthGroups(ascRecords, visibleCount, unitMode, filterKey) {
  const weightUnitLabel = metrics.displayUnit('weight_kg', unitMode);
  const filtered = [];
  for (let i = ascRecords.length - 1; i >= 0; i -= 1) {
    const rec = ascRecords[i];
    const m = rec.metrics || {};
    const hasFat = m.has_body_fat !== false && metrics.isNumber(m.body_fat_percent);
    if (filterKey === 'bia' && !hasFat) continue;
    if (filterKey === 'weight' && hasFat) continue;
    filtered.push({ rec, prev: i > 0 ? ascRecords[i - 1] : null, hasFat });
  }

  const sliced = filtered.slice(0, visibleCount);
  const groups = [];
  const byMonth = {};
  sliced.forEach(({ rec, prev, hasFat }) => {
    const m = rec.metrics || {};
    const wt = metrics.weightTrend(rec, prev, { unitMode });
    const hasScore = metrics.isNumber(m.body_score);
    let scoreTone = 'neutral';
    if (hasScore) {
      const sc = Number(m.body_score);
      if (sc >= 85) scoreTone = 'good';
      else if (sc >= 75) scoreTone = 'normal';
      else if (sc >= 60) scoreTone = 'high';
      else scoreTone = 'alert';
    }
    const mk = monthTitleOf(rec.measured_at);
    if (!byMonth[mk]) {
      byMonth[mk] = { title: mk, items: [] };
      groups.push(byMonth[mk]);
    }
    byMonth[mk].items.push({
      id: rec.id,
      dateText: metrics.dateText(rec.measured_at),
      clockText: metrics.clockText(rec.measured_at),
      weightText: metrics.formatValue(metrics.FIELD_MAP.weight_kg, rec.weight_kg, unitMode),
      weightUnitLabel,
      deltaText: wt && wt.shortText !== '--' ? (wt.arrow + ' ' + wt.shortText) : '',
      deltaTone: wt ? wt.tone : 'flat',
      hasFat,
      fatText: hasFat ? (Number(m.body_fat_percent).toFixed(1) + '%') : '仅测体重',
      bmiText: metrics.isNumber(m.bmi) ? ('BMI ' + Number(m.bmi).toFixed(1)) : '',
      hasScore,
      scoreText: hasScore ? (Math.round(Number(m.body_score)) + '分') : '',
      scoreTone
    });
  });

  return {
    groups,
    filteredTotal: filtered.length,
    hasMoreLocal: filtered.length > visibleCount
  };
}

function buildReference(metricKey, records, profile, unitMode) {
  if (metricKey === 'bmi') {
    return { min: 18.5, max: 23.9, label: 'WS/T 428 标准 18.5–23.9' };
  }
  if (metricKey === 'body_fat_percent') {
    const male = !profile || profile.sex !== 'female';
    return male
      ? { min: 10, max: 20, label: '标准 10–20%' }
      : { min: 20, max: 30, label: '标准 20–30%' };
  }
  if (metricKey === 'visceral_level') {
    return { line: 9.0, label: '标准 ≤ 9 级', color: 'rgba(52, 211, 153, 0.72)' };
  }
  if (metricKey === 'weight_kg') {
    const factor = metrics.unitFactor('weight_kg', unitMode);
    const u = metrics.displayUnit('weight_kg', unitMode);
    let ideal = null;
    if (records && records.length) {
      ideal = metrics.numberValue(records[records.length - 1], 'ideal_weight_kg');
    }
    if (ideal === null) {
      ideal = measurements.computeIdealWeightKg(profile);
    }
    if (ideal !== null) {
      const val = ideal * factor;
      return { line: val, label: '理想体重 ' + val.toFixed(1) + ' ' + u, color: 'rgba(52, 211, 153, 0.72)' };
    }
  }
  return null;
}

Page({
  data: {
    theme: 'dark',
    demoMode: false,
    hasGateway: false,
    loading: true,
    error: '',
    offlineCached: false,
    offlineCachedAt: '',
    weightUnit: 'kg',
    metricTabs: METRIC_TABS,
    activeMetric: 'weight_kg',
    activeMetricLabel: '体重',
    activeMetricUnit: '公斤',
    chartMode: 'single',
    chartPoints: [],
    chartSeries: baseSeriesFor('light').slice(0, 1),
    dualSeries: null,
    chartReference: null,
    idealStatText: '',
    initialCount: SCREEN_POINTS,
    visibleRangeText: '',
    isAtLatest: true,
    stats: { latest: '--', min: '--', max: '--', avg: '--', count: 0 },
    multiEnabled: {
      weight_kg: true,
      bmi: true,
      body_fat_percent: true,
      muscle_kg: true,
      visceral_level: true
    },
    legendItems: baseSeriesFor('dark').map((s) => Object.assign({}, s, { enabled: true })),
    inspectInfo: null,
    totalCount: 0,
    recordCount: 0,
    historyFilters: HISTORY_FILTERS,
    historyFilter: 'all',
    filteredCount: 0,
    monthGroups: [],
    listLimit: LIST_STEP,
    hasMoreLocal: false,
    hasMoreRemote: false,
    loadingOlder: false
  },

  onLoad() {
    this.records = [];
    this.profile = {};
    this.loadedCount = 0;
    this.total = 0;
    this.hasMore = false;
    this.loadingOlder = false;
    this.loadingLatest = false;
    this.lastLatestCheck = 0;
    this.loadedBaseUrl = '';
    this.dataVersion = -1;
    this.unitMode = 'kg';
    this.visibleWindow = { startIndex: 0, endIndex: 0 };
  },

  syncTheme(theme) {
    const app = getApp();
    const resolved = theme || (app && app.getTheme ? app.getTheme() : 'dark');
    if (resolved !== this.data.theme) {
      this.setData({ theme: resolved }, () => {
        if (this.records.length) this.applyChartConfig(null, false);
      });
    }
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ theme: resolved });
    }
  },

  onThemeToggled(e) {
    const next = (e && e.detail && e.detail.theme) || getApp().getTheme();
    this.syncTheme(next);
  },

  onShow() {
    const app = getApp();
    const theme = app && app.getTheme ? app.getTheme() : 'dark';
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1, hidden: false, theme });
    }
    const baseUrl = (app.globalData && app.globalData.baseUrl) || '';
    const hasGateway = !!baseUrl;
    const demoMode = !!(app.globalData && app.globalData.demoMode);
    const version = (app.globalData && app.globalData.dataVersion) || 0;
    const unitMode = (app.globalData && app.globalData.weightUnit) || 'kg';

    if (theme !== this.data.theme) {
      this.setData({ theme });
    }

    if (demoMode) {
      const unitChanged = unitMode !== this.unitMode;
      this.unitMode = unitMode;
      const needReload = !this.data.demoMode || !this.records.length || version !== this.dataVersion;
      if (needReload || unitChanged) {
        this.loadDemo(unitMode, version);
      }
      return;
    }

    if (!hasGateway) {
      this.records = [];
      this.loadedBaseUrl = '';
      this.setData({
        demoMode: false,
        hasGateway: false,
        loading: false,
        error: '',
        offlineCached: false,
        recordCount: 0,
        chartPoints: [],
        monthGroups: [],
        filteredCount: 0,
        inspectInfo: null
      });
      return;
    }

    const unitChanged = unitMode !== this.unitMode;
    this.unitMode = unitMode;
    const needReload = this.data.demoMode
      || !this.records.length
      || !this.data.hasGateway
      || baseUrl !== this.loadedBaseUrl
      || version !== this.dataVersion;
    if (needReload) {
      if (unitChanged && this.records.length && baseUrl === this.loadedBaseUrl && !this.data.demoMode) {
        this.applyChartConfig(toChartPoints(this.records, unitMode), true);
      }
      this.loadInitial();
    } else if (unitChanged) {
      this.applyChartConfig(toChartPoints(this.records, unitMode), true);
      if (this.data.inspectInfo) {
        this.refreshInspectCard(this.data.inspectInfo.index);
      }
    } else {
      this.checkLatest();
    }
  },

  startDemoMode() {
    const app = getApp();
    if (app && app.enterDemoMode) app.enterDemoMode();
    const version = (app.globalData && app.globalData.dataVersion) || 0;
    this.loadDemo(this.unitMode || 'kg', version);
    wx.showToast({ title: '已开启演示模式', icon: 'none' });
  },

  loadDemo(unitMode, version) {
    const app = getApp();
    const ds = app.getDemoState();
    this.records = sortAsc(ds.records || []);
    this.profile = ds.profile || {};
    this.loadedCount = this.records.length;
    this.total = this.records.length;
    this.hasMore = false;
    this.dataVersion = version;
    const chartPoints = toChartPoints(this.records, unitMode);
    const endIndex = Math.max(0, this.records.length - 1);
    const startIndex = Math.max(0, endIndex - SCREEN_POINTS + 1);
    this.visibleWindow = { startIndex, endIndex };
    this.setData({
      demoMode: true,
      hasGateway: !!(app.globalData && app.globalData.baseUrl),
      offlineCached: false,
      offlineCachedAt: '',
      isAtLatest: true,
      inspectInfo: null
    });
    this.applyChartConfig(chartPoints, true);
  },

  onPullDownRefresh() {
    if (this.data.demoMode) {
      const app = getApp();
      this.loadDemo(this.unitMode, (app.globalData && app.globalData.dataVersion) || 0);
      wx.stopPullDownRefresh();
      return;
    }
    this.loadInitial().then(() => wx.stopPullDownRefresh()).catch(() => wx.stopPullDownRefresh());
  },

  getChartComp() {
    return this.selectComponent('#trend-chart');
  },

  async loadInitial() {
    const app = getApp();
    if (app.globalData && app.globalData.demoMode) {
      this.loadDemo(this.unitMode, app.globalData.dataVersion || 0);
      return;
    }
    const baseUrl = (app.globalData && app.globalData.baseUrl) || '';
    const unitMode = (app.globalData && app.globalData.weightUnit) || 'kg';
    this.unitMode = unitMode;
    if (!baseUrl) {
      this.records = [];
      this.setData({ demoMode: false, hasGateway: false, loading: false, error: '', recordCount: 0, chartPoints: [], monthGroups: [] });
      return;
    }
    if (baseUrl !== this.loadedBaseUrl || this.data.demoMode) {
      this.records = [];
      this.setData({ demoMode: false, recordCount: 0, chartPoints: [], monthGroups: [], inspectInfo: null, offlineCached: false });
    }
    this.loadedBaseUrl = baseUrl;
    this.dataVersion = (app.globalData && app.globalData.dataVersion) || 0;
    this.setData({ demoMode: false, hasGateway: true, loading: !this.records.length, error: '', weightUnit: unitMode, inspectInfo: null });

    try {
      const results = await Promise.all([
        api.getRecords({ limit: INITIAL_BATCH }),
        api.getProfile().catch(() => ({}))
      ]);
      const res = results[0] || {};
      const profRes = results[1] || {};
      this.profile = (profRes && profRes.profile) || {};

      const items = res.items || [];
      this.records = sortAsc(items);
      this.loadedCount = items.length;
      this.total = Number(res.total) || items.length;
      this.hasMore = this.loadedCount < this.total;

      cache.saveSnapshot(baseUrl, 'history', {
        items: this.records.slice(-60),
        total: this.total,
        profile: this.profile
      });

      const chartPoints = toChartPoints(this.records, unitMode);
      const endIndex = Math.max(0, this.records.length - 1);
      const startIndex = Math.max(0, endIndex - SCREEN_POINTS + 1);
      this.visibleWindow = { startIndex, endIndex };

      this.setData({ offlineCached: false, offlineCachedAt: '', isAtLatest: true });
      this.applyChartConfig(chartPoints, true);
    } catch (err) {
      const msg = (err && err.message) || '加载趋势数据失败';
      if (!this.records.length) {
        const snap = cache.loadSnapshot(baseUrl, 'history');
        if (snap && snap.data && Array.isArray(snap.data.items) && snap.data.items.length) {
          this.records = sortAsc(snap.data.items);
          this.profile = snap.data.profile || {};
          this.loadedCount = this.records.length;
          this.total = Number(snap.data.total) || this.records.length;
          this.hasMore = false;
          const chartPoints = toChartPoints(this.records, unitMode);
          const endIndex = Math.max(0, this.records.length - 1);
          this.visibleWindow = { startIndex: Math.max(0, endIndex - SCREEN_POINTS + 1), endIndex };
          this.setData({ offlineCached: true, offlineCachedAt: snap.savedTimeText || '', isAtLatest: true });
          this.applyChartConfig(chartPoints, true);
          return;
        }
      }
      this.setData({ loading: false, error: msg });
    }
  },

  resolveActiveSeries(metricKey, enabledMap, unitMode, theme) {
    const list = seriesListFor(unitMode, theme);
    if (metricKey === 'all') {
      const filtered = list.filter((s) => enabledMap[s.key] !== false);
      return filtered.length ? filtered : [list[0]];
    }
    const found = list.find((s) => s.key === metricKey);
    return [found || list[0]];
  },

  applyChartConfig(chartPoints, refreshList) {
    const unitMode = this.unitMode || 'kg';
    const theme = this.data.theme || 'dark';
    const metricKey = this.data.activeMetric;
    const isAll = metricKey === 'all';
    const enabledMap = this.data.multiEnabled;
    const chartSeries = this.resolveActiveSeries(metricKey, enabledMap, unitMode, theme);
    const dualSeries = null;
    const statKey = isAll ? chartSeries[0].key : metricKey;
    const field = metrics.FIELD_MAP[statKey] || metrics.FIELD_MAP.weight_kg;
    const chartReference = isAll ? null : buildReference(metricKey, this.records, this.profile, unitMode);
    const idealStatText = (metricKey === 'weight_kg' && chartReference && typeof chartReference.line === 'number')
      ? (chartReference.line.toFixed(1) + ' ' + metrics.displayUnit(field, unitMode))
      : '';
    const legendItems = seriesListFor(unitMode, theme).map((s) => Object.assign({}, s, { enabled: enabledMap[s.key] !== false }));

    const i0 = Math.max(0, Math.min(this.visibleWindow.startIndex, Math.max(0, this.records.length - 1)));
    const i1 = Math.max(i0, Math.min(this.visibleWindow.endIndex, Math.max(0, this.records.length - 1)));
    const slice = this.records.length ? this.records.slice(i0, i1 + 1) : [];
    const stats = metrics.summaryStats(slice, statKey, unitMode);

    const patch = {
      loading: false,
      error: '',
      weightUnit: unitMode,
      chartMode: isAll ? 'multi' : 'single',
      chartSeries,
      dualSeries,
      chartReference,
      idealStatText,
      legendItems,
      activeMetricLabel: isAll ? ('多指标 · ' + field.label) : field.label,
      activeMetricUnit: metrics.displayUnit(field, unitMode),
      stats,
      totalCount: this.total,
      recordCount: this.records.length,
      hasMoreRemote: this.hasMore
    };
    if (chartPoints) {
      patch.chartPoints = chartPoints;
    }
    if (refreshList) {
      const listLimit = this.data.listLimit || LIST_STEP;
      const res = buildMonthGroups(this.records, listLimit, unitMode, this.data.historyFilter);
      patch.monthGroups = res.groups;
      patch.filteredCount = res.filteredTotal;
      patch.hasMoreLocal = res.hasMoreLocal || this.hasMore;
    }

    this.setData(patch);
  },

  selectMetric(e) {
    const key = e.currentTarget.dataset.key;
    if (!key || key === this.data.activeMetric) return;
    this.setData({ activeMetric: key, inspectInfo: null }, () => {
      const comp = this.getChartComp();
      if (comp && comp.clearInspect) comp.clearInspect(false);
      this.applyChartConfig(null, false);
    });
  },

  selectHistoryFilter(e) {
    const key = e.currentTarget.dataset.filter;
    if (!key || key === this.data.historyFilter) return;
    const res = buildMonthGroups(this.records, this.data.listLimit || LIST_STEP, this.unitMode, key);
    this.setData({
      historyFilter: key,
      monthGroups: res.groups,
      filteredCount: res.filteredTotal,
      hasMoreLocal: res.hasMoreLocal || this.hasMore
    });
  },

  toggleLegendSeries(e) {
    const key = e.currentTarget.dataset.key;
    if (!key) return;
    const nextMap = Object.assign({}, this.data.multiEnabled);
    const currentlyOn = nextMap[key] !== false;
    const allSeries = baseSeriesFor(this.data.theme);
    const onCount = allSeries.filter((s) => nextMap[s.key] !== false).length;
    if (currentlyOn && onCount <= 1) {
      wx.showToast({ title: '至少保留一项指标', icon: 'none' });
      return;
    }
    nextMap[key] = !currentlyOn;
    this.setData({ multiEnabled: nextMap }, () => {
      this.applyChartConfig(null, false);
      if (this.data.inspectInfo) {
        this.refreshInspectCard(this.data.inspectInfo.index);
      }
    });
  },

  zoomIn() {
    const comp = this.getChartComp();
    if (comp && comp.zoomBy) comp.zoomBy(1.45);
  },

  zoomOut() {
    const comp = this.getChartComp();
    if (comp && comp.zoomBy) comp.zoomBy(1 / 1.45);
  },

  jumpLatest() {
    const comp = this.getChartComp();
    if (comp && comp.jumpLatest) comp.jumpLatest();
  },

  onChartRangeChange(e) {
    const d = e.detail || {};
    const i0 = Number(d.startIndex) || 0;
    const i1 = Number(d.endIndex) || 0;
    this.visibleWindow = { startIndex: i0, endIndex: i1 };
    const isAll = this.data.activeMetric === 'all';
    const statKey = isAll ? (this.data.chartSeries[0] ? this.data.chartSeries[0].key : 'weight_kg') : this.data.activeMetric;
    const slice = this.records.length ? this.records.slice(i0, i1 + 1) : [];
    const stats = metrics.summaryStats(slice, statKey, this.unitMode);
    const rangeText = d.startLabel && d.endLabel
      ? (d.startLabel === d.endLabel ? d.startLabel : (d.startLabel + ' 至 ' + d.endLabel))
      : '';
    this.setData({
      stats,
      visibleRangeText: rangeText,
      isAtLatest: d.isAtLatest !== false
    });
  },

  onChartInspect(e) {
    const idx = e.detail && typeof e.detail.index === 'number' ? e.detail.index : -1;
    if (idx < 0 || idx >= this.records.length) {
      if (this.data.inspectInfo) this.setData({ inspectInfo: null });
      return;
    }
    this.refreshInspectCard(idx);
  },

  refreshInspectCard(idx) {
    const rec = this.records[idx];
    if (!rec) return;
    const unitMode = this.unitMode || 'kg';
    const prev = idx > 0 ? this.records[idx - 1] : null;
    const isAll = this.data.activeMetric === 'all';
    const activeSeries = this.data.chartSeries || seriesListFor(unitMode, this.data.theme).slice(0, 1);

    if (!isAll) {
      const s = activeSeries[0];
      const field = metrics.FIELD_MAP[s.key];
      const raw = metrics.numberValue(rec, s.key);
      const val = raw !== null ? metrics.convertNumber(raw, field, unitMode) : null;
      const trend = metrics.trendFor(rec, prev, field, { unitMode });
      const bmiNum = metrics.numberValue(rec, 'bmi');
      const fatNum = metrics.numberValue(rec, 'body_fat_percent');
      const hasFat = rec.metrics && rec.metrics.has_body_fat !== false && fatNum !== null;
      this.setData({
        inspectInfo: {
          index: idx,
          id: rec.id,
          isMulti: false,
          timeText: metrics.dateText(rec.measured_at) + ' ' + metrics.clockText(rec.measured_at),
          label: s.label,
          color: s.color,
          valueText: val === null ? '--' : val.toFixed(s.digits),
          unit: s.unit,
          bmiBadge: '',
          fatBadge: hasFat ? ('体脂 ' + fatNum.toFixed(1) + '%') : '仅测体重',
          deltaText: trend && trend.text ? (trend.arrow + ' ' + trend.text) : '',
          deltaTone: trend ? trend.tone : 'flat',
          items: []
        }
      });
    } else {
      const items = activeSeries.map((s) => {
        const raw = metrics.numberValue(rec, s.key);
        const v = raw !== null ? metrics.convertNumber(raw, s.key, unitMode) : null;
        return {
          key: s.key,
          label: s.label,
          color: s.color,
          valueText: v === null ? '--' : (v.toFixed(s.digits) + (s.unit ? s.unit : ''))
        };
      });
      this.setData({
        inspectInfo: {
          index: idx,
          id: rec.id,
          isMulti: true,
          timeText: metrics.dateText(rec.measured_at) + ' ' + metrics.clockText(rec.measured_at),
          items
        }
      });
    }
  },

  closeInspect() {
    const comp = this.getChartComp();
    if (comp && comp.clearInspect) comp.clearInspect(false);
    this.setData({ inspectInfo: null });
  },

  openInspectDetail() {
    const id = this.data.inspectInfo && this.data.inspectInfo.id;
    if (!id) return;
    wx.navigateTo({ url: '/pages/detail/detail?id=' + id });
  },

  async onNeedOlder() {
    if (this.data.demoMode || this.loadingOlder || !this.hasMore) return;
    this.loadingOlder = true;
    this.setData({ loadingOlder: true });
    try {
      const res = await api.getRecords({ limit: OLDER_BATCH, offset: this.loadedCount });
      const items = (res && res.items) || [];
      if (items.length) {
        const existingIds = new Set(this.records.map((r) => r.id));
        const fresh = items.filter((r) => !existingIds.has(r.id));
        this.records = sortAsc(this.records.concat(fresh));
        this.loadedCount += items.length;
        this.total = Number(res && res.total) || this.total;
        this.hasMore = this.loadedCount < this.total;
      } else {
        this.hasMore = false;
      }
      const chartPoints = toChartPoints(this.records, this.unitMode);
      this.loadingOlder = false;
      this.setData({ loadingOlder: false });
      this.applyChartConfig(chartPoints, true);
    } catch (err) {
      this.loadingOlder = false;
      this.setData({ loadingOlder: false, error: (err && err.message) || '加载更早数据失败' });
    }
  },

  async checkLatest() {
    if (this.data.demoMode || this.loadingLatest || Date.now() - this.lastLatestCheck < 8000) return;
    this.loadingLatest = true;
    this.lastLatestCheck = Date.now();
    try {
      const res = await api.getLatest();
      const latest = res && res.latest;
      if (latest && !this.records.some((record) => record.id === latest.id)) {
        this.records = sortAsc(this.records.concat([latest]));
        this.loadedCount += 1;
        this.total += 1;
        const chartPoints = toChartPoints(this.records, this.unitMode);
        this.applyChartConfig(chartPoints, true);
      }
    } catch (err) {}
    this.loadingLatest = false;
  },

  async loadMoreList() {
    const nextLimit = this.data.listLimit + LIST_STEP;
    if (nextLimit > this.records.length && this.hasMore && !this.loadingOlder && !this.data.demoMode) {
      await this.onNeedOlder();
    }
    this.setData({ listLimit: nextLimit }, () => {
      const res = buildMonthGroups(this.records, nextLimit, this.unitMode, this.data.historyFilter);
      this.setData({
        monthGroups: res.groups,
        filteredCount: res.filteredTotal,
        hasMoreLocal: res.hasMoreLocal || this.hasMore
      });
    });
  },

  openDetail(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: '/pages/detail/detail?id=' + id });
  },

  goSettings() {
    wx.switchTab({ url: '/pages/settings/settings' });
  },

  retry() {
    this.loadInitial();
  }
});
