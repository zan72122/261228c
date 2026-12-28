/* ============================================================================
 * audio.js
 * Procedural WebAudio API comical foley & bouncy marimba pulse (zero external
 * audio files; unlocked safely on first user tap/drag; SVG-only mute toggle).
 * ============================================================================ */
(function (global) {
  'use strict';

  function createAudioEngine() {
    let ctx = null;
    let masterGain = null;
    let rollGain = null;
    let rollFilter = null;
    let muted = false;
    let unlocked = false;
    let bgmTimer = 0;
    let bgmStep = 0;

    // Cheerful pentatonic marimba loop notes (Hz)
    const MARIMBA_SEQ = [261.63, 329.63, 392.00, 523.25, 440.00, 392.00, 329.63, 293.66];

    function ensureContext() {
      if (ctx) {
        if (ctx.state === 'suspended') {
          ctx.resume().catch(function () {});
        }
        return true;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      try {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0.0 : 0.42;
        masterGain.connect(ctx.destination);

        // Continuous soft roller-skate wheel rumble using filtered pink-ish noise
        const bufSize = ctx.sampleRate * 2;
        const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < bufSize; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          data[i] = (b0 + b1 + b2) * 0.35;
        }
        const noiseSrc = ctx.createBufferSource();
        noiseSrc.buffer = noiseBuf;
        noiseSrc.loop = true;

        rollFilter = ctx.createBiquadFilter();
        rollFilter.type = 'bandpass';
        rollFilter.frequency.value = 220;
        rollFilter.Q.value = 2.2;

        rollGain = ctx.createGain();
        rollGain.gain.value = 0.0;

        noiseSrc.connect(rollFilter);
        rollFilter.connect(rollGain);
        rollGain.connect(masterGain);
        noiseSrc.start();

        unlocked = true;
        return true;
      } catch (e) {
        return false;
      }
    }

    function unlock() {
      if (ensureContext() && ctx && ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
    }

    function setMuted(m) {
      muted = !!m;
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(muted ? 0.0 : 0.42, ctx.currentTime, 0.04);
      }
      return muted;
    }

    function toggleMute() {
      unlock();
      return setMuted(!muted);
    }

    function playTone(freqStart, freqEnd, dur, type, vol, delay) {
      if (!unlocked || muted || !ctx) return;
      const t0 = ctx.currentTime + (delay || 0);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(Math.max(30, freqStart), t0);
      if (freqEnd && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
      }
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol || 0.18, t0 + Math.min(0.018, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    function playDeliveryPop(stackCount) {
      const pitchBoost = Math.min(8, stackCount || 1) * 32;
      playTone(392 + pitchBoost, 587 + pitchBoost, 0.12, 'triangle', 0.24, 0);
      playTone(587 + pitchBoost, 880 + pitchBoost, 0.18, 'sine', 0.22, 0.09);
    }

    function playBoing() {
      playTone(155, 420, 0.19, 'sine', 0.26, 0);
      playTone(420, 210, 0.16, 'triangle', 0.16, 0.12);
    }

    function playSplash() {
      playTone(520, 180, 0.14, 'sine', 0.18, 0);
      playTone(760, 340, 0.11, 'triangle', 0.14, 0.05);
    }

    function playDogBark() {
      playTone(310, 470, 0.08, 'sawtooth', 0.12, 0);
      playTone(470, 260, 0.09, 'triangle', 0.14, 0.06);
    }

    function playDroneSwoop() {
      playTone(640, 360, 0.22, 'sawtooth', 0.10, 0);
    }

    function playParcelDrop() {
      playTone(280, 130, 0.15, 'triangle', 0.20, 0);
    }

    function playRefillChime() {
      playTone(440, 554.37, 0.10, 'triangle', 0.18, 0);
      playTone(659.25, 880, 0.15, 'sine', 0.18, 0.08);
    }

    function playVictoryFanfare() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach(function (n, idx) {
        playTone(n, n * 1.01, 0.24, 'triangle', 0.22, idx * 0.10);
      });
    }

    function playOverloadTumble() {
      playTone(340, 260, 0.18, 'sawtooth', 0.15, 0.0);
      playTone(250, 185, 0.20, 'sawtooth', 0.15, 0.17);
      playTone(175, 98, 0.36, 'triangle', 0.22, 0.35);
    }

    function updateFrame(dt, speedNorm, stage) {
      if (!unlocked || !ctx || muted) return;
      if (rollGain && rollFilter) {
        const targetVol = Math.max(0, Math.min(0.14, speedNorm * 0.11));
        rollGain.gain.setTargetAtTime(targetVol, ctx.currentTime, 0.08);
        rollFilter.frequency.setTargetAtTime(180 + speedNorm * 240, ctx.currentTime, 0.08);
      }
      if (speedNorm > 0.12) {
        const tempo = stage === 3 ? 0.22 : stage === 2 ? 0.26 : 0.31;
        bgmTimer += dt;
        if (bgmTimer >= tempo) {
          bgmTimer = 0;
          const note = MARIMBA_SEQ[bgmStep % MARIMBA_SEQ.length];
          const octave = stage === 3 && (bgmStep % 2 === 1) ? 1.25 : 1.0;
          playTone(note * octave, note * octave * 0.995, 0.11, 'sine', 0.065, 0);
          bgmStep++;
        }
      }
    }

    return {
      unlock: unlock,
      toggleMute: toggleMute,
      isMuted: function () { return muted; },
      playDeliveryPop: playDeliveryPop,
      playBoing: playBoing,
      playSplash: playSplash,
      playDogBark: playDogBark,
      playDroneSwoop: playDroneSwoop,
      playParcelDrop: playParcelDrop,
      playRefillChime: playRefillChime,
      playVictoryFanfare: playVictoryFanfare,
      playOverloadTumble: playOverloadTumble,
      updateFrame: updateFrame
    };
  }

  global.SkateAudio = {
    createAudioEngine: createAudioEngine
  };
})(window);
