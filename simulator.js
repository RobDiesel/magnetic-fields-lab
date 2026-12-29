/* ==========================================================================
   Physics Lab: Real-Time 2D Iron Filings & Magnetic Field Simulator
   Supports: Single Bar Magnet, Like Poles (N-N / S-S), Opposite Poles (N-S),
             Straight Current-Carrying Wire, and Multi-Turn Solenoid
   ========================================================================== */

(() => {
  'use strict';

  const W = 900;
  const H = 460;
  const CX = W / 2;
  const CY = H / 2;

  class MagneticFieldSimulator {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.onModeExplored = opts.onModeExplored || (() => {});
      this.onProbeUpdate = opts.onProbeUpdate || (() => {});

      this.mode = 'bar'; // 'bar' | 'repel' | 'attract' | 'wire' | 'solenoid'
      this.showFieldLines = false;
      this.showCompass = true;
      this.showPaperPeek = true; // semi-transparent view of magnet beneath paper
      this.polarityFlip = false; // reverses bar magnet, switches N-N <-> S-S, reverses wire/solenoid current
      this.density = 1350;
      this.gap = 86;
      this.currentPct = 100;
      this.solenoidTurns = 8;

      this.compass = { x: 640, y: 150, dragging: false, angle: 0 };
      this.filings = [];
      this.sprinkling = false;
      this.sprinkleTarget = 0;
      this.tapEnergy = 0;
      this.animPhase = 0;
      this.paperTexture = null;
      this.explored = new Set(['bar']);

      this.buildPaperTexture();
      this.initFilings(this.density, false);
      this.bindPointerEvents();
      this.resizeCanvas();
      window.addEventListener('resize', () => this.resizeCanvas());

      this.lastTs = performance.now();
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
    }

    resizeCanvas() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = W * dpr;
      this.canvas.height = H * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    buildPaperTexture() {
      const off = document.createElement('canvas');
      off.width = 240;
      off.height = 240;
      const octx = off.getContext('2d');
      octx.fillStyle = '#f8f9fb';
      octx.fillRect(0, 0, 240, 240);
      // subtle fibrous grain mimicking white lab paper
      for (let i = 0; i < 1800; i++) {
        const x = Math.random() * 240;
        const y = Math.random() * 240;
        const alpha = 0.014 + Math.random() * 0.022;
        octx.fillStyle = i % 2 === 0 ? `rgba(15,23,42,${alpha})` : `rgba(255,255,255,${alpha * 1.4})`;
        octx.fillRect(x, y, 1 + Math.random() * 1.8, 1);
      }
      this.paperTexture = this.ctx.createPattern(off, 'repeat');
    }

    setMode(mode) {
      this.mode = mode;
      this.explored.add(mode);
      this.onModeExplored(mode);
      this.tapPaper(1.0);
      // Reposition compass to an informative spot for each mode
      if (mode === 'bar') { this.compass.x = 640; this.compass.y = 148; }
      if (mode === 'repel') { this.compass.x = CX; this.compass.y = 145; }
      if (mode === 'attract') { this.compass.x = CX; this.compass.y = CY; }
      if (mode === 'wire') { this.compass.x = CX + 135; this.compass.y = CY; }
      if (mode === 'solenoid') { this.compass.x = CX; this.compass.y = CY; }
    }

    setDensity(count) {
      this.density = count;
      if (this.filings.length < count) {
        const need = count - this.filings.length;
        for (let i = 0; i < need; i++) {
          this.filings.push(this.createFiling(true));
        }
      } else if (this.filings.length > count) {
        this.filings.length = count;
      }
    }

    clearFilings() {
      this.filings = [];
      this.sprinkling = false;
    }

    startSprinkle() {
      this.sprinkleTarget = this.density;
      this.sprinkling = true;
      if (this.filings.length >= this.density) {
        this.filings = [];
      }
    }

    tapPaper(strength = 1.0) {
      this.tapEnergy = Math.min(1.6, strength);
      // Gently drift filings along local field gradient so poles stay dense & null zones clear out!
      const isActive = this.getEffectiveStrength();
      if (isActive < 0.04) return;

      for (let i = 0; i < this.filings.length; i++) {
        const f = this.filings[i];
        const b = this.fieldAt(f.x, f.y);
        const mag = Math.hypot(b.bx, b.by);
        // Tiny random hop
        f.x += (Math.random() - 0.5) * 6;
        f.y += (Math.random() - 0.5) * 6;
        if (mag > 1e-4) {
          f.targetAngle = Math.atan2(b.by, b.bx);
        }
        // In repulsion mode, subtly push filings slightly out of the dead center null zone
        if (this.mode === 'repel' && mag < 0.14) {
          const pushX = f.x >= CX ? 1 : -1;
          const pushY = f.y >= CY ? 1 : -1;
          f.x += pushX * (1 + Math.random() * 4);
          f.y += pushY * (3 + Math.random() * 8);
        }
        // Keep filings inside paper margins
        f.x = Math.max(16, Math.min(W - 16, f.x));
        f.y = Math.max(16, Math.min(H - 16, f.y));
      }
    }

    getEffectiveStrength() {
      if (this.mode === 'wire' || this.mode === 'solenoid') {
        return this.currentPct / 100;
      }
      return 1;
    }

    createFiling(alignNow = false) {
      // Slightly importance-sample near active regions so patterns look crisp and realistic!
      let x, y;
      if (this.mode === 'wire' && Math.random() < 0.72) {
        const r = 20 + Math.pow(Math.random(), 1.35) * 195;
        const th = Math.random() * Math.PI * 2;
        x = CX + Math.cos(th) * r;
        y = CY + Math.sin(th) * r;
      } else if ((this.mode === 'bar' || this.mode === 'solenoid') && Math.random() < 0.65) {
        // Higher natural density around the magnet / coil and its poles
        const rx = (Math.random() + Math.random() - 1) * 370;
        const ry = (Math.random() + Math.random() - 1) * 205;
        x = CX + rx;
        y = CY + ry;
      } else if (this.mode === 'repel' && Math.random() < 0.55) {
        // Slight natural depletion inside central null zone
        x = 35 + Math.random() * (W - 70);
        y = 26 + Math.random() * (H - 52);
        if (Math.abs(x - CX) < this.gap * 0.44 && Math.abs(y - CY) < 38) {
          y += (y < CY ? -1 : 1) * (45 + Math.random() * 60);
        }
      } else {
        x = 24 + Math.random() * (W - 48);
        y = 20 + Math.random() * (H - 40);
      }

      x = Math.max(14, Math.min(W - 14, x));
      y = Math.max(14, Math.min(H - 14, y));

      const b = this.fieldAt(x, y);
      const angle = alignNow && Math.hypot(b.bx, b.by) > 1e-4
        ? Math.atan2(b.by, b.bx)
        : Math.random() * Math.PI * 2;

      const shade = 14 + Math.floor(Math.random() * 44);
      return {
        x,
        y,
        len: 5.5 + Math.random() * 6.5,
        width: 1.05 + Math.random() * 0.72,
        angle,
        targetAngle: angle,
        color: `rgb(${shade}, ${shade + 4}, ${shade + 10})`
      };
    }

    initFilings(count, animate) {
      this.filings = [];
      for (let i = 0; i < count; i++) {
        this.filings.push(this.createFiling(!animate));
      }
    }

    /* ======================================================================
       Magnetic Field Physics Solver: B(x, y)
       ====================================================================== */

    addBarMagnetField(out, x, y, cx, cy, length, halfW, dir) {
      const nX = cx + dir * (length / 2);
      const sX = cx - dir * (length / 2);
      const subOffsets = [-halfW * 0.68, 0, halfW * 0.68];
      const q = 2600 / subOffsets.length;
      const eps2 = 160; // softening prevents singularity spikes right at pole edges

      for (const dyOff of subOffsets) {
        // North pole (+q)
        let dx = x - nX;
        let dy = y - (cy + dyOff);
        let r2 = dx * dx + dy * dy + eps2;
        let invR3 = q / (r2 * Math.sqrt(r2));
        out.bx += dx * invR3;
        out.by += dy * invR3;

        // South pole (-q)
        dx = x - sX;
        dy = y - (cy + dyOff);
        r2 = dx * dx + dy * dy + eps2;
        invR3 = -q / (r2 * Math.sqrt(r2));
        out.bx += dx * invR3;
        out.by += dy * invR3;
      }
    }

    fieldAt(x, y) {
      const out = { bx: 0, by: 0 };

      if (this.mode === 'bar') {
        const dir = this.polarityFlip ? -1 : 1; // +1: Red N on right, Blue S on left
        this.addBarMagnetField(out, x, y, CX, CY, 196, 28, dir);
      } else if (this.mode === 'repel') {
        const halfGap = this.gap / 2;
        const len = 174;
        if (!this.polarityFlip) {
          // N faces N (both red poles in the center!)
          this.addBarMagnetField(out, x, y, CX - halfGap - len / 2, CY, len, 26, +1);
          this.addBarMagnetField(out, x, y, CX + halfGap + len / 2, CY, len, 26, -1);
        } else {
          // S faces S (both blue poles in the center!)
          this.addBarMagnetField(out, x, y, CX - halfGap - len / 2, CY, len, 26, -1);
          this.addBarMagnetField(out, x, y, CX + halfGap + len / 2, CY, len, 26, +1);
        }
      } else if (this.mode === 'attract') {
        const halfGap = this.gap / 2;
        const len = 174;
        const dir = this.polarityFlip ? -1 : +1; // +1: Red N (left) faces Blue S (right)
        this.addBarMagnetField(out, x, y, CX - halfGap - len / 2, CY, len, 26, dir);
        this.addBarMagnetField(out, x, y, CX + halfGap + len / 2, CY, len, 26, dir);
      } else if (this.mode === 'wire') {
        const I = (this.currentPct / 100) * (this.polarityFlip ? -1 : 1); // +1: into page (clockwise rings)
        const dx = x - CX;
        const dy = y - CY;
        const r2 = dx * dx + dy * dy + 220;
        const scale = (115 * I) / r2;
        // Clockwise in canvas Y-down coords is (-dy, dx) for +I into page
        out.bx = -dy * scale;
        out.by = dx * scale;
      } else if (this.mode === 'solenoid') {
        const I = (this.currentPct / 100) * (this.polarityFlip ? -1 : 1);
        const turns = this.solenoidTurns;
        const length = 290;
        const radius = 58;
        const xStart = CX - length / 2;
        const spacing = turns > 1 ? length / (turns - 1) : 0;
        const k = (34 * I) / Math.max(4, turns / 2);

        for (let i = 0; i < turns; i++) {
          const wx = turns === 1 ? CX : xStart + i * spacing;
          // Top wire carries current OUT of page (⊙ -> CCW -> +Bx inside? Wait check Y-down!)
          // In canvas Y-down coords:
          //   +I (into page) -> CW: bx = -dy, by = +dx
          //   So below top wire (dy > 0), bx < 0 (left).
          // To make RIGHT side = North (+Bx inside coil), we want:
          //   Top wire: OUT of page (⊙) -> CCW: bx = +dy, by = -dx  => below top wire (dy > 0): bx > 0!
          //   Bottom wire: INTO page (⊗) -> CW: bx = -dy, by = +dx => above bottom wire (dy < 0): bx > 0!
          // Let's verify outside: above top wire (dy < 0): bx < 0 (loops left back to South!). Exact physics!
          let dx = x - wx;
          let dyTop = y - (CY - radius);
          let r2Top = dx * dx + dyTop * dyTop + 180;
          out.bx += (dyTop * k) / r2Top;
          out.by += (-dx * k) / r2Top;

          let dyBot = y - (CY + radius);
          let r2Bot = dx * dx + dyBot * dyBot + 180;
          out.bx += (-dyBot * k) / r2Bot;
          out.by += (dx * k) / r2Bot;
        }
      }

      return out;
    }

    /* ======================================================================
       Pointer Interactions (Draggable Compass)
       ====================================================================== */

    toLogicalCoords(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / rect.width) * W,
        y: ((clientY - rect.top) / rect.height) * H
      };
    }

    bindPointerEvents() {
      this.canvas.addEventListener('pointerdown', (e) => {
        const pt = this.toLogicalCoords(e.clientX, e.clientY);
        const dist = Math.hypot(pt.x - this.compass.x, pt.y - this.compass.y);
        if (this.showCompass && dist < 34) {
          this.compass.dragging = true;
          this.canvas.setPointerCapture(e.pointerId);
        } else if (this.showCompass) {
          this.compass.x = Math.max(30, Math.min(W - 30, pt.x));
          this.compass.y = Math.max(30, Math.min(H - 30, pt.y));
          this.compass.dragging = true;
          this.canvas.setPointerCapture(e.pointerId);
        }
      });

      this.canvas.addEventListener('pointermove', (e) => {
        if (!this.compass.dragging) return;
        const pt = this.toLogicalCoords(e.clientX, e.clientY);
        this.compass.x = Math.max(28, Math.min(W - 28, pt.x));
        this.compass.y = Math.max(28, Math.min(H - 28, pt.y));
      });

      const stopDrag = (e) => {
        if (!this.compass.dragging) return;
        this.compass.dragging = false;
        try { this.canvas.releasePointerCapture(e.pointerId); } catch {}
      };
      this.canvas.addEventListener('pointerup', stopDrag);
      this.canvas.addEventListener('pointercancel', stopDrag);
    }

    /* ======================================================================
       Main Animation Loop & Rendering
       ====================================================================== */

    loop(ts) {
      const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
      this.lastTs = ts;
      this.animPhase += dt * (this.currentPct / 100) * 3.2;

      // Progressive "Sprinkle Filings" effect
      if (this.sprinkling) {
        const addCount = Math.min(28, this.sprinkleTarget - this.filings.length);
        for (let i = 0; i < addCount; i++) {
          this.filings.push(this.createFiling(true));
        }
        if (this.filings.length >= this.sprinkleTarget) {
          this.sprinkling = false;
        }
      }

      if (this.tapEnergy > 0.005) {
        this.tapEnergy *= Math.pow(0.04, dt);
      } else {
        this.tapEnergy = 0;
      }

      // Smoothly align iron filings toward local magnetic field tangent
      const strength = this.getEffectiveStrength();
      const alignRate = strength > 0.02 ? Math.min(1, dt * (8 + strength * 10 + this.tapEnergy * 10)) : 0;

      for (let i = 0; i < this.filings.length; i++) {
        const f = this.filings[i];
        if (strength > 0.02) {
          const b = this.fieldAt(f.x, f.y);
          const mag = Math.hypot(b.bx, b.by);
          if (mag > 0.015) {
            f.targetAngle = Math.atan2(b.by, b.bx);
            // Iron needles align headless (0° ≡ 180°), so take shortest angle mod PI
            let diff = f.targetAngle - f.angle;
            while (diff > Math.PI / 2) diff -= Math.PI;
            while (diff < -Math.PI / 2) diff += Math.PI;
            f.angle += diff * alignRate;
          }
        }
      }

      // Update compass needle
      const cb = this.fieldAt(this.compass.x, this.compass.y);
      const cmag = Math.hypot(cb.bx, cb.by);
      if (cmag > 0.01 && strength > 0.01) {
        const target = Math.atan2(cb.by, cb.bx);
        let diff = target - this.compass.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.compass.angle += diff * Math.min(1, dt * 11);
      }
      const normMT = Math.min(12.0, cmag * 14.5).toFixed(2);
      this.onProbeUpdate(normMT, strength < 0.02);

      this.render();
      requestAnimationFrame(this.loop);
    }

    render() {
      const ctx = this.ctx;

      // 1. Lab paper surface
      ctx.fillStyle = this.paperTexture || '#f8fafc';
      ctx.fillRect(0, 0, W, H);

      // Subtle vignette around sheet edges
      const vig = ctx.createRadialGradient(CX, CY, 160, CX, CY, 540);
      vig.addColorStop(0, 'rgba(255,255,255,0)');
      vig.addColorStop(1, 'rgba(15,23,42,0.065)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);

      // Optional slight vibration during Tap Paper
      ctx.save();
      if (this.tapEnergy > 0.02) {
        ctx.translate(
          (Math.random() - 0.5) * this.tapEnergy * 4,
          (Math.random() - 0.5) * this.tapEnergy * 3
        );
      }

      // 2. Ghost Magnet / Wire / Solenoid under paper
      this.drawApparatus(ctx, this.showPaperPeek ? 0.92 : 0.2);

      // 3. Optional Magnetic Field Lines (RK2 streamlines with direction arrows)
      if (this.showFieldLines && this.getEffectiveStrength() > 0.03) {
        this.drawFieldLines(ctx);
      }

      // 4. Iron Filings
      this.drawFilings(ctx);

      // 5. Crisp labels on top of apparatus (so poles stay readable under filings)
      this.drawApparatusLabels(ctx);

      // 6. Null zone highlight callout in repulsion mode
      if (this.mode === 'repel') {
        this.drawNullZoneHint(ctx);
      }

      // 7. Draggable Compass Probe
      if (this.showCompass) {
        this.drawCompass(ctx);
      }

      ctx.restore();
    }

    drawBarMagnetShape(ctx, cx, cy, len, halfW, dir, alpha) {
      const x0 = cx - len / 2;
      const y0 = cy - halfW;
      const halfL = len / 2;

      ctx.save();
      ctx.globalAlpha = alpha;
      // soft paper shadow
      ctx.shadowColor = 'rgba(15,23,42,0.22)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 5;

      // Left half
      ctx.fillStyle = dir > 0 ? '#2563eb' : '#dc2626';
      ctx.beginPath();
      ctx.roundRect(x0, y0, halfL + 1, halfW * 2, [6, 0, 0, 6]);
      ctx.fill();

      // Right half
      ctx.fillStyle = dir > 0 ? '#dc2626' : '#2563eb';
      ctx.beginPath();
      ctx.roundRect(cx, y0, halfL, halfW * 2, [0, 6, 6, 0]);
      ctx.fill();

      ctx.shadowColor = 'transparent';
      // Crisp bevel border
      ctx.strokeStyle = 'rgba(15,23,42,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x0, y0, len, halfW * 2, 6);
      ctx.stroke();

      // Center seam
      ctx.beginPath();
      ctx.moveTo(cx, y0);
      ctx.lineTo(cx, y0 + halfW * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.restore();
    }

    drawApparatus(ctx, alpha) {
      if (this.mode === 'bar') {
        this.drawBarMagnetShape(ctx, CX, CY, 196, 28, this.polarityFlip ? -1 : 1, alpha);
      } else if (this.mode === 'repel') {
        const halfGap = this.gap / 2;
        const len = 174;
        if (!this.polarityFlip) {
          this.drawBarMagnetShape(ctx, CX - halfGap - len / 2, CY, len, 26, +1, alpha);
          this.drawBarMagnetShape(ctx, CX + halfGap + len / 2, CY, len, 26, -1, alpha);
        } else {
          this.drawBarMagnetShape(ctx, CX - halfGap - len / 2, CY, len, 26, -1, alpha);
          this.drawBarMagnetShape(ctx, CX + halfGap + len / 2, CY, len, 26, +1, alpha);
        }
      } else if (this.mode === 'attract') {
        const halfGap = this.gap / 2;
        const len = 174;
        const dir = this.polarityFlip ? -1 : +1;
        this.drawBarMagnetShape(ctx, CX - halfGap - len / 2, CY, len, 26, dir, alpha);
        this.drawBarMagnetShape(ctx, CX + halfGap + len / 2, CY, len, 26, dir, alpha);
      } else if (this.mode === 'wire') {
        ctx.save();
        // Horizontal feeder copper wire shadow behind paper
        ctx.strokeStyle = 'rgba(180,83,9,0.22)';
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, CY);
        ctx.lineTo(CX - 18, CY);
        ctx.stroke();

        // Cross-section of vertical copper rod
        const grad = ctx.createRadialGradient(CX - 5, CY - 5, 2, CX, CY, 20);
        grad.addColorStop(0, '#fed7aa');
        grad.addColorStop(0.55, '#d97706');
        grad.addColorStop(1, '#92400e');
        ctx.fillStyle = grad;
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(CX, CY, 19, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Current symbol: ⊗ (into page) or ⊙ (out of page)
        ctx.strokeStyle = '#fff';
        ctx.fillStyle = '#fff';
        ctx.lineWidth = 2.8;
        if (!this.polarityFlip) {
          ctx.beginPath();
          ctx.moveTo(CX - 7, CY - 7); ctx.lineTo(CX + 7, CY + 7);
          ctx.moveTo(CX + 7, CY - 7); ctx.lineTo(CX - 7, CY + 7);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(CX, CY, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (this.mode === 'solenoid') {
        const turns = this.solenoidTurns;
        const length = 290;
        const radius = 58;
        const xStart = CX - length / 2;
        const spacing = turns > 1 ? length / (turns - 1) : 0;

        ctx.save();
        ctx.globalAlpha = Math.max(0.55, alpha);

        // Soft translucent hollow tube/core outline
        ctx.fillStyle = 'rgba(255,251,235,0.65)';
        ctx.strokeStyle = 'rgba(148,163,184,0.65)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(xStart - 10, CY - radius + 2, length + 20, radius * 2 - 4, 8);
        ctx.fill();
        ctx.stroke();

        // Battery lead wires from bottom
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(xStart, CY + radius);
        ctx.lineTo(xStart, CY + radius + 44);
        ctx.lineTo(xStart + 36, CY + radius + 44);
        ctx.moveTo(xStart + length, CY + radius);
        ctx.lineTo(xStart + length, CY + radius + 44);
        ctx.lineTo(xStart + length - 36, CY + radius + 44);
        ctx.stroke();

        // Draw back half of copper coils (subtle)
        for (let i = 0; i < turns; i++) {
          const wx = turns === 1 ? CX : xStart + i * spacing;
          ctx.strokeStyle = 'rgba(146,64,14,0.35)';
          ctx.lineWidth = 7;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(wx - 6, CY - radius);
          ctx.lineTo(wx + 6, CY + radius);
          ctx.stroke();
        }

        // Draw top/bottom cross-section rings carrying opposing currents
        const isNormal = !this.polarityFlip;
        for (let i = 0; i < turns; i++) {
          const wx = turns === 1 ? CX : xStart + i * spacing;
          // Front copper winding loop edge
          ctx.strokeStyle = '#d97706';
          ctx.lineWidth = 8.5;
          ctx.beginPath();
          ctx.moveTo(wx + 4, CY - radius);
          ctx.lineTo(wx - 4, CY + radius);
          ctx.stroke();

          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(wx + 2.5, CY - radius);
          ctx.lineTo(wx - 5.5, CY + radius);
          ctx.stroke();

          // Top wire dot/cross (default OUT ⊙)
          this.drawCurrentNode(ctx, wx + 4, CY - radius, isNormal ? 'out' : 'in');
          // Bottom wire dot/cross (default IN ⊗)
          this.drawCurrentNode(ctx, wx - 4, CY + radius, isNormal ? 'in' : 'out');
        }

        // Subtle animated current arrows when current > 0
        if (this.currentPct > 5) {
          const flowDir = isNormal ? 1 : -1;
          const pulse = ((this.animPhase % 1) + 1) % 1;
          ctx.fillStyle = '#fef08a';
          for (let i = 0; i < turns; i++) {
            const wx = turns === 1 ? CX : xStart + i * spacing;
            const py = flowDir > 0
              ? (CY - radius) + pulse * (radius * 2)
              : (CY + radius) - pulse * (radius * 2);
            const px = wx + 4 - (py - (CY - radius)) / (radius * 2) * 8;
            ctx.beginPath();
            ctx.arc(px, py, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Virtual North / South pole badges at ends of coil (when current > 5%)
        if (this.currentPct > 5) {
          const leftLabel = isNormal ? 'S' : 'N';
          const rightLabel = isNormal ? 'N' : 'S';
          const leftCol = isNormal ? '#2563eb' : '#dc2626';
          const rightCol = isNormal ? '#dc2626' : '#2563eb';
          this.drawPolePill(ctx, xStart - 28, CY, leftLabel, leftCol);
          this.drawPolePill(ctx, xStart + length + 28, CY, rightLabel, rightCol);
        }

        ctx.restore();
      }
    }

    drawCurrentNode(ctx, x, y, type) {
      ctx.save();
      ctx.fillStyle = '#92400e';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#fffbeb';
      ctx.fillStyle = '#fffbeb';
      ctx.lineWidth = 1.7;
      if (type === 'in') {
        ctx.beginPath();
        ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3);
        ctx.moveTo(x + 3, y - 3); ctx.lineTo(x - 3, y + 3);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawPolePill(ctx, x, y, letter, color) {
      ctx.save();
      ctx.fillStyle = color;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '800 13px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(letter, x, y + 0.5);
      ctx.restore();
    }

    drawApparatusLabels(ctx) {
      ctx.save();
      ctx.font = '800 15px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const drawPair = (cx, len, dir) => {
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.strokeStyle = 'rgba(15,23,42,0.45)';
        ctx.lineWidth = 3;
        const left = dir > 0 ? 'S' : 'N';
        const right = dir > 0 ? 'N' : 'S';
        ctx.strokeText(left, cx - len * 0.34, CY + 1);
        ctx.fillText(left, cx - len * 0.34, CY + 1);
        ctx.strokeText(right, cx + len * 0.34, CY + 1);
        ctx.fillText(right, cx + len * 0.34, CY + 1);
      };

      if (this.mode === 'bar') {
        drawPair(CX, 196, this.polarityFlip ? -1 : 1);
      } else if (this.mode === 'repel') {
        const hg = this.gap / 2;
        const len = 174;
        if (!this.polarityFlip) {
          drawPair(CX - hg - len / 2, len, +1);
          drawPair(CX + hg + len / 2, len, -1);
        } else {
          drawPair(CX - hg - len / 2, len, -1);
          drawPair(CX + hg + len / 2, len, +1);
        }
      } else if (this.mode === 'attract') {
        const hg = this.gap / 2;
        const len = 174;
        const dir = this.polarityFlip ? -1 : +1;
        drawPair(CX - hg - len / 2, len, dir);
        drawPair(CX + hg + len / 2, len, dir);
      } else if (this.mode === 'wire') {
        ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = '#78350f';
        const label = this.polarityFlip ? 'Current OUT of page (⊙ CCW)' : 'Current INTO page (⊗ CW)';
        ctx.fillText(label, CX, CY + 42);
      } else if (this.mode === 'solenoid') {
        ctx.font = '700 11.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = '#78350f';
        const stateText = this.currentPct < 3
          ? 'Current OFF (0%) — No magnetic field'
          : `Uniform Field Inside · ${this.solenoidTurns} Turns · ${this.currentPct}% Current`;
        ctx.fillText(stateText, CX, CY + 114);
      }

      ctx.restore();
    }

    drawNullZoneHint(ctx) {
      ctx.save();
      ctx.strokeStyle = 'rgba(220,38,38,0.45)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(CX, CY, 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = '#991b1b';
      ctx.textAlign = 'center';
      ctx.fillText('NULL ZONE', CX, CY - 26);
      ctx.restore();
    }

    drawFilings(ctx) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < this.filings.length; i++) {
        const f = this.filings[i];
        const half = f.len / 2;
        const dx = Math.cos(f.angle) * half;
        const dy = Math.sin(f.angle) * half;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = f.width;
        ctx.beginPath();
        ctx.moveTo(f.x - dx, f.y - dy);
        ctx.lineTo(f.x + dx, f.y + dy);
        ctx.stroke();
      }
      ctx.restore();
    }

    traceLine(ctx, sx, sy, stepDir, maxSteps = 220) {
      const h = 5.5 * stepDir;
      let x = sx;
      let y = sy;
      const pts = [{ x, y }];

      for (let i = 0; i < maxSteps; i++) {
        const b1 = this.fieldAt(x, y);
        const m1 = Math.hypot(b1.bx, b1.by);
        if (m1 < 1e-4) break;
        const mx = x + (b1.bx / m1) * (h * 0.5);
        const my = y + (b1.by / m1) * (h * 0.5);
        const b2 = this.fieldAt(mx, my);
        const m2 = Math.hypot(b2.bx, b2.by);
        if (m2 < 1e-4) break;

        x += (b2.bx / m2) * h;
        y += (b2.by / m2) * h;
        if (x < 0 || x > W || y < 0 || y > H) break;
        pts.push({ x, y });

        if (this.mode === 'wire' && i > 20 && Math.hypot(x - sx, y - sy) < 6) {
          pts.push({ x: sx, y: sy });
          break;
        }
        if (this.mode !== 'wire' && i > 10 && this.insideMagnetCore(x, y)) break;
      }

      if (pts.length < 3) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();

      // Directional arrow halfway along curve
      const midIdx = Math.floor(pts.length * 0.5);
      if (midIdx > 1 && midIdx < pts.length - 1) {
        const pA = pts[midIdx - 1];
        const pB = pts[midIdx + 1];
        const ang = Math.atan2(pB.y - pA.y, pB.x - pA.x) + (stepDir < 0 ? Math.PI : 0);
        const ax = pts[midIdx].x;
        const ay = pts[midIdx].y;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(-4, -4);
        ctx.lineTo(-4, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    insideMagnetCore(x, y) {
      if (this.mode === 'bar') {
        return Math.abs(x - CX) < 92 && Math.abs(y - CY) < 22;
      }
      if (this.mode === 'repel' || this.mode === 'attract') {
        const hg = this.gap / 2;
        const len = 174;
        return (Math.abs(x - (CX - hg - len / 2)) < len / 2 - 4 && Math.abs(y - CY) < 20)
          || (Math.abs(x - (CX + hg + len / 2)) < len / 2 - 4 && Math.abs(y - CY) < 20);
      }
      return false;
    }

    drawFieldLines(ctx) {
      ctx.save();
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.62)';
      ctx.lineWidth = 2;

      if (this.mode === 'bar') {
        const dir = this.polarityFlip ? -1 : 1;
        const nX = CX + dir * 98;
        for (const dy of [-22, -11, 0, 11, 22]) {
          this.traceLine(ctx, nX + dir * 4, CY + dy, +1, 180);
        }
        for (const sx of [-40, 0, 40]) {
          this.traceLine(ctx, CX + sx, CY - 58, +1, 110);
          this.traceLine(ctx, CX + sx, CY - 58, -1, 110);
          this.traceLine(ctx, CX + sx, CY + 58, +1, 110);
          this.traceLine(ctx, CX + sx, CY + 58, -1, 110);
        }
      } else if (this.mode === 'repel' || this.mode === 'attract') {
        const hg = this.gap / 2;
        for (const side of [-1, +1]) {
          const magnetCx = CX + side * (hg + 87);
          for (const dy of [-20, -10, 0, 10, 20]) {
            this.traceLine(ctx, magnetCx - side * 90, CY + dy, +1, 140);
            this.traceLine(ctx, magnetCx - side * 90, CY + dy, -1, 140);
          }
          for (const dy of [-18, 0, 18]) {
            this.traceLine(ctx, magnetCx + side * 90, CY + dy, +1, 120);
            this.traceLine(ctx, magnetCx + side * 90, CY + dy, -1, 120);
          }
        }
      } else if (this.mode === 'wire') {
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.72)';
        const dir = this.polarityFlip ? -1 : 1;
        for (const r of [42, 78, 118, 162, 208]) {
          ctx.beginPath();
          ctx.arc(CX, CY, r, 0, Math.PI * 2);
          ctx.stroke();
          // Arrow at top & bottom showing Right-Hand Rule direction
          for (const theta of [-Math.PI / 2, Math.PI / 2]) {
            const ax = CX + Math.cos(theta) * r;
            const ay = CY + Math.sin(theta) * r;
            const tangent = theta + (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
            ctx.save();
            ctx.translate(ax, ay);
            ctx.rotate(tangent);
            ctx.fillStyle = '#b45309';
            ctx.beginPath();
            ctx.moveTo(6, 0);
            ctx.lineTo(-4, -4);
            ctx.lineTo(-4, 4);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
        }
      } else if (this.mode === 'solenoid') {
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.72)';
        for (const dy of [-40, -20, 0, 20, 40]) {
          this.traceLine(ctx, CX, CY + dy, +1, 180);
          this.traceLine(ctx, CX, CY + dy, -1, 180);
        }
        // Outer return loops
        for (const ry of [-86, -122, 86, 122]) {
          this.traceLine(ctx, CX, CY + ry, +1, 140);
          this.traceLine(ctx, CX, CY + ry, -1, 140);
        }
      }

      ctx.restore();
    }

    drawCompass(ctx) {
      const { x, y, angle } = this.compass;
      const r = 21;
      ctx.save();
      ctx.translate(x, y);

      // Outer shadow & bezel
      ctx.shadowColor = 'rgba(15,23,42,0.28)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowColor = 'transparent';

      // Tiny cardinal ticks
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (r - 5), Math.sin(a) * (r - 5));
        ctx.lineTo(Math.cos(a) * (r - 2), Math.sin(a) * (r - 2));
        ctx.stroke();
      }

      // Rotating needle (Red points in direction of B, i.e., toward South / away from North)
      ctx.rotate(angle);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(0, -4.6);
      ctx.lineTo(0, 4.6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(-15, 0);
      ctx.lineTo(0, -4.6);
      ctx.lineTo(0, 4.6);
      ctx.closePath();
      ctx.fill();

      // Center pivot pin
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  window.MagneticFieldSimulator = MagneticFieldSimulator;
})();
