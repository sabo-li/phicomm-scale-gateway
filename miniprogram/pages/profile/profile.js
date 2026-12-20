const api = require('../../utils/api');
const metrics = require('../../utils/metrics');
const measurements = require('../../utils/measurements');

function buildIdealPreview(heightStr, sex, unitMode) {
  const h = Number(heightStr);
  if (!isFinite(h) || h < 50 || h > 250) {
    return { val: '--', formula: '输入 50–250 cm 身高后自动计算' };
  }
  const idealKg = measurements.computeIdealWeightKg({ height_cm: h, sex });
  if (idealKg === null) {
    return { val: '--', formula: '输入 50–250 cm 身高后自动计算' };
  }
  const f = metrics.unitFactor('weight_kg', unitMode);
  const u = metrics.displayUnit('weight_kg', unitMode);
  return {
    val: (idealKg * f).toFixed(1) + ' ' + u,
    formula: sex === 'female'
      ? ('女性标准公式 0.6 × (' + h + ' − 70) · 标准区间 ±10%')
      : ('男性标准公式 0.7 × (' + h + ' − 80) · 标准区间 ±10%')
  };
}

Page({
  data: {
    theme: 'dark',
    isDemo: false,
    loading: true,
    saving: false,
    recomputing: false,
    name: '我',
    height: '',
    birthDate: '',
    agePreview: '',
    sex: 'male',
    weightUnit: 'kg',
    idealPreviewVal: '--',
    idealFormulaText: '按身高与性别标准公式自动推算',
    today: '',
    heightError: '',
    error: ''
  },

  onLoad() {
    const now = new Date();
    const pad = (value) => (value < 10 ? '0' + value : String(value));
    const today = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
    const app = typeof getApp === 'function' ? getApp() : null;
    const weightUnit = (app && app.globalData && app.globalData.weightUnit === 'jin') ? 'jin' : 'kg';
    const theme = app && app.getTheme ? app.getTheme() : 'dark';
    const isDemo = Boolean(app && app.globalData && app.globalData.demoMode);
    this.setData({ today, weightUnit, theme, isDemo });

    const applyProfile = (profile) => {
      const p = profile || {};
      const birthDate = p.birth_date || '';
      const age = metrics.ageFromProfile({ birth_date: birthDate, age: p.age });
      const heightStr = p.height_cm ? String(p.height_cm) : '';
      const sex = p.sex === 'female' ? 'female' : 'male';
      const preview = buildIdealPreview(heightStr, sex, weightUnit);
      this.setData({
        loading: false,
        name: p.name || '我',
        height: heightStr,
        birthDate,
        agePreview: age !== null ? (age + ' 岁') : '',
        sex,
        idealPreviewVal: preview.val,
        idealFormulaText: preview.formula
      });
    };

    if (isDemo && app && app.getDemoState) {
      applyProfile(app.getDemoState().profile);
      return;
    }

    api.getProfile().then((res) => {
      applyProfile((res && res.profile) || {});
    }).catch((err) => {
      this.setData({ loading: false, error: (err && err.message) || '读取档案失败' });
    });
  },

  onShow() {
    const app = typeof getApp === 'function' ? getApp() : null;
    const theme = app && app.getTheme ? app.getTheme() : 'dark';
    if (theme !== this.data.theme) this.setData({ theme });
  },

  syncTheme(theme) {
    if (theme && theme !== this.data.theme) this.setData({ theme });
  },

  onName(e) {
    this.setData({ name: e.detail.value, error: '' });
  },

  onHeight(e) {
    const val = e.detail.value;
    let heightError = '';
    if (val) {
      const n = Number(val);
      if (!isFinite(n) || n < 50 || n > 250) {
        heightError = '请输入 50–250 cm 之间的身高';
      }
    }
    const preview = buildIdealPreview(val, this.data.sex, this.data.weightUnit);
    this.setData({
      height: val,
      heightError,
      idealPreviewVal: preview.val,
      idealFormulaText: preview.formula,
      error: ''
    });
  },

  onBirth(e) {
    const birthDate = e.detail.value;
    const age = metrics.ageFromProfile({ birth_date: birthDate });
    this.setData({
      birthDate,
      agePreview: age !== null ? (age + ' 岁') : '',
      error: ''
    });
  },

  setSex(e) {
    const sex = e.currentTarget.dataset.sex;
    const preview = buildIdealPreview(this.data.height, sex, this.data.weightUnit);
    this.setData({
      sex,
      idealPreviewVal: preview.val,
      idealFormulaText: preview.formula,
      error: ''
    });
  },

  buildPayload() {
    const cleanName = String(this.data.name || '').trim() || '我';
    const height = Number(this.data.height);
    if (!height || height < 50 || height > 250) {
      this.setData({ heightError: '身高需在 50–250 cm 之间' });
      wx.showToast({ title: '请检查身高数值', icon: 'none' });
      return null;
    }
    if (!this.data.birthDate) {
      this.setData({ error: '请选择出生日期' });
      wx.showToast({ title: '请选择出生日期', icon: 'none' });
      return null;
    }
    return {
      name: cleanName,
      height_cm: height,
      birth_date: this.data.birthDate,
      sex: this.data.sex
    };
  },

  save() {
    const payload = this.buildPayload();
    if (!payload) return;
    const app = typeof getApp === 'function' ? getApp() : null;
    if (app && app.globalData && app.globalData.demoMode && app.updateDemoProfile) {
      app.updateDemoProfile(payload);
      wx.showToast({ title: '演示档案已更新', icon: 'success' });
      setTimeout(() => wx.navigateBack({ delta: 1 }), 400);
      return;
    }
    this.setData({ saving: true, error: '', heightError: '' });
    api.saveProfile(payload).then(() => {
      if (app && app.markDataDirty) {
        app.markDataDirty();
      }
      wx.showToast({ title: '档案已保存', icon: 'success' });
      setTimeout(() => wx.navigateBack({ delta: 1 }), 400);
    }).catch((err) => {
      this.setData({
        saving: false,
        error: (err && err.message) || '保存失败，请检查网络连接'
      });
    });
  },

  confirmRecompute() {
    if (this.data.recomputing || this.data.saving) return;
    const payload = this.buildPayload();
    if (!payload) return;
    const app = typeof getApp === 'function' ? getApp() : null;
    if (app && app.globalData && app.globalData.demoMode && app.updateDemoProfile) {
      app.updateDemoProfile(payload);
      const total = (app.getDemoState().records || []).length;
      wx.showToast({ title: '已重算 ' + total + ' 条演示记录', icon: 'success' });
      return;
    }
    wx.showModal({
      title: '重算历史体成分',
      content: '将先保存当前身高、性别和出生日期，再用新档案重新计算所有可见历史记录的 BMI、体脂率、肌肉量等估算值（原始称重数值不受影响）。确认执行吗？',
      confirmText: '保存并重算',
      confirmColor: '#0891B2',
      success: (res) => {
        if (!res.confirm) return;
        this.setData({ recomputing: true, error: '' });
        api.saveProfile(payload)
          .then(() => api.recomputeRecords())
          .then((r) => {
            if (app && app.markDataDirty) {
              app.markDataDirty();
            }
            const count = Number(r && r.updated) || 0;
            this.setData({ recomputing: false });
            wx.showToast({
              title: count > 0 ? ('已重算 ' + count + ' 条记录') : '档案已保存',
              icon: 'success'
            });
          })
          .catch((err) => {
            this.setData({
              recomputing: false,
              error: (err && err.message) || '重算失败，请确认网关已更新至 v1.1'
            });
          });
      }
    });
  }
});
