(function (global) {
  'use strict';
  const BF = (global.BonkForge = global.BonkForge || {});

  // D minor pentatonic (D5 -> C7) — harmonizes in-key with the Dm soundtrack!
  const PENTA_DM = [
    587.33, 698.46, 783.99, 880.0, 1046.5,
    1174.66, 1396.91, 1567.98, 1760.0, 2093.0,
  ];

  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  // 4-bar chord progression (64 sixteenth-note steps): Dm7 -> BbMaj7 -> Gm7 -> A7
  const BARS = [
    { root: 38, chord: [62, 65, 69, 72] }, // Bar 0: Dm7 (D2)
    { root: 34, chord: [62, 65, 69, 70] }, // Bar 1: BbMaj7 (Bb1)
    { root: 31, chord: [62, 67, 70, 74] }, // Bar 2: Gm7 (G1)
    { root: 33, chord: [64, 67, 69, 73] }, // Bar 3: A7 (A1)
  ];

  // Boss minor-metal progression: Dm -> Eb -> C -> A7 (Phrygian tension!)
  const BOSS_BARS = [
    { root: 38, chord: [62, 65, 69, 74] },
    { root: 39, chord: [63, 67, 70, 75] },
    { root: 36, chord: [60, 64, 67, 72] },
    { root: 33, chord: [61, 64, 69, 73] },
  ];

  // Funky 16-step octave bass offsets (semitones above bar root, null = rest)
  const BASS_GROOVE = [0, null, 0, 12, null, 0, 7, null, 0, null, 10, 12, null, 7, 5, null];
  const BASS_BOSS   = [0, 0, 12, 0, 0, 7, 10, 0, 0, 0, 12, 7, 10, 7, 5, 3];
  const BASS_FEVER  = [0, 12, 0, 12, 7, 12, 10, 12, 0, 12, 7, 12, 10, 12, 15, 12];

  // Staccato funk chord stabs (steps within a 16-step bar)
  const CHORD_STABS = new Set([0, 3, 6, 10, 14]);

  // 64-step catchy arcade lead melody (MIDI notes, null = rest)
  const LEAD_MELODY = [
    // Bar 0 (Dm7)
    74, null, 77, null, 81, null, 79, 77, 74, null, 72, 74, null, 77, 79, null,
    // Bar 1 (BbMaj7)
    81, null, 86, null, 84, null, 81, 79, 77, null, 74, null, 77, 79, 81, null,
    // Bar 2 (Gm7)
    79, null, 82, null, 86, null, 84, 82, 79, null, 77, 79, null, 81, 82, null,
    // Bar 3 (A7 turnaround)
    81, null, 79, 77, 76, null, 79, null, 81, 84, 85, null, 88, null, 85, null,
  ];

  // Intense Boss / Fever rapid synth arpeggio hook (64 steps)
  const BOSS_LEAD = [
    74, 77, 81, 74, 86, 81, 77, 81, 74, 77, 81, 84, 86, 84, 81, 77,
    75, 79, 82, 75, 87, 82, 79, 82, 75, 79, 82, 86, 87, 86, 82, 79,
    72, 76, 79, 72, 84, 79, 76, 79, 72, 76, 79, 82, 84, 82, 79, 76,
    73, 76, 81, 85, 88, 85, 81, 76, 81, 85, 88, 91, 93, null, 88, null,
  ];

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.sfxBus = null;
      this.bgmBus = null;
      this.bgmFilter = null;
      this.noiseBuffer = null;

      this.enabled = true;      // SFX master toggle
      this.musicEnabled = true; // Adaptive BGM toggle

      // Adaptive BGM state
      this.musicState = {
        mode: 'menu',     // 'menu' | 'play' | 'boss' | 'fever' | 'forge'
        combo: 0,
        slowMo: false,
      };
      this.stepIndex = 0;
      this.nextStepTime = 0;
      this.schedulerId = null;
      this.lastBeatTime = 0;
      this.currentBpm = 128;
    }

    ensure() {
      if (!this.ctx) {
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();

        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -12;
        comp.knee.value = 16;
        comp.ratio.value = 6;
        comp.attack.value = 0.003;
        comp.release.value = 0.11;

        const master = this.ctx.createGain();
        master.gain.value = 0.58;
        master.connect(comp);
        comp.connect(this.ctx.destination);
        this.master = master;

        // Separate SFX bus so SFX stays crisp even when BGM is muted
        const sfxBus = this.ctx.createGain();
        sfxBus.gain.value = this.enabled ? 0.92 : 0;
        sfxBus.connect(master);
        this.sfxBus = sfxBus;

        // BGM bus with real-time dynamic lowpass filter (for Bullet-Time / Forge warmth!)
        const bgmFilter = this.ctx.createBiquadFilter();
        bgmFilter.type = 'lowpass';
        bgmFilter.frequency.value = 14000;
        bgmFilter.Q.value = 1.2;

        const bgmBus = this.ctx.createGain();
        bgmBus.gain.value = this.musicEnabled ? 0.44 : 0;
        bgmBus.connect(bgmFilter);
        bgmFilter.connect(master);
        this.bgmBus = bgmBus;
        this.bgmFilter = bgmFilter;

        // Pre-bake 0.5s white noise buffer
        const sr = this.ctx.sampleRate;
        const buf = this.ctx.createBuffer(1, Math.floor(sr * 0.5), sr);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        this.noiseBuffer = buf;

        this.startMusicScheduler();
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggle() {
      this.enabled = !this.enabled;
      if (this.sfxBus && this.ctx) {
        this.sfxBus.gain.setTargetAtTime(this.enabled ? 0.92 : 0, this.ctx.currentTime, 0.02);
      }
      if (this.enabled) this.uiClick();
      return this.enabled;
    }

    toggleMusic() {
      this.musicEnabled = !this.musicEnabled;
      this.ensure();
      if (this.bgmBus && this.ctx) {
        const target = this.musicEnabled ? this._targetBgmGain() : 0;
        this.bgmBus.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
      }
      if (this.enabled) this.uiClick();
      return this.musicEnabled;
    }

    _targetBgmGain() {
      const m = this.musicState.mode;
      if (m === 'menu' || m === 'forge') return 0.28;
      if (m === 'fever') return 0.52;
      if (m === 'boss') return 0.48;
      return 0.44;
    }

    setMusicState(mode, combo = 0, slowMo = false) {
      const prevMode = this.musicState.mode;
      const prevSlow = this.musicState.slowMo;
      this.musicState.mode = mode;
      this.musicState.combo = combo;
      this.musicState.slowMo = slowMo;

      if (!this.ctx || !this.bgmFilter || !this.bgmBus) return;
      const now = this.ctx.currentTime;

      if (prevMode !== mode || prevSlow !== slowMo) {
        const cutoff = slowMo
          ? 520
          : mode === 'menu' || mode === 'forge'
            ? 1900
            : mode === 'fever'
              ? 16500
              : 13500;
        this.bgmFilter.frequency.setTargetAtTime(cutoff, now, 0.09);

        const vol = this.musicEnabled ? this._targetBgmGain() : 0;
        this.bgmBus.gain.setTargetAtTime(vol, now, 0.08);
      }
    }

    getBeatPulse() {
      if (!this.ctx || !this.musicEnabled || this.ctx.state !== 'running') return 0;
      const beatSec = 60 / this.currentBpm;
      const elapsed = this.ctx.currentTime - this.lastBeatTime;
      if (elapsed < 0 || elapsed > beatSec) return 0;
      return Math.pow(Math.max(0, 1 - elapsed / beatSec), 2.4);
    }

    // ================= ADAPTIVE BGM SEQUENCER =================
    startMusicScheduler() {
      if (this.schedulerId) return;
      this.nextStepTime = this.ctx.currentTime + 0.06;
      this.schedulerId = global.setInterval(() => this._scheduleLoop(), 25);
    }

    _scheduleLoop() {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const lookahead = 0.12;

      // Prevent catch-up burst after background tab throttling
      if (this.nextStepTime < this.ctx.currentTime - 0.25) {
        this.nextStepTime = this.ctx.currentTime + 0.04;
      }

      while (this.nextStepTime < this.ctx.currentTime + lookahead) {
        this._scheduleStep(this.stepIndex, this.nextStepTime);
        const bpm = this._getCurrentBpm();
        this.currentBpm = bpm;
        const sixteenthDur = 60 / bpm / 4;
        this.nextStepTime += sixteenthDur;
        this.stepIndex = (this.stepIndex + 1) % 64;
      }
    }

    _getCurrentBpm() {
      const { mode, combo, slowMo } = this.musicState;
      let bpm = 128;
      if (mode === 'menu' || mode === 'forge') bpm = 106;
      else if (mode === 'fever') bpm = 142;
      else if (mode === 'boss') bpm = 136;
      else bpm = 128 + Math.min(10, Math.floor(combo / 6) * 2);

      if (slowMo) bpm *= 0.72;
      return bpm;
    }

    _scheduleStep(step, t) {
      if (!this.musicEnabled) return;
      const { mode, combo } = this.musicState;
      const barIdx = Math.floor(step / 16);
      const local = step % 16;
      const isBoss = mode === 'boss';
      const isFever = mode === 'fever';
      const isChill = mode === 'menu' || mode === 'forge';
      const bar = (isBoss ? BOSS_BARS : BARS)[barIdx];
      const sixteenth = 60 / this._getCurrentBpm() / 4;

      if (local % 4 === 0) {
        this.lastBeatTime = t;
      }

      // 1. KICK DRUM
      if (!isChill) {
        const kickHit =
          local % 4 === 0 ||
          ((isBoss || isFever) && (local === 10 || (barIdx === 3 && local === 14)));
        if (kickHit) this._bgmKick(t, isFever ? 0.85 : isBoss ? 0.78 : 0.68);
      } else if (local === 0 || local === 10) {
        // Gentle workshop lounge pulse
        this._bgmKick(t, 0.34);
      }

      // 2. SNARE / CLAP + BAR-4 FILL
      if (!isChill) {
        if (local === 4 || local === 12) {
          this._bgmSnare(t, isFever ? 0.56 : 0.44);
        } else if (barIdx === 3 && local >= 13 && (combo >= 5 || isBoss || isFever)) {
          // Exciting snare fill into Bar 1!
          this._bgmSnare(t, 0.25 + (local - 12) * 0.1);
        }
      }

      // 3. HI-HATS & FORGE ANVIL PERCUSSION
      if (isChill) {
        if (local % 4 === 2) this._bgmHat(t, 0.08, false);
      } else {
        const denseHats = combo >= 5 || isBoss || isFever;
        if (local % 4 === 2) {
          this._bgmHat(t, isFever ? 0.22 : 0.16, isFever && local === 14);
        } else if (denseHats && local % 2 === 1) {
          this._bgmHat(t, 0.08, false);
        }
        // Signature metallic Forge Anvil ping on strong accents!
        if ((isBoss || isFever) && (local === 0 || local === 6)) {
          this._bgmAnvil(t, isFever ? 0.14 : 0.11);
        }
      }

      // 4. GROOVY SYNTH BASSLINE
      const bassPattern = isFever ? BASS_FEVER : isBoss ? BASS_BOSS : BASS_GROOVE;
      const bassOff = bassPattern[local];
      if (bassOff !== null && (!isChill || local === 0 || local === 6 || local === 10)) {
        const freq = midiToFreq(bar.root + bassOff);
        this._bgmBass(t, freq, sixteenth * (isFever ? 0.88 : 1.15), isBoss || isFever);
      }

      // 5. FUNKY CHORD STABS (Warm pad in chill, punchy brass/clav stabs in play!)
      if (isChill) {
        if (local === 0) {
          this._bgmChord(t, bar.chord, sixteenth * 12, 0.065, 'triangle', 1200);
        }
      } else if (CHORD_STABS.has(local) && (combo >= 4 || isFever || isBoss || mode === 'play')) {
        const intensity = isFever ? 0.12 : combo >= 5 || isBoss ? 0.095 : 0.055;
        this._bgmChord(
          t,
          bar.chord,
          sixteenth * (local === 0 ? 1.8 : 1.1),
          intensity,
          isFever || isBoss ? 'sawtooth' : 'triangle',
          isFever ? 4200 : combo >= 5 ? 2900 : 1800
        );
      }

      // 6. SOARING ARCADE LEAD HOOK (Unlocks at Combo >= 10, Boss, or Fever — plus soft tease on play!)
      if (!isChill) {
        const useBossLead = isBoss || isFever;
        const leadMidi = (useBossLead ? BOSS_LEAD : LEAD_MELODY)[step];
        const playLead = isFever || isBoss || combo >= 10 || (combo >= 5 && barIdx % 2 === 1);
        if (leadMidi && playLead) {
          const leadFreq = midiToFreq(leadMidi);
          const vol = isFever ? 0.14 : isBoss ? 0.12 : 0.1;
          this._bgmLead(t, leadFreq, sixteenth * (useBossLead ? 0.85 : 1.65), vol, isFever);
          // Built-in dotted-eighth echo tap for huge arcade width!
          this._bgmLead(t + sixteenth * 3, leadFreq, sixteenth * 0.9, vol * 0.34, isFever);
        }
      }
    }

    _bgmKick(t, vol) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(155, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.085);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g);
      g.connect(this.bgmBus);
      o.start(t);
      o.stop(t + 0.18);
    }

    _bgmSnare(t, vol) {
      // Snappy body
      const o = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(220, t);
      o.frequency.exponentialRampToValueAtTime(110, t + 0.07);
      og.gain.setValueAtTime(vol * 0.55, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      o.connect(og);
      og.connect(this.bgmBus);
      o.start(t);
      o.stop(t + 0.11);

      // Crisp noise clap
      if (!this.noiseBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.setValueAtTime(1500, t);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.68, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      src.connect(f);
      f.connect(ng);
      ng.connect(this.bgmBus);
      src.start(t);
      src.stop(t + 0.14);
    }

    _bgmHat(t, vol, open) {
      if (!this.noiseBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.setValueAtTime(7200, t);
      const g = this.ctx.createGain();
      const dur = open ? 0.16 : 0.042;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f);
      f.connect(g);
      g.connect(this.bgmBus);
      src.start(t);
      src.stop(t + dur + 0.01);
    }

    _bgmAnvil(t, vol) {
      [1174.66, 1785, 2410].forEach((freq, i) => {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(vol / (i + 1), t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
        o.connect(g);
        g.connect(this.bgmBus);
        o.start(t);
        o.stop(t + 0.12);
      });
    }

    _bgmBass(t, freq, dur, gritty) {
      const o = this.ctx.createOscillator();
      const f = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(freq, t);
      f.type = 'lowpass';
      f.Q.value = gritty ? 5.2 : 3.2;
      f.frequency.setValueAtTime(gritty ? 1450 : 920, t);
      f.frequency.exponentialRampToValueAtTime(gritty ? 240 : 180, t + dur);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gritty ? 0.34 : 0.28, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o.connect(f);
      f.connect(g);
      g.connect(this.bgmBus);
      o.start(t);
      o.stop(t + dur + 0.02);
    }

    _bgmChord(t, midiNotes, dur, vol, type, cutoff) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(cutoff, t);
      f.frequency.exponentialRampToValueAtTime(Math.max(320, cutoff * 0.35), t + dur);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      f.connect(g);
      g.connect(this.bgmBus);

      midiNotes.forEach((m) => {
        const o = this.ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(midiToFreq(m), t);
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 0.02);
      });
    }

    _bgmLead(t, freq, dur, vol, bright) {
      const o1 = this.ctx.createOscillator();
      const o2 = this.ctx.createOscillator();
      const f = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      o1.type = 'sawtooth';
      o2.type = 'square';
      o1.frequency.setValueAtTime(freq, t);
      o2.frequency.setValueAtTime(freq * 1.0045, t); // Fat detuned synth unison!

      f.type = 'lowpass';
      f.Q.value = 2.0;
      f.frequency.setValueAtTime(bright ? 5200 : 3200, t);
      f.frequency.exponentialRampToValueAtTime(950, t + dur);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      o1.connect(f);
      o2.connect(f);
      f.connect(g);
      g.connect(this.bgmBus);

      o1.start(t);
      o2.start(t);
      o1.stop(t + dur + 0.02);
      o2.stop(t + dur + 0.02);
    }

    // ================= TACTILE SFX VOICES =================
    _osc(type, f0, f1, dur, vol, delay = 0) {
      const ctx = this.ensure();
      if (!ctx || !this.enabled) return;
      const t = ctx.currentTime + delay;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      if (f1 && f1 !== f0) {
        o.frequency.exponentialRampToValueAtTime(Math.max(24, f1), t + dur);
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(this.sfxBus);
      o.start(t);
      o.stop(t + dur + 0.02);
    }

    _noise(dur, freq, q, vol, delay = 0, filterType = 'bandpass') {
      const ctx = this.ensure();
      if (!ctx || !this.enabled || !this.noiseBuffer) return;
      const t = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.setValueAtTime(freq, t);
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f);
      f.connect(g);
      g.connect(this.sfxBus);
      src.start(t);
      src.stop(t + dur + 0.01);
    }

    bonk(combo = 0, isSnap = false) {
      const note = PENTA_DM[Math.min(PENTA_DM.length - 1, Math.floor(combo / 2))];
      this._osc('sine', 210, 56, 0.11, 0.52);
      this._osc('triangle', note, note * 0.995, 0.15, isSnap ? 0.3 : 0.23);
      this._noise(0.045, 1800, 1.4, 0.16);
      if (isSnap) {
        this._osc('sine', note * 1.5, note * 2.0, 0.17, 0.2, 0.015);
      }
    }

    armorClang() {
      this._osc('square', 920, 740, 0.09, 0.17);
      this._osc('triangle', 1480, 1180, 0.12, 0.19);
      this._noise(0.07, 3200, 3.0, 0.22);
    }

    armorBreak() {
      this._osc('sawtooth', 760, 260, 0.15, 0.22);
      this._osc('triangle', 1320, 1980, 0.18, 0.22, 0.03);
      this._noise(0.12, 2600, 1.5, 0.24);
    }

    heavySlam() {
      this._osc('sine', 155, 30, 0.3, 0.68);
      this._osc('triangle', 275, 58, 0.22, 0.38);
      this._noise(0.17, 520, 0.9, 0.36, 0, 'lowpass');
      this._osc('sine', 698.46, 440, 0.15, 0.18, 0.02);
    }

    voltZap(chainIndex = 0) {
      const base = 740 + chainIndex * 145;
      this._osc('sawtooth', base, base * 1.48, 0.11, 0.2);
      this._osc('square', base * 0.5, base * 0.92, 0.09, 0.13, 0.02);
      this._noise(0.08, 4400, 2.5, 0.19);
    }

    emberBoom(chainDepth = 0) {
      const pitchBoost = Math.min(1.5, 1 + chainDepth * 0.15);
      this._osc('sine', 135 * pitchBoost, 28, 0.36, 0.6);
      this._noise(0.28, 760 * pitchBoost, 0.7, 0.4, 0, 'lowpass');
      this._osc('triangle', 340 * pitchBoost, 95, 0.19, 0.25, 0.015);
    }

    spikyOuch() {
      this._osc('sawtooth', 220, 115, 0.22, 0.24);
      this._osc('square', 165, 92, 0.22, 0.18, 0.03);
    }

    spikyParry() {
      this._osc('triangle', 698.46, 1396.91, 0.16, 0.28);
      this._osc('sine', 1046.5, 2093, 0.2, 0.22, 0.04);
      this._noise(0.06, 3800, 2.2, 0.18);
    }

    chronoSlow() {
      this._osc('sine', 1174.66, 587.33, 0.28, 0.24);
      this._osc('triangle', 1760, 880, 0.32, 0.18, 0.05);
      this._osc('sine', 1396.91, 1567.98, 0.24, 0.18, 0.12);
    }

    goldCoin() {
      this._osc('sine', 1396.91, 1760, 0.11, 0.22);
      this._osc('sine', 1760, 2349.32, 0.16, 0.2, 0.06);
    }

    twinSync() {
      this._osc('triangle', 587.33, 880, 0.16, 0.24);
      this._osc('sine', 880, 1174.66, 0.22, 0.24, 0.06);
      this._osc('sine', 1174.66, 1760, 0.24, 0.18, 0.12);
    }

    jackpot() {
      const notes = [587.33, 880, 1174.66, 1760];
      notes.forEach((f, i) => this._osc('triangle', f, f * 1.01, 0.18, 0.24, i * 0.045));
    }

    feverStart() {
      // Huge D-minor heroic brassy drop!
      const chord = [293.66, 349.23, 440, 587.33, 698.46, 880];
      chord.forEach((f, i) => {
        this._osc('sawtooth', f, f * 1.015, 0.48, 0.12, i * 0.035);
        this._osc('triangle', f * 2, f * 2, 0.38, 0.11, i * 0.035);
      });
      this._osc('sine', 146.83, 44, 0.42, 0.5);
    }

    feverPulse() {
      // Handled dynamically by the adaptive 142 BPM Fever BGM track!
    }

    bossHit() {
      this._osc('sine', 165, 42, 0.22, 0.52);
      this._osc('sawtooth', 440, 180, 0.14, 0.22);
      this._noise(0.09, 1900, 1.8, 0.24);
    }

    bossDefeat() {
      this._osc('sine', 130, 26, 0.55, 0.58);
      this._noise(0.45, 650, 0.7, 0.38, 0, 'lowpass');
      [587.33, 698.46, 880, 1174.66, 1760].forEach((f, i) => {
        this._osc('triangle', f, f, 0.32, 0.24, 0.12 + i * 0.07);
      });
    }

    miss() {
      this._osc('sine', 118, 72, 0.08, 0.14);
      this._noise(0.04, 520, 1.0, 0.08, 0, 'lowpass');
    }

    uiClick() {
      this._osc('triangle', 698.46, 587.33, 0.055, 0.14);
    }

    relicForge() {
      this._osc('triangle', 880, 1174.66, 0.18, 0.24);
      this._osc('sine', 1174.66, 1760, 0.26, 0.2, 0.06);
      this._noise(0.08, 3400, 2.4, 0.16);
    }

    waveClear() {
      [587.33, 698.46, 880, 1174.66].forEach((f, i) => {
        this._osc('triangle', f, f, 0.25, 0.22, i * 0.075);
      });
    }

    gameOver() {
      [440, 392, 349.23, 293.66].forEach((f, i) => {
        this._osc('triangle', f, f * 0.96, 0.28, 0.18, i * 0.11);
      });
    }
  }

  BF.sound = new SoundEngine();
})(window);
