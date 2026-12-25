(function (global) {
  'use strict';
  const BF = (global.BonkForge = global.BonkForge || {});

  class UIController {
    constructor(engine) {
      this.engine = engine;
      this.selectedHammer = 'resonance';
      this.selectedMode = 'roguelite';
      this.selectedEnchant = 'forge';
      this.draftOptions = [];
      this.draftPicked = false;
      this.rerollCost = 30;
      this.bannerTimeout = null;
      this.wasPlayingBeforeGuide = false;

      this.els = {
        modeLabel: document.getElementById('hud-mode-label'),
        wavePill: document.getElementById('hud-wave-pill'),
        wave: document.getElementById('hud-wave'),
        gold: document.getElementById('hud-gold'),
        scoreCard: document.getElementById('score-quota-card'),
        waveScore: document.getElementById('hud-wave-score'),
        quotaSep: document.getElementById('hud-quota-sep'),
        quotaBlock: document.getElementById('hud-quota-block'),
        quotaLabel: document.getElementById('hud-quota-label'),
        quota: document.getElementById('hud-quota'),
        quotaTrack: document.getElementById('quota-bar-track'),
        quotaFill: document.getElementById('quota-bar-fill'),
        comboBadge: document.getElementById('hud-combo-badge'),
        combo: document.getElementById('hud-combo'),
        mult: document.getElementById('hud-mult'),
        bossWrap: document.getElementById('boss-bar-wrap'),
        bossName: document.getElementById('boss-name'),
        bossHpText: document.getElementById('boss-hp-text'),
        bossFill: document.getElementById('boss-bar-fill'),
        timerPill: document.getElementById('hud-timer-pill'),
        timerLabel: document.getElementById('hud-timer-label'),
        timer: document.getElementById('hud-timer'),
        feverText: document.getElementById('hud-fever-text'),
        feverTrack: document.getElementById('fever-track'),
        feverFill: document.getElementById('fever-fill'),
        slamPips: document.getElementById('hud-slam-pips'),
        relicsSection: document.querySelector('.relics-section'),
        relicCount: document.getElementById('hud-relic-count'),
        relicTray: document.getElementById('hud-relic-tray'),
        zenControls: document.getElementById('zen-controls'),
        zenHitsCounter: document.getElementById('zen-hits-counter'),
        stageBanner: document.getElementById('stage-banner'),
        stageBannerSub: document.getElementById('stage-banner-sub'),
        stageBannerTitle: document.getElementById('stage-banner-title'),
        stageBannerHint: document.getElementById('stage-banner-hint'),
        tooltip: document.getElementById('relic-tooltip'),
        tooltipName: document.getElementById('tooltip-name'),
        tooltipRarity: document.getElementById('tooltip-rarity'),
        tooltipDesc: document.getElementById('tooltip-desc'),
        tooltipStat: document.getElementById('tooltip-stat'),

        modalTitle: document.getElementById('modal-title'),
        modalForge: document.getElementById('modal-forge'),
        modalResult: document.getElementById('modal-result'),
        modalPause: document.getElementById('modal-pause'),
        modalGuide: document.getElementById('modal-guide'),

        hammerSelector: document.getElementById('hammer-selector'),
        titleBestRecord: document.getElementById('title-best-record'),
        btnStart: document.getElementById('btn-start-game'),
        btnTitleGuide: document.getElementById('btn-title-guide'),
        btnGuide: document.getElementById('btn-guide'),
        btnCloseGuide: document.getElementById('btn-close-guide'),
        btnMusic: document.getElementById('btn-music'),
        musicIcon: document.getElementById('music-icon'),
        btnSound: document.getElementById('btn-sound'),
        soundIcon: document.getElementById('sound-icon'),
        btnPause: document.getElementById('btn-pause'),
        btnResume: document.getElementById('btn-resume'),
        btnPauseGuide: document.getElementById('btn-pause-guide'),
        btnRestart: document.getElementById('btn-restart-run'),
        btnBackTitle: document.getElementById('btn-back-title'),

        forgeKicker: document.getElementById('forge-kicker'),
        forgeGold: document.getElementById('forge-gold'),
        forgeSummary: document.getElementById('forge-wave-summary'),
        btnReroll: document.getElementById('btn-reroll-relics'),
        rerollCost: document.getElementById('reroll-cost'),
        relicDraftGrid: document.getElementById('relic-draft-grid'),
        enchantPalette: document.getElementById('enchant-palette'),
        enchantMiniBoard: document.getElementById('enchant-mini-board'),
        enchantInfoPanel: document.getElementById('enchant-info-panel'),
        nextWavePreview: document.getElementById('next-wave-preview'),
        btnNextWave: document.getElementById('btn-next-wave'),

        resultKicker: document.getElementById('result-kicker'),
        resultTitle: document.getElementById('result-title'),
        resultSub: document.getElementById('result-sub'),
        resultStatsGrid: document.getElementById('result-stats-grid'),
        resultRelicList: document.getElementById('result-relic-list'),
        resultActions: document.getElementById('result-actions'),
        guideMoleGrid: document.getElementById('guide-mole-grid'),
      };

      this.initStaticUI();
      this.bindEvents();
      this.engine.onUIEvent = (type, payload) => this.handleEngineEvent(type, payload);
      this.refreshTitleRecords();
      this.syncSlamPipsDOM();
    }

    initStaticUI() {
      // Render Hammer Selector Cards
      this.els.hammerSelector.innerHTML = '';
      Object.values(BF.HAMMERS).forEach((h) => {
        const btn = document.createElement('button');
        btn.className = `hammer-card${h.id === this.selectedHammer ? ' selected' : ''}`;
        btn.dataset.hammer = h.id;
        btn.innerHTML = `
          <div class="hammer-head">
            <span class="hammer-badge" style="color:${h.color}">${h.icon}</span>
            <div>
              <div class="hammer-name">${h.name}</div>
              <div class="hammer-role">${h.role}</div>
            </div>
          </div>
          <p class="hammer-perk">${h.perk}</p>
        `;
        btn.addEventListener('click', () => {
          BF.sound.uiClick();
          this.selectedHammer = h.id;
          this.els.hammerSelector.querySelectorAll('.hammer-card').forEach((c) => {
            c.classList.toggle('selected', c.dataset.hammer === h.id);
          });
        });
        this.els.hammerSelector.appendChild(btn);
      });

      // Render Field Guide Moles
      this.els.guideMoleGrid.innerHTML = '';
      Object.values(BF.MOLE_TYPES).forEach((m) => {
        const card = document.createElement('div');
        card.className = 'guide-mole-card';
        card.innerHTML = `
          <div class="guide-mole-top">
            <span class="guide-mole-name">
              <span class="guide-mole-dot" style="background:${m.color}"></span>
              ${m.name}
            </span>
            <span class="guide-mole-hp">${m.hazard ? '危险 / 可弹反' : `${m.hp} HP · ${m.score}分`}</span>
          </div>
          <div class="guide-mole-desc">${m.guideDesc}</div>
        `;
        this.els.guideMoleGrid.appendChild(card);
      });
    }

    bindEvents() {
      // Mode cards
      document.querySelectorAll('.mode-card').forEach((btn) => {
        btn.addEventListener('click', () => {
          BF.sound.uiClick();
          this.selectedMode = btn.dataset.mode;
          document.querySelectorAll('.mode-card').forEach((c) => {
            c.classList.toggle('selected', c.dataset.mode === this.selectedMode);
          });
        });
      });

      this.els.btnStart.addEventListener('click', () => {
        BF.sound.ensure();
        BF.sound.relicForge();
        this.hideAllModals();
        this.engine.startNewRun(this.selectedMode, this.selectedHammer);
      });

      this.els.btnTitleGuide.addEventListener('click', () => this.openGuide());
      this.els.btnGuide.addEventListener('click', () => this.openGuide());
      this.els.btnPauseGuide.addEventListener('click', () => {
        this.els.modalPause.classList.add('hidden');
        this.openGuide();
      });
      this.els.btnCloseGuide.addEventListener('click', () => this.closeGuide());

      this.els.btnMusic.addEventListener('click', () => {
        const on = BF.sound.toggleMusic();
        this.els.btnMusic.classList.toggle('muted', !on);
        this.els.btnMusic.setAttribute('aria-pressed', String(on));
      });

      this.els.btnSound.addEventListener('click', () => {
        const on = BF.sound.toggle();
        this.els.soundIcon.textContent = on ? '音效' : '静音';
        this.els.btnSound.classList.toggle('muted', !on);
        this.els.btnSound.setAttribute('aria-pressed', String(on));
      });

      this.els.btnPause.addEventListener('click', () => {
        BF.sound.uiClick();
        if (this.engine.state === 'playing') {
          this.engine.pause();
        } else if (this.engine.state === 'paused') {
          this.engine.resume();
        }
      });

      this.els.btnResume.addEventListener('click', () => {
        BF.sound.uiClick();
        this.engine.resume();
      });

      this.els.btnRestart.addEventListener('click', () => {
        BF.sound.uiClick();
        this.hideAllModals();
        this.engine.startNewRun(this.engine.mode, this.engine.hammerId);
      });

      this.els.btnBackTitle.addEventListener('click', () => {
        BF.sound.uiClick();
        this.returnToTitle();
      });

      // Forge Workshop buttons
      this.els.btnReroll.addEventListener('click', () => {
        if (this.draftPicked || this.engine.gold < this.rerollCost) return;
        BF.sound.uiClick();
        this.engine.gold -= this.rerollCost;
        this.rerollCost += 15;
        this.rollForgeRelics();
        this.renderForgeWorkshop();
      });

      this.els.btnNextWave.addEventListener('click', () => {
        if (!this.draftPicked && this.draftOptions.length > 0) {
          // Gentle bounce highlight on draft cards so user doesn't skip their free relic by accident
          this.els.relicDraftGrid.style.transform = 'scale(1.015)';
          setTimeout(() => (this.els.relicDraftGrid.style.transform = ''), 180);
          BF.sound.miss();
          return;
        }
        BF.sound.relicForge();
        this.els.modalForge.classList.add('hidden');
        this.engine.startWave(this.engine.waveNum + 1);
      });

      // Zen Controls
      document.querySelectorAll('[data-zen-speed]').forEach((btn) => {
        btn.addEventListener('click', () => {
          BF.sound.uiClick();
          this.engine.zenSpeed = btn.dataset.zenSpeed;
          document.querySelectorAll('[data-zen-speed]').forEach((b) => {
            b.classList.toggle('active', b.dataset.zenSpeed === this.engine.zenSpeed);
          });
        });
      });

      const btnZenFever = document.getElementById('btn-zen-fever');
      if (btnZenFever) {
        btnZenFever.addEventListener('click', () => {
          this.engine.triggerZenFever();
        });
      }

      // Click Slam Pips dock as tactile Heavy Slam button too (handy for trackpad/touch users)
      this.els.slamPips.addEventListener('click', () => {
        if (this.engine.state === 'playing') {
          this.engine.handleAction(-1, true);
        }
      });
    }

    hideAllModals() {
      this.els.modalTitle.classList.add('hidden');
      this.els.modalForge.classList.add('hidden');
      this.els.modalResult.classList.add('hidden');
      this.els.modalPause.classList.add('hidden');
      this.els.modalGuide.classList.add('hidden');
    }

    returnToTitle() {
      this.engine.state = 'title';
      this.engine.feverActive = false;
      document.body.classList.remove('fever-active');
      this.hideAllModals();
      this.refreshTitleRecords();
      this.els.modalTitle.classList.remove('hidden');
    }

    refreshTitleRecords() {
      const r = this.engine.records;
      if (!r || (!r.bestScore && !r.totalBonks)) {
        this.els.titleBestRecord.textContent = '最佳纪录：首次入炉，等待你的第一锤！';
      } else {
        this.els.titleBestRecord.textContent =
          `最高积分 ${r.bestScore.toLocaleString()} · 最高波次 ${r.bestWave} · 最高连击 ${r.bestCombo} · 累计敲击 ${r.totalBonks.toLocaleString()}`;
      }
    }

    openGuide() {
      BF.sound.uiClick();
      if (this.engine.state === 'playing') {
        this.wasPlayingBeforeGuide = true;
        this.engine.state = 'paused';
      } else {
        this.wasPlayingBeforeGuide = false;
      }
      this.els.modalGuide.classList.remove('hidden');
    }

    closeGuide() {
      BF.sound.uiClick();
      this.els.modalGuide.classList.add('hidden');
      if (this.wasPlayingBeforeGuide) {
        this.wasPlayingBeforeGuide = false;
        this.engine.state = 'playing';
      }
    }

    handleEngineEvent(type, payload) {
      if (type === 'waveStart') {
        this.configureModeHUD(payload.mode);
        this.syncSlamPipsDOM();
        this.renderRelicTray();
        this.updateHUD();
        this.showStageBanner(
          payload.mode === 'zen' ? 'ZEN SMASH' : `WAVE ${payload.waveNum}`,
          payload.mode === 'zen' ? '禅意狂敲 · 尽情解压' : payload.config.title,
          payload.mode === 'zen' ? '无压力无限敲击 · 随时一键开启狂热模式！' : payload.config.hint
        );
      } else if (type === 'hudUpdate' || type === 'hudTick') {
        this.updateHUD();
      } else if (type === 'comboPop') {
        this.els.comboBadge.classList.remove('pop');
        void this.els.comboBadge.offsetWidth;
        this.els.comboBadge.classList.add('pop');
        setTimeout(() => this.els.comboBadge.classList.remove('pop'), 110);
      } else if (type === 'feverChange') {
        document.body.classList.toggle('fever-active', Boolean(payload));
        this.els.feverTrack.classList.toggle('active', Boolean(payload));
      } else if (type === 'relicsChanged') {
        this.syncSlamPipsDOM();
        this.renderRelicTray();
      } else if (type === 'paused') {
        this.els.modalPause.classList.remove('hidden');
      } else if (type === 'resumed') {
        this.els.modalPause.classList.add('hidden');
      } else if (type === 'openForge') {
        this.openForgeModal(payload);
      } else if (type === 'runEnded') {
        this.openResultModal(payload);
      }
    }

    configureModeHUD(mode) {
      const isZen = mode === 'zen';
      this.els.modeLabel.textContent = isZen ? '禅意解压' : '锻炉闯关';
      this.els.wavePill.classList.toggle('hidden', isZen);
      this.els.quotaSep.classList.toggle('hidden', isZen);
      this.els.quotaBlock.classList.toggle('hidden', isZen);
      this.els.quotaTrack.classList.toggle('hidden', isZen);
      this.els.timerPill.classList.toggle('hidden', isZen);
      this.els.relicsSection.classList.toggle('hidden', isZen);
      this.els.zenControls.classList.toggle('hidden', !isZen);
    }

    showStageBanner(sub, title, hint) {
      if (this.bannerTimeout) clearTimeout(this.bannerTimeout);
      this.els.stageBannerSub.textContent = sub;
      this.els.stageBannerTitle.textContent = title;
      this.els.stageBannerHint.textContent = hint;
      this.els.stageBanner.classList.remove('hidden');
      this.bannerTimeout = setTimeout(() => {
        this.els.stageBanner.classList.add('hidden');
      }, 2100);
    }

    syncSlamPipsDOM() {
      const max = this.engine.maxPips;
      if (this.els.slamPips.children.length === max) return;
      this.els.slamPips.innerHTML = '';
      for (let i = 0; i < max; i++) {
        const pip = document.createElement('div');
        pip.className = 'slam-pip';
        pip.innerHTML = '<div class="slam-pip-fill"></div>';
        this.els.slamPips.appendChild(pip);
      }
    }

    updateHUD() {
      const eng = this.engine;
      const isZen = eng.mode === 'zen';

      if (!isZen) {
        const totalLabel = eng.waveNum <= BF.STORY_WAVES.length ? `${eng.waveNum} / ${BF.STORY_WAVES.length}` : `∞ ${eng.waveNum}`;
        this.els.wave.textContent = totalLabel;
        const pct = Math.min(100, (eng.waveScore / Math.max(1, eng.waveConfig.quota)) * 100);
        this.els.quotaFill.style.width = `${pct}%`;
        this.els.quota.textContent = eng.waveConfig.quota.toLocaleString();
        this.els.scoreCard.classList.toggle('quota-met', eng.waveScore >= eng.waveConfig.quota);

        this.els.timer.textContent = `${eng.waveTimeLeft.toFixed(1)}s`;
        this.els.timerPill.classList.toggle('urgent', eng.waveTimeLeft <= 6 && !eng.waveEnding);
      } else {
        this.els.zenHitsCounter.textContent = `总敲击 ${eng.hitsTotal}`;
      }

      this.els.waveScore.textContent = (isZen ? eng.totalScore : eng.waveScore).toLocaleString();
      this.els.gold.textContent = eng.gold.toLocaleString();

      const tier = eng.getComboTier();
      this.els.combo.textContent = String(eng.combo);
      this.els.mult.textContent = `x${eng.getScoreMultiplier().toFixed(1)}`;
      this.els.comboBadge.dataset.tier = String(eng.feverActive ? 4 : tier.tier);

      // Boss HP bar
      if (eng.boss && !eng.boss.defeated && !isZen) {
        this.els.bossWrap.classList.remove('hidden');
        this.els.bossName.textContent = eng.boss.name;
        this.els.bossHpText.textContent = `${eng.boss.hp} / ${eng.boss.maxHp}`;
        this.els.bossFill.style.width = `${(eng.boss.hp / eng.boss.maxHp) * 100}%`;
      } else {
        this.els.bossWrap.classList.add('hidden');
      }

      // Fever bar
      this.els.feverFill.style.width = `${Math.round(eng.fever)}%`;
      this.els.feverText.textContent = eng.feverActive
        ? `狂热中 ${eng.feverTimer.toFixed(1)}s!`
        : `${Math.round(eng.fever)}%`;

      // Slam pips
      this.syncSlamPipsDOM();
      const children = this.els.slamPips.children;
      for (let i = 0; i < children.length; i++) {
        const fill = Math.max(0, Math.min(1, eng.slamPips - i));
        children[i].classList.toggle('ready', fill >= 0.999);
        children[i].firstElementChild.style.width = `${Math.round(fill * 100)}%`;
      }
    }

    renderRelicTray() {
      const eng = this.engine;
      this.els.relicCount.textContent = `${eng.relics.length} 件`;
      if (eng.relics.length === 0) {
        this.els.relicTray.innerHTML = '<div class="relic-empty">通关波次即可在锻造工坊构筑强力连锁圣物</div>';
        return;
      }
      this.els.relicTray.innerHTML = '';
      eng.relics.forEach((item) => {
        const def = BF.getRelicDef(item.id);
        if (!def) return;
        const chip = document.createElement('div');
        chip.className = 'relic-chip';
        chip.dataset.rarity = def.rarity;
        chip.innerHTML = `<span>${def.icon}</span><span>${def.name}</span>`;
        chip.addEventListener('mouseenter', (e) => this.showTooltip(def, item, e));
        chip.addEventListener('mousemove', (e) => this.moveTooltip(e));
        chip.addEventListener('mouseleave', () => this.hideTooltip());
        this.els.relicTray.appendChild(chip);
      });
    }

    showTooltip(def, item, e) {
      this.els.tooltipName.textContent = `${def.icon} ${def.name}`;
      this.els.tooltipRarity.textContent = BF.RARITY_META[def.rarity].label;
      this.els.tooltipDesc.textContent = def.desc;
      this.els.tooltipStat.textContent = item.triggers > 0 ? `本局已触发 ${item.triggers} 次` : '已激活 · 持续生效中';
      this.els.tooltip.classList.remove('hidden');
      this.moveTooltip(e);
    }

    moveTooltip(e) {
      const tip = this.els.tooltip;
      const w = tip.offsetWidth || 240;
      const h = tip.offsetHeight || 100;
      const left = Math.min(global.innerWidth - w - 12, Math.max(12, e.clientX - w / 2));
      const top = Math.max(12, e.clientY - h - 16);
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
    }

    hideTooltip() {
      this.els.tooltip.classList.add('hidden');
    }

    // ================= FORGE WORKSHOP =================
    openForgeModal(info) {
      this.draftPicked = false;
      this.rerollCost = 30;
      this.rollForgeRelics();

      this.els.forgeKicker.textContent = `WAVE ${info.clearedWave} CLEARED`;
      this.els.forgeSummary.innerHTML = `
        <span>本波得分 <b>${info.waveScore.toLocaleString()}</b> / ${info.quota.toLocaleString()}</span>
        <span>本波击破 <b>${info.hitsWave}</b> 只地鼠</span>
        <span>通关矿金奖励 <b>+${info.bonusGold} ◈</b></span>
      `;

      const nextCfg = BF.getWaveConfig(this.engine.waveNum + 1);
      this.els.nextWavePreview.innerHTML = `
        下一波：<b>第 ${nextCfg.wave} 波 · ${nextCfg.title}</b>（配额 ${nextCfg.quota.toLocaleString()} 分${nextCfg.boss ? ' + Boss 战' : ''}）
      `;

      this.renderForgeWorkshop();
      this.els.modalForge.classList.remove('hidden');
    }

    rollForgeRelics() {
      const owned = this.engine.relics.map((r) => r.id);
      this.draftOptions = BF.rollRelicDraft(owned, this.engine.waveNum + 1, 3);
    }

    renderForgeWorkshop() {
      const eng = this.engine;
      this.els.forgeGold.textContent = `${eng.gold.toLocaleString()} ◈`;
      this.els.rerollCost.textContent = String(this.rerollCost);
      this.els.btnReroll.disabled = this.draftPicked || eng.gold < this.rerollCost || this.draftOptions.length === 0;

      // Update Next Wave CTA text & visual emphasis
      const waitingPick = !this.draftPicked && this.draftOptions.length > 0;
      this.els.btnNextWave.classList.toggle('is-waiting', waitingPick);
      if (waitingPick) {
        this.els.btnNextWave.textContent = '请先免费选 1 件圣物 ↑';
      } else {
        this.els.btnNextWave.textContent = `进入第 ${eng.waveNum + 1} 波 →`;
      }

      // Render 3 Relic Draft Cards
      this.els.relicDraftGrid.innerHTML = '';
      if (this.draftOptions.length === 0) {
        this.els.relicDraftGrid.innerHTML =
          '<div class="relic-empty">你已集齐全部 16 件传说级圣物！直接附魔矿洞或开启下一波吧！</div>';
      } else {
        this.draftOptions.forEach((rel) => {
          const isOwned = eng.hasRelic(rel.id);
          const card = document.createElement('button');
          card.className = `draft-card${isOwned ? ' picked' : this.draftPicked ? ' dimmed' : ''}`;
          card.dataset.rarity = rel.rarity;
          card.disabled = this.draftPicked;
          card.innerHTML = `
            <div class="draft-top">
              <span class="draft-icon">${rel.icon}</span>
              <span class="rarity-pill rarity-${rel.rarity}">${BF.RARITY_META[rel.rarity].label}</span>
            </div>
            <div class="draft-name">${rel.name}${isOwned ? ' ✓' : ''}</div>
            <div class="draft-desc">${rel.desc}</div>
            <div class="draft-tags">${rel.tags.map((t) => `<span class="synergy-tag">${t}</span>`).join('')}</div>
          `;
          card.addEventListener('click', () => {
            if (this.draftPicked) return;
            this.draftPicked = true;
            BF.sound.relicForge();
            eng.addRelic(rel.id);
            this.renderForgeWorkshop();
          });
          this.els.relicDraftGrid.appendChild(card);
        });
      }

      // Render Enchant Palette
      this.els.enchantPalette.innerHTML = '';
      Object.values(BF.HOLE_ENCHANTS).forEach((enc) => {
        const btn = document.createElement('button');
        btn.className = `enchant-opt${this.selectedEnchant === enc.id ? ' selected' : ''}`;
        btn.innerHTML = `<span>${enc.icon}</span><span>${enc.name}</span><span style="color:#facc15">${enc.cost}◈</span>`;
        btn.addEventListener('click', () => {
          BF.sound.uiClick();
          this.selectedEnchant = enc.id;
          this.renderForgeWorkshop();
        });
        this.els.enchantPalette.appendChild(btn);
      });

      const activeEnc = BF.HOLE_ENCHANTS[this.selectedEnchant];
      this.els.enchantInfoPanel.innerHTML = `
        <div class="enchant-info-title">${activeEnc.icon} ${activeEnc.name}（${activeEnc.cost} 矿金）</div>
        <div class="enchant-info-desc">${activeEnc.desc}<br /><span style="color:#bba68e">点击左侧任意矿洞即可永久附魔（再次附魔可替换）。</span></div>
      `;

      // Render 3x3 Mini Enchant Board
      this.els.enchantMiniBoard.innerHTML = '';
      eng.holes.forEach((hole, idx) => {
        const cell = document.createElement('button');
        cell.className = 'mini-hole';
        if (hole.enchant) cell.dataset.enchant = hole.enchant;
        const encDef = hole.enchant ? BF.HOLE_ENCHANTS[hole.enchant] : null;
        cell.innerHTML = encDef
          ? `<span style="font-size:15px">${encDef.icon}</span><span>${encDef.short}</span>`
          : `<span style="opacity:.45">${BF.HOLE_KEY_LABELS[idx]}</span><span style="font-size:10px;opacity:.6">普通洞</span>`;
        cell.addEventListener('click', () => {
          if (eng.enchantHole(idx, this.selectedEnchant)) {
            this.renderForgeWorkshop();
          } else {
            BF.sound.miss();
          }
        });
        this.els.enchantMiniBoard.appendChild(cell);
      });
    }

    // ================= RESULT MODAL =================
    openResultModal(info) {
      const eng = this.engine;
      this.els.resultKicker.textContent = info.won ? 'FORGE CONQUERED' : `STOPPED AT WAVE ${eng.waveNum}`;
      this.els.resultTitle.textContent = info.won ? '👑 锻炉主宰 · 通关成功！' : '锻炉熄火 · 差一点点！';
      this.els.resultSub.textContent = info.reason;

      this.els.resultStatsGrid.innerHTML = `
        <div class="result-stat">
          <div class="result-stat-val">${eng.totalScore.toLocaleString()}</div>
          <div class="result-stat-lbl">本局总积分</div>
        </div>
        <div class="result-stat">
          <div class="result-stat-val">${eng.maxCombo}</div>
          <div class="result-stat-lbl">最高连击</div>
        </div>
        <div class="result-stat">
          <div class="result-stat-val">${eng.snapsTotal}</div>
          <div class="result-stat-lbl">精准暴击</div>
        </div>
        <div class="result-stat">
          <div class="result-stat-val">${eng.chainsTotal}</div>
          <div class="result-stat-lbl">连锁打击</div>
        </div>
      `;

      if (eng.relics.length === 0) {
        this.els.resultRelicList.innerHTML = '<span class="relic-empty">未获得圣物</span>';
      } else {
        this.els.resultRelicList.innerHTML = eng.relics
          .map((item) => {
            const d = BF.getRelicDef(item.id);
            return d ? `<span class="relic-chip" data-rarity="${d.rarity}">${d.icon} ${d.name}</span>` : '';
          })
          .join('');
      }

      this.els.resultActions.innerHTML = '';
      if (info.endlessOption) {
        const btnEndless = document.createElement('button');
        btnEndless.className = 'btn-primary btn-lg';
        btnEndless.textContent = '继续挑战「无尽超载」∞';
        btnEndless.addEventListener('click', () => {
          BF.sound.relicForge();
          this.els.modalResult.classList.add('hidden');
          eng.continueEndless();
        });
        this.els.resultActions.appendChild(btnEndless);
      }

      const btnAgain = document.createElement('button');
      btnAgain.className = info.endlessOption ? 'btn-secondary' : 'btn-primary btn-lg';
      btnAgain.textContent = '再来一局 ⚒';
      btnAgain.addEventListener('click', () => {
        BF.sound.relicForge();
        this.hideAllModals();
        eng.startNewRun(eng.mode, eng.hammerId);
      });
      this.els.resultActions.appendChild(btnAgain);

      const btnMenu = document.createElement('button');
      btnMenu.className = 'btn-ghost';
      btnMenu.textContent = '返回主菜单';
      btnMenu.addEventListener('click', () => {
        BF.sound.uiClick();
        this.returnToTitle();
      });
      this.els.resultActions.appendChild(btnMenu);

      this.els.modalResult.classList.remove('hidden');
    }
  }

  BF.UIController = UIController;
})(window);
