/**
 * Stock-grade 60fps Canvas 2D interactive trend chart for WeChat Mini Program.
 *
 * Gestures:
 * - Single-finger horizontal drag: smooth panning with physical inertia & edge damping
 * - Two-finger pinch: anchored pinch-to-zoom around finger midpoint (supports simultaneous pan)
 * - Tap or Long-press (220ms): crosshair inspector with continuous scrubbing + haptic tick
 * - Public methods: setRangeDays(days), zoomBy(factor), resetZoom(), prependCount(added), clearInspect()
 */

const MIN_POINTS = 5;
const LONG_PRESS_MS = 220;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function drawRoundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function formatTickValue(val, digits) {
  if (!isFinite(val)) return '--';
  const d = typeof digits === 'number' ? digits : 1;
  return Number(val).toFixed(d);
}

Component({
  properties: {
    /* Sorted ascending array of compact chart points: { id, ts, shortDate, shortTime, fullTime, values: { weight_kg, bmi, ... } } */
    points: { type: Array, value: [] },
    /* Active series definitions to draw: [{ key, label, unit, digits, color, areaTop, areaBottom, dash }] */
    series: { type: Array, value: [] },
    /* 'single' or 'multi' (normalized) */
    mode: { type: String, value: 'single' },
    /* Optional reference band/line for single mode: { min, max, line, label, color } */
    reference: { type: Object, value: null },
    /* Initial points displayed in one screen (defaults to 14) */
    initialCount: { type: Number, value: 14 },
    /* Whether server still has older pages */
    hasMore: { type: Boolean, value: false },
    /* Explicit theme polarity: 'dark' | 'light' */
    theme: { type: String, value: 'dark' },
    /* Optional secondary right-axis dashed series (e.g. BMI overlay on Weight) */
    dualSeries: { type: Object, value: null }
  },

  lifetimes: {
    created() {
      this.canvas = null;
      this.ctx = null;
      this.width = 0;
      this.height = 0;
      this.dpr = 2;
      this.rectLeft = 0;
      this.rectTop = 0;

      /* Viewport in floating-point index space */
      this.viewStart = 0;
      this.viewCount = 14;
      this.hasViewport = false;

      /* Crosshair inspector state */
      this.inspectIndex = -1;
      this.lastVibrateIdx = -1;

      /* Gesture state */
      this.gesture = 'idle'; // idle | pending | pan | pinch | scrub
      this.startPt = null;
      this.lastPt = null;
      this.panStartView = 0;
      this.panVelocity = 0; // px per ms
      this.lastMoveTime = 0;
      this.pinchInitDist = 0;
      this.pinchAnchorIdx = 0;
      this.pinchInitCount = 0;
      this.longPressTimer = null;
      this.animFrame = null;
      this.edgeTriggered = false;
      this.lastEmitRangeKey = '';
      this.lastRangeEmitAt = 0;
      this.prevFirstId = null;
      this.prevLen = 0;
      this.initRetryCount = 0;
      this.isDark = false;
      this.themeListener = null;
      try {
        const info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : (wx.getSystemInfoSync ? wx.getSystemInfoSync() : null);
        this.isDark = !!(info && info.theme === 'dark');
      } catch (e) {}
    },

    ready() {
      this.initCanvas();
      if (wx.onThemeChange) {
        this.themeListener = (res) => {
          this.isDark = !!(res && res.theme === 'dark');
          this.requestRender();
        };
        wx.onThemeChange(this.themeListener);
      }
    },

    detached() {
      this.stopTimers();
      if (this.themeListener && wx.offThemeChange) {
        wx.offThemeChange(this.themeListener);
        this.themeListener = null;
      }
    }
  },

  observers: {
    'theme, dualSeries'() {
      this.requestRender();
    },
    'points, series, mode, reference'() {
      const pts = this.data.points || [];
      if (!pts.length) {
        this.hasViewport = false;
        this.inspectIndex = -1;
        this.prevFirstId = null;
        this.prevLen = 0;
        this.requestRender();
        return;
      }
      if (!this.hasViewport) {
        this.applyInitialWindow(false);
      } else {
        /* Detect seamless prepend of older records without jumping viewport */
        const wasAtLatest = this.prevLen > 0 && (this.viewStart + this.viewCount >= this.prevLen - 0.6);
        if (this.prevFirstId !== null && pts[0].id !== this.prevFirstId) {
          const shift = pts.findIndex((p) => p.id === this.prevFirstId);
          if (shift > 0) {
            this.viewStart += shift;
            if (this.inspectIndex >= 0) this.inspectIndex += shift;
          }
        }
        /* Keep pinned at latest end if a brand-new record arrived while viewing latest */
        if (wasAtLatest && pts.length > this.prevLen && pts[0].id === this.prevFirstId) {
          const addedLatest = pts.length - this.prevLen;
          this.viewStart += addedLatest;
        }
        this.clampViewport(false);
        if (this.inspectIndex >= pts.length) {
          this.inspectIndex = pts.length - 1;
        }
      }
      this.prevFirstId = pts[0].id;
      this.prevLen = pts.length;
      this.edgeTriggered = false;
      this.requestRender();
      this.emitVisibleRange(true);
    }
  },

  methods: {
    initCanvas() {
      const query = wx.createSelectorQuery().in(this);
      query
        .select('#stock-canvas')
        .fields({ node: true, size: true, rect: true })
        .exec((res) => {
          const item = res && res[0];
          if (!item || !item.node || !item.width || !item.height) {
            if (this.initRetryCount < 5) {
              this.initRetryCount += 1;
              setTimeout(() => this.initCanvas(), 80);
            }
            return;
          }
          const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
          const dpr = Math.min(3, info.pixelRatio || 2);
          const canvas = item.node;
          canvas.width = Math.round(item.width * dpr);
          canvas.height = Math.round(item.height * dpr);
          this.canvas = canvas;
          this.ctx = canvas.getContext('2d');
          this.width = item.width;
          this.height = item.height;
          this.dpr = dpr;
          this.rectLeft = item.left || 0;
          this.rectTop = item.top || 0;

          if ((this.data.points || []).length && !this.hasViewport) {
            this.applyInitialWindow(false);
          }
          this.render();
          this.emitVisibleRange(true);
        });
    },

    refreshRect() {
      const query = wx.createSelectorQuery().in(this);
      query.select('#stock-canvas').boundingClientRect((rect) => {
        if (rect) {
          this.rectLeft = rect.left || 0;
          this.rectTop = rect.top || 0;
        }
      }).exec();
    },

    stopTimers() {
      if (this.longPressTimer) {
        clearTimeout(this.longPressTimer);
        this.longPressTimer = null;
      }
      this.cancelAnimation();
    },

    cancelAnimation() {
      if (this.animFrame !== null) {
        if (this.canvas && typeof this.canvas.cancelAnimationFrame === 'function') {
          this.canvas.cancelAnimationFrame(this.animFrame);
        } else {
          clearTimeout(this.animFrame);
        }
        this.animFrame = null;
      }
    },

    scheduleFrame(fn) {
      if (this.canvas && typeof this.canvas.requestAnimationFrame === 'function') {
        return this.canvas.requestAnimationFrame(fn);
      }
      return setTimeout(fn, 16);
    },

    requestRender() {
      if (!this.ctx) return;
      this.render();
    },

    getPlotBox() {
      const isMulti = this.data.mode === 'multi';
      const hasDual = !isMulti && !!(this.data.dualSeries && this.data.dualSeries.key);
      const padLeft = isMulti ? 14 : 46;
      const padRight = hasDual ? 34 : 14;
      const padTop = 20;
      const padBottom = 34;
      return {
        left: padLeft,
        right: Math.max(padLeft + 40, this.width - padRight),
        top: padTop,
        bottom: Math.max(padTop + 40, this.height - padBottom),
        width: Math.max(40, this.width - padLeft - padRight),
        height: Math.max(40, this.height - padTop - padBottom)
      };
    },

    maxVisibleCount() {
      const n = (this.data.points || []).length;
      return Math.max(MIN_POINTS, n);
    },

    minVisibleCount() {
      const n = (this.data.points || []).length;
      return Math.min(MIN_POINTS, Math.max(2, n));
    },

    clampViewport(allowBounce) {
      const n = (this.data.points || []).length;
      if (n <= 1) {
        this.viewStart = 0;
        this.viewCount = Math.max(1, n);
        return;
      }
      this.viewCount = clamp(this.viewCount, this.minVisibleCount(), this.maxVisibleCount());
      const maxStart = Math.max(0, n - this.viewCount);
      const bounce = allowBounce ? Math.min(0.6, this.viewCount * 0.08) : 0;
      this.viewStart = clamp(this.viewStart, -bounce, maxStart + bounce);
    },

    /* Public API: jump smoothly to the latest screen of measurements */
    jumpLatest() {
      const pts = this.data.points || [];
      const n = pts.length;
      if (!n) return;
      this.cancelAnimation();
      this.clearInspect(false);
      const count = clamp(this.viewCount || this.data.initialCount || 14, this.minVisibleCount(), this.maxVisibleCount());
      const targetStart = Math.max(0, n - count);
      this.animateViewportTo(targetStart, count, 200);
    },

    applyInitialWindow(animate) {
      const pts = this.data.points || [];
      const n = pts.length;
      if (!n) return;
      const desired = Math.max(MIN_POINTS, Number(this.data.initialCount) || 14);
      const targetCount = Math.min(desired, n);
      const targetStart = Math.max(0, n - targetCount);
      this.hasViewport = true;
      if (!animate || !this.ctx) {
        this.viewStart = targetStart;
        this.viewCount = targetCount;
        this.requestRender();
        this.emitVisibleRange(true);
        return;
      }
      this.animateViewportTo(targetStart, targetCount, 200);
    },

    /* Public API: zoom around viewport center (factor > 1 zooms IN, < 1 zooms OUT) */
    zoomBy(factor) {
      const pts = this.data.points || [];
      const n = pts.length;
      if (n <= 2) return;
      this.cancelAnimation();
      const center = this.viewStart + (this.viewCount - 1) * 0.5;
      const nextCount = clamp(this.viewCount / factor, this.minVisibleCount(), this.maxVisibleCount());
      const nextStart = clamp(center - (nextCount - 1) * 0.5, 0, Math.max(0, n - nextCount));
      this.animateViewportTo(nextStart, nextCount, 180);
      const prefetchThreshold = Math.max(4, nextCount * 0.55);
      if (nextStart <= prefetchThreshold && this.data.hasMore && !this.edgeTriggered) {
        this.edgeTriggered = true;
        this.triggerEvent('needolder');
      }
    },

    /* Public API: adjust viewStart seamlessly when older records are prepended */
    onOlderPrepended(addedCount) {
      if (!addedCount || addedCount <= 0) return;
      this.viewStart += addedCount;
      if (this.inspectIndex >= 0) {
        this.inspectIndex += addedCount;
      }
      this.edgeTriggered = false;
      this.clampViewport(false);
      this.requestRender();
      this.emitVisibleRange(true);
    },

    /* Public API: clear crosshair inspector */
    clearInspect(emit) {
      if (this.inspectIndex >= 0) {
        this.inspectIndex = -1;
        this.requestRender();
        if (emit !== false) {
          this.triggerEvent('inspect', { index: -1, point: null });
        }
      }
    },

    animateViewportTo(targetStart, targetCount, durationMs) {
      this.cancelAnimation();
      const fromStart = this.viewStart;
      const fromCount = this.viewCount;
      const t0 = Date.now();
      const step = () => {
        const elapsed = Date.now() - t0;
        const p = clamp(elapsed / durationMs, 0, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        this.viewStart = fromStart + (targetStart - fromStart) * ease;
        this.viewCount = fromCount + (targetCount - fromCount) * ease;
        this.render();
        if (p < 1) {
          this.animFrame = this.scheduleFrame(step);
        } else {
          this.animFrame = null;
          this.viewStart = targetStart;
          this.viewCount = targetCount;
          this.render();
          this.emitVisibleRange(true);
        }
      };
      this.animFrame = this.scheduleFrame(step);
    },

    /* ---- Touch & Stock Gesture Engine ---- */

    getTouchXY(touch) {
      if (!touch) return { x: 0, y: 0 };
      if (typeof touch.x === 'number' && typeof touch.y === 'number') {
        return { x: touch.x, y: touch.y };
      }
      return {
        x: (touch.clientX || 0) - this.rectLeft,
        y: (touch.clientY || 0) - this.rectTop
      };
    },

    indexFromX(x) {
      const pts = this.data.points || [];
      const n = pts.length;
      if (n <= 1) return 0;
      const box = this.getPlotBox();
      const ratio = clamp((x - box.left) / box.width, 0, 1);
      const idx = Math.round(this.viewStart + ratio * (this.viewCount - 1));
      return clamp(idx, 0, n - 1);
    },

    setInspectFromX(x, vibrate) {
      const pts = this.data.points || [];
      if (!pts.length) return;
      const idx = this.indexFromX(x);
      if (idx !== this.inspectIndex) {
        this.inspectIndex = idx;
        if (vibrate && idx !== this.lastVibrateIdx && wx.vibrateShort) {
          this.lastVibrateIdx = idx;
          try { wx.vibrateShort({ type: 'light' }); } catch (err) {}
        }
        this.render();
        this.triggerEvent('inspect', { index: idx, point: pts[idx] });
      }
    },

    onTouchStart(e) {
      const pts = this.data.points || [];
      if (!pts.length) return;
      this.cancelAnimation();
      if (this.longPressTimer) {
        clearTimeout(this.longPressTimer);
        this.longPressTimer = null;
      }

      const touches = e.touches || [];
      if (touches.length >= 2) {
        /* Enter two-finger anchored pinch zoom */
        this.gesture = 'pinch';
        this.clearInspect(true);
        const p0 = this.getTouchXY(touches[0]);
        const p1 = this.getTouchXY(touches[1]);
        const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        const midX = (p0.x + p1.x) * 0.5;
        const box = this.getPlotBox();
        const midRatio = clamp((midX - box.left) / box.width, 0, 1);
        this.pinchInitDist = Math.max(16, dist);
        this.pinchInitCount = this.viewCount;
        this.pinchAnchorIdx = this.viewStart + midRatio * (this.viewCount - 1);
        return;
      }

      if (touches.length === 1) {
        if (typeof touches[0].x !== 'number') this.refreshRect();
        const p = this.getTouchXY(touches[0]);
        this.gesture = 'pending';
        this.startPt = p;
        this.lastPt = p;
        this.panStartView = this.viewStart;
        this.panVelocity = 0;
        this.lastMoveTime = Date.now();
        this.edgeTriggered = false;

        /* Long press activates stock-style crosshair scrubbing */
        this.longPressTimer = setTimeout(() => {
          this.longPressTimer = null;
          if (this.gesture === 'pending') {
            this.gesture = 'scrub';
            this.lastVibrateIdx = -1;
            this.setInspectFromX(this.lastPt.x, true);
          }
        }, LONG_PRESS_MS);
      }
    },

    onTouchMove(e) {
      const pts = this.data.points || [];
      if (!pts.length) return;
      const touches = e.touches || [];

      /* Upgrade to pinch whenever 2 fingers touch */
      if (touches.length >= 2) {
        if (this.longPressTimer) {
          clearTimeout(this.longPressTimer);
          this.longPressTimer = null;
        }
        const p0 = this.getTouchXY(touches[0]);
        const p1 = this.getTouchXY(touches[1]);
        const dist = Math.max(16, Math.hypot(p1.x - p0.x, p1.y - p0.y));
        const midX = (p0.x + p1.x) * 0.5;
        const box = this.getPlotBox();
        const midRatio = clamp((midX - box.left) / box.width, 0, 1);

        if (this.gesture !== 'pinch') {
          this.gesture = 'pinch';
          this.clearInspect(true);
          this.pinchInitDist = dist;
          this.pinchInitCount = this.viewCount;
          this.pinchAnchorIdx = this.viewStart + midRatio * (this.viewCount - 1);
          return;
        }

        const scale = dist / this.pinchInitDist;
        const nextCount = clamp(this.pinchInitCount / scale, this.minVisibleCount(), this.maxVisibleCount());
        const nextStart = this.pinchAnchorIdx - midRatio * (nextCount - 1);
        this.viewCount = nextCount;
        this.viewStart = nextStart;
        this.clampViewport(false);
        this.render();
        this.emitVisibleRange(false);
        this.checkEdges();
        return;
      }

      if (touches.length !== 1 || !this.startPt) return;
      const p = this.getTouchXY(touches[0]);
      const now = Date.now();

      if (this.gesture === 'scrub') {
        this.lastPt = p;
        this.setInspectFromX(p.x, true);
        return;
      }

      const dxTotal = p.x - this.startPt.x;
      const dyTotal = p.y - this.startPt.y;

      if (this.gesture === 'pending') {
        if (Math.hypot(dxTotal, dyTotal) < 6) return;
        if (this.longPressTimer) {
          clearTimeout(this.longPressTimer);
          this.longPressTimer = null;
        }
        /* Transition into pan mode and hide crosshair while panning */
        this.gesture = 'pan';
        this.clearInspect(true);
      }

      if (this.gesture === 'pan') {
        const box = this.getPlotBox();
        const denom = Math.max(1, this.viewCount - 1);
        const slotW = box.width / denom;
        const dt = Math.max(4, now - this.lastMoveTime);
        const stepDx = p.x - this.lastPt.x;
        /* Exponential smoothing for crisp inertial release */
        const instV = stepDx / dt;
        this.panVelocity = this.panVelocity * 0.45 + instV * 0.55;
        this.lastPt = p;
        this.lastMoveTime = now;

        this.viewStart = this.panStartView - dxTotal / slotW;
        this.clampViewport(true);
        this.render();
        this.emitVisibleRange(false);
        this.checkEdges();
      }
    },

    onTouchEnd(e) {
      if (this.longPressTimer) {
        clearTimeout(this.longPressTimer);
        this.longPressTimer = null;
      }
      const pts = this.data.points || [];
      if (!pts.length) {
        this.gesture = 'idle';
        return;
      }

      const remaining = (e.touches && e.touches.length) || 0;
      if (remaining > 0) {
        /* Lifted one finger out of two -> pause cleanly until lifted */
        this.gesture = 'idle';
        return;
      }

      if (this.gesture === 'pending' && this.startPt) {
        /* Quick tap toggles crosshair inspection at tapped point */
        const tappedIdx = this.indexFromX(this.startPt.x);
        if (this.inspectIndex === tappedIdx) {
          this.clearInspect(true);
        } else {
          this.setInspectFromX(this.startPt.x, false);
        }
        this.gesture = 'idle';
        return;
      }

      if (this.gesture === 'pan') {
        const stale = Date.now() - this.lastMoveTime > 90;
        const v = stale ? 0 : this.panVelocity;
        this.gesture = 'idle';
        this.startInertia(v);
        return;
      }

      if (this.gesture === 'pinch') {
        this.gesture = 'idle';
        this.clampViewport(false);
        this.render();
        this.emitVisibleRange(true);
        return;
      }

      /* Scrubbing ends: keep crosshair visible so user can read values or tap "查看详情" */
      this.gesture = 'idle';
    },

    onTouchCancel() {
      this.stopTimers();
      this.gesture = 'idle';
      this.clampViewport(false);
      this.render();
    },

    startInertia(velocityPxPerMs) {
      const pts = this.data.points || [];
      const n = pts.length;
      if (n <= 1) return;
      const box = this.getPlotBox();
      const slotW = box.width / Math.max(1, this.viewCount - 1);
      const maxStart = Math.max(0, n - this.viewCount);

      let v = clamp(velocityPxPerMs, -2.6, 2.6);
      if (Math.abs(v) < 0.08 && this.viewStart >= 0 && this.viewStart <= maxStart) {
        this.emitVisibleRange(true);
        this.checkEdges();
        return;
      }

      let lastT = Date.now();
      const step = () => {
        const now = Date.now();
        const dt = Math.min(32, Math.max(8, now - lastT));
        lastT = now;

        if (this.viewStart < 0 || this.viewStart > maxStart) {
          /* Rubber-band spring back to valid edge */
          const target = this.viewStart < 0 ? 0 : maxStart;
          this.viewStart += (target - this.viewStart) * 0.28;
          v *= 0.6;
          if (Math.abs(target - this.viewStart) < 0.015) {
            this.viewStart = target;
            this.animFrame = null;
            this.render();
            this.emitVisibleRange(true);
            this.checkEdges();
            return;
          }
        } else {
          this.viewStart -= (v * dt) / slotW;
          v *= Math.pow(0.91, dt / 16);
          if (this.viewStart < 0 || this.viewStart > maxStart) {
            this.clampViewport(true);
            v *= 0.35;
          }
          if (Math.abs(v) < 0.025) {
            this.clampViewport(false);
            this.animFrame = null;
            this.render();
            this.emitVisibleRange(true);
            this.checkEdges();
            return;
          }
        }

        this.render();
        this.emitVisibleRange(false);
        this.animFrame = this.scheduleFrame(step);
      };
      this.animFrame = this.scheduleFrame(step);
    },

    checkEdges() {
      const n = (this.data.points || []).length;
      if (!n) return;
      /* 滑入左侧预加载缓冲屏时提前静默拉取更早记录，保持滑动顺畅 */
      const prefetchThreshold = Math.max(4, this.viewCount * 0.55);
      if (this.viewStart <= prefetchThreshold && this.data.hasMore && !this.edgeTriggered) {
        this.edgeTriggered = true;
        this.triggerEvent('needolder');
      }
      const maxStart = Math.max(0, n - this.viewCount);
      if (this.viewStart >= maxStart - 0.5) {
        this.triggerEvent('reachedlatest');
      }
    },

    emitVisibleRange(force) {
      const pts = this.data.points || [];
      const n = pts.length;
      if (!n) return;
      const now = Date.now();
      if (!force && now - this.lastRangeEmitAt < 90) return;
      const i0 = clamp(Math.floor(this.viewStart), 0, n - 1);
      const i1 = clamp(Math.ceil(this.viewStart + this.viewCount - 1), i0, n - 1);
      const key = i0 + ':' + i1 + ':' + n;
      if (!force && key === this.lastEmitRangeKey) return;
      this.lastEmitRangeKey = key;
      this.lastRangeEmitAt = now;
      this.triggerEvent('rangechange', {
        startIndex: i0,
        endIndex: i1,
        isAtLatest: i1 >= n - 1,
        startLabel: pts[i0].shortDate,
        endLabel: pts[i1].shortDate
      });
    },

    /* ---- 60fps Stock Chart Renderer ---- */

    computeSeriesBounds(pts, i0, i1, key, refObj) {
      let min = Infinity;
      let max = -Infinity;
      for (let i = i0; i <= i1; i += 1) {
        const v = pts[i].values && pts[i].values[key];
        if (typeof v === 'number' && isFinite(v)) {
          if (v < min) min = v;
          if (v > max) max = v;
        }
      }
      if (!isFinite(min) || !isFinite(max)) return null;

      /* Gently keep reference threshold visible when close to data without squashing curve */
      if (refObj) {
        const span0 = Math.max(2, max - min);
        const mid = (min + max) / 2;
        if (typeof refObj.line === 'number') {
          if (Math.abs(refObj.line - mid) <= span0 * 2.2) {
            min = Math.min(min, refObj.line);
            max = Math.max(max, refObj.line);
          }
        } else if (typeof refObj.min === 'number' && typeof refObj.max === 'number') {
          if (min > refObj.max && (min - refObj.max) <= span0 * 1.4) {
            min = Math.min(min, refObj.max - span0 * 0.25);
          } else if (max < refObj.min && (refObj.min - max) <= span0 * 1.4) {
            max = Math.max(max, refObj.min + span0 * 0.25);
          }
        }
      }

      const rawSpan = max - min;
      const pad = rawSpan < 0.2 ? Math.max(0.8, Math.abs(max) * 0.04) : rawSpan * 0.16;
      return {
        min: min - pad,
        max: max + pad
      };
    },

    render() {
      if (!this.ctx || !this.width || !this.height) return;
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const pts = this.data.points || [];
      const seriesList = this.data.series || [];
      if (!pts.length || !seriesList.length) return;

      const n = pts.length;
      const box = this.getPlotBox();
      const isMulti = this.data.mode === 'multi';
      const denom = Math.max(1, this.viewCount - 1);
      const slotW = n === 1 ? 0 : box.width / denom;
      const xOf = (idx) => (n === 1 ? (box.left + box.width * 0.5) : (box.left + (idx - this.viewStart) * slotW));

      const i0 = clamp(Math.floor(this.viewStart) - 1, 0, n - 1);
      const i1 = clamp(Math.ceil(this.viewStart + this.viewCount), 0, n - 1);
      const visStart = clamp(Math.floor(this.viewStart), 0, n - 1);
      const visEnd = clamp(Math.ceil(this.viewStart + this.viewCount - 1), visStart, n - 1);

      /* 1. Compute Y bounds */
      const boundsMap = {};
      const refObj = !isMulti ? this.data.reference : null;
      seriesList.forEach((s) => {
        boundsMap[s.key] = this.computeSeriesBounds(pts, visStart, visEnd, s.key, refObj);
      });
      const primarySeries = seriesList[0];
      const primaryBounds = boundsMap[primarySeries.key];
      const dualDef = !isMulti && this.data.dualSeries && this.data.dualSeries.key ? this.data.dualSeries : null;
      const dualBounds = dualDef ? this.computeSeriesBounds(pts, visStart, visEnd, dualDef.key, null) : null;

      if (!isMulti && !primaryBounds) {
        ctx.save();
        ctx.font = '13px -apple-system, "PingFang SC", sans-serif';
        ctx.fillStyle = '#8394AE';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('当前区间暂无该项指标数据', w / 2, h / 2);
        ctx.restore();
        return;
      }

      /* 2. Draw horizontal gridlines + Left & Right Y labels */
      const dark = this.data.theme !== 'light';
      const gridMain = dark ? 'rgba(148, 163, 184, 0.24)' : 'rgba(15, 23, 42, 0.14)';
      const gridSub = dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';
      const tickColor = dark ? '#8394AE' : '#55657D';
      const dotCenter = dark ? '#0D1526' : '#FFFFFF';
      const accentHex = dark ? '#22D3EE' : '#0284C7';
      const warnHex = dark ? '#FBBF24' : '#D97706';
      const refBandLabel = dark ? '#34D399' : '#059669';
      const refLineLabel = dark ? '#34D399' : '#059669';
      const pillBg = dark ? 'rgba(13, 21, 38, 0.90)' : 'rgba(255, 255, 255, 0.90)';

      const gridRows = 4;
      ctx.save();
      ctx.font = '10px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textBaseline = 'middle';
      for (let g = 0; g <= gridRows; g += 1) {
        const y = box.top + (box.height * g) / gridRows;
        ctx.beginPath();
        ctx.setLineDash(g === gridRows ? [] : [3, 3]);
        ctx.strokeStyle = g === gridRows ? gridMain : gridSub;
        ctx.lineWidth = 1;
        ctx.moveTo(box.left, Math.round(y) + 0.5);
        ctx.lineTo(box.right, Math.round(y) + 0.5);
        ctx.stroke();

        if (!isMulti && primaryBounds) {
          const val = primaryBounds.max - ((primaryBounds.max - primaryBounds.min) * g) / gridRows;
          ctx.textAlign = 'right';
          ctx.fillStyle = tickColor;
          ctx.fillText(formatTickValue(val, primarySeries.digits), box.left - 6, y);
        }
        if (dualDef && dualBounds) {
          const dVal = dualBounds.max - ((dualBounds.max - dualBounds.min) * g) / gridRows;
          ctx.textAlign = 'left';
          ctx.fillStyle = dualDef.color || warnHex;
          ctx.fillText(formatTickValue(dVal, typeof dualDef.digits === 'number' ? dualDef.digits : 1), box.right + 6, y);
        }
      }
      ctx.setLineDash([]);
      ctx.restore();

      const drawRefPill = (labelText, xEdge, yCenter, align, textColor) => {
        ctx.save();
        ctx.font = '600 10px -apple-system, "PingFang SC", sans-serif';
        const tw = ctx.measureText(labelText).width;
        const ph = 16;
        const pw = tw + 10;
        const rx = align === 'right' ? (xEdge - pw) : xEdge;
        const ry = clamp(yCenter - ph / 2, box.top + 2, box.bottom - ph - 2);
        drawRoundRect(ctx, rx, ry, pw, ph, 5);
        ctx.fillStyle = pillBg;
        ctx.fill();
        ctx.strokeStyle = textColor;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = textColor;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(labelText, rx + 5, ry + ph / 2 + 0.5);
        ctx.restore();
      };

      /* 3. Draw Healthy Reference Zone Band / Line in single mode */
      if (!isMulti && refObj && primaryBounds) {
        const yOfVal = (v) => box.top + ((primaryBounds.max - v) / (primaryBounds.max - primaryBounds.min)) * box.height;
        ctx.save();
        ctx.beginPath();
        ctx.rect(box.left, box.top, box.width, box.height);
        ctx.clip();

        if (typeof refObj.min === 'number' && typeof refObj.max === 'number') {
          const yTop = clamp(yOfVal(refObj.max), box.top, box.bottom);
          const yBot = clamp(yOfVal(refObj.min), box.top, box.bottom);
          if (yBot - yTop > 2) {
            ctx.fillStyle = dark ? 'rgba(52, 211, 153, 0.12)' : 'rgba(5, 150, 105, 0.09)';
            ctx.fillRect(box.left, yTop, box.width, yBot - yTop);

            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = dark ? 'rgba(52, 211, 153, 0.48)' : 'rgba(5, 150, 105, 0.42)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(box.left, yTop);
            ctx.lineTo(box.right, yTop);
            ctx.moveTo(box.left, yBot);
            ctx.lineTo(box.right, yBot);
            ctx.stroke();
            ctx.setLineDash([]);

            if (refObj.label) {
              drawRefPill(refObj.label, box.right - 4, yTop + 10, 'right', refBandLabel);
            }
          }
        } else if (typeof refObj.line === 'number') {
          const yLine = yOfVal(refObj.line);
          if (yLine >= box.top && yLine <= box.bottom) {
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = dark ? 'rgba(52, 211, 153, 0.72)' : 'rgba(5, 150, 105, 0.65)';
            ctx.lineWidth = 1.15;
            ctx.beginPath();
            ctx.moveTo(box.left, yLine);
            ctx.lineTo(box.right, yLine);
            ctx.stroke();
            ctx.setLineDash([]);
            if (refObj.label) {
              /* Avoid overlapping weight or BMI lines near right edge */
              let rightBusy = false;
              const lastPt = pts[visEnd];
              if (lastPt && lastPt.values) {
                const lw = lastPt.values[primarySeries.key];
                if (typeof lw === 'number' && Math.abs(yOfVal(lw) - yLine) < 24) rightBusy = true;
                if (dualDef && dualBounds) {
                  const lb = lastPt.values[dualDef.key];
                  if (typeof lb === 'number') {
                    const yb = box.top + ((dualBounds.max - lb) / Math.max(1e-6, dualBounds.max - dualBounds.min)) * box.height;
                    if (Math.abs(yb - yLine) < 24) rightBusy = true;
                  }
                }
              }
              const tagY = yLine - 11 < box.top + 8 ? yLine + 11 : yLine - 11;
              if (rightBusy) drawRefPill(refObj.label, box.left + 6, tagY, 'left', refLineLabel);
              else drawRefPill(refObj.label, box.right - 4, tagY, 'right', refLineLabel);
            }
          }
        }
        ctx.restore();
      }

      /* 4. Draw Series Curves (Dual BMI dashed overlay + Primary glowing spline) */
      ctx.save();
      ctx.beginPath();
      ctx.rect(box.left - 1, box.top - 4, box.width + 2, box.height + 8);
      ctx.clip();

      if (dualDef && dualBounds) {
        const dSpan = Math.max(1e-6, dualBounds.max - dualBounds.min);
        const yDual = (v) => box.top + ((dualBounds.max - v) / dSpan) * box.height;
        const dCoords = [];
        for (let i = i0; i <= i1; i += 1) {
          const dv = pts[i].values && pts[i].values[dualDef.key];
          if (typeof dv === 'number' && isFinite(dv)) {
            dCoords.push({ x: xOf(i), y: yDual(dv), idx: i, val: dv });
          }
        }
        if (dCoords.length >= 2) {
          ctx.save();
          ctx.beginPath();
          this.traceSmoothPath(ctx, dCoords);
          ctx.strokeStyle = dualDef.color || warnHex;
          ctx.globalAlpha = 0.80;
          ctx.lineWidth = 1.65;
          ctx.setLineDash([5, 4]);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      }

      const drawDots = this.viewCount <= 26;

      seriesList.forEach((s) => {
        const b = boundsMap[s.key];
        if (!b) return;
        const span = Math.max(1e-6, b.max - b.min);
        const yOf = (v) => box.top + ((b.max - v) / span) * box.height;

        const coords = [];
        for (let i = i0; i <= i1; i += 1) {
          const v = pts[i].values && pts[i].values[s.key];
          if (typeof v === 'number' && isFinite(v)) {
            coords.push({ x: xOf(i), y: yOf(v), idx: i, val: v, zeroOhm: !!pts[i].zeroOhm });
          }
        }
        if (!coords.length) return;

        /* Area gradient fill in single mode */
        if (!isMulti && coords.length >= 2) {
          ctx.beginPath();
          this.traceSmoothPath(ctx, coords);
          ctx.lineTo(coords[coords.length - 1].x, box.bottom);
          ctx.lineTo(coords[0].x, box.bottom);
          ctx.closePath();
          const grad = ctx.createLinearGradient(0, box.top, 0, box.bottom);
          grad.addColorStop(0, s.areaTop || 'rgba(34, 211, 238, 0.26)');
          grad.addColorStop(1, s.areaBottom || 'rgba(34, 211, 238, 0.0)');
          ctx.fillStyle = grad;
          ctx.fill();
        }

        /* Luminous stroke curve */
        if (coords.length >= 2) {
          ctx.save();
          ctx.beginPath();
          this.traceSmoothPath(ctx, coords);
          ctx.strokeStyle = s.color;
          ctx.lineWidth = isMulti ? (s.key === 'weight_kg' ? 2.2 : 1.7) : 2.5;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.setLineDash(isMulti && s.dash ? s.dash : []);
          if (dark && !isMulti) {
            ctx.shadowColor = s.color;
            ctx.shadowBlur = 9;
          }
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        /* Crisp circular dots (amber hollow ring for weight-only points) */
        if (drawDots || coords.length === 1) {
          const r = isMulti ? 2.6 : 3.3;
          for (let k = 0; k < coords.length; k += 1) {
            const c = coords[k];
            if (c.idx === this.inspectIndex) continue;
            ctx.beginPath();
            ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
            ctx.fillStyle = dotCenter;
            ctx.fill();
            ctx.lineWidth = 1.8;
            ctx.strokeStyle = (s.key === 'weight_kg' && c.zeroOhm) ? warnHex : s.color;
            ctx.stroke();
          }
        }
      });
      ctx.restore();

      /* 5. Draw X-Axis Adaptive Date Labels */
      ctx.save();
      ctx.font = '10px -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = tickColor;
      ctx.textBaseline = 'top';
      const labelSlots = Math.min(n, 5);
      if (labelSlots === 1) {
        ctx.textAlign = 'center';
        ctx.fillText(pts[0].shortDate, xOf(0), box.bottom + 7);
      } else {
        const sameDay = pts[visStart].shortDate === pts[visEnd].shortDate;
        let lastRightX = -999;
        for (let k = 0; k < labelSlots; k += 1) {
          const ratio = k / (labelSlots - 1);
          const idx = clamp(Math.round(this.viewStart + ratio * (this.viewCount - 1)), 0, n - 1);
          const lx = xOf(idx);
          const text = sameDay ? pts[idx].shortTime : pts[idx].shortDate;
          const tw = ctx.measureText(text).width;
          if (k === 0) ctx.textAlign = 'left';
          else if (k === labelSlots - 1) ctx.textAlign = 'right';
          else ctx.textAlign = 'center';
          const leftBound = k === 0 ? lx : (k === labelSlots - 1 ? lx - tw : lx - tw / 2);
          if (leftBound > lastRightX + 10) {
            ctx.fillText(text, lx, box.bottom + 7);
            lastRightX = leftBound + tw;
          }
        }
      }
      ctx.restore();

      /* 6. Mini Stock Viewport Scrollbar Indicator at bottom */
      if (n > this.viewCount + 0.1) {
        const trackY = h - 5;
        const trackH = 3.5;
        drawRoundRect(ctx, box.left, trackY, box.width, trackH, 2);
        ctx.fillStyle = dark ? 'rgba(148, 163, 184, 0.16)' : '#D8E3EF';
        ctx.fill();

        const thumbRatio = clamp(this.viewCount / n, 0.08, 1);
        const startRatio = clamp(this.viewStart / Math.max(1, n), 0, 1 - thumbRatio);
        const thumbX = box.left + startRatio * box.width;
        const thumbW = Math.max(18, thumbRatio * box.width);
        drawRoundRect(ctx, thumbX, trackY, thumbW, trackH, 2);
        ctx.fillStyle = accentHex;
        ctx.fill();
      }

      /* 7. Stock Crosshair Inspector Overlay */
      if (this.inspectIndex >= 0 && this.inspectIndex < n) {
        const cx = xOf(this.inspectIndex);
        if (cx >= box.left - 2 && cx <= box.right + 2) {
          const pt = pts[this.inspectIndex];

          ctx.save();
          ctx.beginPath();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = accentHex;
          ctx.lineWidth = 1.2;
          ctx.moveTo(cx, box.top);
          ctx.lineTo(cx, box.bottom);
          ctx.stroke();

          if (!isMulti && primaryBounds) {
            const pv = pt.values && pt.values[primarySeries.key];
            if (typeof pv === 'number' && isFinite(pv)) {
              const py = box.top + ((primaryBounds.max - pv) / (primaryBounds.max - primaryBounds.min)) * box.height;
              if (py >= box.top && py <= box.bottom) {
                ctx.beginPath();
                ctx.moveTo(box.left, py);
                ctx.lineTo(box.right, py);
                ctx.stroke();

                ctx.setLineDash([]);
                const pillTxt = formatTickValue(pv, primarySeries.digits);
                const pillW = Math.max(36, ctx.measureText(pillTxt).width + 10);
                const pillH = 18;
                const pillX = Math.max(2, box.left - pillW - 3);
                const pillY = clamp(py - pillH / 2, box.top - 4, box.bottom - pillH);
                drawRoundRect(ctx, pillX, pillY, pillW, pillH, 9);
                ctx.fillStyle = primarySeries.color;
                ctx.fill();
                ctx.fillStyle = dark ? '#050811' : '#FFFFFF';
                ctx.font = 'bold 10px -apple-system, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(pillTxt, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
              }
            }
          }
          ctx.setLineDash([]);

          seriesList.forEach((s) => {
            const b = boundsMap[s.key];
            if (!b) return;
            const v = pt.values && pt.values[s.key];
            if (typeof v !== 'number' || !isFinite(v)) return;
            const py = box.top + ((b.max - v) / Math.max(1e-6, b.max - b.min)) * box.height;
            if (py < box.top - 4 || py > box.bottom + 4) return;
            ctx.beginPath();
            ctx.arc(cx, py, 8, 0, Math.PI * 2);
            ctx.fillStyle = dark ? 'rgba(34, 211, 238, 0.24)' : 'rgba(2, 132, 199, 0.18)';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(cx, py, 4.4, 0, Math.PI * 2);
            ctx.fillStyle = s.color;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#FFFFFF';
            ctx.stroke();
          });

          const xTxt = pt.shortDate + ' ' + pt.shortTime;
          ctx.font = 'bold 10px -apple-system, sans-serif';
          const xPillW = ctx.measureText(xTxt).width + 14;
          const xPillH = 18;
          const xPillX = clamp(cx - xPillW / 2, box.left, box.right - xPillW);
          const xPillY = box.bottom + 3;
          drawRoundRect(ctx, xPillX, xPillY, xPillW, xPillH, 9);
          ctx.fillStyle = dark ? '#142038' : '#0B1324';
          ctx.fill();
          if (dark) {
            ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(xTxt, xPillX + xPillW / 2, xPillY + xPillH / 2 + 0.5);

          ctx.restore();
        }
      }
    },

    traceSmoothPath(ctx, coords) {
      ctx.moveTo(coords[0].x, coords[0].y);
      if (coords.length === 2) {
        ctx.lineTo(coords[1].x, coords[1].y);
        return;
      }
      /* Monotone-clamped Catmull-Rom cubic spline (smooth, zero overshoot) */
      const t = 0.2;
      for (let i = 0; i < coords.length - 1; i += 1) {
        const p0 = coords[Math.max(0, i - 1)];
        const p1 = coords[i];
        const p2 = coords[i + 1];
        const p3 = coords[Math.min(coords.length - 1, i + 2)];
        const cp1x = p1.x + (p2.x - p0.x) * t;
        const cp2x = p2.x - (p3.x - p1.x) * t;
        const minY = Math.min(p1.y, p2.y);
        const maxY = Math.max(p1.y, p2.y);
        const cp1y = clamp(p1.y + (p2.y - p0.y) * t, minY, maxY);
        const cp2y = clamp(p2.y - (p3.y - p1.y) * t, minY, maxY);
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
      }
    }
  }
});
