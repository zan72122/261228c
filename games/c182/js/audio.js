/* ============================================================================
 * js/audio.js
 * Procedural Web Audio Foley & Comical Cartoon SFX Engine
 * Unlocks cleanly on first user gesture; supports SVG mute toggle; zero external files.
 * ============================================================================ */
(function (global) {
  'use strict';

  class KumaAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.master = null;
      this.noiseBuf = null;
      this._lastSteamTick = 0;
    }

    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.72;
        this.master.connect(this.ctx.destination);

        // Prebuild 1.5s white noise buffer for cloth, steam, and sneeze foley
        const len = Math.floor(this.ctx.sampleRate * 1.5);
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime, 0.03);
      }
      return this.muted;
    }

    _tone(type, fStart, fEnd, dur, gainPeak, delay) {
      if (!this.ctx || this.muted) return;
      const t0 = this.ctx.currentTime + (delay || 0);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, fStart), t0);
      if (fEnd && fEnd !== fStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t0 + dur);
      }
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.02, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    _noise(filterType, freq, q, dur, gainPeak, delay) {
      if (!this.ctx || !this.noiseBuf || this.muted) return;
      const t0 = this.ctx.currentTime + (delay || 0);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = filterType;
      filt.frequency.setValueAtTime(freq, t0);
      filt.Q.setValueAtTime(q || 1.2, t0);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.03, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.master);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    }

    // Card tap UI chime
    playSelectCard() {
      this.unlock();
      this._tone('triangle', 520, 760, 0.11, 0.22, 0);
      this._tone('sine', 780, 1040, 0.10, 0.14, 0.04);
    }

    // Bare hand slip: whole jar spins on wood table!
    playJarSlipSpin() {
      this.unlock();
      this._tone('sine', 290, 620, 0.22, 0.20, 0);
      this._tone('sine', 620, 340, 0.24, 0.18, 0.18);
      this._noise('bandpass', 650, 2.2, 0.35, 0.12, 0);
    }

    // Towel cloth wrap swoosh
    playTowelWrap() {
      this.unlock();
      this._noise('bandpass', 900, 1.1, 0.24, 0.24, 0);
      this._tone('triangle', 220, 330, 0.15, 0.16, 0.05);
    }

    // Stage 1 -> 2: Lid warps slightly ("キュッ！" high-pitched squeak + 1mm gap)
    playLidWarpKyu() {
      this.unlock();
      this._tone('sine', 960, 1580, 0.13, 0.30, 0);
      this._tone('triangle', 1480, 1160, 0.12, 0.24, 0.11);
      this._tone('sine', 640, 880, 0.14, 0.18, 0.22);
    }

    // Stage 2: Pliers metal clamp & strain lift (Bear dangles + 2mm steam)
    playPliersClamp() {
      this.unlock();
      this._tone('square', 820, 460, 0.06, 0.18, 0);
      this._tone('triangle', 1240, 920, 0.08, 0.20, 0.04);
    }

    playBearDangleLift() {
      this.unlock();
      this._tone('sawtooth', 180, 370, 0.36, 0.14, 0);
      this._tone('sine', 420, 560, 0.25, 0.20, 0.20);
      this._noise('bandpass', 2400, 2.5, 0.42, 0.18, 0.24);
    }

    // Elephant stomp & steady hold
    playElephantStep() {
      this.unlock();
      this._tone('sine', 110, 48, 0.24, 0.36, 0);
      this._noise('lowpass', 240, 0.9, 0.18, 0.22, 0);
      this._tone('sawtooth', 240, 295, 0.22, 0.12, 0.12);
    }

    // Stage 3 Climax (3/4 mark): Elephant inhale -> giant comical SNEEZE -> jar bounce & max steam!
    playElephantInhaleTickle() {
      this.unlock();
      this._noise('bandpass', 1350, 3.0, 0.16, 0.15, 0);
      this._tone('sine', 380, 540, 0.16, 0.14, 0);
    }

    playElephantSneezeClimax() {
      this.unlock();
      // Big "ハッ..."
      this._tone('triangle', 320, 620, 0.16, 0.22, 0);
      // "...クション！！"
      this._noise('bandpass', 1100, 0.8, 0.38, 0.42, 0.15);
      this._tone('sawtooth', 420, 145, 0.34, 0.30, 0.15);
      // Jar bounce & rapid loose thread rattle
      this._tone('sine', 520, 880, 0.12, 0.24, 0.36);
      this._tone('triangle', 740, 980, 0.10, 0.20, 0.48);
      this._tone('triangle', 840, 1120, 0.10, 0.20, 0.58);
      // Vigorous steam jet hiss
      this._noise('highpass', 1800, 1.0, 0.55, 0.22, 0.52);
    }

    // Comical decoy mishap sounds (butter slip, feather tickle, plunger pop, chick piyo, frog boing)
    playComicalMishap(kind) {
      this.unlock();
      if (kind === 'butter') {
        this._tone('sine', 420, 1180, 0.20, 0.22, 0);
        this._tone('sine', 1180, 280, 0.22, 0.20, 0.16);
      } else if (kind === 'feather' || kind === 'mittens') {
        this._tone('sine', 780, 1020, 0.09, 0.18, 0);
        this._tone('sine', 860, 1180, 0.09, 0.18, 0.10);
      } else if (kind === 'plunger') {
        this._tone('sine', 190, 680, 0.14, 0.30, 0.08);
      } else if (kind === 'chick') {
        this._tone('sine', 1320, 1760, 0.09, 0.22, 0);
        this._tone('sine', 1420, 1840, 0.09, 0.22, 0.12);
      } else {
        // frog boing
        this._tone('triangle', 210, 640, 0.26, 0.26, 0);
      }
    }

    // Small looseness progress feedback on every touch
    playSmallLoosenCreak(progress01) {
      this.unlock();
      const base = 360 + (progress01 || 0) * 320;
      this._tone('triangle', base, base * 1.18, 0.09, 0.15, 0);
    }

    // Ambient subtle steam puff tick
    playSteamPuff(intensity) {
      if (!this.ctx || this.muted) return;
      const now = performance.now();
      if (now - this._lastSteamTick < 260) return;
      this._lastSteamTick = now;
      this._noise('bandpass', 2300, 1.8, 0.18, Math.min(0.14, 0.04 * intensity), 0);
    }

    // Cute fly buzz & tiny landing plink
    playFlyLand() {
      this.unlock();
      this._tone('sawtooth', 265, 290, 0.18, 0.09, 0);
      this._tone('sine', 1250, 1560, 0.08, 0.18, 0.18);
    }

    // Stage 4 WIN: Lid opens with resonant "ポンッ！" + cheerful celebration notes
    playLidPopOpen() {
      this.unlock();
      // Hollow cork/jar "ポンッ！"
      this._tone('sine', 210, 640, 0.11, 0.42, 0);
      this._tone('triangle', 340, 520, 0.09, 0.26, 0.02);
      // Warm marimba celebration fanfare
      const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
      notes.forEach((n, idx) => {
        this._tone('triangle', n, n * 1.005, 0.26, 0.22, 0.16 + idx * 0.085);
      });
    }

    // Hard hit on Stage 4: Lid clanks & tightens backward!
    playHardHitRetighten() {
      this.unlock();
      this._tone('square', 360, 150, 0.15, 0.28, 0);
      this._tone('sawtooth', 520, 240, 0.22, 0.22, 0.04);
      this._noise('bandpass', 720, 2.0, 0.14, 0.24, 0);
    }

    // Overload failure: Cross-threaded lid locks askew ("ガチッ…トホホ")
    playRelockFailure() {
      this.unlock();
      this._tone('square', 310, 135, 0.18, 0.30, 0);
      this._tone('sawtooth', 260, 195, 0.24, 0.20, 0.18);
      this._tone('sawtooth', 190, 128, 0.38, 0.22, 0.40);
    }
  }

  global.KumaAudio = KumaAudio;
})(window);
