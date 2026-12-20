(function () {
  "use strict";

  var STORAGE_GATEWAY = "s7.gateway";
  var STORAGE_TOKEN = "s7.token";
  var STORAGE_UNIT = "s7.unit";
  var STORAGE_THEME = "s7.theme";
  var STORAGE_DEMO = "s7.demo";

  var CORE_ICONS = {
    body_fat_percent: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2c-3.2 4.3-6 7.5-6 11a6 6 0 1 0 12 0c0-3.5-2.8-6.7-6-11Z"/></svg>',
    bmi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16M7 8v8M12 6v12M17 9v6"/></svg>',
    muscle_kg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 3L4.5 13.5H12L11 21l8.5-10.5H12L13 3Z"/></svg>',
    visceral_level: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/></svg>'
  };

  var SCREEN_POINTS = 14;
  var INITIAL_BATCH = SCREEN_POINTS * 2;
  var OLDER_BATCH = SCREEN_POINTS * 2;
  var REDUCED_MOTION = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var PAGE_TITLES = {
    home: "测量总览",
    trends: "趋势分析",
    history: "历史记录",
    settings: "设备与档案"
  };

  var TREND_SERIES = {
    weight_kg: { key: "weight_kg", label: "体重", digits: 2, jinDigits: 1, cssVar: "--series-weight", mass: true, unit: "公斤", better: "neutral" },
    bmi: { key: "bmi", label: "BMI", digits: 1, cssVar: "--series-bmi", mass: false, unit: "", better: "down" },
    body_fat_percent: { key: "body_fat_percent", label: "体脂率", digits: 1, cssVar: "--series-fat", mass: false, unit: "%", better: "down" },
    muscle_kg: { key: "muscle_kg", label: "肌肉量", digits: 2, cssVar: "--series-muscle", mass: false, unit: "公斤", better: "up" },
    visceral_level: { key: "visceral_level", label: "内脏脂肪", digits: 1, cssVar: "--series-visceral", mass: false, unit: "级", better: "down" }
  };

  var FIELDS = {
    weight_kg: { key: "weight_kg", label: "体重", unit: "公斤", digits: 2, jinDigits: 1, mass: true, better: "neutral" },
    body_fat_percent: { key: "body_fat_percent", label: "体脂率", unit: "%", digits: 1, mass: false, better: "down" },
    fat_mass_kg: { key: "fat_mass_kg", label: "脂肪量", unit: "公斤", digits: 2, mass: false, better: "down" },
    lbm_kg: { key: "lbm_kg", label: "去脂体重", unit: "公斤", digits: 2, mass: false, better: "up" },
    fat_grade: { key: "fat_grade", label: "体脂等级", unit: "", digits: 0, kind: "text", better: "neutral" },
    visceral_level: { key: "visceral_level", label: "内脏脂肪", unit: "级", digits: 1, mass: false, better: "down" },
    muscle_percent: { key: "muscle_percent", label: "肌肉率", unit: "%", digits: 1, mass: false, better: "up" },
    muscle_kg: { key: "muscle_kg", label: "肌肉量", unit: "公斤", digits: 2, mass: false, better: "up" },
    skeletal_muscle_kg: { key: "skeletal_muscle_kg", label: "骨骼肌量", unit: "公斤", digits: 2, mass: false, better: "up" },
    bone_kg: { key: "bone_kg", label: "骨量", unit: "公斤", digits: 2, mass: false, better: "up" },
    water_percent: { key: "water_percent", label: "水分率", unit: "%", digits: 1, mass: false, better: "up" },
    water_kg: { key: "water_kg", label: "水分量", unit: "公斤", digits: 2, mass: false, better: "up" },
    protein_percent: { key: "protein_percent", label: "蛋白质率", unit: "%", digits: 1, mass: false, better: "up" },
    protein_kg: { key: "protein_kg", label: "蛋白质量", unit: "公斤", digits: 2, mass: false, better: "up" },
    bmi: { key: "bmi", label: "BMI", unit: "", digits: 1, mass: false, better: "down" },
    ideal_weight_kg: { key: "ideal_weight_kg", label: "理想体重", unit: "公斤", digits: 1, jinDigits: 1, mass: true, better: "neutral" },
    obesity_degree: { key: "obesity_degree", label: "肥胖度", unit: "%", digits: 1, mass: false, better: "down" },
    bmr_kcal: { key: "bmr_kcal", label: "基础代谢", unit: "kcal/天", digits: 0, mass: false, better: "up" },
    metabolic_age: { key: "metabolic_age", label: "代谢年龄", unit: "岁", digits: 0, mass: false, better: "down" },
    body_score: { key: "body_score", label: "身体评分", unit: "分", digits: 0, mass: false, better: "up" },
    body_type: { key: "body_type", label: "体型评估", unit: "", digits: 0, kind: "text", better: "neutral" }
  };

  var state = {
    gateway: "",
    token: "",
    demo: false,
    unit: "kg",
    themeMode: "auto",
    compareMode: "prev",
    page: "home",
    historyFilter: "all",
    loading: false,
    loadingOlder: false,
    profile: { name: "我", height_cm: 175, age: 29, birth_date: "1997-04-12", sex: "male" },
    device: { online: false, count: 0 },
    devices: [],
    records: [],
    loadedOffset: 0,
    total: 0,
    hasMore: false,
    cursor: 0,
    view: null,
    activeMetricKey: "body_fat_percent",
    activeRecordId: null,
    trendMetric: "weight_kg",
    winStart: 0,
    winEnd: 0,
    hasViewport: false,
    inspectIdx: -1,
    dragging: false,
    dragMoved: false,
    dragStartX: 0,
    dragStartWin: null
  };

  /* ---- 60fps Holographic Orbital Bio-Ring State ---- */
  var orb = {
    score: 0,
    targetScore: 0,
    impedance: 0,
    hasBio: false,
    angle: 0,
    wavePhase: 0,
    scanPulse: 0,
    lastTs: 0,
    rafId: 0,
    particles: Array.from({ length: 14 }, function (_, i) {
      return {
        ang: (i / 14) * Math.PI * 2,
        speed: (i % 2 ? 0.34 : -0.26) + (i % 5) * 0.04,
        rOff: (i % 3 - 1) * 8,
        size: 1.4 + (i % 3) * 0.55
      };
    })
  };

  function $(id) { return document.getElementById(id); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function isNum(v) { return v !== null && v !== undefined && v !== "" && isFinite(Number(v)); }
  function isDesktopInspector() {
    return window.innerWidth >= 1200 && !$("appShell").classList.contains("inspector-collapsed");
  }
  function cssVar(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }
  function escapeHtml(value) {
    var map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return String(value === undefined || value === null ? "" : value).replace(/[&<>"']/g, function (ch) { return map[ch]; });
  }
  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  function parsedDate(value) {
    if (!value) return null;
    var s = String(value).trim();
    var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (m) {
      var dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0));
      return isNaN(dt.getTime()) ? null : dt;
    }
    var fb = new Date(s.replace(/-/g, "/").replace("T", " "));
    return isNaN(fb.getTime()) ? null : fb;
  }
  function timestampMs(value) { var dt = parsedDate(value); return dt ? dt.getTime() : NaN; }
  function dateText(value) {
    var dt = parsedDate(value);
    if (!dt) return "--";
    var week = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][dt.getDay()];
    return (dt.getMonth() + 1) + "月" + dt.getDate() + "日 " + week;
  }
  function monthKey(value) {
    var dt = parsedDate(value);
    return dt ? (dt.getFullYear() + " 年 " + (dt.getMonth() + 1) + " 月") : "历史记录";
  }
  function clockText(value) { var dt = parsedDate(value); return dt ? (pad2(dt.getHours()) + ":" + pad2(dt.getMinutes())) : "--"; }
  function shortMd(value) { var dt = parsedDate(value); return dt ? (pad2(dt.getMonth() + 1) + "-" + pad2(dt.getDate())) : "--"; }

  function ageFromBirth(birthDate, fallbackAge) {
    if (birthDate) {
      var p = String(birthDate).split("-");
      if (p.length === 3) {
        var y = Number(p[0]), mo = Number(p[1]), d = Number(p[2]);
        if (y > 1900 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
          var now = new Date();
          var age = now.getFullYear() - y;
          if (now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < d)) age -= 1;
          return age;
        }
      }
    }
    return isNum(fallbackAge) ? Number(fallbackAge) : null;
  }

  function computeIdealWeightKg(heightCm, sex) {
    if (!isNum(heightCm)) return null;
    var h = Number(heightCm);
    if (h < 50 || h > 250) return null;
    var ideal = sex === "female" ? 0.6 * (h - 70) : 0.7 * (h - 80);
    if (ideal <= 0) ideal = 1.0;
    return Math.round(ideal * 10) / 10;
  }

  function factorOf(field) { return state.unit === "jin" && field && field.mass ? 2 : 1; }
  function unitOf(field) { return state.unit === "jin" && field && field.mass ? "斤" : ((field && field.unit) || ""); }
  function digitsOf(field) {
    if (!field) return 1;
    if (state.unit === "jin" && field.mass && typeof field.jinDigits === "number") return field.jinDigits;
    return field.digits;
  }
  function rawVal(rec, key) { return !rec ? null : (key === "weight_kg" ? rec.weight_kg : (rec.metrics || {})[key]); }
  function numVal(rec, key) { var v = rawVal(rec, key); return isNum(v) ? Number(v) : null; }
  function fmtField(field, val) {
    if (!field) return "--";
    if (field.kind === "text") return val ? String(val) : "--";
    if (!isNum(val)) return "--";
    return (Number(val) * factorOf(field)).toFixed(digitsOf(field));
  }
  function sortAsc(items) {
    return (items || []).slice().sort(function (a, b) {
      return String(a.measured_at).localeCompare(String(b.measured_at)) || (Number(a.id) - Number(b.id));
    });
  }

  function defaultGateway() {
    if (window.location.protocol === "file:") return "";
    if (window.location.pathname.indexOf("/app") === 0) return window.location.origin;
    var host = window.location.hostname || "localhost";
    var proto = window.location.protocol === "https:" ? "https:" : "http:";
    return proto + "//" + host + ":8088";
  }

  function normalizeGateway(value) {
    var text = String(value || "").trim().replace(/\/+$/, "");
    if (!text) return "";
    if (!/^https?:\/\//i.test(text)) text = "http://" + text;
    try {
      var url = new URL(text);
      if (url.protocol !== "http:" && url.protocol !== "https:") return "";
      var path = url.pathname === "/" ? "" : url.pathname.replace(/\/+$/, "");
      return url.origin + path;
    } catch (e) {
      return "";
    }
  }

  function toast(msg) {
    var el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(function () { el.classList.remove("show"); }, 2300);
  }

  function setConn(kind, text) {
    ["connDot", "sidebarConnDot"].forEach(function (id) {
      if ($(id)) $(id).className = "dot" + (kind ? " " + kind : "");
    });
    ["connText", "sidebarConnText"].forEach(function (id) {
      if ($(id)) $(id).textContent = text;
    });
  }

  function api(path, options, explicitBase, explicitToken) {
    var base = (explicitBase !== undefined ? explicitBase : state.gateway).replace(/\/+$/, "");
    if (!base) return Promise.reject(new Error("未配置网关地址"));
    var tok = explicitToken !== undefined ? explicitToken : state.token;
    var opts = Object.assign({ cache: "no-store" }, options || {});
    opts.headers = Object.assign({}, opts.headers || {});
    if (tok) opts.headers["Authorization"] = "Bearer " + tok;
    if (opts.body && !opts.headers["Content-Type"]) opts.headers["Content-Type"] = "application/json";

    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 6000) : null;
    if (ctrl) opts.signal = ctrl.signal;

    return fetch(base + path, opts).then(function (res) {
      return res.text().then(function (text) {
        var data = {};
        try { data = text ? JSON.parse(text) : {}; } catch (e) {}
        if (!res.ok) {
          var err = new Error(data.error || ("HTTP " + res.status));
          err.status = res.status;
          throw err;
        }
        return data;
      });
    }).finally(function () { if (timer) clearTimeout(timer); });
  }

  /* ---- Realistic Built-In Demo Dataset (24 Records with 0-Ohm & Lv.16 edge cases) ---- */
  function buildDemoRecords(profile) {
    var h = Number((profile && profile.height_cm) || 175);
    var hm = h / 100;
    var ideal = computeIdealWeightKg(h, (profile && profile.sex) || "male") || 66.5;
    var samples = [
      ["2026-03-22 07:42", 72.10, 22.6, 51.05, 16.0, 55.4, 16.6, 3.03, 1595, 32, 72, "轻度偏胖", 542],
      ["2026-03-25 07:36", 71.85, 22.3, 51.20, 15.0, 55.7, 16.7, 3.03, 1600, 31, 74, "轻度偏胖", 538],
      ["2026-03-28 08:05", 71.60, 22.0, 51.32, 15.0, 55.9, 16.8, 3.04, 1603, 31, 74, "轻度偏胖", 535],
      ["2026-03-31 07:49", 71.45, 21.8, 51.40, 14.0, 56.1, 16.9, 3.04, 1606, 31, 75, "标准偏壮", 532],
      ["2026-04-03 07:31", 71.20, 21.5, 51.55, 14.0, 56.3, 17.0, 3.05, 1610, 30, 76, "标准偏壮", 529],
      ["2026-04-06 07:55", 70.95, 21.2, 51.70, 13.0, 56.6, 17.1, 3.05, 1614, 30, 77, "标准型", 526],
      ["2026-04-09 07:28", 71.10, 21.3, 51.62, 13.0, 56.5, 17.0, 3.05, 1612, 30, 77, "标准型", 527],
      ["2026-04-12 08:11", 70.75, 20.9, 51.85, 12.0, 56.8, 17.2, 3.06, 1618, 30, 78, "标准型", 522],
      ["2026-04-15 07:44", 70.55, 20.6, 51.96, 12.0, 57.1, 17.3, 3.07, 1621, 29, 79, "标准型", 518],
      ["2026-04-18 07:39", 70.35, 20.4, 52.05, 11.0, 57.3, 17.3, 3.07, 1624, 29, 80, "标准型", 515],
      ["2026-04-21 07:38", 70.60, 20.6, 51.95, 11.0, 57.1, 17.2, 3.07, 1622, 29, 80, "标准型", 517],
      ["2026-04-24 07:45", 70.20, 20.1, 52.18, 10.0, 57.5, 17.4, 3.08, 1628, 29, 81, "标准型", 512],
      ["2026-04-27 08:02", 70.05, 19.9, 52.28, 10.0, 57.6, 17.5, 3.08, 1630, 29, 81, "标准型", 510],
      ["2026-04-30 07:31", 69.90, 19.8, 52.35, 9.0, 57.8, 17.5, 3.09, 1633, 28, 82, "标准型", 508],
      ["2026-05-02 07:50", 69.75, 19.6, 52.44, 9.0, 57.9, 17.6, 3.09, 1636, 28, 82, "标准型", 505],
      ["2026-05-05 07:28", 69.95, null, null, null, null, null, null, null, null, null, null, 0],
      ["2026-05-07 07:41", 69.55, 19.3, 52.62, 8.5, 58.1, 17.7, 3.10, 1640, 28, 83, "标准肌肉型", 501],
      ["2026-05-09 08:12", 69.30, 19.0, 52.78, 8.0, 58.3, 17.8, 3.11, 1644, 28, 84, "标准肌肉型", 498],
      ["2026-05-11 07:36", 69.45, 19.1, 52.72, 8.0, 58.2, 17.8, 3.11, 1642, 28, 84, "标准肌肉型", 499],
      ["2026-05-13 07:29", 69.10, 18.7, 52.98, 7.5, 58.5, 17.9, 3.12, 1648, 27, 85, "标准肌肉型", 494],
      ["2026-05-14 07:48", 68.95, 18.5, 53.15, 7.0, 58.7, 18.0, 3.13, 1652, 27, 86, "标准肌肉型", 492],
      ["2026-05-15 07:44", 68.80, 18.2, 53.38, 6.5, 58.9, 18.2, 3.14, 1656, 27, 87, "标准肌肉型", 489],
      ["2026-05-17 07:22", 68.65, 18.0, 53.58, 6.0, 59.0, 18.3, 3.14, 1659, 26, 87, "标准肌肉型", 488],
      ["2026-05-18 07:14", 68.45, 17.8, 53.80, 6.0, 59.2, 18.4, 3.15, 1662, 26, 88, "标准肌肉型", 486]
    ];
    return samples.map(function (s, idx) {
      var w = s[1], imp = s[12];
      var bmi = Number((w / (hm * hm)).toFixed(1));
      var ob = Number((((w - ideal) / ideal) * 100).toFixed(1));
      var hasBio = imp > 0;
      var metrics = {
        has_body_fat: hasBio,
        bmi: bmi,
        ideal_weight_kg: ideal,
        obesity_degree: ob
      };
      if (hasBio) {
        var fat = s[2], mus = s[3], vis = s[4], wat = s[5], pro = s[6], bon = s[7];
        metrics.body_fat_percent = fat;
        metrics.fat_mass_kg = Number((w * fat / 100).toFixed(2));
        metrics.lbm_kg = Number((w - metrics.fat_mass_kg).toFixed(2));
        metrics.fat_grade = fat <= 20 ? "正常" : (fat <= 25 ? "偏高" : "肥胖");
        metrics.visceral_level = vis;
        metrics.muscle_kg = mus;
        metrics.muscle_percent = Number(((mus / w) * 100).toFixed(1));
        metrics.skeletal_muscle_kg = Number((mus * 0.62).toFixed(2));
        metrics.bone_kg = bon;
        metrics.water_percent = wat;
        metrics.water_kg = Number((w * wat / 100).toFixed(2));
        metrics.protein_percent = pro;
        metrics.protein_kg = Number((w * pro / 100).toFixed(2));
        metrics.bmr_kcal = s[8];
        metrics.metabolic_age = s[9];
        metrics.body_score = s[10];
        metrics.body_type = s[11];
        metrics.contact = "full";
      }
      return {
        id: 1001 + idx,
        measured_at: s[0],
        weight_kg: w,
        impedance_ohm: imp,
        metrics: metrics
      };
    });
  }

  function enterDemoMode(silent) {
    state.demo = true;
    try { localStorage.setItem(STORAGE_DEMO, "1"); } catch (e) {}
    state.profile = { name: "我", height_cm: 175, age: 29, birth_date: "1997-04-12", sex: "male" };
    state.device = { online: true, count: 24 };
    state.devices = [
      { mac: "5C:CF:7F:A8:31:9E", name: "脂商秤 S7P · 金融防骗系实体教具", active: true, last_seen: "2026-05-18 07:14" }
    ];
    state.records = buildDemoRecords(state.profile);
    state.loadedOffset = state.records.length;
    state.total = state.records.length;
    state.hasMore = false;
    state.cursor = state.records.length - 1;
    $("homeAuthBanner").hidden = true;
    $("demoBanner").hidden = false;
    $("simWeighBtn").hidden = false;
    if ($("gatewayModeBadge")) { $("gatewayModeBadge").textContent = "演示模式"; $("gatewayModeBadge").className = "badge b-high"; }
    setConn("demo", "演示在线");
    renderHome();
    resetTrendViewport();
    renderHistoryList();
    fillSettings();
    triggerOrbScan();
    if (!silent) toast("已进入脂商秤演示模式");
  }

  function simulateDemoWeighIn() {
    if (!state.demo || !state.records.length) return;
    var last = state.records[state.records.length - 1];
    var h = Number(state.profile.height_cm || 175);
    var hm = h / 100;
    var ideal = computeIdealWeightKg(h, state.profile.sex) || 66.5;
    var nw = Number(Math.max(ideal - 1.5, last.weight_kg - 0.12 - Math.random() * 0.14).toFixed(2));
    var lm = last.metrics || {};
    var nFat = Number(Math.max(14.8, (lm.body_fat_percent || 17.8) - 0.15).toFixed(1));
    var nMus = Number(((lm.muscle_kg || 53.8) + 0.08).toFixed(2));
    var nWat = Number(Math.min(62.5, (lm.water_percent || 59.2) + 0.1).toFixed(1));
    var nPro = Number(Math.min(20.5, (lm.protein_percent || 18.4) + 0.1).toFixed(1));
    var nBon = Number((lm.bone_kg || 3.15).toFixed(2));
    var nVis = Math.max(4.5, Number(((lm.visceral_level || 6) - 0.2).toFixed(1)));
    var nScore = Math.min(96, Math.round((lm.body_score || 88) + 1));
    var nImp = Math.max(460, Math.round((last.impedance_ohm || 486) - 3));
    var now = new Date();
    var ts = now.getFullYear() + "-" + pad2(now.getMonth() + 1) + "-" + pad2(now.getDate()) + " " + pad2(now.getHours()) + ":" + pad2(now.getMinutes());
    var fatMass = Number((nw * nFat / 100).toFixed(2));
    var nextRec = {
      id: last.id + 1,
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
        fat_grade: "正常",
        visceral_level: nVis,
        muscle_kg: nMus,
        muscle_percent: Number(((nMus / nw) * 100).toFixed(1)),
        skeletal_muscle_kg: Number((nMus * 0.62).toFixed(2)),
        bone_kg: nBon,
        water_percent: nWat,
        water_kg: Number((nw * nWat / 100).toFixed(2)),
        protein_percent: nPro,
        protein_kg: Number((nw * nPro / 100).toFixed(2)),
        bmr_kcal: Math.round((lm.bmr_kcal || 1662) + 4),
        metabolic_age: Math.max(23, Math.round(lm.metabolic_age || 26)),
        body_score: nScore,
        body_type: "标准肌肉型",
        contact: "full"
      }
    };
    state.records.push(nextRec);
    state.total = state.records.length;
    state.loadedOffset = state.records.length;
    state.cursor = state.records.length - 1;
    renderHome();
    animateRecordSwitch("next");
    triggerOrbScan();
    resetTrendViewport();
    renderHistoryList();
    toast("收到新上秤采样：" + fmtField(FIELDS.weight_kg, nw) + " " + unitOf(FIELDS.weight_kg));
  }

  /* ---- 60fps Holographic Orbital Biometric Core Renderer ---- */
  function triggerOrbScan() {
    orb.scanPulse = 1.0;
    startOrbLoop();
  }

  function drawOrbFrame(ts) {
    var canvas = $("bioOrbCanvas");
    if (!canvas) { orb.rafId = 0; return; }
    var rect = canvas.getBoundingClientRect();
    var cssSize = Math.max(160, Math.round(rect.width || 214));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== cssSize * dpr || canvas.height !== cssSize * dpr) {
      canvas.width = cssSize * dpr;
      canvas.height = cssSize * dpr;
    }
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssSize, cssSize);

    var dt = orb.lastTs ? Math.min((ts - orb.lastTs) / 1000, 0.05) : 0.016;
    orb.lastTs = ts;

    var rate = REDUCED_MOTION ? 1 : clamp(dt * 7.5, 0.04, 1);
    orb.score += (orb.targetScore - orb.score) * rate;
    if (!REDUCED_MOTION) {
      orb.angle += dt * 0.28;
      orb.wavePhase += dt * 2.2;
      if (orb.scanPulse > 0.005) orb.scanPulse = Math.max(0, orb.scanPulse - dt * 1.45);
    } else {
      orb.scanPulse = 0;
    }

    var cx = cssSize / 2;
    var cy = cssSize / 2;
    var outerR = cssSize * 0.455;
    var arcR = cssSize * 0.375;
    var innerR = cssSize * 0.295;

    var isLight = document.documentElement.getAttribute("data-theme") === "light";
    var accent = cssVar("--accent", "#22D3EE");
    var ok = cssVar("--ok", "#34D399");
    var warn = cssVar("--warn", "#FBBF24");
    var alertCol = cssVar("--alert", "#FB7185");
    var rim = isLight ? "rgba(15, 23, 42, 0.12)" : "rgba(148, 163, 184, 0.20)";

    // 1. Soft atmospheric inner halo
    var halo = ctx.createRadialGradient(cx, cy, innerR * 0.35, cx, cy, outerR * 1.04);
    if (orb.hasBio) {
      halo.addColorStop(0, isLight ? "rgba(2, 132, 199, 0.08)" : "rgba(34, 211, 238, 0.14)");
      halo.addColorStop(0.65, isLight ? "rgba(5, 150, 105, 0.04)" : "rgba(16, 185, 129, 0.06)");
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    } else {
      halo.addColorStop(0, isLight ? "rgba(180, 83, 9, 0.06)" : "rgba(251, 191, 36, 0.08)");
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    }
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 1.04, 0, Math.PI * 2);
    ctx.fill();

    // 2. Rotating 60-tick precision orbital bezel
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(orb.angle * 0.45);
    for (var t = 0; t < 60; t++) {
      var ang = (t / 60) * Math.PI * 2;
      var major = t % 5 === 0;
      var r0 = outerR - (major ? 7 : 3.5);
      ctx.strokeStyle = major ? (orb.hasBio ? accent : warn) : rim;
      ctx.globalAlpha = major ? 0.55 : 0.45;
      ctx.lineWidth = major ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
      ctx.lineTo(Math.cos(ang) * outerR, Math.sin(ang) * outerR);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Score track ring
    ctx.save();
    ctx.strokeStyle = rim;
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.arc(cx, cy, arcR, 0, Math.PI * 2);
    ctx.stroke();

    // 4. Dual-gradient luminous Score Arc (or dashed ring on weight-only records)
    if (orb.hasBio && orb.score > 1) {
      var startA = -Math.PI / 2;
      var sweep = clamp(orb.score, 0, 100) / 100 * Math.PI * 2;
      var endA = startA + sweep;
      var arcGrad = ctx.createLinearGradient(cx - arcR, cy - arcR, cx + arcR, cy + arcR);
      if (orb.targetScore >= 75) {
        arcGrad.addColorStop(0, accent);
        arcGrad.addColorStop(1, ok);
      } else if (orb.targetScore >= 60) {
        arcGrad.addColorStop(0, warn);
        arcGrad.addColorStop(1, accent);
      } else {
        arcGrad.addColorStop(0, alertCol);
        arcGrad.addColorStop(1, warn);
      }

      ctx.strokeStyle = arcGrad;
      ctx.lineWidth = 8.5;
      ctx.lineCap = "round";
      ctx.shadowColor = orb.targetScore >= 75 ? accent : warn;
      ctx.shadowBlur = isLight ? 8 : 16;
      ctx.beginPath();
      ctx.arc(cx, cy, arcR, startA, endA);
      ctx.stroke();

      // Luminous comet tip at arc endpoint
      var tx = cx + Math.cos(endA) * arcR;
      var ty = cy + Math.sin(endA) * arcR;
      ctx.shadowBlur = 14;
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(tx, ty, 3.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Weight-only dashed ring
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = warn;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, arcR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // 5. Inner Harmonic Wave Ring + Orbiting Energy Particles (only when body fat is present)
    if (orb.hasBio) {
      ctx.save();
      var impFactor = clamp((620 - (orb.impedance || 490)) / 240, 0.35, 1);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = isLight ? 0.32 : 0.42;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (var i = 0; i <= 72; i++) {
        var a = (i / 72) * Math.PI * 2;
        var ripple = Math.sin(a * 6 + orb.wavePhase) * (1.8 + impFactor * 2.2) +
                     Math.cos(a * 4 - orb.wavePhase * 0.7) * 1.1;
        var rr = innerR + ripple;
        var px = cx + Math.cos(a) * rr;
        var py = cy + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();

      // Bioluminescent drifting particles
      orb.particles.forEach(function (p, idx) {
        var pa = p.ang + orb.angle * p.speed * 3.2;
        var pr = outerR - 12 + p.rOff * 0.55;
        ctx.fillStyle = idx % 3 === 0 ? ok : accent;
        ctx.globalAlpha = (isLight ? 0.45 : 0.65) * (0.55 + 0.45 * Math.sin(orb.wavePhase + idx));
        ctx.beginPath();
        ctx.arc(cx + Math.cos(pa) * pr, cy + Math.sin(pa) * pr, p.size, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    // 6. Radial Bio-Scan Shockwave on click / weigh-in
    if (orb.scanPulse > 0.01) {
      var prog = 1 - orb.scanPulse;
      var sr = innerR * 0.7 + prog * (outerR * 1.15 - innerR * 0.7);
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = orb.scanPulse * 0.85;
      ctx.lineWidth = 2.2 * orb.scanPulse;
      ctx.beginPath();
      ctx.arc(cx, cy, sr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    var settling = Math.abs(orb.score - orb.targetScore) > 0.25 || orb.scanPulse > 0.01;
    if (!document.hidden && state.page === "home" && (!REDUCED_MOTION || settling)) {
      orb.rafId = requestAnimationFrame(drawOrbFrame);
    } else {
      orb.rafId = 0;
    }
  }

  function startOrbLoop() {
    if (!orb.rafId && state.page === "home") {
      orb.lastTs = 0;
      orb.rafId = requestAnimationFrame(drawOrbFrame);
    }
  }

  /* ---- Clinical Health Evaluation ---- */
  function buildScale(value, zones, standardText, tickDigits) {
    if (!isNum(value) || !zones || !zones.length) return null;
    var v = Number(value), n = zones.length, segW = 100 / n, activeIdx = n - 1;
    for (var i = 0; i < n; i++) {
      if (v < zones[i].max || i === n - 1) { activeIdx = i; break; }
    }
    var az = zones[activeIdx];
    var ratio = clamp((v - az.min) / ((az.max - az.min) || 1), 0.04, 0.96);
    var markerPct = Number(clamp(activeIdx * segW + ratio * segW, 7, 93).toFixed(1));
    var ticks = [];
    for (var k = 0; k < n - 1; k++) {
      ticks.push({ label: Number(zones[k].max).toFixed(tickDigits || 0).replace(/\.0$/, ""), pct: Number(((k + 1) * segW).toFixed(1)) });
    }
    return {
      segments: zones.map(function (z, idx) { return { label: z.label, level: z.level, active: idx === activeIdx }; }),
      markerPct: markerPct,
      ticks: ticks,
      standardText: standardText || "",
      status: { label: az.label, level: az.level }
    };
  }

  function evaluateMetric(key, rec, profile) {
    var male = !profile || profile.sex !== "female";
    var age = ageFromBirth(profile && profile.birth_date, profile && profile.age);
    var val = numVal(rec, key);
    var txt = rawVal(rec, key);

    if (key === "bmi" && val !== null) {
      var s = buildScale(val, [
        { label: "偏瘦", level: "low", min: 14, max: 18.5 },
        { label: "标准", level: "normal", min: 18.5, max: 24 },
        { label: "超重", level: "high", min: 24, max: 28 },
        { label: "肥胖", level: "alert", min: 28, max: 35 }
      ], "WS/T 428 标准 18.5–23.9", 1);
      return { status: s.status, scale: s };
    }
    if (key === "body_fat_percent" && val !== null) {
      var fz = male
        ? [{ label: "偏低", level: "low", min: 5, max: 10 }, { label: "标准", level: "normal", min: 10, max: 20 }, { label: "偏高", level: "high", min: 20, max: 25 }, { label: "偏胖", level: "alert", min: 25, max: 38 }]
        : [{ label: "偏低", level: "low", min: 10, max: 20 }, { label: "标准", level: "normal", min: 20, max: 30 }, { label: "偏高", level: "high", min: 30, max: 35 }, { label: "偏胖", level: "alert", min: 35, max: 45 }];
      var fs = buildScale(val, fz, male ? "男性标准 10–20%" : "女性标准 20–30%", 0);
      return { status: fs.status, scale: fs };
    }
    if (key === "visceral_level" && val !== null) {
      var vs = buildScale(val, [
        { label: "标准", level: "normal", min: 1, max: 9.5 },
        { label: "偏高", level: "high", min: 9.5, max: 14.5 },
        { label: "过高", level: "alert", min: 14.5, max: 59 }
      ], "标准 1–9 级（算法覆盖 1–59）", 0);
      return { status: vs.status, scale: vs };
    }
    if (key === "water_percent" && val !== null) {
      var wz = male
        ? [{ label: "偏低", level: "low", min: 45, max: 55 }, { label: "标准", level: "normal", min: 55, max: 65 }, { label: "充沛", level: "good", min: 65, max: 75 }]
        : [{ label: "偏低", level: "low", min: 35, max: 45 }, { label: "标准", level: "normal", min: 45, max: 60 }, { label: "充沛", level: "good", min: 60, max: 72 }];
      var ws = buildScale(val, wz, male ? "标准 55–65%" : "标准 45–60%", 0);
      return { status: ws.status, scale: ws };
    }
    if (key === "muscle_kg" || key === "muscle_percent") {
      var pct = numVal(rec, "muscle_percent");
      if (pct !== null) {
        var mz = male
          ? [{ label: "偏低", level: "low", min: 28, max: 40 }, { label: "标准", level: "normal", min: 40, max: 50 }, { label: "充沛", level: "good", min: 50, max: 82 }]
          : [{ label: "偏低", level: "low", min: 24, max: 35 }, { label: "标准", level: "normal", min: 35, max: 45 }, { label: "充沛", level: "good", min: 45, max: 75 }];
        var ms = buildScale(pct, mz, male ? "肌肉率参考 40–50%+（固定公斤）" : "肌肉率参考 35–45%+（固定公斤）", 0);
        return { status: ms.status, scale: ms };
      }
    }
    if (key === "protein_percent" && val !== null) {
      var ps = buildScale(val, [
        { label: "偏低", level: "low", min: 11, max: 16 },
        { label: "标准", level: "normal", min: 16, max: 20 },
        { label: "充足", level: "good", min: 20, max: 25 }
      ], "参考 16–20%", 0);
      return { status: ps.status, scale: ps };
    }
    if (key === "bone_kg" && val !== null) {
      var bz = male
        ? [{ label: "偏低", level: "low", min: 1.5, max: 2.5 }, { label: "标准", level: "normal", min: 2.5, max: 3.5 }, { label: "充足", level: "good", min: 3.5, max: 4.5 }]
        : [{ label: "偏低", level: "low", min: 1.2, max: 1.8 }, { label: "标准", level: "normal", min: 1.8, max: 2.8 }, { label: "充足", level: "good", min: 2.8, max: 3.8 }];
      var bs = buildScale(val, bz, male ? "参考 2.5–3.5 公斤" : "参考 1.8–2.8 公斤", 1);
      return { status: bs.status, scale: bs };
    }
    if (key === "obesity_degree" && val !== null) {
      var os = buildScale(val, [
        { label: "偏瘦", level: "low", min: -30, max: -10 },
        { label: "标准", level: "normal", min: -10, max: 10 },
        { label: "偏重", level: "high", min: 10, max: 20 },
        { label: "超重", level: "alert", min: 20, max: 45 }
      ], "标准 −10% ~ +10%", 0);
      return { status: os.status, scale: os };
    }
    if (key === "body_score" && val !== null) {
      var scs = buildScale(val, [
        { label: "需关注", level: "alert", min: 40, max: 60 },
        { label: "一般", level: "high", min: 60, max: 75 },
        { label: "良好", level: "normal", min: 75, max: 85 },
        { label: "优秀", level: "good", min: 85, max: 100 }
      ], "75 分以上为良好", 0);
      return { status: scs.status, scale: scs };
    }
    if (key === "metabolic_age" && val !== null && age !== null) {
      if (val <= age - 2) return { status: { label: "年轻态", level: "good" }, scale: null };
      if (val <= age + 2) return { status: { label: "适龄", level: "normal" }, scale: null };
      return { status: { label: "偏高", level: "high" }, scale: null };
    }
    if (key === "fat_grade" && txt) {
      var map = { "偏低": { label: "偏低", level: "low" }, "正常": { label: "标准", level: "normal" }, "偏高": { label: "偏高", level: "high" }, "肥胖": { label: "偏胖", level: "alert" } };
      return { status: map[txt] || { label: String(txt), level: "neutral" }, scale: null };
    }
    if (key === "body_type" && txt) return { status: { label: String(txt), level: "good" }, scale: null };
    return { status: null, scale: null };
  }

  function hintFor(key, profile) {
    var male = !profile || profile.sex !== "female";
    return {
      weight_kg: "建议每日清晨空腹赤脚测量，结合近期连续体重趋势判断真实变化。",
      ideal_weight_kg: "理想体重按身高与性别标准公式自动推算（男 0.7 × (身高 − 80)，女 0.6 × (身高 − 70)），偏差在 ±10% 内属标准区间。",
      body_fat_percent: male ? "成年男性健康体脂率参考 10–20%，比单一总体重更能真实反映减脂与增肌成效。" : "成年女性健康体脂率参考 20–30%，水分波动会带来轻微影响。",
      bmi: "遵循中国成人标准《成人体重判定》（WS/T 428-2013），正常区间 18.5–23.9；仅测体重记录也可准确计算。",
      muscle_kg: "肌肉量固定以公斤显示，不随市斤切换变化；肌肉充沛有助于维持较高的基础代谢。",
      visceral_level: "内脏脂肪等级：1–9 级为标准，10–14 级偏高，15 级及以上偏胖需注意饮食与运动。",
      water_percent: male ? "成年男性参考 55–65%，保持规律饮水有助于测量结果更稳定。" : "成年女性参考 45–60%，运动出汗与饮水会影响单次测量结果。",
      protein_percent: "蛋白质率常见参考区间 16–20%，与肌肉合成及日常营养状态相关。",
      bone_kg: "由家用体脂秤推算的骨量估算值（固定以公斤计），不替代医院骨密度检查。",
      bmr_kcal: "静息状态下维持人体基本生理功能所需的每日最低能量消耗（kcal/天）。",
      metabolic_age: "由基础代谢率反推的参考年龄指标，仅作长期健康趋势参考。",
      body_score: "综合体脂率、内脏脂肪、肌肉比例与 BMI 计算的综合身体评分。",
      obesity_degree: "当前体重相对理想体重的偏离百分比，−10% ~ +10% 属于标准区间。"
    }[key] || "该指标由家用体脂秤估算，适合在固定晨起条件下追踪长期趋势。";
  }

  function findCompareAsc(records, cursor, mode) {
    if (!records.length || cursor <= 0) return null;
    if (!mode || mode === "prev") return records[cursor - 1] || null;
    var curTs = timestampMs(records[cursor].measured_at);
    if (isNaN(curTs)) return null;
    var DAY = 86400000;
    var target = mode === "30d" ? 30 : 7;
    var minD = mode === "30d" ? 18 : 4;
    var maxD = mode === "30d" ? 45 : 14;
    var best = null, bestD = Infinity;
    for (var i = cursor - 1; i >= 0; i--) {
      var ts = timestampMs(records[i].measured_at);
      if (isNaN(ts)) continue;
      var age = (curTs - ts) / DAY;
      if (age < minD) continue;
      if (age > maxD) break;
      var d = Math.abs(ts - (curTs - target * DAY));
      if (d < bestD) { bestD = d; best = records[i]; }
    }
    return best;
  }

  function trendFor(rec, prev, field, compareLabel) {
    if (!field || field.kind === "text") return null;
    var cur = numVal(rec, field.key);
    if (cur === null) return null;
    var label = compareLabel || "较上次";
    if (!prev) return { text: label === "较上次" ? "首次记录" : ("暂无" + label.replace(/^较/, "") + "对比"), shortText: "--", arrow: "·", tone: "flat" };
    var bef = numVal(prev, field.key);
    if (bef === null) return { text: "暂无对比", shortText: "--", arrow: "·", tone: "flat" };
    var d = digitsOf(field);
    var diff = (cur - bef) * factorOf(field);
    var eps = Math.pow(10, -d) / 2;
    if (Math.abs(diff) < eps) return { text: "与" + label.replace(/^较/, "") + "持平", shortText: "持平", arrow: "→", tone: "flat" };
    var up = diff > 0;
    var tone = "flat";
    if (field.better === "up") tone = up ? "good" : "warn";
    else if (field.better === "down") tone = !up ? "good" : "warn";
    var u = unitOf(field);
    var absStr = Math.abs(diff).toFixed(d);
    var signStr = (up ? "+" : "−") + absStr;
    var sp = u && u !== "%" ? " " : "";
    var text = field.key === "weight_kg" ? (label + (up ? "重 " : "轻 ") + absStr + " " + u) : (label + " " + signStr + sp + u);
    return { text: text, shortText: signStr + sp + u, arrow: up ? "↑" : "↓", tone: tone };
  }

  function detectOutlier(rec, records) {
    if (!rec || records.length < 4) return null;
    var w = numVal(rec, "weight_kg");
    if (w === null) return null;
    var others = [];
    for (var i = records.length - 1; i >= 0 && others.length < 10; i--) {
      if (records[i].id === rec.id) continue;
      var ow = numVal(records[i], "weight_kg");
      if (ow !== null) others.push(ow);
    }
    if (others.length < 3) return null;
    others.sort(function (a, b) { return a - b; });
    var mid = Math.floor(others.length / 2);
    var med = others.length % 2 ? others[mid] : (others[mid - 1] + others[mid]) / 2;
    var diff = w - med;
    if (med <= 0 || Math.abs(diff) < 5 || Math.abs(diff) / med < 0.15) return null;
    var u = unitOf(FIELDS.weight_kg);
    return {
      title: "本次体重波动较大，是否家人误测或拎物上秤？",
      desc: (diff > 0 ? "高于" : "低于") + "近期中位数（" + fmtField(FIELDS.weight_kg, med) + " " + u + "）" + fmtField(FIELDS.weight_kg, Math.abs(diff)) + " " + u + "。"
    };
  }

  function makeItem(key, rec, prev, cmpLabel, secKey, secLabel) {
    var field = FIELDS[key];
    var ev = evaluateMetric(key, rec, state.profile);
    var sec = "";
    if (secKey && FIELDS[secKey]) {
      var sf = FIELDS[secKey];
      var sv = numVal(rec, secKey);
      if (sv !== null) {
        var su = unitOf(sf);
        sec = secLabel + " " + fmtField(sf, sv) + (su === "%" ? "%" : (su ? " " + su : ""));
      }
    }
    return {
      key: key,
      label: field.label,
      unit: unitOf(field),
      valueText: fmtField(field, rawVal(rec, key)),
      rawValue: numVal(rec, key),
      kind: field.kind || "number",
      trend: trendFor(rec, prev, field, cmpLabel),
      status: ev.status,
      scale: ev.scale,
      secondary: sec,
      hint: hintFor(key, state.profile)
    };
  }

  function scaleBarHtml(scale, status) {
    if (!scale) return "";
    var segs = scale.segments.map(function (s) {
      return '<div class="mini-seg ' + s.level + (s.active ? " active" : "") + '"></div>';
    }).join("");
    var dotCls = status ? status.level : "normal";
    return '<div class="mini-scale">' + segs + '<div class="mini-dot ' + dotCls + '" style="left:' + scale.markerPct + '%"></div></div>';
  }

  function visceralLedHtml(rawValNum) {
    var v = isNum(rawValNum) ? Math.round(Number(rawValNum)) : 0;
    var blocks = [];
    for (var i = 1; i <= 15; i++) {
      var cls = "";
      if (i <= v) cls = i <= 9 ? " on-ok" : (i <= 14 ? " on-warn" : " on-alert");
      blocks.push('<span class="vis-led-seg' + cls + '"></span>');
    }
    var over = v > 15 ? '<span class="vis-over">+' + (v - 15) + "</span>" : "";
    return '<div class="vis-led-bar" aria-hidden="true">' + blocks.join("") + over + "</div>";
  }

  function badgeHtml(status) {
    if (!status || !status.label) return "";
    return '<span class="badge b-' + escapeHtml(status.level) + '">' + escapeHtml(status.label) + "</span>";
  }

  function renderSparkline() {
    var wrap = $("heroSparkWrap");
    var svg = $("heroSparkSvg");
    if (!wrap || !svg) return;
    var recent = state.records.slice(-8);
    if (recent.length < 2) { wrap.hidden = true; return; }
    wrap.hidden = false;
    var f = factorOf(FIELDS.weight_kg);
    var pts = recent.map(function (r) { return Number(r.weight_kg) * f; });
    var minV = Math.min.apply(null, pts);
    var maxV = Math.max.apply(null, pts);
    var span = Math.max(0.4, maxV - minV);
    var W = 200, H = 44, padX = 8, padY = 7;
    var coords = pts.map(function (v, i) {
      var x = padX + (i / (pts.length - 1)) * (W - padX * 2);
      var y = padY + (1 - (v - minV) / span) * (H - padY * 2);
      return [x, y];
    });
    var dLine = coords.map(function (c, i) { return (i ? "L" : "M") + c[0].toFixed(1) + "," + c[1].toFixed(1); }).join(" ");
    var dArea = dLine + " L" + coords[coords.length - 1][0].toFixed(1) + "," + H + " L" + coords[0][0].toFixed(1) + "," + H + " Z";
    var last = coords[coords.length - 1];
    svg.innerHTML =
      '<defs><linearGradient id="spGrad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="var(--accent)" stop-opacity="0.34"/>' +
      '<stop offset="100%" stop-color="var(--accent)" stop-opacity="0.01"/></linearGradient></defs>' +
      '<path d="' + dArea + '" fill="url(#spGrad)"/>' +
      '<path d="' + dLine + '" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="3.8" fill="var(--bg-surface-solid)" stroke="var(--accent)" stroke-width="2.2"/>';
  }

  function updateSidebarMeta() {
    var p = state.profile || {};
    var ideal = computeIdealWeightKg(p.height_cm, p.sex);
    var u = unitOf(FIELDS.weight_kg);
    var f = factorOf(FIELDS.weight_kg);
    if ($("sidebarProfileName")) $("sidebarProfileName").textContent = p.name || "我";
    var bits = [];
    if (isNum(p.height_cm)) bits.push(p.height_cm + " cm");
    if (ideal !== null) bits.push("理想 " + (ideal * f).toFixed(1) + " " + u);
    if ($("sidebarProfileSub")) $("sidebarProfileSub").textContent = bits.length ? bits.join(" · ") : "本地局域网体脂网关";
  }

  /* ---- Render Home Overview ---- */
  function renderHome() {
    updateSidebarMeta();
    var hasRecs = state.records.length > 0;
    $("homeEmpty").hidden = hasRecs;
    $("homeContent").hidden = !hasRecs;
    if (!hasRecs) return;

    var idx = clamp(state.cursor, 0, state.records.length - 1);
    state.cursor = idx;
    var rec = state.records[idx];
    var cmpLabel = state.compareMode === "7d" ? "较7天前" : (state.compareMode === "30d" ? "较30天前" : "较上次");
    var cmpRec = findCompareAsc(state.records, idx, state.compareMode);
    var m = rec.metrics || {};
    var imp = isNum(rec.impedance_ohm) ? Math.round(Number(rec.impedance_ohm)) : 0;
    var hasFat = m.has_body_fat !== false && isNum(m.body_fat_percent);

    $("prevRecBtn").disabled = idx <= 0;
    $("nextRecBtn").disabled = idx >= state.records.length - 1;
    $("recDate").textContent = dateText(rec.measured_at);
    $("recClock").textContent = clockText(rec.measured_at);
    var isLatest = idx === state.records.length - 1;
    $("recTag").textContent = isLatest ? "最新测量 · 实时同步" : ("第 " + (idx + 1) + " / " + state.records.length + " 次 · 点击回最新");
    $("recTag").className = "rec-sub" + (isLatest ? "" : " past");

    $("heroImpedanceChip").className = "telemetry-chip" + (hasFat ? "" : " weight-only");
    $("heroImpedanceText").textContent = hasFat ? "完整体成分" : "仅测体重";
    if ($("sidebarHwText")) {
      $("sidebarHwText").textContent = hasFat ? "斐讯 S7 / S7P · 完整体成分" : "斐讯 S7 / S7P · 仅测体重";
    }

    var weightItem = makeItem("weight_kg", rec, cmpRec, cmpLabel);
    var scoreItem = makeItem("body_score", rec, cmpRec, cmpLabel);
    var bodyFatItem = makeItem("body_fat_percent", rec, cmpRec, cmpLabel, "fat_mass_kg", "脂肪量");
    var bmiItem = makeItem("bmi", rec, cmpRec, cmpLabel, "ideal_weight_kg", "理想");
    var muscleItem = makeItem("muscle_kg", rec, cmpRec, cmpLabel, "muscle_percent", "肌肉率");
    var visceralItem = makeItem("visceral_level", rec, cmpRec, cmpLabel);

    $("heroWeight").textContent = weightItem.valueText;
    $("heroUnit").textContent = weightItem.unit;
    $("heroDeltaWrap").innerHTML = weightItem.trend
      ? ('<span class="delta-pill ' + escapeHtml(weightItem.trend.tone) + '">' + escapeHtml(weightItem.trend.arrow + " " + weightItem.trend.text) + "</span>")
      : "";

    var wNum = numVal(rec, "weight_kg");
    var idealKg = numVal(rec, "ideal_weight_kg");
    if (idealKg === null) idealKg = computeIdealWeightKg(state.profile.height_cm, state.profile.sex);
    if (idealKg !== null && wNum !== null) {
      var factor = factorOf(FIELDS.weight_kg);
      var wd = digitsOf(FIELDS.weight_kg);
      var u = unitOf(FIELDS.weight_kg);
      var gap = (wNum - idealKg) * factor;
      var pctDev = ((wNum - idealKg) / idealKg) * 100;
      var pinPct = clamp(50 + (pctDev / 25) * 50, 6, 94);
      var inIdeal = Math.abs(pctDev) <= 10;
      $("idealGaugeBtn").hidden = false;
      $("idealGaugeTitle").textContent = "理想体重 " + (idealKg * factor).toFixed(1) + " " + u;
      $("idealGaugeGap").className = "ideal-gauge-gap" + (inIdeal ? "" : " out");
      if (Math.abs(wNum - idealKg) <= 0.5) {
        $("idealGaugeGap").textContent = "理想区间内 · 精准达标";
      } else if (inIdeal) {
        $("idealGaugeGap").textContent = "理想区间内 · " + (gap > 0 ? "+" : "−") + Math.abs(gap).toFixed(wd) + " " + u;
      } else {
        $("idealGaugeGap").textContent = (gap > 0 ? "偏高 +" : "偏轻 −") + Math.abs(gap).toFixed(wd) + " " + u;
      }
      $("idealGaugePin").style.left = pinPct.toFixed(1) + "%";
    } else {
      $("idealGaugeBtn").hidden = true;
    }

    var scVal = numVal(rec, "body_score");
    $("scoreNum").textContent = scVal !== null ? String(Math.round(scVal)) : "--";
    $("orbSubText").textContent = hasFat ? (m.body_type || "综合评估") : "仅测体重";
    orb.hasBio = hasFat;
    orb.targetScore = scVal !== null ? scVal : 0;
    orb.impedance = imp;
    startOrbLoop();

    if (m.body_type) {
      $("bodyTypeChip").hidden = false;
      $("bodyTypeChip").textContent = m.body_type;
    } else {
      $("bodyTypeChip").hidden = true;
    }
    renderSparkline();

    var outlier = detectOutlier(rec, state.records);
    if (outlier) {
      $("outlierBanner").hidden = false;
      $("outlierBanner").innerHTML = '<div class="callout-body"><div class="callout-title">' + escapeHtml(outlier.title) +
        '</div><div class="callout-text">' + escapeHtml(outlier.desc) + '</div></div>' +
        '<button class="btn btn--destructive btn--sm" id="removeOutlierBtn" type="button">移除误测</button>';
      $("removeOutlierBtn").addEventListener("click", function () { deleteRecord(rec.id); });
    } else {
      $("outlierBanner").hidden = true;
    }

    if (!hasFat) {
      $("impedanceBanner").hidden = false;
      $("impedanceBanner").innerHTML = '<div class="callout-body"><div class="callout-title">本次仅记录了体重与 BMI</div>' +
        '<div class="callout-text">未检测到体脂数据。赤脚踩稳电极片并双手轻握手柄，即可测量完整身体成分。</div></div>';
    } else if (m.contact === "feet_only") {
      $("impedanceBanner").hidden = false;
      $("impedanceBanner").innerHTML = '<div class="callout-body"><div class="callout-title">本次未握紧手柄电极</div>' +
        '<div class="callout-text">当前体成分仅通过脚部电极估算；双手轻握手柄且双臂微离身体，读数更稳定。</div></div>';
    } else {
      $("impedanceBanner").hidden = true;
    }

    var core = [bodyFatItem, bmiItem, muscleItem, visceralItem];
    var groups = [
      {
        title: "脂肪与代谢", subtitle: "体脂分布与基础消耗",
        items: [
          bodyFatItem, visceralItem,
          makeItem("lbm_kg", rec, cmpRec, cmpLabel),
          makeItem("bmr_kcal", rec, cmpRec, cmpLabel),
          makeItem("metabolic_age", rec, cmpRec, cmpLabel),
          makeItem("fat_grade", rec, cmpRec, cmpLabel)
        ]
      },
      {
        title: "肌肉、水分与骨骼", subtitle: "体能储备与结构支撑",
        items: [
          muscleItem,
          makeItem("skeletal_muscle_kg", rec, cmpRec, cmpLabel),
          makeItem("water_percent", rec, cmpRec, cmpLabel, "water_kg", "水分量"),
          makeItem("protein_percent", rec, cmpRec, cmpLabel, "protein_kg", "蛋白质量"),
          makeItem("bone_kg", rec, cmpRec, cmpLabel)
        ]
      },
      {
        title: "体型与参考标准", subtitle: "WS/T 428 中国成人标准",
        items: [
          bmiItem,
          makeItem("ideal_weight_kg", rec, cmpRec, cmpLabel),
          makeItem("obesity_degree", rec, cmpRec, cmpLabel),
          makeItem("body_type", rec, cmpRec, cmpLabel)
        ]
      }
    ];

    var metricMap = { weight_kg: weightItem, body_score: scoreItem };
    core.forEach(function (it) { metricMap[it.key] = it; });
    groups.forEach(function (g) { g.items.forEach(function (it) { if (!metricMap[it.key]) metricMap[it.key] = it; }); });
    state.view = { rec: rec, metricMap: metricMap };

    var desk = isDesktopInspector();
    $("coreGrid").innerHTML = core.map(function (it) {
      var deltaHtml = it.trend && it.trend.shortText !== "--"
        ? ('<span class="delta-' + it.trend.tone + '">' + escapeHtml(it.trend.arrow + " " + it.trend.shortText) + "</span>")
        : "";
      var sel = desk && state.page === "home" && state.activeMetricKey === it.key ? " selected" : "";
      var ic = CORE_ICONS[it.key] || "";
      var viz = it.key === "visceral_level"
        ? visceralLedHtml(it.rawValue)
        : scaleBarHtml(it.scale, it.status);
      return '<button class="core-card specular-card' + sel + '" type="button" data-mkey="' + escapeHtml(it.key) + '">' +
        '<div class="core-top"><span class="core-title-wrap">' +
        (ic ? '<span class="core-ic" data-cat="' + escapeHtml(it.key) + '">' + ic + "</span>" : "") +
        '<span class="core-label">' + escapeHtml(it.label) + "</span></span>" + badgeHtml(it.status) + "</div>" +
        '<div class="core-val-row"><span class="core-val">' + escapeHtml(it.valueText) + "</span>" +
        (it.unit ? '<span class="core-unit">' + escapeHtml(it.unit) + "</span>" : "") + "</div>" +
        viz +
        '<div class="core-foot"><span>' + escapeHtml(it.secondary || (it.trend ? it.trend.shortText : "")) + "</span>" +
        (it.secondary ? deltaHtml : "") + "</div></button>";
    }).join("");

    // Proportional Whole-Body Tissue Composition Bar
    if (hasFat && isNum(m.fat_mass_kg) && isNum(m.water_kg) && isNum(m.bone_kg) && wNum > 0) {
      var fatKg = Number(m.fat_mass_kg);
      var watKg = Number(m.water_kg);
      var bonKg = Number(m.bone_kg);
      var proKg = isNum(m.protein_kg) ? Number(m.protein_kg) : Math.max(2, wNum - fatKg - watKg - bonKg);
      var totalMass = fatKg + watKg + proKg + bonKg;
      var parts = [
        { name: "水分", kg: watKg, pct: (watKg / totalMass) * 100, color: "var(--accent)" },
        { name: "蛋白质/肌纤维", kg: proKg, pct: (proKg / totalMass) * 100, color: "var(--ok)" },
        { name: "脂肪", kg: fatKg, pct: (fatKg / totalMass) * 100, color: "var(--warn)" },
        { name: "骨矿", kg: bonKg, pct: (bonKg / totalMass) * 100, color: "var(--series-visceral)" }
      ];
      $("compositionCard").hidden = false;
      $("compLegend").innerHTML = parts.map(function (p) {
        return '<span class="comp-legend-item"><i class="comp-swatch" style="background:' + p.color + '"></i>' +
          escapeHtml(p.name) + " " + p.kg.toFixed(1) + " 公斤</span>";
      }).join("");
      $("compBar").innerHTML = parts.map(function (p) {
        return '<div class="comp-seg" style="width:' + p.pct.toFixed(1) + '%;background:' + p.color + '"></div>';
      }).join("");
    } else {
      $("compositionCard").hidden = true;
    }

    $("groupsWrap").innerHTML = groups.map(function (g) {
      return '<div class="card card--flush"><div class="group-head"><span class="group-title">' + escapeHtml(g.title) +
        '</span><span class="group-sub">' + escapeHtml(g.subtitle) + "</span></div>" +
        g.items.map(function (it) {
          var subParts = [];
          if (it.secondary) subParts.push(escapeHtml(it.secondary));
          if (it.trend && it.trend.shortText !== "--") {
            subParts.push('<span class="delta-' + it.trend.tone + '">' + escapeHtml(it.trend.arrow + " " + it.trend.shortText) + "</span>");
          }
          var sel = desk && state.page === "home" && state.activeMetricKey === it.key ? " selected" : "";
          return '<button class="metric-row' + sel + '" type="button" data-mkey="' + escapeHtml(it.key) + '">' +
            '<div><div class="metric-row-title"><span class="metric-row-name">' + escapeHtml(it.label) + "</span>" + badgeHtml(it.status) + "</div>" +
            (subParts.length ? '<div class="metric-row-sub">' + subParts.join(" · ") + "</div>" : "") + "</div>" +
            '<div class="metric-row-right"><span class="metric-row-val' + (it.kind === "text" ? " text" : "") + '">' + escapeHtml(it.valueText) + "</span>" +
            (it.unit ? '<span class="metric-row-unit">' + escapeHtml(it.unit) + "</span>" : "") +
            '<span class="chev" aria-hidden="true">›</span></div></button>';
        }).join("") + "</div>";
    }).join("");

    if (desk && state.page === "home") {
      renderMetricInInspector(state.activeMetricKey || "body_fat_percent");
    }
  }

  /* ---- Cinema-Grade Dual-Axis Glowing Trend Chart (Weight + BMI Overlay) ---- */
  function resetTrendViewport() {
    state.inspectIdx = -1;
    var n = state.records.length;
    if (!n) { state.winStart = 0; state.winEnd = 0; state.hasViewport = false; renderTrends(); return; }
    state.winEnd = n - 1;
    state.winStart = Math.max(0, n - SCREEN_POINTS);
    state.hasViewport = true;
    renderTrends();
  }

  function maybeLoadOlder() {
    if (state.demo || state.loadingOlder || !state.hasMore || !state.gateway) return;
    var span = Math.max(4, state.winEnd - state.winStart);
    if (state.winStart > Math.max(4, span * 0.55)) return;
    state.loadingOlder = true;
    $("chartRangeTop").textContent = "正在加载更早记录…";
    api("/api/records?limit=" + OLDER_BATCH + "&offset=" + state.loadedOffset).then(function (res) {
      var items = (res && res.items) || [];
      var prevFirstId = state.records.length ? state.records[0].id : null;
      if (items.length) {
        var existing = {};
        state.records.forEach(function (r) { existing[r.id] = true; });
        var fresh = items.filter(function (r) { return !existing[r.id]; });
        state.records = sortAsc(state.records.concat(fresh));
        state.loadedOffset += items.length;
        state.total = Number(res && res.total) || state.total;
        state.hasMore = state.loadedOffset < state.total;
        if (prevFirstId !== null) {
          var shift = state.records.findIndex(function (r) { return r.id === prevFirstId; });
          if (shift > 0) {
            state.winStart += shift;
            state.winEnd += shift;
            state.cursor += shift;
            if (state.inspectIdx >= 0) state.inspectIdx += shift;
            if (state.dragStartWin) { state.dragStartWin.s += shift; state.dragStartWin.e += shift; }
          }
        }
      } else {
        state.hasMore = false;
      }
      renderTrends();
    }).catch(function () {
    }).finally(function () {
      state.loadingOlder = false;
      renderTrendChart();
    });
  }

  function zoomTrend(factor) {
    var n = state.records.length;
    if (n <= 2) return;
    var span = Math.max(2, state.winEnd - state.winStart);
    var nextSpan = clamp(Math.round(span / factor), Math.min(3, n - 1), n - 1);
    var center = state.inspectIdx >= 0 ? state.inspectIdx : (state.winStart + state.winEnd) / 2;
    var s = clamp(Math.round(center - nextSpan / 2), 0, Math.max(0, n - 1 - nextSpan));
    state.winStart = s;
    state.winEnd = Math.min(n - 1, s + nextSpan);
    renderTrendChart();
    maybeLoadOlder();
  }

  function trendRefFor(key) {
    if (key === "bmi") return { min: 18.5, max: 23.9, label: "WS/T 428 标准 18.5–23.9" };
    if (key === "body_fat_percent") {
      var male = state.profile.sex !== "female";
      return male ? { min: 10, max: 20, label: "标准 10–20%" } : { min: 20, max: 30, label: "标准 20–30%" };
    }
    if (key === "visceral_level") return { line: 9, label: "标准 ≤ 9 级" };
    if (key === "weight_kg") {
      var f = factorOf(FIELDS.weight_kg);
      var u = unitOf(FIELDS.weight_kg);
      var iv = state.records.length ? numVal(state.records[state.records.length - 1], "ideal_weight_kg") : null;
      if (iv === null) iv = computeIdealWeightKg(state.profile.height_cm, state.profile.sex);
      if (iv !== null) return { line: iv * f, label: "理想体重 " + (iv * f).toFixed(1) + " " + u };
    }
    return null;
  }

  function renderTrends() {
    renderTrendChart();
    renderTrendRecent();
  }

  function drawSmoothPath(ctx, pts) {
    if (!pts.length) return;
    ctx.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 2) { ctx.lineTo(pts[1][0], pts[1][1]); return; }
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[Math.max(0, i - 1)];
      var p1 = pts[i];
      var p2 = pts[i + 1];
      var p3 = pts[Math.min(pts.length - 1, i + 2)];
      var cp1x = p1[0] + (p2[0] - p0[0]) / 6;
      var cp1y = p1[1] + (p2[1] - p0[1]) / 6;
      var cp2x = p2[0] - (p3[0] - p1[0]) / 6;
      var cp2y = p2[1] - (p3[1] - p1[1]) / 6;
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2[0], p2[1]);
    }
  }

  function renderTrendChart() {
    var canvas = $("trendCanvas");
    if (!canvas) return;
    var wrap = canvas.parentElement;
    var W = wrap.clientWidth || 320;
    var H = wrap.clientHeight || 260;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    var sDef = TREND_SERIES[state.trendMetric] || TREND_SERIES.weight_kg;

    var seriesColor = cssVar(sDef.cssVar, "#22D3EE");
    var warnColor = cssVar("--warn", "#FBBF24");
    var gridColor = cssVar("--separator", "rgba(148,163,184,0.14)");
    var ink3 = cssVar("--ink-3", "#8394AE");
    var surfaceSolid = cssVar("--bg-surface-solid", "#0D1526");
    var okColor = cssVar("--ok", "#34D399");
    var isLight = document.documentElement.getAttribute("data-theme") === "light";

    var unit = sDef.mass && state.unit === "jin" ? "斤" : sDef.unit;
    var factor = sDef.mass && state.unit === "jin" ? 2 : 1;
    var sDigits = digitsOf(sDef);
    var n = state.records.length;

    if (!n) {
      $("chartStats").innerHTML = "";
      $("chartHud").hidden = true;
      $("chartRangeTop").textContent = "共 0 条";
      $("chartRangeText").textContent = "";
      $("jumpTrendLatestBtn").hidden = true;
      ctx.fillStyle = ink3;
      ctx.font = '13px "Plus Jakarta Sans", "PingFang SC", "Noto Sans SC", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("暂无趋势数据", W / 2, H / 2);
      return;
    }

    var i0 = clamp(Math.floor(state.winStart), 0, n - 1);
    var i1 = clamp(Math.ceil(state.winEnd), i0, n - 1);
    var slice = state.records.slice(i0, i1 + 1);
    var vals = [];
    for (var k = 0; k < slice.length; k++) {
      var raw = numVal(slice[k], sDef.key);
      if (raw !== null) vals.push({ idx: i0 + k, rec: slice[k], v: raw * factor });
    }

    $("chartRangeTop").textContent = state.loadingOlder ? "正在加载更早记录…" : (shortMd(state.records[i0].measured_at) + " 至 " + shortMd(state.records[i1].measured_at));
    $("chartRangeText").textContent = "已载 " + n + " / " + state.total;
    $("jumpTrendLatestBtn").hidden = i1 >= n - 1;

    var ref = trendRefFor(sDef.key);

    if (state.inspectIdx >= i0 && state.inspectIdx <= i1) {
      var irec = state.records[state.inspectIdx];
      var iprev = state.inspectIdx > 0 ? state.records[state.inspectIdx - 1] : null;
      var iraw = numVal(irec, sDef.key);
      var ival = iraw !== null ? (iraw * factor).toFixed(sDigits) : "--";
      var itrend = trendFor(irec, iprev, FIELDS[sDef.key], "较上次");
      var ifat = numVal(irec, "body_fat_percent");
      $("chartStats").hidden = true;
      $("chartHud").hidden = false;
      $("chartHud").innerHTML =
        '<div class="hud-top"><span>' + escapeHtml(dateText(irec.measured_at) + " " + clockText(irec.measured_at)) +
        '</span><button class="link-btn" id="hudDetailBtn" type="button">查看完整详情 ›</button></div>' +
        '<div class="hud-val-line"><span class="hud-val">' + escapeHtml(ival) + (unit ? ' <small style="font-size:13px;color:var(--ink-3)">' + escapeHtml(unit) + "</small>" : "") + "</span>" +
        (ifat !== null ? '<span class="badge b-neutral">体脂 ' + ifat.toFixed(1) + "%</span>" : '<span class="badge b-neutral">仅测体重</span>') +
        (itrend ? '<span class="delta-' + itrend.tone + '">' + escapeHtml(itrend.arrow + " " + itrend.text) + "</span>" : "") + "</div>";
      $("hudDetailBtn").addEventListener("click", function () { inspectRecord(irec.id); });
    } else {
      $("chartHud").hidden = true;
      $("chartStats").hidden = false;
      if (vals.length) {
        var last = vals[vals.length - 1].v;
        var minV = Math.min.apply(null, vals.map(function (x) { return x.v; }));
        var maxV = Math.max.apply(null, vals.map(function (x) { return x.v; }));
        var rightLabel = (sDef.key === "weight_kg" && ref && ref.line !== undefined) ? "理想体重参考" : "窗口最高 / 最低";
        var rightVal = (sDef.key === "weight_kg" && ref && ref.line !== undefined)
          ? (ref.line.toFixed(1) + " " + unit)
          : (maxV.toFixed(sDigits) + " / " + minV.toFixed(sDigits));
        $("chartStats").innerHTML =
          '<div><div class="stat-label">' + escapeHtml(sDef.label) + '（最新）</div><div class="stat-val">' + escapeHtml(last.toFixed(sDigits)) + (unit ? ' <small style="font-size:13px;color:var(--ink-3)">' + escapeHtml(unit) + "</small>" : "") + "</div></div>" +
          '<div class="stat-box-right"><div class="stat-label">' + escapeHtml(rightLabel) + '</div><div class="stat-val sm">' + escapeHtml(rightVal) + "</div></div>";
      } else {
        $("chartStats").innerHTML = '<div style="color:var(--ink-3);font-size:13px">当前窗口暂无该指标数据</div>';
      }
    }

    if (!vals.length) {
      ctx.fillStyle = ink3;
      ctx.font = '13px "Plus Jakarta Sans", "PingFang SC", "Noto Sans SC", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("当前区间无有效数据", W / 2, H / 2);
      return;
    }

    var padL = 52, padR = 18, padT = 18, padB = 28;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;

    var yMin = Infinity, yMax = -Infinity;
    vals.forEach(function (p) { if (p.v < yMin) yMin = p.v; if (p.v > yMax) yMax = p.v; });
    if (ref && ref.line !== undefined) { yMin = Math.min(yMin, ref.line); yMax = Math.max(yMax, ref.line); }
    if (ref && ref.min !== undefined) { yMin = Math.min(yMin, ref.min); yMax = Math.max(yMax, ref.max); }
    var span = yMax - yMin;
    if (span < 0.8) { yMin -= 0.5; yMax += 0.5; span = yMax - yMin; }
    yMin -= span * 0.14;
    yMax += span * 0.14;

    var xOf = function (idx) { return i1 === i0 ? padL + plotW / 2 : padL + ((idx - i0) / (i1 - i0)) * plotW; };
    var yOf = function (v) { return padT + (1 - (v - yMin) / (yMax - yMin)) * plotH; };

    // Reference band or dashed ideal weight line (with non-colliding pill tag)
    function drawRefTag(text, x, y, align) {
      ctx.save();
      ctx.font = '600 11px "Space Grotesk", "PingFang SC", "Noto Sans SC", sans-serif';
      var tw = ctx.measureText(text).width;
      var ph = 18, pw = tw + 12;
      var rx = align === "right" ? x - pw : x;
      var ry = clamp(y - ph / 2, padT + 2, padT + plotH - ph - 2);
      ctx.fillStyle = surfaceSolid;
      ctx.globalAlpha = 0.88;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(rx, ry, pw, ph, 6);
      else ctx.rect(rx, ry, pw, ph);
      ctx.fill();
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = okColor;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = okColor;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(text, rx + 6, ry + ph / 2 + 0.5);
      ctx.restore();
    }

    if (ref && ref.min !== undefined) {
      var yTop = clamp(yOf(ref.max), padT, padT + plotH);
      var yBot = clamp(yOf(ref.min), padT, padT + plotH);
      ctx.save();
      ctx.globalAlpha = 0.11;
      ctx.fillStyle = okColor;
      ctx.fillRect(padL, yTop, plotW, Math.max(0, yBot - yTop));
      ctx.restore();
      drawRefTag(ref.label, padL + plotW - 6, yTop + 12, "right");
    } else if (ref && ref.line !== undefined) {
      var ly = yOf(ref.line);
      if (ly >= padT && ly <= padT + plotH) {
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = okColor;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(padL, ly);
        ctx.lineTo(padL + plotW, ly);
        ctx.stroke();
        ctx.restore();

        var rightBusy = false;
        var lastW = vals[vals.length - 1];
        if (lastW && Math.abs(yOf(lastW.v) - ly) < 28) rightBusy = true;
        var tagY = ly - 13 < padT + 8 ? ly + 13 : ly - 13;
        if (rightBusy) drawRefTag(ref.label, padL + 8, tagY, "left");
        else drawRefTag(ref.label, padL + plotW - 6, tagY, "right");
      }
    }

    // Horizontal gridlines & Y ticks
    ctx.font = '11px "Space Grotesk", "PingFang SC", "Noto Sans SC", sans-serif';
    for (var g = 0; g <= 3; g++) {
      var gy = padT + (g / 3) * plotH;
      var gv = yMax - (g / 3) * (yMax - yMin);
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(padL + plotW, gy);
      ctx.stroke();
      ctx.fillStyle = ink3;
      ctx.textAlign = "right";
      ctx.fillText(gv.toFixed(sDigits), padL - 8, gy + 4);
    }

    // Primary smooth luminous area fill + glowing spline stroke
    var pts = vals.map(function (p) { return [xOf(p.idx), yOf(p.v)]; });
    if (pts.length >= 2) {
      ctx.save();
      var grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
      grad.addColorStop(0, seriesColor);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = isLight ? 0.18 : 0.24;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], padT + plotH);
      ctx.lineTo(pts[0][0], pts[0][1]);
      drawSmoothPath(ctx, pts);
      ctx.lineTo(pts[pts.length - 1][0], padT + plotH);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    drawSmoothPath(ctx, pts);
    ctx.strokeStyle = seriesColor;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (!isLight) {
      ctx.shadowColor = seriesColor;
      ctx.shadowBlur = 10;
    }
    ctx.stroke();
    ctx.restore();

    // Data point nodes (open amber ring for weight-only records)
    if (vals.length <= 28) {
      vals.forEach(function (p) {
        var px = xOf(p.idx), py = yOf(p.v);
        var weightOnly = !(p.rec.impedance_ohm > 0) && p.rec.metrics && p.rec.metrics.has_body_fat === false;
        ctx.beginPath();
        ctx.arc(px, py, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = surfaceSolid;
        ctx.fill();
        ctx.lineWidth = 2.1;
        ctx.strokeStyle = weightOnly ? warnColor : seriesColor;
        ctx.stroke();
      });
    }

    // Non-overlapping X-axis dates
    ctx.fillStyle = ink3;
    ctx.font = '11px "Space Grotesk", "PingFang SC", "Noto Sans SC", sans-serif';
    var lastLblX = -999;
    var endX = xOf(i1);
    for (var xi = i0; xi <= i1; xi++) {
      var tx = xOf(xi);
      var isLast = xi === i1;
      if (isLast || (tx - lastLblX >= 66 && endX - tx >= 72)) {
        ctx.textAlign = isLast ? "right" : (xi === i0 ? "left" : "center");
        ctx.fillText(shortMd(state.records[xi].measured_at), tx, H - 7);
        lastLblX = tx;
      }
    }

    // Magnetic vertical laser crosshair
    if (state.inspectIdx >= i0 && state.inspectIdx <= i1) {
      var cx = xOf(state.inspectIdx);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = seriesColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx, padT);
      ctx.lineTo(cx, padT + plotH);
      ctx.stroke();
      ctx.restore();

      var matched = vals.find(function (p) { return p.idx === state.inspectIdx; });
      if (matched) {
        var cy = yOf(matched.v);
        ctx.save();
        ctx.shadowColor = seriesColor;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(cx, cy, 6.2, 0, Math.PI * 2);
        ctx.fillStyle = surfaceSolid;
        ctx.fill();
        ctx.lineWidth = 2.8;
        ctx.strokeStyle = seriesColor;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function historyRowHtml(rec, prev, deskSelected) {
    var u = unitOf(FIELDS.weight_kg);
    var m = rec.metrics || {};
    var wt = trendFor(rec, prev, FIELDS.weight_kg, "较上次");
    var hasFat = m.has_body_fat !== false && isNum(m.body_fat_percent);
    var sc = numVal(rec, "body_score");
    var scLvl = sc === null ? "" : (sc >= 85 ? "good" : (sc >= 75 ? "normal" : (sc >= 60 ? "high" : "alert")));
    return '<button class="hist-row' + (deskSelected ? " selected" : "") + '" type="button" data-rid="' + escapeHtml(rec.id) + '">' +
      '<div><div class="hist-weight">' + escapeHtml(fmtField(FIELDS.weight_kg, rec.weight_kg)) + "<small>" + escapeHtml(u) + "</small>" +
      (wt && wt.shortText !== "--" ? ' <span class="delta-' + wt.tone + '" style="font-size:12px">' + escapeHtml(wt.arrow + " " + wt.shortText) + "</span>" : "") +
      '</div><div class="hist-time">' + escapeHtml(dateText(rec.measured_at) + " · " + clockText(rec.measured_at)) + "</div></div>" +
      '<div class="hist-right"><div><div class="hist-fat">' + (hasFat ? ("体脂 " + Number(m.body_fat_percent).toFixed(1) + "%") : "仅测体重") + "</div>" +
      '<div class="hist-tags">' + (isNum(m.bmi) ? ("BMI " + Number(m.bmi).toFixed(1)) : "") +
      (sc !== null ? ' <span class="badge b-' + scLvl + '">' + Math.round(sc) + "分</span>" : "") +
      '</div></div><span class="chev" aria-hidden="true">›</span></div></button>';
  }

  function renderTrendRecent() {
    var host = $("trendRecentList");
    if (!host) return;
    var n = state.records.length;
    if (!n) { host.innerHTML = '<div style="padding:20px;text-align:center;color:var(--ink-3);font-size:13px">暂无测量记录</div>'; return; }
    var desk = isDesktopInspector();
    var rows = [];
    for (var i = n - 1; i >= Math.max(0, n - 6); i--) {
      var rec = state.records[i];
      var prev = i > 0 ? state.records[i - 1] : null;
      var sel = desk && state.page === "trends" && String(state.activeRecordId) === String(rec.id);
      rows.push(historyRowHtml(rec, prev, sel));
    }
    host.innerHTML = rows.join("");
  }

  function renderHistoryList() {
    var host = $("historyList");
    if (!host) return;
    var filtered = [];
    for (var i = state.records.length - 1; i >= 0; i--) {
      var r = state.records[i];
      var hasFat = r.metrics && r.metrics.has_body_fat !== false && isNum(r.metrics.body_fat_percent);
      if (state.historyFilter === "bia" && !hasFat) continue;
      if (state.historyFilter === "weight" && hasFat) continue;
      filtered.push({ rec: r, prev: i > 0 ? state.records[i - 1] : null });
    }
    $("historyCountNote").textContent = "共 " + filtered.length + " 条";
    $("historyEmpty").hidden = filtered.length > 0;
    if (!filtered.length) { host.innerHTML = ""; return; }

    var groups = [];
    var byMonth = {};
    var desk = isDesktopInspector();
    filtered.slice(0, 120).forEach(function (entry) {
      var mk = monthKey(entry.rec.measured_at);
      if (!byMonth[mk]) {
        byMonth[mk] = { title: mk, items: [] };
        groups.push(byMonth[mk]);
      }
      var sel = desk && state.page === "history" && String(state.activeRecordId) === String(entry.rec.id);
      byMonth[mk].items.push(historyRowHtml(entry.rec, entry.prev, sel));
    });

    host.innerHTML = groups.map(function (g) {
      return '<div class="month-group-title">' + escapeHtml(g.title) + '</div><div class="card card--flush">' + g.items.join("") + "</div>";
    }).join("");
  }

  /* ---- Inspector & Bottom Sheet Details ---- */
  function metricDetailHtml(item, includeClose) {
    var scaleHtml = "";
    if (item.scale) {
      scaleHtml = '<div class="sheet-scale-box">' +
        '<div class="sheet-scale-head"><span>参考区间</span><span>' + escapeHtml(item.scale.standardText) + "</span></div>" +
        (item.key === "visceral_level" ? visceralLedHtml(item.rawValue) : scaleBarHtml(item.scale, item.status)) +
        '<div class="sheet-ticks">' + item.scale.ticks.map(function (t) {
          return '<span class="sheet-tick" style="left:' + t.pct + '%">' + escapeHtml(t.label) + "</span>";
        }).join("") + "</div>" +
        '<div class="sheet-zones">' + item.scale.segments.map(function (s) {
          return '<span class="' + (s.active ? "active" : "") + '">' + escapeHtml(s.label) + "</span>";
        }).join("") + "</div></div>";
    }
    return '<div class="sheet-head"><h3>' + escapeHtml(item.label) + " " + badgeHtml(item.status) + "</h3>" +
      (includeClose ? '<button class="sheet-close" id="sheetCloseBtn" type="button" aria-label="关闭">×</button>' : "") + "</div>" +
      '<div class="sheet-big">' + escapeHtml(item.valueText) + (item.unit ? "<small>" + escapeHtml(item.unit) + "</small>" : "") + "</div>" +
      (item.trend ? '<span class="delta-pill ' + item.trend.tone + '">' + escapeHtml(item.trend.arrow + " " + item.trend.text) + "</span>" : "") +
      scaleHtml +
      '<div class="sheet-hint">' + escapeHtml(item.hint) + "</div>";
  }

  function recordDetailHtml(rec, includeClose) {
    var m = rec.metrics || {};
    var u = unitOf(FIELDS.weight_kg);
    var cells = [
      ["BMI", fmtField(FIELDS.bmi, m.bmi)],
      ["体脂率", isNum(m.body_fat_percent) ? (Number(m.body_fat_percent).toFixed(1) + "%") : "--"],
      ["肌肉量", isNum(m.muscle_kg) ? (fmtField(FIELDS.muscle_kg, m.muscle_kg) + " 公斤") : "--"],
      ["水分率", isNum(m.water_percent) ? (Number(m.water_percent).toFixed(1) + "%") : "--"],
      ["内脏脂肪", isNum(m.visceral_level) ? (Number(m.visceral_level).toFixed(1) + " 级") : "--"],
      ["骨量", isNum(m.bone_kg) ? (fmtField(FIELDS.bone_kg, m.bone_kg) + " 公斤") : "--"],
      ["基础代谢", isNum(m.bmr_kcal) ? (Math.round(Number(m.bmr_kcal)) + " kcal") : "--"],
      ["理想体重", isNum(m.ideal_weight_kg) ? (fmtField(FIELDS.ideal_weight_kg, m.ideal_weight_kg) + " " + u) : "--"],
      ["身体评分", isNum(m.body_score) ? (Math.round(Number(m.body_score)) + " 分") : "--"]
    ];
    return '<div class="sheet-head"><h3>' + escapeHtml(dateText(rec.measured_at) + " " + clockText(rec.measured_at)) + "</h3>" +
      (includeClose ? '<button class="sheet-close" id="sheetCloseBtn" type="button" aria-label="关闭">×</button>' : "") + "</div>" +
      '<div class="sheet-big">' + escapeHtml(fmtField(FIELDS.weight_kg, rec.weight_kg)) + "<small>" + escapeHtml(u) + "</small></div>" +
      '<div class="muted">' + escapeHtml(m.body_type || (m.has_body_fat === false ? "仅测体重记录" : "完整体成分记录")) + "</div>" +
      '<div class="sheet-grid">' + cells.map(function (c) {
        return '<div class="sheet-cell"><b>' + escapeHtml(c[1]) + "</b><span>" + escapeHtml(c[0]) + "</span></div>";
      }).join("") + "</div>" +
      '<div class="actions"><button class="btn btn--destructive" data-del-rec="' + escapeHtml(rec.id) + '" type="button">删除此条记录</button></div>';
  }

  function renderMetricInInspector(key) {
    var item = state.view && state.view.metricMap && state.view.metricMap[key];
    if (!item || !$("inspectorBody")) return;
    state.activeMetricKey = key;
    var map = state.view.metricMap;
    var rec = state.view.rec || {};
    var quickKeys = ["water_percent", "protein_percent", "bone_kg", "lbm_kg", "bmr_kcal", "metabolic_age"];
    var quickHtml = '<div class="inspector-divider"></div>' +
      '<div class="inspector-subhead"><span>本次其他指标</span><span>' +
      (rec.metrics && rec.metrics.has_body_fat !== false ? "完整体成分" : "仅测体重") +
      '</span></div><div class="inspector-tele-grid">' +
      quickKeys.map(function (qk) {
        var qi = map[qk];
        if (!qi) return "";
        var unitTxt = qi.unit ? qi.unit.replace("/天", "") : "";
        return '<button class="inspector-tele-cell' + (qk === key ? " selected" : "") + '" type="button" data-mkey="' + escapeHtml(qk) + '">' +
          '<span class="inspector-tele-k">' + escapeHtml(qi.label) + '</span>' +
          '<span class="inspector-tele-v">' + escapeHtml(qi.valueText) + (unitTxt ? '<small>' + escapeHtml(unitTxt) + '</small>' : "") + '</span></button>';
      }).join("") + '</div>';

    $("inspectorBody").innerHTML = metricDetailHtml(item, false) + quickHtml;
    $("inspectorBody").querySelectorAll("[data-mkey]").forEach(function (el) {
      el.addEventListener("click", function () { renderMetricInInspector(el.getAttribute("data-mkey")); });
    });
    document.querySelectorAll("[data-mkey]").forEach(function (el) {
      el.classList.toggle("selected", el.getAttribute("data-mkey") === key);
    });
  }

  function renderSettingsInInspector() {
    if (!isDesktopInspector() || !$("inspectorBody")) return;
    var p = state.profile || {};
    var idealKg = computeIdealWeightKg(p.height_cm, p.sex);
    var u = unitOf(FIELDS.weight_kg);
    var f = factorOf(FIELDS.weight_kg);
    var activeCount = (state.devices || []).filter(function (d) { return d.active !== false; }).length;
    var lastRec = state.records.length ? state.records[state.records.length - 1] : null;
    var lastTime = lastRec && lastRec.measured_at ? String(lastRec.measured_at).slice(0, 16) : "暂无记录";
    $("inspectorBody").innerHTML =
      '<div class="sheet-head"><h3>网关与设备摘要</h3>' +
      '<span class="badge ' + (state.demo ? "b-high" : "b-good") + '">' + (state.demo ? "演示模式" : "局域网直连") + '</span></div>' +
      '<div class="muted" style="margin-bottom:10px">本地网关直接接收斐讯 S7 / S7P 上报数据，所有记录保存在本地 JSONL 文件（<code>data/records.jsonl</code>）。</div>' +
      '<div class="inspector-kv-list">' +
      '<div class="inspector-kv"><span>网关端点</span><strong>' + escapeHtml(state.demo ? "内置演示数据" : (state.gateway || "同源直连")) + '</strong></div>' +
      '<div class="inspector-kv"><span>已启用体脂秤</span><strong>' + activeCount + ' 台</strong></div>' +
      '<div class="inspector-kv"><span>总留存记录</span><strong>' + state.total + ' 条</strong></div>' +
      '<div class="inspector-kv"><span>理想体重</span><strong>' + (idealKg !== null ? ((idealKg * f).toFixed(1) + " " + u) : "--") + '</strong></div>' +
      '<div class="inspector-kv"><span>最近测量</span><strong>' + escapeHtml(lastTime) + '</strong></div>' +
      '</div>' +
      '<div class="sheet-hint">配网提示：斐讯 S7 / S7P 仅支持 2.4GHz Wi-Fi，且配网终端须与宿主机原生运行的本地网关处于同一局域网段。</div>';
  }

  function openSheet(html) {
    $("sheet").innerHTML = '<div class="sheet-handle" aria-hidden="true"></div>' + html;
    var ov = $("overlay");
    ov.hidden = false;
    requestAnimationFrame(function () { ov.classList.add("show"); });
    document.body.classList.add("locked");
    var closeBtn = $("sheetCloseBtn");
    if (closeBtn) closeBtn.addEventListener("click", closeSheet);
    var delBtn = $("sheet").querySelector("[data-del-rec]");
    if (delBtn) delBtn.addEventListener("click", function () { deleteRecord(delBtn.getAttribute("data-del-rec")); });
  }

  function closeSheet() {
    var ov = $("overlay");
    ov.classList.remove("show");
    document.body.classList.remove("locked");
    setTimeout(function () { if (!ov.classList.contains("show")) ov.hidden = true; }, 200);
  }

  function inspectMetric(key) {
    var item = state.view && state.view.metricMap && state.view.metricMap[key];
    if (!item) return;
    if (isDesktopInspector()) renderMetricInInspector(key);
    else openSheet(metricDetailHtml(item, true));
  }

  function inspectRecord(id) {
    var rec = state.records.find(function (r) { return String(r.id) === String(id); });
    if (!rec) return;
    state.activeRecordId = rec.id;
    if (isDesktopInspector()) {
      $("inspectorBody").innerHTML = recordDetailHtml(rec, false);
      var delBtn = $("inspectorBody").querySelector("[data-del-rec]");
      if (delBtn) delBtn.addEventListener("click", function () { deleteRecord(delBtn.getAttribute("data-del-rec")); });
      document.querySelectorAll("[data-rid]").forEach(function (el) {
        el.classList.toggle("selected", el.getAttribute("data-rid") === String(rec.id));
      });
    } else {
      openSheet(recordDetailHtml(rec, true));
    }
  }

  function deleteRecord(id) {
    if (!window.confirm("删除后无法恢复，确定删除这条测量记录吗？")) return;
    if (state.demo) {
      state.records = state.records.filter(function (r) { return String(r.id) !== String(id); });
      state.total = state.records.length;
      state.cursor = Math.max(0, Math.min(state.cursor, state.records.length - 1));
      closeSheet();
      renderHome();
      resetTrendViewport();
      renderHistoryList();
      toast("已从演示记录中移除");
      return;
    }
    api("/api/records/" + encodeURIComponent(id), { method: "DELETE" }).then(function () {
      closeSheet();
      toast("记录已删除");
      loadAll(true);
    }).catch(function (err) { toast(err.message || "删除失败"); });
  }

  /* ---- Profile, Devices & Gateway Settings ---- */
  function updateIdealPreview() {
    var h = Number($("heightInput").value);
    var sex = state.profile.sex === "female" ? "female" : "male";
    var idealKg = computeIdealWeightKg(h, sex);
    var f = factorOf(FIELDS.weight_kg);
    var u = unitOf(FIELDS.weight_kg);
    if (idealKg !== null) {
      $("profileIdealVal").textContent = (idealKg * f).toFixed(1) + " " + u;
      $("profileIdealFormula").textContent = sex === "female"
        ? ("女性标准公式 0.6 × (" + h + " − 70) · 平衡区间 ±10%")
        : ("男性标准公式 0.7 × (" + h + " − 80) · 平衡区间 ±10%");
    } else {
      $("profileIdealVal").textContent = "--";
      $("profileIdealFormula").textContent = "输入 50–250 cm 身高后自动计算";
    }
  }

  function fillSettings() {
    if (document.activeElement !== $("gatewayInput")) $("gatewayInput").value = state.gateway;
    if (document.activeElement !== $("tokenInput")) $("tokenInput").value = state.token;
    var p = state.profile || {};
    if (document.activeElement !== $("nameInput")) $("nameInput").value = p.name || "我";
    if (document.activeElement !== $("heightInput")) $("heightInput").value = p.height_cm || 175;
    if (document.activeElement !== $("birthInput")) $("birthInput").value = p.birth_date || "";
    var age = ageFromBirth(p.birth_date, p.age);
    if (age !== null) { $("profileAgeBadge").hidden = false; $("profileAgeBadge").textContent = age + " 岁"; }
    else $("profileAgeBadge").hidden = true;
    var sex = p.sex === "female" ? "female" : "male";
    $("sexSeg").setAttribute("data-pos", sex === "female" ? "1" : "0");
    $("sexSeg").querySelectorAll("button").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-sex") === sex ? "true" : "false");
    });
    if ($("themeModeSeg")) {
      $("themeModeSeg").setAttribute("data-pos", state.themeMode === "light" ? "1" : (state.themeMode === "dark" ? "2" : "0"));
      $("themeModeSeg").querySelectorAll("button").forEach(function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-tmode") === state.themeMode ? "true" : "false");
      });
    }
    updateIdealPreview();
    renderDevices();
  }

  function renderDevices() {
    var list = state.devices || [];
    var activeCount = list.filter(function (d) { return d.active !== false; }).length;
    $("deviceCountLabel").textContent = activeCount + " 台启用";
    if (!list.length) {
      $("devicesList").innerHTML = '<div class="muted" style="margin:6px 0 0">尚未绑定设备，请参照下方七段数码管配网图示完成局域网绑定。</div>';
      return;
    }
    $("devicesList").innerHTML = list.map(function (d) {
      var active = d.active !== false;
      return '<div class="dev-item">' +
        '<div class="dev-top"><span class="dev-name">' + escapeHtml(d.name || "脂商秤") + "</span>" +
        '<span class="badge ' + (active ? "b-normal" : "b-neutral") + '">' + (active ? "已绑定" : "已解绑") + "</span></div>" +
        '<div class="dev-mac">' + escapeHtml(d.mac) + (d.last_seen ? (" · 最近同步 " + escapeHtml(String(d.last_seen).slice(0, 16))) : "") + "</div>" +
        '<div class="dev-ops">' +
        (active
          ? '<button class="dev-btn rename" type="button" data-act="rename" data-mac="' + escapeHtml(d.mac) + '" data-name="' + escapeHtml(d.name || "") + '">重命名</button>' +
            '<button class="dev-btn unbind" type="button" data-act="unbind" data-mac="' + escapeHtml(d.mac) + '">解绑</button>'
          : '<button class="dev-btn reactivate" type="button" data-act="reactivate" data-mac="' + escapeHtml(d.mac) + '" data-name="' + escapeHtml(d.name || "") + '">重新激活</button>') +
        "</div></div>";
    }).join("");
  }

  function buildProfilePayload() {
    var name = ($("nameInput").value || "我").trim().slice(0, 20) || "我";
    var height = Number($("heightInput").value);
    var birth = ($("birthInput").value || "").trim();
    var sex = state.profile.sex === "female" ? "female" : "male";
    if (!(height >= 50 && height <= 250)) { toast("身高需在 50–250 cm 之间"); return null; }
    if (!birth) { toast("请选择出生日期"); return null; }
    return { name: name, height_cm: height, birth_date: birth, sex: sex };
  }

  function saveProfile(andRecompute) {
    var payload = buildProfilePayload();
    if (!payload) return;
    if (state.demo) {
      state.profile = Object.assign({}, state.profile, payload);
      state.records = buildDemoRecords(state.profile);
      state.cursor = state.records.length - 1;
      renderHome();
      resetTrendViewport();
      renderHistoryList();
      fillSettings();
      toast(andRecompute ? "演示档案已更新并重算历史" : "演示档案已更新");
      return;
    }
    if (andRecompute && !window.confirm("将先保存当前档案，并用新参数重算全部历史体成分（不影响原始体重与阻抗）。确定执行吗？")) return;
    api("/api/profile", { method: "POST", body: JSON.stringify(payload) })
      .then(function (res) {
        state.profile = res.profile || state.profile;
        if (!andRecompute) { toast("档案已保存"); return loadAll(true); }
        return api("/api/records/recompute", { method: "POST", body: "{}" }).then(function (r) {
          toast("已重算 " + (r.updated || 0) + " 条历史记录");
          return loadAll(true);
        });
      })
      .catch(function (err) { toast(err.message || "操作失败"); });
  }

  function showGwStatus(msg, isErr) {
    var el = $("gatewayStatus");
    el.textContent = msg;
    el.className = "status-banner show" + (isErr ? " error" : "");
  }

  function testGateway() {
    var target = normalizeGateway($("gatewayInput").value);
    var tok = ($("tokenInput").value || "").trim();
    if (!target) { showGwStatus("网关地址格式不对", true); return; }
    showGwStatus("正在连接 " + target + " …", false);
    api("/api/status", {}, target, tok).then(function (data) {
      var dev = data.device || {};
      showGwStatus("连接成功（v" + (data.version || "1.2") + " · " + (dev.online ? "秤在线" : "秤待机") + " · " + (dev.count || 0) + " 条记录）", false);
    }).catch(function (err) {
      showGwStatus("连接失败：" + (err.message || "请检查地址、端口或口令"), true);
    });
  }

  function saveGateway() {
    var target = normalizeGateway($("gatewayInput").value);
    if (!target) { showGwStatus("网关地址格式不对", true); return; }
    var tok = ($("tokenInput").value || "").trim();
    state.gateway = target;
    state.token = tok;
    state.demo = false;
    $("demoBanner").hidden = true;
    $("simWeighBtn").hidden = true;
    try {
      localStorage.setItem(STORAGE_GATEWAY, target);
      localStorage.setItem(STORAGE_TOKEN, tok);
      localStorage.removeItem(STORAGE_DEMO);
    } catch (e) {}
    toast("网关配置已保存");
    loadAll(false);
  }

  /* ---- Live Gateway Loader (with graceful Demo fallback when standalone) ---- */
  function loadAll(silent) {
    if (state.demo || state.loading) return Promise.resolve();
    if (!state.gateway) {
      setConn("err", "未配置网关");
      $("homeEmpty").hidden = false;
      $("homeContent").hidden = true;
      $("homeEmptyTitle").textContent = "尚未配置本地网关";
      $("homeEmptyDesc").textContent = "请前往「设备与档案」填写局域网网关地址（如 http://192.168.1.10:8088）。";
      return Promise.resolve();
    }
    state.loading = true;
    $("refreshBtn").classList.add("spin");
    if (!silent) setConn("", "连接中…");
    var fetchLimit = Math.max(INITIAL_BATCH, state.loadedOffset || INITIAL_BATCH);
    return Promise.all([
      api("/api/status"),
      api("/api/records?limit=" + fetchLimit)
    ]).then(function (results) {
      var st = results[0] || {};
      var recRes = results[1] || {};
      $("homeAuthBanner").hidden = true;
      $("demoBanner").hidden = true;
      $("simWeighBtn").hidden = true;
      if ($("gatewayModeBadge")) { $("gatewayModeBadge").textContent = "局域网直连"; $("gatewayModeBadge").className = "badge b-good"; }
      state.profile = st.profile || state.profile;
      state.device = st.device || { online: false, count: 0 };
      state.devices = st.devices || [];
      var prevLastId = state.records.length ? state.records[state.records.length - 1].id : 0;
      var wasLatest = !state.records.length || state.cursor === state.records.length - 1;
      var items = recRes.items || [];
      state.records = sortAsc(items);
      state.loadedOffset = items.length;
      state.total = Number(recRes.total) || state.records.length;
      state.hasMore = state.loadedOffset < state.total;
      if (wasLatest || state.cursor >= state.records.length) {
        state.cursor = Math.max(0, state.records.length - 1);
      }
      var newLastId = state.records.length ? state.records[state.records.length - 1].id : 0;
      var dataChanged = prevLastId !== newLastId || !state.records.length || !state.hasViewport;
      if (silent && prevLastId && newLastId && newLastId !== prevLastId) {
        triggerOrbScan();
        toast("收到新的测量记录");
      }
      $("homeEmptyTitle").textContent = "等待首次上秤记录";
      $("homeEmptyDesc").textContent = "赤脚踩在体脂秤电极片上并双手轻握手柄，测量完成后数据将在数秒内自动同步。";
      setConn(state.device.online ? "on" : "conn", state.device.online ? "秤在线" : "网关已连接");
      renderHome();
      if (!silent || dataChanged) resetTrendViewport();
      else if (state.page === "trends") renderTrendChart();
      renderHistoryList();
      if (state.page === "settings") fillSettings();
    }).catch(function (err) {
      if (err && err.status === 401) {
        setConn("err", "需要口令");
        $("homeAuthBanner").hidden = false;
      } else {
        setConn("err", "未连接网关");
        if (!state.records.length) {
          $("homeEmpty").hidden = false;
          $("homeContent").hidden = true;
          $("homeEmptyTitle").textContent = "未检测到本地网关服务";
          $("homeEmptyDesc").textContent = ((err && err.message) || "请确认本地网关已启动") + "；请检查网关运行状态，或前往「设备与档案」核对网关地址。";
        }
        if (!silent) toast("暂时无法连接网关");
      }
    }).finally(function () {
      state.loading = false;
      $("refreshBtn").classList.remove("spin");
    });
  }

  function switchPage(page) {
    state.page = page;
    $("toolbarTitle").textContent = PAGE_TITLES[page] || "脂商秤";
    document.querySelectorAll(".page").forEach(function (el) {
      el.classList.toggle("active", el.id === "page-" + page);
    });
    document.querySelectorAll("[data-page]").forEach(function (btn) {
      var active = btn.getAttribute("data-page") === page;
      if (active) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
    if (page === "home") {
      startOrbLoop();
      if (isDesktopInspector() && state.view) renderMetricInInspector(state.activeMetricKey || "body_fat_percent");
    }
    if (page === "trends") {
      requestAnimationFrame(renderTrends);
      if (isDesktopInspector() && state.records.length) {
        inspectRecord(state.activeRecordId || state.records[state.records.length - 1].id);
      }
    }
    if (page === "history") {
      renderHistoryList();
      if (isDesktopInspector() && state.records.length) {
        inspectRecord(state.activeRecordId || state.records[state.records.length - 1].id);
      }
    }
    if (page === "settings") {
      fillSettings();
      renderSettingsInInspector();
    }
  }

  function syncUnitControls() {
    var pos = state.unit === "jin" ? "1" : "0";
    ["sidebarUnitSeg", "topUnitSeg"].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.setAttribute("data-pos", pos);
      el.querySelectorAll("button").forEach(function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-unit") === state.unit ? "true" : "false");
      });
    });
  }

  function setUnit(next) {
    state.unit = next === "jin" ? "jin" : "kg";
    try { localStorage.setItem(STORAGE_UNIT, state.unit); } catch (e) {}
    syncUnitControls();
    renderHome();
    if (state.page === "trends") renderTrends();
    if (state.page === "history") renderHistoryList();
    if (state.page === "settings") updateIdealPreview();
  }

  function animateRecordSwitch(dir) {
    var cls = dir === "prev" ? "rec-enter-prev" : "rec-enter-next";
    [[$("heroCard"), ""], [$("coreGrid"), "rec-stagger-1"], [$("groupsWrap"), "rec-stagger-2"]].forEach(function (pair) {
      var el = pair[0];
      if (!el) return;
      el.classList.remove("rec-enter-prev", "rec-enter-next", "rec-stagger-1", "rec-stagger-2");
      void el.offsetWidth;
      el.classList.add(cls);
      if (pair[1]) el.classList.add(pair[1]);
    });
  }

  function bumpEdge(dir) {
    var el = $("heroCard");
    if (!el) return;
    var cls = dir === "left" ? "rec-bump-left" : "rec-bump-right";
    el.classList.remove("rec-bump-left", "rec-bump-right");
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function stepRecord(delta) {
    if (!state.records.length) return;
    var next = state.cursor + delta;
    if (next < 0) { bumpEdge("right"); return; }
    if (next >= state.records.length) { bumpEdge("left"); return; }
    state.cursor = next;
    renderHome();
    animateRecordSwitch(delta < 0 ? "prev" : "next");
    triggerOrbScan();
  }

  function bindSwipeGesture() {
    var hero = $("heroCard");
    if (!hero) return;
    var sx = 0, sy = 0, tracking = false, locked = false;
    hero.addEventListener("touchstart", function (e) {
      if (e.touches.length !== 1) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      tracking = true;
      locked = false;
    }, { passive: true });
    hero.addEventListener("touchmove", function (e) {
      if (!tracking || e.touches.length !== 1) return;
      var dx = e.touches[0].clientX - sx;
      var dy = e.touches[0].clientY - sy;
      if (!locked) {
        if (Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx)) { tracking = false; return; }
        if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.2) locked = true;
      }
      if (locked) {
        var atEdge = (dx > 0 && state.cursor <= 0) || (dx < 0 && state.cursor >= state.records.length - 1);
        hero.style.transition = "none";
        hero.style.transform = "translateX(" + clamp(dx * (atEdge ? 0.22 : 0.45), -64, 64).toFixed(1) + "px)";
      }
    }, { passive: true });
    hero.addEventListener("touchend", function (e) {
      if (!tracking) return;
      tracking = false;
      var dx = (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : sx) - sx;
      hero.style.transition = "";
      hero.style.transform = "";
      if (locked && Math.abs(dx) > 48) stepRecord(dx > 0 ? -1 : 1);
    }, { passive: true });
  }

  function bindCanvasInteractions() {
    var canvas = $("trendCanvas");
    var pickIdxAt = function (clientX) {
      var rect = canvas.getBoundingClientRect();
      var padL = 52;
      var padR = 18;
      var plotW = Math.max(1, rect.width - padL - padR);
      var ratio = clamp((clientX - rect.left - padL) / plotW, 0, 1);
      var i0 = Math.floor(state.winStart), i1 = Math.ceil(state.winEnd);
      return clamp(Math.round(i0 + ratio * (i1 - i0)), i0, i1);
    };

    canvas.addEventListener("pointerdown", function (e) {
      if (!state.records.length) return;
      state.dragging = true;
      state.dragMoved = false;
      state.dragStartX = e.clientX;
      state.dragStartWin = { s: state.winStart, e: state.winEnd };
      if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", function (e) {
      if (!state.records.length) return;
      if (state.dragging && state.dragStartWin) {
        var dx = e.clientX - state.dragStartX;
        if (Math.abs(dx) > 6) state.dragMoved = true;
        if (!state.dragMoved) return;
        var rect = canvas.getBoundingClientRect();
        var plotW = Math.max(1, rect.width - 70);
        var span = state.dragStartWin.e - state.dragStartWin.s;
        var shift = -(dx / plotW) * span;
        var maxS = Math.max(0, state.records.length - 1 - span);
        var ns = clamp(state.dragStartWin.s + shift, 0, maxS);
        state.winStart = ns;
        state.winEnd = ns + span;
        state.inspectIdx = -1;
        renderTrendChart();
        maybeLoadOlder();
      } else if (e.pointerType === "mouse") {
        var hoverIdx = pickIdxAt(e.clientX);
        if (hoverIdx !== state.inspectIdx) { state.inspectIdx = hoverIdx; renderTrendChart(); }
      }
    });
    canvas.addEventListener("pointerleave", function (e) {
      if (e.pointerType === "mouse" && !state.dragging && state.inspectIdx !== -1) {
        state.inspectIdx = -1;
        renderTrendChart();
      }
    });
    canvas.addEventListener("pointerup", function (e) {
      if (!state.dragging) return;
      state.dragging = false;
      if (!state.dragMoved) {
        var idx = pickIdxAt(e.clientX);
        state.inspectIdx = state.inspectIdx === idx ? -1 : idx;
        renderTrendChart();
      }
    });
    canvas.addEventListener("pointercancel", function () { state.dragging = false; });
    canvas.addEventListener("wheel", function (e) {
      if (!state.records.length) return;
      e.preventDefault();
      zoomTrend(e.deltaY < 0 ? 1.3 : 1 / 1.3);
    }, { passive: false });

    if (typeof ResizeObserver !== "undefined" && $("canvasWrap")) {
      new ResizeObserver(function () {
        if (state.page === "trends") renderTrendChart();
      }).observe($("canvasWrap"));
    }
  }

  function bindSpecularSpotlight() {
    document.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      var card = e.target && e.target.closest ? e.target.closest(".specular-card") : null;
      if (!card) return;
      var r = card.getBoundingClientRect();
      card.style.setProperty("--mx", ((e.clientX - r.left) / Math.max(1, r.width) * 100).toFixed(1) + "%");
      card.style.setProperty("--my", ((e.clientY - r.top) / Math.max(1, r.height) * 100).toFixed(1) + "%");
    }, { passive: true });
  }

  function bindEvents() {
    document.querySelectorAll("[data-page]").forEach(function (btn) {
      btn.addEventListener("click", function () { switchPage(btn.getAttribute("data-page")); });
    });
    document.querySelectorAll("[data-unit]").forEach(function (btn) {
      btn.addEventListener("click", function () { setUnit(btn.getAttribute("data-unit")); });
    });

    $("sidebarToggleBtn").addEventListener("click", function () {
      var collapsed = $("appShell").classList.toggle("sidebar-collapsed");
      $("sidebarToggleBtn").setAttribute("aria-expanded", collapsed ? "false" : "true");
    });
    $("inspectorToggleBtn").addEventListener("click", function () {
      var collapsed = $("appShell").classList.toggle("inspector-collapsed");
      $("inspectorToggleBtn").setAttribute("aria-expanded", collapsed ? "false" : "true");
      $("inspectorToggleBtn").classList.toggle("active", !collapsed);
      if (!collapsed && state.page === "home" && state.view) renderMetricInInspector(state.activeMetricKey || "body_fat_percent");
      if (!collapsed && state.page === "settings") renderSettingsInInspector();
    });

    $("refreshBtn").addEventListener("click", function () {
      if (state.demo) { triggerOrbScan(); toast("演示数据已刷新"); }
      else loadAll(false);
    });
    $("emptyRefreshBtn").addEventListener("click", function () { loadAll(false); });
    if ($("emptySettingsBtn")) $("emptySettingsBtn").addEventListener("click", function () { switchPage("settings"); });
    $("exitDemoBtn").addEventListener("click", function () {
      state.demo = false;
      try { localStorage.removeItem(STORAGE_DEMO); } catch (e) {}
      $("demoBanner").hidden = true;
      $("simWeighBtn").hidden = true;
      state.records = [];
      if (state.gateway) loadAll(false);
      else { renderHome(); setConn("", "未连接"); }
      toast("已退出演示模式");
    });

    // Hidden Easter Egg: tap "关于脂商秤" title 5 times to toggle dev Demo Mode
    if ($("aboutEasterEgg")) {
      var eggCount = 0;
      var eggTimer = null;
      $("aboutEasterEgg").style.cursor = "pointer";
      $("aboutEasterEgg").addEventListener("click", function () {
        eggCount += 1;
        clearTimeout(eggTimer);
        eggTimer = setTimeout(function () { eggCount = 0; }, 1800);
        if (eggCount === 3 || eggCount === 4) {
          toast("再点 " + (5 - eggCount) + " 次" + (state.demo ? "退出" : "开启") + "演示模式");
        } else if (eggCount >= 5) {
          eggCount = 0;
          if (state.demo) {
            state.demo = false;
            try { localStorage.removeItem(STORAGE_DEMO); } catch (e) {}
            $("demoBanner").hidden = true;
            $("simWeighBtn").hidden = true;
            state.records = [];
            fillSettings();
            if (state.gateway) loadAll(false);
            else { renderHome(); setConn("", "未连接"); }
            toast("已退出演示模式");
          } else {
            enterDemoMode(false);
            switchPage("home");
          }
        }
      });
    }

    if ($("themeModeSeg")) {
      $("themeModeSeg").addEventListener("click", function (e) {
        var btn = e.target.closest("[data-tmode]");
        if (!btn) return;
        applyThemeMode(btn.getAttribute("data-tmode"), true);
        var label = state.themeMode === "auto" ? "跟随系统" : (state.themeMode === "dark" ? "深色模式" : "浅色模式");
        toast("已切换为" + label);
      });
    }
    $("simWeighBtn").addEventListener("click", simulateDemoWeighIn);
    if ($("bannerSimBtn")) $("bannerSimBtn").addEventListener("click", simulateDemoWeighIn);

    $("goAuthSettings").addEventListener("click", function () { switchPage("settings"); });
    $("goTrendsBtn").addEventListener("click", function () { switchPage("trends"); });
    $("sparkGoTrendsBtn").addEventListener("click", function () { switchPage("trends"); });
    $("goHistoryBtn").addEventListener("click", function () { switchPage("history"); });

    $("prevRecBtn").addEventListener("click", function () { stepRecord(-1); });
    $("nextRecBtn").addEventListener("click", function () { stepRecord(1); });
    $("jumpLatestBtn").addEventListener("click", function () {
      if (state.records.length && state.cursor !== state.records.length - 1) {
        state.cursor = state.records.length - 1;
        renderHome();
        animateRecordSwitch("next");
        triggerOrbScan();
      }
    });

    $("heroWeightTap").addEventListener("click", function () { inspectMetric("weight_kg"); });
    $("heroScoreTap").addEventListener("click", function () { triggerOrbScan(); inspectMetric("body_score"); });
    $("idealGaugeBtn").addEventListener("click", function () { inspectMetric("ideal_weight_kg"); });
    $("coreGrid").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-mkey]");
      if (btn) inspectMetric(btn.getAttribute("data-mkey"));
    });
    $("groupsWrap").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-mkey]");
      if (btn) inspectMetric(btn.getAttribute("data-mkey"));
    });

    $("compareSeg").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-mode]");
      if (!btn) return;
      var mode = btn.getAttribute("data-mode");
      state.compareMode = mode;
      $("compareSeg").setAttribute("data-pos", mode === "7d" ? "1" : (mode === "30d" ? "2" : "0"));
      $("compareSeg").querySelectorAll("button").forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      renderHome();
    });

    $("trendMetricTabs").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-key]");
      if (!btn) return;
      state.trendMetric = btn.getAttribute("data-key");
      state.inspectIdx = -1;
      $("trendMetricTabs").querySelectorAll(".metric-pill").forEach(function (b) {
        var on = b === btn;
        b.classList.toggle("active", on);
        b.setAttribute("aria-selected", on ? "true" : "false");
      });
      renderTrendChart();
    });

    $("jumpTrendLatestBtn").addEventListener("click", resetTrendViewport);
    $("zoomInBtn").addEventListener("click", function () { zoomTrend(1.45); });
    $("zoomOutBtn").addEventListener("click", function () { zoomTrend(1 / 1.45); });

    $("historyFilterSeg").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-hfilter]");
      if (!btn) return;
      var f = btn.getAttribute("data-hfilter");
      state.historyFilter = f;
      $("historyFilterSeg").setAttribute("data-pos", f === "bia" ? "1" : (f === "weight" ? "2" : "0"));
      $("historyFilterSeg").querySelectorAll("button").forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      renderHistoryList();
    });

    ["historyList", "trendRecentList"].forEach(function (id) {
      if ($(id)) {
        $(id).addEventListener("click", function (e) {
          var row = e.target.closest("[data-rid]");
          if (row) inspectRecord(row.getAttribute("data-rid"));
        });
      }
    });

    $("sexSeg").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-sex]");
      if (!btn) return;
      var sex = btn.getAttribute("data-sex");
      state.profile.sex = sex;
      $("sexSeg").setAttribute("data-pos", sex === "female" ? "1" : "0");
      $("sexSeg").querySelectorAll("button").forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      updateIdealPreview();
    });
    $("heightInput").addEventListener("input", updateIdealPreview);
    $("birthInput").addEventListener("change", function () {
      var age = ageFromBirth($("birthInput").value, null);
      if (age !== null) { $("profileAgeBadge").hidden = false; $("profileAgeBadge").textContent = age + " 岁"; }
      else $("profileAgeBadge").hidden = true;
    });
    $("saveProfileBtn").addEventListener("click", function () { saveProfile(false); });
    $("recomputeBtn").addEventListener("click", function () { saveProfile(true); });

    $("devicesList").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-act]");
      if (!btn) return;
      var act = btn.getAttribute("data-act");
      var mac = btn.getAttribute("data-mac");
      var name = btn.getAttribute("data-name") || "体脂秤";
      if (state.demo) { toast("演示模式下设备操作仅作展示"); return; }
      if (act === "rename") {
        var next = window.prompt("输入新的设备名称（最多 24 字）：", name);
        if (next === null || !next.trim()) return;
        api("/api/devices", { method: "POST", body: JSON.stringify({ mac: mac, name: next.trim() }) })
          .then(function () { toast("设备已重命名"); loadAll(true); })
          .catch(function (err) { toast(err.message || "重命名失败"); });
      } else if (act === "unbind") {
        if (!window.confirm("解绑后将暂时隐藏该设备记录并忽略新上报，随时可重新激活。确定解绑吗？")) return;
        api("/api/devices/" + encodeURIComponent(mac), { method: "DELETE" })
          .then(function () { toast("已解绑"); loadAll(true); })
          .catch(function (err) { toast(err.message || "解绑失败"); });
      } else if (act === "reactivate") {
        api("/api/devices", { method: "POST", body: JSON.stringify({ mac: mac, name: name }) })
          .then(function () { toast("已重新激活"); loadAll(true); })
          .catch(function (err) { toast(err.message || "激活失败"); });
      }
    });

    $("testBtn").addEventListener("click", testGateway);
    $("saveGatewayBtn").addEventListener("click", saveGateway);

    $("overlay").addEventListener("click", function (e) { if (e.target === $("overlay")) closeSheet(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && $("overlay").classList.contains("show")) closeSheet();
      if (state.page === "home" && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement && document.activeElement.tagName) || "")) {
        if (e.key === "ArrowLeft") stepRecord(-1);
        else if (e.key === "ArrowRight") stepRecord(1);
      }
    });

    $("themeToggleBtn").addEventListener("click", function () {
      var cur = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
      var next = cur === "dark" ? "light" : "dark";
      applyThemeMode(next, true);
      toast(next === "dark" ? "已切换为深色模式" : "已切换为浅色模式");
    });

    if (window.matchMedia) {
      var mq = window.matchMedia("(prefers-color-scheme: dark)");
      if (mq && mq.addEventListener) {
        mq.addEventListener("change", function () {
          if (state.themeMode === "auto") applyThemeMode("auto", false);
        });
      }
    }

    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && state.page === "home") startOrbLoop();
    });

    bindSwipeGesture();
    bindCanvasInteractions();
    bindSpecularSpotlight();

    setInterval(function () {
      if (!document.hidden && !state.demo && state.gateway) loadAll(true);
    }, 10000);
  }

  function resolveTheme(mode) {
    if (mode === "light") return "light";
    if (mode === "dark") return "dark";
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function applyThemeMode(mode, persist) {
    var pref = (mode === "light" || mode === "dark") ? mode : "auto";
    state.themeMode = pref;
    var resolved = resolveTheme(pref);
    document.documentElement.setAttribute("data-theme", resolved);
    if (persist) {
      try {
        if (pref === "auto") localStorage.removeItem(STORAGE_THEME);
        else localStorage.setItem(STORAGE_THEME, pref);
      } catch (e) {}
    }
    if ($("themeModeSeg")) {
      $("themeModeSeg").setAttribute("data-pos", pref === "light" ? "1" : (pref === "dark" ? "2" : "0"));
      $("themeModeSeg").querySelectorAll("button").forEach(function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-tmode") === pref ? "true" : "false");
      });
    }
    if (state.page === "trends") renderTrendChart();
    if (state.page === "home") startOrbLoop();
  }

  function init() {
    var savedTheme = null;
    var wantDemo = /[?&]demo=1/.test(window.location.search);
    try {
      var savedGw = localStorage.getItem(STORAGE_GATEWAY);
      state.gateway = savedGw ? normalizeGateway(savedGw) : defaultGateway();
      state.token = localStorage.getItem(STORAGE_TOKEN) || "";
      state.unit = localStorage.getItem(STORAGE_UNIT) === "jin" ? "jin" : "kg";
      savedTheme = localStorage.getItem(STORAGE_THEME);
      if (localStorage.getItem(STORAGE_DEMO) === "1") wantDemo = true;
    } catch (e) {
      state.gateway = defaultGateway();
    }
    applyThemeMode(savedTheme === "light" || savedTheme === "dark" ? savedTheme : "auto", false);
    var today = new Date();
    $("birthInput").max = today.getFullYear() + "-" + pad2(today.getMonth() + 1) + "-" + pad2(today.getDate());
    syncUnitControls();
    $("inspectorToggleBtn").classList.add("active");
    fillSettings();
    bindEvents();
    if (wantDemo) enterDemoMode(true);
    else loadAll(false);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
