(function (global) {
  'use strict';
  const BF = (global.BonkForge = global.BonkForge || {});

  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  class GameRenderer {
    constructor(canvas, engine) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.engine = engine;
      this.dpr = 1;
      this.width = 840;
      this.height = 580;
    }

    resize() {
      const parent = this.canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      this.width = Math.max(320, Math.floor(rect.width));
      this.height = Math.max(280, Math.floor(rect.height));
      this.dpr = Math.min(2, global.devicePixelRatio || 1);

      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // Compute responsive tabletop board geometry
      const padX = Math.max(18, this.width * 0.045);
      const padY = Math.max(14, this.height * 0.04);
      const availW = this.width - padX * 2;
      const availH = this.height - padY * 2;

      const aspect = 1.38;
      let boardW = availW;
      let boardH = boardW / aspect;
      if (boardH > availH) {
        boardH = availH;
        boardW = boardH * aspect;
      }

      const boardX = (this.width - boardW) * 0.5;
      const boardY = (this.height - boardH) * 0.5;

      const holeCenters = [];
      const holeRx = Math.min(boardW * 0.118, boardH * 0.16);
      const holeRy = holeRx * 0.45;

      const colFrac = [0.22, 0.5, 0.78];
      const rowFrac = [0.28, 0.555, 0.825];

      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          holeCenters.push({
            x: boardX + boardW * colFrac[c],
            y: boardY + boardH * rowFrac[r],
          });
        }
      }

      this.engine.layout = {
        width: this.width,
        height: this.height,
        boardX,
        boardY,
        boardW,
        boardH,
        holeCenters,
        holeRx,
        holeRy,
      };
    }

    render() {
      const ctx = this.ctx;
      const eng = this.engine;
      const { width, height } = this;

      ctx.clearRect(0, 0, width, height);

      ctx.save();
      ctx.translate(eng.shakeX, eng.shakeY);

      // 1. Ambient rising forge embers behind table
      this.drawEmbers(ctx, eng.fx.embers);

      // 2. Handcrafted walnut & brass arcade tabletop
      this.drawTabletop(ctx, eng);

      // 3. Twin mole active link beams (behind upper rows or across holes)
      this.drawTwinTethers(ctx, eng);

      // 4. Draw rows back-to-front for natural depth overlap
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const idx = r * 3 + c;
          this.drawBurrowAndMole(ctx, eng, idx);
        }
      }

      // 5. Shockwave rings, lightning bolts, particles, flying helmets/coins
      this.drawFX(ctx, eng.fx);

      // 6. Bullet-time / Stun / Fever screen-space accents
      this.drawAtmosphereOverlays(ctx, eng);

      // 7. Custom Hammer cursor on top
      if (eng.state === 'playing' || eng.pointer.inside) {
        this.drawHammer(ctx, eng);
      }

      ctx.restore();
    }

    drawEmbers(ctx, embers) {
      for (const e of embers) {
        const a = Math.max(0, Math.min(1, e.life / e.maxLife));
        ctx.save();
        ctx.globalAlpha = a * 0.7;
        ctx.fillStyle = e.color;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    drawTabletop(ctx, eng) {
      const { boardX, boardY, boardW, boardH } = eng.layout;
      const fever = eng.feverActive;
      const isBoss = Boolean(eng.boss && !eng.boss.defeated && eng.state === 'playing');
      const t = eng.elapsed;
      const beat = BF.sound.getBeatPulse ? BF.sound.getBeatPulse() : 0;

      // Outer drop shadow (pulses on the beat!)
      ctx.save();
      ctx.shadowColor = fever
        ? `rgba(250, 204, 21, ${0.32 + beat * 0.34})`
        : isBoss
          ? `rgba(244, 63, 94, ${0.24 + beat * 0.28})`
          : `rgba(245, 158, 11, ${0.06 + beat * 0.22})`;
      ctx.shadowBlur = (fever ? 42 : 30) + beat * 18;
      ctx.shadowOffsetY = 12;

      // Walnut wooden outer frame
      const frameGrad = ctx.createLinearGradient(boardX, boardY, boardX, boardY + boardH);
      frameGrad.addColorStop(0, fever ? '#5c3416' : '#42291d');
      frameGrad.addColorStop(0.5, fever ? '#3e210e' : '#2c1b13');
      frameGrad.addColorStop(1, '#1b110c');
      roundRectPath(ctx, boardX, boardY, boardW, boardH, 28);
      ctx.fillStyle = frameGrad;
      ctx.fill();
      ctx.restore();

      // Brass rim outline (breathes tightly with the kick drum!)
      roundRectPath(ctx, boardX + 1.5, boardY + 1.5, boardW - 3, boardH - 3, 27);
      ctx.lineWidth = (fever ? 3.2 : 2) + beat * 1.4;
      ctx.strokeStyle = fever
        ? `rgba(253, 224, 71, ${0.72 + beat * 0.28})`
        : isBoss
          ? `rgba(251, 113, 133, ${0.5 + beat * 0.42})`
          : `rgba(245, 185, 92, ${0.42 + beat * 0.34})`;
      ctx.stroke();

      // Recessed forged arena deck
      const inset = 15;
      const ix = boardX + inset;
      const iy = boardY + inset;
      const iw = boardW - inset * 2;
      const ih = boardH - inset * 2;

      const deckGrad = ctx.createRadialGradient(
        ix + iw * 0.5,
        iy + ih * 0.42,
        iw * 0.08,
        ix + iw * 0.5,
        iy + ih * 0.5,
        iw * 0.72
      );
      if (fever) {
        deckGrad.addColorStop(0, '#3e2613');
        deckGrad.addColorStop(0.6, '#26170d');
        deckGrad.addColorStop(1, '#170e09');
      } else {
        deckGrad.addColorStop(0, '#2c2019');
        deckGrad.addColorStop(0.65, '#1f1612');
        deckGrad.addColorStop(1, '#140e0b');
      }

      roundRectPath(ctx, ix, iy, iw, ih, 18);
      ctx.fillStyle = deckGrad;
      ctx.fill();

      // Subtle engraved workshop grid lines
      ctx.save();
      roundRectPath(ctx, ix, iy, iw, ih, 18);
      ctx.clip();
      ctx.strokeStyle = fever ? 'rgba(250, 204, 21, 0.09)' : 'rgba(245, 185, 92, 0.05)';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 5; i++) {
        const lx = ix + (iw * i) / 6;
        ctx.beginPath();
        ctx.moveTo(lx, iy);
        ctx.lineTo(lx, iy + ih);
        ctx.stroke();
      }
      for (let j = 1; j <= 4; j++) {
        const ly = iy + (ih * j) / 5;
        ctx.beginPath();
        ctx.moveTo(ix, ly);
        ctx.lineTo(ix + iw, ly);
        ctx.stroke();
      }

      // Subtle top highlight sheen on deck
      const sheen = ctx.createLinearGradient(ix, iy, ix, iy + ih * 0.25);
      sheen.addColorStop(0, 'rgba(255, 232, 185, 0.07)');
      sheen.addColorStop(1, 'rgba(255, 232, 185, 0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(ix, iy, iw, ih * 0.25);
      ctx.restore();

      // Inner bevel stroke
      roundRectPath(ctx, ix, iy, iw, ih, 18);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.stroke();

      // Four brass corner rivets
      const corners = [
        [boardX + 12, boardY + 12],
        [boardX + boardW - 12, boardY + 12],
        [boardX + 12, boardY + boardH - 12],
        [boardX + boardW - 12, boardY + boardH - 12],
      ];
      for (const [rx, ry] of corners) {
        const rg = ctx.createRadialGradient(rx - 1.5, ry - 1.5, 1, rx, ry, 5.5);
        rg.addColorStop(0, '#fef08a');
        rg.addColorStop(0.55, '#d97706');
        rg.addColorStop(1, '#78350f');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(rx, ry, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    drawTwinTethers(ctx, eng) {
      const drawn = new Set();
      for (const h of eng.holes) {
        const m = h.mole;
        if (!m || m.type !== 'twin' || !m.isTargetable() || m.partnerHole < 0) continue;
        if (drawn.has(m.linkId)) continue;
        const pHole = eng.holes[m.partnerHole];
        if (!pHole || !pHole.mole || !pHole.mole.isTargetable()) continue;
        drawn.add(m.linkId);

        const a = eng.layout.holeCenters[h.index];
        const b = eng.layout.holeCenters[pHole.index];
        if (!a || !b) continue;

        ctx.save();
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
        ctx.lineWidth = 4;
        ctx.shadowColor = '#c084fc';
        ctx.shadowBlur = 14;
        ctx.setLineDash([10, 7]);
        ctx.lineDashOffset = -eng.elapsed * 42;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y - 24);
        ctx.lineTo(b.x, b.y - 24);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawBurrowAndMole(ctx, eng, idx) {
      const hole = eng.holes[idx];
      const pos = eng.layout.holeCenters[idx];
      if (!pos) return;

      const rx = eng.layout.holeRx;
      const ry = eng.layout.holeRy;
      const t = eng.elapsed;
      const hovered = eng.hoverHole === idx && eng.state === 'playing';
      const tremX = hole.tremor > 0 ? Math.sin(t * 70) * hole.tremor * 14 : 0;
      const cx = pos.x + tremX;
      const cy = pos.y;

      const enchant = hole.enchant ? BF.HOLE_ENCHANTS[hole.enchant] : null;

      // 1. Enchantment glow halo or hover highlight
      if (enchant || hovered || hole.flash > 0) {
        ctx.save();
        const glowColor = hole.flash > 0
          ? hole.flashColor
          : enchant
            ? enchant.color
            : eng.slamPips >= 1
              ? 'rgba(251, 191, 36, 0.65)'
              : 'rgba(255, 232, 185, 0.35)';
        ctx.strokeStyle = glowColor;
        ctx.lineWidth = hole.flash > 0 ? 4.5 : enchant ? 3 : 2;
        ctx.globalAlpha = hole.flash > 0 ? Math.min(1, hole.flash * 4) : enchant ? 0.65 + Math.sin(t * 4 + idx) * 0.2 : 0.55;
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = enchant || hole.flash > 0 ? 18 : 10;
        ctx.beginPath();
        ctx.ellipse(cx, cy + 2, rx * 1.13, ry * 1.24, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Outer stone/brass rim mound
      const rimGrad = ctx.createLinearGradient(cx, cy - ry * 1.2, cx, cy + ry * 1.25);
      rimGrad.addColorStop(0, enchant ? '#3a2c26' : '#3a2920');
      rimGrad.addColorStop(0.55, '#251914');
      rimGrad.addColorStop(1, '#120b09');
      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 3, rx * 1.07, ry * 1.14, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = enchant ? enchant.color : 'rgba(245, 185, 92, 0.28)';
      ctx.lineWidth = enchant ? 2 : 1.4;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 3, rx * 1.07, ry * 1.14, 0, 0, Math.PI * 2);
      ctx.stroke();

      // 3. Dark interior burrow pit
      const pitGrad = ctx.createRadialGradient(cx, cy + ry * 0.2, rx * 0.1, cx, cy, rx);
      pitGrad.addColorStop(0, '#070403');
      pitGrad.addColorStop(0.75, '#0e0806');
      pitGrad.addColorStop(1, '#1c120d');
      ctx.fillStyle = pitGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 0.94, ry * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();

      // 4. Mole emerging from burrow (clipped cleanly at bottom lip!)
      if (hole.mole && hole.mole.pop > 0.01) {
        ctx.save();
        // Clip path: open sky above the burrow, exact lower ellipse curve at bottom
        ctx.beginPath();
        ctx.moveTo(cx - rx * 1.4, cy - rx * 2.6);
        ctx.lineTo(cx + rx * 1.4, cy - rx * 2.6);
        ctx.lineTo(cx + rx * 1.4, cy);
        ctx.ellipse(cx, cy, rx * 0.94, ry * 0.92, 0, 0, Math.PI, false);
        ctx.lineTo(cx - rx * 1.4, cy);
        ctx.closePath();
        ctx.clip();

        this.drawMoleCharacter(ctx, hole.mole, cx, cy, rx, ry, t);
        ctx.restore();
      }

      // 5. Front lip rim overlap + paws if mole is up
      ctx.save();
      ctx.strokeStyle = enchant ? enchant.color : 'rgba(245, 185, 92, 0.36)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2, rx * 0.96, ry * 0.94, 0, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();
      ctx.restore();

      // Draw mole's tiny paws gripping the front edge when up!
      if (hole.mole && hole.mole.pop > 0.45 && hole.mole.state !== 'bonked') {
        this.drawMolePaws(ctx, hole.mole, cx, cy + ry * 0.72, rx * 0.52);
      }

      // 6. Snap-Crit golden timing halo (drawn cleanly above clip!)
      if (hole.mole && hole.mole.isSnapWindow() && !hole.mole.hazard) {
        const sp = hole.mole.snapProgress();
        const ringR = rx * (0.76 + sp * 0.48);
        ctx.save();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3.2;
        ctx.globalAlpha = 0.55 + sp * 0.45;
        ctx.shadowColor = '#facc15';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(cx, cy - rx * 0.48, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Synchro Lit target halo for Twin Mole partner!
      if (hole.mole && hole.mole.synchroLit && hole.mole.isTargetable()) {
        ctx.save();
        const pulse = 1 + Math.sin(t * 18) * 0.08;
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 4;
        ctx.shadowColor = '#d946ef';
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.arc(cx, cy - rx * 0.48, rx * 0.88 * pulse, 0, Math.PI * 2);
        ctx.stroke();

        ctx.font = '800 12px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fae8ff';
        ctx.fillText('SYNC ×3!', cx, cy - rx * 1.46);
        ctx.restore();
      }

      // Danger pulsing ring for Spiky Hazard
      if (hole.mole && hole.mole.hazard && hole.mole.isTargetable()) {
        ctx.save();
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2.6;
        ctx.globalAlpha = 0.55 + Math.sin(t * 14) * 0.35;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.ellipse(cx, cy + 3, rx * 1.18, ry * 1.28, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 7. Hole Enchantment Badge & Subtle Key Hint below burrow
      ctx.save();
      const labelY = cy + ry * 1.52;
      if (enchant) {
        ctx.font = '800 11px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = enchant.color;
        ctx.fillText(`${enchant.icon} ${enchant.short}`, cx, labelY);
      } else {
        ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(187, 166, 142, 0.36)';
        ctx.fillText(BF.HOLE_KEY_LABELS[idx], cx, labelY);
      }
      ctx.restore();
    }

    drawMolePaws(ctx, mole, cx, y, span) {
      const furColors = {
        normal: '#9a5828',
        iron: '#64748b',
        volt: '#1d4ed8',
        ember: '#9a3412',
        spiky: '#881337',
        chrono: '#115e59',
        gold: '#ca8a04',
        twin: '#6b21a8',
        boss_core: '#9f1239',
      };
      ctx.save();
      ctx.fillStyle = furColors[mole.type] || '#9a5828';
      ctx.strokeStyle = '#1c1008';
      ctx.lineWidth = 1.6;
      [-span, span].forEach((ox) => {
        ctx.beginPath();
        ctx.ellipse(cx + ox, y, 10, 6.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      ctx.restore();
    }

    drawMoleCharacter(ctx, mole, cx, cy, rx, ry, t) {
      const bodyW = rx * 0.72;
      const bodyH = rx * 1.15;
      const riseOffset = (1 - mole.pop) * (bodyH * 1.12);
      const baseY = cy + ry * 0.85 + riseOffset;

      ctx.save();
      ctx.translate(cx, baseY);
      ctx.scale(mole.squashX, mole.squashY);

      const palettes = {
        normal: { top: '#c97b3e', mid: '#924c21', dark: '#5e2e12', belly: '#f2cba0' },
        iron: { top: '#94a3b8', mid: '#64748b', dark: '#334155', belly: '#cbd5e1' },
        volt: { top: '#38bdf8', mid: '#1d4ed8', dark: '#1e3a8a', belly: '#bae6fd' },
        ember: { top: '#fb923c', mid: '#c2410c', dark: '#7c2d12', belly: '#fed7aa' },
        spiky: { top: '#fb7185', mid: '#be123c', dark: '#6b0f27', belly: '#fda4af' },
        chrono: { top: '#2dd4bf', mid: '#0f766e', dark: '#134e4a', belly: '#ccfbf1' },
        gold: { top: '#fef08a', mid: '#eab308', dark: '#a16207', belly: '#fef9c3' },
        twin: { top: '#d8b4fe', mid: '#9333ea', dark: '#581c87', belly: '#f3e8ff' },
        boss_core: { top: '#f43f5e', mid: '#881337', dark: '#3b0716', belly: '#fde047' },
      };
      const pal = palettes[mole.type] || palettes.normal;

      // Spiky outer hazard spines drawn behind body
      if (mole.type === 'spiky') {
        ctx.save();
        ctx.fillStyle = '#ffe4e6';
        ctx.strokeStyle = '#9f1239';
        ctx.lineWidth = 1.8;
        const spikeCount = 9;
        for (let i = 0; i < spikeCount; i++) {
          const ang = Math.PI + (Math.PI * i) / (spikeCount - 1);
          const bx = Math.cos(ang) * bodyW * 0.88;
          const by = -bodyH * 0.56 + Math.sin(ang) * bodyH * 0.44;
          const tx = Math.cos(ang) * (bodyW * 1.24);
          const ty = -bodyH * 0.56 + Math.sin(ang) * (bodyH * 0.68);
          ctx.beginPath();
          ctx.moveTo(bx - Math.sin(ang) * 7, by + Math.cos(ang) * 7);
          ctx.lineTo(tx, ty);
          ctx.lineTo(bx + Math.sin(ang) * 7, by - Math.cos(ang) * 7);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Main rounded mole silhouette
      const bodyGrad = ctx.createRadialGradient(-bodyW * 0.28, -bodyH * 0.72, bodyW * 0.1, 0, -bodyH * 0.45, bodyH);
      bodyGrad.addColorStop(0, mole.hitFlash > 0 ? '#ffffff' : pal.top);
      bodyGrad.addColorStop(0.55, mole.hitFlash > 0 ? '#fef08a' : pal.mid);
      bodyGrad.addColorStop(1, pal.dark);

      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#1b100a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-bodyW, 0);
      ctx.lineTo(-bodyW * 0.94, -bodyH * 0.55);
      ctx.bezierCurveTo(-bodyW * 0.92, -bodyH * 1.08, bodyW * 0.92, -bodyH * 1.08, bodyW * 0.94, -bodyH * 0.55);
      ctx.lineTo(bodyW, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cute round ears (except Boss Core)
      if (mole.type !== 'boss_core') {
        [-1, 1].forEach((side) => {
          ctx.fillStyle = pal.mid;
          ctx.beginPath();
          ctx.arc(side * bodyW * 0.72, -bodyH * 0.84, bodyW * 0.22, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = pal.belly;
          ctx.beginPath();
          ctx.arc(side * bodyW * 0.72, -bodyH * 0.84, bodyW * 0.11, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      // Belly patch
      ctx.fillStyle = pal.belly;
      ctx.globalAlpha = 0.82;
      ctx.beginPath();
      ctx.ellipse(0, -bodyH * 0.22, bodyW * 0.52, bodyH * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Facial expressions (Eyes, Snout, Bucktooth)
      const eyeY = -bodyH * 0.62;
      const eyeX = bodyW * 0.34;

      if (mole.state === 'bonked') {
        // Comic >< / dizzy spiral bonked eyes!
        ctx.strokeStyle = '#1a0f0a';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        [-1, 1].forEach((s) => {
          const ex = s * eyeX;
          ctx.beginPath();
          ctx.moveTo(ex - 7, eyeY - 5);
          ctx.lineTo(ex + 7, eyeY + 5);
          ctx.moveTo(ex + 7, eyeY - 5);
          ctx.lineTo(ex - 7, eyeY + 5);
          ctx.stroke();
        });
        // Spinning dizzy halo stars
        for (let k = 0; k < 3; k++) {
          const a = mole.dizzyAngle + (Math.PI * 2 * k) / 3;
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * bodyW * 0.62, -bodyH * 1.05 + Math.sin(a) * 8, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (mole.type === 'boss_core') {
        // Boss glowing molten core eye
        const coreGrad = ctx.createRadialGradient(0, eyeY + 4, 3, 0, eyeY + 4, bodyW * 0.44);
        coreGrad.addColorStop(0, '#ffffff');
        coreGrad.addColorStop(0.4, '#fde047');
        coreGrad.addColorStop(0.85, '#f97316');
        coreGrad.addColorStop(1, '#7f1d1d');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(0, eyeY + 4, bodyW * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Spinning steel drill horn on top of Boss!
        ctx.fillStyle = '#e2e8f0';
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-bodyW * 0.42, -bodyH * 0.92);
        ctx.lineTo(0, -bodyH * 1.52);
        ctx.lineTo(bodyW * 0.42, -bodyH * 0.92);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // Expressive bright eyes
        [-1, 1].forEach((s) => {
          const ex = s * eyeX;
          ctx.fillStyle = '#180d07';
          ctx.beginPath();
          ctx.ellipse(ex, eyeY, 6.2, 7.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(ex - 2, eyeY - 2.3, 2.3, 0, Math.PI * 2);
          ctx.fill();
        });

        // Angry brows for spiky or iron
        if (mole.type === 'spiky' || mole.type === 'iron') {
          ctx.strokeStyle = '#180d07';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(-eyeX - 7, eyeY - 10);
          ctx.lineTo(-eyeX + 6, eyeY - 6);
          ctx.moveTo(eyeX + 7, eyeY - 10);
          ctx.lineTo(eyeX - 6, eyeY - 6);
          ctx.stroke();
        }
      }

      // Snout & cute bucktooth (non-boss)
      if (mole.type !== 'boss_core') {
        ctx.fillStyle = '#f8d3b4';
        ctx.beginPath();
        ctx.ellipse(0, -bodyH * 0.44, bodyW * 0.34, bodyH * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();

        // Nose
        ctx.fillStyle = mole.type === 'spiky' ? '#4c0519' : '#e11d48';
        ctx.beginPath();
        ctx.ellipse(0, -bodyH * 0.5, 7, 4.8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Bucktooth
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#1b100a';
        ctx.lineWidth = 1.2;
        roundRectPath(ctx, -5, -bodyH * 0.4, 10, 7.5, 2.5);
        ctx.fill();
        ctx.stroke();
      }

      // === Archetype-specific Headgear & Visual Signifiers ===

      // Ironclad Helmet (when hp > 1)
      if (mole.type === 'iron' && mole.hp > 1) {
        const helmGrad = ctx.createLinearGradient(-bodyW, -bodyH * 1.15, bodyW, -bodyH * 0.72);
        helmGrad.addColorStop(0, '#e2e8f0');
        helmGrad.addColorStop(0.5, '#94a3b8');
        helmGrad.addColorStop(1, '#475569');
        ctx.fillStyle = helmGrad;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, -bodyH * 0.74, bodyW * 0.92, Math.PI, 0);
        ctx.lineTo(bodyW * 1.04, -bodyH * 0.72);
        ctx.lineTo(-bodyW * 1.04, -bodyH * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Headlamp on helmet
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(0, -bodyH * 0.94, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Volt Goggles + Twin Tesla Antennae
      if (mole.type === 'volt') {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.4;
        [-1, 1].forEach((s) => {
          ctx.beginPath();
          ctx.moveTo(s * bodyW * 0.35, -bodyH * 0.94);
          ctx.lineTo(s * bodyW * 0.56, -bodyH * 1.26);
          ctx.stroke();
          ctx.fillStyle = '#7dd3fc';
          ctx.beginPath();
          ctx.arc(s * bodyW * 0.56, -bodyH * 1.26, 5.5, 0, Math.PI * 2);
          ctx.fill();
        });
        // Mini crackling arc between antennae
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-bodyW * 0.56, -bodyH * 1.26);
        ctx.lineTo(0, -bodyH * 1.26 + Math.sin(t * 45) * 6);
        ctx.lineTo(bodyW * 0.56, -bodyH * 1.26);
        ctx.stroke();
      }

      // Ember Molten Bomb + Sparking Fuse!
      if (mole.type === 'ember') {
        ctx.fillStyle = '#292524';
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, -bodyH * 1.08, bodyW * 0.38, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Glowing ember core on bomb
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(0, -bodyH * 1.08, bodyW * 0.16, 0, Math.PI * 2);
        ctx.fill();
        // Fuse spark
        const spR = 5 + Math.sin(t * 32) * 2.5;
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(bodyW * 0.28, -bodyH * 1.38, spR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Chrono Brass Monocle & Pocket Watch
      if (mole.type === 'chrono') {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(eyeX, eyeY, 10.5, 0, Math.PI * 2);
        ctx.stroke();
        // Clock dial on forehead
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(0, -bodyH * 0.98, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(0, -bodyH * 0.98);
        ctx.lineTo(Math.cos(t * 8) * 7, -bodyH * 0.98 + Math.sin(t * 8) * 7);
        ctx.stroke();
      }

      // Gold King Crown & Sparkles
      if (mole.type === 'gold') {
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-bodyW * 0.48, -bodyH * 0.94);
        ctx.lineTo(-bodyW * 0.52, -bodyH * 1.3);
        ctx.lineTo(-bodyW * 0.2, -bodyH * 1.12);
        ctx.lineTo(0, -bodyH * 1.38);
        ctx.lineTo(bodyW * 0.2, -bodyH * 1.12);
        ctx.lineTo(bodyW * 0.52, -bodyH * 1.3);
        ctx.lineTo(bodyW * 0.48, -bodyH * 0.94);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Twin Violet Crystal
      if (mole.type === 'twin') {
        ctx.fillStyle = mole.synchroLit ? '#fef08a' : '#e879f9';
        ctx.strokeStyle = '#581c87';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(0, -bodyH * 1.24);
        ctx.lineTo(10, -bodyH * 1.0);
        ctx.lineTo(0, -bodyH * 0.8);
        ctx.lineTo(-10, -bodyH * 1.0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    }

    drawFX(ctx, fx) {
      // Shockwave rings
      for (const r of fx.rings) {
        const a = Math.max(0, r.life / r.maxLife);
        ctx.save();
        ctx.globalAlpha = a * 0.9;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = r.lineWidth * a;
        ctx.shadowColor = r.color;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Lightning bolts
      for (const b of fx.bolts) {
        const a = Math.max(0, b.life / b.maxLife);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 18;
        ctx.beginPath();
        b.pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      // Sparks & dust particles
      for (const p of fx.particles) {
        const a = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        if (p.streak) {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size * 0.85;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.6 + (1 - a) * 0.6), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Flying props (Helmets, Coins, Stars)
      for (const pr of fx.props) {
        const a = Math.max(0, Math.min(1, pr.life / (pr.maxLife * 0.35)));
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(pr.x, pr.y);
        ctx.rotate(pr.rot);

        if (pr.kind === 'helmet') {
          ctx.fillStyle = '#cbd5e1';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 17, Math.PI, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (pr.kind === 'coin') {
          ctx.fillStyle = '#facc15';
          ctx.strokeStyle = '#92400e';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(0, 0, 8, 8 * Math.abs(Math.cos(pr.rot * 1.4)) + 2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (pr.kind === 'star') {
          ctx.fillStyle = pr.color || '#fde047';
          ctx.beginPath();
          for (let i = 0; i < 5; i++) {
            const ang = (Math.PI * 2 * i) / 5 - Math.PI / 2;
            const ang2 = ang + Math.PI / 5;
            if (i === 0) ctx.moveTo(Math.cos(ang) * 8, Math.sin(ang) * 8);
            else ctx.lineTo(Math.cos(ang) * 8, Math.sin(ang) * 8);
            ctx.lineTo(Math.cos(ang2) * 3.6, Math.sin(ang2) * 3.6);
          }
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // Floating Score & Callout Texts
      for (const tx of fx.texts) {
        const a = Math.max(0, Math.min(1, tx.life / (tx.maxLife * 0.45)));
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(tx.x, tx.y);
        ctx.scale(tx.scale, tx.scale);
        ctx.font = `900 ${tx.size}px "PingFang SC", "SF Pro Display", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 5;
        ctx.strokeStyle = tx.stroke;
        ctx.lineJoin = 'round';
        ctx.strokeText(tx.text, 0, 0);
        ctx.fillStyle = tx.color;
        ctx.fillText(tx.text, 0, 0);
        ctx.restore();
      }
    }

    drawAtmosphereOverlays(ctx, eng) {
      const { width, height } = this;

      if (eng.slowMoTimer > 0) {
        const a = Math.min(0.28, eng.slowMoTimer * 0.2);
        const grad = ctx.createRadialGradient(width / 2, height / 2, width * 0.25, width / 2, height / 2, width * 0.65);
        grad.addColorStop(0, 'rgba(45, 212, 191, 0)');
        grad.addColorStop(1, `rgba(45, 212, 191, ${a})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      if (eng.stunTimer > 0) {
        ctx.fillStyle = `rgba(244, 63, 94, ${eng.stunTimer * 0.45})`;
        ctx.fillRect(0, 0, width, height);
      }
    }

    drawHammer(ctx, eng) {
      const { x, y } = eng.pointer;
      const anim = eng.hammerAnim;
      const hammer = BF.HAMMERS[eng.hammerId] || BF.HAMMERS.resonance;

      // Swing angle: rests poised up-right (+0.38 rad), slams down to -1.18 rad!
      const swingCurve = anim.swing > 0 ? Math.sin(anim.swing * Math.PI * 0.92) : 0;
      const baseAngle = 0.34 + anim.tilt - swingCurve * (anim.heavy ? 1.62 : 1.38);
      const scale = anim.heavy && anim.swing > 0 ? 1.24 : 1.0;

      ctx.save();
      ctx.translate(x + 26, y + 26);

      // Motion smear arc during active swing
      if (anim.smear > 0.05) {
        ctx.save();
        ctx.globalAlpha = anim.smear * 0.42;
        ctx.strokeStyle = anim.heavy ? '#38bdf8' : hammer.accent;
        ctx.lineWidth = anim.heavy ? 24 : 15;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-8, -8, 52, -2.2, -0.5);
        ctx.stroke();
        ctx.restore();
      }

      ctx.rotate(baseAngle);
      ctx.scale(scale, scale);

      // Stun wobble
      if (eng.stunTimer > 0) {
        ctx.rotate(Math.sin(eng.elapsed * 55) * 0.25);
      }

      // Shadow
      ctx.shadowColor = anim.heavy && anim.swing > 0 ? 'rgba(56, 189, 248, 0.7)' : 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = anim.heavy && anim.swing > 0 ? 20 : 12;
      ctx.shadowOffsetY = 6;

      // Wooden handle
      const handleGrad = ctx.createLinearGradient(-5, -48, 5, 22);
      handleGrad.addColorStop(0, '#92400e');
      handleGrad.addColorStop(0.5, '#b45309');
      handleGrad.addColorStop(1, '#451a03');
      ctx.fillStyle = handleGrad;
      ctx.strokeStyle = '#1c1008';
      ctx.lineWidth = 2.2;
      roundRectPath(ctx, -6, -46, 12, 66, 5);
      ctx.fill();
      ctx.stroke();

      // Grip wrapping
      ctx.fillStyle = '#291a14';
      roundRectPath(ctx, -7, -2, 14, 18, 4);
      ctx.fill();

      // Mallet Head (customized per Hammer class!)
      const headGrad = ctx.createLinearGradient(-34, -76, 34, -38);
      if (eng.hammerId === 'thunder') {
        headGrad.addColorStop(0, '#e0f2fe');
        headGrad.addColorStop(0.45, '#38bdf8');
        headGrad.addColorStop(1, '#1e3a8a');
      } else if (eng.hammerId === 'gilded') {
        headGrad.addColorStop(0, '#fef9c3');
        headGrad.addColorStop(0.45, '#facc15');
        headGrad.addColorStop(1, '#a16207');
      } else {
        headGrad.addColorStop(0, '#fde68a');
        headGrad.addColorStop(0.45, '#ea580c');
        headGrad.addColorStop(1, '#7c2d12');
      }

      ctx.fillStyle = headGrad;
      ctx.strokeStyle = '#140c08';
      ctx.lineWidth = 2.6;
      roundRectPath(ctx, -32, -74, 64, 34, 10);
      ctx.fill();
      ctx.stroke();

      // Brass/Neon Resonance Bands on Mallet Head
      ctx.fillStyle = eng.feverActive ? '#fef08a' : hammer.accent;
      ctx.fillRect(-20, -72, 6, 30);
      ctx.fillRect(14, -72, 6, 30);

      // Center Emblem on head
      ctx.fillStyle = eng.slamPips >= 1 ? '#38bdf8' : '#292524';
      ctx.beginPath();
      ctx.arc(0, -57, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.restore();
    }
  }

  BF.GameRenderer = GameRenderer;
})(window);
