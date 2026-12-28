(function (global) {
  'use strict';

  function createAudioEngine() {
    let ctx = null;
    let muted = false;
    let cruiseOsc = null;
    let cruiseGain = null;

    function ensureContext() {
      if (muted) return null;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!ctx) {
        try {
          ctx = new AudioCtx();
        } catch (e) {
          return null;
        }
      }
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }

    function playTone(freqStart, freqEnd, duration, type, peakGain, delaySec) {
      const c = ensureContext();
      if (!c) return;
      const now = c.currentTime + (delaySec || 0);
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(Math.max(30, freqStart), now);
      if (freqEnd && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain || 0.14, now + Math.min(0.02, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    return {
      unlock() {
        ensureContext();
      },
      isMuted() {
        return muted;
      },
      toggleMute() {
        muted = !muted;
        if (muted && cruiseGain && ctx) {
          cruiseGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
        }
        return muted;
      },
      playStep(pitchShift) {
        const base = 150 + (pitchShift || 0) * 25;
        playTone(base, base * 0.68, 0.085, 'triangle', 0.12, 0);
      },
      playSquish() {
        playTone(190, 92, 0.18, 'sawtooth', 0.08, 0);
        playTone(125, 240, 0.16, 'sine', 0.11, 0.06);
      },
      playPopRelease() {
        playTone(220, 520, 0.14, 'sine', 0.16, 0);
        playTone(440, 660, 0.11, 'triangle', 0.10, 0.05);
      },
      playGateChime(ok) {
        if (ok) {
          playTone(659.25, 659.25, 0.13, 'sine', 0.13, 0);
          playTone(880.0, 880.0, 0.18, 'sine', 0.13, 0.11);
        } else {
          playTone(210, 165, 0.16, 'triangle', 0.12, 0);
          playTone(165, 140, 0.18, 'triangle', 0.11, 0.13);
        }
      },
      playPlaceLuggage(isTidy) {
        if (isTidy) {
          playTone(330, 495, 0.11, 'triangle', 0.14, 0);
          playTone(587.33, 783.99, 0.15, 'sine', 0.12, 0.06);
        } else {
          playTone(210, 128, 0.15, 'triangle', 0.14, 0);
        }
      },
      playHeart() {
        playTone(523.25, 659.25, 0.12, 'sine', 0.12, 0);
        playTone(783.99, 1046.5, 0.20, 'sine', 0.12, 0.08);
      },
      playCloud() {
        playTone(195, 138, 0.22, 'sine', 0.11, 0);
        playTone(155, 112, 0.24, 'triangle', 0.09, 0.12);
      },
      playChestDrum() {
        playTone(135, 78, 0.09, 'sine', 0.18, 0);
        playTone(148, 84, 0.09, 'sine', 0.18, 0.11);
        playTone(132, 76, 0.11, 'sine', 0.18, 0.22);
      },
      playOverloadCollapse() {
        playTone(240, 110, 0.22, 'triangle', 0.14, 0);
        playTone(185, 88, 0.24, 'sine', 0.13, 0.12);
        playTone(145, 74, 0.28, 'triangle', 0.12, 0.25);
      },
      playDepartureMelody() {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        for (let i = 0; i < notes.length; i++) {
          playTone(notes[i], notes[i], 0.22, 'sine', 0.13, i * 0.14);
        }
      },
      setCruiseHum(speedFactor) {
        if (muted || speedFactor <= 0.01) {
          if (cruiseGain && ctx) {
            cruiseGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
          }
          return;
        }
        const c = ensureContext();
        if (!c) return;
        if (!cruiseOsc) {
          cruiseOsc = c.createOscillator();
          cruiseGain = c.createGain();
          cruiseOsc.type = 'sine';
          cruiseOsc.frequency.setValueAtTime(78, c.currentTime);
          cruiseGain.gain.setValueAtTime(0.0001, c.currentTime);
          cruiseOsc.connect(cruiseGain);
          cruiseGain.connect(c.destination);
          cruiseOsc.start();
        }
        cruiseOsc.frequency.setTargetAtTime(72 + speedFactor * 36, c.currentTime, 0.2);
        cruiseGain.gain.setTargetAtTime(0.035 * Math.min(1, speedFactor), c.currentTime, 0.2);
      }
    };
  }

  global.AudioSystem = {
    createAudioEngine
  };
})(typeof window !== 'undefined' ? window : globalThis);
