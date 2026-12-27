const SOUND_FILES = {
  capture: './assets/sounds/capture.mp3',
  castle: './assets/sounds/castle.mp3',
  gameEnd: './assets/sounds/game-end.mp3',
  gameStart: './assets/sounds/game-start.mp3',
  moveCheck: './assets/sounds/move-check.mp3',
  moveOpponent: './assets/sounds/move-opponent.mp3',
  moveSelf: './assets/sounds/move-self.mp3',
  promote: './assets/sounds/promote.mp3'
};

export const SoundFX = {
  enabled: true,
  ctx: null,
  audioCache: {},

  ensureCtx() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  },

  preload() {
    Object.entries(SOUND_FILES).forEach(([key, url]) => {
      if (this.audioCache[key]) return;
      try {
        const audio = new Audio(url);
        audio.preload = 'auto';
        this.audioCache[key] = audio;
      } catch (_) {}
    });
  },

  playFile(key, volume = 0.8) {
    if (!this.enabled) return false;
    const url = SOUND_FILES[key];
    if (!url) return false;

    try {
      if (!this.audioCache[key]) {
        const audio = new Audio(url);
        audio.preload = 'auto';
        this.audioCache[key] = audio;
      }
      const base = this.audioCache[key];
      if (base.error) return false;
      const clone = base.cloneNode();
      clone.volume = volume;
      const p = clone.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
      return true;
    } catch (_) {
      return false;
    }
  },

  crit() {
    try {
      const ctx = this.ensureCtx();
      if (!ctx) return;

      const now = ctx.currentTime;

      // Резкий «металлический» удар
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(520, now);
      osc1.frequency.exponentialRampToValueAtTime(140, now + 0.14);
      gain1.gain.setValueAtTime(0.18, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc1.connect(gain1).connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.17);

      // Высокий «звон» крита
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(1180, now + 0.02);
      osc2.frequency.exponentialRampToValueAtTime(1760, now + 0.13);
      gain2.gain.setValueAtTime(0.12, now + 0.02);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc2.connect(gain2).connect(ctx.destination);
      osc2.start(now + 0.02);
      osc2.stop(now + 0.23);
    } catch (_) {}
  },

  woodKnock(freq = 720, gainVal = 0.2, duration = 0.04, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;

    const bufLen = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.18));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(3.2, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(gainVal, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 0.42, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.2, now + duration * 1.4);

    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(gainVal * 0.55, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + duration * 1.4);

    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration * 1.5);
  },

  gameStart() {
    if (!this.enabled) return;
    if (this.playFile('gameStart', 0.8)) return;
    this.woodKnock(620, 0.14, 0.035, 0);
  },

  move(isOpponent = false) {
    if (!this.enabled) return;
    const key = isOpponent ? 'moveOpponent' : 'moveSelf';
    if (this.playFile(key, 0.82)) return;
    this.woodKnock(isOpponent ? 690 : 760, 0.22, 0.036, 0);
  },

  castle() {
    if (!this.enabled) return;
    if (this.playFile('castle', 0.85)) return;
    this.woodKnock(740, 0.2, 0.035, 0);
    this.woodKnock(640, 0.18, 0.035, 0.06);
  },

  check() {
    if (!this.enabled) return;
    if (this.playFile('moveCheck', 0.88)) return;
    this.woodKnock(940, 0.26, 0.045, 0);
  },

  promote() {
    if (!this.enabled) return;
    if (this.playFile('promote', 0.88)) return;
    this.woodKnock(660, 0.16, 0.04, 0);
    this.woodKnock(990, 0.16, 0.05, 0.08);
  },

  attack(crit = false) {
    if (!this.enabled) return;
    if (this.playFile('capture', 0.9)) return;
    this.woodKnock(crit ? 640 : 520, crit ? 0.3 : 0.25, 0.048, 0);
    if (crit) this.woodKnock(880, 0.16, 0.032, 0.045);
  },

  kill() {
    if (!this.enabled) return;
    if (this.playFile('capture', 0.95)) return;
    this.woodKnock(430, 0.28, 0.055, 0);
    this.woodKnock(310, 0.2, 0.06, 0.06);
  },

  gameEnd() {
    if (!this.enabled) return;
    if (this.playFile('gameEnd', 0.9)) return;
    [520, 650, 780, 1040].forEach((f, i) => this.woodKnock(f, 0.14, 0.045, i * 0.1));
  },

  victory() {
    this.gameEnd();
  },

  heal() {
    if (!this.enabled) return;
    this.woodKnock(620, 0.11, 0.035, 0);
    this.woodKnock(810, 0.11, 0.035, 0.07);
  },

  buy() {
    if (!this.enabled) return;
    this.woodKnock(840, 0.13, 0.03, 0);
  },

  fire() {
    if (!this.enabled) return;
    this.woodKnock(290, 0.22, 0.06, 0);
  }
};