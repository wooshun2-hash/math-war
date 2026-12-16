// Lightweight Web Audio API Synthesizer for Math War Big-Screen SFX (0 external files, 0 KB assets)
export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.masterVolume = 0.55;
    this.bgm = null;
    try {
      this.muted = localStorage.getItem('mathwar_sfx_muted') === '1';
    } catch {
      // ignore
    }
    this._bindUnlock();
  }

  attachBgm(bgm) {
    this.bgm = bgm;
  }

  _bindUnlock() {
    const unlock = () => {
      this._ensureCtx();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(m) {
    this.muted = Boolean(m);
    try {
      localStorage.setItem('mathwar_sfx_muted', this.muted ? '1' : '0');
    } catch {
      // ignore
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    if (!this.muted) this.playArmyUpgrade();
    return this.muted;
  }

  _tone(freq, startOffset, duration, { type = 'triangle', gain = 0.28, slideTo = null, attack = 0.02 } = {}) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + duration);
    }
    const peak = Math.max(0.001, gain * this.masterVolume);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  _noise(startOffset, duration, { gain = 0.25, filterFreq = 800, filterType = 'lowpass', slideFreq = null } = {}) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime + startOffset;
    const bufSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, t0);
    if (slideFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, slideFreq), t0 + duration);
    }

    const g = ctx.createGain();
    const peak = Math.max(0.001, gain * this.masterVolume);
    g.gain.setValueAtTime(peak, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  // Dragon / Baron Appears: Deep epic war horn
  playObjStart(isBaron = false) {
    this.bgm?.duck(1800, 0.28);
    if (isBaron) {
      // Deep arcane Baron horn (C2 -> G2 -> Eb3)
      this._tone(65.4, 0, 1.35, { type: 'sawtooth', gain: 0.24, attack: 0.12 });
      this._tone(130.8, 0.05, 1.3, { type: 'sawtooth', gain: 0.18, attack: 0.12 });
      this._tone(196.0, 0.28, 1.05, { type: 'triangle', gain: 0.22, attack: 0.08 });
      this._tone(311.1, 0.52, 0.95, { type: 'triangle', gain: 0.18, attack: 0.08 });
      this._noise(0, 0.9, { gain: 0.18, filterFreq: 320, slideFreq: 900 });
    } else {
      // Infernal Dragon roar horn (D2 -> A2 -> F3)
      this._tone(73.4, 0, 1.1, { type: 'sawtooth', gain: 0.22, attack: 0.09 });
      this._tone(146.8, 0.04, 1.05, { type: 'sawtooth', gain: 0.17, attack: 0.09 });
      this._tone(220.0, 0.24, 0.85, { type: 'triangle', gain: 0.2, attack: 0.06 });
      this._noise(0.05, 0.75, { gain: 0.22, filterFreq: 900, slideFreq: 220 });
    }
  }

  // Dragon / Baron Slain: Heroic victory fanfare
  playObjWin(isBaron = false) {
    this.bgm?.duck(1600, 0.3);
    const notes = isBaron ? [261.6, 329.6, 392.0, 523.3, 659.3] : [293.7, 370.0, 440.0, 587.3];
    notes.forEach((f, i) => {
      this._tone(f, i * 0.09, 0.55, { type: 'triangle', gain: 0.24, attack: 0.02 });
      this._tone(f * 0.5, i * 0.09, 0.6, { type: 'sawtooth', gain: 0.09, attack: 0.03 });
    });
    this._noise(0.15, 0.55, { gain: 0.14, filterFreq: 2600, filterType: 'highpass' });
  }

  // 5-Streak Golden Elite Knight Summon: Sparkling golden chime
  playHeroSummon() {
    const notes = [587.3, 784.0, 987.8, 1174.7];
    notes.forEach((f, i) => {
      this._tone(f, i * 0.065, 0.42, { type: 'sine', gain: 0.22, attack: 0.01 });
      this._tone(f * 2, i * 0.065, 0.25, { type: 'triangle', gain: 0.08, attack: 0.01 });
    });
  }

  // Homeroom Teacher Ultimate: Thunderous shockwave purge
  playUltimate() {
    this.bgm?.duck(1500, 0.28);
    this._tone(110, 0, 0.95, { type: 'sawtooth', gain: 0.3, slideTo: 28, attack: 0.01 });
    this._tone(440, 0.04, 0.45, { type: 'triangle', gain: 0.18, slideTo: 110, attack: 0.01 });
    this._noise(0, 0.9, { gain: 0.35, filterFreq: 2200, slideFreq: 180 });
  }

  // Tower Destroyed: Heavy stone collapse boom
  playTowerDestroy() {
    this._tone(95, 0, 0.72, { type: 'sine', gain: 0.32, slideTo: 24, attack: 0.01 });
    this._noise(0, 0.7, { gain: 0.3, filterFreq: 680, slideFreq: 110 });
  }

  // Team EXP Whole-Army Level Up: Bright uplifting chime
  playArmyUpgrade() {
    this._tone(440, 0, 0.22, { type: 'triangle', gain: 0.18, attack: 0.01 });
    this._tone(659.3, 0.1, 0.36, { type: 'triangle', gain: 0.22, attack: 0.01 });
  }

  // Match Start: Battle horn
  playMatchStart() {
    this._tone(196.0, 0, 0.35, { type: 'sawtooth', gain: 0.18, attack: 0.03 });
    this._tone(293.7, 0.22, 0.65, { type: 'sawtooth', gain: 0.22, attack: 0.03 });
    this._tone(392.0, 0.22, 0.65, { type: 'triangle', gain: 0.2, attack: 0.03 });
  }

  // Match End: Grand fanfare
  playMatchEnd() {
    const chord = [261.6, 329.6, 392.0, 523.3];
    chord.forEach((f, i) => {
      this._tone(f, i * 0.11, 1.1, { type: 'triangle', gain: 0.22, attack: 0.02 });
    });
    this._tone(130.8, 0.33, 1.2, { type: 'sawtooth', gain: 0.14, attack: 0.04 });
  }
}

// Lightweight Sequential Looping BGM Player for Big Screen (HTML5 Audio, 0 WebGL impact)
export class BgmPlayer {
  constructor(tracks = ['/assets/audio/bgm1.mp3', '/assets/audio/bgm2.mp3']) {
    this.tracks = tracks;
    this.trackIndex = 0;
    this.baseVolume = 0.34;
    this.muted = false;
    this.shouldPlay = false;
    this.pendingUnlock = false;
    this.duckFactor = 1;
    this._duckTimer = null;
    this._fadeTimer = null;
    this._lastStatus = null;
    this.audio = null;

    try {
      this.muted = localStorage.getItem('mathwar_bgm_muted') === '1';
    } catch {
      // ignore
    }
    this._bindUnlock();
  }

  _ensureAudio() {
    if (this.audio) return this.audio;
    const a = new Audio();
    a.preload = 'none';
    a.volume = 0;
    a.src = this.tracks[this.trackIndex];
    a.addEventListener('ended', () => {
      this.trackIndex = (this.trackIndex + 1) % this.tracks.length;
      a.src = this.tracks[this.trackIndex];
      a.currentTime = 0;
      if (this.shouldPlay && !this.muted) {
        a.volume = this._targetVolume();
        a.play().catch(() => {
          this.pendingUnlock = true;
        });
      }
    });
    this.audio = a;
    return a;
  }

  _targetVolume() {
    return Math.max(0, Math.min(1, this.baseVolume * this.duckFactor));
  }

  _bindUnlock() {
    const tryUnlock = () => {
      if (!this.pendingUnlock || !this.shouldPlay || this.muted) return;
      this.pendingUnlock = false;
      this._startPlayback(450);
    };
    window.addEventListener('pointerdown', tryUnlock, { passive: true });
    window.addEventListener('keydown', tryUnlock, { passive: true });
  }

  _clearFade() {
    if (this._fadeTimer) {
      clearInterval(this._fadeTimer);
      this._fadeTimer = null;
    }
  }

  _fadeTo(targetVol, durationMs = 500, onDone = null) {
    const a = this.audio;
    if (!a) {
      if (onDone) onDone();
      return;
    }
    this._clearFade();
    const startVol = a.volume;
    const diff = targetVol - startVol;
    if (durationMs <= 0 || Math.abs(diff) < 0.005) {
      a.volume = Math.max(0, Math.min(1, targetVol));
      if (onDone) onDone();
      return;
    }
    const steps = Math.max(1, Math.round(durationMs / 30));
    let step = 0;
    this._fadeTimer = setInterval(() => {
      step++;
      const t = Math.min(1, step / steps);
      a.volume = Math.max(0, Math.min(1, startVol + diff * t));
      if (t >= 1) {
        this._clearFade();
        if (onDone) onDone();
      }
    }, 30);
  }

  _startPlayback(fadeMs = 600) {
    if (this.muted || !this.shouldPlay) return;
    const a = this._ensureAudio();
    const target = this._targetVolume();
    if (!a.paused) {
      this._fadeTo(target, fadeMs);
      return;
    }
    a.volume = 0;
    const p = a.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        this.pendingUnlock = false;
        if (this.shouldPlay && !this.muted) {
          this._fadeTo(this._targetVolume(), fadeMs);
        } else {
          a.pause();
        }
      }).catch(() => {
        this.pendingUnlock = true;
      });
    } else {
      this._fadeTo(target, fadeMs);
    }
  }

  _stopPlayback(fadeMs = 500, resetTrack = false) {
    this.pendingUnlock = false;
    if (!this.audio) {
      if (resetTrack) this.trackIndex = 0;
      return;
    }
    const a = this.audio;
    if (a.paused) {
      if (resetTrack) {
        this.trackIndex = 0;
        a.src = this.tracks[0];
        a.currentTime = 0;
      }
      return;
    }
    this._fadeTo(0, fadeMs, () => {
      if (!this.shouldPlay || this.muted) {
        a.pause();
        if (resetTrack) {
          this.trackIndex = 0;
          a.src = this.tracks[0];
          a.currentTime = 0;
        }
      }
    });
  }

  setMatchStatus(status) {
    if (status === this._lastStatus) return;
    this._lastStatus = status;
    if (status === 'playing') {
      this.shouldPlay = true;
      if (!this.muted) this._startPlayback(650);
    } else if (status === 'paused' || status === 'plan') {
      this.shouldPlay = false;
      this._stopPlayback(450, false);
    } else {
      // lobby or ended
      this.shouldPlay = false;
      this._stopPlayback(600, true);
    }
  }

  duck(durationMs = 1600, factor = 0.3) {
    if (!this.audio || this.audio.paused || this.muted || !this.shouldPlay) return;
    this.duckFactor = factor;
    this._fadeTo(this._targetVolume(), 160);
    if (this._duckTimer) clearTimeout(this._duckTimer);
    this._duckTimer = setTimeout(() => {
      this._duckTimer = null;
      this.duckFactor = 1;
      if (this.shouldPlay && !this.muted && this.audio && !this.audio.paused) {
        this._fadeTo(this._targetVolume(), 550);
      }
    }, durationMs);
  }

  setMuted(m) {
    this.muted = Boolean(m);
    try {
      localStorage.setItem('mathwar_bgm_muted', this.muted ? '1' : '0');
    } catch {
      // ignore
    }
    if (this.muted) {
      this._stopPlayback(250, false);
    } else if (this.shouldPlay) {
      this._startPlayback(400);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }
}
