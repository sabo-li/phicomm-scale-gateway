/**
 * 脂商秤 (Phicomm Scale Gateway) Custom Lovelace Card
 * Zero-build ES6 Web Component + Visual Editor for Home Assistant.
 * - Dual Polarity: Dark & Light spatial glass following hass.themes.darkMode (or explicit override)
 * - @container responsive layout (Narrow / Standard / Wide 2-column Bento)
 * - Sliding 公斤 / 斤 unit toggle, 2-decimal exact 公斤 weight, ideal_weight_kg (-10%~+10%) corridor
 * - Rotating orbital Score Ring, 4 Core Metrics + 15-segment visceral array (1–59), 4-part tissue bar
 * - Interactive 14-point SVG trend sparkline with dashed ideal_weight_kg reference line
 */

const CARD_VERSION = "2.1.0";
const UNIT_STORAGE_KEY = "phicomm_scale_ha_card_unit";

const METRIC_ICONS = {
  body_fat: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.2c-3.2 4.3-6 7.5-6 11a6 6 0 1 0 12 0c0-3.5-2.8-6.7-6-11Z"/></svg>`,
  bmi: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16M7 8v8M12 6v12M17 9v6"/></svg>`,
  muscle: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 3L4.5 13.5H12L11 21l8.5-10.5H12L13 3Z"/></svg>`,
  visceral: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/></svg>`,
};

const METRIC_META = {
  body_fat: {
    key: "body_fat",
    label: "体脂率",
    suffixes: ["body_fat", "body_fat_percent"],
    unit: "%",
    summary: "脂肪重量占总体重的百分比，由家用体脂秤结合身高、性别与年龄推算。",
    getRange(sex) {
      return sex === "female"
        ? { stops: [10, 21, 28, 35, 45], low: 21, high: 28, text: "女性标准 21% – 28%" }
        : { stops: [5, 11, 21, 26, 38], low: 11, high: 21, text: "男性标准 11% – 21%" };
    },
    evaluate(v, sex) {
      const r = this.getRange(sex);
      if (v < r.low) return { label: "偏低", tone: "info", pos: clampPct(v, r.stops[0], r.stops[4]) };
      if (v <= r.high) return { label: "标准", tone: "good", pos: clampPct(v, r.stops[0], r.stops[4]) };
      if (v <= r.stops[3]) return { label: "偏高", tone: "warn", pos: clampPct(v, r.stops[0], r.stops[4]) };
      return { label: "偏胖", tone: "bad", pos: clampPct(v, r.stops[0], r.stops[4]) };
    },
  },
  bmi: {
    key: "bmi",
    label: "BMI",
    suffixes: ["bmi"],
    unit: "",
    summary: "身体质量指数（体重 ÷ 身高²），采用中国卫生行业标准《成人体重判定》（WS/T 428-2013）。",
    getRange() {
      return { stops: [14, 18.5, 24.0, 28.0, 34], low: 18.5, high: 23.9, text: "中国成人标准 18.5 – 23.9" };
    },
    evaluate(v) {
      const r = this.getRange();
      if (v < 18.5) return { label: "偏轻", tone: "info", pos: clampPct(v, r.stops[0], r.stops[4]) };
      if (v < 24.0) return { label: "标准", tone: "good", pos: clampPct(v, r.stops[0], r.stops[4]) };
      if (v < 28.0) return { label: "超重", tone: "warn", pos: clampPct(v, r.stops[0], r.stops[4]) };
      return { label: "肥胖", tone: "bad", pos: clampPct(v, r.stops[0], r.stops[4]) };
    },
  },
  muscle: {
    key: "muscle",
    label: "肌肉量",
    suffixes: ["muscle_mass"],
    unit: "公斤",
    summary: "包含骨骼肌与平滑肌的肌肉质量（统一按公斤计），肌肉量充足有助于维持较高基础代谢。",
    getRange(sex, heightCm) {
      const h = Number(heightCm) || 170;
      const base = sex === "female" ? 0.6 * (h - 70) * 0.68 : 0.7 * (h - 80) * 0.76;
      const low = Math.max(20, +(base * 0.9).toFixed(1));
      const high = Math.max(low + 6, +(base * 1.12).toFixed(1));
      return {
        stops: [low * 0.75, low, high, high * 1.18],
        low,
        high,
        text: `参考标准 ${low.toFixed(1)} – ${high.toFixed(1)} 公斤`,
      };
    },
    evaluate(v, sex, heightCm) {
      const r = this.getRange(sex, heightCm);
      if (v < r.low) return { label: "偏低", tone: "warn", pos: clampPct(v, r.stops[0], r.stops[3]) };
      if (v <= r.high) return { label: "标准", tone: "good", pos: clampPct(v, r.stops[0], r.stops[3]) };
      return { label: "充沛", tone: "good", pos: clampPct(v, r.stops[0], r.stops[3]) };
    },
  },
  visceral: {
    key: "visceral",
    label: "内脏脂肪",
    suffixes: ["visceral_fat_level"],
    unit: "级",
    summary: "评估腹腔内脏周围脂肪蓄积程度；保持在 9 级及以下可显著降低代谢风险。",
    getRange() {
      return { stops: [1, 9, 14, 20], low: 1, high: 9, text: "健康标准 1 – 9 级 · 10–14 偏高" };
    },
    evaluate(v) {
      const r = this.getRange();
      if (v <= 9) return { label: "标准", tone: "good", pos: clampPct(v, r.stops[0], r.stops[3]) };
      if (v <= 14) return { label: "偏高", tone: "warn", pos: clampPct(v, r.stops[0], r.stops[3]) };
      return { label: "偏胖", tone: "bad", pos: clampPct(v, r.stops[0], r.stops[3]) };
    },
  },
};

function clampPct(val, min, max) {
  if (!Number.isFinite(val) || max <= min) return 50;
  return Math.max(4, Math.min(96, ((val - min) / (max - min)) * 100));
}

function isNum(v) {
  return typeof v === "number" && Number.isFinite(v);
}

function toNum(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatWeight(kg, unit) {
  if (!isNum(kg)) return "--";
  return unit === "jin" ? (kg * 2).toFixed(1) : kg.toFixed(2);
}

function formatIdealWeight(kg, unit) {
  if (!isNum(kg)) return "--";
  return unit === "jin" ? (kg * 2).toFixed(1) : kg.toFixed(1);
}

function formatDelta(kgDelta, unit) {
  if (!isNum(kgDelta)) return null;
  const abs = Math.abs(kgDelta);
  if (abs < 0.005) return { text: "持平", tone: "neutral" };
  const sign = kgDelta > 0 ? "+" : "−";
  const val = unit === "jin" ? (abs * 2).toFixed(1) : abs.toFixed(2);
  return {
    text: `${sign}${val} ${unit === "jin" ? "斤" : "公斤"}`,
    tone: kgDelta < 0 ? "good" : "warn",
  };
}

function formatTimestamp(iso) {
  if (!iso) return "暂无称重时间";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  const now = new Date();
  const diffMin = Math.round((now - dt) / 60000);
  const pad = (n) => String(n).padStart(2, "0");
  const hm = `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  if (diffMin >= 0 && diffMin < 2) return "刚刚更新";
  if (diffMin >= 2 && diffMin < 60) return `${diffMin} 分钟前 · ${hm}`;
  const isToday =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  if (isToday) return `今天 ${hm}`;
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (
    dt.getFullYear() === yest.getFullYear() &&
    dt.getMonth() === yest.getMonth() &&
    dt.getDate() === yest.getDate()
  ) {
    return `昨天 ${hm}`;
  }
  return `${dt.getMonth() + 1}月${dt.getDate()}日 ${hm}`;
}

function shortDate(iso) {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso).slice(5, 10);
  return `${dt.getMonth() + 1}/${dt.getDate()}`;
}

function scoreGrade(score) {
  if (!isNum(score)) return "待测";
  if (score >= 90) return "极佳";
  if (score >= 80) return "良好";
  if (score >= 70) return "达标";
  if (score >= 60) return "一般";
  return "待改善";
}

function buildSparklineSvg(points, idealKg, unit, selectedIdx) {
  const valid = (points || []).filter((p) => isNum(toNum(p?.w)));
  if (valid.length < 2) {
    return `<div class="spark-empty">再称重几次即可绘制近期趋势微图</div>`;
  }
  const W = 320;
  const H = 92;
  const padL = 8;
  const padR = 8;
  const padT = 14;
  const padB = 18;
  const weights = valid.map((p) => toNum(p.w));
  let minW = Math.min(...weights);
  let maxW = Math.max(...weights);
  if (isNum(idealKg)) {
    minW = Math.min(minW, idealKg);
    maxW = Math.max(maxW, idealKg);
  }
  const span = Math.max(0.8, maxW - minW);
  minW -= span * 0.14;
  maxW += span * 0.16;

  const xAt = (i) =>
    padL + ((W - padL - padR) * i) / Math.max(1, valid.length - 1);
  const yAt = (w) =>
    padT + ((maxW - w) / Math.max(0.01, maxW - minW)) * (H - padT - padB);

  const coords = valid.map((p, i) => ({
    x: xAt(i),
    y: yAt(toNum(p.w)),
    w: toNum(p.w),
    bmi: toNum(p.bmi),
    weightOnly: toNum(p.impedance) === 0 && !isNum(toNum(p.fat)),
    t: p.t,
    idx: i,
  }));

  // Smooth cubic curve
  let linePath = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    linePath += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(H - padB).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(H - padB).toFixed(1)} Z`;

  let idealLine = "";
  if (isNum(idealKg)) {
    const iy = yAt(idealKg);
    if (iy >= padT - 4 && iy <= H - padB + 4) {
      idealLine = `
        <line class="spark-ideal-line" x1="${padL}" y1="${iy.toFixed(1)}" x2="${W - padR}" y2="${iy.toFixed(1)}" />
        <text class="spark-ideal-label" x="${W - padR}" y="${Math.max(11, iy - 4).toFixed(1)}" text-anchor="end">理想 ${formatIdealWeight(idealKg, unit)}</text>
      `;
    }
  }

  const activeIdx =
    selectedIdx !== null && selectedIdx >= 0 && selectedIdx < coords.length
      ? selectedIdx
      : coords.length - 1;
  const active = coords[activeIdx];
  const unitLabel = unit === "jin" ? "斤" : "公斤";

  const dots = coords
    .map((c) => {
      const isActive = c.idx === activeIdx;
      const cls = `${isActive ? "is-active" : ""} ${c.weightOnly ? "is-weight-only" : ""}`.trim();
      return `
        <g class="spark-pt" data-idx="${c.idx}">
          <circle class="spark-hit" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="10" />
          <circle class="spark-dot ${cls}" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${isActive ? 4.2 : 2.5}" />
        </g>
      `;
    })
    .join("");

  const firstLbl = shortDate(coords[0].t);
  const lastLbl = shortDate(coords[coords.length - 1].t);

  return `
    <div class="spark-head">
      <span class="spark-title">近 ${valid.length} 次趋势</span>
      <span class="spark-readout">
        <strong>${formatWeight(active.w, unit)} ${unitLabel}</strong>
        ${isNum(active.bmi) ? `<span class="spark-bmi">BMI ${active.bmi.toFixed(1)}</span>` : ""}
        <span class="spark-date">${escapeHtml(shortDate(active.t))}</span>
      </span>
    </div>
    <svg class="spark-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="近期体重趋势">
      <defs>
        <linearGradient id="phicommSparkFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.24" />
          <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.01" />
        </linearGradient>
      </defs>
      ${idealLine}
      <path class="spark-area" d="${areaPath}" fill="url(#phicommSparkFill)" />
      <path class="spark-line" d="${linePath}" />
      ${dots}
      <text class="spark-axis" x="${padL}" y="${H - 3}">${escapeHtml(firstLbl)}</text>
      <text class="spark-axis" x="${W - padR}" y="${H - 3}" text-anchor="end">${escapeHtml(lastLbl)}</text>
    </svg>
  `;
}

const CARD_STYLES = `
  :host {
    display: block;
    container-type: inline-size;
    font-family: "Plus Jakarta Sans", "PingFang SC", "Noto Sans SC", "HarmonyOS Sans SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif;
    -webkit-font-smoothing: antialiased;
  }

  .card {
    /* Titanium Silver Light palette (WCAG AA >= 4.5:1 verified) */
    --surface: var(--ha-card-background, var(--card-background-color, #FFFFFF));
    --surface-sub: #EBF2FA;
    --surface-pill: rgba(15, 23, 42, 0.08);
    --surface-glass: rgba(255, 255, 255, 0.84);
    --hairline: rgba(15, 23, 42, 0.09);
    --card-specular: inset 0 1px 0 rgba(255, 255, 255, 0.95);
    --hero-bg: linear-gradient(148deg, #FFFFFF 38%, #EBF8FF 100%);
    --hero-glow: radial-gradient(circle at 86% 26%, rgba(2, 132, 199, 0.16), rgba(5, 150, 105, 0.06) 44%, rgba(255, 255, 255, 0) 70%);
    --label: #0B1324;
    --label-2: #44536A;
    --accent: #0284C7;
    --accent-fill: #0369A1;
    --accent-text: #0369A1;
    --accent-soft: rgba(2, 132, 199, 0.12);
    --ring-ticks: rgba(2, 132, 199, 0.34);
    --cat-body_fat: #D97706;
    --cat-body_fat-bg: rgba(217, 119, 6, 0.12);
    --cat-bmi: #0284C7;
    --cat-bmi-bg: rgba(2, 132, 199, 0.12);
    --cat-muscle: #059669;
    --cat-muscle-bg: rgba(5, 150, 105, 0.12);
    --cat-visceral: #7C3AED;
    --cat-visceral-bg: rgba(124, 58, 237, 0.12);
    --good: #046B4C;
    --good-bg: rgba(5, 150, 105, 0.12);
    --warn: #92400E;
    --warn-bg: rgba(217, 119, 6, 0.13);
    --bad: #9F1239;
    --bad-bg: rgba(190, 18, 60, 0.12);
    --info: #0369A1;
    --info-bg: rgba(3, 105, 161, 0.12);
    --shadow-seg: 0 2px 8px rgba(15, 23, 42, 0.10), 0 0 0 0.5px rgba(15, 23, 42, 0.05);

    position: relative;
    background: var(--surface);
    color: var(--label);
    border-radius: var(--ha-card-border-radius, 24px);
    border: 1px solid var(--ha-card-border-color, var(--hairline));
    box-shadow: var(--card-specular);
    padding: 18px;
    box-sizing: border-box;
    overflow: hidden;
    transition: background-color 0.25s ease, border-color 0.25s ease;
  }

  .card.is-forced {
    --surface: #FFFFFF;
  }

  .card.is-dark {
    /* Dark Spatial Glass palette (WCAG AA >= 4.5:1) */
    --surface: var(--ha-card-background, var(--card-background-color, #0D1526));
    --surface-sub: #080D19;
    --surface-pill: rgba(148, 163, 184, 0.16);
    --surface-glass: rgba(11, 18, 34, 0.84);
    --hairline: rgba(148, 163, 184, 0.16);
    --card-specular: inset 0 1px 0 rgba(255, 255, 255, 0.12);
    --hero-bg: linear-gradient(150deg, #101B33 0%, #0B1222 56%, #081827 100%);
    --hero-glow: radial-gradient(circle at 84% 26%, rgba(34, 211, 238, 0.26), rgba(52, 211, 153, 0.08) 45%, rgba(5, 8, 17, 0) 74%);
    --label: #F8FAFC;
    --label-2: #A5B4CB;
    --accent: #22D3EE;
    --accent-fill: #0891B2;
    --accent-text: #67E8F9;
    --accent-soft: rgba(34, 211, 238, 0.15);
    --ring-ticks: rgba(34, 211, 238, 0.42);
    --cat-body_fat: #FBBF24;
    --cat-body_fat-bg: rgba(251, 191, 36, 0.16);
    --cat-bmi: #22D3EE;
    --cat-bmi-bg: rgba(34, 211, 238, 0.15);
    --cat-muscle: #34D399;
    --cat-muscle-bg: rgba(52, 211, 153, 0.15);
    --cat-visceral: #A78BFA;
    --cat-visceral-bg: rgba(167, 139, 250, 0.16);
    --good: #6EE7B7;
    --good-bg: rgba(16, 185, 129, 0.16);
    --warn: #FCD34D;
    --warn-bg: rgba(245, 158, 11, 0.16);
    --bad: #FDA4AF;
    --bad-bg: rgba(244, 63, 94, 0.16);
    --info: #38BDF8;
    --info-bg: rgba(56, 189, 248, 0.16);
    --shadow-seg: 0 2px 10px rgba(0, 0, 0, 0.42);
  }

  .card.is-dark.is-forced {
    --surface: #0D1526;
  }

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 14px;
  }

  .title-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .title {
    font-size: 16px;
    font-weight: 650;
    letter-spacing: -0.015em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    font-weight: 600;
    padding: 3px 8px;
    border-radius: 999px;
    background: var(--surface-pill);
    color: var(--label-2);
    flex-shrink: 0;
  }

  .status-pill.is-online {
    background: var(--good-bg);
    color: var(--good);
  }

  .status-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
  }

  .status-pill.is-online .status-dot {
    box-shadow: 0 0 0 3px var(--good-bg);
  }

  .header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  /* Sliding Specular Segmented Control */
  .seg {
    position: relative;
    display: inline-grid;
    grid-template-columns: 1fr 1fr;
    padding: 2px;
    border-radius: 999px;
    background: var(--surface-pill);
    user-select: none;
  }

  .seg-thumb {
    position: absolute;
    top: 2px;
    left: 2px;
    width: calc(50% - 2px);
    height: calc(100% - 4px);
    border-radius: 999px;
    background: var(--accent-fill);
    box-shadow: var(--shadow-seg);
    transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
    pointer-events: none;
  }

  .seg[data-unit="jin"] .seg-thumb {
    transform: translateX(100%);
  }

  .seg-btn {
    position: relative;
    z-index: 1;
    border: 0;
    background: transparent;
    color: var(--label-2);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    padding: 4px 10px;
    cursor: pointer;
    border-radius: 999px;
    transition: color 0.2s ease;
    min-width: 44px;
  }

  .seg-btn.is-active {
    color: #FFFFFF;
  }

  .icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    border-radius: 999px;
    border: 0;
    background: var(--surface-pill);
    color: var(--label-2);
    cursor: pointer;
    transition: background-color 0.2s ease, color 0.2s ease, transform 0.18s ease;
  }

  .icon-btn:hover {
    color: var(--accent-text);
    background: var(--accent-soft);
  }

  .icon-btn:active {
    transform: scale(0.92);
  }

  .icon-btn.is-spinning svg {
    animation: spin 0.7s linear infinite;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  /* Responsive Bento Grid */
  .bento {
    display: grid;
    grid-template-columns: 1fr;
    gap: 14px;
  }

  .hero-col,
  .metrics-col {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .hero-card {
    position: relative;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 16px;
    border-radius: 18px;
    background: var(--hero-bg);
    border: 1px solid var(--hairline);
    box-shadow: var(--card-specular);
    cursor: pointer;
    transition: border-color 0.2s ease, transform 0.2s ease;
  }

  .hero-card::before {
    content: "";
    position: absolute;
    inset: 0;
    background: var(--hero-glow);
    pointer-events: none;
  }

  .hero-card > * { position: relative; z-index: 1; }

  .hero-card:hover {
    border-color: var(--accent);
  }

  .hero-main {
    min-width: 0;
    flex: 1;
  }

  .hero-eyebrow {
    font-size: 12px;
    color: var(--label-2);
    margin-bottom: 4px;
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .weight-row {
    display: flex;
    align-items: baseline;
    gap: 6px;
    line-height: 1.05;
  }

  .weight-val {
    font-family: "Outfit", "Plus Jakarta Sans", "PingFang SC", "Noto Sans SC", sans-serif;
    font-size: 40px;
    font-weight: 720;
    letter-spacing: -0.03em;
    font-variant-numeric: tabular-nums;
  }

  .weight-unit {
    font-size: 15px;
    font-weight: 600;
    color: var(--label-2);
  }

  .hero-chips {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    font-weight: 600;
    padding: 3px 9px;
    border-radius: 999px;
    background: var(--surface-pill);
    color: var(--label-2);
    font-variant-numeric: tabular-nums;
  }

  .chip.tone-good { background: var(--good-bg); color: var(--good); }
  .chip.tone-warn { background: var(--warn-bg); color: var(--warn); }
  .chip.tone-bad  { background: var(--bad-bg); color: var(--bad); }
  .chip.tone-info { background: var(--info-bg); color: var(--info); }
  .chip.tone-accent { background: var(--accent-soft); color: var(--accent-text); }

  /* Holographic Orbital SVG Health Score Ring */
  .score-ring {
    position: relative;
    width: 84px;
    height: 84px;
    flex-shrink: 0;
    display: grid;
    place-items: center;
  }

  .score-ring svg {
    width: 84px;
    height: 84px;
    transform: rotate(-90deg);
  }

  .ring-ticks {
    fill: none;
    stroke: var(--ring-ticks);
    stroke-width: 2;
    stroke-dasharray: 1.5 6.2;
    transform-origin: 43px 43px;
    animation: haOrbit 28s linear infinite;
  }

  @keyframes haOrbit {
    to { transform: rotate(360deg); }
  }

  .ring-track {
    fill: none;
    stroke: var(--surface-pill);
    stroke-width: 7;
  }

  .ring-progress {
    fill: none;
    stroke: url(#haScoreGrad);
    stroke-width: 7;
    stroke-linecap: round;
    filter: drop-shadow(0 0 7px var(--accent));
    transition: stroke-dashoffset 0.7s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .ring-progress.is-weight-only {
    stroke: var(--warn);
    stroke-width: 2.5;
    stroke-dasharray: 5 5;
    filter: none;
  }

  .score-center {
    position: absolute;
    text-align: center;
    line-height: 1.1;
  }

  .score-num {
    font-family: "Outfit", "Plus Jakarta Sans", "PingFang SC", "Noto Sans SC", sans-serif;
    font-size: 21px;
    font-weight: 720;
    font-variant-numeric: tabular-nums;
  }

  .score-sub {
    font-size: 11px;
    font-weight: 600;
    color: var(--label-2);
    margin-top: 2px;
  }

  .imp-tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 7px;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent-text);
    font-size: 11px;
    font-weight: 600;
    margin-left: 6px;
  }
  .imp-tag.is-zero {
    background: var(--warn-bg);
    color: var(--warn);
  }

  .vis-leds {
    display: flex;
    align-items: center;
    gap: 2px;
    height: 6px;
    margin-top: 6px;
  }
  .vis-led {
    flex: 1;
    height: 100%;
    border-radius: 2px;
    background: var(--surface-pill);
  }
  .vis-led.on-good { background: var(--good); }
  .vis-led.on-warn { background: var(--warn); }
  .vis-led.on-bad { background: var(--bad); }
  .vis-over {
    font-size: 11px;
    font-weight: 700;
    color: var(--bad);
    margin-left: 3px;
  }

  /* Ideal Weight (-10% ~ +10%) Inline Gauge */
  .ideal-box {
    padding: 12px 14px;
    border-radius: 16px;
    background: var(--surface-sub);
    border: 1px solid var(--hairline);
  }

  .ideal-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
    font-size: 12.5px;
  }

  .ideal-label {
    font-weight: 600;
    color: var(--label);
  }

  .ideal-label span {
    color: var(--accent-text);
    font-variant-numeric: tabular-nums;
    margin-left: 4px;
  }

  .ideal-gap {
    font-weight: 600;
    color: var(--label-2);
    font-variant-numeric: tabular-nums;
  }

  .ideal-track {
    position: relative;
    height: 8px;
    border-radius: 999px;
    background: var(--surface-pill);
    overflow: visible;
  }

  .ideal-zone {
    position: absolute;
    left: 25%;
    width: 50%;
    top: 0;
    bottom: 0;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--accent-soft), var(--good-bg), var(--accent-soft));
    border: 1px solid var(--accent);
    box-sizing: border-box;
  }

  .ideal-center {
    position: absolute;
    left: 50%;
    top: -2px;
    bottom: -2px;
    width: 2px;
    border-radius: 2px;
    background: var(--good);
    transform: translateX(-50%);
  }

  .ideal-pin {
    position: absolute;
    top: 50%;
    width: 13px;
    height: 13px;
    border-radius: 50%;
    background: var(--accent);
    border: 2.5px solid var(--surface);
    box-shadow: 0 0 0 3px var(--accent-soft), 0 0 10px var(--accent);
    transform: translate(-50%, -50%);
    transition: left 0.45s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .ideal-ticks {
    display: flex;
    justify-content: space-between;
    font-size: 10.5px;
    color: var(--label-2);
    margin-top: 5px;
    font-variant-numeric: tabular-nums;
  }

  /* 4 Core Metrics Grid */
  .metrics-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .metric-tile {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px 13px;
    border-radius: 16px;
    background: var(--surface-sub);
    border: 1px solid var(--hairline);
    text-align: left;
    color: inherit;
    font: inherit;
    cursor: pointer;
    transition: border-color 0.2s ease, background-color 0.2s ease, transform 0.16s ease;
  }

  .metric-tile:hover {
    border-color: var(--accent);
  }

  .metric-tile:active {
    transform: scale(0.98);
  }

  .metric-tile.is-selected {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .metric-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .metric-head-left {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .metric-ic {
    width: 24px;
    height: 24px;
    border-radius: 8px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .metric-ic.cat-body_fat { background: var(--cat-body_fat-bg); color: var(--cat-body_fat); }
  .metric-ic.cat-bmi { background: var(--cat-bmi-bg); color: var(--cat-bmi); }
  .metric-ic.cat-muscle { background: var(--cat-muscle-bg); color: var(--cat-muscle); }
  .metric-ic.cat-visceral { background: var(--cat-visceral-bg); color: var(--cat-visceral); }

  .metric-name {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--label-2);
  }

  .badge {
    font-size: 10.5px;
    font-weight: 650;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--surface-pill);
    color: var(--label-2);
  }

  .badge.tone-good { background: var(--good-bg); color: var(--good); }
  .badge.tone-warn { background: var(--warn-bg); color: var(--warn); }
  .badge.tone-bad  { background: var(--bad-bg); color: var(--bad); }
  .badge.tone-info { background: var(--info-bg); color: var(--info); }

  .metric-val-row {
    display: flex;
    align-items: baseline;
    gap: 3px;
  }

  .metric-val {
    font-size: 22px;
    font-weight: 700;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }

  .metric-unit {
    font-size: 12px;
    font-weight: 600;
    color: var(--label-2);
  }

  .mini-bar {
    position: relative;
    height: 5px;
    border-radius: 999px;
    background: linear-gradient(
      90deg,
      var(--info) 0%,
      var(--info) 22%,
      var(--good) 24%,
      var(--good) 58%,
      var(--warn) 60%,
      var(--warn) 82%,
      var(--bad) 84%,
      var(--bad) 100%
    );
    opacity: 0.78;
    margin-top: 2px;
  }

  .mini-pin {
    position: absolute;
    top: 50%;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--label);
    border: 2px solid var(--surface);
    transform: translate(-50%, -50%);
    transition: left 0.4s cubic-bezier(0.22, 1, 0.36, 1);
  }

  /* Expandable Metric Detail Drawer */
  .drawer {
    padding: 13px 14px;
    border-radius: 16px;
    background: var(--surface-sub);
    border: 1px solid var(--accent);
    animation: fadeSlide 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  }

  @keyframes fadeSlide {
    from { opacity: 0; transform: translateY(-4px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  .drawer-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }

  .drawer-title {
    font-size: 13.5px;
    font-weight: 650;
  }

  .drawer-close {
    border: 0;
    background: transparent;
    color: var(--label-2);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    padding: 2px 6px;
    border-radius: 8px;
  }

  .drawer-close:hover {
    color: var(--label);
    background: var(--surface-pill);
  }

  .drawer-desc {
    font-size: 12.5px;
    line-height: 1.5;
    color: var(--label-2);
    margin: 0 0 8px;
  }

  .drawer-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 12px;
    color: var(--accent-text);
    font-weight: 600;
  }

  .drawer-link {
    border: 0;
    background: var(--accent-fill);
    color: #FFFFFF;
    font: inherit;
    font-size: 11.5px;
    font-weight: 600;
    padding: 5px 11px;
    border-radius: 999px;
    cursor: pointer;
  }

  .drawer-link:hover {
    opacity: 0.92;
  }

  /* 14-point SVG Sparkline */
  .spark-box {
    padding: 12px 14px 10px;
    border-radius: 16px;
    background: var(--surface-sub);
    border: 1px solid var(--hairline);
  }

  .spark-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 4px;
    font-size: 12px;
  }

  .spark-title {
    font-weight: 600;
    color: var(--label-2);
  }

  .spark-readout {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    font-variant-numeric: tabular-nums;
  }

  .spark-readout strong {
    color: var(--label);
    font-weight: 700;
  }

  .spark-bmi {
    color: var(--accent-text);
    font-weight: 600;
  }

  .spark-date {
    color: var(--label-2);
    font-size: 11px;
  }

  .spark-svg {
    width: 100%;
    height: auto;
    display: block;
    overflow: visible;
  }

  .spark-line {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .spark-ideal-line {
    stroke: var(--accent-text);
    stroke-width: 1.2;
    stroke-dasharray: 4 3;
    opacity: 0.65;
  }

  .spark-ideal-label {
    fill: var(--accent-text);
    font-size: 9.5px;
    font-weight: 600;
  }

  .spark-hit {
    fill: transparent;
    cursor: pointer;
  }

  .spark-dot {
    fill: var(--surface);
    stroke: var(--accent);
    stroke-width: 2;
    pointer-events: none;
    transition: r 0.16s ease;
  }

  .spark-dot.is-weight-only {
    stroke: var(--warn);
  }

  .spark-dot.is-active {
    fill: var(--accent-fill);
    stroke: var(--surface);
    stroke-width: 2;
  }

  /* 4-Segment Tissue Composition Bar */
  .comp-box {
    padding: 11px 13px;
    border-radius: 16px;
    background: var(--surface-sub);
    border: 1px solid var(--hairline);
  }
  .comp-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin-bottom: 8px;
    font-size: 12px;
  }
  .comp-title { font-weight: 600; color: var(--label); }
  .comp-sub { font-size: 11px; color: var(--label-2); }
  .comp-bar {
    display: flex;
    gap: 3px;
    height: 8px;
    border-radius: 999px;
    overflow: hidden;
    margin-bottom: 8px;
  }
  .comp-seg { height: 100%; border-radius: 3px; }
  .comp-seg.c-water { background: var(--accent); }
  .comp-seg.c-protein { background: var(--cat-muscle); }
  .comp-seg.c-fat { background: var(--cat-body_fat); }
  .comp-seg.c-bone { background: var(--cat-visceral); }
  .comp-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    font-size: 11px;
    color: var(--label-2);
    font-variant-numeric: tabular-nums;
  }
  .comp-leg-item { display: inline-flex; align-items: center; gap: 4px; }
  .comp-dot { width: 7px; height: 7px; border-radius: 50%; }
  .comp-dot.c-water { background: var(--accent); }
  .comp-dot.c-protein { background: var(--cat-muscle); }
  .comp-dot.c-fat { background: var(--cat-body_fat); }
  .comp-dot.c-bone { background: var(--cat-visceral); }

  .spark-axis {
    fill: var(--label-2);
    font-size: 10px;
    font-variant-numeric: tabular-nums;
  }

  .spark-empty {
    font-size: 12px;
    color: var(--label-2);
    text-align: center;
    padding: 12px 0;
  }

  /* Secondary Metabolic Pills */
  .secondary-row {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
  }

  .sec-pill {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    padding: 6px 10px;
    border-radius: 12px;
    background: var(--surface-sub);
    border: 1px solid var(--hairline);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .sec-k {
    color: var(--label-2);
    font-weight: 500;
  }

  .sec-v {
    color: var(--label);
    font-weight: 650;
  }

  .contact-warn {
    padding: 9px 12px;
    border-radius: 12px;
    background: var(--warn-bg);
    color: var(--warn);
    font-size: 12px;
    font-weight: 600;
  }

  .empty-state {
    padding: 26px 12px;
    text-align: center;
    color: var(--label-2);
    font-size: 13px;
    line-height: 1.6;
  }

  /* @container Responsive Breakpoints */
  @container (max-width: 360px) {
    .card { padding: 14px; }
    .hero-card { flex-direction: column; align-items: flex-start; }
    .weight-val { font-size: 34px; }
    .score-ring { width: 66px; height: 66px; }
    .score-ring svg { width: 66px; height: 66px; }
    .score-num { font-size: 17px; }
  }

  @container (min-width: 620px) {
    .bento {
      grid-template-columns: minmax(270px, 1.05fr) minmax(270px, 1fr);
      align-items: start;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      transition-duration: 0.01ms !important;
    }
  }
`;

class PhicommScaleCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
    this._unit = "kg";
    this._selectedMetric = null;
    this._selectedPointIdx = null;
    this._refreshing = false;
    this._lastSig = "";
  }

  static getConfigElement() {
    return document.createElement("phicomm-scale-card-editor");
  }

  static getStubConfig(hass) {
    const entities = hass ? Object.keys(hass.states) : [];
    const weightEntity =
      entities.find((e) => e.startsWith("sensor.") && e.includes("phicomm") && e.endsWith("_weight")) ||
      entities.find((e) => e.startsWith("sensor.") && e.endsWith("_weight")) ||
      "sensor.fei_xun_s7_ti_zhi_cheng_weight";
    return {
      entity: weightEntity,
      title: "脂商秤",
      unit: "kg",
      show_sparkline: true,
      show_secondary: true,
    };
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error("请在卡片配置中指定体重传感器实体 (entity)");
    }
    this._config = {
      title: "",
      unit: "kg",
      theme: "auto",
      show_sparkline: true,
      show_secondary: true,
      ...config,
    };
    try {
      const saved = localStorage.getItem(`${UNIT_STORAGE_KEY}:${this._config.entity}`);
      this._unit = saved === "jin" || saved === "kg" ? saved : this._config.unit === "jin" ? "jin" : "kg";
    } catch (_) {
      this._unit = this._config.unit === "jin" ? "jin" : "kg";
    }
    this._lastSig = "";
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    const stateObj = hass?.states?.[this._config.entity];
    const isDark = this._resolveDarkMode();
    const sig = JSON.stringify([
      stateObj?.state,
      stateObj?.last_updated,
      stateObj?.attributes?.measured_at,
      stateObj?.attributes?.scale_online,
      stateObj?.attributes?.recent_points?.length,
      isDark,
      this._unit,
      this._selectedMetric,
      this._selectedPointIdx,
      this._refreshing,
    ]);
    if (sig !== this._lastSig) {
      this._lastSig = sig;
      this._render();
    }
  }

  getCardSize() {
    return this._config.show_sparkline === false ? 4 : 6;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: 5, min_rows: 4 };
  }

  _resolveDarkMode() {
    if (this._config.theme === "dark") return true;
    if (this._config.theme === "light") return false;
    if (this._hass?.themes && typeof this._hass.themes.darkMode === "boolean") {
      return this._hass.themes.darkMode;
    }
    return Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  }

  _discoverSiblingEntity(domain, suffixes) {
    const base = String(this._config.entity || "");
    if (!base.includes(".") || !this._hass?.states) return null;
    const objId = base.split(".")[1].replace(/_weight$/, "");
    const list = Array.isArray(suffixes) ? suffixes : [suffixes];
    for (const sfx of list) {
      const candidate = `${domain}.${objId}_${sfx}`;
      if (this._hass.states[candidate]) return candidate;
    }
    return null;
  }

  _openMoreInfo(entityId) {
    if (!entityId) return;
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId },
      })
    );
  }

  async _triggerRefresh() {
    const btnEntity =
      this._config.refresh_entity || this._discoverSiblingEntity("button", "refresh_now");
    if (!btnEntity || !this._hass) {
      this._openMoreInfo(this._config.entity);
      return;
    }
    this._refreshing = true;
    this._render();
    try {
      await this._hass.callService("button", "press", { entity_id: btnEntity });
    } catch (_) {
      // Fallback gracefully
    } finally {
      setTimeout(() => {
        this._refreshing = false;
        this._render();
      }, 650);
    }
  }

  _setUnit(unit) {
    if (unit !== "kg" && unit !== "jin") return;
    if (this._unit === unit) return;
    this._unit = unit;
    try {
      localStorage.setItem(`${UNIT_STORAGE_KEY}:${this._config.entity}`, unit);
    } catch (_) {
      // Ignore storage restrictions
    }
    this._lastSig = "";
    this._render();
  }

  _render() {
    if (!this.shadowRoot) return;
    const isDark = this._resolveDarkMode();
    const isForced = this._config.theme === "dark" || this._config.theme === "light";
    const cardCls = `card ${isDark ? "is-dark" : ""} ${isForced ? "is-forced" : ""}`.trim();
    const stateObj = this._hass?.states?.[this._config.entity];

    if (!stateObj) {
      this.shadowRoot.innerHTML = `
        <style>${CARD_STYLES}</style>
        <div class="${cardCls}">
          <div class="empty-state">
            未找到实体 <code>${escapeHtml(this._config.entity)}</code><br/>
            请先在「设置 → 设备与服务」中配置 Phicomm Scale Gateway 集成，或在卡片设置中选择正确的体重传感器。
          </div>
        </div>
      `;
      return;
    }

    const attrs = stateObj.attributes || {};
    const title = this._config.title || attrs.friendly_name?.replace(/\s*(体重|Weight)$/i, "") || "脂商秤";
    const weightKg = toNum(stateObj.state);
    const idealKg = toNum(attrs.ideal_weight_kg);
    const deltaKg = toNum(attrs.delta_kg);
    const score = toNum(attrs.body_score);
    const bmi = toNum(attrs.bmi);
    const bodyFat = toNum(attrs.body_fat_percent);
    const muscleKg = toNum(attrs.muscle_kg);
    const visceral = toNum(attrs.visceral_level);
    const waterPct = toNum(attrs.water_percent);
    const proteinPct = toNum(attrs.protein_percent);
    const boneKg = toNum(attrs.bone_kg);
    const bmr = toNum(attrs.bmr_kcal);
    const metaAge = toNum(attrs.metabolic_age);
    const sex = String(attrs.profile_sex || "male").toLowerCase();
    const heightCm = toNum(attrs.profile_height_cm) || 170;
    const online = Boolean(attrs.scale_online);
    const bodyType = attrs.body_type || "";
    const unitLabel = this._unit === "jin" ? "斤" : "公斤";

    // Delta chip
    const deltaInfo = formatDelta(deltaKg, this._unit);

    // Ideal weight (-10% ~ +10% clinical band mapped onto 25%..75% of track; -20%..+20% total)
    let idealHtml = "";
    if (isNum(idealKg) && isNum(weightKg)) {
      const ratioPct = ((weightKg - idealKg) / idealKg) * 100;
      const pinLeft = clampPct(ratioPct, -20, 20);
      const diff = weightKg - idealKg;
      const absDiff = Math.abs(diff);
      const inBand = Math.abs(ratioPct) <= 10;
      const gapText = inBand
        ? `处于理想区间 (${ratioPct >= 0 ? "+" : ""}${ratioPct.toFixed(1)}%)`
        : `距理想 ${diff > 0 ? "+" : "−"}${this._unit === "jin" ? (absDiff * 2).toFixed(1) : absDiff.toFixed(2)} ${unitLabel}`;
      const lowBand = formatIdealWeight(idealKg * 0.9, this._unit);
      const highBand = formatIdealWeight(idealKg * 1.1, this._unit);
      idealHtml = `
        <div class="ideal-box">
          <div class="ideal-head">
            <span class="ideal-label">理想体重<span>${formatIdealWeight(idealKg, this._unit)} ${unitLabel}</span></span>
            <span class="ideal-gap">${escapeHtml(gapText)}</span>
          </div>
          <div class="ideal-track">
            <div class="ideal-zone"></div>
            <div class="ideal-center"></div>
            <div class="ideal-pin" style="left:${pinLeft.toFixed(1)}%"></div>
          </div>
          <div class="ideal-ticks">
            <span>−10% (${lowBand})</span>
            <span>理想标准</span>
            <span>+10% (${highBand})</span>
          </div>
        </div>
      `;
    }

    // Score ring geometry (r = 32, circumference = 201.06)
    const circ = 2 * Math.PI * 32;
    const scoreClamped = isNum(score) ? Math.max(0, Math.min(100, score)) : 0;
    const dashOffset = circ * (1 - scoreClamped / 100);

    // 4 Core Metrics
    const coreList = [
      { meta: METRIC_META.body_fat, value: bodyFat, fmt: isNum(bodyFat) ? bodyFat.toFixed(1) : "--" },
      { meta: METRIC_META.bmi, value: bmi, fmt: isNum(bmi) ? bmi.toFixed(1) : "--" },
      { meta: METRIC_META.muscle, value: muscleKg, fmt: isNum(muscleKg) ? muscleKg.toFixed(2) : "--" },
      { meta: METRIC_META.visceral, value: visceral, fmt: isNum(visceral) ? visceral.toFixed(1) : "--" },
    ];

    const tilesHtml = coreList
      .map(({ meta, value, fmt }) => {
        const evalRes = isNum(value) ? meta.evaluate(value, sex, heightCm) : null;
        const selected = this._selectedMetric === meta.key;
        let barHtml = `<div class="mini-bar">${evalRes ? `<div class="mini-pin" style="left:${evalRes.pos.toFixed(1)}%"></div>` : ""}</div>`;
        if (meta.key === "visceral") {
          const vInt = isNum(value) ? Math.round(value) : 0;
          const segs = Array.from({ length: 15 }, (_, idx) => {
            const lv = idx + 1;
            const cls = lv <= vInt ? (lv <= 9 ? "on-good" : lv <= 14 ? "on-warn" : "on-bad") : "";
            return `<span class="vis-led ${cls}"></span>`;
          }).join("");
          const over = vInt > 15 ? `<span class="vis-over">+${vInt - 15}</span>` : "";
          barHtml = `<div class="vis-leds" aria-hidden="true">${segs}${over}</div>`;
        }
        return `
          <button type="button" class="metric-tile ${selected ? "is-selected" : ""}" data-metric="${meta.key}">
            <div class="metric-top">
              <span class="metric-head-left">
                <span class="metric-ic cat-${meta.key}" aria-hidden="true">${METRIC_ICONS[meta.key] || ""}</span>
                <span class="metric-name">${meta.label}</span>
              </span>
              ${evalRes ? `<span class="badge tone-${evalRes.tone}">${evalRes.label}</span>` : `<span class="badge">待测</span>`}
            </div>
            <div class="metric-val-row">
              <span class="metric-val">${fmt}</span>
              ${meta.unit ? `<span class="metric-unit">${meta.unit}</span>` : ""}
            </div>
            ${barHtml}
          </button>
        `;
      })
      .join("");

    // Expandable metric detail drawer
    let drawerHtml = "";
    if (this._selectedMetric && METRIC_META[this._selectedMetric]) {
      const m = METRIC_META[this._selectedMetric];
      const range = m.getRange(sex, heightCm);
      const siblingId = this._discoverSiblingEntity("sensor", m.suffixes);
      let drawerVisHtml = "";
      if (m.key === "visceral" && isNum(visceral)) {
        const vInt = Math.round(visceral);
        const segs = Array.from({ length: 15 }, (_, idx) => {
          const lv = idx + 1;
          const cls = lv <= vInt ? (lv <= 9 ? "on-good" : lv <= 14 ? "on-warn" : "on-bad") : "";
          return `<span class="vis-led ${cls}"></span>`;
        }).join("");
        const over = vInt > 15 ? `<span class="vis-over">+${vInt - 15}</span>` : "";
        drawerVisHtml = `<div class="vis-leds" style="margin:0 0 8px" aria-hidden="true">${segs}${over}</div>`;
      }
      drawerHtml = `
        <div class="drawer" role="region" aria-label="${m.label} 详情">
          <div class="drawer-head">
            <span class="drawer-title">${m.label} · 参考说明</span>
            <button type="button" class="drawer-close" data-action="close-drawer">收起</button>
          </div>
          ${drawerVisHtml}
          <p class="drawer-desc">${escapeHtml(m.summary)}</p>
          <div class="drawer-foot">
            <span>${escapeHtml(range.text)}</span>
            ${
              siblingId
                ? `<button type="button" class="drawer-link" data-more-info="${escapeHtml(siblingId)}">查看历史曲线</button>`
                : ""
            }
          </div>
        </div>
      `;
    }

    // Contact warning: distinguish weight-only vs feet-only BIA estimation
    const contactWarnHtml =
      attrs.has_body_fat === false
        ? `<div class="contact-warn">本次仅记录了体重与 BMI，未检测到体脂数据；请赤脚站稳电极片并双手轻握手柄测量。</div>`
        : attrs.contact === "feet_only"
          ? `<div class="contact-warn">本次未握紧手柄电极，当前体成分仅通过脚部电极估算；双手轻握手柄且双臂微离身体，读数更稳定。</div>`
          : "";

    // 4-Segment Tissue Composition Bar
    const fatMassKg = toNum(attrs.fat_mass_kg) ?? (isNum(weightKg) && isNum(bodyFat) ? (weightKg * bodyFat) / 100 : null);
    const waterKg = isNum(weightKg) && isNum(waterPct) ? (weightKg * waterPct) / 100 : null;
    const proteinKg = isNum(weightKg) && isNum(proteinPct) ? (weightKg * proteinPct) / 100 : null;
    let compHtml = "";
    if (attrs.has_body_fat !== false && isNum(waterKg) && isNum(fatMassKg) && isNum(boneKg) && isNum(weightKg) && weightKg > 0) {
      const pKg = isNum(proteinKg) ? proteinKg : Math.max(2, weightKg - waterKg - fatMassKg - boneKg);
      const tot = Math.max(1, waterKg + pKg + fatMassKg + boneKg);
      const parts = [
        { k: "water", name: "水分", kg: waterKg, pct: (waterKg / tot) * 100 },
        { k: "protein", name: "蛋白质", kg: pKg, pct: (pKg / tot) * 100 },
        { k: "fat", name: "脂肪", kg: fatMassKg, pct: (fatMassKg / tot) * 100 },
        { k: "bone", name: "骨量", kg: boneKg, pct: (boneKg / tot) * 100 },
      ];
      compHtml = `
        <div class="comp-box">
          <div class="comp-head">
            <span class="comp-title">身体组织构成</span>
            <span class="comp-sub">固定公斤计</span>
          </div>
          <div class="comp-bar" aria-hidden="true">
            ${parts.map((p) => `<span class="comp-seg c-${p.k}" style="width:${p.pct.toFixed(1)}%"></span>`).join("")}
          </div>
          <div class="comp-legend">
            ${parts.map((p) => `<span class="comp-leg-item"><span class="comp-dot c-${p.k}"></span>${p.name} ${p.kg.toFixed(1)} 公斤</span>`).join("")}
          </div>
        </div>
      `;
    }

    // Sparkline
    const sparkHtml =
      this._config.show_sparkline !== false
        ? `<div class="spark-box">${buildSparklineSvg(
            attrs.recent_points || [],
            idealKg,
            this._unit,
            this._selectedPointIdx
          )}</div>`
        : "";

    // Secondary metabolic pills
    const secItems = [
      isNum(waterPct) ? ["水分", `${waterPct.toFixed(1)}%`] : null,
      isNum(proteinPct) ? ["蛋白质", `${proteinPct.toFixed(1)}%`] : null,
      isNum(boneKg) ? ["骨量", `${boneKg.toFixed(2)} 公斤`] : null,
      isNum(bmr) ? ["基础代谢", `${Math.round(bmr)} kcal`] : null,
      isNum(metaAge) ? ["体年龄", `${Math.round(metaAge)} 岁`] : null,
    ].filter(Boolean);

    const secondaryHtml =
      this._config.show_secondary !== false && secItems.length > 0
        ? `<div class="secondary-row">${secItems
            .map(([k, v]) => `<div class="sec-pill"><span class="sec-k">${k}</span><span class="sec-v">${v}</span></div>`)
            .join("")}</div>`
        : "";

    const hasBio = attrs.has_body_fat !== false && isNum(score);
    const impTagHtml = attrs.has_body_fat === false
      ? `<span class="imp-tag is-zero">仅测体重</span>`
      : "";

    this.shadowRoot.innerHTML = `
      <style>${CARD_STYLES}</style>
      <div class="${cardCls}">
        <div class="header">
          <div class="title-wrap">
            <span class="title">${escapeHtml(title)}</span>
            <span class="status-pill ${online ? "is-online" : ""}">
              <span class="status-dot"></span>${online ? "在线" : "待机"}
            </span>
          </div>
          <div class="header-actions">
            <div class="seg" data-unit="${this._unit}" role="group" aria-label="切换体重单位">
              <div class="seg-thumb"></div>
              <button type="button" class="seg-btn ${this._unit === "kg" ? "is-active" : ""}" data-unit-btn="kg">公斤</button>
              <button type="button" class="seg-btn ${this._unit === "jin" ? "is-active" : ""}" data-unit-btn="jin">斤</button>
            </div>
            <button type="button" class="icon-btn ${this._refreshing ? "is-spinning" : ""}" data-action="refresh" title="立即同步" aria-label="立即同步">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <polyline points="21 3 21 9 15 9" />
              </svg>
            </button>
          </div>
        </div>

        <div class="bento">
          <div class="hero-col">
            <div class="hero-card" data-action="hero-info" role="button" tabindex="0" aria-label="查看体重详细历史">
              <div class="hero-main">
                <div class="hero-eyebrow">
                  <span>${escapeHtml(formatTimestamp(attrs.measured_at))}</span>${impTagHtml}
                </div>
                <div class="weight-row">
                  <span class="weight-val">${formatWeight(weightKg, this._unit)}</span>
                  <span class="weight-unit">${unitLabel}</span>
                </div>
                <div class="hero-chips">
                  ${deltaInfo ? `<span class="chip tone-${deltaInfo.tone}">较上次 ${escapeHtml(deltaInfo.text)}</span>` : ""}
                  ${bodyType ? `<span class="chip tone-accent">${escapeHtml(bodyType)}</span>` : ""}
                </div>
              </div>
              <div class="score-ring" aria-label="健康评分 ${isNum(score) ? Math.round(score) : "暂无"} 分">
                <svg viewBox="0 0 86 86">
                  <defs>
                    <linearGradient id="haScoreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stop-color="var(--accent)" />
                      <stop offset="100%" stop-color="var(--good)" />
                    </linearGradient>
                  </defs>
                  <circle class="ring-ticks" cx="43" cy="43" r="39" />
                  <circle class="ring-track" cx="43" cy="43" r="32" />
                  <circle class="ring-progress ${hasBio ? "" : "is-weight-only"}" cx="43" cy="43" r="32"
                    stroke-dasharray="${hasBio ? circ.toFixed(1) : "5 5"}"
                    stroke-dashoffset="${hasBio ? dashOffset.toFixed(1) : "0"}" />
                </svg>
                <div class="score-center">
                  <div class="score-num">${isNum(score) ? Math.round(score) : "--"}</div>
                  <div class="score-sub">${hasBio ? scoreGrade(score) : "仅称重"}</div>
                </div>
              </div>
            </div>

            ${idealHtml}
            ${contactWarnHtml}
            ${sparkHtml}
          </div>

          <div class="metrics-col">
            <div class="metrics-grid">${tilesHtml}</div>
            ${drawerHtml}
            ${compHtml}
            ${secondaryHtml}
          </div>
        </div>
      </div>
    `;

    this._bindEvents();
  }

  _bindEvents() {
    const root = this.shadowRoot;
    if (!root) return;

    root.querySelectorAll("[data-unit-btn]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this._setUnit(btn.getAttribute("data-unit-btn"));
      });
    });

    const refreshBtn = root.querySelector('[data-action="refresh"]');
    if (refreshBtn) {
      refreshBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this._triggerRefresh();
      });
    }

    const hero = root.querySelector('[data-action="hero-info"]');
    if (hero) {
      hero.addEventListener("click", () => this._openMoreInfo(this._config.entity));
      hero.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          this._openMoreInfo(this._config.entity);
        }
      });
    }

    root.querySelectorAll("[data-metric]").forEach((tile) => {
      tile.addEventListener("click", () => {
        const key = tile.getAttribute("data-metric");
        this._selectedMetric = this._selectedMetric === key ? null : key;
        this._lastSig = "";
        this._render();
      });
    });

    const closeDrawer = root.querySelector('[data-action="close-drawer"]');
    if (closeDrawer) {
      closeDrawer.addEventListener("click", () => {
        this._selectedMetric = null;
        this._lastSig = "";
        this._render();
      });
    }

    root.querySelectorAll("[data-more-info]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this._openMoreInfo(btn.getAttribute("data-more-info"));
      });
    });

    root.querySelectorAll(".spark-pt").forEach((pt) => {
      const idx = Number(pt.getAttribute("data-idx"));
      const select = () => {
        if (this._selectedPointIdx !== idx) {
          this._selectedPointIdx = idx;
          this._lastSig = "";
          this._render();
        }
      };
      pt.addEventListener("click", select);
      pt.addEventListener("mouseenter", select);
    });
  }
}

class PhicommScaleCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
  }

  setConfig(config) {
    this._config = { ...config };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.shadowRoot.innerHTML) {
      this._render();
    }
  }

  _emit(patch) {
    this._config = { ...this._config, ...patch };
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        bubbles: true,
        composed: true,
        detail: { config: this._config },
      })
    );
  }

  _render() {
    const states = this._hass?.states || {};
    const sensors = Object.keys(states).filter((id) => id.startsWith("sensor.")).sort();
    const buttons = Object.keys(states).filter((id) => id.startsWith("button.")).sort();
    const c = this._config;

    this.shadowRoot.innerHTML = `
      <style>
        .ed { display: grid; gap: 12px; padding: 6px 0; font-family: "Plus Jakarta Sans", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", -apple-system, sans-serif; }
        .row { display: grid; gap: 5px; }
        label { font-size: 12.5px; font-weight: 600; color: var(--primary-text-color); }
        input[type="text"], select {
          width: 100%; box-sizing: border-box; padding: 9px 11px; border-radius: 10px;
          border: 1px solid var(--divider-color, #d1d5db); background: var(--card-background-color, #fff);
          color: var(--primary-text-color); font: inherit; font-size: 13.5px;
        }
        .checks { display: flex; flex-wrap: wrap; gap: 16px; padding-top: 4px; }
        .chk { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer; }
      </style>
      <div class="ed">
        <div class="row">
          <label>体重传感器实体 (entity)</label>
          <input type="text" list="phicomm-sensors" data-field="entity" value="${escapeHtml(c.entity || "")}" placeholder="sensor.fei_xun_s7_ti_zhi_cheng_weight" />
          <datalist id="phicomm-sensors">${sensors.map((s) => `<option value="${escapeHtml(s)}"></option>`).join("")}</datalist>
        </div>
        <div class="row">
          <label>卡片标题 (可选)</label>
          <input type="text" data-field="title" value="${escapeHtml(c.title || "")}" placeholder="脂商秤" />
        </div>
        <div class="row">
          <label>同步按钮实体 (可选，留空自动推断)</label>
          <input type="text" list="phicomm-buttons" data-field="refresh_entity" value="${escapeHtml(c.refresh_entity || "")}" placeholder="button.fei_xun_s7_ti_zhi_cheng_refresh_now" />
          <datalist id="phicomm-buttons">${buttons.map((b) => `<option value="${escapeHtml(b)}"></option>`).join("")}</datalist>
        </div>
        <div class="row">
          <label>默认单位</label>
          <select data-field="unit">
            <option value="kg" ${c.unit !== "jin" ? "selected" : ""}>公斤</option>
            <option value="jin" ${c.unit === "jin" ? "selected" : ""}>斤</option>
          </select>
        </div>
        <div class="row">
          <label>外观主题</label>
          <select data-field="theme">
            <option value="auto" ${!c.theme || c.theme === "auto" ? "selected" : ""}>跟随 Home Assistant 自动切换</option>
            <option value="light" ${c.theme === "light" ? "selected" : ""}>始终浅色</option>
            <option value="dark" ${c.theme === "dark" ? "selected" : ""}>始终深色</option>
          </select>
        </div>
        <div class="checks">
          <label class="chk">
            <input type="checkbox" data-check="show_sparkline" ${c.show_sparkline !== false ? "checked" : ""} />
            显示 14 次趋势微图
          </label>
          <label class="chk">
            <input type="checkbox" data-check="show_secondary" ${c.show_secondary !== false ? "checked" : ""} />
            显示底部辅助代谢指标
          </label>
        </div>
      </div>
    `;

    this.shadowRoot.querySelectorAll("[data-field]").forEach((el) => {
      el.addEventListener("change", () => {
        this._emit({ [el.getAttribute("data-field")]: el.value });
      });
    });

    this.shadowRoot.querySelectorAll("[data-check]").forEach((el) => {
      el.addEventListener("change", () => {
        this._emit({ [el.getAttribute("data-check")]: el.checked });
      });
    });
  }
}

if (!customElements.get("phicomm-scale-card")) {
  customElements.define("phicomm-scale-card", PhicommScaleCard);
}
if (!customElements.get("phicomm-scale-card-editor")) {
  customElements.define("phicomm-scale-card-editor", PhicommScaleCardEditor);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "phicomm-scale-card")) {
  window.customCards.push({
    type: "phicomm-scale-card",
    name: "脂商秤 (Phicomm S7/S7P)",
    description: `脂商秤自定义卡片 v${CARD_VERSION} · 一秤两测，支持深浅色自动适配、理想体重区间、评分环、组织构成条与 14 点趋势微图`,
    preview: true,
  });
}
