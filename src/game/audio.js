// Pure Web Audio API layered procedural sound synthesizer (zero external audio files).

export class ProceduralAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.unlocked = false;
    this.muted = false;
  }

  unlock() {
    if (this.unlocked) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') this.ctx.resume();

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.ctx.destination);

      // Shared 2-second white noise buffer for rain, slashes, splashes & explosions
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      this.unlocked = true;
      this.startAmbience();
    } catch {
      // Ignore in restricted headless audio environments
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setValueAtTime(this.muted ? 0 : 1, this.ctx.currentTime);
    }
    return this.muted;
  }

  startAmbience() {
    if (!this.ctx || !this.noiseBuf) return;
    // Layered rain ambiance
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1520;
    filter.Q.value = 0.65;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.016;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();

    // Subtle deep subterranean aqueduct drone hum
    const hum = this.ctx.createOscillator();
    hum.type = 'sine';
    hum.frequency.value = 58;
    const humGain = this.ctx.createGain();
    humGain.gain.value = 0.014;
    hum.connect(humGain);
    humGain.connect(this.master);
    hum.start();
  }

  playNoiseBurst(freqStart, freqEnd, dur, vol, q = 1.2) {
    if (!this.ctx || !this.noiseBuf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.Q.value = q;
    flt.frequency.setValueAtTime(freqStart, now);
    flt.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  playStep(onMetal = false, inPuddle = false) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = onMetal ? 'triangle' : 'sine';
    const jitter = 0.92 + Math.random() * 0.16;
    osc.frequency.setValueAtTime((onMetal ? 360 : 125) * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(onMetal ? 145 : 52, now + 0.045);
    g.gain.setValueAtTime(onMetal ? 0.042 : 0.036, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.06);
    if (inPuddle) {
      this.playNoiseBurst(2600, 900, 0.055, 0.025, 1.6);
    }
  }

  playLand(heavy = false) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 105 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (heavy ? 0.14 : 0.08));
    g.gain.setValueAtTime(heavy ? 0.08 : 0.045, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.15 : 0.09));
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.16);
    this.playNoiseBurst(1600, 420, heavy ? 0.11 : 0.06, heavy ? 0.04 : 0.02, 0.9);
  }

  playJump(isDouble = false) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isDouble ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(isDouble ? 260 : 160, now);
    osc.frequency.exponentialRampToValueAtTime(isDouble ? 590 : 340, now + 0.11);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.14);
    if (isDouble) this.playNoiseBurst(2200, 700, 0.09, 0.028, 1.4);
  }

  playWallKick() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.09);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playDash(isSlide = false) {
    if (!this.ctx) return;
    this.playNoiseBurst(isSlide ? 1800 : 3100, isSlide ? 480 : 620, isSlide ? 0.18 : 0.13, 0.05, 1.1);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isSlide ? 240 : 420, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.14);
    g.gain.setValueAtTime(0.04, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playSlash(comboStep = 1) {
    if (!this.ctx) return;
    // Crisp layered blade air-whoosh + plasma resonator hum
    const f0 = comboStep === 1 ? 2800 : comboStep === 2 ? 3400 : 2200;
    const f1 = comboStep === 3 ? 320 : 580;
    const dur = comboStep === 3 ? 0.18 : 0.11;
    this.playNoiseBurst(f0, f1, dur, comboStep === 3 ? 0.08 : 0.055, 1.5);

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = comboStep === 3 ? 'sawtooth' : 'triangle';
    const pitch0 = comboStep === 1 ? 560 : comboStep === 2 ? 720 : 390;
    osc.frequency.setValueAtTime(pitch0, now);
    osc.frequency.exponentialRampToValueAtTime(comboStep === 3 ? 110 : 210, now + dur);
    g.gain.setValueAtTime(comboStep === 3 ? 0.048 : 0.036, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.01);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playHit(heavy = false) {
    if (!this.ctx) return;
    this.playNoiseBurst(heavy ? 1600 : 2400, 180, heavy ? 0.14 : 0.08, heavy ? 0.095 : 0.065, 0.8);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(heavy ? 180 : 280, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + (heavy ? 0.13 : 0.07));
    g.gain.setValueAtTime(heavy ? 0.07 : 0.045, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.14 : 0.08));
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playExplode() {
    if (!this.ctx) return;
    this.playNoiseBurst(1100, 90, 0.34, 0.12, 0.6);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.30);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  playPlungeSlam() {
    if (!this.ctx) return;
    this.playNoiseBurst(1400, 120, 0.24, 0.09, 0.7);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.22);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playTerminal() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.05);
      g.gain.setValueAtTime(0.042, now + i * 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.05 + 0.14);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + i * 0.05);
      osc.stop(now + i * 0.05 + 0.15);
    });
  }
}
