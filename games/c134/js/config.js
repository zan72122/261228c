// ============================================================================
// 『おだまり！カエル がっしょうだん』 (c134) — Core Configuration & OKLCH Palette
// Expanded twilight dynamic range (deep abyss L=0.11 to luminous highlights)
// & 5 distinct amphibian species profiles with morphometry, patterns, and pad hues
// ============================================================================
(function () {
  'use strict';

  // Exact numerical quantities specified in the Core Instruction Spec (核の指示文)
  const SPEC_COUNTS = {
    FROG_COUNT: 5,           // 5匹のカエル（高音の小柄なカエル〜低音の大きなカエル）
    ACCUMULATION_TYPES: 2,   // 2種類の音の蓄積（1: 高音の小さな星粒, 2: 低音の大きな音玉）
    STAGE_COUNT: 4           // 4段階の変化（1:ぷっくり → 2:からだ超え風船 → 3:隣を押しのける → 4:大解放早口ラッシュ／限界栓抜け）
  };

  // Mechanism Simulation Parameters (機構シミュレーション法パラメータ — 不変仕様)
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

  // High-contrast twilight waterside OKLCH palette
  const PALETTE = {
    skyZenith: oklchToHexInt(0.12, 0.048, 262),
    skyMid: oklchToHexInt(0.19, 0.058, 248),
    skyHorizon: oklchToHexInt(0.28, 0.064, 224),
    fogColor: oklchToHexInt(0.13, 0.042, 246),
    moonLight: oklchToHexInt(0.89, 0.042, 232),
    lanternGlow: oklchToHexInt(0.80, 0.178, 64),
    waterDeep: oklchToHexInt(0.11, 0.046, 222),
    waterShallow: oklchToHexInt(0.22, 0.062, 165),
    lilyPadRich: oklchToHexInt(0.42, 0.142, 142),
    lotusGold: oklchToHexInt(0.84, 0.175, 82),
    starHigh: oklchToHexInt(0.90, 0.172, 88),
    starHighAlt: oklchToHexInt(0.84, 0.148, 196),
    orbLow: oklchToHexInt(0.75, 0.195, 46),
    orbLowAlt: oklchToHexInt(0.68, 0.205, 338)
  };

  // 5 Choir Frogs with distinct amphibian species patterns, body proportions, yaws & pad tints
  const FROG_PROFILES = [
    {
      id: 0,
      role: 'soprano',
      patternType: 'TREE_FROG', // アマガエル風：鮮緑＋目元暗色帯＋滑らか艶肌
      scale: 0.78,
      baseMass: 0.80,
      anchorX: -4.70,
      anchorZ: 0.48,
      yawRad: 0.24,
      accumulationType: 'STAR_MOTE',
      skinOklch: [0.55, 0.188, 134],
      spotOklch: [0.34, 0.115, 138],
      bellyOklch: [0.80, 0.095, 108],
      cheekOklch: [0.68, 0.165, 112],
      ribbonOklch: [0.58, 0.205, 26],
      padOklch: [0.46, 0.152, 136],
      padRimOklch: [0.42, 0.110, 88],
      morph: { torsoW: 0.92, torsoH: 1.05, headW: 0.96, snoutL: 0.94, eyeSize: 1.14, wartAmt: 0.08 },
      formantF1: 920,
      formantF2: 2250,
      waveform: 'triangle',
      score: [72, 74, 76, 77, 76, 74, 72, 0, 76, 77, 79, 81, 79, 77, 76, 0]
    },
    {
      id: 1,
      role: 'alto',
      patternType: 'MOSS_MOTTLED', // モリアオガエル風：深翠緑＋赤褐色・濃緑雲状斑
      scale: 0.89,
      baseMass: 0.94,
      anchorX: -2.35,
      anchorZ: -0.14,
      yawRad: 0.11,
      accumulationType: 'STAR_MOTE',
      skinOklch: [0.48, 0.168, 148],
      spotOklch: [0.33, 0.095, 58],
      bellyOklch: [0.77, 0.085, 116],
      cheekOklch: [0.65, 0.155, 162],
      ribbonOklch: [0.68, 0.165, 76],
      padOklch: [0.40, 0.138, 146],
      padRimOklch: [0.35, 0.095, 52],
      morph: { torsoW: 0.97, torsoH: 1.02, headW: 1.00, snoutL: 1.00, eyeSize: 1.06, wartAmt: 0.22 },
      formantF1: 760,
      formantF2: 1850,
      waveform: 'triangle',
      score: [67, 0, 72, 72, 71, 69, 67, 0, 72, 74, 76, 77, 76, 74, 72, 0]
    },
    {
      id: 2,
      role: 'tenor',
      patternType: 'POND_STRIPE', // トノサマガエル風：王道緑＋淡緑の背中央縦筋＋濃緑対称斑
      scale: 1.00,
      baseMass: 1.10,
      anchorX: 0.0,
      anchorZ: -0.44,
      yawRad: -0.04,
      accumulationType: 'STAR_MOTE',
      skinOklch: [0.46, 0.172, 140],
      spotOklch: [0.27, 0.092, 144],
      bellyOklch: [0.75, 0.088, 110],
      cheekOklch: [0.66, 0.162, 94],
      ribbonOklch: [0.54, 0.205, 350],
      padOklch: [0.43, 0.145, 140],
      padRimOklch: [0.38, 0.108, 72],
      morph: { torsoW: 1.00, torsoH: 1.00, headW: 1.02, snoutL: 1.04, eyeSize: 1.00, wartAmt: 0.30 },
      formantF1: 630,
      formantF2: 1480,
      waveform: 'sawtooth',
      score: [64, 60, 64, 65, 64, 62, 60, 64, 67, 65, 64, 65, 67, 62, 64, 0]
    },
    {
      id: 3,
      role: 'baritone',
      patternType: 'WARTY_OLIVE', // ダルマ・ツチガエル風：濃オリーブ青緑＋黒緑円斑＋明確なイボ凹凸
      scale: 1.14,
      baseMass: 1.32,
      anchorX: 2.35,
      anchorZ: -0.14,
      yawRad: -0.13,
      accumulationType: 'SOUND_ORB',
      skinOklch: [0.40, 0.138, 154],
      spotOklch: [0.23, 0.072, 158],
      bellyOklch: [0.70, 0.078, 122],
      cheekOklch: [0.64, 0.172, 54],
      ribbonOklch: [0.64, 0.168, 62],
      padOklch: [0.37, 0.125, 150],
      padRimOklch: [0.33, 0.098, 42],
      morph: { torsoW: 1.10, torsoH: 0.94, headW: 1.10, snoutL: 0.98, eyeSize: 0.95, wartAmt: 0.68 },
      formantF1: 480,
      formantF2: 1120,
      waveform: 'sawtooth',
      score: [55, 0, 55, 0, 57, 59, 60, 55, 60, 0, 57, 0, 55, 59, 60, 55]
    },
    {
      id: 4,
      role: 'bass',
      patternType: 'BULLFROG', // ウシガエル風：重厚な暗苔オリーブ＋濃茶マーブル斑＋大鼓膜・広肩
      scale: 1.28,
      baseMass: 1.58,
      anchorX: 4.70,
      anchorZ: 0.48,
      yawRad: -0.26,
      accumulationType: 'SOUND_ORB',
      skinOklch: [0.35, 0.126, 130],
      spotOklch: [0.21, 0.064, 96],
      bellyOklch: [0.67, 0.082, 98],
      cheekOklch: [0.61, 0.178, 344],
      ribbonOklch: [0.48, 0.182, 306],
      padOklch: [0.34, 0.118, 132],
      padRimOklch: [0.31, 0.092, 34],
      morph: { torsoW: 1.18, torsoH: 0.90, headW: 1.16, snoutL: 1.02, eyeSize: 0.92, wartAmt: 0.52 },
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
