// ============================================================================
// js/color_math.js
// OKLCH color conversion & deterministic procedural noise utilities
// ============================================================================
(function (global) {
  'use strict';

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function linearToSrgbChannel(c) {
    const v = clamp(c, 0, 1);
    return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  }

  // OKLCH (L in 0..1, C in 0..0.37, hDeg in 0..360) -> { r, g, b } in 0..255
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

    const lr = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const lb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    return {
      r: Math.round(linearToSrgbChannel(lr) * 255),
      g: Math.round(linearToSrgbChannel(lg) * 255),
      b: Math.round(linearToSrgbChannel(lb) * 255)
    };
  }

  function oklchCss(L, C, hDeg, alpha) {
    const c = oklchToRgb(L, C, hDeg);
    if (alpha !== undefined && alpha < 1) {
      return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + alpha.toFixed(3) + ')';
    }
    return 'rgb(' + c.r + ',' + c.g + ',' + c.b + ')';
  }

  function oklchHexInt(L, C, hDeg) {
    const c = oklchToRgb(L, C, hDeg);
    return (c.r << 16) | (c.g << 8) | c.b;
  }

  function oklchThreeColor(L, C, hDeg) {
    return new THREE.Color(oklchHexInt(L, C, hDeg));
  }

  // Deterministic 2D hash & smooth FBM noise
  function hash2(ix, iy, seed) {
    let n = (ix * 374761393 + iy * 668265263 + (seed || 0) * 1442695041) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  function valueNoise2D(x, y, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);

    const a = hash2(ix, iy, seed);
    const b = hash2(ix + 1, iy, seed);
    const c = hash2(ix, iy + 1, seed);
    const d = hash2(ix + 1, iy + 1, seed);

    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }

  function fbm2D(x, y, octaves, seed) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    const count = octaves || 4;
    for (let i = 0; i < count; i++) {
      sum += amp * valueNoise2D(x * freq, y * freq, (seed || 0) + i * 97);
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / (norm || 1);
  }

  global.ColorMath = {
    clamp: clamp,
    oklchToRgb: oklchToRgb,
    oklchCss: oklchCss,
    oklchHexInt: oklchHexInt,
    oklchThreeColor: oklchThreeColor,
    hash2: hash2,
    valueNoise2D: valueNoise2D,
    fbm2D: fbm2D
  };
})(window);
