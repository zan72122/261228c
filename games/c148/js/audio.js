// ============================================================================
// js/audio.js
// Procedural Web Audio API sound effects & gentle music-box ambience
// Unlocked strictly on first user gesture, zero external audio files.
// ============================================================================
(function (global) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.master = null;
      this.noiseBuffer = null;
      this.lastSwishTime = 0;
      this.lastSparkleTime = 0;
      this.lastWarnTime = 0;
      this.ambientTimer = null;
      this.ambientStep = 0;
    }

    unlock() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0.0 : 0.42;
        this.master.connect(this.ctx.destination);
        this._buildNoiseBuffer();
        this._startAmbientLoop();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    }

    _buildNoiseBuffer() {
      if (!this.ctx) return;
      const len = this.ctx.sampleRate * 1.0;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    _startAmbientLoop() {
      if (this.ambientTimer) clearInterval(this.ambientTimer);
      const notes = [261.63, 329.63, 392.00, 523.25, 440.00, 392.00, 329.63, 293.66];
      this.ambientTimer = setInterval(() => {
        if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
        const now = this.ctx.currentTime;
        const freq = notes[this.ambientStep % notes.length];
        this.ambientStep++;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.035, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(now);
        osc.stop(now + 1.2);
      }, 1350);
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0.0 : 0.42, this.ctx.currentTime, 0.03);
      }
      return this.muted;
    }

    playBrushSwish(speedNorm) {
      if (!this.ctx || this.muted || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      if (now - this.lastSwishTime < 0.075) return;
      this.lastSwishTime = now;

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(750 + Math.min(1, speedNorm) * 900, now);
      filter.Q.setValueAtTime(1.8, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(now, Math.random() * 0.5, 0.13);
    }

    playWaterSplash(speedNorm) {
      if (!this.ctx || this.muted || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      if (now - this.lastSwishTime < 0.065) return;
      this.lastSwishTime = now;

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1350 + Math.min(1, speedNorm) * 1100, now);
      filter.Q.setValueAtTime(2.4, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.10);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(now, Math.random() * 0.5, 0.12);

      // Little water droplet plink
      const drop = this.ctx.createOscillator();
      const dGain = this.ctx.createGain();
      drop.type = 'sine';
      const baseF = 880 + Math.random() * 620;
      drop.frequency.setValueAtTime(baseF, now);
      drop.frequency.exponentialRampToValueAtTime(baseF * 1.42, now + 0.055);
      dGain.gain.setValueAtTime(0.04, now);
      dGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      drop.connect(dGain);
      dGain.connect(this.master);
      drop.start(now);
      drop.stop(now + 0.07);
    }

    playColorSparkle(domain, cleanRatio) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      if (now - this.lastSparkleTime < 0.14) return;
      this.lastSparkleTime = now;

      const scales = {
        WARM: [349.23, 440.00, 523.25, 659.25, 698.46],
        COOL: [392.00, 493.88, 587.33, 739.99, 783.99],
        VERDANT: [329.63, 392.00, 493.88, 587.33, 659.25],
        NEUTRAL: [349.23, 440.00, 523.25, 587.33, 698.46]
      };
      const arr = scales[domain] || scales.NEUTRAL;
      const idx = Math.min(arr.length - 1, Math.floor(cleanRatio * arr.length));
      const freq = arr[idx];

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.35);
    }

    playComicalBoing(pitchMul) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const m = pitchMul || 1.0;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(175 * m, now);
      osc.frequency.exponentialRampToValueAtTime(420 * m, now + 0.09);
      osc.frequency.exponentialRampToValueAtTime(240 * m, now + 0.24);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.28);
    }

    playOverloadWobble(loadRatio) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      if (now - this.lastWarnTime < 0.16) return;
      this.lastWarnTime = now;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      const f = 135 + loadRatio * 185;
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.linearRampToValueAtTime(f * 1.18, now + 0.06);
      osc.frequency.linearRampToValueAtTime(f * 0.92, now + 0.12);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.15);
    }

    playOverloadBurst() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      // Comical cartoon puff-tuba descent (bright & funny, zero scary harshness)
      const freqs = [310, 277, 233, 174];
      freqs.forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        const t0 = now + i * 0.13;
        osc.frequency.setValueAtTime(f, t0);
        osc.frequency.exponentialRampToValueAtTime(f * 0.84, t0 + 0.12);
        gain.gain.setValueAtTime(0.20, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(t0);
        osc.stop(t0 + 0.18);
      });
    }

    playStageUnlock() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const notes = [392.00, 493.88, 587.33, 783.99];
      notes.forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        const t0 = now + i * 0.085;
        osc.frequency.setValueAtTime(f, t0);
        gain.gain.setValueAtTime(0.15, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(t0);
        osc.stop(t0 + 0.48);
      });
    }

    playWingFinale(mode) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const chords = {
        SOLAR: [261.63, 329.63, 392.00, 523.25, 659.25, 783.99],
        STARLIGHT: [293.66, 369.99, 440.00, 554.37, 659.25, 880.00],
        FLORA: [246.94, 329.63, 392.00, 493.88, 659.25, 987.77]
      };
      const notes = chords[mode] || chords.SOLAR;
      notes.forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        const t0 = now + i * 0.09;
        osc.frequency.setValueAtTime(f, t0);
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.16, t0 + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.45);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(t0);
        osc.stop(t0 + 1.5);
      });
    }
  }

  global.SoundEngine = SoundEngine;
})(window);
