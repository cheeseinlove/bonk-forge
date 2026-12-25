(function (global) {
  'use strict';
  const BF = (global.BonkForge = global.BonkForge || {});

  const STORAGE_KEY = 'bonk_forge_records_v1';

  class GameEngine {
    constructor() {
      this.state = 'title'; // 'title' | 'playing' | 'forge' | 'paused' | 'result'
      this.mode = 'roguelite'; // 'roguelite' | 'zen'
      this.hammerId = 'resonance';
      this.zenSpeed = 'normal'; // 'normal' | 'turbo'

      this.fx = new BF.FXManager();
      this.holes = [];
      this.initHoles();

      // Hammer visual & cursor tracking
      this.pointer = { x: 420, y: 300, vx: 0, vy: 0, inside: false };
      this.hammerAnim = {
        swing: 0, // 0..1 swing intensity
        heavy: false,
        tilt: 0,
        lastX: 420,
        smear: 0,
      };
      this.hoverHole = -1;

      // Juice & feel timers
      this.hitstop = 0;
      this.shake = 0;
      this.shakeX = 0;
      this.shakeY = 0;
      this.slowMoTimer = 0;
      this.stunTimer = 0;
      this.elapsed = 0;

      // Delayed tasks (e.g. Echo Mallet follow-up, domino explosions)
      this.scheduled = [];

      // Run state
      this.waveNum = 1;
      this.waveConfig = BF.getWaveConfig(1);
      this.waveTimeLeft = 32;
      this.waveScore = 0;
      this.totalScore = 0;
      this.gold = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.comboShields = 0;
      this.hitsTotal = 0;
      this.hitsWave = 0;
      this.snapsTotal = 0;
      this.chainsTotal = 0;
      this.hitsSinceThunder = 0;
      this.hitsSinceSiphon = 0;

      // Fever & Slam
      this.fever = 0; // 0..100
      this.feverActive = false;
      this.feverTimer = 0;
      this.feverMaxDur = 7.5;
      this.feverBeatAccum = 0;
      this.feverZapAccum = 0;
      this.feverStep = 0;

      this.maxPips = 3;
      this.slamPips = 3; // float 0..maxPips

      // Relics & stats
      this.relics = []; // [{ id, triggers }]
      this.relicSet = new Set();

      // Boss state
      this.boss = null;
      this.bossCoreTimer = 0;

      // Spawn director
      this.spawnTimer = 0.5;
      this.nextLinkId = 1;
      this.waveEnding = false;
      this.waveEndDelay = 0;
      this.bannerTimer = 0;

      // Board geometry cache (filled by renderer)
      this.layout = {
        width: 840,
        height: 580,
        boardX: 60,
        boardY: 30,
        boardW: 720,
        boardH: 520,
        holeCenters: [],
        holeRx: 68,
        holeRy: 32,
      };

      this.records = this.loadRecords();
      this.onUIEvent = null; // callback wired by ui.js
    }

    initHoles() {
      this.holes = [];
      for (let i = 0; i < BF.HOLE_COUNT; i++) {
        this.holes.push({
          index: i,
          row: Math.floor(i / 3),
          col: i % 3,
          mole: null,
          enchant: null,
          cooldown: 0,
          flash: 0,
          flashColor: '#fde047',
          tremor: 0,
        });
      }
    }

    loadRecords() {
      try {
        const raw = global.localStorage.getItem(STORAGE_KEY);
        if (raw) return JSON.parse(raw);
      } catch (_) {}
      return { bestScore: 0, bestWave: 0, bestCombo: 0, totalBonks: 0, wins: 0 };
    }

    saveRecords() {
      try {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records));
      } catch (_) {}
    }

    hasRelic(id) {
      return this.relicSet.has(id);
    }

    recordRelicTrigger(id) {
      const r = this.relics.find((item) => item.id === id);
      if (r) r.triggers += 1;
    }

    addRelic(id) {
      if (this.relicSet.has(id)) return;
      this.relicSet.add(id);
      this.relics.push({ id, triggers: 0 });
      if (id === 'siphon_forge') {
        this.maxPips = Math.min(6, this.maxPips + 1);
        this.slamPips = Math.min(this.maxPips, this.slamPips + 1);
      }
      if (id === 'combo_shield') {
        this.comboShields += 2;
      }
      this.emit('relicsChanged');
    }

    enchantHole(holeIndex, enchantType) {
      const hole = this.holes[holeIndex];
      const def = BF.HOLE_ENCHANTS[enchantType];
      if (!hole || !def) return false;
      if (hole.enchant === enchantType) return false;
      if (this.gold < def.cost) return false;
      this.gold -= def.cost;
      hole.enchant = enchantType;
      BF.sound.relicForge();
      this.emit('hudUpdate');
      return true;
    }

    getHammerStats() {
      return (BF.HAMMERS[this.hammerId] || BF.HAMMERS.resonance).stats;
    }

    getComboTier() {
      let current = BF.COMBO_TIERS[0];
      for (const tier of BF.COMBO_TIERS) {
        if (this.combo >= tier.min) current = tier;
      }
      return current;
    }

    getScoreMultiplier() {
      let mult = this.getComboTier().mult;
      if (this.feverActive) mult *= 2.0;
      if (this.hasRelic('midas_greed')) {
        mult *= 1 + Math.floor(this.gold / 40) * 0.12;
      }
      if (this.hasRelic('anvil_overdrive')) {
        mult *= 1.45;
      }
      return mult;
    }

    emit(type, payload) {
      if (this.onUIEvent) this.onUIEvent(type, payload);
    }

    startNewRun(mode, hammerId) {
      this.mode = mode || this.mode;
      this.hammerId = hammerId || this.hammerId;
      const hs = this.getHammerStats();

      this.initHoles();
      this.fx.reset();
      this.scheduled = [];
      this.relics = [];
      this.relicSet.clear();

      this.waveNum = 1;
      this.totalScore = 0;
      this.waveScore = 0;
      this.gold = hs.startGold;
      this.combo = 0;
      this.maxCombo = 0;
      this.hitsTotal = 0;
      this.snapsTotal = 0;
      this.chainsTotal = 0;
      this.hitsSinceThunder = 0;
      this.hitsSinceSiphon = 0;

      this.fever = 0;
      this.feverActive = false;
      this.feverTimer = 0;
      this.slowMoTimer = 0;
      this.stunTimer = 0;
      this.maxPips = hs.maxPips;
      this.slamPips = hs.startPips;

      if (hs.startEnchant) {
        this.holes[hs.startEnchant.holeIndex].enchant = hs.startEnchant.type;
      }

      if (this.mode === 'zen') {
        // Zen mode starts with fun toy enchants & generous power for pure relief
        this.holes[4].enchant = 'prism';
        this.maxPips = 5;
        this.slamPips = 5;
      }

      this.startWave(1);
    }

    startWave(waveNum) {
      this.waveNum = waveNum;
      this.waveConfig = BF.getWaveConfig(waveNum);
      this.waveScore = 0;
      this.hitsWave = 0;
      this.waveTimeLeft = this.mode === 'zen' ? 9999 : this.waveConfig.duration;
      this.waveEnding = false;
      this.waveEndDelay = 0;
      this.scheduled = [];
      this.slowMoTimer = 0;
      this.stunTimer = 0;

      const hs = this.getHammerStats();
      this.comboShields = hs.comboShieldPerWave + (this.hasRelic('combo_shield') ? 2 : 0);
      this.slamPips = Math.max(this.slamPips, Math.min(this.maxPips, hs.startPips));

      for (const h of this.holes) {
        h.mole = null;
        h.cooldown = 0.25;
        h.flash = 0;
        h.tremor = 0;
      }

      if (this.mode === 'roguelite' && this.waveConfig.boss) {
        const b = this.waveConfig.boss;
        this.boss = {
          name: b.name,
          hp: b.hp,
          maxHp: b.hp,
          clearScore: b.clearScore,
          clearGold: b.clearGold,
          coreInterval: b.coreInterval,
          turretChance: b.turretChance,
          defeated: false,
        };
        this.bossCoreTimer = 1.1;
      } else {
        this.boss = null;
      }

      this.spawnTimer = 0.55;
      this.state = 'playing';

      this.emit('waveStart', {
        waveNum: this.waveNum,
        config: this.waveConfig,
        mode: this.mode,
      });
      this.emit('hudUpdate');
    }

    pause() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      this.emit('paused');
    }

    resume() {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      this.emit('resumed');
    }

    triggerZenFever() {
      if (this.mode !== 'zen' || this.state !== 'playing') return;
      this.activateFever();
    }

    setPointer(x, y, inside) {
      this.pointer.vx = x - this.pointer.x;
      this.pointer.vy = y - this.pointer.y;
      this.pointer.x = x;
      this.pointer.y = y;
      this.pointer.inside = inside;
      this.hoverHole = inside ? this.hitTestHole(x, y) : -1;
    }

    hitTestHole(x, y) {
      const { holeCenters, holeRx, holeRy } = this.layout;
      let best = -1;
      let bestDist = Infinity;
      for (let i = 0; i < holeCenters.length; i++) {
        const c = holeCenters[i];
        // Include mole body sticking out above hole center!
        const dx = (x - c.x) / (holeRx * 1.18);
        const dy = (y - (c.y - 26)) / (holeRy * 2.45);
        const d = dx * dx + dy * dy;
        if (d <= 1.05 && d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
      return best;
    }

    handleAction(holeIndex, isHeavy = false, clickX = null, clickY = null) {
      if (this.state !== 'playing' || this.waveEnding) return;
      BF.sound.ensure();

      if (this.stunTimer > 0) {
        BF.sound.miss();
        return;
      }

      // If triggered by Space without hovering a hole, smart-target best active mole or center
      if (holeIndex < 0 && isHeavy) {
        holeIndex = this.pickSmartSlamHole();
      }

      // Trigger hammer swing animation
      if (holeIndex >= 0 && this.layout.holeCenters[holeIndex]) {
        const hc = this.layout.holeCenters[holeIndex];
        if (clickX == null) {
          this.pointer.x = hc.x;
          this.pointer.y = hc.y - 18;
        }
      }
      this.hammerAnim.swing = 1.0;
      this.hammerAnim.heavy = isHeavy;
      this.hammerAnim.smear = 1.0;

      if (isHeavy) {
        this.performHeavySlam(holeIndex);
      } else {
        this.performQuickBonk(holeIndex);
      }
    }

    pickSmartSlamHole() {
      // Prioritize boss_core, iron, ember, volt, or hole with most neighbors
      let best = 4;
      let bestScore = -1;
      for (const h of this.holes) {
        let s = 0;
        if (h.mole && h.mole.isTargetable()) {
          s += h.mole.type === 'boss_core' ? 10 : h.mole.type === 'iron' ? 6 : 4;
        }
        const nbs = this.getNeighbors(h.index, this.hasRelic('seismic_core'));
        for (const ni of nbs) {
          if (this.holes[ni].mole && this.holes[ni].mole.isTargetable()) s += 2;
        }
        if (s > bestScore) {
          bestScore = s;
          best = h.index;
        }
      }
      return best;
    }

    getNeighbors(holeIndex, full3x3 = false) {
      const r = Math.floor(holeIndex / 3);
      const c = holeIndex % 3;
      const out = [];
      for (let i = 0; i < 9; i++) {
        if (i === holeIndex) continue;
        const nr = Math.floor(i / 3);
        const nc = i % 3;
        const dr = Math.abs(nr - r);
        const dc = Math.abs(nc - c);
        if (full3x3 ? dr <= 1 && dc <= 1 : dr + dc === 1) {
          out.push(i);
        }
      }
      return out;
    }

    performQuickBonk(holeIndex) {
      if (holeIndex < 0 || holeIndex >= BF.HOLE_COUNT) {
        BF.sound.miss();
        return;
      }
      const hole = this.holes[holeIndex];
      const pos = this.layout.holeCenters[holeIndex];
      hole.tremor = 0.22;

      if (!hole.mole || !hole.mole.isTargetable()) {
        // Whiff!
        BF.sound.miss();
        if (pos) {
          this.fx.spawnDust(pos.x, pos.y, 5);
          this.fx.spawnText(pos.x, pos.y - 26, '空敲', { color: '#a8917a', size: 15, life: 0.45 });
        }
        this.breakCombo('miss', pos);
        this.emit('hudUpdate');
        return;
      }

      this.strikeHole(holeIndex, {
        source: 'quick',
        damage: 1,
        depth: 0,
        visited: new Set(),
      });

      // Echo Mallet relic: 38% chance for delayed second strike!
      if (this.hasRelic('echo_mallet') && Math.random() < 0.38) {
        this.recordRelicTrigger('echo_mallet');
        this.scheduled.push({
          delay: 0.14,
          fn: () => {
            const target = this.holes[holeIndex];
            if (target.mole && target.mole.isTargetable()) {
              if (pos) {
                this.fx.spawnRing(pos.x, pos.y - 12, 62, '#c084fc', 3.5, 0.25);
                this.fx.spawnText(pos.x, pos.y - 68, '回响!', { color: '#e9d5ff', size: 16, life: 0.5 });
              }
              this.strikeHole(holeIndex, {
                source: 'echo',
                damage: 1,
                depth: 1,
                visited: new Set(),
              });
            }
          },
        });
      }
    }

    performHeavySlam(holeIndex) {
      if (this.slamPips < 1) {
        BF.sound.miss();
        const pos = holeIndex >= 0 ? this.layout.holeCenters[holeIndex] : { x: this.pointer.x, y: this.pointer.y };
        if (pos) {
          this.fx.spawnText(pos.x, pos.y - 30, '重锤充能中!', { color: '#7dd3fc', size: 15, life: 0.5 });
        }
        return;
      }

      if (holeIndex < 0) holeIndex = 4;
      this.slamPips = Math.max(0, this.slamPips - 1);

      const isSeismic = this.hasRelic('seismic_core');
      const centerPos = this.layout.holeCenters[holeIndex];
      BF.sound.heavySlam();
      this.addShake(isSeismic ? 16 : 11);
      this.hitstop = Math.max(this.hitstop, 0.045);

      if (centerPos) {
        this.fx.spawnRing(centerPos.x, centerPos.y, isSeismic ? 230 : 165, '#38bdf8', 7, 0.42);
        this.fx.spawnRing(centerPos.x, centerPos.y, isSeismic ? 140 : 95, '#fef08a', 4, 0.3);
        this.fx.spawnBurst(centerPos.x, centerPos.y - 10, '#7dd3fc', 20, 320, 5.5);
      }

      const targets = [holeIndex, ...this.getNeighbors(holeIndex, isSeismic)];
      let hitsCount = 0;

      targets.forEach((idx, order) => {
        const h = this.holes[idx];
        h.tremor = 0.34;
        h.flash = 0.28;
        h.flashColor = '#38bdf8';
        if (h.mole && h.mole.isTargetable()) {
          hitsCount++;
          const hit = this.strikeHole(idx, {
            source: 'heavy',
            damage: idx === holeIndex ? 2 : 2,
            depth: order === 0 ? 0 : 1,
            visited: new Set(),
            isCenterSlam: idx === holeIndex,
          });
          if (!hit) hitsCount--;
        }
      });

      if (isSeismic && hitsCount >= 2) {
        this.recordRelicTrigger('seismic_core');
        this.slamPips = Math.min(this.maxPips, this.slamPips + 1);
        if (centerPos) {
          this.fx.spawnText(centerPos.x, centerPos.y - 76, '余震返能 +1⚡', {
            color: '#7dd3fc',
            size: 18,
            life: 0.78,
          });
        }
      }

      this.emit('hudUpdate');
    }

    strikeHole(holeIndex, ctx) {
      const hole = this.holes[holeIndex];
      if (!hole || !hole.mole || !hole.mole.isTargetable()) return false;
      if (ctx.visited.has(holeIndex) && ctx.source !== 'echo') return false;
      ctx.visited.add(holeIndex);

      const mole = hole.mole;
      const pos = this.layout.holeCenters[holeIndex];
      const hs = this.getHammerStats();
      const isIndirect = ctx.source === 'volt' || ctx.source === 'ember' || ctx.source === 'prism' || ctx.source === 'momentum' || ctx.source === 'fever_zap';

      // 1. Handle Spiky Hazard!
      if (mole.hazard) {
        const canParry =
          ctx.source === 'heavy' ||
          isIndirect ||
          this.mode === 'zen' ||
          this.hasRelic('spiked_gauntlet');

        if (!canParry) {
          // Player poked the spikes with bare quick bonk!
          mole.triggerHitVisual(true);
          hole.flash = 0.32;
          hole.flashColor = '#f43f5e';
          BF.sound.spikyOuch();
          this.addShake(13);
          this.stunTimer = 0.38;
          if (pos) {
            this.fx.spawnBurst(pos.x, pos.y - 20, '#f43f5e', 18, 250, 5);
            this.fx.spawnText(pos.x, pos.y - 52, '扎手! 眩晕', { color: '#fda4af', size: 22, life: 0.85 });
          }
          this.breakCombo('hazard', pos);
          this.emit('hudUpdate');
          return false;
        }

        // Safe Parry / Clear!
        if (ctx.source === 'quick' && this.hasRelic('spiked_gauntlet')) {
          this.recordRelicTrigger('spiked_gauntlet');
        }
        mole.hp = 0;
        mole.triggerHitVisual(true);
        BF.sound.spikyParry();
        this.incrementCombo();
        const parryPts = Math.round((this.hasRelic('spiked_gauntlet') ? 220 : mole.def.score) * this.getScoreMultiplier());
        this.addScore(parryPts, mole.def.gold, mole.def.fever, isIndirect);
        if (pos) {
          this.fx.spawnRing(pos.x, pos.y - 16, 78, '#2dd4bf', 4.5, 0.32);
          this.fx.spawnBurst(pos.x, pos.y - 20, '#2dd4bf', 16, 290, 5);
          this.fx.spawnText(pos.x, pos.y - 56, `弹反! +${parryPts}`, { color: '#5eead4', size: 22, life: 0.85 });
        }
        this.emit('hudUpdate');
        return true;
      }

      // 2. Check Snap Crit
      const isSnap =
        (ctx.source === 'quick' || ctx.source === 'heavy') &&
        (mole.isSnapWindow() || (this.slowMoTimer > 0 && this.hasRelic('pocket_chrono')));

      // 3. Apply Damage (Ironclad armor logic)
      const effectiveDamage = ctx.source === 'heavy' ? Math.max(2, ctx.damage) : ctx.damage;
      mole.hp -= effectiveDamage;

      if (mole.hp > 0) {
        // Cracked Ironclad helmet!
        mole.armorBroken = true;
        mole.triggerHitVisual(false);
        mole.upTime = Math.max(0, mole.upTime - 0.45); // Give brief extra time to finish it
        hole.flash = 0.2;
        hole.flashColor = '#cbd5e1';
        BF.sound.armorClang();
        this.addShake(4.5);
        this.hitstop = Math.max(this.hitstop, 0.022);
        this.incrementCombo();
        const crackPts = Math.round(65 * this.getScoreMultiplier());
        this.addScore(crackPts, 1, 5, isIndirect);
        if (pos) {
          this.fx.spawnHelmet(pos.x, pos.y);
          this.fx.spawnBurst(pos.x, pos.y - 34, '#e2e8f0', 12, 230, 4);
          this.fx.spawnText(pos.x, pos.y - 56, `破甲! +${crackPts}`, { color: '#e2e8f0', size: 19, life: 0.65 });
        }
        this.emit('hudUpdate');
        return true;
      }

      // 4. Mole Defeated!
      mole.triggerHitVisual(true);
      hole.flash = 0.25;
      hole.flashColor = isSnap ? '#fde047' : mole.def.color;

      this.incrementCombo();
      this.hitsTotal++;
      this.hitsWave++;
      this.records.totalBonks = (this.records.totalBonks || 0) + 1;

      // Calculate Score & Gold
      let baseScore = mole.def.score;
      let baseGold = mole.def.gold;
      let baseFever = mole.def.fever;

      if (ctx.source === 'heavy') {
        baseScore *= hs.slamBonusMult;
      }
      if (ctx.source === 'volt' && this.hasRelic('tesla_conduit')) {
        this.recordRelicTrigger('tesla_conduit');
        baseScore *= 1.9;
      }
      if (ctx.source === 'ember' && this.hasRelic('chain_powder')) {
        this.recordRelicTrigger('chain_powder');
        baseScore *= 1.8;
      }
      if (hole.enchant === 'forge') {
        baseScore *= 2.2;
      }
      if (hole.enchant === 'gold') {
        baseGold += 10;
      }
      if (isSnap) {
        this.snapsTotal++;
        baseScore *= hs.snapMultiplier;
        baseFever *= 1.5;
        if (this.hasRelic('brass_metronome')) {
          this.recordRelicTrigger('brass_metronome');
          if (this.mode === 'roguelite') this.waveTimeLeft += 0.4;
        }
        if (this.slowMoTimer > 0 && this.hasRelic('pocket_chrono')) {
          this.recordRelicTrigger('pocket_chrono');
        }
      }

      // Twin Synchro Check!
      let isSynchro = false;
      if (mole.type === 'twin') {
        if (mole.synchroLit) {
          isSynchro = true;
          baseScore *= 3.0;
          this.slamPips = Math.min(this.maxPips, this.slamPips + 1);
          BF.sound.twinSync();
        } else if (mole.partnerHole >= 0) {
          const pHole = this.holes[mole.partnerHole];
          if (pHole && pHole.mole && pHole.mole.linkId === mole.linkId && pHole.mole.isTargetable()) {
            pHole.mole.synchroLit = true;
            pHole.mole.stayDuration += 0.9;
          }
        }
      }

      // Loaded Dice Jackpot!
      let isJackpot = false;
      if (this.hasRelic('loaded_dice') && Math.random() < 0.18) {
        isJackpot = true;
        this.recordRelicTrigger('loaded_dice');
        baseScore *= 4.0;
        baseGold += 12;
        BF.sound.jackpot();
      }

      // Chain depth bonus!
      if (ctx.depth > 0) {
        this.chainsTotal++;
        baseScore *= 1 + Math.min(1.5, ctx.depth * 0.28);
      }

      const finalScore = Math.round(baseScore * this.getScoreMultiplier());
      const finalGold = Math.round(baseGold * hs.goldMult);
      this.addScore(finalScore, finalGold, baseFever, isIndirect);

      // Sound & Impact Juice
      if (mole.type === 'boss_core') {
        this.handleBossCoreHit(ctx.source === 'heavy' || isSnap ? 2 : 1, pos);
      } else if (mole.type === 'gold') {
        BF.sound.goldCoin();
        if (pos) this.fx.spawnCoins(pos.x, pos.y, 9);
      } else if (mole.type === 'iron' && !mole.armorBroken) {
        BF.sound.armorBreak();
        if (pos) this.fx.spawnHelmet(pos.x, pos.y);
      } else if (!isSynchro && !isJackpot) {
        BF.sound.bonk(this.combo, isSnap);
      }

      if (pos) {
        this.fx.spawnBurst(pos.x, pos.y - 24, isSnap ? '#fef08a' : mole.def.color, isSnap ? 18 : 12, isSnap ? 300 : 230, isSnap ? 5 : 4.2);
        this.fx.spawnStars(pos.x, pos.y - 26, isSnap ? 5 : 3, isSnap ? '#fde047' : '#fff');
        if (hole.enchant === 'gold' || finalGold >= 12) this.fx.spawnCoins(pos.x, pos.y, 4);

        let label = `+${finalScore}`;
        let txtColor = '#fef3dc';
        let txtSize = 21;

        if (isJackpot) {
          label = `🎲 大满贯 +${finalScore}`;
          txtColor = '#fef08a';
          txtSize = 26;
          this.fx.spawnRing(pos.x, pos.y - 12, 95, '#facc15', 5, 0.36);
        } else if (isSynchro) {
          label = `双生同步! +${finalScore}`;
          txtColor = '#e9d5ff';
          txtSize = 25;
          this.fx.spawnRing(pos.x, pos.y - 12, 88, '#c084fc', 5, 0.34);
        } else if (isSnap) {
          label = `精准! +${finalScore}`;
          txtColor = '#fde047';
          txtSize = 24;
          this.fx.spawnRing(pos.x, pos.y - 12, 74, '#fde047', 3.5, 0.26);
        } else if (ctx.depth > 0) {
          label = `连锁×${ctx.depth + 1} +${finalScore}`;
          txtColor = ctx.source === 'volt' ? '#7dd3fc' : '#fdba74';
          txtSize = 22;
        }

        this.fx.spawnText(pos.x, pos.y - 52, label, { color: txtColor, size: txtSize });
      }

      this.addShake(isJackpot || isSynchro ? 9 : isSnap ? 5.5 : 3.2);
      if (isSnap || isJackpot || isSynchro) {
        this.hitstop = Math.max(this.hitstop, 0.026);
      }

      // Passive Slam recharge on hit
      this.slamPips = Math.min(this.maxPips, this.slamPips + 0.08);
      if (this.hasRelic('siphon_forge')) {
        this.hitsSinceSiphon++;
        if (this.hitsSinceSiphon >= 6) {
          this.hitsSinceSiphon = 0;
          this.recordRelicTrigger('siphon_forge');
          this.slamPips = Math.min(this.maxPips, this.slamPips + 1);
          if (pos) this.fx.spawnText(pos.x, pos.y - 80, '虹吸 +1⚡', { color: '#7dd3fc', size: 15, life: 0.65 });
        }
      }

      // 5. Special Mole Effects & Spatial Chain Reactions!
      if (mole.type === 'chrono') {
        const extraTime = this.hasRelic('pocket_chrono') ? 6.0 : 3.5;
        if (this.mode === 'roguelite') this.waveTimeLeft += extraTime;
        this.slowMoTimer = Math.max(this.slowMoTimer, 1.9);
        BF.sound.chronoSlow();
        if (pos) {
          this.fx.spawnRing(pos.x, pos.y - 10, 125, '#2dd4bf', 5, 0.45);
          this.fx.spawnText(pos.x, pos.y - 82, `+${extraTime.toFixed(1)}s 子弹时间!`, { color: '#5eead4', size: 19, life: 0.9 });
        }
      }

      if (mole.type === 'volt') {
        this.triggerVoltChain(holeIndex, ctx.depth + 1, ctx.visited);
      }

      if (mole.type === 'ember') {
        this.triggerEmberExplosion(holeIndex, ctx.depth + 1, ctx.visited, false);
      } else if (ctx.source === 'ember' && this.hasRelic('chain_powder') && ctx.depth <= 2) {
        // Mini secondary blast from Chain Powder relic!
        this.triggerEmberExplosion(holeIndex, ctx.depth + 1, ctx.visited, true);
      }

      // Hole Enchantment triggers
      if (hole.enchant === 'tesla' && mole.type !== 'volt') {
        this.triggerVoltChain(holeIndex, ctx.depth + 1, ctx.visited, true);
      }
      if (hole.enchant === 'prism' && ctx.depth < 2) {
        this.triggerPrismRefract(holeIndex, ctx.depth + 1, ctx.visited);
      }

      // Relic triggers on direct hits
      if (ctx.source === 'quick') {
        if (this.hasRelic('thunder_anvil')) {
          this.hitsSinceThunder++;
          if (this.hitsSinceThunder >= 4) {
            this.hitsSinceThunder = 0;
            this.recordRelicTrigger('thunder_anvil');
            this.triggerVoltChain(holeIndex, ctx.depth + 1, ctx.visited, true);
          }
        }
        if (this.hasRelic('momentum_engine') && this.combo >= 12) {
          this.recordRelicTrigger('momentum_engine');
          this.triggerMomentumWave(holeIndex, ctx.depth + 1, ctx.visited);
        }
      }

      this.emit('hudUpdate');
      return true;
    }

    triggerVoltChain(originIdx, depth, visited, rowOnly = false) {
      const originPos = this.layout.holeCenters[originIdx];
      const r = Math.floor(originIdx / 3);
      const c = originIdx % 3;
      const cross = !rowOnly && this.hasRelic('tesla_conduit');
      const targets = [];

      for (let i = 0; i < 9; i++) {
        if (i === originIdx || visited.has(i)) continue;
        const nr = Math.floor(i / 3);
        const nc = i % 3;
        if (nr === r || (cross && nc === c)) {
          if (this.holes[i].mole && this.holes[i].mole.isTargetable()) {
            targets.push(i);
          }
        }
      }

      if (targets.length === 0) return;
      BF.sound.voltZap(depth);
      this.hitstop = Math.max(this.hitstop, 0.03);

      targets.forEach((tIdx, i) => {
        const tPos = this.layout.holeCenters[tIdx];
        if (originPos && tPos) {
          this.fx.spawnLightning(originPos.x, originPos.y - 22, tPos.x, tPos.y - 22, '#7dd3fc');
        }
        this.scheduled.push({
          delay: 0.045 * (i + 1),
          fn: () => {
            this.strikeHole(tIdx, {
              source: 'volt',
              damage: 1,
              depth,
              visited,
            });
          },
        });
      });
    }

    triggerEmberExplosion(originIdx, depth, visited, isMini = false) {
      const originPos = this.layout.holeCenters[originIdx];
      BF.sound.emberBoom(depth);
      this.addShake(isMini ? 7 : 13);
      this.hitstop = Math.max(this.hitstop, isMini ? 0.025 : 0.045);

      if (originPos) {
        this.fx.spawnRing(originPos.x, originPos.y - 8, isMini ? 120 : 210, '#fb923c', isMini ? 4 : 7, 0.38);
        this.fx.spawnBurst(originPos.x, originPos.y - 16, '#f97316', isMini ? 14 : 26, isMini ? 240 : 340, isMini ? 4.5 : 6);
      }

      const neighbors = this.getNeighbors(originIdx, !isMini);
      neighbors.forEach((nIdx, i) => {
        if (visited.has(nIdx)) return;
        const h = this.holes[nIdx];
        h.tremor = 0.25;
        if (h.mole && h.mole.isTargetable()) {
          this.scheduled.push({
            delay: 0.04 + i * 0.015,
            fn: () => {
              this.strikeHole(nIdx, {
                source: 'ember',
                damage: 2, // Shatters ironclad too!
                depth,
                visited,
              });
            },
          });
        }
      });
    }

    triggerPrismRefract(originIdx, depth, visited) {
      const originPos = this.layout.holeCenters[originIdx];
      const neighbors = this.getNeighbors(originIdx, false);
      let fired = false;
      neighbors.forEach((nIdx) => {
        if (visited.has(nIdx)) return;
        const h = this.holes[nIdx];
        if (h.mole && h.mole.isTargetable()) {
          fired = true;
          const tPos = this.layout.holeCenters[nIdx];
          if (originPos && tPos) {
            this.fx.spawnLightning(originPos.x, originPos.y - 18, tPos.x, tPos.y - 18, '#e879f9');
          }
          this.scheduled.push({
            delay: 0.055,
            fn: () => {
              this.strikeHole(nIdx, { source: 'prism', damage: 1, depth, visited });
            },
          });
        }
      });
      if (fired && originPos) {
        this.fx.spawnRing(originPos.x, originPos.y - 8, 92, '#c084fc', 3.5, 0.3);
      }
    }

    triggerMomentumWave(originIdx, depth, visited) {
      const originPos = this.layout.holeCenters[originIdx];
      const neighbors = this.getNeighbors(originIdx, false);
      let hitAny = false;
      neighbors.forEach((nIdx) => {
        if (visited.has(nIdx)) return;
        const h = this.holes[nIdx];
        if (h.mole && h.mole.isTargetable() && !h.mole.hazard) {
          hitAny = true;
          this.scheduled.push({
            delay: 0.05,
            fn: () => {
              this.strikeHole(nIdx, { source: 'momentum', damage: 1, depth, visited });
            },
          });
        }
      });
      if (hitAny && originPos) {
        this.fx.spawnRing(originPos.x, originPos.y, 115, '#fde047', 3, 0.28);
      }
    }

    handleBossCoreHit(dmg, pos) {
      if (!this.boss || this.boss.defeated) return;
      this.boss.hp = Math.max(0, this.boss.hp - dmg);
      BF.sound.bossHit();
      this.addShake(12);
      this.hitstop = Math.max(this.hitstop, 0.045);

      if (pos) {
        this.fx.spawnText(pos.x, pos.y - 82, `BOSS -${dmg} HP!`, { color: '#fda4af', size: 22, life: 0.85 });
      }

      if (this.boss.hp <= 0) {
        this.boss.defeated = true;
        BF.sound.bossDefeat();
        this.addShake(22);
        this.hitstop = 0.09;

        const clearBonus = this.boss.clearScore;
        this.waveScore += clearBonus;
        this.totalScore += clearBonus;
        this.gold += this.boss.clearGold;

        // Fireworks across all 9 holes!
        this.layout.holeCenters.forEach((c, i) => {
          this.scheduled.push({
            delay: i * 0.05,
            fn: () => {
              this.fx.spawnBurst(c.x, c.y - 20, i % 2 === 0 ? '#facc15' : '#fb7185', 16, 280, 5.5);
              this.fx.spawnCoins(c.x, c.y, 3);
            },
          });
        });

        // Ensure quota is satisfied upon boss defeat
        if (this.waveScore < this.waveConfig.quota) {
          const gap = this.waveConfig.quota - this.waveScore;
          this.waveScore += gap;
          this.totalScore += gap;
        }

        if (pos) {
          this.fx.spawnText(this.layout.width * 0.5, this.layout.height * 0.35, `👑 鼠王击破! +${clearBonus}`, {
            color: '#fef08a',
            size: 32,
            life: 1.5,
          });
        }

        this.waveEnding = true;
        this.waveEndDelay = 1.45;
      }
    }

    incrementCombo() {
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.emit('comboPop');
    }

    breakCombo(reason, pos) {
      if (this.combo <= 0) return;
      if (this.mode === 'zen') return;
      if (this.comboShields > 0) {
        this.comboShields--;
        if (this.hasRelic('combo_shield')) this.recordRelicTrigger('combo_shield');
        if (pos) {
          this.fx.spawnRing(pos.x, pos.y - 16, 70, '#38bdf8', 3.5, 0.28);
          this.fx.spawnText(pos.x, pos.y - 54, `🛡 护盾保连 (剩${this.comboShields})`, {
            color: '#bae6fd',
            size: 16,
            life: 0.72,
          });
        }
        return;
      }
      this.combo = 0;
      this.hitsSinceThunder = 0;
    }

    addScore(points, goldGain, feverGain, isIndirect) {
      const hs = this.getHammerStats();
      this.waveScore += points;
      this.totalScore += points;

      let g = goldGain;
      let f = feverGain * hs.feverGainMult;

      if (isIndirect && this.hasRelic('ember_harvest')) {
        this.recordRelicTrigger('ember_harvest');
        f *= 2.0;
        g += 4;
      }

      this.gold += g;

      if (!this.feverActive) {
        this.fever = Math.min(100, this.fever + f);
        if (this.fever >= 100) {
          this.activateFever();
        }
      }
    }

    activateFever() {
      this.feverActive = true;
      this.fever = 100;
      this.feverMaxDur = 7.5 + (this.hasRelic('overclock_coil') ? 3.0 : 0);
      this.feverTimer = this.feverMaxDur;
      this.feverBeatAccum = 0;
      this.feverZapAccum = 0;
      this.feverStep = 0;

      if (this.hasRelic('anvil_overdrive')) {
        this.recordRelicTrigger('anvil_overdrive');
        this.slamPips = this.maxPips;
      }

      BF.sound.feverStart();
      this.addShake(14);
      this.fx.spawnRing(this.layout.width * 0.5, this.layout.height * 0.5, 420, '#facc15', 9, 0.55);
      this.fx.spawnText(this.layout.width * 0.5, this.layout.height * 0.38, '🔥 共振狂热 OVERDRIVE! ×2', {
        color: '#fef08a',
        size: 30,
        life: 1.25,
      });

      // Clear any existing spiky hazards on board when Fever activates!
      for (const h of this.holes) {
        if (h.mole && h.mole.hazard && h.mole.isTargetable()) {
          h.mole.state = 'retreating';
        }
      }
      this.emit('feverChange', true);
    }

    addShake(amount) {
      this.shake = Math.min(24, Math.max(this.shake, amount));
    }

    update(rawDt) {
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      this.elapsed += dt;

      // Hammer visual spring
      if (this.hammerAnim.swing > 0) {
        this.hammerAnim.swing = Math.max(0, this.hammerAnim.swing - dt * (this.hammerAnim.heavy ? 4.4 : 6.4));
      }
      if (this.hammerAnim.smear > 0) {
        this.hammerAnim.smear = Math.max(0, this.hammerAnim.smear - dt * 8.5);
      }
      const targetTilt = Math.max(-0.4, Math.min(0.4, (this.pointer.x - this.hammerAnim.lastX) * 0.025));
      this.hammerAnim.tilt += (targetTilt - this.hammerAnim.tilt) * Math.min(1, dt * 16);
      this.hammerAnim.lastX = this.pointer.x;

      // Screen shake decay
      if (this.shake > 0.1) {
        this.shake *= Math.pow(0.0018, dt);
        this.shakeX = (Math.random() - 0.5) * 2 * this.shake;
        this.shakeY = (Math.random() - 0.5) * 2 * this.shake;
      } else {
        this.shake = 0;
        this.shakeX = 0;
        this.shakeY = 0;
      }

      // Always update FX softly even in title/forge
      this.fx.update(dt, this.layout.width, this.layout.height, this.feverActive);

      // Keep adaptive BGM synced to gameplay intensity (menu / forge / play / boss / fever / slowMo)
      const bgmMode =
        this.state === 'playing'
          ? this.feverActive
            ? 'fever'
            : this.boss && !this.boss.defeated
              ? 'boss'
              : 'play'
          : this.state === 'forge'
            ? 'forge'
            : 'menu';
      BF.sound.setMusicState(bgmMode, this.combo, this.slowMoTimer > 0);

      if (this.state !== 'playing') return;

      // Hitstop pauses gameplay simulation for crisp tactile weight
      if (this.hitstop > 0) {
        this.hitstop = Math.max(0, this.hitstop - dt);
        return;
      }

      if (this.stunTimer > 0) {
        this.stunTimer = Math.max(0, this.stunTimer - dt);
      }

      // Process scheduled tasks (echo mallet, chain delays, fireworks)
      for (let i = this.scheduled.length - 1; i >= 0; i--) {
        const s = this.scheduled[i];
        s.delay -= dt;
        if (s.delay <= 0) {
          this.scheduled.splice(i, 1);
          s.fn();
        }
      }

      // Bullet-time scale
      let simScale = 1.0;
      if (this.slowMoTimer > 0) {
        this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
        simScale = 0.42;
      }
      const simDt = dt * simScale;

      // Passive Slam pip recharge
      const hs = this.getHammerStats();
      const regenBoost = this.feverActive ? 2.2 : 1.0;
      this.slamPips = Math.min(this.maxPips, this.slamPips + hs.pipRegenRate * regenBoost * dt);

      // Fever mode update
      if (this.feverActive) {
        this.feverTimer -= dt;
        this.fever = Math.max(0, (this.feverTimer / this.feverMaxDur) * 100);
        this.feverBeatAccum += dt;
        if (this.feverBeatAccum >= 0.42) {
          this.feverBeatAccum -= 0.42;
          BF.sound.feverPulse(this.feverStep++);
        }

        // Overclock Coil relic auto-zaps moles during Fever!
        if (this.hasRelic('overclock_coil')) {
          this.feverZapAccum += dt;
          if (this.feverZapAccum >= 0.32) {
            this.feverZapAccum = 0;
            const live = this.holes.filter((h) => h.mole && h.mole.isTargetable() && !h.mole.hazard);
            if (live.length > 0) {
              const pick = live[Math.floor(Math.random() * live.length)];
              const p = this.layout.holeCenters[pick.index];
              this.recordRelicTrigger('overclock_coil');
              if (p) this.fx.spawnLightning(p.x, 12, p.x, p.y - 22, '#fef08a');
              BF.sound.voltZap(2);
              this.strikeHole(pick.index, {
                source: 'fever_zap',
                damage: 2,
                depth: 1,
                visited: new Set(),
              });
            }
          }
        }

        if (this.feverTimer <= 0) {
          this.feverActive = false;
          this.fever = 0;
          this.emit('feverChange', false);
        }
      }

      // Wave end delay (after boss defeat)
      if (this.waveEnding) {
        this.waveEndDelay -= dt;
        this.updateHoles(simDt);
        if (this.waveEndDelay <= 0) {
          this.finishWave(true);
        }
        this.emit('hudTick');
        return;
      }

      // Wave countdown (roguelite only)
      if (this.mode === 'roguelite') {
        this.waveTimeLeft -= simDt;
        if (this.waveTimeLeft <= 0) {
          this.waveTimeLeft = 0;
          const bossCleared = !this.boss || this.boss.defeated;
          const quotaCleared = this.waveScore >= this.waveConfig.quota;
          this.finishWave(bossCleared && quotaCleared);
          return;
        }
      }

      this.updateHoles(simDt);
      this.updateSpawner(simDt);
      this.emit('hudTick');
    }

    updateHoles(simDt) {
      for (const h of this.holes) {
        if (h.cooldown > 0) h.cooldown = Math.max(0, h.cooldown - simDt);
        if (h.flash > 0) h.flash = Math.max(0, h.flash - simDt);
        if (h.tremor > 0) h.tremor = Math.max(0, h.tremor - simDt);
        if (h.mole) {
          h.mole.update(simDt);
          if (h.mole.state === 'gone') {
            h.mole = null;
            h.cooldown = 0.24;
          }
        }
      }
    }

    updateSpawner(simDt) {
      // Boss core spawning
      if (this.boss && !this.boss.defeated) {
        const hasCore = this.holes.some((h) => h.mole && h.mole.type === 'boss_core');
        if (!hasCore) {
          this.bossCoreTimer -= simDt;
          if (this.bossCoreTimer <= 0) {
            this.spawnBossCore();
            this.bossCoreTimer = this.boss.coreInterval;
          }
        }
      }

      const activeCount = this.holes.filter((h) => h.mole !== null).length;
      const maxCap = this.mode === 'zen'
        ? (this.zenSpeed === 'turbo' ? 7 : 4)
        : this.feverActive
          ? Math.min(8, this.waveConfig.maxActive + 3)
          : this.waveConfig.maxActive;

      const baseInterval = this.mode === 'zen'
        ? (this.zenSpeed === 'turbo' ? 0.24 : 0.62)
        : this.waveConfig.spawnInterval;
      const interval = this.feverActive ? baseInterval * 0.44 : baseInterval;

      this.spawnTimer -= simDt;
      if (this.spawnTimer <= 0 && activeCount < maxCap) {
        this.spawnWaveMole();
        this.spawnTimer = interval * (0.78 + Math.random() * 0.44);
      }
    }

    getFreeHoles() {
      return this.holes.filter((h) => !h.mole && h.cooldown <= 0);
    }

    spawnBossCore() {
      const free = this.getFreeHoles();
      if (free.length === 0) return;
      const hole = free[Math.floor(Math.random() * free.length)];
      const snapWin = this.hasRelic('brass_metronome') ? 0.68 : 0.44;
      hole.mole = new BF.Mole('boss_core', hole.index, {
        durationScale: this.waveConfig.durationScale * 1.15,
        snapWindow: snapWin,
      });
      const p = this.layout.holeCenters[hole.index];
      if (p) this.fx.spawnRing(p.x, p.y, 76, '#fb7185', 4, 0.34);

      // Optional flank guard
      if (Math.random() < this.boss.turretChance) {
        const rest = this.getFreeHoles();
        if (rest.length > 0) {
          const guardHole = rest[Math.floor(Math.random() * rest.length)];
          const guardType = !this.feverActive && Math.random() < 0.42 ? 'spiky' : 'iron';
          guardHole.mole = new BF.Mole(guardType, guardHole.index, {
            durationScale: this.waveConfig.durationScale,
            snapWindow: snapWin,
            autoBreakArmor: guardHole.enchant === 'forge',
          });
        }
      }
    }

    spawnWaveMole() {
      const free = this.getFreeHoles();
      if (free.length === 0) return;

      const type = this.rollMoleType(free);
      const snapWin = this.hasRelic('brass_metronome') ? 0.68 : 0.42;
      const durScale = this.mode === 'zen'
        ? (this.zenSpeed === 'turbo' ? 0.88 : 1.15)
        : this.waveConfig.durationScale;

      if (type === 'twin' && free.length >= 2) {
        const idxA = Math.floor(Math.random() * free.length);
        const holeA = free.splice(idxA, 1)[0];
        const holeB = free[Math.floor(Math.random() * free.length)];
        const linkId = this.nextLinkId++;
        holeA.mole = new BF.Mole('twin', holeA.index, {
          durationScale: durScale,
          snapWindow: snapWin,
          linkId,
          partnerHole: holeB.index,
        });
        holeB.mole = new BF.Mole('twin', holeB.index, {
          durationScale: durScale,
          snapWindow: snapWin,
          linkId,
          partnerHole: holeA.index,
        });
        return;
      }

      // Prefer gold hole for gold moles if available
      let hole = free[Math.floor(Math.random() * free.length)];
      if (type === 'gold') {
        const goldHoles = free.filter((h) => h.enchant === 'gold');
        if (goldHoles.length > 0 && Math.random() < 0.72) {
          hole = goldHoles[Math.floor(Math.random() * goldHoles.length)];
        }
      }

      hole.mole = new BF.Mole(type, hole.index, {
        durationScale: durScale,
        snapWindow: snapWin,
        autoBreakArmor: hole.enchant === 'forge',
      });
    }

    rollMoleType(freeHoles) {
      let weights;
      if (this.mode === 'zen') {
        weights = { normal: 34, iron: 14, volt: 18, ember: 16, gold: 10, twin: 8 };
      } else {
        weights = Object.assign({}, this.waveConfig.weights);
      }

      if (this.feverActive) {
        delete weights.spiky;
        weights.gold = (weights.gold || 6) * 2.4;
        weights.volt = (weights.volt || 12) * 1.45;
        weights.ember = (weights.ember || 10) * 1.45;
      }
      if (this.hasRelic('midas_greed')) {
        weights.gold = (weights.gold || 6) * 2.1;
      }
      if (freeHoles.some((h) => h.enchant === 'gold')) {
        weights.gold = (weights.gold || 6) * 1.45;
      }
      if (freeHoles.length < 2) {
        delete weights.twin;
      }

      let total = 0;
      const entries = Object.entries(weights);
      for (const [, w] of entries) total += w;
      let r = Math.random() * total;
      for (const [type, w] of entries) {
        r -= w;
        if (r <= 0) return type;
      }
      return 'normal';
    }

    finishWave(victory) {
      this.feverActive = false;
      this.emit('feverChange', false);

      // Update records
      if (this.totalScore > this.records.bestScore) this.records.bestScore = this.totalScore;
      if (this.maxCombo > this.records.bestCombo) this.records.bestCombo = this.maxCombo;

      if (!victory) {
        this.state = 'result';
        BF.sound.gameOver();
        this.saveRecords();
        this.emit('runEnded', {
          won: false,
          endlessOption: false,
          reason: this.boss && !this.boss.defeated
            ? '时间耗尽，未能击破鼠王核心！'
            : `差 ${Math.max(0, this.waveConfig.quota - this.waveScore)} 分达成目标配额`,
        });
        return;
      }

      // Wave Cleared!
      if (this.waveNum > this.records.bestWave) this.records.bestWave = this.waveNum;
      const timeBonusGold = Math.round(this.waveTimeLeft * 1.5) + 20;
      const overQuotaGold = Math.min(40, Math.floor(Math.max(0, this.waveScore - this.waveConfig.quota) / 250) * 3);
      this.gold += timeBonusGold + overQuotaGold;
      BF.sound.waveClear();

      // Story completion after Wave 6!
      if (this.waveNum === BF.STORY_WAVES.length) {
        this.records.wins = (this.records.wins || 0) + 1;
        this.saveRecords();
        this.state = 'result';
        this.emit('runEnded', {
          won: true,
          endlessOption: true,
          reason: '你击碎了熔核机甲鼠皇，征服了 6 层锻炉试炼！可继续挑战「无尽超载」冲击逆天纪录！',
        });
        return;
      }

      this.saveRecords();
      this.state = 'forge';
      this.emit('openForge', {
        clearedWave: this.waveNum,
        waveScore: this.waveScore,
        quota: this.waveConfig.quota,
        bonusGold: timeBonusGold + overQuotaGold,
        hitsWave: this.hitsWave,
      });
    }

    continueEndless() {
      this.state = 'forge';
      this.emit('openForge', {
        clearedWave: this.waveNum,
        waveScore: this.waveScore,
        quota: this.waveConfig.quota,
        bonusGold: 50,
        hitsWave: this.hitsWave,
      });
    }
  }

  BF.GameEngine = GameEngine;
})(window);
