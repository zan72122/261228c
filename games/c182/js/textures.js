/* ============================================================================
 * js/textures.js
 * High-Speed Runtime Canvas2D Procedural Texture Factory + OKLCH Color Engine
 * Generates aligned map / bumpMap / roughnessMap triplets (>=512x512, ground 1024x1024)
 * Uses pattern-stamped weave/grain tiles for <50ms startup with rich visual detail.
 * ============================================================================ */
(function (global) {
  'use strict';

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

    const r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const bl = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    const toSrgb = (v) => {
      const c = Math.max(0, Math.min(1, v));
      return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    };

    return [
      Math.round(toSrgb(r) * 255),
      Math.round(toSrgb(g) * 255),
      Math.round(toSrgb(bl) * 255)
    ];
  }

  function oklchCss(L, C, hDeg, alpha) {
    const [r, g, b] = oklchToRgb(L, C, hDeg);
    return alpha !== undefined ? `rgba(${r},${g},${b},${alpha})` : `rgb(${r},${g},${b})`;
  }

  function oklchHex(L, C, hDeg) {
    const [r, g, b] = oklchToRgb(L, C, hDeg);
    return (r << 16) | (g << 8) | b;
  }

  function makeRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  let _noiseTileCache = null;
  function getNoiseTile() {
    if (_noiseTileCache) return _noiseTileCache;
    const N = 128;
    const c = document.createElement('canvas');
    c.width = N;
    c.height = N;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(N, N);
    const d = img.data;

    const grid = new Float32Array(N * N);
    const rng = makeRng(20261228);
    for (let i = 0; i < N * N; i++) grid[i] = rng();

    const sampleGrid = (gx, gy, period) => {
      const x0 = ((Math.floor(gx) % period) + period) % period;
      const y0 = ((Math.floor(gy) % period) + period) % period;
      const x1 = (x0 + 1) % period;
      const y1 = (y0 + 1) % period;
      const fx = gx - Math.floor(gx);
      const fy = gy - Math.floor(gy);
      const ux = fx * fx * (3 - 2 * fx);
      const uy = fy * fy * (3 - 2 * fy);
      const v00 = grid[y0 * N + x0];
      const v10 = grid[y0 * N + x1];
      const v01 = grid[y1 * N + x0];
      const v11 = grid[y1 * N + x1];
      return (v00 * (1 - ux) + v10 * ux) * (1 - uy) + (v01 * (1 - ux) + v11 * ux) * uy;
    };

    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const val =
          sampleGrid((x / N) * 8, (y / N) * 8, 8) * 0.45 +
          sampleGrid((x / N) * 16, (y / N) * 16, 16) * 0.30 +
          sampleGrid((x / N) * 32, (y / N) * 32, 32) * 0.16 +
          sampleGrid((x / N) * 64, (y / N) * 64, 64) * 0.09;
        const g = Math.max(0, Math.min(255, Math.round(val * 255)));
        const idx = (y * N + x) * 4;
        d[idx] = g;
        d[idx + 1] = g;
        d[idx + 2] = g;
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    _noiseTileCache = c;
    return c;
  }

  function overlayNoise(ctx, w, h, alpha, blendMode) {
    const tile = getNoiseTile();
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = blendMode || 'overlay';
    ctx.fillStyle = ctx.createPattern(tile, 'repeat');
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function wrapThreeTex(canvas, isColor, repX, repY) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (repX || repY) tex.repeat.set(repX || 1, repY || 1);
    if (isColor) tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  function buildSet(cMap, cBump, cRough, repX, repY) {
    return {
      map: wrapThreeTex(cMap, true, repX, repY),
      bumpMap: wrapThreeTex(cBump, false, repX, repY),
      roughnessMap: wrapThreeTex(cRough, false, repX, repY)
    };
  }

  // 1. Wood Plank Texture (1024x1024)
  function createWoodPlankTextures(size, repX, repY, hueShift, lightnessBase) {
    const S = size || 1024;
    const hBase = hueShift || 58;
    const lBase = lightnessBase || 0.56;
    const cMap = makeCanvas(S, S);
    const cBump = makeCanvas(S, S);
    const cRough = makeCanvas(S, S);
    const mCtx = cMap.getContext('2d');
    const bCtx = cBump.getContext('2d');
    const rCtx = cRough.getContext('2d');
    const rng = makeRng(1101 + Math.round(hBase * 7));

    mCtx.fillStyle = oklchCss(lBase, 0.11, hBase);
    mCtx.fillRect(0, 0, S, S);
    bCtx.fillStyle = '#888888';
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = '#8c8c8c';
    rCtx.fillRect(0, 0, S, S);

    const planks = 6;
    const plankH = S / planks;
    for (let p = 0; p < planks; p++) {
      const y0 = p * plankH;
      const dL = (rng() - 0.5) * 0.08;
      const grad = mCtx.createLinearGradient(0, y0, 0, y0 + plankH);
      grad.addColorStop(0, oklchCss(lBase + dL - 0.03, 0.115, hBase - 2));
      grad.addColorStop(0.5, oklchCss(lBase + dL + 0.02, 0.105, hBase + 2));
      grad.addColorStop(1, oklchCss(lBase + dL - 0.04, 0.12, hBase - 3));
      mCtx.fillStyle = grad;
      mCtx.fillRect(0, y0, S, plankH);

      for (let g = 0; g < 26; g++) {
        const gy = y0 + rng() * plankH;
        const amp = 2 + rng() * 7;
        const freq = (1 + Math.floor(rng() * 3)) * ((Math.PI * 2) / S);
        const dark = rng() > 0.45;
        mCtx.strokeStyle = dark
          ? oklchCss(lBase - 0.13, 0.11, hBase - 5, 0.28)
          : oklchCss(lBase + 0.09, 0.09, hBase + 4, 0.22);
        bCtx.strokeStyle = dark ? 'rgba(55,55,55,0.28)' : 'rgba(205,205,205,0.24)';
        rCtx.strokeStyle = dark ? 'rgba(185,185,185,0.25)' : 'rgba(105,105,105,0.22)';
        const lw = 1.4 + rng() * 2.4;
        [mCtx, bCtx, rCtx].forEach((ctx) => {
          ctx.lineWidth = lw;
          ctx.beginPath();
          for (let x = 0; x <= S; x += 64) {
            const yy = gy + Math.sin(x * freq + p) * amp;
            if (x === 0) ctx.moveTo(x, yy);
            else ctx.lineTo(x, yy);
          }
          ctx.stroke();
        });
      }

      if (rng() > 0.35) {
        const kx = S * (0.18 + rng() * 0.64);
        const ky = y0 + plankH * (0.3 + rng() * 0.4);
        const kr = 12 + rng() * 16;
        for (let ring = 3; ring >= 1; ring--) {
          mCtx.strokeStyle = oklchCss(lBase - 0.18, 0.10, hBase - 6, 0.38);
          bCtx.strokeStyle = 'rgba(42,42,42,0.35)';
          rCtx.strokeStyle = 'rgba(198,198,198,0.32)';
          [mCtx, bCtx, rCtx].forEach((ctx) => {
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(kx, ky, kr * ring * 0.75, kr * ring * 0.36, 0, 0, Math.PI * 2);
            ctx.stroke();
          });
        }
      }

      mCtx.fillStyle = oklchCss(lBase - 0.25, 0.08, hBase - 8, 0.85);
      mCtx.fillRect(0, y0, S, 3.5);
      bCtx.fillStyle = '#1f1f1f';
      bCtx.fillRect(0, y0, S, 4);
      rCtx.fillStyle = '#e0e0e0';
      rCtx.fillRect(0, y0, S, 4);
    }

    overlayNoise(mCtx, S, S, 0.14, 'overlay');
    overlayNoise(bCtx, S, S, 0.22, 'overlay');
    overlayNoise(rCtx, S, S, 0.18, 'overlay');
    return buildSet(cMap, cBump, cRough, repX || 1, repY || 1);
  }

  // 2. Meadow Grass & Earth Ground Texture (1024x1024)
  function createMeadowGrassTextures(size, repX, repY) {
    const S = size || 1024;
    const cMap = makeCanvas(S, S);
    const cBump = makeCanvas(S, S);
    const cRough = makeCanvas(S, S);
    const mCtx = cMap.getContext('2d');
    const bCtx = cBump.getContext('2d');
    const rCtx = cRough.getContext('2d');
    const rng = makeRng(2202);

    mCtx.fillStyle = oklchCss(0.50, 0.13, 136);
    mCtx.fillRect(0, 0, S, S);
    bCtx.fillStyle = '#747474';
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = '#c8c8c8';
    rCtx.fillRect(0, 0, S, S);

    for (let i = 0; i < 24; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const rad = 55 + rng() * 115;
      const isSoil = i % 4 === 0;
      const g = mCtx.createRadialGradient(x, y, 4, x, y, rad);
      g.addColorStop(0, isSoil ? oklchCss(0.45, 0.08, 68, 0.55) : oklchCss(0.56, 0.15, 132, 0.55));
      g.addColorStop(1, oklchCss(0.50, 0.13, 136, 0));
      mCtx.fillStyle = g;
      mCtx.beginPath();
      mCtx.arc(x, y, rad, 0, Math.PI * 2);
      mCtx.fill();

      rCtx.fillStyle = isSoil ? 'rgba(235,235,235,0.35)' : 'rgba(175,175,175,0.3)';
      rCtx.beginPath();
      rCtx.arc(x, y, rad * 0.7, 0, Math.PI * 2);
      rCtx.fill();
    }

    // Batched grass blade strokes (2 paths instead of 1950 strokes!)
    [
      [oklchCss(0.62, 0.16, 130, 0.65), 'rgba(225,225,225,0.55)', 'rgba(150,150,150,0.45)'],
      [oklchCss(0.41, 0.12, 142, 0.60), 'rgba(90,90,90,0.45)', 'rgba(210,210,210,0.45)']
    ].forEach(([mc, bc, rc]) => {
      mCtx.strokeStyle = mc;
      bCtx.strokeStyle = bc;
      rCtx.strokeStyle = rc;
      [mCtx, bCtx, rCtx].forEach((ctx) => {
        ctx.lineWidth = 2.4;
        ctx.beginPath();
      });
      for (let i = 0; i < 240; i++) {
        const bx = rng() * S;
        const by = rng() * S;
        const bh = 11 + rng() * 18;
        const lean = (rng() - 0.5) * 12;
        [mCtx, bCtx, rCtx].forEach((ctx) => {
          ctx.moveTo(bx, by);
          ctx.quadraticCurveTo(bx + lean * 0.5, by - bh * 0.6, bx + lean, by - bh);
        });
      }
      [mCtx, bCtx, rCtx].forEach((ctx) => ctx.stroke());
    });

    overlayNoise(mCtx, S, S, 0.18, 'overlay');
    overlayNoise(bCtx, S, S, 0.30, 'overlay');
    overlayNoise(rCtx, S, S, 0.22, 'overlay');
    return buildSet(cMap, cBump, cRough, repX || 6, repY || 6);
  }

  // 3. Stone & Brick Cottage Wall Texture (512x512)
  function createStoneBrickTextures(size, repX, repY) {
    const S = size || 512;
    const cMap = makeCanvas(S, S);
    const cBump = makeCanvas(S, S);
    const cRough = makeCanvas(S, S);
    const mCtx = cMap.getContext('2d');
    const bCtx = cBump.getContext('2d');
    const rCtx = cRough.getContext('2d');
    const rng = makeRng(3303);

    mCtx.fillStyle = oklchCss(0.74, 0.03, 78);
    mCtx.fillRect(0, 0, S, S);
    bCtx.fillStyle = '#2d2d2d';
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = '#e6e6e6';
    rCtx.fillRect(0, 0, S, S);

    const rows = 8;
    const cols = 4;
    const rh = S / rows;
    const cw = S / cols;
    const pad = 4.5;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + offset + pad;
        const y = r * rh + pad;
        const w = cw - pad * 2;
        const h = rh - pad * 2;
        const lStone = 0.56 + (rng() - 0.5) * 0.12;
        const hStone = 52 + (rng() - 0.5) * 24;
        const cStone = 0.045 + rng() * 0.045;

        mCtx.fillStyle = oklchCss(lStone, cStone, hStone);
        mCtx.fillRect(x, y, w, h);

        const bVal = Math.round(165 + (rng() - 0.5) * 45);
        bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
        bCtx.fillRect(x, y, w, h);

        const rVal = Math.round(188 + (rng() - 0.5) * 35);
        rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        rCtx.fillRect(x, y, w, h);
      }
    }

    overlayNoise(mCtx, S, S, 0.22, 'overlay');
    overlayNoise(bCtx, S, S, 0.34, 'overlay');
    overlayNoise(rCtx, S, S, 0.24, 'overlay');
    return buildSet(cMap, cBump, cRough, repX || 2, repY || 2);
  }

  // 4. Woven Terry Cloth / Striped Towel & Mat Texture (512x512 via fast 16x16 weave pattern stamp!)
  function createWovenClothTextures(size, primaryHue, stripeHue, repX, repY) {
    const S = size || 512;
    const h1 = primaryHue !== undefined ? primaryHue : 32;
    const h2 = stripeHue !== undefined ? stripeHue : 78;
    const cMap = makeCanvas(S, S);
    const cBump = makeCanvas(S, S);
    const cRough = makeCanvas(S, S);
    const mCtx = cMap.getContext('2d');
    const bCtx = cBump.getContext('2d');
    const rCtx = cRough.getContext('2d');

    mCtx.fillStyle = oklchCss(0.86, 0.05, h2);
    mCtx.fillRect(0, 0, S, S);
    bCtx.fillStyle = '#7c7c7c';
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = '#d8d8d8';
    rCtx.fillRect(0, 0, S, S);

    for (let s = 0; s < 8; s++) {
      if (s % 2 === 0) {
        mCtx.fillStyle = oklchCss(0.64, 0.16, h1);
        mCtx.fillRect(0, s * (S / 8), S, S / 16);
      } else if (s === 3 || s === 7) {
        mCtx.fillStyle = oklchCss(0.56, 0.13, (h1 + 145) % 360);
        mCtx.fillRect(0, s * (S / 8), S, S / 24);
      }
    }

    // Build 16x16 waffle weave tile once and pattern-fill in 1 draw call!
    const stampWeave = (ctx, lightCol, darkCol) => {
      const tile = makeCanvas(16, 16);
      const tCtx = tile.getContext('2d');
      tCtx.fillStyle = lightCol;
      tCtx.fillRect(1, 1, 6, 6);
      tCtx.fillRect(9, 9, 6, 6);
      tCtx.fillStyle = darkCol;
      tCtx.fillRect(9, 1, 6, 6);
      tCtx.fillRect(1, 9, 6, 6);
      ctx.fillStyle = ctx.createPattern(tile, 'repeat');
      ctx.fillRect(0, 0, S, S);
    };

    stampWeave(mCtx, 'rgba(255,255,255,0.11)', 'rgba(40,20,10,0.10)');
    stampWeave(bCtx, '#c8c8c8', '#585858');
    stampWeave(rCtx, '#c4c4c4', '#ececec');

    overlayNoise(mCtx, S, S, 0.14, 'overlay');
    overlayNoise(bCtx, S, S, 0.25, 'overlay');
    overlayNoise(rCtx, S, S, 0.18, 'overlay');
    return buildSet(cMap, cBump, cRough, repX || 2, repY || 2);
  }

  // 5. Brushed Brass / Forged Steel Metal Texture (512x512)
  function createBrushedMetalTextures(size, L, C, h, knurled) {
    const S = size || 512;
    const cMap = makeCanvas(S, S);
    const cBump = makeCanvas(S, S);
    const cRough = makeCanvas(S, S);
    const mCtx = cMap.getContext('2d');
    const bCtx = cBump.getContext('2d');
    const rCtx = cRough.getContext('2d');
    const rng = makeRng(5505 + Math.round(L * 100));

    const grad = mCtx.createLinearGradient(0, 0, S, S);
    grad.addColorStop(0, oklchCss(L + 0.05, C, h));
    grad.addColorStop(0.5, oklchCss(L - 0.04, C * 1.08, h - 3));
    grad.addColorStop(1, oklchCss(L + 0.03, C, h + 2));
    mCtx.fillStyle = grad;
    mCtx.fillRect(0, 0, S, S);

    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = '#525252';
    rCtx.fillRect(0, 0, S, S);

    // Batched anisotropic brushed lines
    mCtx.strokeStyle = 'rgba(255,252,240,0.14)';
    bCtx.strokeStyle = 'rgba(175,175,175,0.28)';
    rCtx.strokeStyle = 'rgba(70,70,70,0.32)';
    [mCtx, bCtx, rCtx].forEach((ctx) => {
      ctx.lineWidth = 1.3;
      ctx.beginPath();
    });
    for (let i = 0; i < 140; i++) {
      const y = rng() * S;
      const dy = (rng() - 0.5) * 5;
      [mCtx, bCtx, rCtx].forEach((ctx) => {
        ctx.moveTo(0, y);
        ctx.lineTo(S, y + dy);
      });
    }
    [mCtx, bCtx, rCtx].forEach((ctx) => ctx.stroke());

    if (knurled) {
      const ribs = 48;
      const rw = S / ribs;
      for (let i = 0; i < ribs; i++) {
        const x = i * rw;
        mCtx.fillStyle = 'rgba(35,25,10,0.16)';
        mCtx.fillRect(x, S * 0.55, rw * 0.42, S * 0.45);
        bCtx.fillStyle = '#d8d8d8';
        bCtx.fillRect(x, S * 0.55, rw * 0.48, S * 0.45);
        bCtx.fillStyle = '#363636';
        bCtx.fillRect(x + rw * 0.48, S * 0.55, rw * 0.52, S * 0.45);
        rCtx.fillStyle = '#787878';
        rCtx.fillRect(x + rw * 0.48, S * 0.55, rw * 0.52, S * 0.45);
      }
    }

    overlayNoise(mCtx, S, S, 0.08, 'overlay');
    overlayNoise(bCtx, S, S, 0.14, 'overlay');
    overlayNoise(rCtx, S, S, 0.16, 'overlay');
    return buildSet(cMap, cBump, cRough, 1, 1);
  }

  // 6. Ruby Berry Jam & Rippling Water Surface Textures (512x512)
  function createLiquidSurfaceTextures(size, mode) {
    const S = size || 512;
    const isJam = mode === 'jam';
    const cMap = makeCanvas(S, S);
    const cBump = makeCanvas(S, S);
    const cRough = makeCanvas(S, S);
    const mCtx = cMap.getContext('2d');
    const bCtx = cBump.getContext('2d');
    const rCtx = cRough.getContext('2d');
    const rng = makeRng(isJam ? 6606 : 6677);

    mCtx.fillStyle = isJam ? oklchCss(0.42, 0.19, 21) : oklchCss(0.64, 0.11, 224);
    mCtx.fillRect(0, 0, S, S);
    bCtx.fillStyle = '#7e7e7e';
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = '#282828';
    rCtx.fillRect(0, 0, S, S);

    for (let i = 0; i < 24; i++) {
      const cx = rng() * S;
      const cy = rng() * S;
      const rad = 28 + rng() * 75;
      const g = mCtx.createRadialGradient(cx, cy, 2, cx, cy, rad);
      if (isJam) {
        g.addColorStop(0, oklchCss(0.54, 0.21, 25, 0.45));
        g.addColorStop(1, oklchCss(0.42, 0.19, 21, 0));
      } else {
        g.addColorStop(0, oklchCss(0.80, 0.08, 212, 0.42));
        g.addColorStop(1, oklchCss(0.64, 0.11, 224, 0));
      }
      mCtx.fillStyle = g;
      mCtx.beginPath();
      mCtx.arc(cx, cy, rad, 0, Math.PI * 2);
      mCtx.fill();

      bCtx.strokeStyle = 'rgba(215,215,215,0.28)';
      bCtx.lineWidth = 3;
      bCtx.beginPath();
      bCtx.arc(cx, cy, rad * 0.65, 0, Math.PI * 2);
      bCtx.stroke();
    }

    if (isJam) {
      mCtx.fillStyle = oklchCss(0.80, 0.14, 82, 0.84);
      bCtx.fillStyle = '#dadada';
      rCtx.fillStyle = '#626262';
      for (let s = 0; s < 85; s++) {
        const sx = rng() * S;
        const sy = rng() * S;
        mCtx.fillRect(sx - 2, sy - 1.5, 4.5, 2.8);
        bCtx.fillRect(sx - 2, sy - 1.5, 4, 2.5);
        rCtx.fillRect(sx - 2, sy - 1.5, 4, 2.5);
      }
    }

    overlayNoise(mCtx, S, S, 0.10, 'overlay');
    overlayNoise(bCtx, S, S, 0.18, 'overlay');
    return buildSet(cMap, cBump, cRough, 1, 1);
  }

  // 7. Batched Organic Fur / Wrinkled Hide / Foliage / Glass & Ceramic Surface Factory (512x512)
  function createOrganicSurfaceTextures(size, opts) {
    const S = size || 512;
    const { L, C, h, kind, repX, repY } = opts;
    const cMap = makeCanvas(S, S);
    const cBump = makeCanvas(S, S);
    const cRough = makeCanvas(S, S);
    const mCtx = cMap.getContext('2d');
    const bCtx = cBump.getContext('2d');
    const rCtx = cRough.getContext('2d');
    const rng = makeRng(7707 + Math.round(L * 300 + h));

    mCtx.fillStyle = oklchCss(L, C, h);
    mCtx.fillRect(0, 0, S, S);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, S, S);
    const baseR = kind === 'glass' ? 28 : kind === 'ceramic' ? 68 : 196;
    rCtx.fillStyle = `rgb(${baseR},${baseR},${baseR})`;
    rCtx.fillRect(0, 0, S, S);

    if (kind === 'fur') {
      mCtx.strokeStyle = oklchCss(Math.min(0.96, L + 0.08), C * 0.92, h + 3, 0.48);
      bCtx.strokeStyle = 'rgba(210,210,210,0.46)';
      rCtx.strokeStyle = 'rgba(165,165,165,0.40)';
      [mCtx, bCtx, rCtx].forEach((ctx) => {
        ctx.lineWidth = 2.6;
        ctx.beginPath();
      });
      for (let i = 0; i < 220; i++) {
        const fx = rng() * S;
        const fy = rng() * S;
        const fl = 10 + rng() * 14;
        const tilt = (rng() - 0.5) * 7;
        [mCtx, bCtx, rCtx].forEach((ctx) => {
          ctx.moveTo(fx, fy);
          ctx.lineTo(fx + tilt, fy + fl);
        });
      }
      [mCtx, bCtx, rCtx].forEach((ctx) => ctx.stroke());
    } else if (kind === 'hide') {
      mCtx.strokeStyle = oklchCss(Math.max(0.15, L - 0.08), C, h, 0.32);
      bCtx.strokeStyle = 'rgba(55,55,55,0.38)';
      rCtx.strokeStyle = 'rgba(220,220,220,0.32)';
      [mCtx, bCtx, rCtx].forEach((ctx) => {
        ctx.lineWidth = 2.2;
        ctx.beginPath();
      });
      for (let i = 0; i < 120; i++) {
        const wx = rng() * S;
        const wy = rng() * S;
        const wl = 18 + rng() * 36;
        const dy = (rng() - 0.5) * 10;
        [mCtx, bCtx, rCtx].forEach((ctx) => {
          ctx.moveTo(wx, wy);
          ctx.lineTo(wx + wl, wy + dy);
        });
      }
      [mCtx, bCtx, rCtx].forEach((ctx) => ctx.stroke());
    } else if (kind === 'foliage') {
      mCtx.fillStyle = oklchCss(L + 0.09, C * 1.1, h - 6, 0.5);
      bCtx.fillStyle = 'rgba(210,210,210,0.42)';
      rCtx.fillStyle = 'rgba(155,155,155,0.38)';
      [mCtx, bCtx, rCtx].forEach((ctx) => ctx.beginPath());
      for (let i = 0; i < 130; i++) {
        const lx = rng() * S;
        const ly = rng() * S;
        const lr = 9 + rng() * 14;
        [mCtx, bCtx, rCtx].forEach((ctx) => {
          ctx.moveTo(lx + lr, ly);
          ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        });
      }
      [mCtx, bCtx, rCtx].forEach((ctx) => ctx.fill());
    }

    overlayNoise(mCtx, S, S, 0.14, 'overlay');
    overlayNoise(bCtx, S, S, 0.24, 'overlay');
    overlayNoise(rCtx, S, S, 0.18, 'overlay');
    return buildSet(cMap, cBump, cRough, repX || 1, repY || 1);
  }

  // 8. Wordless Strawberry Picture Paper Label Texture (512x512 - ZERO LETTERS/DIGITS)
  function createStrawberryLabelTextures(size) {
    const S = size || 512;
    const cMap = makeCanvas(S, S);
    const cBump = makeCanvas(S, S);
    const cRough = makeCanvas(S, S);
    const mCtx = cMap.getContext('2d');
    const bCtx = cBump.getContext('2d');
    const rCtx = cRough.getContext('2d');

    mCtx.fillStyle = oklchCss(0.93, 0.035, 86);
    mCtx.fillRect(0, 0, S, S);
    bCtx.fillStyle = '#848484';
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = '#bcbcbc';
    rCtx.fillRect(0, 0, S, S);

    mCtx.strokeStyle = oklchCss(0.56, 0.17, 24);
    mCtx.lineWidth = 14;
    mCtx.strokeRect(26, 26, S - 52, S - 52);
    mCtx.strokeStyle = oklchCss(0.75, 0.14, 82);
    mCtx.lineWidth = 5;
    mCtx.strokeRect(42, 42, S - 84, S - 84);
    bCtx.strokeStyle = '#c8c8c8';
    bCtx.lineWidth = 10;
    bCtx.strokeRect(26, 26, S - 52, S - 52);

    const cx = S * 0.5;
    const cy = S * 0.55;
    const drawBerryPath = (ctx) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 95);
      ctx.bezierCurveTo(cx + 108, cy - 95, cx + 112, cy + 25, cx, cy + 125);
      ctx.bezierCurveTo(cx - 112, cy + 25, cx - 108, cy - 95, cx, cy - 95);
      ctx.closePath();
    };

    mCtx.fillStyle = oklchCss(0.53, 0.21, 23);
    drawBerryPath(mCtx);
    mCtx.fill();
    bCtx.fillStyle = '#b8b8b8';
    drawBerryPath(bCtx);
    bCtx.fill();
    rCtx.fillStyle = '#747474';
    drawBerryPath(rCtx);
    rCtx.fill();

    [
      [-38, -32], [0, -38], [38, -32],
      [-52, 5], [-18, 8], [18, 8], [52, 5],
      [-32, 48], [0, 52], [32, 48], [0, 88]
    ].forEach(([dx, dy]) => {
      mCtx.fillStyle = oklchCss(0.86, 0.14, 86);
      mCtx.beginPath();
      mCtx.ellipse(cx + dx, cy + dy, 6, 9, 0, 0, Math.PI * 2);
      mCtx.fill();
      bCtx.fillStyle = '#ececec';
      bCtx.fillRect(cx + dx - 4, cy + dy - 5, 8, 10);
    });

    mCtx.fillStyle = oklchCss(0.56, 0.16, 140);
    bCtx.fillStyle = '#cecece';
    [-1.1, -0.55, 0, 0.55, 1.1].forEach((ang) => {
      [mCtx, bCtx].forEach((ctx) => {
        ctx.save();
        ctx.translate(cx, cy - 88);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.ellipse(0, -18, 16, 34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    });

    overlayNoise(mCtx, S, S, 0.12, 'overlay');
    overlayNoise(bCtx, S, S, 0.22, 'overlay');
    overlayNoise(rCtx, S, S, 0.16, 'overlay');
    return buildSet(cMap, cBump, cRough, 1, 1);
  }

  function createSkyGradientTexture() {
    const c = makeCanvas(1024, 512);
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.0, oklchCss(0.62, 0.11, 240));
    g.addColorStop(0.38, oklchCss(0.77, 0.08, 220));
    g.addColorStop(0.62, oklchCss(0.87, 0.055, 92));
    g.addColorStop(1.0, oklchCss(0.72, 0.07, 132));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createContactShadowTexture() {
    const S = 256;
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.04, S / 2, S / 2, S * 0.49);
    g.addColorStop(0.0, oklchCss(0.18, 0.03, 55, 0.62));
    g.addColorStop(0.45, oklchCss(0.20, 0.03, 55, 0.34));
    g.addColorStop(0.78, oklchCss(0.22, 0.02, 55, 0.10));
    g.addColorStop(1.0, oklchCss(0.22, 0.02, 55, 0.0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  global.KumaTextures = {
    oklchToRgb,
    oklchCss,
    oklchHex,
    createWoodPlankTextures,
    createMeadowGrassTextures,
    createStoneBrickTextures,
    createWovenClothTextures,
    createBrushedMetalTextures,
    createLiquidSurfaceTextures,
    createOrganicSurfaceTextures,
    createStrawberryLabelTextures,
    createSkyGradientTexture,
    createContactShadowTexture
  };
})(window);
