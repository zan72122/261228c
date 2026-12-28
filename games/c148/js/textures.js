// ============================================================================
// js/textures.js
// Runtime Canvas 2D Procedural Texture Generators (9 Material Generators,
// >= 512x512, 1024x1024 for ground/floors/mosaic/grand carpet).
// Optimized single-pass ImageData synthesis (< 150ms total startup) producing
// synchronized map, bumpMap, roughnessMap, and creviceField.
// ============================================================================
(function (global) {
  'use strict';

  const CM = global.ColorMath;

  const NOISE_SIZE = 256;
  const NOISE_MASK = 255;
  const noiseTableA = new Float32Array(NOISE_SIZE * NOISE_SIZE);
  const noiseTableB = new Float32Array(NOISE_SIZE * NOISE_SIZE);
  (function initNoiseTables() {
    for (let y = 0; y < NOISE_SIZE; y++) {
      for (let x = 0; x < NOISE_SIZE; x++) {
        noiseTableA[y * NOISE_SIZE + x] = CM.fbm2D((x / NOISE_SIZE) * 8, (y / NOISE_SIZE) * 8, 4, 17);
        noiseTableB[y * NOISE_SIZE + x] = CM.fbm2D((x / NOISE_SIZE) * 18, (y / NOISE_SIZE) * 18, 3, 91);
      }
    }
  })();

  function sampleFastNoise(table, u, v) {
    const fx = (u - Math.floor(u)) * NOISE_SIZE;
    const fy = (v - Math.floor(v)) * NOISE_SIZE;
    const x0 = fx | 0;
    const y0 = fy | 0;
    const x1 = (x0 + 1) & NOISE_MASK;
    const y1 = (y0 + 1) & NOISE_MASK;
    const tx = fx - x0;
    const ty = fy - y0;
    const row0 = y0 << 8;
    const row1 = y1 << 8;
    const a = table[row0 + x0];
    const b = table[row0 + x1];
    const c = table[row1 + x0];
    const d = table[row1 + x1];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  }

  function makeCanvas(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }

  function wrapThreeTextures(colorCanvas, bumpCanvas, roughnessCanvas, repeatX, repeatY) {
    const map = new THREE.CanvasTexture(colorCanvas);
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    const roughnessMap = new THREE.CanvasTexture(roughnessCanvas);
    [map, bumpMap, roughnessMap].forEach((t) => {
      if (repeatX && repeatX > 1) {
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repeatX, repeatY || repeatX);
      } else {
        t.wrapS = THREE.ClampToEdgeWrapping;
        t.wrapT = THREE.ClampToEdgeWrapping;
      }
      t.needsUpdate = true;
    });
    return {
      size: colorCanvas.width,
      colorCanvas: colorCanvas,
      bumpCanvas: bumpCanvas,
      roughnessCanvas: roughnessCanvas,
      map: map,
      bumpMap: bumpMap,
      roughnessMap: roughnessMap
    };
  }

  // --------------------------------------------------------------------------
  // 1. Wood Grain Procedural Texture (512x512)
  // --------------------------------------------------------------------------
  function createWoodTextureSet(size, opts) {
    const S = size || 512;
    const o = opts || {};
    const baseL = o.baseL !== undefined ? o.baseL : 0.56;
    const baseC = o.baseC !== undefined ? o.baseC : 0.125;
    const baseH = o.baseH !== undefined ? o.baseH : 62;
    const planks = o.planks || 4;

    const cCol = makeCanvas(S), cBmp = makeCanvas(S), cRgh = makeCanvas(S);
    const ctxC = cCol.getContext('2d'), ctxB = cBmp.getContext('2d'), ctxR = cRgh.getContext('2d');
    const imgC = ctxC.createImageData(S, S);
    const imgB = ctxB.createImageData(S, S);
    const imgR = ctxR.createImageData(S, S);
    const dC = imgC.data, dB = imgB.data, dR = imgR.data;

    const palette = [];
    for (let i = 0; i < 64; i++) {
      const t = i / 63;
      palette.push(CM.oklchToRgb(baseL - 0.18 + t * 0.28, baseC * (0.8 + 0.35 * t), baseH - 4 + t * 8));
    }

    for (let y = 0; y < S; y++) {
      const v = y / S;
      const plankPos = (v * planks) % 1;
      const seam = (plankPos < 0.022 || plankPos > 0.978);
      const plankId = (v * planks) | 0;
      const ny0 = ((y * 128 / S) | 0) << 8;
      const ny1 = ((y * 384 / S) & NOISE_MASK) << 8;

      for (let x = 0; x < S; x++) {
        const nx0 = ((x * 358 / S) + plankId * 69) & NOISE_MASK;
        const nx1 = (x * 1536 / S) & NOISE_MASK;
        const n1 = noiseTableA[ny0 + nx0];
        const n2 = noiseTableB[ny1 + nx1];
        const ring = 0.5 + 0.5 * Math.sin((v * 26.0 + n1 * 7.5 + plankId * 1.7) * Math.PI);
        let tone = ring * 0.68 + n1 * 0.28 + (n2 - 0.5) * 0.25;
        if (seam) tone *= 0.28;
        const pIdx = tone <= 0 ? 0 : tone >= 1 ? 63 : (tone * 63) | 0;
        const rgb = palette[pIdx];

        const idx = (y * S + x) << 2;
        dC[idx] = rgb.r; dC[idx + 1] = rgb.g; dC[idx + 2] = rgb.b; dC[idx + 3] = 255;

        const bv = seam ? 35 : Math.min(255, Math.max(0, (95 + ring * 115 + n2 * 40) | 0));
        dB[idx] = dB[idx + 1] = dB[idx + 2] = bv; dB[idx + 3] = 255;

        const rv = seam ? 225 : Math.min(255, Math.max(0, (88 + (1 - ring) * 58 + n2 * 26) | 0));
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rv; dR[idx + 3] = 255;
      }
    }

    ctxC.putImageData(imgC, 0, 0);
    ctxB.putImageData(imgB, 0, 0);
    ctxR.putImageData(imgR, 0, 0);

    const crevice = new Float32Array(128 * 128);
    for (let cy = 0; cy < 128; cy++) {
      const v = cy / 128;
      const plankPos = (v * planks) % 1;
      const seamFactor = (plankPos < 0.04 || plankPos > 0.96) ? 0.85 : 0.0;
      const ev = Math.abs(2 * v - 1);
      const ev3 = ev * ev * ev;
      for (let cx = 0; cx < 128; cx++) {
        const eu = Math.abs(2 * (cx / 128) - 1);
        const edge = Math.max(eu * eu * eu, ev3);
        crevice[cy * 128 + cx] = Math.min(1, seamFactor + edge * 0.75);
      }
    }

    const out = wrapThreeTextures(cCol, cBmp, cRgh, o.repeatX, o.repeatY);
    out.creviceField = crevice;
    out.creviceRes = 128;
    out.rawColorData = dC;
    out.rawRoughData = dR;
    return out;
  }

  // --------------------------------------------------------------------------
  // 2. Ashlar Cut Stone & Brick Masonry Texture (1024x1024 floor, 512x512 walls)
  // --------------------------------------------------------------------------
  function createStoneBrickTextureSet(size, opts) {
    const S = size || 1024;
    const o = opts || {};
    const rows = o.rows || 8;
    const cols = o.cols || 4;
    const baseL = o.baseL !== undefined ? o.baseL : 0.72;
    const baseC = o.baseC !== undefined ? o.baseC : 0.042;
    const baseH = o.baseH !== undefined ? o.baseH : 80;

    const cCol = makeCanvas(S), cBmp = makeCanvas(S), cRgh = makeCanvas(S);
    const ctxC = cCol.getContext('2d'), ctxB = cBmp.getContext('2d'), ctxR = cRgh.getContext('2d');
    const imgC = ctxC.createImageData(S, S);
    const imgB = ctxB.createImageData(S, S);
    const imgR = ctxR.createImageData(S, S);
    const dC = imgC.data, dB = imgB.data, dR = imgR.data;

    const mortarRgb = CM.oklchToRgb(baseL - 0.28, baseC * 0.5, baseH);
    const blockColors = [];
    for (let i = 0; i < 32; i++) {
      const shift = (CM.hash2(i, 7, 33) - 0.5) * 0.12;
      const hShift = (CM.hash2(i, 19, 55) - 0.5) * 18;
      blockColors.push(CM.oklchToRgb(baseL + shift, baseC, baseH + hShift));
    }

    for (let y = 0; y < S; y++) {
      const ry = (y / S) * rows;
      const rowIdx = ry | 0;
      const fy = ry - rowIdx;
      const fyDist = fy < 0.5 ? fy : 1 - fy;
      const rowShift = (rowIdx & 1) * 0.5;
      const nyA = ((y * 3) & NOISE_MASK) << 8;
      const nyB = ((y * 9) & NOISE_MASK) << 8;

      for (let x = 0; x < S; x++) {
        const rx = (x / S) * cols + rowShift;
        const colIdx = rx | 0;
        const fx = rx - colIdx;
        const fxDist = fx < 0.5 ? fx : 1 - fx;

        const n1 = noiseTableA[nyA + ((x * 3) & NOISE_MASK)];
        const n2 = noiseTableB[nyB + ((x * 9) & NOISE_MASK)];
        const warp = (n2 - 0.5) * 0.018;
        const joint = (fxDist + warp < 0.032) || (fyDist + warp < 0.045);

        const idx = (y * S + x) << 2;
        if (joint) {
          const mShade = 0.82 + 0.3 * n2;
          dC[idx] = (mortarRgb.r * mShade) | 0;
          dC[idx + 1] = (mortarRgb.g * mShade) | 0;
          dC[idx + 2] = (mortarRgb.b * mShade) | 0;
          dC[idx + 3] = 255;
          dB[idx] = dB[idx + 1] = dB[idx + 2] = 32; dB[idx + 3] = 255;
          dR[idx] = dR[idx + 1] = dR[idx + 2] = 235; dR[idx + 3] = 255;
        } else {
          const bRgb = blockColors[(rowIdx * 13 + colIdx * 7) & 31];
          const grain = 0.86 + n1 * 0.22 + (n2 - 0.5) * 0.12;
          dC[idx] = Math.min(255, (bRgb.r * grain) | 0);
          dC[idx + 1] = Math.min(255, (bRgb.g * grain) | 0);
          dC[idx + 2] = Math.min(255, (bRgb.b * grain) | 0);
          dC[idx + 3] = 255;

          const bv = Math.min(255, (145 + n1 * 65 + n2 * 40) | 0);
          dB[idx] = dB[idx + 1] = dB[idx + 2] = bv; dB[idx + 3] = 255;

          const rv = Math.min(255, (125 + (1 - n1) * 65) | 0);
          dR[idx] = dR[idx + 1] = dR[idx + 2] = rv; dR[idx + 3] = 255;
        }
      }
    }

    ctxC.putImageData(imgC, 0, 0);
    ctxB.putImageData(imgB, 0, 0);
    ctxR.putImageData(imgR, 0, 0);

    const cRes = S >= 1024 ? 256 : 128;
    const step = S / cRes;
    const crevice = new Float32Array(cRes * cRes);
    for (let cy = 0; cy < cRes; cy++) {
      const py = (cy * step) | 0;
      for (let cx = 0; cx < cRes; cx++) {
        const px = (cx * step) | 0;
        crevice[cy * cRes + cx] = dB[(py * S + px) << 2] < 60 ? 0.92 : 0.15;
      }
    }

    const out = wrapThreeTextures(cCol, cBmp, cRgh, o.repeatX, o.repeatY);
    out.creviceField = crevice;
    out.creviceRes = cRes;
    out.rawColorData = dC;
    out.rawRoughData = dR;
    return out;
  }

  // --------------------------------------------------------------------------
  // 3. Courtyard Grand 3-Sector Tesserae Mosaic Texture (1024x1024, Single-Pass!)
  // --------------------------------------------------------------------------
  function createMosaicTileTextureSet(size) {
    const S = size || 1024;
    const cCol = makeCanvas(S), cBmp = makeCanvas(S), cRgh = makeCanvas(S);
    const ctxC = cCol.getContext('2d'), ctxB = cBmp.getContext('2d'), ctxR = cRgh.getContext('2d');
    const imgC = ctxC.createImageData(S, S);
    const imgB = ctxB.createImageData(S, S);
    const imgR = ctxR.createImageData(S, S);
    const dC = imgC.data, dB = imgB.data, dR = imgR.data;

    const groutRgb = CM.oklchToRgb(0.32, 0.02, 75);
    const centerGold = CM.oklchToRgb(0.78, 0.16, 82);
    const borderGold = CM.oklchToRgb(0.76, 0.15, 78);
    const borderNavy = CM.oklchToRgb(0.38, 0.09, 250);
    const warmGold = CM.oklchToRgb(0.77, 0.185, 76);
    const warmCrimson = CM.oklchToRgb(0.56, 0.21, 28);
    const coolStar = CM.oklchToRgb(0.86, 0.14, 88);
    const coolCyan = CM.oklchToRgb(0.63, 0.18, 228);
    const coolCobalt = CM.oklchToRgb(0.45, 0.19, 258);
    const verdPink = CM.oklchToRgb(0.73, 0.195, 345);
    const verdEmerald = CM.oklchToRgb(0.59, 0.18, 148);

    const half = S * 0.5;
    const maxR = S * 0.485;
    const rings = 24;
    const invTwoPi = 1 / (Math.PI * 2);

    for (let y = 0; y < S; y++) {
      const dy = y - half;
      for (let x = 0; x < S; x++) {
        const dx = x - half;
        const r = Math.sqrt(dx * dx + dy * dy);
        const idx = (y * S + x) << 2;

        if (r > maxR) {
          dC[idx] = groutRgb.r; dC[idx + 1] = groutRgb.g; dC[idx + 2] = groutRgb.b; dC[idx + 3] = 255;
          dB[idx] = dB[idx + 1] = dB[idx + 2] = 45; dB[idx + 3] = 255;
          dR[idx] = dR[idx + 1] = dR[idx + 2] = 220; dR[idx + 3] = 255;
          continue;
        }

        const rFloat = (r / maxR) * rings;
        const rIdx = rFloat | 0;
        const rFrac = rFloat - rIdx;

        const ang = Math.atan2(dy, dx) + Math.PI; // 0..2pi
        const tileCount = Math.max(12, ((2 * Math.PI * (rIdx + 0.5) * maxR / rings) / 18) | 0);
        const tFloat = ang * invTwoPi * tileCount;
        const tIdx = tFloat | 0;
        const tFrac = tFloat - tIdx;

        // Grout lines between individual ceramic tesserae
        if (rFrac < 0.13 || tFrac < 0.11) {
          dC[idx] = groutRgb.r; dC[idx + 1] = groutRgb.g; dC[idx + 2] = groutRgb.b; dC[idx + 3] = 255;
          dB[idx] = dB[idx + 1] = dB[idx + 2] = 34; dB[idx + 3] = 255;
          dR[idx] = dR[idx + 1] = dR[idx + 2] = 232; dR[idx + 3] = 255;
          continue;
        }

        const deg = (ang * 180) / Math.PI; // 0..360
        const hVal = ((rIdx * 73 + tIdx * 37) & 31) / 31; // fast per-tile variation 0..1
        let base;

        if (rIdx <= 2) {
          base = centerGold;
        } else if (rIdx >= rings - 2) {
          base = ((tIdx + rIdx) & 1) === 0 ? borderGold : borderNavy;
        } else if (deg >= 135 && deg < 255) {
          const isRay = ((tIdx + (rIdx >> 1)) % 3) === 0;
          base = isRay ? warmGold : warmCrimson;
        } else if (deg >= 255 || deg < 15) {
          base = hVal > 0.84 ? coolStar : ((rIdx + tIdx) % 3 === 0 ? coolCyan : coolCobalt);
        } else {
          base = ((rIdx * 3 + tIdx) % 5 === 0) ? verdPink : verdEmerald;
        }

        const shade = 0.90 + hVal * 0.18;
        dC[idx] = Math.min(255, (base.r * shade) | 0);
        dC[idx + 1] = Math.min(255, (base.g * shade) | 0);
        dC[idx + 2] = Math.min(255, (base.b * shade) | 0);
        dC[idx + 3] = 255;

        const bv = (175 + hVal * 45) | 0;
        dB[idx] = dB[idx + 1] = dB[idx + 2] = bv; dB[idx + 3] = 255;

        const rv = (44 + hVal * 26) | 0;
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rv; dR[idx + 3] = 255;
      }
    }

    ctxC.putImageData(imgC, 0, 0);
    ctxB.putImageData(imgB, 0, 0);
    ctxR.putImageData(imgR, 0, 0);

    const cRes = 256;
    const step = S / cRes;
    const crevice = new Float32Array(cRes * cRes);
    for (let y = 0; y < cRes; y++) {
      const py = (y * step) | 0;
      for (let x = 0; x < cRes; x++) {
        const px = (x * step) | 0;
        crevice[y * cRes + x] = dB[(py * S + px) << 2] < 80 ? 0.88 : 0.16;
      }
    }

    const out = wrapThreeTextures(cCol, cBmp, cRgh);
    out.creviceField = crevice;
    out.creviceRes = cRes;
    out.rawColorData = dC;
    out.rawRoughData = dR;
    return out;
  }

  // --------------------------------------------------------------------------
  // 4. Woven Library Carpet / Reading Rug Texture (512x512 or 1024x1024)
  // --------------------------------------------------------------------------
  function createFabricRugTextureSet(size, opts) {
    const S = size || 512;
    const o = opts || {};
    const primaryH = o.primaryH !== undefined ? o.primaryH : 24;
    const accentH = o.accentH !== undefined ? o.accentH : 248;

    const cCol = makeCanvas(S), cBmp = makeCanvas(S), cRgh = makeCanvas(S);
    const ctxC = cCol.getContext('2d'), ctxB = cBmp.getContext('2d'), ctxR = cRgh.getContext('2d');
    const imgC = ctxC.createImageData(S, S);
    const imgB = ctxB.createImageData(S, S);
    const imgR = ctxR.createImageData(S, S);
    const dC = imgC.data, dB = imgB.data, dR = imgR.data;

    const mainRgb = CM.oklchToRgb(0.49, 0.175, primaryH);
    const borderRgb = CM.oklchToRgb(0.42, 0.15, accentH);
    const goldRgb = CM.oklchToRgb(0.76, 0.155, 78);
    const emeraldRgb = CM.oklchToRgb(0.55, 0.15, 152);

    const warpLut = new Float32Array(S);
    for (let i = 0; i < S; i++) warpLut[i] = Math.sin(i * 0.85) * 0.5 + 0.5;

    for (let y = 0; y < S; y++) {
      const dy = y / S - 0.5;
      const ady = Math.abs(dy);
      const weft = warpLut[y];
      const nyB = ((y * 5) & NOISE_MASK) << 8;

      for (let x = 0; x < S; x++) {
        const dx = x / S - 0.5;
        const adx = Math.abs(dx);
        const rad2 = (dx * dx + dy * dy) * 4.0;
        const weave = ((x + y) & 1) === 0 ? warpLut[x] : weft;
        const n = noiseTableB[nyB + ((x * 5) & NOISE_MASK)];

        let base = mainRgb;
        let stitch = 0;

        if (o.circular) {
          if (rad2 > 0.70 && rad2 < 0.88) { base = goldRgb; stitch = 35; }
          else if (rad2 >= 0.52 && rad2 <= 0.70) { base = borderRgb; }
          else if (rad2 > 0.10 && rad2 < 0.16) { base = goldRgb; stitch = 35; }
          else if (rad2 <= 0.05) { base = emeraldRgb; }
        } else {
          const borderDist = (adx > ady ? adx : ady) * 2.0;
          if (borderDist > 0.84 && borderDist < 0.92) { base = goldRgb; stitch = 35; }
          else if (borderDist >= 0.70 && borderDist <= 0.84) { base = borderRgb; }
          else if (rad2 > 0.15 && rad2 < 0.21) { base = goldRgb; stitch = 35; }
          else if (rad2 <= 0.08) { base = emeraldRgb; }
        }

        const shade = 0.82 + weave * 0.24 + (n - 0.5) * 0.10;
        const idx = (y * S + x) << 2;
        dC[idx] = Math.min(255, (base.r * shade) | 0);
        dC[idx + 1] = Math.min(255, (base.g * shade) | 0);
        dC[idx + 2] = Math.min(255, (base.b * shade) | 0);
        dC[idx + 3] = 255;

        const bv = Math.min(255, (110 + weave * 95 + stitch) | 0);
        dB[idx] = dB[idx + 1] = dB[idx + 2] = bv; dB[idx + 3] = 255;

        const rv = Math.min(255, (188 + (1 - weave) * 42) | 0);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rv; dR[idx + 3] = 255;
      }
    }

    ctxC.putImageData(imgC, 0, 0);
    ctxB.putImageData(imgB, 0, 0);
    ctxR.putImageData(imgR, 0, 0);

    const cRes = S >= 1024 ? 256 : 128;
    const crevice = new Float32Array(cRes * cRes);
    for (let cy = 0; cy < cRes; cy++) {
      const ev = Math.abs(2 * (cy / cRes) - 1);
      for (let cx = 0; cx < cRes; cx++) {
        const eu = Math.abs(2 * (cx / cRes) - 1);
        crevice[cy * cRes + cx] = Math.max(eu, ev) > 0.78 ? 0.78 : 0.22;
      }
    }

    const out = wrapThreeTextures(cCol, cBmp, cRgh);
    out.creviceField = crevice;
    out.creviceRes = cRes;
    out.rawColorData = dC;
    out.rawRoughData = dR;
    return out;
  }

  // --------------------------------------------------------------------------
  // 5. Antique Brushed Brass & Wrought Metal Texture (512x512)
  // --------------------------------------------------------------------------
  function createMetalBrassTextureSet(size, opts) {
    const S = size || 512;
    const o = opts || {};
    const baseRgb = CM.oklchToRgb(
      o.baseL !== undefined ? o.baseL : 0.76,
      o.baseC !== undefined ? o.baseC : 0.135,
      o.baseH !== undefined ? o.baseH : 80
    );

    const cCol = makeCanvas(S), cBmp = makeCanvas(S), cRgh = makeCanvas(S);
    const ctxC = cCol.getContext('2d'), ctxB = cBmp.getContext('2d'), ctxR = cRgh.getContext('2d');
    const imgC = ctxC.createImageData(S, S);
    const imgB = ctxB.createImageData(S, S);
    const imgR = ctxR.createImageData(S, S);
    const dC = imgC.data, dB = imgB.data, dR = imgR.data;

    for (let y = 0; y < S; y++) {
      const latheStreak = noiseTableB[(((y * 11) & NOISE_MASK) << 8) + 38];
      const nyA = ((y * 2) & NOISE_MASK) << 8;
      const nyB = (y & NOISE_MASK) << 8;
      for (let x = 0; x < S; x++) {
        const patina = noiseTableA[nyA + ((x * 2) & NOISE_MASK)];
        const fine = noiseTableB[nyB + ((x * 8) & NOISE_MASK)];
        const tone = 0.84 + latheStreak * 0.18 + (fine - 0.5) * 0.10 - (patina > 0.72 ? 0.12 : 0);

        const idx = (y * S + x) << 2;
        dC[idx] = Math.min(255, (baseRgb.r * tone) | 0);
        dC[idx + 1] = Math.min(255, (baseRgb.g * tone) | 0);
        dC[idx + 2] = Math.min(255, (baseRgb.b * tone) | 0);
        dC[idx + 3] = 255;

        const bv = Math.min(255, (125 + latheStreak * 70 + fine * 35) | 0);
        dB[idx] = dB[idx + 1] = dB[idx + 2] = bv; dB[idx + 3] = 255;

        const rv = Math.min(255, (45 + (1 - latheStreak) * 42 + (patina > 0.72 ? 65 : 0)) | 0);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rv; dR[idx + 3] = 255;
      }
    }

    ctxC.putImageData(imgC, 0, 0);
    ctxB.putImageData(imgB, 0, 0);
    ctxR.putImageData(imgR, 0, 0);
    const crevice = new Float32Array(128 * 128);
    crevice.fill(0.2);
    const out = wrapThreeTextures(cCol, cBmp, cRgh);
    out.creviceField = crevice;
    out.creviceRes = 128;
    out.rawColorData = dC;
    out.rawRoughData = dR;
    return out;
  }

  // --------------------------------------------------------------------------
  // 6. Courtyard Foliage & Garden Soil Procedural Texture (512x512)
  // --------------------------------------------------------------------------
  function createFoliageSoilTextureSet(size, opts) {
    const S = size || 512;
    const isSoil = opts && opts.isSoil;
    const cCol = makeCanvas(S), cBmp = makeCanvas(S), cRgh = makeCanvas(S);
    const ctxC = cCol.getContext('2d'), ctxB = cBmp.getContext('2d'), ctxR = cRgh.getContext('2d');
    const imgC = ctxC.createImageData(S, S);
    const imgB = ctxB.createImageData(S, S);
    const imgR = ctxR.createImageData(S, S);
    const dC = imgC.data, dB = imgB.data, dR = imgR.data;

    const darkRgb = isSoil ? CM.oklchToRgb(0.32, 0.06, 58) : CM.oklchToRgb(0.42, 0.14, 146);
    const lightRgb = isSoil ? CM.oklchToRgb(0.50, 0.08, 66) : CM.oklchToRgb(0.68, 0.185, 138);

    for (let y = 0; y < S; y++) {
      const nyA = ((y * 3) & NOISE_MASK) << 8;
      const nyB = ((y * 9) & NOISE_MASK) << 8;
      for (let x = 0; x < S; x++) {
        const n1 = noiseTableA[nyA + ((x * 3) & NOISE_MASK)];
        const n2 = noiseTableB[nyB + ((x * 9) & NOISE_MASK)];
        const t = Math.min(1, n1 * 0.65 + n2 * 0.45);

        const idx = (y * S + x) << 2;
        dC[idx] = (darkRgb.r + (lightRgb.r - darkRgb.r) * t) | 0;
        dC[idx + 1] = (darkRgb.g + (lightRgb.g - darkRgb.g) * t) | 0;
        dC[idx + 2] = (darkRgb.b + (lightRgb.b - darkRgb.b) * t) | 0;
        dC[idx + 3] = 255;

        const bv = (70 + t * 165) | 0;
        dB[idx] = dB[idx + 1] = dB[idx + 2] = bv; dB[idx + 3] = 255;

        const rv = isSoil ? 225 : ((115 + (1 - t) * 75) | 0);
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rv; dR[idx + 3] = 255;
      }
    }

    ctxC.putImageData(imgC, 0, 0);
    ctxB.putImageData(imgB, 0, 0);
    ctxR.putImageData(imgR, 0, 0);
    const crevice = new Float32Array(128 * 128);
    crevice.fill(0.35);
    const out = wrapThreeTextures(cCol, cBmp, cRgh, 2, 2);
    out.creviceField = crevice;
    out.creviceRes = 128;
    out.rawColorData = dC;
    out.rawRoughData = dR;
    return out;
  }

  // --------------------------------------------------------------------------
  // 7. Sparkling Caustic Water Surface Texture (512x512)
  // --------------------------------------------------------------------------
  function createWaterSurfaceTextureSet(size) {
    const S = size || 512;
    const cCol = makeCanvas(S), cBmp = makeCanvas(S), cRgh = makeCanvas(S);
    const ctxC = cCol.getContext('2d'), ctxB = cBmp.getContext('2d'), ctxR = cRgh.getContext('2d');
    const imgC = ctxC.createImageData(S, S);
    const imgB = ctxB.createImageData(S, S);
    const imgR = ctxR.createImageData(S, S);
    const dC = imgC.data, dB = imgB.data, dR = imgR.data;

    const deepWater = CM.oklchToRgb(0.62, 0.14, 225);
    const causticHi = CM.oklchToRgb(0.90, 0.08, 205);

    for (let y = 0; y < S; y++) {
      const v = y / S;
      const nyA = ((y * 3) & NOISE_MASK) << 8;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const w1 = Math.sin((u * 6 + v * 4) * Math.PI * 2);
        const w2 = Math.cos((u * 5 - v * 7) * Math.PI * 2);
        const n = noiseTableA[nyA + ((x * 3) & NOISE_MASK)];
        const raw = 1.0 - Math.abs(w1 * 0.5 + w2 * 0.5 + (n - 0.5));
        const c = raw <= 0 ? 0 : raw * raw * raw;

        const idx = (y * S + x) << 2;
        dC[idx] = (deepWater.r + (causticHi.r - deepWater.r) * c) | 0;
        dC[idx + 1] = (deepWater.g + (causticHi.g - deepWater.g) * c) | 0;
        dC[idx + 2] = (deepWater.b + (causticHi.b - deepWater.b) * c) | 0;
        dC[idx + 3] = 255;

        const bv = Math.min(255, (115 + c * 130) | 0);
        dB[idx] = dB[idx + 1] = dB[idx + 2] = bv; dB[idx + 3] = 255;

        const rv = (18 + (1 - c) * 24) | 0;
        dR[idx] = dR[idx + 1] = dR[idx + 2] = rv; dR[idx + 3] = 255;
      }
    }

    ctxC.putImageData(imgC, 0, 0);
    ctxB.putImageData(imgB, 0, 0);
    ctxR.putImageData(imgR, 0, 0);
    return wrapThreeTextures(cCol, cBmp, cRgh, 2, 2);
  }

  // --------------------------------------------------------------------------
  // 8. Cathedral Stained Glass Texture (512x512)
  // --------------------------------------------------------------------------
  function createStainedGlassTextureSet(size, mode) {
    const S = size || 512;
    const cCol = makeCanvas(S), cBmp = makeCanvas(S), cRgh = makeCanvas(S);
    const ctxC = cCol.getContext('2d'), ctxB = cBmp.getContext('2d'), ctxR = cRgh.getContext('2d');

    const palettes = {
      DORMANT: [
        CM.oklchCss(0.48, 0.02, 240),
        CM.oklchCss(0.55, 0.025, 80),
        CM.oklchCss(0.43, 0.02, 200)
      ],
      SOLAR: [
        CM.oklchCss(0.78, 0.19, 76),
        CM.oklchCss(0.63, 0.22, 34),
        CM.oklchCss(0.86, 0.16, 94),
        CM.oklchCss(0.56, 0.21, 18)
      ],
      STARLIGHT: [
        CM.oklchCss(0.56, 0.19, 252),
        CM.oklchCss(0.74, 0.15, 212),
        CM.oklchCss(0.87, 0.14, 88),
        CM.oklchCss(0.45, 0.18, 282)
      ],
      FLORA: [
        CM.oklchCss(0.68, 0.19, 145),
        CM.oklchCss(0.72, 0.20, 345),
        CM.oklchCss(0.80, 0.17, 86),
        CM.oklchCss(0.64, 0.16, 195)
      ]
    };
    const cols = palettes[mode] || palettes.DORMANT;

    ctxC.fillStyle = CM.oklchCss(0.24, 0.015, 250);
    ctxC.fillRect(0, 0, S, S);
    ctxB.fillStyle = 'rgb(230,230,230)';
    ctxB.fillRect(0, 0, S, S);
    ctxR.fillStyle = 'rgb(150,150,150)';
    ctxR.fillRect(0, 0, S, S);

    const rows = 8, panes = 6, pad = 5;
    for (let r = 0; r < rows; r++) {
      for (let p = 0; p < panes; p++) {
        const x0 = (p / panes) * S + pad;
        const y0 = (r / rows) * S + pad;
        const w = S / panes - pad * 2;
        const h = S / rows - pad * 2;
        const grad = ctxC.createLinearGradient(x0, y0, x0 + w, y0 + h);
        grad.addColorStop(0, cols[(r + p) % cols.length]);
        grad.addColorStop(1, cols[(r + p + 1) % cols.length]);
        ctxC.fillStyle = grad;
        ctxC.fillRect(x0, y0, w, h);

        ctxB.fillStyle = 'rgb(125,125,125)';
        ctxB.fillRect(x0, y0, w, h);
        ctxR.fillStyle = 'rgb(28,28,28)';
        ctxR.fillRect(x0, y0, w, h);
      }
    }

    return wrapThreeTextures(cCol, cBmp, cRgh);
  }

  // --------------------------------------------------------------------------
  // 9. Bookbinding Cloth / Globe Cartography / Fluffy Dust Surface (512x512)
  // --------------------------------------------------------------------------
  function createBookAndDustTextureSet(size, kind) {
    const S = size || 512;
    const cCol = makeCanvas(S), cBmp = makeCanvas(S), cRgh = makeCanvas(S);
    const ctxC = cCol.getContext('2d'), ctxB = cBmp.getContext('2d'), ctxR = cRgh.getContext('2d');
    const imgC = ctxC.createImageData(S, S);
    const imgB = ctxB.createImageData(S, S);
    const imgR = ctxR.createImageData(S, S);
    const dC = imgC.data, dB = imgB.data, dR = imgR.data;

    if (kind === 'GLOBE') {
      const ocean = CM.oklchToRgb(0.58, 0.145, 232);
      const land = CM.oklchToRgb(0.67, 0.155, 138);
      const gold = CM.oklchToRgb(0.79, 0.14, 80);
      for (let y = 0; y < S; y++) {
        const v = y / S;
        const latLine = Math.abs((v * 12) % 1 - 0.5) < 0.025;
        const nyA = ((y * 2) & NOISE_MASK) << 8;
        const nyB = ((y * 6) & NOISE_MASK) << 8;
        for (let x = 0; x < S; x++) {
          const u = x / S;
          const lonLine = Math.abs((u * 24) % 1 - 0.5) < 0.022;
          const cont = noiseTableA[nyA + ((x * 2) & NOISE_MASK)];
          const detail = noiseTableB[nyB + ((x * 6) & NOISE_MASK)];
          const isLand = cont + detail * 0.25 > 0.62;
          const rgb = (latLine || lonLine) ? gold : (isLand ? land : ocean);
          const idx = (y * S + x) << 2;
          dC[idx] = rgb.r; dC[idx + 1] = rgb.g; dC[idx + 2] = rgb.b; dC[idx + 3] = 255;
          dB[idx] = dB[idx + 1] = dB[idx + 2] = isLand ? ((165 + detail * 60) | 0) : 105;
          dB[idx + 3] = 255;
          dR[idx] = dR[idx + 1] = dR[idx + 2] = isLand ? 135 : 55;
          dR[idx + 3] = 255;
        }
      }
    } else if (kind === 'DUST') {
      const puffLight = CM.oklchToRgb(0.74, 0.016, 84);
      const puffDark = CM.oklchToRgb(0.55, 0.020, 78);
      for (let y = 0; y < S; y++) {
        const nyA = ((y * 4) & NOISE_MASK) << 8;
        const nyB = ((y * 10) & NOISE_MASK) << 8;
        for (let x = 0; x < S; x++) {
          const n1 = noiseTableA[nyA + ((x * 4) & NOISE_MASK)];
          const n2 = noiseTableB[nyB + ((x * 10) & NOISE_MASK)];
          const t = Math.min(1, n1 * 0.6 + n2 * 0.4);
          const idx = (y * S + x) << 2;
          dC[idx] = (puffDark.r + (puffLight.r - puffDark.r) * t) | 0;
          dC[idx + 1] = (puffDark.g + (puffLight.g - puffDark.g) * t) | 0;
          dC[idx + 2] = (puffDark.b + (puffLight.b - puffDark.b) * t) | 0;
          dC[idx + 3] = 255;
          const bv = (80 + t * 155) | 0;
          dB[idx] = dB[idx + 1] = dB[idx + 2] = bv; dB[idx + 3] = 255;
          dR[idx] = dR[idx + 1] = dR[idx + 2] = 242; dR[idx + 3] = 255;
        }
      }
    } else {
      for (let y = 0; y < S; y++) {
        const v = y / S;
        const goldBand = (Math.abs(v - 0.18) < 0.022) || (Math.abs(v - 0.82) < 0.022);
        const nyB = ((y * 5) & NOISE_MASK) << 8;
        for (let x = 0; x < S; x++) {
          const linen = (x % 3 === 0 ? 11 : 0) + (y % 3 === 0 ? 11 : 0);
          const n = noiseTableB[nyB + ((x * 5) & NOISE_MASK)];
          const idx = (y * S + x) << 2;
          if (goldBand) {
            dC[idx] = 252; dC[idx + 1] = 228; dC[idx + 2] = 152;
          } else {
            const val = Math.min(255, (218 + linen + (n - 0.5) * 24) | 0);
            dC[idx] = dC[idx + 1] = dC[idx + 2] = val;
          }
          dC[idx + 3] = 255;
          const bv = goldBand ? 220 : Math.min(255, 120 + linen * 3);
          dB[idx] = dB[idx + 1] = dB[idx + 2] = bv; dB[idx + 3] = 255;
          dR[idx] = dR[idx + 1] = dR[idx + 2] = goldBand ? 75 : 175; dR[idx + 3] = 255;
        }
      }
    }

    ctxC.putImageData(imgC, 0, 0);
    ctxB.putImageData(imgB, 0, 0);
    ctxR.putImageData(imgR, 0, 0);
    const crevice = new Float32Array(128 * 128);
    crevice.fill(0.18);
    const out = wrapThreeTextures(cCol, cBmp, cRgh);
    out.creviceField = crevice;
    out.creviceRes = 128;
    out.rawColorData = dC;
    out.rawRoughData = dR;
    return out;
  }

  function createSkyGradientTexture(size) {
    const S = size || 512;
    const c = makeCanvas(S);
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, S);
    grad.addColorStop(0.0, CM.oklchCss(0.52, 0.135, 248));
    grad.addColorStop(0.42, CM.oklchCss(0.70, 0.105, 232));
    grad.addColorStop(0.72, CM.oklchCss(0.85, 0.075, 84));
    grad.addColorStop(1.0, CM.oklchCss(0.78, 0.055, 72));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function createContactShadowTexture(size) {
    const S = size || 512;
    const c = makeCanvas(S);
    const ctx = c.getContext('2d');
    const cx = S * 0.5;
    const grad = ctx.createRadialGradient(cx, cx, S * 0.04, cx, cx, S * 0.49);
    grad.addColorStop(0.0, 'rgba(18, 14, 10, 0.62)');
    grad.addColorStop(0.45, 'rgba(22, 18, 14, 0.34)');
    grad.addColorStop(0.78, 'rgba(24, 20, 16, 0.10)');
    grad.addColorStop(1.0, 'rgba(24, 20, 16, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  global.TextureKit = {
    sampleFastNoise: sampleFastNoise,
    noiseTableA: noiseTableA,
    noiseTableB: noiseTableB,
    createWoodTextureSet: createWoodTextureSet,
    createStoneBrickTextureSet: createStoneBrickTextureSet,
    createMosaicTileTextureSet: createMosaicTileTextureSet,
    createFabricRugTextureSet: createFabricRugTextureSet,
    createMetalBrassTextureSet: createMetalBrassTextureSet,
    createFoliageSoilTextureSet: createFoliageSoilTextureSet,
    createWaterSurfaceTextureSet: createWaterSurfaceTextureSet,
    createStainedGlassTextureSet: createStainedGlassTextureSet,
    createBookAndDustTextureSet: createBookAndDustTextureSet,
    createSkyGradientTexture: createSkyGradientTexture,
    createContactShadowTexture: createContactShadowTexture
  };
})(window);
