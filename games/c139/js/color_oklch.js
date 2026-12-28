(function (global) {
  'use strict';

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function linearToSrgbChannel(c) {
    c = clamp01(c);
    return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1.0 / 2.4) - 0.055;
  }

  function oklchToRgb(L, C, hDeg) {
    var hRad = (hDeg * Math.PI) / 180.0;
    var a = C * Math.cos(hRad);
    var b = C * Math.sin(hRad);

    var l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    var m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    var s_ = L - 0.0894841775 * a - 1.2914855480 * b;

    var l = l_ * l_ * l_;
    var m = m_ * m_ * m_;
    var s = s_ * s_ * s_;

    var rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    var gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    var bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    return {
      r: linearToSrgbChannel(rLin),
      g: linearToSrgbChannel(gLin),
      b: linearToSrgbChannel(bLin),
      rLin: clamp01(rLin),
      gLin: clamp01(gLin),
      bLin: clamp01(bLin)
    };
  }

  function oklchToHexInt(L, C, hDeg) {
    var rgb = oklchToRgb(L, C, hDeg);
    var ri = Math.round(rgb.r * 255);
    var gi = Math.round(rgb.g * 255);
    var bi = Math.round(rgb.b * 255);
    return (ri << 16) | (gi << 8) | bi;
  }

  function oklchToCss(L, C, hDeg) {
    var rgb = oklchToRgb(L, C, hDeg);
    return (
      'rgb(' +
      Math.round(rgb.r * 255) +
      ',' +
      Math.round(rgb.g * 255) +
      ',' +
      Math.round(rgb.b * 255) +
      ')'
    );
  }

  function oklchToThreeColor(L, C, hDeg, target) {
    var rgb = oklchToRgb(L, C, hDeg);
    var col = target || new THREE.Color();
    // Three.js r128 with sRGBEncoding expects sRGB values in Color.setRGB when not converting manually,
    // or we set hex from sRGB integer so material colors match textures consistently.
    var hex =
      (Math.round(rgb.r * 255) << 16) |
      (Math.round(rgb.g * 255) << 8) |
      Math.round(rgb.b * 255);
    col.setHex(hex);
    return col;
  }

  function lerpOklch(c1, c2, t) {
    var u = clamp01(t);
    var L = c1.L + (c2.L - c1.L) * u;
    var C = c1.C + (c2.C - c1.C) * u;
    var dh = ((c2.h - c1.h + 540) % 360) - 180;
    // When one color is nearly achromatic (cream white), adopt the chromatic hue smoothly
    if (c1.C < 0.045 && c2.C >= 0.045) dh = 0;
    var hBase = c1.C < 0.045 && c2.C >= 0.045 ? c2.h : c1.h;
    var h = (hBase + dh * u + 360) % 360;
    return { L: L, C: C, h: h };
  }

  // 8 Bead Colors (6〜8色 palette from core design spec, rich saturated midtones + warm cream + deep berry)
  var BEAD_PALETTE = [
    { id: 0, key: 'strawberry', L: 0.57, C: 0.205, h: 24, pitchRatio: 1.0 },
    { id: 1, key: 'tangerine',  L: 0.69, C: 0.182, h: 54, pitchRatio: 9 / 8 },
    { id: 2, key: 'chick',      L: 0.82, C: 0.162, h: 92, pitchRatio: 5 / 4 },
    { id: 3, key: 'melon',      L: 0.68, C: 0.172, h: 144, pitchRatio: 3 / 2 },
    { id: 4, key: 'soda',       L: 0.68, C: 0.138, h: 218, pitchRatio: 5 / 3 },
    { id: 5, key: 'blueberry',  L: 0.50, C: 0.176, h: 268, pitchRatio: 2.0 },
    { id: 6, key: 'grape',      L: 0.56, C: 0.188, h: 324, pitchRatio: 9 / 4 },
    { id: 7, key: 'milk',       L: 0.89, C: 0.028, h: 86, pitchRatio: 5 / 2 }
  ];

  BEAD_PALETTE.forEach(function (entry) {
    entry.hex = oklchToHexInt(entry.L, entry.C, entry.h);
    entry.css = oklchToCss(entry.L, entry.C, entry.h);
  });

  var STUDIO_OKLCH = {
    oakMid:       { L: 0.58, C: 0.088, h: 66 },
    oakDark:      { L: 0.42, C: 0.074, h: 58 },
    walnutDeep:   { L: 0.31, C: 0.054, h: 52 },
    linenBase:    { L: 0.69, C: 0.042, h: 78 },
    linenThread:  { L: 0.61, C: 0.048, h: 74 },
    corkWarm:     { L: 0.56, C: 0.082, h: 63 },
    corkFlecks:   { L: 0.41, C: 0.066, h: 54 },
    acrylicBoard: { L: 0.86, C: 0.026, h: 88 },
    ceramicCream: { L: 0.83, C: 0.032, h: 84 },
    ironCoral:    { L: 0.56, C: 0.168, h: 32 },
    steelBase:    { L: 0.74, C: 0.014, h: 250 },
    brassWarm:    { L: 0.73, C: 0.122, h: 82 },
    skyTop:       { L: 0.66, C: 0.078, h: 235 },
    skyMid:       { L: 0.79, C: 0.056, h: 86 },
    skyHorizon:   { L: 0.74, C: 0.062, h: 64 },
    fogColor:     { L: 0.73, C: 0.046, h: 68 }
  };

  global.OKLCH = {
    oklchToRgb: oklchToRgb,
    oklchToHexInt: oklchToHexInt,
    oklchToCss: oklchToCss,
    oklchToThreeColor: oklchToThreeColor,
    lerpOklch: lerpOklch,
    BEAD_PALETTE: BEAD_PALETTE,
    STUDIO_OKLCH: STUDIO_OKLCH
  };
})(window);
