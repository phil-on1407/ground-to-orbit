// Procedural Web Audio API sound engine for tactile arcade feedback with zero external audio files.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  playTone({ type = 'triangle', freq = 220, endFreq = null, duration = 0.14, gain = 0.16, delay = 0 }) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(gain, now + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playNoise({ duration = 0.18, gain = 0.12, cutoff = 900, delay = 0 }) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;

    const amp = ctx.createGain();
    const now = ctx.currentTime + delay;
    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    source.connect(filter);
    filter.connect(amp);
    amp.connect(ctx.destination);
    source.start(now);
  }

  playCatch() {
    this.playTone({ type: 'triangle', freq: 185, endFreq: 310, duration: 0.09, gain: 0.16 });
    this.playTone({ type: 'sine', freq: 440, endFreq: 520, duration: 0.06, gain: 0.08, delay: 0.03 });
  }

  playRelease() {
    this.playTone({ type: 'sine', freq: 340, endFreq: 170, duration: 0.1, gain: 0.12 });
  }

  playPlace(tier, combo) {
    if (tier === 'perfect') {
      const root = 440 * Math.pow(1.06, Math.min(combo, 10));
      this.playTone({ type: 'triangle', freq: root, endFreq: root * 1.02, duration: 0.14, gain: 0.15 });
      this.playTone({ type: 'sine', freq: root * 1.5, duration: 0.2, gain: 0.13, delay: 0.05 });
      this.playTone({ type: 'sine', freq: root * 2, duration: 0.24, gain: 0.09, delay: 0.1 });
    } else if (tier === 'great') {
      this.playTone({ type: 'triangle', freq: 290, endFreq: 360, duration: 0.12, gain: 0.14 });
      this.playNoise({ duration: 0.08, gain: 0.07, cutoff: 700 });
    } else {
      this.playTone({ type: 'sawtooth', freq: 150, endFreq: 105, duration: 0.16, gain: 0.11 });
      this.playNoise({ duration: 0.12, gain: 0.1, cutoff: 520 });
    }
  }

  playRepair() {
    this.playTone({ type: 'sine', freq: 330, endFreq: 660, duration: 0.18, gain: 0.14 });
    this.playTone({ type: 'triangle', freq: 523, endFreq: 784, duration: 0.22, gain: 0.12, delay: 0.08 });
  }

  playMiss() {
    this.playTone({ type: 'sawtooth', freq: 210, endFreq: 82, duration: 0.26, gain: 0.16 });
    this.playNoise({ duration: 0.2, gain: 0.14, cutoff: 440 });
  }

  playLandmark() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone({ type: 'triangle', freq: n, duration: 0.22, gain: 0.12, delay: idx * 0.07 });
    });
  }

  playCollapse() {
    this.playTone({ type: 'sawtooth', freq: 130, endFreq: 34, duration: 0.75, gain: 0.2 });
    this.playNoise({ duration: 0.65, gain: 0.2, cutoff: 360 });
    this.playNoise({ duration: 0.45, gain: 0.14, cutoff: 640, delay: 0.18 });
  }
}
