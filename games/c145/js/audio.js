// ============================================================================
// js/audio.js
// Procedural Web Audio API synthesizer for stone polishing, powder trickle,
// stone rolling, wooden pin domino chain clatter, stream splash, and rattle.
// ============================================================================
(function (global) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.muted = false;
      this.noiseBuf = null;
      this.lastPolishTime = 0;
      this.lastRollTime = 0;
    }

    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.48;
        this.master.connect(this.ctx.destination);
        this._buildNoiseBuffer();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    _buildNoiseBuffer() {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 1.0);
      const buf = this.ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        d[i] = Math.random() * 2 - 1;
      }
      this.noiseBuf = buf;
    }

    toggleMute() {
      this.muted = !this.muted;
      this.unlock();
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.48, this.ctx.currentTime, 0.02);
      }
      return this.muted;
    }

    // Polishing scrape: transitions from gritty low rasp to silky wet shimmer
    playPolishScrape(polishNorm, strokeCount) {
      if (this.muted || !this.ctx || !this.noiseBuf) return;
      const now = this.ctx.currentTime;
      if (now - this.lastPolishTime < 0.055) return;
      this.lastPolishTime = now;

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.playbackRate.value = 0.85 + polishNorm * 0.7;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(460 + polishNorm * 1350, now);
      filter.Q.value = 2.4 + polishNorm * 3.5;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.18 - polishNorm * 0.05, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.master);
      src.start(now, Math.random() * 0.5, 0.11);

      // Gentle crystalline chime when crossing stage thresholds (6 or 15 strokes)
      if (strokeCount === 6 || strokeCount === 15) {
        this.playStageGleam(strokeCount >= 15 ? 1 : 0);
      }
    }

    playStageGleam(high) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const notes = high ? [659.25, 880, 1174.66] : [523.25, 659.25];
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.055);
        g.gain.setValueAtTime(0.001, now + idx * 0.055);
        g.gain.linearRampToValueAtTime(0.13, now + idx * 0.055 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.28);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now + idx * 0.055);
        osc.stop(now + idx * 0.055 + 0.30);
      });
    }

    playStoneSelect() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(310, now);
      osc.frequency.exponentialRampToValueAtTime(175, now + 0.09);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.11);
    }

    playRollBounce(roughnessRatio) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      if (now - this.lastRollTime < 0.075) return;
      this.lastRollTime = now;

      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const baseF = 135 + (1 - roughnessRatio) * 95 + Math.random() * 25;
      osc.frequency.setValueAtTime(baseF, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.065);
      g.gain.setValueAtTime(0.08 + roughnessRatio * 0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.08);
    }

    playPinHit(chainStep, speedNorm) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const scale = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];
      const f = scale[Math.min(scale.length - 1, chainStep % scale.length)] * (0.97 + Math.random() * 0.06);

      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc1.type = 'triangle';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(f, now);
      osc1.frequency.exponentialRampToValueAtTime(f * 0.58, now + 0.11);
      osc2.frequency.setValueAtTime(f * 2.38, now);
      osc2.frequency.exponentialRampToValueAtTime(f * 1.4, now + 0.06);

      const amp = Math.min(0.28, 0.12 + (speedNorm || 0.5) * 0.14);
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

      osc1.connect(g);
      osc2.connect(g);
      g.connect(this.master);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.14);
      osc2.stop(now + 0.08);
    }

    playStrikeFanfare() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        const t = now + i * 0.075;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.18, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.38);
      });
    }

    playGutterSplash(isLeftFrog) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      // Water plop
      const plop = this.ctx.createOscillator();
      const pg = this.ctx.createGain();
      plop.type = 'sine';
      plop.frequency.setValueAtTime(220, now);
      plop.frequency.exponentialRampToValueAtTime(560, now + 0.09);
      pg.gain.setValueAtTime(0.20, now);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      plop.connect(pg);
      pg.connect(this.master);
      plop.start(now);
      plop.stop(now + 0.15);

      // Comical frog croak (left) or cheerful bird chirp (right)
      const cOsc = this.ctx.createOscillator();
      const cg = this.ctx.createGain();
      const t2 = now + 0.13;
      if (isLeftFrog) {
        cOsc.type = 'sawtooth';
        cOsc.frequency.setValueAtTime(165, t2);
        cOsc.frequency.linearRampToValueAtTime(245, t2 + 0.08);
        cOsc.frequency.linearRampToValueAtTime(150, t2 + 0.17);
        cg.gain.setValueAtTime(0.09, t2);
        cg.gain.exponentialRampToValueAtTime(0.001, t2 + 0.19);
      } else {
        cOsc.type = 'sine';
        cOsc.frequency.setValueAtTime(1180, t2);
        cOsc.frequency.exponentialRampToValueAtTime(1680, t2 + 0.07);
        cOsc.frequency.exponentialRampToValueAtTime(1320, t2 + 0.15);
        cg.gain.setValueAtTime(0.12, t2);
        cg.gain.exponentialRampToValueAtTime(0.001, t2 + 0.17);
      }
      cOsc.connect(cg);
      cg.connect(this.master);
      cOsc.start(t2);
      cOsc.stop(t2 + 0.20);
    }

    playPileRattle() {
      if (this.muted || !this.ctx) return;
      for (let i = 0; i < 5; i++) {
        setTimeout(() => {
          this.playPinHit(i * 2, 0.45);
        }, i * 38);
      }
    }
  }

  global.SPBAudio = { SoundEngine };
})(window);
