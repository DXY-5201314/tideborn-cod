export class CodAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.volume = 0.7;
    this.radioEnabled = true;
    this.lastStep = 0;
    this.lastRadio = 0;
    this.ambient = null;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume * 0.65;
    this.master.connect(this.ctx.destination);

    const len = Math.floor(this.ctx.sampleRate * 2);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
  }

  resume() {
    this.init();
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume * 0.65;
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume * 0.65;
  }

  _noise(dur, gain, freq, q = 0.7, type = 'lowpass', delay = 0, endFreq = null) {
    if (!this.ctx || !this.noiseBuf || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) flt.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
    flt.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, gain), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.master);
    src.start(t, Math.random() * 0.5, dur + 0.03);
    src.stop(t + dur + 0.04);
  }

  _tone(f0, dur, gain, type = 'sine', f1 = f0, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(Math.max(0.0001, gain), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  shot(weaponId = 'm4a1', dist = 0) {
    const atten = dist <= 1 ? 1 : Math.max(0.05, 1 - dist / 155);
    if (weaponId === 'mp5') {
      this._noise(0.075, 0.34 * atten, 1800, 0.9, 'bandpass', 0, 520);
      this._tone(160, 0.055, 0.16 * atten, 'triangle', 68);
      this._noise(0.03, 0.12 * atten, 4200, 1.5, 'highpass', 0.015);
    } else if (weaponId === 'm870') {
      this._noise(0.28, 0.72 * atten, 2400, 0.6, 'lowpass', 0, 260);
      this._noise(0.35, 0.38 * atten, 550, 0.8, 'lowpass', 0.02, 120);
      this._tone(105, 0.2, 0.42 * atten, 'sawtooth', 34);
      if (dist < 2) {
        this._noise(0.06, 0.14, 1500, 1.4, 'bandpass', 0.34);
        this._noise(0.06, 0.14, 2100, 1.4, 'bandpass', 0.48);
      }
    } else if (weaponId === 'ax50') {
      this._noise(0.36, 0.8 * atten, 3400, 0.5, 'lowpass', 0, 320);
      this._noise(0.55, 0.45 * atten, 460, 0.6, 'lowpass', 0.02, 95);
      this._tone(140, 0.24, 0.48 * atten, 'sawtooth', 28);
      this._noise(0.45, 0.2 * atten, 900, 0.5, 'bandpass', 0.18, 220);
      if (dist < 2) {
        this._noise(0.05, 0.13, 2800, 2.0, 'bandpass', 0.46);
        this._noise(0.05, 0.12, 1900, 1.8, 'bandpass', 0.62);
      }
    } else if (weaponId === 'x16') {
      this._noise(0.11, 0.42 * atten, 2700, 0.7, 'lowpass', 0, 480);
      this._tone(195, 0.08, 0.24 * atten, 'square', 65);
    } else {
      this._noise(0.14, 0.52 * atten, 3100, 0.6, 'lowpass', 0, 390);
      this._noise(0.22, 0.24 * atten, 680, 0.7, 'lowpass', 0.015, 160);
      this._tone(132, 0.11, 0.28 * atten, 'sawtooth', 44);
    }
  }

  hitmarker(head = false, kill = false) {
    if (head) {
      this._noise(0.045, 0.28, 3200, 1.2, 'bandpass');
      this._tone(1550, 0.06, 0.22, 'triangle', 920);
    } else {
      this._noise(0.03, 0.22, 2600, 1.8, 'bandpass');
      this._tone(960, 0.035, 0.14, 'square', 620);
    }
    if (kill) {
      this._tone(580, 0.075, 0.14, 'sine', 820, 0.04);
      this._tone(880, 0.12, 0.12, 'sine', 1180, 0.10);
    }
  }

  // Warzone-style visceral Knockdown & Elimination feedback
  knockdown() {
    this._noise(0.14, 0.42, 2200, 0.8, 'bandpass', 0, 480);
    this._tone(98, 0.34, 0.42, 'sine', 30);
    this._tone(1120, 0.05, 0.16, 'square', 720, 0.03);
    this._tone(1320, 0.07, 0.14, 'square', 840, 0.09);
  }

  eliminate() {
    this._noise(0.12, 0.36, 2800, 1.0, 'bandpass', 0, 620);
    this._tone(660, 0.08, 0.18, 'triangle', 920, 0.02);
    this._tone(990, 0.14, 0.18, 'sine', 1320, 0.08);
    this._tone(110, 0.24, 0.26, 'sine', 38);
  }

  helmetPop() {
    this._tone(1850, 0.06, 0.18, 'triangle', 1180);
    this._noise(0.05, 0.22, 4200, 1.8, 'highpass', 0.01);
  }

  armorBreak() {
    this._noise(0.14, 0.38, 3600, 0.9, 'highpass', 0, 1200);
    this._tone(1420, 0.09, 0.16, 'sawtooth', 520);
    this._tone(980, 0.11, 0.14, 'square', 420, 0.03);
  }

  reload(duration = 1.6) {
    this._noise(0.04, 0.16, 1700, 1.6, 'bandpass', 0.08);
    this._noise(0.05, 0.14, 1100, 1.2, 'bandpass', duration * 0.42);
    this._noise(0.045, 0.18, 2200, 1.8, 'bandpass', duration * 0.72);
    this._tone(320, 0.045, 0.12, 'square', 180, duration * 0.85);
  }

  empty() { this._tone(340, 0.03, 0.12, 'square', 220); }
  melee() {
    this._noise(0.14, 0.28, 1200, 1.1, 'bandpass', 0, 380);
    this._tone(210, 0.1, 0.12, 'triangle', 80);
  }

  step(sprint = false) {
    const now = performance.now();
    if (now - this.lastStep < (sprint ? 265 : 395)) return;
    this.lastStep = now;
    this._noise(0.055, sprint ? 0.075 : 0.045, sprint ? 420 : 300, 0.9, 'lowpass');
  }

  slide() { this._noise(0.45, 0.16, 950, 0.7, 'bandpass', 0, 260); }
  grenadePin() {
    this._tone(1200, 0.04, 0.1, 'sine', 900);
    this._noise(0.06, 0.12, 2200, 1.6, 'bandpass', 0.05);
  }
  bounce() { this._tone(260, 0.04, 0.1, 'triangle', 120); }

  explosion(dist = 0) {
    const s = Math.max(0.08, 1 - dist / 140);
    this._noise(0.95, 0.85 * s, 980, 0.5, 'lowpass', 0, 110);
    this._noise(1.4, 0.55 * s, 260, 0.6, 'lowpass', 0.04, 55);
    this._tone(78, 0.85, 0.48 * s, 'sine', 22);
  }

  flashbang(dist = 0) {
    const s = Math.max(0.1, 1 - dist / 35);
    this._noise(0.32, 0.55 * s, 4500, 0.5, 'lowpass', 0, 800);
    if (dist < 18) this._tone(3600, 2.2, 0.18 * s, 'sine', 3450);
  }

  hurt() {
    this._noise(0.13, 0.18, 480, 0.8, 'lowpass');
    this._tone(105, 0.18, 0.16, 'sawtooth', 52);
  }

  uavPing() {
    this._tone(1080, 0.12, 0.1, 'sine', 1080);
    this._tone(1620, 0.18, 0.08, 'sine', 1620, 0.14);
  }

  jetFlyover() {
    this._noise(2.6, 0.42, 420, 0.6, 'bandpass', 0, 1650);
    this._noise(2.2, 0.35, 1650, 0.6, 'bandpass', 1.2, 220);
    this._tone(95, 2.4, 0.14, 'sawtooth', 62);
  }

  armorPlate() {
    this._noise(0.08, 0.18, 1200, 1.4, 'bandpass', 0.05);
    this._tone(440, 0.08, 0.12, 'triangle', 660, 0.18);
  }

  deploy() {
    this._tone(280, 0.12, 0.1, 'sine', 420);
    this._tone(420, 0.18, 0.1, 'sine', 640, 0.12);
  }

  /* =================== MARITIME & FISHING AUDIO =================== */
  shipHorn() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 340;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.18);
    g.gain.setValueAtTime(0.28, t + 1.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    flt.connect(g);
    g.connect(this.master);

    [118, 148, 236].forEach((freq, idx) => {
      const o = this.ctx.createOscillator();
      o.type = idx < 2 ? 'sawtooth' : 'triangle';
      o.frequency.value = freq;
      o.connect(flt);
      o.start(t);
      o.stop(t + 2.3);
    });
  }

  waterSplash(strength = 0.7) {
    this._noise(0.38, 0.28 * strength, 1400, 0.8, 'bandpass', 0, 260);
    this._noise(0.55, 0.16 * strength, 520, 0.6, 'lowpass', 0.04, 160);
  }

  reelTick() {
    this._tone(1650, 0.02, 0.055, 'triangle', 1100);
    this._noise(0.015, 0.04, 3800, 2.2, 'highpass');
  }

  biteAlert() {
    this.waterSplash(0.85);
    this._tone(740, 0.10, 0.18, 'triangle', 980);
    this._tone(1040, 0.14, 0.18, 'triangle', 1360, 0.10);
  }

  catchFanfare(rarity = 'common') {
    const notes = rarity === 'legendary'
      ? [523, 659, 784, 1047, 1319]
      : rarity === 'epic'
      ? [494, 622, 740, 988]
      : rarity === 'rare'
      ? [440, 554, 659]
      : [440, 554];
    notes.forEach((f, i) => {
      this._tone(f, 0.28, 0.16, 'triangle', f * 1.01, i * 0.09);
    });
  }

  updateAmbientOcean(dt, active, throttleAbs = 0) {
    if (!this.ctx || !this.noiseBuf) return;
    if (!this.ambient) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.value = 260;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      src.connect(flt);
      flt.connect(g);
      g.connect(this.master);
      src.start();

      const eng = this.ctx.createOscillator();
      eng.type = 'sawtooth';
      eng.frequency.value = 42;
      const eFlt = this.ctx.createBiquadFilter();
      eFlt.type = 'lowpass';
      eFlt.frequency.value = 110;
      const eGain = this.ctx.createGain();
      eGain.gain.value = 0;
      eng.connect(eFlt);
      eFlt.connect(eGain);
      eGain.connect(this.master);
      eng.start();

      this.ambient = { g, flt, eng, eGain };
    }
    const targetWave = active && !this.muted ? 0.08 + throttleAbs * 0.04 : 0;
    const targetEng = active && !this.muted ? 0.025 + throttleAbs * 0.07 : 0;
    const k = Math.min(1, dt * 4);
    this.ambient.g.gain.value += (targetWave - this.ambient.g.gain.value) * k;
    this.ambient.flt.frequency.value = 220 + throttleAbs * 220;
    this.ambient.eGain.gain.value += (targetEng - this.ambient.eGain.gain.value) * k;
    this.ambient.eng.frequency.value = 38 + throttleAbs * 28;
  }

  radio(text) {
    if (!this.radioEnabled || this.muted || typeof speechSynthesis === 'undefined') return;
    const now = performance.now();
    if (now - this.lastRadio < 2200) return;
    this.lastRadio = now;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      u.rate = 1.18;
      u.volume = Math.min(1, this.volume * 0.85);
      speechSynthesis.speak(u);
    } catch {}
  }
}
