/* ============================================================================
 * Procedural WebAudio Sound Synthesizer (Zero External Audio Files)
 * Unlocks on first pointer gesture; SVG speaker button toggles mute cleanly.
 * ============================================================================ */
(function (global) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.unlocked = false;
      this.suckNode = null;
      this.suckGain = null;
      this.suckFilter = null;
      this.lastSquishTime = 0;
      this.lastClinkTime = 0;
      this.lastBubbleTime = 0;
    }

    unlock() {
      if (this.unlocked && this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        this._setupSuctionLoop();
        this.unlocked = true;
      } catch (e) {
        this.ctx = null;
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.suckGain && this.ctx) {
        this.suckGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      }
      return this.muted;
    }

    _setupSuctionLoop() {
      if (!this.ctx) return;
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        data[i] = (b0 + b1 + b2 + w * 0.018) * 3.2;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 520;
      filter.Q.value = 3.2;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.0;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start();

      this.suckNode = src;
      this.suckFilter = filter;
      this.suckGain = gain;
    }

    updateSuction(power, isBlocked) {
      if (!this.ctx || !this.suckGain || this.muted) {
        if (this.suckGain && this.ctx) {
          this.suckGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
        }
        return;
      }
      const now = this.ctx.currentTime;
      const p = Math.max(0, Math.min(1, power));
      const targetGain = p * (isBlocked ? 0.10 : 0.16);
      const targetFreq = isBlocked ? 220 + p * 120 : 440 + p * 620;
      this.suckGain.gain.setTargetAtTime(targetGain, now, 0.05);
      this.suckFilter.frequency.setTargetAtTime(targetFreq, now, 0.06);
      this.suckFilter.Q.setTargetAtTime(isBlocked ? 6.5 : 2.8, now, 0.06);

      if (p > 0.22 && now - this.lastBubbleTime > (isBlocked ? 0.24 : 0.11)) {
        this.lastBubbleTime = now;
        this.playBubbleBlip(isBlocked);
      }
    }

    playBubbleBlip(muffled) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const f0 = muffled ? 150 + Math.random() * 50 : 360 + Math.random() * 280;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f0 * (muffled ? 0.78 : 1.75), now + 0.055);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(muffled ? 0.055 : 0.045, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.06);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.065);
    }

    // "スポン！" cork-pop when pearl shoots out of straw top
    playPop(comboIndex) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const boost = Math.min(6, comboIndex || 0) * 36;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(210 + boost * 0.5, now);
      osc.frequency.exponentialRampToValueAtTime(740 + boost, now + 0.065);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.10);
    }

    // "むぎゅっ" soft rubbery squish when large pearl catches or dango cluster forms
    playSquish(isClusterJam) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      if (now - this.lastSquishTime < 0.18) return;
      this.lastSquishTime = now;

      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      if (isClusterJam) {
        osc.frequency.setValueAtTime(195, now);
        osc.frequency.linearRampToValueAtTime(118, now + 0.09);
        osc.frequency.linearRampToValueAtTime(230, now + 0.19);
      } else {
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.linearRampToValueAtTime(150, now + 0.08);
        osc.frequency.linearRampToValueAtTime(185, now + 0.14);
      }
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.14, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + (isClusterJam ? 0.21 : 0.15));
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    }

    // "カランコロン" ice-glass clink when shaking or tapping the cup
    playIceClink(intensity) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      if (now - this.lastClinkTime < 0.095) return;
      this.lastClinkTime = now;

      const freqs = [1380, 1960, 2640];
      const baseJitter = (Math.random() - 0.5) * 140;
      const vol = Math.min(0.14, 0.04 + (intensity || 0.5) * 0.09);

      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f + baseJitter, now + idx * 0.012);
        g.gain.setValueAtTime(0.0005, now + idx * 0.012);
        g.gain.linearRampToValueAtTime(vol / (idx + 1), now + idx * 0.012 + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.012 + 0.095);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now + idx * 0.012);
        osc.stop(now + idx * 0.012 + 0.10);
      });
    }

    // "コロン♪" glass bowl landing chime
    playBowlDrop(countIndex) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
      const freq = pentatonic[(countIndex || 0) % pentatonic.length];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.13, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    }

    // Stage clear / finale warm marimba chord
    playStageChime(isFinale) {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      const notes = isFinale
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        const t = now + i * 0.075;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.15, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.45);
      });
    }
  }

  global.SoundEngine = SoundEngine;
})(window);
