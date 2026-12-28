(function (global) {
  'use strict';

  var ctx = null;
  var masterGain = null;
  var isMuted = false;

  // Continuous iron steam sizzle nodes
  var sizzleGain = null;
  var sizzleFilter = null;
  var sizzleReady = false;

  // Warm major pentatonic frequencies (C5, D5, E5, G5, A5, C6, D6, E6, G6, A6)
  var PENTATONIC = [
    523.25, 587.33, 659.25, 783.99, 880.0,
    1046.5, 1174.66, 1318.51, 1567.98, 1760.0
  ];

  function ensureContext() {
    if (!ctx) {
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = isMuted ? 0.0 : 0.72;
      masterGain.connect(ctx.destination);
      setupSizzleLoop();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
    return ctx;
  }

  function setupSizzleLoop() {
    if (!ctx || sizzleReady) return;
    var bufferSize = ctx.sampleRate * 2;
    var noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    var data = noiseBuffer.getChannelData(0);
    for (var i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;

    sizzleFilter = ctx.createBiquadFilter();
    sizzleFilter.type = 'bandpass';
    sizzleFilter.frequency.value = 1800;
    sizzleFilter.Q.value = 1.4;

    sizzleGain = ctx.createGain();
    sizzleGain.gain.value = 0.0;

    src.connect(sizzleFilter);
    sizzleFilter.connect(sizzleGain);
    sizzleGain.connect(masterGain);
    src.start(0);
    sizzleReady = true;
  }

  function toggleMute() {
    isMuted = !isMuted;
    if (ctx && masterGain) {
      masterGain.gain.setTargetAtTime(isMuted ? 0.0 : 0.72, ctx.currentTime, 0.03);
    }
    return isMuted;
  }

  // Tactile "パチッ・コトン" bead snap sound
  function playBeadPlace(stepIndex, colorIdx) {
    var ac = ensureContext();
    if (!ac || isMuted) return;
    var now = ac.currentTime;
    var noteFreq = PENTATONIC[(stepIndex + (colorIdx || 0)) % PENTATONIC.length];

    // Wooden marimba fundamental
    var osc = ac.createOscillator();
    var gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(noteFreq * 1.04, now);
    osc.frequency.exponentialRampToValueAtTime(noteFreq, now + 0.025);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.19);

    // Crisp plastic peg "click" transient
    var clickOsc = ac.createOscillator();
    var clickGain = ac.createGain();
    clickOsc.type = 'sine';
    clickOsc.frequency.setValueAtTime(2150, now);
    clickOsc.frequency.exponentialRampToValueAtTime(680, now + 0.022);
    clickGain.gain.setValueAtTime(0.16, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.026);
    clickOsc.connect(clickGain);
    clickGain.connect(masterGain);
    clickOsc.start(now);
    clickOsc.stop(now + 0.03);
  }

  // Playful "ポンッ！" when swapping/popping an existing bead to spare pile
  function playBeadPop() {
    var ac = ensureContext();
    if (!ac || isMuted) return;
    var now = ac.currentTime;
    var osc = ac.createOscillator();
    var gain = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(790, now + 0.085);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  // Multi-grain "ジャラジャラ" clatter when spare beads roll or get stirred
  function playBeadRattle(count) {
    var ac = ensureContext();
    if (!ac || isMuted) return;
    var grains = Math.min(7, Math.max(1, count || 3));
    var now = ac.currentTime;
    for (var i = 0; i < grains; i++) {
      var t = now + i * 0.026 + Math.random() * 0.015;
      var osc = ac.createOscillator();
      var g = ac.createGain();
      osc.type = 'triangle';
      var f = 950 + Math.random() * 1150;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, t + 0.032);
      g.gain.setValueAtTime(0.075, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.045);
    }
  }

  // Ceramic dish select chime
  function playBowlSelect(colorIdx) {
    var ac = ensureContext();
    if (!ac || isMuted) return;
    var now = ac.currentTime;
    var f = PENTATONIC[(colorIdx || 0) % 8];
    var osc = ac.createOscillator();
    var g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  // Parchment sheet float sound
  function playSheetDrop() {
    var ac = ensureContext();
    if (!ac || isMuted) return;
    var now = ac.currentTime;
    var osc = ac.createOscillator();
    var g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.22);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  // Modulate continuous steam/melting hiss during ironing
  function updateIronSizzle(isContact, normHeat, speed) {
    if (!ctx || !sizzleReady || isMuted) {
      if (sizzleGain && ctx) {
        sizzleGain.gain.setTargetAtTime(0.0, ctx.currentTime, 0.05);
      }
      return;
    }
    var targetVol = isContact ? Math.min(0.16, 0.04 + normHeat * 0.09 + Math.min(1, speed * 0.25) * 0.03) : 0.0;
    var targetFreq = 1250 + normHeat * 1400 + Math.min(1, speed * 0.3) * 500;
    sizzleGain.gain.setTargetAtTime(targetVol, ctx.currentTime, 0.04);
    sizzleFilter.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.06);
  }

  // Completion Beat 1: Crisp Pixel Plate ("パキン・キラッ！")
  function playCompleteCrisp() {
    var ac = ensureContext();
    if (!ac || isMuted) return;
    var notes = [523.25, 659.25, 783.99, 1046.5];
    var now = ac.currentTime;
    notes.forEach(function (f, idx) {
      var t = now + idx * 0.065;
      var osc = ac.createOscillator();
      var g = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  }

  // Completion Beat 2: Glossy Fused Plate ("キラッ・パキン！" sparkling glockenspiel)
  function playCompleteGlossy() {
    var ac = ensureContext();
    if (!ac || isMuted) return;
    var notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    var now = ac.currentTime;
    notes.forEach(function (f, idx) {
      var t = now + idx * 0.055;
      var osc = ac.createOscillator();
      var g = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.20, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  }

  // Completion Beat 3: Comical Melty Marble Plate ("ぷにょん・キラッ♪")
  function playCompleteMarble() {
    var ac = ensureContext();
    if (!ac || isMuted) return;
    var now = ac.currentTime;
    var boing = ac.createOscillator();
    var bg = ac.createGain();
    boing.type = 'sine';
    boing.frequency.setValueAtTime(290, now);
    boing.frequency.exponentialRampToValueAtTime(620, now + 0.16);
    boing.frequency.exponentialRampToValueAtTime(440, now + 0.30);
    boing.frequency.exponentialRampToValueAtTime(880, now + 0.44);
    bg.gain.setValueAtTime(0.22, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    boing.connect(bg);
    bg.connect(masterGain);
    boing.start(now);
    boing.stop(now + 0.55);

    [659.25, 880.0, 1174.66].forEach(function (f, idx) {
      var t = now + 0.18 + idx * 0.08;
      var osc = ac.createOscillator();
      var g = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.40);
    });
  }

  // Failure Beat: Unfused Collapse ("ぷるぷる・ポロポロ…")
  function playFailCollapse() {
    var ac = ensureContext();
    if (!ac || isMuted) return;
    var notes = [523.25, 466.16, 392.0, 329.63];
    var now = ac.currentTime;
    notes.forEach(function (f, idx) {
      var t = now + idx * 0.085;
      var osc = ac.createOscillator();
      var g = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.linearRampToValueAtTime(f * 0.92, t + 0.07);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.18);
    });
    playBeadRattle(6);
  }

  function playShelfChime(styleKey, slotIdx) {
    var ac = ensureContext();
    if (!ac || isMuted) return;
    var now = ac.currentTime;
    var base = PENTATONIC[(slotIdx * 2) % PENTATONIC.length];
    var osc = ac.createOscillator();
    var g = ac.createGain();
    osc.type = styleKey === 'CRISP' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(base, now);
    if (styleKey === 'MARBLE') {
      osc.frequency.exponentialRampToValueAtTime(base * 1.18, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(base, now + 0.30);
    }
    g.gain.setValueAtTime(0.20, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  global.AUDIO = {
    ensureContext: ensureContext,
    toggleMute: toggleMute,
    playBeadPlace: playBeadPlace,
    playBeadPop: playBeadPop,
    playBeadRattle: playBeadRattle,
    playBowlSelect: playBowlSelect,
    playSheetDrop: playSheetDrop,
    updateIronSizzle: updateIronSizzle,
    playCompleteCrisp: playCompleteCrisp,
    playCompleteGlossy: playCompleteGlossy,
    playCompleteMarble: playCompleteMarble,
    playFailCollapse: playFailCollapse,
    playShelfChime: playShelfChime
  };
})(window);
