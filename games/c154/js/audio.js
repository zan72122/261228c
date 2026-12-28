/* ============================================================================
 * audio.js
 * Procedural WebAudio Foley & Musical Feedback (Unlocked on first user gesture)
 * ============================================================================ */
(function (global) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.noiseBuffer = null;
      this.lastScrapeTime = 0;
    }

    ensureContext() {
      if (this.muted) return false;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();
        this._buildNoiseBuffer();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx.state === 'running' || this.ctx.state === 'suspended';
    }

    _buildNoiseBuffer() {
      const len = this.ctx.sampleRate * 1.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.0990460;
        b1 = 0.96300 * b1 + white * 0.2965164;
        b2 = 0.57000 * b2 + white * 1.0526913;
        data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.18;
      }
      this.noiseBuffer = buf;
    }

    toggleMute() {
      this.muted = !this.muted;
      if (!this.muted) this.ensureContext();
      return this.muted;
    }

    // Crunchy snow scoop sound ('ザクッ・ギュッ')
    playScoopCrunch(speedNorm) {
      if (!this.ensureContext() || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      if (now - this.lastScrapeTime < 0.075) return;
      this.lastScrapeTime = now;

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = 0.85 + Math.min(1, speedNorm) * 0.55;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(950 + speedNorm * 650, now);
      bp.frequency.exponentialRampToValueAtTime(520, now + 0.11);
      bp.Q.value = 1.8;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22 + Math.min(0.14, speedNorm * 0.12), now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now, Math.random() * 0.8, 0.14);
    }

    // Throw swoosh ('シュッ')
    playThrowWhoosh(strengthNorm) {
      if (!this.ensureContext() || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(380, now);
      bp.frequency.exponentialRampToValueAtTime(1250 + strengthNorm * 500, now + 0.09);
      bp.frequency.exponentialRampToValueAtTime(340, now + 0.24);
      bp.Q.value = 2.2;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.19, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now, 0.1, 0.26);
    }

    // Fluffy snow thud ('ドサッ・ポフッ')
    playSnowThud(volumeNorm) {
      if (!this.ensureContext()) return;
      const now = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.15);

      const gOsc = this.ctx.createGain();
      gOsc.gain.setValueAtTime(0.24 + volumeNorm * 0.12, now);
      gOsc.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(gOsc);
      gOsc.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.18);

      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(880, now);
        lp.frequency.exponentialRampToValueAtTime(240, now + 0.18);

        const gN = this.ctx.createGain();
        gN.gain.setValueAtTime(0.18, now);
        gN.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        src.connect(lp);
        lp.connect(gN);
        gN.connect(this.ctx.destination);
        src.start(now, 0.2, 0.2);
      }
    }

    // Warm Kamakura chime ('キラッ')
    playFarmCheer(isKamakuraBuilt) {
      if (!this.ensureContext()) return;
      const now = this.ctx.currentTime;
      const notes = isKamakuraBuilt ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.065;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.14, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);

        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    }

    // Grumpy comical puff & snowball counter-pop ('プンプン・ポンッ')
    playYardGrumbleAndPop() {
      if (!this.ensureContext()) return;
      const now = this.ctx.currentTime;
      [210, 185].forEach((f, idx) => {
        const t = now + idx * 0.11;
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.linearRampToValueAtTime(f * 1.18, t + 0.08);

        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 640;

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.13, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);

        osc.connect(lp);
        lp.connect(g);
        g.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.10);
      });
    }

    // Walking snowman shiver & boing ('プルプル・ビヨヨン')
    playSnowmanBoing() {
      if (!this.ensureContext()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(380, now + 0.24);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.27);
    }

    // Comical heavy thud when plugging own doorway ('ボフッ・ズシン')
    playOverloadBlockade() {
      if (!this.ensureContext()) return;
      const now = this.ctx.currentTime;
      [145, 98].forEach((f, idx) => {
        const t = now + idx * 0.13;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 0.65, t + 0.14);

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.22, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.17);
      });
    }

    // Stage clear fanfare
    playStageAdvance() {
      if (!this.ensureContext()) return;
      const now = this.ctx.currentTime;
      const chord = [523.25, 659.25, 783.99, 987.77, 1046.5];
      chord.forEach((f, i) => {
        const t = now + i * 0.08;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.15, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);

        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.58);
      });
    }
  }

  global.SoundEngine = SoundEngine;
})(window);
