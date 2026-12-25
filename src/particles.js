(function (global) {
  'use strict';
  const BF = (global.BonkForge = global.BonkForge || {});

  class FXManager {
    constructor() {
      this.reset();
    }

    reset() {
      this.particles = [];
      this.rings = [];
      this.bolts = [];
      this.texts = [];
      this.props = []; // spinning helmets, coins, stars
      this.embers = []; // ambient rising forge embers
    }

    spawnBurst(x, y, color, count = 14, speed = 260, size = 4.5) {
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const spd = speed * (0.45 + Math.random() * 0.75);
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 65,
          life: 0.34 + Math.random() * 0.28,
          maxLife: 0.62,
          size: size * (0.65 + Math.random() * 0.7),
          color,
          gravity: 560,
          streak: true,
        });
      }
    }

    spawnDust(x, y, count = 8) {
      for (let i = 0; i < count; i++) {
        const ang = Math.PI + (Math.random() - 0.5) * Math.PI * 1.1;
        const spd = 45 + Math.random() * 115;
        this.particles.push({
          x: x + (Math.random() - 0.5) * 34,
          y: y + 10,
          vx: Math.cos(ang) * spd,
          vy: -Math.abs(Math.sin(ang) * spd) * 0.55 - 15,
          life: 0.32 + Math.random() * 0.22,
          maxLife: 0.54,
          size: 7 + Math.random() * 8,
          color: 'rgba(214, 180, 140, 0.55)',
          gravity: -25,
          streak: false,
        });
      }
    }

    spawnRing(x, y, maxRadius, color, lineWidth = 5, duration = 0.36) {
      this.rings.push({
        x,
        y,
        r: 12,
        maxRadius,
        color,
        lineWidth,
        life: duration,
        maxLife: duration,
      });
    }

    spawnLightning(x1, y1, x2, y2, color = '#7dd3fc') {
      const segments = 7;
      const pts = [{ x: x1, y: y1 }];
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      for (let i = 1; i < segments; i++) {
        const t = i / segments;
        const jitter = (Math.random() - 0.5) * Math.min(34, len * 0.18);
        pts.push({
          x: x1 + dx * t + nx * jitter,
          y: y1 + dy * t + ny * jitter,
        });
      }
      pts.push({ x: x2, y: y2 });
      this.bolts.push({
        pts,
        color,
        life: 0.26,
        maxLife: 0.26,
      });
    }

    spawnText(x, y, text, opts = {}) {
      this.texts.push({
        x: x + (Math.random() - 0.5) * 18,
        y,
        vy: opts.vy || -88,
        text,
        color: opts.color || '#fef3c7',
        stroke: opts.stroke || '#1c1008',
        size: opts.size || 22,
        life: opts.life || 0.78,
        maxLife: opts.life || 0.78,
        scale: opts.scale || 1.25,
      });
    }

    spawnHelmet(x, y) {
      this.props.push({
        kind: 'helmet',
        x,
        y: y - 26,
        vx: (Math.random() - 0.5) * 260,
        vy: -340 - Math.random() * 110,
        rot: 0,
        vrot: (Math.random() > 0.5 ? 1 : -1) * (9 + Math.random() * 6),
        life: 0.85,
        maxLife: 0.85,
      });
    }

    spawnCoins(x, y, count = 5) {
      for (let i = 0; i < count; i++) {
        this.props.push({
          kind: 'coin',
          x: x + (Math.random() - 0.5) * 20,
          y: y - 16,
          vx: (Math.random() - 0.5) * 240,
          vy: -220 - Math.random() * 190,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 14,
          life: 0.72 + Math.random() * 0.22,
          maxLife: 0.94,
        });
      }
    }

    spawnStars(x, y, count = 4, color = '#fde047') {
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = 95 + Math.random() * 90;
        this.props.push({
          kind: 'star',
          x,
          y: y - 14,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 70,
          rot: Math.random() * Math.PI,
          vrot: 7,
          color,
          life: 0.48,
          maxLife: 0.48,
        });
      }
    }

    update(dt, width, height, feverActive) {
      // Ambient forge embers
      const targetEmbers = feverActive ? 34 : 12;
      if (this.embers.length < targetEmbers && Math.random() < (feverActive ? 0.65 : 0.2)) {
        this.embers.push({
          x: Math.random() * width,
          y: height + 10,
          vx: (Math.random() - 0.5) * 28,
          vy: -(38 + Math.random() * (feverActive ? 95 : 45)),
          size: 1.8 + Math.random() * (feverActive ? 3.2 : 2.2),
          life: 1.8 + Math.random() * 1.6,
          maxLife: 3.4,
          color: feverActive ? (Math.random() > 0.4 ? '#fde047' : '#fb923c') : '#f59e0b',
        });
      }

      for (let i = this.embers.length - 1; i >= 0; i--) {
        const e = this.embers[i];
        e.life -= dt;
        e.x += e.vx * dt + Math.sin(e.life * 4) * 10 * dt;
        e.y += e.vy * dt;
        if (e.life <= 0 || e.y < -20) this.embers.splice(i, 1);
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        p.vy += p.gravity * dt;
        p.vx *= Math.pow(0.28, dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }

      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.life -= dt;
        const progress = 1 - Math.max(0, r.life / r.maxLife);
        const eased = 1 - Math.pow(1 - progress, 3);
        r.r = 14 + (r.maxRadius - 14) * eased;
        if (r.life <= 0) this.rings.splice(i, 1);
      }

      for (let i = this.bolts.length - 1; i >= 0; i--) {
        this.bolts[i].life -= dt;
        if (this.bolts[i].life <= 0) this.bolts.splice(i, 1);
      }

      for (let i = this.texts.length - 1; i >= 0; i--) {
        const t = this.texts[i];
        t.life -= dt;
        t.y += t.vy * dt;
        t.vy *= Math.pow(0.18, dt);
        if (t.scale > 1) t.scale = Math.max(1, t.scale - dt * 2.4);
        if (t.life <= 0) this.texts.splice(i, 1);
      }

      for (let i = this.props.length - 1; i >= 0; i--) {
        const pr = this.props[i];
        pr.life -= dt;
        pr.vy += 780 * dt;
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.rot += pr.vrot * dt;
        if (pr.life <= 0) this.props.splice(i, 1);
      }
    }
  }

  BF.FXManager = FXManager;
})(window);
