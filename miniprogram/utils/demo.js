/**
 * Built-in 24-record realistic demo dataset for WeChat Mini Program
 * (mirrors Web Demo Mode: includes weight-only & Lv.16 visceral overflow edge cases).
 */

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function computeIdeal(heightCm, sex) {
  const h = Number(heightCm) || 175;
  const v = sex === 'female' ? 0.6 * (h - 70) : 0.7 * (h - 80);
  return Math.round(Math.max(1, v) * 10) / 10;
}

function defaultProfile() {
  return {
    name: '我',
    height_cm: 175,
    age: 29,
    birth_date: '1997-04-12',
    sex: 'male'
  };
}

function defaultDevices() {
  return [
    {
      mac: '5C:CF:7F:A8:31:9E',
      name: '脂商秤 S7P · 金融防骗系实体教具',
      active: true,
      created_at: '2026-03-20 09:00',
      last_seen: '2026-05-18 07:14'
    }
  ];
}

function buildDemoRecords(profile) {
  const p = profile || defaultProfile();
  const h = Number(p.height_cm) || 175;
  const hm = h / 100;
  const ideal = computeIdeal(h, p.sex || 'male');
  const samples = [
    ['2026-03-22 07:42', 72.10, 22.6, 51.05, 16.0, 55.4, 16.6, 3.03, 1595, 32, 72, '轻度偏胖', 542],
    ['2026-03-25 07:36', 71.85, 22.3, 51.20, 15.0, 55.7, 16.7, 3.03, 1600, 31, 74, '轻度偏胖', 538],
    ['2026-03-28 08:05', 71.60, 22.0, 51.32, 15.0, 55.9, 16.8, 3.04, 1603, 31, 74, '轻度偏胖', 535],
    ['2026-03-31 07:49', 71.45, 21.8, 51.40, 14.0, 56.1, 16.9, 3.04, 1606, 31, 75, '标准偏壮', 532],
    ['2026-04-03 07:31', 71.20, 21.5, 51.55, 14.0, 56.3, 17.0, 3.05, 1610, 30, 76, '标准偏壮', 529],
    ['2026-04-06 07:55', 70.95, 21.2, 51.70, 13.0, 56.6, 17.1, 3.05, 1614, 30, 77, '标准型', 526],
    ['2026-04-09 07:28', 71.10, 21.3, 51.62, 13.0, 56.5, 17.0, 3.05, 1612, 30, 77, '标准型', 527],
    ['2026-04-12 08:11', 70.75, 20.9, 51.85, 12.0, 56.8, 17.2, 3.06, 1618, 30, 78, '标准型', 522],
    ['2026-04-15 07:44', 70.55, 20.6, 51.96, 12.0, 57.1, 17.3, 3.07, 1621, 29, 79, '标准型', 518],
    ['2026-04-18 07:39', 70.35, 20.4, 52.05, 11.0, 57.3, 17.3, 3.07, 1624, 29, 80, '标准型', 515],
    ['2026-04-21 07:38', 70.60, 20.6, 51.95, 11.0, 57.1, 17.2, 3.07, 1622, 29, 80, '标准型', 517],
    ['2026-04-24 07:45', 70.20, 20.1, 52.18, 10.0, 57.5, 17.4, 3.08, 1628, 29, 81, '标准型', 512],
    ['2026-04-27 08:02', 70.05, 19.9, 52.28, 10.0, 57.6, 17.5, 3.08, 1630, 29, 81, '标准型', 510],
    ['2026-04-30 07:31', 69.90, 19.8, 52.35, 9.0, 57.8, 17.5, 3.09, 1633, 28, 82, '标准型', 508],
    ['2026-05-02 07:50', 69.75, 19.6, 52.44, 9.0, 57.9, 17.6, 3.09, 1636, 28, 82, '标准型', 505],
    ['2026-05-05 07:28', 69.95, null, null, null, null, null, null, null, null, null, null, 0],
    ['2026-05-07 07:41', 69.55, 19.3, 52.62, 8.5, 58.1, 17.7, 3.10, 1640, 28, 83, '标准肌肉型', 501],
    ['2026-05-09 08:12', 69.30, 19.0, 52.78, 8.0, 58.3, 17.8, 3.11, 1644, 28, 84, '标准肌肉型', 498],
    ['2026-05-11 07:36', 69.45, 19.1, 52.72, 8.0, 58.2, 17.8, 3.11, 1642, 28, 84, '标准肌肉型', 499],
    ['2026-05-13 07:29', 69.10, 18.7, 52.98, 7.5, 58.5, 17.9, 3.12, 1648, 27, 85, '标准肌肉型', 494],
    ['2026-05-14 07:48', 68.95, 18.5, 53.15, 7.0, 58.7, 18.0, 3.13, 1652, 27, 86, '标准肌肉型', 492],
    ['2026-05-15 07:44', 68.80, 18.2, 53.38, 6.5, 58.9, 18.2, 3.14, 1656, 27, 87, '标准肌肉型', 489],
    ['2026-05-17 07:22', 68.65, 18.0, 53.58, 6.0, 59.0, 18.3, 3.14, 1659, 26, 87, '标准肌肉型', 488],
    ['2026-05-18 07:14', 68.45, 17.8, 53.80, 6.0, 59.2, 18.4, 3.15, 1662, 26, 88, '标准肌肉型', 486]
  ];

  return samples.map((s, idx) => {
    const w = s[1];
    const imp = s[12];
    const bmi = Number((w / (hm * hm)).toFixed(1));
    const ob = Number((((w - ideal) / ideal) * 100).toFixed(1));
    const hasBio = imp > 0;
    const metrics = {
      has_body_fat: hasBio,
      bmi,
      ideal_weight_kg: ideal,
      obesity_degree: ob
    };
    if (hasBio) {
      const fat = s[2];
      const mus = s[3];
      const vis = s[4];
      const wat = s[5];
      const pro = s[6];
      const bon = s[7];
      metrics.body_fat_percent = fat;
      metrics.fat_mass_kg = Number(((w * fat) / 100).toFixed(2));
      metrics.lbm_kg = Number((w - metrics.fat_mass_kg).toFixed(2));
      metrics.fat_grade = fat <= 20 ? '正常' : (fat <= 25 ? '偏高' : '肥胖');
      metrics.visceral_level = vis;
      metrics.muscle_kg = mus;
      metrics.muscle_percent = Number(((mus / w) * 100).toFixed(1));
      metrics.skeletal_muscle_kg = Number((mus * 0.62).toFixed(2));
      metrics.bone_kg = bon;
      metrics.water_percent = wat;
      metrics.water_kg = Number(((w * wat) / 100).toFixed(2));
      metrics.protein_percent = pro;
      metrics.protein_kg = Number(((w * pro) / 100).toFixed(2));
      metrics.bmr_kcal = s[8];
      metrics.metabolic_age = s[9];
      metrics.body_score = s[10];
      metrics.body_type = s[11];
      metrics.contact = 'full';
    }
    return {
      id: 1001 + idx,
      measured_at: s[0],
      weight_kg: w,
      impedance_ohm: imp,
      metrics
    };
  });
}

function buildNextDemoRecord(records, profile) {
  const list = records && records.length ? records : buildDemoRecords(profile);
  const last = list[list.length - 1];
  const p = profile || defaultProfile();
  const h = Number(p.height_cm) || 175;
  const hm = h / 100;
  const ideal = computeIdeal(h, p.sex || 'male');
  const lm = last.metrics || {};
  const nw = Number(Math.max(ideal - 1.2, last.weight_kg - 0.12 - Math.random() * 0.14).toFixed(2));
  const nFat = Number(Math.max(14.6, (lm.body_fat_percent || 17.8) - 0.15).toFixed(1));
  const nMus = Number(((lm.muscle_kg || 53.8) + 0.08).toFixed(2));
  const nWat = Number(Math.min(62.5, (lm.water_percent || 59.2) + 0.1).toFixed(1));
  const nPro = Number(Math.min(20.5, (lm.protein_percent || 18.4) + 0.1).toFixed(1));
  const nBon = Number((lm.bone_kg || 3.15).toFixed(2));
  const nVis = Math.max(4.5, Number(((lm.visceral_level || 6) - 0.2).toFixed(1)));
  const nScore = Math.min(96, Math.round((lm.body_score || 88) + 1));
  const nImp = Math.max(460, Math.round((last.impedance_ohm || 486) - 3));
  const now = new Date();
  const ts = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate()) + ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes());
  const fatMass = Number(((nw * nFat) / 100).toFixed(2));
  return {
    id: Number(last.id || 1000) + 1,
    measured_at: ts,
    weight_kg: nw,
    impedance_ohm: nImp,
    metrics: {
      has_body_fat: true,
      bmi: Number((nw / (hm * hm)).toFixed(1)),
      ideal_weight_kg: ideal,
      obesity_degree: Number((((nw - ideal) / ideal) * 100).toFixed(1)),
      body_fat_percent: nFat,
      fat_mass_kg: fatMass,
      lbm_kg: Number((nw - fatMass).toFixed(2)),
      fat_grade: '正常',
      visceral_level: nVis,
      muscle_kg: nMus,
      muscle_percent: Number(((nMus / nw) * 100).toFixed(1)),
      skeletal_muscle_kg: Number((nMus * 0.62).toFixed(2)),
      bone_kg: nBon,
      water_percent: nWat,
      water_kg: Number(((nw * nWat) / 100).toFixed(2)),
      protein_percent: nPro,
      protein_kg: Number(((nw * nPro) / 100).toFixed(2)),
      bmr_kcal: Math.round((lm.bmr_kcal || 1662) + 4),
      metabolic_age: Math.max(23, Math.round(lm.metabolic_age || 26)),
      body_score: nScore,
      body_type: '标准肌肉型',
      contact: 'full'
    }
  };
}

module.exports = {
  defaultProfile,
  defaultDevices,
  buildDemoRecords,
  buildNextDemoRecord
};
