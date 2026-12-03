/**
 * Procedural combat audio.
 *
 * NEON BREACH ships no audio files: every sound is synthesized on the fly with
 * the WebAudio API. That keeps the build instant, makes pitch variation free,
 * and avoids a pile of tiny network requests before the first firefight.
 */

const MAX_VOICES = 24;

export class Sfx {
  constructor() {
    /** @type {AudioContext | null} */
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.volume = 0.7;
    this.muted = false;
    this.activeVoices = 0;
    this.lastFootstepAt = 0;
  }

  /** Must be called from a user gesture (the play button) to satisfy autoplay. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;

    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;

    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 22;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.22;

    this.master.connect(compressor);
    compressor.connect(this.ctx.destination);

    this.noiseBuffer = this.buildNoise();
  }

  setVolume(value) {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  /* -------------------------------------------------------------- plumbing */

  buildNoise() {
    const length = Math.floor(this.ctx.sampleRate * 1.2);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  get ready() {
    return Boolean(this.ctx) && this.ctx.state === 'running' && !this.muted;
  }

  /** Reserves one of a small pool of simultaneous voices. */
  claimVoice() {
    if (!this.ready) return false;
    if (this.activeVoices >= MAX_VOICES) return false;
    this.activeVoices += 1;
    window.setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, 420);
    return true;
  }

  noiseSource(duration) {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const start = this.ctx.currentTime;
    source.start(start, Math.random() * 0.4, duration);
    return { source, start };
  }

  /**
   * Filtered noise burst — the backbone of every weapon report.
   * @param {{duration:number, gain:number, filter:BiquadFilterType, freq:number, q?:number, sweepTo?:number, attack?:number}} opts
   */
  noiseBurst(opts) {
    const { source, start } = this.noiseSource(opts.duration);
    const filter = this.ctx.createBiquadFilter();
    filter.type = opts.filter;
    filter.frequency.setValueAtTime(opts.freq, start);
    if (opts.sweepTo) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.sweepTo), start + opts.duration);
    }
    filter.Q.value = opts.q ?? 0.9;

    const gain = this.ctx.createGain();
    const attack = opts.attack ?? 0.002;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(opts.gain, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.stop(start + opts.duration + 0.02);
  }

  /**
   * Pitched body tone that gives a shot weight.
   * @param {{from:number,to:number,duration:number,gain:number,type?:OscillatorType}} opts
   */
  tone(opts) {
    const start = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(opts.from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), start + opts.duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(opts.gain, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.duration);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + opts.duration + 0.02);
  }

  /* ---------------------------------------------------------------- events */

  /**
   * Weapon report.
   * @param {'rifle'|'shotgun'} weapon
   * @param {number} distance metres from the listener (0 = your own gun)
   */
  shot(weapon, distance = 0) {
    if (!this.claimVoice()) return;
    const falloff = distance <= 0 ? 1 : Math.max(0.16, 1 - distance / 46);
    const detune = 0.94 + Math.random() * 0.12;

    if (weapon === 'shotgun') {
      this.noiseBurst({
        duration: 0.24,
        gain: 0.55 * falloff,
        filter: 'lowpass',
        freq: 2600 * detune,
        sweepTo: 260,
        q: 0.6,
      });
      this.tone({ from: 120 * detune, to: 42, duration: 0.2, gain: 0.42 * falloff, type: 'triangle' });
      this.noiseBurst({
        duration: 0.06,
        gain: 0.22 * falloff,
        filter: 'highpass',
        freq: 3400,
        q: 0.5,
      });
      return;
    }

    this.noiseBurst({
      duration: 0.1,
      gain: 0.34 * falloff,
      filter: 'bandpass',
      freq: 1900 * detune,
      sweepTo: 620,
      q: 1.1,
    });
    this.tone({ from: 168 * detune, to: 62, duration: 0.09, gain: 0.3 * falloff, type: 'square' });
    this.noiseBurst({
      duration: 0.03,
      gain: 0.14 * falloff,
      filter: 'highpass',
      freq: 5200,
      q: 0.4,
    });
  }

  /** Bullet landing on geometry. */
  impact() {
    if (!this.claimVoice()) return;
    this.noiseBurst({
      duration: 0.07,
      gain: 0.16,
      filter: 'bandpass',
      freq: 2600 + Math.random() * 1400,
      sweepTo: 900,
      q: 1.6,
    });
  }

  /** Confirmation that your bullet connected. */
  hitmarker(headshot = false) {
    if (!this.ready) return;
    if (headshot) {
      this.tone({ from: 2100, to: 1500, duration: 0.055, gain: 0.24, type: 'triangle' });
      window.setTimeout(() => {
        if (this.ready) this.tone({ from: 2600, to: 1900, duration: 0.05, gain: 0.18, type: 'triangle' });
      }, 55);
      return;
    }
    this.tone({ from: 1300, to: 880, duration: 0.06, gain: 0.2, type: 'triangle' });
  }

  /** Two mechanical clicks: magazine out, magazine in. */
  reload(duration = 1.9) {
    if (!this.ready) return;
    this.click(0.22, 1300);
    window.setTimeout(() => this.click(0.3, 800), Math.max(120, duration * 1000 - 260));
    window.setTimeout(() => this.click(0.4, 1500), Math.max(160, duration * 1000 - 90));
  }

  click(gain = 0.3, freq = 1200) {
    if (!this.ready) return;
    this.noiseBurst({ duration: 0.035, gain, filter: 'bandpass', freq, q: 2.4 });
  }

  /** Throttled inside so it can be called every step of the walk cycle. */
  footstep(intensity = 1) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    if (now - this.lastFootstepAt < 0.14) return;
    this.lastFootstepAt = now;
    this.noiseBurst({
      duration: 0.075,
      gain: 0.11 * intensity,
      filter: 'lowpass',
      freq: 420 + Math.random() * 160,
      sweepTo: 130,
      q: 0.8,
    });
  }

  /** The player took damage. */
  hurt(amount = 10) {
    if (!this.ready) return;
    const weight = Math.min(1, 0.4 + amount / 45);
    this.tone({ from: 190, to: 68, duration: 0.16, gain: 0.26 * weight, type: 'sawtooth' });
    this.noiseBurst({ duration: 0.11, gain: 0.12 * weight, filter: 'lowpass', freq: 900, sweepTo: 200 });
  }

  death() {
    if (!this.ready) return;
    this.tone({ from: 220, to: 40, duration: 0.9, gain: 0.3, type: 'sawtooth' });
    this.noiseBurst({ duration: 0.6, gain: 0.18, filter: 'lowpass', freq: 1200, sweepTo: 90 });
  }

  spawn() {
    if (!this.ready) return;
    this.tone({ from: 320, to: 760, duration: 0.24, gain: 0.16, type: 'sine' });
  }

  /** Short positive chirp when the match starts. */
  matchStart() {
    if (!this.ready) return;
    this.tone({ from: 380, to: 900, duration: 0.3, gain: 0.18, type: 'triangle' });
    window.setTimeout(() => {
      if (this.ready) this.tone({ from: 620, to: 1240, duration: 0.3, gain: 0.16, type: 'triangle' });
    }, 200);
  }

  /** Rising arpeggio for a match win, descending rumble for a loss. */
  matchEnd(won) {
    if (!this.ready) return;
    const notes = won ? [523, 659, 784, 1046] : [392, 330, 262, 196];
    notes.forEach((freq, index) => {
      window.setTimeout(() => {
        if (!this.ready) return;
        this.tone({
          from: freq,
          to: freq,
          duration: won ? 0.34 : 0.5,
          gain: 0.17,
          type: won ? 'triangle' : 'sawtooth',
        });
      }, index * 160);
    });
  }
}
