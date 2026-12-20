/**
 * Crisp Native Canvas 2D Recent Weight Sparkline for Home Hero Card
 */
Component({
  properties: {
    values: { type: Array, value: [] },
    theme: { type: String, value: 'dark' }
  },

  lifetimes: {
    created() {
      this.canvas = null;
      this.ctx = null;
      this.w = 0;
      this.h = 0;
      this.dpr = 2;
      this.alive = true;
    },
    ready() {
      this.initCanvas();
    },
    detached() {
      this.alive = false;
    }
  },

  observers: {
    'values, theme'() {
      this.draw();
    }
  },

  methods: {
    initCanvas() {
      const query = wx.createSelectorQuery().in(this);
      query.select('#sparkCanvas').fields({ node: true, size: true }).exec((res) => {
        if (!this.alive) return;
        const item = res && res[0];
        if (!item || !item.node) {
          setTimeout(() => { if (this.alive) this.initCanvas(); }, 180);
          return;
        }
        const win = wx.getWindowInfo ? wx.getWindowInfo() : (wx.getSystemInfoSync ? wx.getSystemInfoSync() : {});
        this.dpr = Math.min(win.pixelRatio || 2, 2);
        this.w = Math.max(120, Math.round(item.width || 280));
        this.h = Math.max(28, Math.round(item.height || 38));
        this.canvas = item.node;
        this.canvas.width = Math.round(this.w * this.dpr);
        this.canvas.height = Math.round(this.h * this.dpr);
        this.ctx = this.canvas.getContext('2d');
        this.draw();
      });
    },

    draw() {
      if (!this.ctx || !this.w || !this.h) return;
      const vals = (this.properties.values || []).filter((v) => typeof v === 'number' && isFinite(v));
      const ctx = this.ctx;
      const W = this.w;
      const H = this.h;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (vals.length < 2) return;

      const isLight = this.properties.theme === 'light';
      const accent = isLight ? '#0284C7' : '#22D3EE';
      const fillCenter = isLight ? '#FFFFFF' : '#0D1526';
      const minV = Math.min.apply(null, vals);
      const maxV = Math.max.apply(null, vals);
      const span = Math.max(0.4, maxV - minV);
      const padX = 8;
      const padY = 7;

      const pts = vals.map((v, i) => [
        padX + (i / (vals.length - 1)) * (W - padX * 2),
        padY + (1 - (v - minV) / span) * (H - padY * 2)
      ]);

      const trace = () => {
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 0; i < pts.length - 1; i += 1) {
          const mx = (pts[i][0] + pts[i + 1][0]) / 2;
          ctx.bezierCurveTo(mx, pts[i][1], mx, pts[i + 1][1], pts[i + 1][0], pts[i + 1][1]);
        }
      };

      // Area gradient fill
      ctx.save();
      ctx.beginPath();
      trace();
      ctx.lineTo(pts[pts.length - 1][0], H);
      ctx.lineTo(pts[0][0], H);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, isLight ? 'rgba(2, 132, 199, 0.22)' : 'rgba(34, 211, 238, 0.30)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();

      // Luminous spline stroke
      ctx.save();
      ctx.beginPath();
      trace();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (!isLight) {
        ctx.shadowColor = accent;
        ctx.shadowBlur = 8;
      }
      ctx.stroke();
      ctx.restore();

      // Active endpoint ring
      const last = pts[pts.length - 1];
      ctx.save();
      ctx.beginPath();
      ctx.arc(last[0], last[1], 3.8, 0, Math.PI * 2);
      ctx.fillStyle = fillCenter;
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = accent;
      ctx.stroke();
      ctx.restore();
    }
  }
});
