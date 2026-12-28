// ============================================================================
// WebAudio 5-Voice Formant Frog Choir & Comical Scat Synthesizer
// ============================================================================
(function () {
  'use strict';

  class FrogChoirAudio {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
      this.muted = false;
      this.unlocked = false;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(function () {});
        }
        this.unlocked = true;
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -16;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 5;
        this.compressor.attack.value = 0.005;
        this.compressor.release.value = 0.16;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0.0 : 0.48;

        this.compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.unlocked = true;
      } catch (e) {
        this.ctx = null;
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      if (!this.ctx) this.init();
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(this.muted ? 0.0 : 0.48, now, 0.03);
      }
      return this.muted;
    }

    midiToFreq(midi) {
      return 440 * Math.pow(2, (midi - 69) / 12);
    }

    // Standard choir singing voice ("ケロ♪" / "グワッ♪") with shove-induced comical vibrato
    playChoirNote(profile, midi, duration, shoveAmount) {
      if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const freq = this.midiToFreq(midi);

      const osc = this.ctx.createOscillator();
      osc.type = profile.waveform;
      // Cute frog pitch scoop ("けろ♪")
      osc.frequency.setValueAtTime(freq * 0.88, now);
      osc.frequency.exponentialRampToValueAtTime(freq, now + 0.045);

      // Cross-entity physical shove induces comical voice wobble!
      let lfo = null;
      let lfoGain = null;
      if (shoveAmount > 0.02) {
        lfo = this.ctx.createOscillator();
        lfoGain = this.ctx.createGain();
        lfo.frequency.setValueAtTime(11.5, now);
        lfoGain.gain.setValueAtTime(Math.min(34, 8 + shoveAmount * 28), now);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        lfo.start(now);
        lfo.stop(now + duration + 0.08);
      }

      const f1 = this.ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(profile.formantF1 * 0.82, now);
      f1.frequency.exponentialRampToValueAtTime(profile.formantF1 * 1.15, now + 0.06);
      f1.Q.value = 3.6;

      const f2 = this.ctx.createBiquadFilter();
      f2.type = 'peaking';
      f2.frequency.setValueAtTime(profile.formantF2, now);
      f2.gain.value = 7.0;
      f2.Q.value = 2.4;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.24, now + 0.028);
      env.gain.exponentialRampToValueAtTime(0.14, now + duration * 0.65);
      env.gain.exponentialRampToValueAtTime(0.0001, now + duration + 0.05);

      osc.connect(f1);
      f1.connect(f2);
      f2.connect(env);
      env.connect(this.compressor);

      osc.start(now);
      osc.stop(now + duration + 0.07);
    }

    // Muffled internal note ("んっ！") when mouth is closed and star/orb packs into cheek
    playMuffledStore(profile, midi, fullnessRatio) {
      if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const baseFreq = this.midiToFreq(midi) * (1.0 + fullnessRatio * 0.14);

      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * 0.92, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, now + 0.09);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(340 + fullnessRatio * 180, now);
      lp.Q.value = 4.2;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.16, now + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

      osc.connect(lp);
      lp.connect(env);
      env.connect(this.compressor);

      osc.start(now);
      osc.stop(now + 0.13);
    }

    // Stage 4 Rapid-Fire Scat Note ("ケロケロケロッ！！" / "グワグワグワッ！！")
    playRapidScatNote(profile, midi, burstIndex) {
      if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const jitter = 1 + ((burstIndex % 3) - 1) * 0.018;
      const freq = this.midiToFreq(midi) * jitter;

      const osc = this.ctx.createOscillator();
      osc.type = profile.accumulationType === 'STAR_MOTE' ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq * 0.78, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.032);
      osc.frequency.exponentialRampToValueAtTime(freq, now + 0.068);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(profile.formantF1 * 1.25, now);
      bp.Q.value = 2.8;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.27, now + 0.010);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.082);

      osc.connect(bp);
      bp.connect(env);
      env.connect(this.compressor);

      osc.start(now);
      osc.stop(now + 0.095);

      // Extra twinkly harmonic chime for star motes or deep sub-thump for sound orbs
      const subOsc = this.ctx.createOscillator();
      const subEnv = this.ctx.createGain();
      if (profile.accumulationType === 'STAR_MOTE') {
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(freq * 2.0, now);
        subEnv.gain.setValueAtTime(0.08, now);
        subEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      } else {
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(Math.max(55, freq * 0.5), now);
        subEnv.gain.setValueAtTime(0.18, now);
        subEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      }
      subOsc.connect(subEnv);
      subEnv.connect(this.compressor);
      subOsc.start(now);
      subOsc.stop(now + 0.12);
    }

    // Rubbery mouth close ("むぎゅっ！") or open ("ぱかっ！")
    playMouthToggle(closing, scale) {
      if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      const base = 360 / scale;
      if (closing) {
        osc.frequency.setValueAtTime(base * 1.35, now);
        osc.frequency.exponentialRampToValueAtTime(base * 0.62, now + 0.085);
      } else {
        osc.frequency.setValueAtTime(base * 0.72, now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.65, now + 0.075);
      }
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.22, now + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      osc.connect(env);
      env.connect(this.compressor);
      osc.start(now);
      osc.stop(now + 0.11);
    }

    // Overload cork-pop & dizzy tumble ("ポンッ！ぷはぁ〜！")
    playOverloadUncork() {
      if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      // Cork pop
      const pop = this.ctx.createOscillator();
      const popEnv = this.ctx.createGain();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(190, now);
      pop.frequency.exponentialRampToValueAtTime(760, now + 0.055);
      popEnv.gain.setValueAtTime(0.35, now);
      popEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      pop.connect(popEnv);
      popEnv.connect(this.compressor);
      pop.start(now);
      pop.stop(now + 0.1);

      // Comical descending dizzy slide + star arpeggio
      const slide = this.ctx.createOscillator();
      const slideEnv = this.ctx.createGain();
      slide.type = 'triangle';
      slide.frequency.setValueAtTime(620, now + 0.06);
      slide.frequency.exponentialRampToValueAtTime(165, now + 0.44);
      slideEnv.gain.setValueAtTime(0.22, now + 0.06);
      slideEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);
      slide.connect(slideEnv);
      slideEnv.connect(this.compressor);
      slide.start(now + 0.06);
      slide.stop(now + 0.48);
    }

    // Springy upright recovery boing ("びよん♪")
    playRecoveryBoing() {
      if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(540, now + 0.18);
      env.gain.setValueAtTime(0.24, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(env);
      env.connect(this.compressor);
      osc.start(now);
      osc.stop(now + 0.24);
    }

    // Water droplet plop when tapping empty pond water
    playWaterSplash() {
      if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.075);
      env.gain.setValueAtTime(0.16, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      osc.connect(env);
      env.connect(this.compressor);
      osc.start(now);
      osc.stop(now + 0.12);
    }

    // Celebratory lotus-bloom chord shimmer on Ensemble Wave Symphony
    playLotusSymphonyChord() {
      if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const chord = [72, 76, 79, 83, 86];
      for (let i = 0; i < chord.length; i++) {
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(this.midiToFreq(chord[i]), now + i * 0.04);
        env.gain.setValueAtTime(0.0001, now + i * 0.04);
        env.gain.linearRampToValueAtTime(0.11, now + i * 0.04 + 0.03);
        env.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.04 + 0.55);
        osc.connect(env);
        env.connect(this.compressor);
        osc.start(now + i * 0.04);
        osc.stop(now + i * 0.04 + 0.58);
      }
    }
  }

  window.FrogChoirAudio = FrogChoirAudio;
})();
