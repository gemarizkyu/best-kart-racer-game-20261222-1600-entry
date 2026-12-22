// All sound is synthesised with WebAudio — no audio files, no network.
// The engine is a sawtooth whose pitch follows speed; effects are short
// oscillator and noise envelopes.

export class KartAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
    this.engineGain = null;
  }

  unlock() {
    // Browsers refuse audio before a user gesture; stay silent until then
    // instead of spamming the console from demo/screenshot scenes.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.engine = this.ctx.createOscillator();
    this.engine.type = "sawtooth";
    this.engine.frequency.value = 55;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 640;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engine.connect(filter).connect(this.engineGain).connect(this.ctx.destination);
    this.engine.start();
  }

  setEngine(speedRatio, drifting) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const base = 52 + speedRatio * 165 + (drifting ? 22 : 0);
    this.engine.frequency.setTargetAtTime(base, t, 0.06);
    this.engineGain.gain.setTargetAtTime(
      this.muted ? 0 : 0.028 + speedRatio * 0.05, t, 0.09);
  }

  tone(freq, dur, type = "sine", vol = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise(dur, vol = 0.2, freq = 900) {
    if (!this.ctx || this.muted) return;
    const n = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start();
  }

  beep(final) { this.tone(final ? 880 : 440, final ? 0.55 : 0.22, "square", 0.12); }
  pickup() { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.14, "triangle", 0.15, null, i * 0.07)); }
  roulette() { this.tone(990, 0.07, "square", 0.05); }
  boost() { this.noise(0.55, 0.22, 1400); this.tone(220, 0.5, "sawtooth", 0.07, 660); }
  driftCharge(level) { this.tone(500 + level * 500, 0.09, "square", 0.05); }
  hit() { this.noise(0.35, 0.3, 320); this.tone(160, 0.4, "triangle", 0.2, 60); }
  shieldPop() { this.tone(1200, 0.25, "sine", 0.16, 300); }
  lap() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.18, "triangle", 0.14, null, i * 0.09)); }
  fanfare() {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
      this.tone(f, 0.34, "triangle", 0.17, null, i * 0.16));
  }
  countdownRev() { this.tone(90, 0.3, "sawtooth", 0.06, 190); }
}
