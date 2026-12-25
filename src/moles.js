(function (global) {
  'use strict';
  const BF = (global.BonkForge = global.BonkForge || {});

  let nextMoleUid = 1;

  class Mole {
    constructor(type, holeIndex, opts = {}) {
      const def = BF.MOLE_TYPES[type] || BF.MOLE_TYPES.normal;
      this.uid = nextMoleUid++;
      this.type = type;
      this.holeIndex = holeIndex;
      this.def = def;

      this.maxHp = opts.hpOverride || def.hp;
      this.hp = this.maxHp;
      this.armorBroken = false;
      this.hazard = Boolean(def.hazard);

      this.state = 'rising'; // 'rising' | 'up' | 'bonked' | 'retreating' | 'gone'
      this.age = 0;
      this.upTime = 0;
      this.bonkTime = 0;
      this.stayDuration = (opts.durationScale || 1) * def.duration * (0.9 + Math.random() * 0.22);
      this.snapWindow = opts.snapWindow || 0.42;

      // Animation properties
      this.pop = 0; // 0..1.08 vertical emergence
      this.squashX = 1;
      this.squashY = 1;
      this.hitFlash = 0;
      this.wobble = Math.random() * Math.PI * 2;
      this.dizzyAngle = 0;

      // Twin link state
      this.linkId = opts.linkId || null;
      this.partnerHole = opts.partnerHole != null ? opts.partnerHole : -1;
      this.synchroLit = false;

      // Forge hole auto armor-break
      if (opts.autoBreakArmor && this.type === 'iron' && this.hp > 1) {
        this.hp = 1;
        this.armorBroken = true;
      }
    }

    isTargetable() {
      return this.state === 'rising' || this.state === 'up';
    }

    isSnapWindow() {
      if (!this.isTargetable()) return false;
      if (this.state === 'rising' && this.pop >= 0.45) return true;
      return this.state === 'up' && this.upTime <= this.snapWindow;
    }

    snapProgress() {
      if (!this.isSnapWindow()) return 0;
      if (this.state === 'rising') return 1;
      return Math.max(0, 1 - this.upTime / this.snapWindow);
    }

    triggerHitVisual(killed) {
      this.hitFlash = 0.22;
      if (killed) {
        this.state = 'bonked';
        this.bonkTime = 0;
        this.squashX = 1.48;
        this.squashY = 0.38;
      } else {
        this.squashX = 1.28;
        this.squashY = 0.68;
      }
    }

    update(dt) {
      this.age += dt;
      this.wobble += dt * 7.5;
      if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);

      // Spring recover squash toward (1, 1) unless newly bonked
      const targetSX = this.state === 'bonked' ? 1.32 : 1;
      const targetSY = this.state === 'bonked' ? 0.46 : 1;
      const k = 1 - Math.exp(-16 * dt);
      this.squashX += (targetSX - this.squashX) * k;
      this.squashY += (targetSY - this.squashY) * k;

      if (this.state === 'rising') {
        const riseDur = 0.14;
        const p = Math.min(1, this.age / riseDur);
        // Overshoot bounce curve
        this.pop = p < 0.75 ? (p / 0.75) * 1.09 : 1.09 - ((p - 0.75) / 0.25) * 0.09;
        if (p >= 1) {
          this.pop = 1;
          this.state = 'up';
          this.upTime = 0;
        }
      } else if (this.state === 'up') {
        this.upTime += dt;
        this.pop = 1 + Math.sin(this.wobble) * 0.025;
        if (this.upTime >= this.stayDuration) {
          this.state = 'retreating';
        }
      } else if (this.state === 'bonked') {
        this.bonkTime += dt;
        this.dizzyAngle += dt * 11;
        if (this.bonkTime > 0.2) {
          this.pop = Math.max(0, this.pop - dt * 5.2);
          if (this.pop <= 0.01) this.state = 'gone';
        }
      } else if (this.state === 'retreating') {
        this.pop = Math.max(0, this.pop - dt * 5.6);
        if (this.pop <= 0.01) this.state = 'gone';
      }
    }
  }

  BF.Mole = Mole;
})(window);
