// Звук: все эффекты и музыка синтезируются на лету через Web Audio (без файлов).
export class Audio {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.8, sfx: 0.8, music: 0.5, bells: 0.5 };
    this.bellsOn = true;
    this.last = {};
    this.voices = 0;
    this.night = 0;
    this.musicOn = true;
    const unlock = () => { this.unlock(); };
    addEventListener('pointerdown', unlock, { once: false, capture: true });
    addEventListener('keydown', unlock, { once: false, capture: true });
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain();
      this.sfx = ctx.createGain();
      this.musicBus = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      this.sfx.connect(this.master); this.musicBus.connect(this.master);
      // колокола — отдельная шина со своей громкостью и выключателем
      this.bellBus = ctx.createGain();
      this.bellBus.connect(this.sfx);
      this.master.connect(comp).connect(ctx.destination);
      // общий «зал»: короткая реверберация
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = this._impulse(1.6);
      this.revGain = ctx.createGain(); this.revGain.gain.value = 0.22;
      this.reverb.connect(this.revGain).connect(this.master);
      this.noiseBuf = this._noise(1.5);
      this.applyVolume();
      this._startMusic();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setVolume(k, v) { this.vol[k] = v; this.applyVolume(); }
  applyVolume() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
    this.bellBus.gain.setTargetAtTime(this.bellsOn ? this.vol.bells : 0, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.vol.music * 0.55, t, 0.3);
  }
  setBellsOn(on) { this.bellsOn = on; this.applyVolume(); }
  setNight(n) { this.night = n; }
  duck(on) { if (this.ctx) this.musicBus.gain.setTargetAtTime(on ? this.vol.music * 0.2 : this.vol.music * 0.55, this.ctx.currentTime, 0.2); }

  _noise(sec) {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * sec, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  _impulse(sec) {
    const ctx = this.ctx, n = ctx.sampleRate * sec;
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    }
    return b;
  }

  // ---- примитивы ----
  _env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dur);
  }
  tone({ type = 'sine', f = 440, f2 = null, dur = 0.2, a = 0.005, vol = 0.3, t = 0, rev = 0, bus = this.sfx, detune = 0 }) {
    const ctx = this.ctx, t0 = ctx.currentTime + t;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0); o.detune.value = detune;
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + a + dur);
    this._env(g, t0, a, vol, dur);
    o.connect(g).connect(bus);
    if (rev) { const r = ctx.createGain(); r.gain.value = rev; g.connect(r).connect(this.reverb); }
    o.start(t0); o.stop(t0 + a + dur + 0.05);
  }
  noise({ dur = 0.2, a = 0.003, vol = 0.3, t = 0, filter = 'bandpass', f = 1200, f2 = null, q = 1, rev = 0, bus = this.sfx }) {
    const ctx = this.ctx, t0 = ctx.currentTime + t;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const fl = ctx.createBiquadFilter(); fl.type = filter; fl.frequency.setValueAtTime(f, t0); fl.Q.value = q;
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + a + dur);
    const g = ctx.createGain();
    this._env(g, t0, a, vol, dur);
    s.connect(fl).connect(g).connect(bus);
    if (rev) { const r = ctx.createGain(); r.gain.value = rev; g.connect(r).connect(this.reverb); }
    s.start(t0, Math.random() * 0.8); s.stop(t0 + a + dur + 0.05);
  }

  /** Проиграть звук по имени. Частые звуки ограничены по частоте. */
  play(name, vol = 1) {
    if (!this.ctx || this.ctx.state !== 'running' || this.vol.sfx <= 0) return;
    if (name === 'bell' && (!this.bellsOn || this.vol.bells <= 0)) return;
    const now = this.ctx.currentTime;
    const minGap = GAPS[name] ?? 0.03;
    if (now - (this.last[name] ?? -1) < minGap) return;
    this.last[name] = now;
    const fn = SFX[name];
    if (fn) fn(this, vol, (x) => x * (0.92 + Math.random() * 0.16));
  }

  // ---- музыка ----
  _startMusic() {
    this.step = 0;
    this.nextT = this.ctx.currentTime + 0.3;
    this.bpm = 92;
    setInterval(() => this._schedule(), 60);
  }

  _schedule() {
    if (!this.ctx || this.ctx.state !== 'running' || this.vol.music <= 0) { if (this.ctx) this.nextT = this.ctx.currentTime + 0.1; return; }
    const ctx = this.ctx;
    while (this.nextT < ctx.currentTime + 0.25) {
      this._note(this.step, this.nextT - ctx.currentTime);
      const spb = 60 / (this.night > 0.5 ? 74 : this.bpm) / 2; // восьмые
      this.nextT += spb;
      this.step++;
    }
  }

  _note(step, t) {
    const night = this.night > 0.5;
    // D-дорийский днём, D-минор (эолийский) ночью
    const scale = night ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 3, 5, 7, 9, 10];
    const root = 146.83; // D3
    const deg = (d, oct = 0) => root * Math.pow(2, (scale[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + oct)) / 12);
    const bar = Math.floor(step / 8) % 8, s = step % 8;
    const chords = night ? [0, 5, 3, 4, 0, 5, 6, 4] : [0, 6, 3, 4, 0, 3, 6, 4];
    const ch = chords[bar];
    const bus = this.musicBus;
    // бурдон (волынка) — раз в такт
    if (s === 0) {
      this.tone({ type: 'sawtooth', f: deg(0, -1), dur: 2.4, a: 0.3, vol: 0.035, t, bus, rev: 0.4 });
      this.tone({ type: 'triangle', f: deg(ch, -1), dur: 2.0, a: 0.2, vol: 0.06, t, bus, rev: 0.3 });
    }
    // лютня: арпеджио аккорда
    const pattern = night ? [0, null, 2, null, 4, null, 2, 7] : [0, 4, 2, 4, 7, 4, 2, 4];
    const p = pattern[s];
    if (p != null) {
      const f = deg(ch + p);
      this.tone({ type: 'triangle', f: f * 2, dur: 0.5, a: 0.003, vol: 0.06, t, bus, rev: 0.35 });
      this.tone({ type: 'square', f: f * 2, dur: 0.12, a: 0.002, vol: 0.012, t, bus, detune: 6 });
    }
    // флейта-мелодия каждые 2 такта
    if ((bar % 2 === 1) && (s === 0 || s === 3 || s === 6)) {
      const m = [4, 2, 0, 5, 4, 2, 7, 6][(bar * 3 + s) % 8];
      this.tone({ type: 'sine', f: deg(ch + m, 1), dur: 0.55, a: 0.06, vol: 0.05, t, bus, rev: 0.5 });
    }
    // барабан
    if (!night && (s === 0 || s === 5)) this.noise({ dur: 0.18, vol: 0.09, filter: 'lowpass', f: 220, t, bus });
    if (!night && s === 3) this.noise({ dur: 0.06, vol: 0.04, filter: 'highpass', f: 3000, t, bus });
    if (night && s === 0 && bar % 2 === 0) this.noise({ dur: 0.4, vol: 0.06, filter: 'lowpass', f: 140, t, bus });
  }
}

const GAPS = { bell: 7, bow: 0.05, hit: 0.04, armor: 0.06, coin: 0.04, coinDrop: 0.05, magic: 0.08, thud: 0.06, death: 0.05, block: 0.06, woodHit: 0.08, stoneHit: 0.08, baseHit: 0.1, sword: 0.05, swing: 0.05 };

// Каждый звук — маленький синтезатор. j() слегка случайно меняет высоту.
const SFX = {
  click: (A, v) => A.tone({ type: 'triangle', f: 900, f2: 600, dur: 0.05, vol: 0.15 * v }),
  error: (A, v) => { A.tone({ type: 'square', f: 180, dur: 0.1, vol: 0.06 * v }); A.tone({ type: 'square', f: 140, dur: 0.14, vol: 0.06 * v, t: 0.09 }); },
  bow: (A, v, j) => { A.noise({ dur: 0.12, vol: 0.12 * v, f: j(2200), f2: 800, q: 2 }); A.tone({ type: 'triangle', f: j(220), f2: 160, dur: 0.08, vol: 0.06 * v }); },
  crossbow: (A, v, j) => { A.tone({ type: 'square', f: j(140), f2: 70, dur: 0.06, vol: 0.12 * v }); A.noise({ dur: 0.1, vol: 0.15 * v, f: 3000, f2: 1200, q: 1.5 }); },
  ballista: (A, v, j) => { A.tone({ type: 'sawtooth', f: j(90), f2: 45, dur: 0.18, vol: 0.14 * v }); A.noise({ dur: 0.25, vol: 0.18 * v, f: 1500, f2: 400 }); },
  throw: (A, v, j) => A.noise({ dur: 0.18, vol: 0.12 * v, f: j(900), f2: 1800, q: 1.2 }),
  sword: (A, v, j) => { A.noise({ dur: 0.15, vol: 0.13 * v, f: j(3000), f2: 1500, q: 3 }); A.tone({ type: 'triangle', f: j(1800), dur: 0.25, vol: 0.04 * v, rev: 0.3 }); A.noise({ dur: 0.08, vol: 0.12 * v, filter: 'lowpass', f: 500, t: 0.05 }); },
  swing: (A, v, j) => A.noise({ dur: 0.2, vol: 0.1 * v, f: j(700), f2: 2000, q: 1.5 }),
  magic: (A, v, j) => { A.tone({ type: 'sine', f: j(500), f2: 1200, dur: 0.3, vol: 0.06 * v, rev: 0.5 }); A.tone({ type: 'sine', f: j(750), f2: 1600, dur: 0.3, vol: 0.04 * v, t: 0.04, rev: 0.5 }); },
  fireball: (A, v, j) => { A.noise({ dur: 0.5, vol: 0.3 * v, filter: 'lowpass', f: j(900), f2: 120 }); A.tone({ type: 'sine', f: 90, f2: 40, dur: 0.35, vol: 0.25 * v }); },
  ice: (A, v, j) => { for (let i = 0; i < 4; i++) A.tone({ type: 'sine', f: j(2000 + i * 650), dur: 0.25, vol: 0.04 * v, t: i * 0.03, rev: 0.6 }); A.noise({ dur: 0.15, vol: 0.1 * v, filter: 'highpass', f: 4000 }); },
  catapult: (A, v, j) => { A.tone({ type: 'sawtooth', f: j(70), f2: 40, dur: 0.25, vol: 0.12 * v }); A.noise({ dur: 0.3, vol: 0.12 * v, f: 600, f2: 200 }); },
  boom: (A, v, j) => { A.noise({ dur: 0.7, vol: 0.4 * v, filter: 'lowpass', f: j(600), f2: 60, rev: 0.3 }); A.tone({ type: 'sine', f: 70, f2: 30, dur: 0.5, vol: 0.35 * v }); },
  horn: (A, v) => { A.tone({ type: 'sawtooth', f: 196, dur: 0.5, a: 0.06, vol: 0.06 * v, rev: 0.4 }); A.tone({ type: 'sawtooth', f: 294, dur: 0.4, a: 0.06, vol: 0.05 * v, t: 0.35, rev: 0.4 }); },
  thud: (A, v, j) => { A.tone({ type: 'sine', f: j(120), f2: 50, dur: 0.15, vol: 0.25 * v }); A.noise({ dur: 0.08, vol: 0.12 * v, filter: 'lowpass', f: 800 }); },
  // колокол: тихий и мягкий (медленная атака, мало верхних призвуков), не чаще раза в 7 с
  bell: (A, v) => { for (const [m, g] of [[1, 0.045], [2.0, 0.012], [0.5, 0.025]]) A.tone({ type: 'sine', f: 294 * m, dur: 1.8, a: 0.04, vol: g * v, bus: A.bellBus }); },
  build: (A, v, j) => { A.tone({ type: 'sine', f: j(110), f2: 55, dur: 0.2, vol: 0.3 * v }); A.noise({ dur: 0.3, vol: 0.15 * v, filter: 'lowpass', f: 1200, f2: 300 }); },
  upgrade: (A, v) => { [523, 659, 784, 1047].forEach((f, i) => A.tone({ type: 'triangle', f, dur: 0.35, vol: 0.08 * v, t: i * 0.07, rev: 0.5 })); },
  sell: (A, v) => { [784, 659, 523].forEach((f, i) => A.tone({ type: 'triangle', f, dur: 0.15, vol: 0.07 * v, t: i * 0.05 })); },
  coin: (A, v, j) => { A.tone({ type: 'square', f: j(1320), dur: 0.06, vol: 0.035 * v }); A.tone({ type: 'sine', f: j(1980), dur: 0.25, vol: 0.06 * v, t: 0.05, rev: 0.2 }); },
  coinDrop: (A, v, j) => A.tone({ type: 'sine', f: j(2600), dur: 0.1, vol: 0.03 * v }),
  hit: (A, v, j) => A.noise({ dur: 0.07, vol: 0.1 * v, filter: 'lowpass', f: j(1400) }),
  armor: (A, v, j) => { A.tone({ type: 'square', f: j(2400), dur: 0.06, vol: 0.03 * v }); A.tone({ type: 'sine', f: j(3400), dur: 0.12, vol: 0.04 * v }); },
  block: (A, v, j) => { A.tone({ type: 'triangle', f: j(300), dur: 0.08, vol: 0.1 * v }); A.noise({ dur: 0.05, vol: 0.1 * v, f: 2000 }); },
  death: (A, v, j) => A.noise({ dur: 0.2, vol: 0.08 * v, filter: 'lowpass', f: j(500), f2: 150 }),
  woodHit: (A, v, j) => { A.tone({ type: 'triangle', f: j(180), f2: 120, dur: 0.1, vol: 0.15 * v }); A.noise({ dur: 0.06, vol: 0.1 * v, f: 900 }); },
  stoneHit: (A, v, j) => { A.noise({ dur: 0.12, vol: 0.15 * v, filter: 'lowpass', f: j(700) }); A.tone({ type: 'sine', f: j(90), dur: 0.1, vol: 0.15 * v }); },
  crash: (A, v) => { A.noise({ dur: 0.9, vol: 0.35 * v, filter: 'lowpass', f: 1500, f2: 100, rev: 0.4 }); A.tone({ type: 'sine', f: 60, f2: 30, dur: 0.6, vol: 0.3 * v }); },
  baseHit: (A, v) => { A.tone({ type: 'sine', f: 80, f2: 40, dur: 0.4, vol: 0.4 * v }); A.noise({ dur: 0.4, vol: 0.2 * v, filter: 'lowpass', f: 700, f2: 120, rev: 0.3 }); },
  waveStart: (A, v) => { A.tone({ type: 'sawtooth', f: 147, dur: 0.7, a: 0.08, vol: 0.07 * v, rev: 0.6 }); A.tone({ type: 'sawtooth', f: 220, dur: 0.9, a: 0.08, vol: 0.06 * v, t: 0.45, rev: 0.6 }); A.noise({ dur: 0.3, vol: 0.15 * v, filter: 'lowpass', f: 200, t: 0.05 }); },
  boss: (A, v) => { for (let i = 0; i < 3; i++) A.noise({ dur: 0.5, vol: 0.3 * v, filter: 'lowpass', f: 160, t: i * 0.45 }); A.tone({ type: 'sawtooth', f: 73, dur: 1.8, a: 0.2, vol: 0.12 * v, t: 0.2, rev: 0.6 }); A.tone({ type: 'sawtooth', f: 110, dur: 1.6, a: 0.2, vol: 0.08 * v, t: 0.4, rev: 0.6 }); },
  waveWin: (A, v) => { [392, 523, 659, 784].forEach((f, i) => A.tone({ type: 'triangle', f, dur: 0.6, vol: 0.08 * v, t: i * 0.11, rev: 0.6 })); },
  defeat: (A, v) => { [294, 277, 262, 220].forEach((f, i) => A.tone({ type: 'sawtooth', f, dur: 0.9, a: 0.05, vol: 0.06 * v, t: i * 0.4, rev: 0.7 })); A.noise({ dur: 1.2, vol: 0.3 * v, filter: 'lowpass', f: 300, f2: 60 }); },
};
