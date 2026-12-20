/**
 * 60fps Canvas 2D Holographic Orbital Biometric Score Core (1:1 parity with Web #bioOrbCanvas)
 * - Rotating 60-tick precision orbital bezel
 * - Dual-gradient luminous Score Arc + comet endpoint
 * - Inner harmonic pulse wave + orbiting particles when body fat is available
 * - Dashed amber ring degradation when weight-only
 * - Tap / update radial bio-scan shockwave
 */

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

Component({
  properties: {
    score: { type: Number, value: 0 },
    scoreText: { type: String, value: '--' },
    hasBio: { type: Boolean, value: false },
    impedance: { type: Number, value: 0 },
    subText: { type: String, value: '点击扫描解析' },
    theme: { type: String, value: 'dark' },
    scanSeq: { type: Number, value: 0 }
  },

  lifetimes: {
    created() {
      this.canvas = null;
      this.ctx = null;
      this.cssSize = 124;
      this.dpr = 2;
      this.rafId = 0;
      this.timerId = 0;
      this.alive = true;
      this.visible = true;
      this.curScore = 0;
      this.angle = 0;
      this.wavePhase = 0;
      this.scanPulse = 0;
      this.lastTs = 0;
      this.particles = [];
      for (let i = 0; i < 12; i += 1) {
        this.particles.push({
          ang: (i / 12) * Math.PI * 2,
          speed: (i % 2 ? 0.34 : -0.26) + (i % 4) * 0.04,
          rOff: ((i % 3) - 1) * 5.5,
          size: 1.2 + (i % 3) * 0.45
        });
      }
    },

    ready() {
      this.initCanvas();
    },

    detached() {
      this.alive = false;
      this.stopLoop();
    }
  },

  pageLifetimes: {
    show() {
      this.visible = true;
      if (this.canvas) this.startLoop();
    },
    hide() {
      this.visible = false;
      this.stopLoop();
    }
  },

  observers: {
    'score, hasBio, impedance, theme'() {
      if (this.canvas && this.visible) {
        this.startLoop();
      }
    },
    scanSeq(v) {
      if (v > 0) {
        this.scanPulse = 1.0;
        if (this.canvas && this.visible) this.startLoop();
      }
    }
  },

  methods: {
    initCanvas() {
      const query = wx.createSelectorQuery().in(this);
      query.select('#orbCanvas').fields({ node: true, size: true }).exec((res) => {
        if (!this.alive) return;
        const item = res && res[0];
        if (!item || !item.node) {
          setTimeout(() => { if (this.alive) this.initCanvas(); }, 180);
          return;
        }
        const win = wx.getWindowInfo ? wx.getWindowInfo() : (wx.getSystemInfoSync ? wx.getSystemInfoSync() : {});
        this.dpr = Math.min(win.pixelRatio || 2, 2);
        this.cssSize = Math.max(96, Math.round(item.width || 124));
        this.canvas = item.node;
        this.canvas.width = Math.round(this.cssSize * this.dpr);
        this.canvas.height = Math.round(this.cssSize * this.dpr);
        this.ctx = this.canvas.getContext('2d');
        this.curScore = Number(this.properties.score) || 0;
        this.scanPulse = 0.85;
        this.startLoop();
      });
    },

    onOrbTap() {
      this.scanPulse = 1.0;
      if (this.canvas && this.visible) this.startLoop();
      try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
      this.triggerEvent('orbtap');
    },

    stopLoop() {
      if (this.rafId && this.canvas && this.canvas.cancelAnimationFrame) {
        this.canvas.cancelAnimationFrame(this.rafId);
      }
      this.rafId = 0;
      if (this.timerId) {
        clearTimeout(this.timerId);
        this.timerId = 0;
      }
    },

    scheduleNext() {
      if (!this.alive || !this.visible || !this.canvas) return;
      if (typeof this.canvas.requestAnimationFrame === 'function') {
        this.rafId = this.canvas.requestAnimationFrame((ts) => this.drawFrame(ts));
      } else {
        this.timerId = setTimeout(() => this.drawFrame(Date.now()), 33);
      }
    },

    startLoop() {
      if (!this.canvas || !this.ctx || !this.alive || !this.visible) return;
      if (this.rafId || this.timerId) return;
      this.lastTs = 0;
      this.scheduleNext();
    },

    drawFrame(ts) {
      this.rafId = 0;
      this.timerId = 0;
      if (!this.alive || !this.visible || !this.ctx) return;

      const now = typeof ts === 'number' && ts > 0 ? ts : Date.now();
      const dt = this.lastTs ? clamp((now - this.lastTs) / 1000, 0.008, 0.05) : 0.016;
      this.lastTs = now;

      const targetScore = Number(this.properties.score) || 0;
      const hasBio = !!this.properties.hasBio;
      const imp = Number(this.properties.impedance) || 0;
      const isLight = this.properties.theme === 'light';

      this.curScore += (targetScore - this.curScore) * clamp(dt * 7.5, 0.05, 1);
      this.angle += dt * 0.30;
      this.wavePhase += dt * 2.2;
      if (this.scanPulse > 0.005) {
        this.scanPulse = Math.max(0, this.scanPulse - dt * 1.45);
      } else {
        this.scanPulse = 0;
      }

      const S = this.cssSize;
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, S, S);

      const cx = S / 2;
      const cy = S / 2;
      const outerR = S * 0.46;
      const arcR = S * 0.38;
      const innerR = S * 0.30;

      const accent = isLight ? '#0284C7' : '#22D3EE';
      const ok = isLight ? '#059669' : '#34D399';
      const warn = isLight ? '#D97706' : '#FBBF24';
      const alertCol = isLight ? '#BE123C' : '#FB7185';
      const rim = isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(148, 163, 184, 0.22)';

      // 1. Soft atmospheric inner halo
      const halo = ctx.createRadialGradient(cx, cy, innerR * 0.3, cx, cy, outerR * 1.04);
      if (hasBio) {
        halo.addColorStop(0, isLight ? 'rgba(2, 132, 199, 0.09)' : 'rgba(34, 211, 238, 0.16)');
        halo.addColorStop(0.65, isLight ? 'rgba(5, 150, 105, 0.04)' : 'rgba(16, 185, 129, 0.07)');
        halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        halo.addColorStop(0, isLight ? 'rgba(217, 119, 6, 0.07)' : 'rgba(251, 191, 36, 0.10)');
        halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR * 1.04, 0, Math.PI * 2);
      ctx.fill();

      // 2. Rotating 60-tick precision orbital bezel
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.angle * 0.45);
      for (let t = 0; t < 60; t += 1) {
        const a = (t / 60) * Math.PI * 2;
        const major = t % 5 === 0;
        const r0 = outerR - (major ? 5.2 : 2.6);
        ctx.strokeStyle = major ? (hasBio ? accent : warn) : rim;
        ctx.globalAlpha = major ? 0.62 : 0.45;
        ctx.lineWidth = major ? 1.3 : 0.9;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        ctx.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Score track ring
      ctx.save();
      ctx.strokeStyle = rim;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.arc(cx, cy, arcR, 0, Math.PI * 2);
      ctx.stroke();

      // 4. Dual-gradient luminous Score Arc OR weight-only dashed ring
      if (hasBio && this.curScore > 1) {
        const startA = -Math.PI / 2;
        const sweep = (clamp(this.curScore, 0, 100) / 100) * Math.PI * 2;
        const endA = startA + sweep;
        const grad = ctx.createLinearGradient(cx - arcR, cy - arcR, cx + arcR, cy + arcR);
        if (targetScore >= 75) {
          grad.addColorStop(0, accent);
          grad.addColorStop(1, ok);
        } else if (targetScore >= 60) {
          grad.addColorStop(0, warn);
          grad.addColorStop(1, accent);
        } else {
          grad.addColorStop(0, alertCol);
          grad.addColorStop(1, warn);
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.shadowColor = targetScore >= 75 ? accent : warn;
        ctx.shadowBlur = isLight ? 5 : 12;
        ctx.beginPath();
        ctx.arc(cx, cy, arcR, startA, endA);
        ctx.stroke();

        // Luminous comet tip
        const tx = cx + Math.cos(endA) * arcR;
        const ty = cy + Math.sin(endA) * arcR;
        ctx.shadowBlur = 10;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(tx, ty, 3.0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = warn;
        ctx.globalAlpha = 0.78;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(cx, cy, arcR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();

      // 5. Inner harmonic wave + orbiting particles
      if (hasBio) {
        ctx.save();
        const impFactor = clamp((620 - (imp || 490)) / 240, 0.35, 1);
        ctx.strokeStyle = accent;
        ctx.globalAlpha = isLight ? 0.32 : 0.44;
        ctx.lineWidth = 1.05;
        ctx.beginPath();
        for (let i = 0; i <= 64; i += 1) {
          const a = (i / 64) * Math.PI * 2;
          const ripple = Math.sin(a * 6 + this.wavePhase) * (1.3 + impFactor * 1.5)
            + Math.cos(a * 4 - this.wavePhase * 0.7) * 0.8;
          const rr = innerR + ripple;
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();

        for (let idx = 0; idx < this.particles.length; idx += 1) {
          const p = this.particles[idx];
          const pa = p.ang + this.angle * p.speed * 3.0;
          const pr = outerR - 8 + p.rOff * 0.45;
          ctx.fillStyle = idx % 3 === 0 ? ok : accent;
          ctx.globalAlpha = (isLight ? 0.42 : 0.65) * (0.55 + 0.45 * Math.sin(this.wavePhase + idx));
          ctx.beginPath();
          ctx.arc(cx + Math.cos(pa) * pr, cy + Math.sin(pa) * pr, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 6. Radial Bio-Scan Shockwave
      if (this.scanPulse > 0.01) {
        const prog = 1 - this.scanPulse;
        const sr = innerR * 0.7 + prog * (outerR * 1.12 - innerR * 0.7);
        ctx.save();
        ctx.strokeStyle = accent;
        ctx.globalAlpha = this.scanPulse * 0.85;
        ctx.lineWidth = 1.8 * this.scanPulse;
        ctx.beginPath();
        ctx.arc(cx, cy, sr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      this.scheduleNext();
    }
  }
});
