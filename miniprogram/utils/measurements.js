const m = require('./metrics');

const FIELD = m.FIELD_MAP;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function buildScale(value, zones, standardText, tickDigits) {
  if (!m.isNumber(value) || !zones || !zones.length) return null;
  const v = Number(value);
  const n = zones.length;
  const segWidth = 100 / n;
  let activeIdx = n - 1;
  for (let i = 0; i < n; i += 1) {
    const isLast = i === n - 1;
    if (v < zones[i].max || isLast) {
      activeIdx = i;
      break;
    }
  }
  const activeZone = zones[activeIdx];
  const span = (activeZone.max - activeZone.min) || 1;
  const ratio = clamp((v - activeZone.min) / span, 0.04, 0.96);
  const rawPct = activeIdx * segWidth + ratio * segWidth;
  const markerPct = Number(clamp(rawPct, 7, 93).toFixed(1));

  const segments = zones.map((z, idx) => ({
    label: z.label,
    level: z.level,
    flex: 1,
    active: idx === activeIdx
  }));

  const digits = typeof tickDigits === 'number' ? tickDigits : 1;
  const ticks = [];
  for (let i = 0; i < n - 1; i += 1) {
    const boundary = zones[i].max;
    ticks.push({
      label: Number(boundary).toFixed(digits).replace(/\.0$/, ''),
      pct: Number(((i + 1) * segWidth).toFixed(1))
    });
  }

  return {
    segments,
    markerPct,
    ticks,
    standardText: standardText || '',
    status: { label: activeZone.label, level: activeZone.level }
  };
}

function evaluateMetric(key, record, profile, unitMode) {
  const male = !profile || profile.sex !== 'female';
  const age = m.ageFromProfile(profile);
  const val = m.numberValue(record, key);
  const textVal = m.rawValue(record, key);

  if (key === 'bmi' && val !== null) {
    const scale = buildScale(val, [
      { label: '偏瘦', level: 'low', min: 14, max: 18.5 },
      { label: '标准', level: 'normal', min: 18.5, max: 24.0 },
      { label: '超重', level: 'high', min: 24.0, max: 28.0 },
      { label: '肥胖', level: 'alert', min: 28.0, max: 35.0 }
    ], '标准 18.5–23.9', 1);
    return { status: scale.status, scale };
  }

  if (key === 'body_fat_percent' && val !== null) {
    const zones = male
      ? [
        { label: '偏低', level: 'low', min: 5, max: 10 },
        { label: '标准', level: 'normal', min: 10, max: 20 },
        { label: '偏高', level: 'high', min: 20, max: 25 },
        { label: '偏胖', level: 'alert', min: 25, max: 38 }
      ]
      : [
        { label: '偏低', level: 'low', min: 10, max: 20 },
        { label: '标准', level: 'normal', min: 20, max: 30 },
        { label: '偏高', level: 'high', min: 30, max: 35 },
        { label: '偏胖', level: 'alert', min: 35, max: 45 }
      ];
    const scale = buildScale(val, zones, male ? '标准 10–20%' : '标准 20–30%', 0);
    return { status: scale.status, scale };
  }

  if (key === 'visceral_level' && val !== null) {
    const scale = buildScale(val, [
      { label: '标准', level: 'normal', min: 1, max: 9.5 },
      { label: '偏高', level: 'high', min: 9.5, max: 14.5 },
      { label: '过高', level: 'alert', min: 14.5, max: 59 }
    ], '标准 1–9 级（支持 1–59 级）', 0);
    return { status: scale.status, scale };
  }

  if (key === 'water_percent' && val !== null) {
    const zones = male
      ? [
        { label: '偏低', level: 'low', min: 45, max: 55 },
        { label: '标准', level: 'normal', min: 55, max: 65 },
        { label: '充沛', level: 'good', min: 65, max: 75 }
      ]
      : [
        { label: '偏低', level: 'low', min: 35, max: 45 },
        { label: '标准', level: 'normal', min: 45, max: 60 },
        { label: '充沛', level: 'good', min: 60, max: 72 }
      ];
    const scale = buildScale(val, zones, male ? '标准 55–65%' : '标准 45–60%', 0);
    return { status: scale.status, scale };
  }

  if ((key === 'muscle_kg' || key === 'muscle_percent')) {
    const pct = m.numberValue(record, 'muscle_percent');
    if (pct !== null) {
      const zones = male
        ? [
          { label: '偏低', level: 'low', min: 28, max: 40 },
          { label: '标准', level: 'normal', min: 40, max: 50 },
          { label: '优秀', level: 'good', min: 50, max: 62 }
        ]
        : [
          { label: '偏低', level: 'low', min: 24, max: 35 },
          { label: '标准', level: 'normal', min: 35, max: 45 },
          { label: '优秀', level: 'good', min: 45, max: 56 }
        ];
      const scale = buildScale(pct, zones, male ? '肌肉率参考 40–50%' : '肌肉率参考 35–45%', 0);
      if (scale) {
        scale.pointerText = pct.toFixed(1) + '%';
      }
      return { status: scale.status, scale };
    }
  }

  if (key === 'protein_percent' && val !== null) {
    const scale = buildScale(val, [
      { label: '偏低', level: 'low', min: 11, max: 16 },
      { label: '标准', level: 'normal', min: 16, max: 20 },
      { label: '充足', level: 'good', min: 20, max: 25 }
    ], '参考 16–20%', 0);
    return { status: scale.status, scale };
  }

  if (key === 'bone_kg' && val !== null) {
    const zones = male
      ? [
        { label: '偏低', level: 'low', min: 1.5, max: 2.5 },
        { label: '标准', level: 'normal', min: 2.5, max: 3.5 },
        { label: '充足', level: 'good', min: 3.5, max: 4.5 }
      ]
      : [
        { label: '偏低', level: 'low', min: 1.2, max: 1.8 },
        { label: '标准', level: 'normal', min: 1.8, max: 2.8 },
        { label: '充足', level: 'good', min: 2.8, max: 3.8 }
      ];
    const refText = male ? '参考 2.5–3.5 公斤' : '参考 1.8–2.8 公斤';
    const scale = buildScale(val, zones, refText, 1);
    return { status: scale.status, scale };
  }

  if (key === 'obesity_degree' && val !== null) {
    const scale = buildScale(val, [
      { label: '偏瘦', level: 'low', min: -30, max: -10 },
      { label: '标准', level: 'normal', min: -10, max: 10 },
      { label: '偏重', level: 'high', min: 10, max: 20 },
      { label: '超重', level: 'alert', min: 20, max: 45 }
    ], '标准 -10% ~ +10%', 0);
    return { status: scale.status, scale };
  }

  if (key === 'body_score' && val !== null) {
    const scale = buildScale(val, [
      { label: '需关注', level: 'alert', min: 40, max: 60 },
      { label: '一般', level: 'high', min: 60, max: 75 },
      { label: '良好', level: 'normal', min: 75, max: 85 },
      { label: '优秀', level: 'good', min: 85, max: 100 }
    ], '75 分以上为良好', 0);
    return { status: scale.status, scale };
  }

  if (key === 'metabolic_age' && val !== null) {
    if (age !== null) {
      if (val <= age - 2) return { status: { label: '年轻态', level: 'good' }, scale: null };
      if (val <= age + 2) return { status: { label: '适龄', level: 'normal' }, scale: null };
      return { status: { label: '偏高', level: 'high' }, scale: null };
    }
    return { status: null, scale: null };
  }

  if (key === 'fat_grade' && textVal) {
    const map = {
      '偏低': { label: '偏低', level: 'low' },
      '正常': { label: '标准', level: 'normal' },
      '偏高': { label: '偏高', level: 'high' },
      '肥胖': { label: '偏胖', level: 'alert' }
    };
    return { status: map[textVal] || { label: String(textVal), level: 'neutral' }, scale: null };
  }

  if (key === 'body_type' && textVal) {
    const str = String(textVal);
    if (str.indexOf('标准') >= 0) return { status: { label: '均衡', level: 'normal' }, scale: null };
    if (str.indexOf('肌肉') >= 0) return { status: { label: '强健', level: 'good' }, scale: null };
    if (str.indexOf('偏瘦') >= 0) return { status: { label: '偏轻', level: 'low' }, scale: null };
    if (str.indexOf('缺乏') >= 0 || str.indexOf('肥胖') >= 0) return { status: { label: '建议调节', level: 'high' }, scale: null };
    return { status: { label: str, level: 'neutral' }, scale: null };
  }

  return { status: null, scale: null };
}

function hintFor(key, profile, record) {
  const male = !profile || profile.sex !== 'female';
  const age = m.ageFromProfile(profile);
  const metAge = m.numberValue(record, 'metabolic_age');
  let metAgeExtra = '';
  if (age !== null && metAge !== null) {
    const diff = metAge - age;
    if (diff < 0) metAgeExtra = '当前估算代谢年龄比实际年龄年轻 ' + Math.abs(diff) + ' 岁，代谢活力表现不错。';
    else if (diff === 0) metAgeExtra = '当前估算代谢年龄与实际年龄一致。';
    else metAgeExtra = '当前估算代谢年龄略高于实际年龄 ' + diff + ' 岁，可通过规律有氧与力量训练提升基础代谢。';
  }

  const hints = {
    weight_kg: '体重受饮水、进食、衣物与时间段影响。建议每天清晨空腹、排便后光脚测量，观察 7–30 天趋势曲线更有意义。',
    body_fat_percent: male
      ? '成年男性体脂率通常以 10–20% 为标准区间，20–25% 偏高，25% 以上偏胖。体脂率比单一的体重更能反映减脂或增肌成效。'
      : '成年女性体脂率通常以 20–30% 为标准区间，30–35% 偏高，35% 以上偏胖。生理周期和水分波动会轻微影响单次估算值。',
    fat_mass_kg: '脂肪量是体内脂肪组织的估算总重量（体重 × 体脂率），建议结合体脂率和肌肉量变化一起观察。',
    muscle_kg: '肌肉量包含骨骼肌与平滑肌估算总重。提高肌肉量有助于提升基础代谢与日常活力；可结合肌肉率（男性约 40–50%、女性约 35–45%）参考长期趋势。',
    water_percent: male
      ? '成年男性体水分率常见标准为 55–65%。运动出汗、饮水量和测量时间会明显影响单次读数，保持日常充足饮水很重要。'
      : '成年女性体水分率常见标准为 45–60%。饮水、饮食和生理周期都会影响单次水分估算值。',
    protein_percent: '蛋白质率常见参考区间为 16–20%，与肌肉量和营养摄入密切相关。规律力量训练搭配均衡优质蛋白摄入有助于维持健康水平。',
    visceral_level: '内脏脂肪等级反映腹腔器官周围脂肪的估算水平：1–9 级为标准，10–14 级偏高，15 级及以上需重点关注饮食结构与有氧运动。家用体脂秤估算值不替代医学影像检查。',
    bmi: '中国成人 BMI 标准：18.5–23.9 为正常，24.0–27.9 为超重，28.0 及以上为肥胖。BMI 不区分肌肉与脂肪，肌肉发达者 BMI 可能偏高但体脂率正常。',
    ideal_weight_kg: '根据身高与性别公式推算的理想参考体重，仅用于建立大致目标，不必盲目追求绝对数值。',
    obesity_degree: '肥胖度表示当前体重相对理想体重的偏离百分比，-10% 至 +10% 属于标准波动范围。',
    body_score: '身体评分综合体脂率、内脏脂肪、骨骼肌比例与 BMI 给出 40–98 的综合趋势参考分，适合用来追踪阶段性改善。',
    metabolic_age: (metAgeExtra ? metAgeExtra + ' ' : '') + '代谢年龄由基础代谢率反推估算，是反映日常代谢活力的趋势指标，不代表医学衰老诊断。',
    bmr_kcal: '基础代谢（BMR）是人体在静息状态下维持生命所需消耗的最低能量（千卡/天），受身高、体重、年龄和肌肉量共同影响。',
    lbm_kg: '去脂体重（瘦体重）指体重减去脂肪后的全部重量，包含肌肉、骨骼、水分与器官，减脂期应尽量保持去脂体重稳定。',
    skeletal_muscle_kg: '骨骼肌是附着在骨骼上、受意识控制并可通过力量训练增长的肌肉，是评估运动能力与体能储备的重要指标。',
    bone_kg: '骨量估算值反映体内骨骼矿物质水平，受身高、性别与年龄影响。此数值由家用体脂秤推算，不等同于医院骨密度检测。',
    fat_grade: '依据体脂率对应的性别区间划分的等级标签（偏低 / 正常 / 偏高 / 肥胖），帮助你快速定位当前体脂状态。',
    body_type: '综合体脂率与骨骼肌比例划分的体型特征，帮助你判断下一步应该侧重减脂、增肌还是保持现状。'
  };
  return hints[key] || '该指标由家用体脂秤估算，建议在固定条件下长期追踪变化趋势。';
}

function makeItem(key, record, previous, profile, options, overrides) {
  const opts = options || {};
  const unitMode = opts.unitMode || 'kg';
  const field = FIELD[key];
  const raw = m.rawValue(record, key);
  const evalRes = evaluateMetric(key, record, profile, unitMode);
  const base = {
    key,
    label: field.label,
    unit: m.displayUnit(field, unitMode),
    valueText: m.formatValue(field, raw, unitMode),
    kind: field.kind || 'number',
    trend: m.trendFor(record, previous, field, opts),
    status: evalRes.status,
    scale: evalRes.scale,
    secondary: '',
    hint: hintFor(key, profile, record)
  };
  return overrides ? Object.assign(base, overrides) : base;
}

function withSecondary(item, secondaryKey, secondaryLabel, record, unitMode) {
  const field = FIELD[secondaryKey];
  const val = m.formatValue(field, m.numberValue(record, secondaryKey), unitMode);
  if (val === '--') return item;
  const u = m.displayUnit(field, unitMode);
  const suffix = u === '%' ? '%' : (u ? ' ' + u : '');
  return Object.assign({}, item, {
    secondary: secondaryLabel + ' ' + val + suffix
  });
}

function detectOutlier(record, recentRecords, unitMode) {
  if (!record || !recentRecords || recentRecords.length < 4) return null;
  const weightVal = m.numberValue(record, 'weight_kg');
  if (weightVal === null) return null;
  const others = [];
  for (let i = 0; i < recentRecords.length && others.length < 10; i += 1) {
    const r = recentRecords[i];
    if (!r || r.id === record.id) continue;
    const w = m.numberValue(r, 'weight_kg');
    if (w !== null) others.push(w);
  }
  if (others.length < 3) return null;
  others.sort((a, b) => a - b);
  const mid = Math.floor(others.length / 2);
  const median = others.length % 2 === 1 ? others[mid] : (others[mid - 1] + others[mid]) / 2;
  if (median <= 0) return null;
  const diff = weightVal - median;
  if (Math.abs(diff) < 5 || Math.abs(diff) / median < 0.15) return null;

  const u = m.displayUnit('weight_kg', unitMode);
  const medStr = m.formatValue(FIELD.weight_kg, median, unitMode);
  const diffStr = m.formatValue(FIELD.weight_kg, Math.abs(diff), unitMode);
  return {
    show: true,
    title: '本次体重波动较大，是否家人误测或拎物上秤？',
    desc: (diff > 0 ? '高于' : '低于') + '近期中位数（' + medStr + ' ' + u + '）' + diffStr + ' ' + u + '，如非本人可一键移除。'
  };
}

function computeIdealWeightKg(profile) {
  if (!profile || !m.isNumber(profile.height_cm)) return null;
  const h = Number(profile.height_cm);
  if (h < 50 || h > 250) return null;
  const ideal = profile.sex === 'female' ? 0.6 * (h - 70) : 0.7 * (h - 80);
  return Math.round(Math.max(1, ideal) * 10) / 10;
}

function buildIdealInfo(weightVal, idealVal, profile, unitMode) {
  const idealKg = m.isNumber(idealVal) ? Number(idealVal) : computeIdealWeightKg(profile);
  if (weightVal === null || idealKg === null || idealKg <= 0) return null;
  const u = m.displayUnit('weight_kg', unitMode);
  const factor = m.unitFactor('weight_kg', unitMode);
  const digits = m.digitsFor('weight_kg', unitMode);
  const diffKg = weightVal - idealKg;
  const pctDev = (diffKg / idealKg) * 100;
  const pinPct = Number(clamp(50 + (pctDev / 25) * 50, 7, 93).toFixed(1));
  const inIdealRange = Math.abs(pctDev) <= 10;
  const idealText = (idealKg * factor).toFixed(1);
  const absDiffText = (Math.abs(diffKg) * factor).toFixed(digits);
  let gapText = '';
  if (Math.abs(diffKg) <= 0.5) {
    gapText = '理想区间内 · 精准达标';
  } else if (inIdealRange) {
    gapText = '理想区间内 · ' + (diffKg > 0 ? '+' : '−') + absDiffText + ' ' + u;
  } else {
    gapText = (diffKg > 0 ? '偏高 +' : '偏轻 −') + absDiffText + ' ' + u;
  }
  return {
    idealKg,
    idealText,
    unit: u,
    inIdealRange,
    pinPct,
    titleText: '理想体重 ' + idealText + ' ' + u,
    gapText,
    text: '理想体重 ' + idealText + ' ' + u + ' · ' + gapText
  };
}

function buildView(record, previous, profile, options) {
  if (!record) return null;
  const opts = options || {};
  const unitMode = opts.unitMode === 'jin' ? 'jin' : 'kg';
  const compareLabel = opts.compareLabel || '较上次';
  const recentRecords = opts.recentRecords || [];
  const itemOpts = { unitMode, compareLabel };

  const metrics = record.metrics || {};
  const hasBodyFat = metrics.has_body_fat !== false && m.isNumber(metrics.body_fat_percent);

  const weightItem = makeItem('weight_kg', record, previous, profile, itemOpts);
  const bmiItem = makeItem('bmi', record, previous, profile, itemOpts);
  const idealVal = m.numberValue(record, 'ideal_weight_kg');
  const weightVal = m.numberValue(record, 'weight_kg');
  const weightUnitLabel = m.displayUnit('weight_kg', unitMode);
  const factor = m.unitFactor('weight_kg', unitMode);

  let idealGapText = '';
  if (idealVal !== null && weightVal !== null) {
    const diff = (weightVal - idealVal) * factor;
    const idealStr = (idealVal * factor).toFixed(1);
    const wDigits = m.digitsFor('weight_kg', unitMode);
    if (Math.abs(diff) < 0.5 * factor) {
      idealGapText = '接近理想体重 ' + idealStr + ' ' + weightUnitLabel;
    } else {
      idealGapText = '理想体重 ' + idealStr + ' ' + weightUnitLabel + '（' + (diff > 0 ? '+' : '') + diff.toFixed(wDigits) + ' ' + weightUnitLabel + '）';
    }
  }

  const idealInfo = buildIdealInfo(weightVal, idealVal, profile, unitMode);
  const outlierWarning = detectOutlier(record, recentRecords, unitMode);
  const contactWarning = hasBodyFat && metrics.contact === 'feet_only'
    ? {
      show: true,
      title: '本次未握紧手柄电极',
      desc: '当前体成分仅由脚部电极估算；双手轻握手柄且双臂微离身体，结果更稳定。'
    }
    : null;

  const bodyFatItem = withSecondary(
    makeItem('body_fat_percent', record, previous, profile, itemOpts),
    'fat_mass_kg', '脂肪量', record, unitMode
  );
  const muscleItem = withSecondary(
    makeItem('muscle_kg', record, previous, profile, itemOpts),
    'muscle_percent', '肌肉率', record, unitMode
  );
  const waterItem = withSecondary(
    makeItem('water_percent', record, previous, profile, itemOpts),
    'water_kg', '水分量', record, unitMode
  );
  const proteinItem = withSecondary(
    makeItem('protein_percent', record, previous, profile, itemOpts),
    'protein_kg', '蛋白质量', record, unitMode
  );
  const visceralNum = m.numberValue(record, 'visceral_level');
  const visInt = visceralNum !== null ? Math.round(visceralNum) : 0;
  const visceralLeds = [];
  for (let lv = 1; lv <= 15; lv += 1) {
    let state = '';
    if (lv <= visInt) {
      state = lv <= 9 ? 'ok' : (lv <= 14 ? 'warn' : 'alert');
    }
    visceralLeds.push({ lv, state });
  }
  const visceralOverflow = visInt > 15 ? ('+' + (visInt - 15)) : '';

  const visceralItem = makeItem('visceral_level', record, previous, profile, itemOpts, {
    label: '内脏脂肪',
    unit: '级',
    visceralLeds,
    visceralOverflow
  });

  const impNum = m.isNumber(record.impedance_ohm) ? Math.round(Number(record.impedance_ohm)) : 0;
  const impedanceText = hasBodyFat ? '完整体成分' : '仅测体重';

  let composition = null;
  if (hasBodyFat && m.isNumber(metrics.fat_mass_kg) && m.isNumber(metrics.water_kg) && m.isNumber(metrics.bone_kg) && weightVal > 0) {
    const fatKg = Number(metrics.fat_mass_kg);
    const watKg = Number(metrics.water_kg);
    const bonKg = Number(metrics.bone_kg);
    const proKg = m.isNumber(metrics.protein_kg)
      ? Number(metrics.protein_kg)
      : Math.max(2, weightVal - fatKg - watKg - bonKg);
    const totalMass = Math.max(1, fatKg + watKg + proKg + bonKg);
    composition = {
      parts: [
        { key: 'water', name: '水分', kgText: watKg.toFixed(1) + ' 公斤', pct: ((watKg / totalMass) * 100).toFixed(1) },
        { key: 'protein', name: '蛋白质/肌纤维', kgText: proKg.toFixed(1) + ' 公斤', pct: ((proKg / totalMass) * 100).toFixed(1) },
        { key: 'fat', name: '脂肪', kgText: fatKg.toFixed(1) + ' 公斤', pct: ((fatKg / totalMass) * 100).toFixed(1) },
        { key: 'bone', name: '骨矿', kgText: bonKg.toFixed(1) + ' 公斤', pct: ((bonKg / totalMass) * 100).toFixed(1) }
      ]
    };
  }

  const sparkValues = [];
  if (Array.isArray(recentRecords) && recentRecords.length >= 2) {
    const tail = recentRecords.slice(-8);
    tail.forEach((r) => {
      const rw = m.numberValue(r, 'weight_kg');
      if (rw !== null) sparkValues.push(Number((rw * factor).toFixed(2)));
    });
  }

  const scoreItem = makeItem('body_score', record, previous, profile, itemOpts);
  const scoreNum = m.numberValue(record, 'body_score');
  const scoreAngle = scoreNum !== null ? Math.round(clamp(scoreNum, 0, 100) * 3.6) : 0;
  let scoreRingColor = '#06B6D4';
  if (scoreItem.status) {
    if (scoreItem.status.level === 'good') scoreRingColor = '#06B6D4';
    else if (scoreItem.status.level === 'normal') scoreRingColor = '#10B981';
    else if (scoreItem.status.level === 'high') scoreRingColor = '#F59E0B';
    else if (scoreItem.status.level === 'alert') scoreRingColor = '#FB7185';
  }

  const bmiCore = Object.assign({}, bmiItem, {
    secondary: idealVal !== null ? ('理想 ' + (idealVal * factor).toFixed(1) + ' ' + weightUnitLabel) : ''
  });

  const core = [
    bodyFatItem,
    bmiCore,
    muscleItem,
    visceralItem
  ];

  const bmrItem = makeItem('bmr_kcal', record, previous, profile, itemOpts, {
    label: '基础代谢',
    unit: 'kcal/天'
  });
  const age = m.ageFromProfile(profile);
  const metAgeItem = makeItem('metabolic_age', record, previous, profile, itemOpts, {
    secondary: age !== null ? ('实际年龄 ' + age + ' 岁') : ''
  });

  const groups = [
    {
      key: 'fat',
      title: '脂肪与代谢',
      subtitle: '体脂分布与基础消耗',
      items: [
        bodyFatItem,
        visceralItem,
        makeItem('lbm_kg', record, previous, profile, itemOpts),
        bmrItem,
        metAgeItem,
        makeItem('fat_grade', record, previous, profile, itemOpts)
      ]
    },
    {
      key: 'muscleWater',
      title: '肌肉、水分与骨骼',
      subtitle: '体能储备与水分营养',
      items: [
        muscleItem,
        makeItem('skeletal_muscle_kg', record, previous, profile, itemOpts),
        waterItem,
        proteinItem,
        makeItem('bone_kg', record, previous, profile, itemOpts)
      ]
    },
    {
      key: 'base',
      title: '体型与参考标准',
      subtitle: '身高体重综合评估',
      items: [
        bmiItem,
        makeItem('ideal_weight_kg', record, previous, profile, itemOpts),
        makeItem('obesity_degree', record, previous, profile, itemOpts),
        makeItem('body_type', record, previous, profile, itemOpts)
      ]
    }
  ];

  const metricMap = {
    weight_kg: weightItem,
    body_score: scoreItem
  };
  core.forEach((item) => { metricMap[item.key] = item; });
  groups.forEach((g) => {
    g.items.forEach((item) => {
      if (!metricMap[item.key]) metricMap[item.key] = item;
    });
  });

  return {
    id: record.id,
    hasBodyFat,
    impedanceOhm: impNum,
    impedanceText,
    unitMode,
    weightUnitLabel,
    weightText: weightItem.valueText,
    weightTrend: weightItem.trend,
    idealGapText,
    idealInfo,
    outlierWarning,
    contactWarning,
    composition,
    sparkValues,
    dateText: m.dateText(record.measured_at),
    shortDate: m.shortDate(record.measured_at),
    metaTime: m.clockText(record.measured_at),
    fullTime: m.fullTime(record.measured_at),
    bodyTypeText: metrics.body_type || '',
    fatGradeText: metrics.fat_grade || '',
    score: {
      num: scoreNum !== null ? Math.round(scoreNum) : 0,
      valueText: scoreItem.valueText,
      hasValue: scoreNum !== null,
      angle: scoreAngle,
      ringColor: scoreRingColor,
      status: scoreItem.status || { label: '暂无', level: 'neutral' }
    },
    core,
    groups,
    metricMap
  };
}

module.exports = { buildView, computeIdealWeightKg };
