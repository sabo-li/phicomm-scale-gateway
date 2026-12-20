const FIELDS = [
  { key: 'weight_kg', label: '体重', unit: '公斤', digits: 2, jinDigits: 1, group: 'hero', chart: true, better: 'neutral', mass: true },
  { key: 'body_fat_percent', label: '体脂率', unit: '%', digits: 1, group: 'fat', chart: true, better: 'down', core: true },
  { key: 'fat_mass_kg', label: '脂肪量', unit: '公斤', digits: 1, group: 'fat', chart: true, better: 'down' },
  { key: 'lbm_kg', label: '去脂体重', unit: '公斤', digits: 1, group: 'fat', chart: true, better: 'up' },
  { key: 'fat_grade', label: '体脂等级', unit: '', digits: 0, group: 'fat', chart: false, kind: 'text', better: 'neutral' },
  { key: 'visceral_level', label: '内脏脂肪等级', unit: '级', digits: 1, group: 'fat', chart: true, better: 'down' },
  { key: 'muscle_percent', label: '肌肉率', unit: '%', digits: 1, group: 'muscle', chart: true, better: 'up', core: true },
  { key: 'muscle_kg', label: '肌肉量', unit: '公斤', digits: 1, group: 'muscle', chart: true, better: 'up' },
  { key: 'skeletal_muscle_kg', label: '骨骼肌量', unit: '公斤', digits: 1, group: 'muscle', chart: true, better: 'up' },
  { key: 'bone_kg', label: '骨量', unit: '公斤', digits: 2, group: 'muscle', chart: true, better: 'up' },
  { key: 'water_percent', label: '水分率', unit: '%', digits: 1, group: 'water', chart: true, better: 'up', core: true },
  { key: 'water_kg', label: '水分量', unit: '公斤', digits: 1, group: 'water', chart: true, better: 'up' },
  { key: 'protein_percent', label: '蛋白质率', unit: '%', digits: 1, group: 'water', chart: true, better: 'up' },
  { key: 'protein_kg', label: '蛋白质量', unit: '公斤', digits: 1, group: 'water', chart: true, better: 'up' },
  { key: 'bmi', label: 'BMI', unit: '', digits: 1, group: 'base', chart: true, better: 'down' },
  { key: 'ideal_weight_kg', label: '理想体重', unit: '公斤', digits: 1, jinDigits: 1, group: 'base', chart: true, better: 'neutral', mass: true },
  { key: 'obesity_degree', label: '肥胖度', unit: '%', digits: 1, group: 'base', chart: true, better: 'down' },
  { key: 'bmr_kcal', label: '基础代谢', unit: 'kcal', digits: 0, group: 'base', chart: true, better: 'up' },
  { key: 'metabolic_age', label: '代谢年龄', unit: '岁', digits: 0, group: 'base', chart: true, better: 'down' },
  { key: 'body_score', label: '身体评分', unit: '分', digits: 0, group: 'base', chart: true, better: 'up' },
  { key: 'body_type', label: '体型评估', unit: '', digits: 0, group: 'base', chart: false, kind: 'text', better: 'neutral' }
];

const FIELD_MAP = {};
FIELDS.forEach((field) => { FIELD_MAP[field.key] = field; });

function isNumber(value) {
  return value !== undefined && value !== null && value !== '' && isFinite(Number(value));
}

function isMassField(fieldOrKey) {
  const field = typeof fieldOrKey === 'string' ? FIELD_MAP[fieldOrKey] : fieldOrKey;
  return !!(field && field.mass);
}

function unitFactor(fieldOrKey, unitMode) {
  return unitMode === 'jin' && isMassField(fieldOrKey) ? 2 : 1;
}

function displayUnit(fieldOrKey, unitMode) {
  const field = typeof fieldOrKey === 'string' ? FIELD_MAP[fieldOrKey] : fieldOrKey;
  if (!field) return '';
  if (unitMode === 'jin' && field.mass) return '斤';
  return field.unit || '';
}

function digitsFor(fieldOrKey, unitMode) {
  const field = typeof fieldOrKey === 'string' ? FIELD_MAP[fieldOrKey] : fieldOrKey;
  if (!field) return 1;
  if (unitMode === 'jin' && field.mass && typeof field.jinDigits === 'number') {
    return field.jinDigits;
  }
  return field.digits;
}

function convertNumber(value, fieldOrKey, unitMode) {
  if (!isNumber(value)) return null;
  return Number(value) * unitFactor(fieldOrKey, unitMode);
}

function numberValue(record, key) {
  if (!record) return null;
  const raw = key === 'weight_kg' ? record.weight_kg : (record.metrics || {})[key];
  return isNumber(raw) ? Number(raw) : null;
}

function rawValue(record, key) {
  if (!record) return null;
  return key === 'weight_kg' ? record.weight_kg : (record.metrics || {})[key];
}

function formatValue(field, value, unitMode) {
  if (!field) return '--';
  if (field.kind === 'text') {
    return value === undefined || value === null || value === '' ? '--' : String(value);
  }
  if (!isNumber(value)) return '--';
  const scaled = Number(value) * unitFactor(field, unitMode);
  const digits = digitsFor(field, unitMode);
  return scaled.toFixed(digits);
}

function signed(value, digits) {
  const fixed = Math.abs(value).toFixed(digits);
  if (Math.abs(value) < Math.pow(10, -digits) / 2) return '0';
  return (value > 0 ? '+' : '-') + fixed;
}

function trendFor(record, previous, field, options) {
  if (!field || field.kind === 'text') return null;
  const opts = options || {};
  const unitMode = opts.unitMode || 'kg';
  const compareLabel = opts.compareLabel || '较上次';
  const isPrevMode = compareLabel === '较上次';

  const current = numberValue(record, field.key);
  if (current === null) return null;
  if (!previous) {
    return {
      text: isPrevMode ? '首次记录' : ('暂无' + compareLabel.replace(/^较/, '') + '对比'),
      shortText: isPrevMode ? '首次' : '--',
      arrow: '·',
      tone: 'flat',
      show: true
    };
  }
  const before = numberValue(previous, field.key);
  if (before === null) {
    return { text: '暂无对比', shortText: '--', arrow: '·', tone: 'flat', show: true };
  }
  const factor = unitFactor(field, unitMode);
  const digits = digitsFor(field, unitMode);
  const diff = (current - before) * factor;
  const epsilon = Math.pow(10, -digits) / 2;
  if (Math.abs(diff) < epsilon) {
    const flatLabel = isPrevMode ? '与上次持平' : ('与' + compareLabel.replace(/^较/, '') + '持平');
    return { text: flatLabel, shortText: '持平', arrow: '→', tone: 'flat', show: true };
  }
  const up = diff > 0;
  let tone = 'flat';
  if (field.better === 'neutral') {
    tone = 'flat';
  } else if ((field.better === 'up' && up) || (field.better === 'down' && !up)) {
    tone = 'good';
  } else {
    tone = 'warn';
  }
  const u = displayUnit(field, unitMode);
  const absFixed = Math.abs(diff).toFixed(digits);
  let text;
  let shortText;
  if (field.key === 'weight_kg') {
    text = compareLabel + (up ? '重 ' : '轻 ') + absFixed + ' ' + u;
    shortText = (up ? '+' : '-') + absFixed + ' ' + u;
  } else {
    const signStr = signed(diff, digits);
    const space = u && u !== '%' ? ' ' : '';
    text = compareLabel + ' ' + signStr + space + u;
    shortText = signStr + space + u;
  }
  return { text: text.trim(), shortText: shortText.trim(), arrow: up ? '↑' : '↓', tone, show: true };
}

function weightTrend(record, previous, options) {
  return trendFor(record, previous, FIELD_MAP.weight_kg, options);
}

function parsedDate(value) {
  if (!value) return null;
  const s = String(value).trim();
  const match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (match) {
    const y = Number(match[1]);
    const mo = Number(match[2]) - 1;
    const d = Number(match[3]);
    const hh = Number(match[4] || 0);
    const mm = Number(match[5] || 0);
    const ss = Number(match[6] || 0);
    const dt = new Date(y, mo, d, hh, mm, ss);
    return isNaN(dt.getTime()) ? null : dt;
  }
  const fallback = new Date(s.replace(/-/g, '/').replace('T', ' '));
  return isNaN(fallback.getTime()) ? null : fallback;
}

function timestampMs(value) {
  const dt = parsedDate(value);
  return dt ? dt.getTime() : NaN;
}

function findCompareRecord(records, cursor, mode) {
  if (!records || !records.length) return null;
  const idx = cursor || 0;
  const cur = records[idx];
  if (!cur) return null;
  if (!mode || mode === 'prev') {
    return records[idx + 1] || null;
  }
  const curTs = timestampMs(cur.measured_at);
  if (isNaN(curTs)) return null;
  const DAY = 86400 * 1000;
  const targetDays = mode === '30d' ? 30 : 7;
  const minDays = mode === '30d' ? 18 : 4;
  const maxDays = mode === '30d' ? 45 : 14;
  const targetTs = curTs - targetDays * DAY;

  let best = null;
  let bestDelta = Infinity;
  for (let i = idx + 1; i < records.length; i += 1) {
    const ts = timestampMs(records[i].measured_at);
    if (isNaN(ts)) continue;
    const ageDays = (curTs - ts) / DAY;
    if (ageDays < minDays || ageDays > maxDays) continue;
    const delta = Math.abs(ts - targetTs);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = records[i];
    }
  }
  return best;
}

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function timeText(value) {
  if (!value) return '--';
  const text = String(value).replace('T', ' ');
  return text.length >= 16 ? text.slice(5, 16) : text;
}

function shortDate(value) {
  const date = parsedDate(value);
  if (!date) return '--';
  return (date.getMonth() + 1) + '月' + date.getDate() + '日';
}

function dateText(value) {
  const date = parsedDate(value);
  if (!date) return '--';
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()];
  return (date.getMonth() + 1) + '月' + date.getDate() + '日 ' + week;
}

function clockText(value) {
  const date = parsedDate(value);
  if (!date) return '--';
  return pad2(date.getHours()) + ':' + pad2(date.getMinutes());
}

function fullTime(value) {
  if (!value) return '--';
  return String(value).replace('T', ' ').slice(0, 16);
}

function ageFromProfile(profile) {
  if (!profile) return null;
  if (profile.birth_date) {
    const parts = String(profile.birth_date).split('-');
    if (parts.length === 3) {
      const y = Number(parts[0]);
      const mo = Number(parts[1]);
      const d = Number(parts[2]);
      if (y > 1900 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
        const now = new Date();
        let age = now.getFullYear() - y;
        if (now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < d)) {
          age -= 1;
        }
        return age;
      }
    }
  }
  return isNumber(profile.age) ? Number(profile.age) : null;
}

function summaryStats(records, key, unitMode) {
  const field = FIELD_MAP[key];
  if (!field || !records || !records.length) {
    return { latest: '--', min: '--', max: '--', avg: '--', count: 0 };
  }
  const factor = unitFactor(field, unitMode);
  const digits = digitsFor(field, unitMode);
  const vals = [];
  records.forEach((r) => {
    const v = numberValue(r, key);
    if (v !== null) vals.push(v * factor);
  });
  if (!vals.length) {
    return { latest: '--', min: '--', max: '--', avg: '--', count: 0 };
  }
  const last = vals[vals.length - 1];
  const min = Math.min.apply(null, vals);
  const max = Math.max.apply(null, vals);
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  return {
    latest: last.toFixed(digits),
    min: min.toFixed(digits),
    max: max.toFixed(digits),
    avg: avg.toFixed(digits),
    count: vals.length
  };
}

module.exports = {
  FIELDS,
  FIELD_MAP,
  isNumber,
  isMassField,
  unitFactor,
  displayUnit,
  digitsFor,
  convertNumber,
  numberValue,
  rawValue,
  formatValue,
  paperValue: formatValue,
  trendFor,
  weightTrend,
  parsedDate,
  timestampMs,
  findCompareRecord,
  timeText,
  shortDate,
  dateText,
  clockText,
  fullTime,
  ageFromProfile,
  summaryStats
};
