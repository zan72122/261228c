// ============================================================================
// 『おだまり！カエル がっしょうだん』 (c134) — Core Configuration & OKLCH Palette
// ============================================================================
(function () {
  'use strict';

  // Exact numerical quantities specified in the Core Instruction Spec (核の指示文)
  const SPEC_COUNTS = {
    FROG_COUNT: 5,           // 5匹のカエル（高音の小柄なカエル〜低音の大きなカエル）
    ACCUMULATION_TYPES: 2,   // 2種類の音の蓄積（1: 高音の小さな星粒, 2: 低音の大きな音玉）
    STAGE_COUNT: 4           // 4段階の変化（1:ぷっくり → 2:からだ超え風船 → 3:隣を押しのける → 4:大解放早口ラッシュ／限界栓抜け）
  };

  // Mechanism Simulation Parameters (機構シミュレーション法パラメータ)
  const MECHANISM_CONFIG = {
    BASE_CHEEK_RADIUS: 0.22,       // 平常時の基本ほっぺ球半径 (world units)
    CHEEK_INFLATION_RATE: 0.25,    // 膨張の速さ: 口閉じ中の実効平均膨張速度 (0.14連続膨張 + 拍ごとの音蓄積膨張 = 約0.25 world units/sec)
    CONTINUOUS_INFLATE_SPEED: 0.14,// 連続ベース膨張速度 (world units/sec)
    NOTE_PULSE_RADIUS: 0.036,      // 歌えなかった1音ごとの追加半径増分 (world units/note)
    STAGE_1_RADIUS: 0.30,          // 段階1（ぷっくりほっぺ）開始半径
    STAGE_2_RADIUS: 0.64,          // 段階2（からだ超え風船ほっぺ）開始半径
    STAGE_3_RADIUS: 1.02,          // 段階3（隣のカエルを押しのける）開始半径
    MAX_CHEEK_RADIUS: 1.68,        // ほっぺ半径の上限（これに達すると過負荷栓抜け・ひっくり返り破綻）
    RUSH_DEFLATE_SPEED: 1.48,      // 段階4（大解放・猛烈早口ラッシュ）時の収縮速度 (world units/sec)
    CONSTRAINT_ITERATIONS: 12,     // 押し合いの制約の反復回数（毎ステップ12回反復で位置・半径めり込み制約を解く）
    CONSTRAINT_RELAXATION: 0.88,   // 位置制約の緩和係数
    STEM_SPRING_K: 1.45,           // ハスの茎のゆるやかな復元バネ係数
    WATER_DRAG: 0.86,              // 水面移動の減衰係数
    MAX_LATERAL_SLIDE: 3.35,       // ハスの葉の安定限界変位（押し出されすぎても転倒破綻）
    POND_STAGE_BOUND: 7.9,         // 池ステージ有効半径
    MAX_VISIBLE_INNER_NOTES: 26    // 片ほっぺ内部に描画する星粒／音玉の上限（両ほっぺ合計最大52個）
  };

  // True OKLCH -> sRGB conversion (D65)
  function oklchToRgb(L, C, hDeg) {
    const hRad = (hDeg * Math.PI) / 180;
    const a = C * Math.cos(hRad);
    const b = C * Math.sin(hRad);

    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    function toSrgb(c) {
      const clamped = Math.max(0, Math.min(1, c));
      return clamped <= 0.0031308
        ? 12.92 * clamped
        : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
    }

    return {
      r: Math.round(toSrgb(rLin) * 255),
      g: Math.round(toSrgb(gLin) * 255),
      b: Math.round(toSrgb(bLin) * 255)
    };
  }

  function oklchToHexInt(L, C, hDeg) {
    const rgb = oklchToRgb(L, C, hDeg);
    return (rgb.r << 16) | (rgb.g << 8) | rgb.b;
  }

  function oklchToCss(L, C, hDeg, alpha) {
    const rgb = oklchToRgb(L, C, hDeg);
    if (alpha !== undefined) {
      return 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + alpha + ')';
    }
    return 'rgb(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ')';
  }

  const PALETTE = {
    skyZenith: oklchToHexInt(0.20, 0.068, 264),
    skyMid: oklchToHexInt(0.30, 0.082, 246),
    skyHorizon: oklchToHexInt(0.42, 0.095, 212),
    fogColor: oklchToHexInt(0.25, 0.062, 250),
    moonLight: oklchToHexInt(0.88, 0.045, 235),
    lanternGlow: oklchToHexInt(0.82, 0.165, 68),
    waterDeep: oklchToHexInt(0.26, 0.085, 232),
    lilyPadRich: oklchToHexInt(0.52, 0.145, 142),
    lotusGold: oklchToHexInt(0.83, 0.175, 82),
    starHigh: oklchToHexInt(0.88, 0.172, 88),
    starHighAlt: oklchToHexInt(0.82, 0.148, 196),
    orbLow: oklchToHexInt(0.73, 0.195, 46),
    orbLowAlt: oklchToHexInt(0.67, 0.205, 338)
  };

  const FROG_PROFILES = [
    {
      id: 0,
      role: 'soprano',
      scale: 0.78,
      baseMass: 0.80,
      anchorX: -4.70,
      anchorZ: 0.48,
      accumulationType: 'STAR_MOTE',
      skinOklch: [0.71, 0.185, 130],
      bellyOklch: [0.85, 0.115, 106],
      cheekOklch: [0.78, 0.155, 105],
      ribbonOklch: [0.64, 0.205, 26],
      formantF1: 920,
      formantF2: 2250,
      waveform: 'triangle',
      score: [72, 74, 76, 77, 76, 74, 72, 0, 76, 77, 79, 81, 79, 77, 76, 0]
    },
    {
      id: 1,
      role: 'alto',
      scale: 0.89,
      baseMass: 0.94,
      anchorX: -2.35,
      anchorZ: -0.14,
      accumulationType: 'STAR_MOTE',
      skinOklch: [0.67, 0.170, 154],
      bellyOklch: [0.83, 0.100, 120],
      cheekOklch: [0.76, 0.148, 168],
      ribbonOklch: [0.75, 0.175, 76],
      formantF1: 760,
      formantF2: 1850,
      waveform: 'triangle',
      score: [67, 0, 72, 72, 71, 69, 67, 0, 72, 74, 76, 77, 76, 74, 72, 0]
    },
    {
      id: 2,
      role: 'tenor',
      scale: 1.00,
      baseMass: 1.10,
      anchorX: 0.0,
      anchorZ: -0.44,
      accumulationType: 'STAR_MOTE',
      skinOklch: [0.62, 0.175, 142],
      bellyOklch: [0.80, 0.105, 112],
      cheekOklch: [0.74, 0.155, 92],
      ribbonOklch: [0.60, 0.210, 350],
      formantF1: 630,
      formantF2: 1480,
      waveform: 'sawtooth',
      score: [64, 60, 64, 65, 64, 62, 60, 64, 67, 65, 64, 65, 67, 62, 64, 0]
    },
    {
      id: 3,
      role: 'baritone',
      scale: 1.14,
      baseMass: 1.32,
      anchorX: 2.35,
      anchorZ: -0.14,
      accumulationType: 'SOUND_ORB',
      skinOklch: [0.56, 0.148, 176],
      bellyOklch: [0.76, 0.092, 142],
      cheekOklch: [0.70, 0.165, 52],
      ribbonOklch: [0.72, 0.175, 62],
      formantF1: 480,
      formantF2: 1120,
      waveform: 'sawtooth',
      score: [55, 0, 55, 0, 57, 59, 60, 55, 60, 0, 57, 0, 55, 59, 60, 55]
    },
    {
      id: 4,
      role: 'bass',
      scale: 1.28,
      baseMass: 1.58,
      anchorX: 4.70,
      anchorZ: 0.48,
      accumulationType: 'SOUND_ORB',
      skinOklch: [0.50, 0.138, 126],
      bellyOklch: [0.73, 0.098, 98],
      cheekOklch: [0.68, 0.175, 342],
      ribbonOklch: [0.54, 0.190, 306],
      formantF1: 350,
      formantF2: 860,
      waveform: 'sawtooth',
      score: [48, 0, 43, 0, 48, 0, 43, 47, 48, 0, 45, 0, 43, 0, 48, 43]
    }
  ];

  const ARRIVAL_STATES = {
    CHOIR_HARMONY: 'STATE_CHOIR_HARMONY',
    MISS_RIPPLE: 'STATE_MISS_RIPPLE',
    SOLO_SCAT_RELEASE: 'STATE_SOLO_SCAT_RELEASE',
    ENSEMBLE_WAVE_SYMPHONY: 'STATE_ENSEMBLE_WAVE_SYMPHONY',
    OVERLOAD_TUMBLE: 'STATE_OVERLOAD_TUMBLE'
  };

  window.GameConfig = {
    SPEC_COUNTS: SPEC_COUNTS,
    MECHANISM_CONFIG: MECHANISM_CONFIG,
    PALETTE: PALETTE,
    FROG_PROFILES: FROG_PROFILES,
    ARRIVAL_STATES: ARRIVAL_STATES,
    oklchToRgb: oklchToRgb,
    oklchToHexInt: oklchToHexInt,
    oklchToCss: oklchToCss
  };
})();
