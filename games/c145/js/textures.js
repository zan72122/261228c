// ============================================================================
// js/textures.js
// OKLCH color palette (power-of-2 LUT-accelerated), Gorge IBL RoomEnvironment
// for high-contrast sky reflection & dark underside shadows, and runtime
// Canvas 2D procedural PBR texture generators (map / bumpMap / roughnessMap at
// 1024x1024 for ground, grass, lane, water, workbench & 512x512 for props,
// minerals & fauna). Strictly separates Mesh vs InstancedMesh materials for
// Three.js r128 shader safety and runs startup generation in <500ms.
// ============================================================================
(function (global) {
  'use strict';

  const GAMMA_LUT = new Uint8Array(4096);
  for (let i = 0; i < 4096; i++) {
    const c = i / 4095;
    const s = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    GAMMA_LUT[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
  }

  // Power-of-2 trig LUT (2048 steps) for zero-modulo bitmask lookup
  const TRIG_STEPS = 2048;
  const TRIG_MASK = TRIG_STEPS - 1;
  const DEG_TO_IDX = TRIG_STEPS / 360;
  const COS_LUT = new Float32Array(TRIG_STEPS);
  const SIN_LUT = new Float32Array(TRIG_STEPS);
  for (let i = 0; i < TRIG_STEPS; i++) {
    const rad = (i / TRIG_STEPS) * Math.PI * 2;
    COS_LUT[i] = Math.cos(rad);
    SIN_LUT[i] = Math.sin(rad);
  }

  function oklchToRgb(L, C, hDeg) {
    const hIdx = ((hDeg * DEG_TO_IDX) | 0) & TRIG_MASK;
    const a = C * COS_LUT[hIdx];
    const b = C * SIN_LUT[hIdx];

    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    const r = rLin <= 0 ? 0 : (rLin >= 1 ? 255 : GAMMA_LUT[(rLin * 4095) | 0]);
    const g = gLin <= 0 ? 0 : (gLin >= 1 ? 255 : GAMMA_LUT[(gLin * 4095) | 0]);
    const bl = bLin <= 0 ? 0 : (bLin >= 1 ? 255 : GAMMA_LUT[(bLin * 4095) | 0]);
    return [r, g, bl];
  }

  function writeOklchPixel(data, pixelOffset, L, C, hDeg) {
    const hIdx = ((hDeg * DEG_TO_IDX) | 0) & TRIG_MASK;
    const a = C * COS_LUT[hIdx];
    const b = C * SIN_LUT[hIdx];

    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    data[pixelOffset]     = rLin <= 0 ? 0 : (rLin >= 1 ? 255 : GAMMA_LUT[(rLin * 4095) | 0]);
    data[pixelOffset + 1] = gLin <= 0 ? 0 : (gLin >= 1 ? 255 : GAMMA_LUT[(gLin * 4095) | 0]);
    data[pixelOffset + 2] = bLin <= 0 ? 0 : (bLin >= 1 ? 255 : GAMMA_LUT[(bLin * 4095) | 0]);
    data[pixelOffset + 3] = 255;
  }

  function oklchCss(L, C, hDeg, alpha) {
    const [r, g, b] = oklchToRgb(L, C, hDeg);
    if (alpha !== undefined) {
      return `rgba(${r},${g},${b},${alpha})`;
    }
    return `rgb(${r},${g},${b})`;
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

  // Power-of-2 bitmask 2D value noise (zero floating-point modulo!)
  function makeNoise2D(seed, grid) {
    let g = 8;
    while (g < grid) g <<= 1;
    const mask = g - 1;
    const rng = makeRng(seed);
    const table = new Float32Array(g * g);
    for (let i = 0; i < table.length; i++) table[i] = rng();
    return function (u, v) {
      const x = u * g;
      const y = v * g;
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      const fx = x - xi;
      const fy = y - yi;
      const x0 = xi & mask;
      const y0 = yi & mask;
      const x1 = (x0 + 1) & mask;
      const y1 = (y0 + 1) & mask;
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const row0 = y0 * g;
      const row1 = y1 * g;
      const n00 = table[row0 + x0];
      const n10 = table[row0 + x1];
      const n01 = table[row1 + x0];
      const n11 = table[row1 + x1];
      return (n00 + (n10 - n00) * sx) * (1 - sy) + (n01 + (n11 - n01) * sx) * sy;
    };
  }

  function createCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function wrapCanvasTexture(canvas, repeatX, repeatY, isColor) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = 4;
    if (isColor && THREE.sRGBEncoding !== undefined) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  function finalizePbrSet(colorCanvas, heightBuf, roughBuf, size, repX, repY) {
    const bumpCanvas = createCanvas(size, size);
    const roughCanvas = createCanvas(size, size);
    const bCtx = bumpCanvas.getContext('2d');
    const rCtx = roughCanvas.getContext('2d');
    const bImg = bCtx.createImageData(size, size);
    const rImg = rCtx.createImageData(size, size);
    const bd = bImg.data;
    const rd = rImg.data;
    const total = size * size;

    for (let i = 0; i < total; i++) {
      let hv = (heightBuf[i] * 255) | 0;
      if (hv < 0) hv = 0; else if (hv > 255) hv = 255;
      let rv = (roughBuf[i] * 255) | 0;
      if (rv < 0) rv = 0; else if (rv > 255) rv = 255;
      const idx = i << 2;
      bd[idx] = bd[idx + 1] = bd[idx + 2] = hv;
      bd[idx + 3] = 255;
      rd[idx] = rd[idx + 1] = rd[idx + 2] = rv;
      rd[idx + 3] = 255;
    }
    bCtx.putImageData(bImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    return {
      map: wrapCanvasTexture(colorCanvas, repX, repY, true),
      bumpMap: wrapCanvasTexture(bumpCanvas, repX, repY, false),
      roughnessMap: wrapCanvasTexture(roughCanvas, repX, repY, false),
      colorCanvas,
      bumpCanvas,
      roughCanvas
    };
  }

  // 1. Riverbed & Gravel Bar Ground Texture (1024x1024, 680 multi-grade stones + dark wet mud crevices)
  function createCobbleGroundTextures(size, repX, repY) {
    size = size || 1024;
    const mask = size - 1;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(101, 16);
    const n2 = makeNoise2D(202, 64);
    const rng = makeRng(303);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const m2 = n2(u * 2, v * 2);
        const baseN = n1(u, v) * 0.6 + m2 * 0.4;
        const i = row + x;
        writeOklchPixel(data, i << 2, 0.15 + baseN * 0.10, 0.042 + m2 * 0.025, 66 + baseN * 18);
        hBuf[i] = 0.08 + baseN * 0.18;
        rBuf[i] = 0.52 + (1 - m2) * 0.24;
      }
    }
    ctx.putImageData(img, 0, 0);

    const hues = [44, 68, 208, 224, 92, 30, 165];
    for (let k = 0; k < 680; k++) {
      const px = rng() * size;
      const py = rng() * size;
      const tier = rng() * rng();
      const rx = 3.0 + tier * 19.5;
      const ry = rx * (0.62 + rng() * 0.46);
      const rot = rng() * Math.PI;
      const hue = hues[(rng() * hues.length) | 0] + (rng() - 0.5) * 16;
      const isWet = rng() < 0.58;
      const lum = (isWet ? 0.28 : 0.42) + rng() * 0.24;
      const chr = 0.024 + rng() * 0.055;
      const stoneRough = isWet ? (0.25 + rng() * 0.22) : (0.56 + rng() * 0.26);

      const wrapOffsets = [[0, 0]];
      if (px < rx + 2) wrapOffsets.push([size, 0]);
      if (px > size - rx - 2) wrapOffsets.push([-size, 0]);
      if (py < rx + 2) wrapOffsets.push([0, size]);
      if (py > size - rx - 2) wrapOffsets.push([0, -size]);

      for (let w = 0; w < wrapOffsets.length; w++) {
        const cx = px + wrapOffsets[w][0];
        const cy = py + wrapOffsets[w][1];
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.fillStyle = oklchCss(0.12, 0.03, 70, 0.65);
        ctx.beginPath();
        ctx.ellipse(1.2, 1.5, rx + 1.4, ry + 1.4, 0, 0, Math.PI * 2);
        ctx.fill();

        const grad = ctx.createRadialGradient(-rx * 0.28, -ry * 0.28, 0.8, 0, 0, rx);
        grad.addColorStop(0, oklchCss(Math.min(0.82, lum + 0.13), chr, hue));
        grad.addColorStop(0.7, oklchCss(lum, chr, hue));
        grad.addColorStop(1, oklchCss(Math.max(0.14, lum - 0.16), chr * 0.85, hue));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const cosR = Math.cos(-rot);
      const sinR = Math.sin(-rot);
      const invRx = 1 / rx;
      const invRy = 1 / ry;
      const bound = Math.ceil(Math.max(rx, ry)) + 1;
      for (let dy = -bound; dy <= bound; dy++) {
        const yy = ((py + dy) | 0) & mask;
        const row = yy * size;
        for (let dx = -bound; dx <= bound; dx++) {
          const xx = ((px + dx) | 0) & mask;
          const lx = (dx * cosR - dy * sinR) * invRx;
          const ly = (dx * sinR + dy * cosR) * invRy;
          const d2 = lx * lx + ly * ly;
          if (d2 < 1) {
            const dome = Math.sqrt(1 - d2);
            const idx = row + xx;
            const nh = 0.26 + dome * (0.35 + tier * 0.36);
            if (nh > hBuf[idx]) {
              hBuf[idx] = nh;
              rBuf[idx] = stoneRough + (1 - dome) * 0.16;
            }
          }
        }
      }
    }

    return finalizePbrSet(c, hBuf, rBuf, size, repX || 6, repY || 6);
  }

  // 2. Wet Mud Cut-Bank & Exposed Tree Root Texture (512x512)
  function createWetMudBankTextures(size, repX, repY) {
    size = size || 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(241, 16);
    const n2 = makeNoise2D(242, 64);
    const rng = makeRng(244);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const strata = n1(u * 1.4, v * 3.8);
        const clump = n2(u * 3.0, v * 3.0);
        const wetBand = 0.5 + 0.5 * SIN_LUT[(((v + strata * 0.4) * TRIG_STEPS) | 0) & TRIG_MASK];
        let L = 0.20 + strata * 0.11 + clump * 0.07 - wetBand * 0.03;
        if (L < 0.15) L = 0.15; else if (L > 0.40) L = 0.40;
        const i = row + x;
        writeOklchPixel(data, i << 2, L, 0.055 + clump * 0.030, 58 + strata * 18);
        hBuf[i] = 0.28 + strata * 0.38 + clump * 0.18;
        rBuf[i] = 0.28 + (1 - wetBand) * 0.22 + clump * 0.10;
      }
    }
    ctx.putImageData(img, 0, 0);

    for (let r = 0; r < 46; r++) {
      let rx = rng() * size;
      let ry = rng() * size;
      ctx.strokeStyle = oklchCss(0.32 + rng() * 0.10, 0.07, 64, 0.72);
      ctx.lineWidth = 1.1 + rng() * 2.0;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      for (let s = 0; s < 5; s++) {
        rx += (rng() - 0.5) * 28;
        ry += 10 + rng() * 18;
        ctx.lineTo(rx, ry);
      }
      ctx.stroke();
    }

    return finalizePbrSet(c, hBuf, rBuf, size, repX || 4, repY || 6);
  }

  // 3. Large Irregular Cut-Stone Bridge Lane Texture (1024x1024, 6 courses/tile x 3 = 18 monumental courses)
  function createSlateLaneTextures(size, repX, repY) {
    size = size || 1024;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(404, 16);
    const n2 = makeNoise2D(505, 64);
    const n3 = makeNoise2D(509, 128);
    const rng = makeRng(606);
    const inv = 1 / size;

    const stoneImg = ctx.createImageData(size, size);
    const sData = stoneImg.data;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const mn = n2(u * 3, v * 3);
        const i = row + x;
        writeOklchPixel(sData, i << 2, 0.14 + mn * 0.08, 0.042 + mn * 0.018, 134 + mn * 14);
        hBuf[i] = 0.05 + mn * 0.04;
        rBuf[i] = 0.94;
      }
    }

    // Precompute central rolling wear-track profile across X
    const wearTrackLut = new Float32Array(size);
    for (let x = 0; x < size; x++) {
      const cd = Math.abs(x * inv - 0.5) * 2.0 / 0.68;
      wearTrackLut[x] = cd < 1 ? (1 - cd * cd) : 0;
    }

    const courseHeights = [0.175, 0.155, 0.180, 0.160, 0.170, 0.160];
    let curY = 0;
    const slabs = [];
    for (let r = 0; r < courseHeights.length; r++) {
      const ch = courseHeights[r] * size;
      const numCols = (r % 2 === 0) ? 2 : 3;
      const splits = [0];
      if (numCols === 2) {
        splits.push(0.38 + rng() * 0.24, 1.0);
      } else {
        const s1 = 0.27 + rng() * 0.11;
        const s2 = s1 + 0.30 + rng() * 0.12;
        splits.push(s1, Math.min(0.86, s2), 1.0);
      }
      const jointY = 9 + Math.floor(rng() * 5);
      for (let col = 0; col < numCols; col++) {
        const jointX = 8 + Math.floor(rng() * 6);
        slabs.push({
          x0: splits[col] * size + jointX * 0.5,
          y0: curY + jointY * 0.5,
          w: (splits[col + 1] - splits[col]) * size - jointX,
          h: ch - jointY
        });
      }
      curY += ch;
    }

    for (let s = 0; s < slabs.length; s++) {
      const sl = slabs[s];
      const slabTone = rng();
      const baseL = 0.43 + rng() * 0.16;
      const baseC = slabTone < 0.35 ? (0.025 + rng() * 0.020) : (0.032 + rng() * 0.022);
      const baseH = slabTone < 0.30 ? (198 + rng() * 18) : (slabTone < 0.72 ? (218 + rng() * 25) : (84 + rng() * 28));
      const strataAngle = (rng() - 0.5) * 0.55;
      const cosA = Math.cos(strataAngle);
      const sinA = Math.sin(strataAngle);
      const seedOff = rng() * 10;

      const minX = Math.max(0, Math.floor(sl.x0));
      const maxX = Math.min(size - 1, Math.ceil(sl.x0 + sl.w));
      const minY = Math.max(0, Math.floor(sl.y0));
      const maxY = Math.min(size - 1, Math.ceil(sl.y0 + sl.h));

      for (let yy = minY; yy <= maxY; yy++) {
        const v = yy * inv;
        const row = yy * size;
        for (let xx = minX; xx <= maxX; xx++) {
          const u = xx * inv;
          const edgeWarp = (n2(u * 6 + seedOff, v * 6) - 0.5) * 7.5;
          const distLeft = (xx - sl.x0) + edgeWarp;
          const distRight = (sl.x0 + sl.w - xx) - edgeWarp;
          const distTop = (yy - sl.y0) + edgeWarp * 0.8;
          const distBot = (sl.y0 + sl.h - yy) - edgeWarp * 0.8;
          const minEdge = Math.min(distLeft, distRight, distTop, distBot);
          if (minEdge <= 0) continue;

          if (minEdge < 12.0) {
            const cxDist = distLeft < distRight ? distLeft : distRight;
            const cyDist = distTop < distBot ? distTop : distBot;
            if (cxDist < 12.0 && cyDist < 12.0) {
              const dxC = 12.0 - cxDist;
              const dyC = 12.0 - cyDist;
              if (dxC * dxC + dyC * dyC > 144.0) continue;
            }
          }

          const bevel = minEdge < 13.0 ? minEdge / 13.0 : 1.0;
          const ru = u * cosA - v * sinA;
          const rv = u * sinA + v * cosA;
          const strata = n1(ru * 2.2 + seedOff, rv * 7.5);
          const fine = n3(u * 4.5, v * 4.5);
          const chip = (minEdge < 9 && fine < 0.28) ? -0.07 : 0;
          const wearTrack = wearTrackLut[xx];

          let L = baseL + (strata - 0.5) * 0.11 + (fine - 0.5) * 0.05 + chip;
          L += (bevel < 0.45 ? -0.08 * (1 - bevel / 0.45) : 0.025 * wearTrack);
          if (L < 0.24) L = 0.24; else if (L > 0.66) L = 0.66;

          const idx = row + xx;
          writeOklchPixel(sData, idx << 2, L, baseC * (1 - wearTrack * 0.15), baseH + (strata - 0.5) * 10);

          hBuf[idx] = 0.28 + bevel * 0.54 + strata * 0.10 + fine * 0.06 + chip * 0.5;
          const trackRough = 0.27 + fine * 0.09;
          const marginRough = 0.63 + (1 - strata) * 0.15;
          rBuf[idx] = trackRough * wearTrack + marginRough * (1 - wearTrack) + (1 - bevel) * 0.18;
        }
      }
    }
    ctx.putImageData(stoneImg, 0, 0);

    return finalizePbrSet(c, hBuf, rBuf, size, repX || 1, repY || 1);
  }

  // 4. Anisotropic Stream Water Ripple Texture (1024x1024, domain-warped longitudinal flow)
  function createWaterRippleTextures(size, repX, repY) {
    size = size || 1024;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const nWarp1 = makeNoise2D(1001, 16);
    const nFlow1 = makeNoise2D(1003, 32);
    const nFlow2 = makeNoise2D(1004, 64);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;

    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const wx = (nWarp1(u * 2.0, v) - 0.5) * 0.13;
        const wy = (nWarp1(u * 3.0 + 0.37, v + 0.19) - 0.5) * 0.16;

        const s1 = nFlow1((u + wx) * 4.0, (v + wy));
        const s2 = nFlow2((u + wx * 1.4) * 7.0, (v + wy * 1.2) * 2.0);

        const idxU = ((((u + wx) * 14.0 + s1 * 1.6) * TRIG_STEPS) | 0) & TRIG_MASK;
        const idxV = ((((v + wy) * 3.5 + s2 * 1.3) * TRIG_STEPS) | 0) & TRIG_MASK;
        const ribbon = 0.5 + 0.5 * SIN_LUT[idxU] * (0.65 + 0.35 * SIN_LUT[idxV]);

        const flowVal = s1 * 0.48 + s2 * 0.32 + ribbon * 0.20;
        const ridge = 1.0 - Math.abs(flowVal - 0.54) * 3.4;
        let foam = 0;
        if (ridge > 0.72) {
          const rf = (ridge - 0.72) * 3.571;
          foam = rf * rf;
        }

        const baseL = 0.34 + flowVal * 0.21;
        const L = baseL * (1 - foam) + 0.92 * foam;
        const C = (0.092 + (1 - flowVal) * 0.032) * (1 - foam * 0.82);
        const H = 198 + flowVal * 18;

        const i = row + x;
        writeOklchPixel(data, i << 2, L, C, H);
        hBuf[i] = 0.32 + flowVal * 0.46 + ribbon * 0.16 + foam * 0.12;
        rBuf[i] = 0.03 + (1 - flowVal) * 0.07 + foam * 0.26;
      }
    }
    ctx.putImageData(img, 0, 0);

    return finalizePbrSet(c, hBuf, rBuf, size, repX || 2, repY || 5);
  }

  // 5. Riverside Wild Grass, Deep Moss & Humus Soil Texture (1024x1024, 1800 blade strokes)
  function createGrassMossTextures(size, repX, repY) {
    size = size || 1024;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const nPatch = makeNoise2D(901, 16);
    const nMoss = makeNoise2D(902, 32);
    const nDetail = makeNoise2D(903, 64);
    const rng = makeRng(904);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const p = nPatch(u, v);
        const m = nMoss(u * 2, v * 2);
        const d = nDetail(u * 3, v * 3);
        const i = row + x;

        let L, C, H, hVal, rVal;
        if (p < 0.26) {
          L = 0.18 + d * 0.08;
          C = 0.048 + d * 0.015;
          H = 62 + m * 12;
          hVal = 0.16 + d * 0.22;
          rVal = 0.86;
        } else if (m < 0.44) {
          L = 0.30 + d * 0.10;
          C = 0.105 + d * 0.025;
          H = 142 + (m - 0.2) * 18;
          hVal = 0.32 + d * 0.30;
          rVal = 0.78;
        } else if (p > 0.76) {
          L = 0.48 + d * 0.10;
          C = 0.095 + d * 0.02;
          H = 88 + (d - 0.5) * 16;
          hVal = 0.42 + d * 0.35;
          rVal = 0.74;
        } else {
          L = 0.46 + (p - 0.3) * 0.22 + (d - 0.5) * 0.08;
          C = 0.145 + d * 0.03;
          H = 126 + (m - 0.5) * 18;
          hVal = 0.38 + d * 0.38;
          rVal = 0.70;
        }
        writeOklchPixel(data, i << 2, L, C, H);
        hBuf[i] = hVal;
        rBuf[i] = rVal;
      }
    }
    ctx.putImageData(img, 0, 0);

    for (let k = 0; k < 1800; k++) {
      const gx = rng() * size;
      const gy = rng() * size;
      const len = 8 + rng() * 16;
      const ang = -Math.PI * 0.5 + (rng() - 0.5) * 1.15;
      const isDry = rng() < 0.18;
      const lum = isDry ? (0.52 + rng() * 0.14) : (0.36 + rng() * 0.28);
      const chr = isDry ? 0.10 : (0.12 + rng() * 0.05);
      const hue = isDry ? (84 + rng() * 16) : (124 + rng() * 24);
      ctx.strokeStyle = oklchCss(lum, chr, hue, 0.78);
      ctx.lineWidth = 1.2 + rng() * 1.4;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      const mx = gx + Math.cos(ang) * len * 0.55;
      const my = gy + Math.sin(ang) * len * 0.55;
      ctx.quadraticCurveTo(mx, my, gx + Math.cos(ang + 0.22) * len, gy + Math.sin(ang + 0.22) * len);
      ctx.stroke();
    }

    return finalizePbrSet(c, hBuf, rBuf, size, repX || 4, repY || 6);
  }

  // 6. Craftsman Weathered Solid Timber Plank Workbench Texture (1024x1024)
  function createWeatheredPlankTextures(size) {
    size = size || 1024;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const nGrain = makeNoise2D(1301, 16);
    const nFiber = makeNoise2D(1302, 64);
    const rng = makeRng(1303);

    const seams = [0.335, 0.675];
    const knots = [
      { u: 0.21, v: 0.18, r: 0.042 },
      { u: 0.78, v: 0.51, r: 0.036 },
      { u: 0.34, v: 0.83, r: 0.045 },
      { u: 0.64, v: 0.22, r: 0.030 }
    ];

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;

    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      const plankIdx = v < seams[0] ? 0 : (v < seams[1] ? 1 : 2);
      const seamDist = Math.min(Math.abs(v - seams[0]), Math.abs(v - seams[1]));
      const dvWork = (v - 0.50) * 0.95;

      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const i = row + x;

        if (seamDist < 0.0045) {
          const groove = seamDist / 0.0045;
          writeOklchPixel(data, i << 2, 0.12 + groove * 0.10, 0.04, 56);
          hBuf[i] = 0.04 + groove * 0.16;
          rBuf[i] = 0.92;
          continue;
        }

        let knotPull = 0;
        let knotDark = 0;
        for (let k = 0; k < 4; k++) {
          const kn = knots[k];
          const du = (u - kn.u) * 2.2;
          const dv = v - kn.v;
          const d2 = du * du + dv * dv;
          const r3 = kn.r * 3.0;
          if (d2 < r3 * r3) {
            const dist = Math.sqrt(d2);
            knotPull += (1 - dist / r3) * 0.45;
            if (dist < kn.r) {
              const kd = 1 - dist / kn.r;
              if (kd > knotDark) knotDark = kd;
            }
          }
        }

        const warp = nGrain(u * 1.4 + plankIdx * 0.37, v * 2.2) * 0.24 + knotPull;
        const ringIdx = ((((v * 18 + plankIdx * 3.1) + warp * 14) * TRIG_STEPS) | 0) & TRIG_MASK;
        const ring = 0.5 + 0.5 * SIN_LUT[ringIdx];
        const fiber = nFiber(u * 12, v * 3);

        const duWork = (u - 0.50) * 1.25;
        const wd2 = (duWork * duWork + dvWork * dvWork) / (0.48 * 0.48);
        const wetWorkZone = wd2 < 1 ? (1 - wd2) : 0;

        const boardBias = (plankIdx - 1) * 0.025;
        let L = 0.42 + boardBias + (ring - 0.5) * 0.11 + (fiber - 0.5) * 0.05 - wetWorkZone * 0.07 - knotDark * 0.18;
        if (L < 0.14) L = 0.14; else if (L > 0.62) L = 0.62;
        const C = 0.082 + ring * 0.026 + wetWorkZone * 0.015;
        const H = 62 + plankIdx * 3 - wetWorkZone * 4;

        writeOklchPixel(data, i << 2, L, C, H);
        hBuf[i] = 0.36 + ring * 0.32 + fiber * 0.18 - knotDark * 0.14;
        rBuf[i] = 0.34 * wetWorkZone + (0.76 + (1 - ring) * 0.08) * (1 - wetWorkZone);
      }
    }
    ctx.putImageData(img, 0, 0);

    for (let d = 0; d < 120; d++) {
      const ang = rng() * Math.PI * 2;
      const rad = (0.16 + rng() * 0.18) * size;
      const px = size * 0.5 + Math.cos(ang) * rad;
      const py = size * 0.5 + Math.sin(ang) * rad * 0.85;
      const mHue = [28, 224, 78][d % 3];
      ctx.fillStyle = oklchCss(0.58, 0.11, mHue, 0.14);
      ctx.beginPath();
      ctx.arc(px, py, 3 + rng() * 8, 0, Math.PI * 2);
      ctx.fill();
    }

    return finalizePbrSet(c, hBuf, rBuf, size, 1, 1);
  }

  // 7. Coarse & Fine Finishing Whetstone Textures (512x512)
  function createWhetstoneTextures(variant, size) {
    size = size || 512;
    const isFine = variant === 'fine';
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(isFine ? 1601 : 1611, 32);
    const n2 = makeNoise2D(isFine ? 1602 : 1612, 128);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      const vMask = Math.max(0, 1 - Math.abs(v - 0.5) * 2.3);
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const m1 = n1(u * 2, v * 2);
        const grit = n2(u * 6, v * 6);
        const i = row + x;
        if (isFine) {
          const strokeMask = Math.max(0, 1 - Math.abs(u - 0.5 - (m1 - 0.5) * 0.18) * 3.4) * vMask;
          const slurry = strokeMask * (0.45 + 0.55 * SIN_LUT[(((v * 7 + m1 * 2) * TRIG_STEPS) | 0) & TRIG_MASK]);
          const L = (0.68 + (m1 - 0.5) * 0.08 + (grit - 0.5) * 0.03) * (1 - slurry * 0.34) + 0.42 * slurry * 0.34;
          const C = 0.09 * (1 - slurry * 0.5) + 0.16 * (slurry * 0.5);
          const H = 82 * (1 - slurry * 0.65) + 28 * (slurry * 0.65);
          writeOklchPixel(data, i << 2, L, C, H);
          hBuf[i] = 0.46 + grit * 0.14 - slurry * 0.05;
          rBuf[i] = 0.30 + (1 - slurry) * 0.08;
        } else {
          const L = 0.44 + (m1 - 0.5) * 0.09 + (grit - 0.5) * 0.09;
          writeOklchPixel(data, i << 2, L, 0.030, 220 + (m1 - 0.5) * 12);
          hBuf[i] = 0.30 + grit * 0.52;
          rBuf[i] = 0.84 + (1 - grit) * 0.10;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    return finalizePbrSet(c, hBuf, rBuf, size, 1, 1);
  }

  // 8. Glazed Indigo-Celadon Ceramic Water Pot Texture (512x512)
  function createCeramicWaterPotTextures(size) {
    size = size || 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(1631, 16);
    const n2 = makeNoise2D(1632, 64);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      const wheelRing = 0.5 + 0.5 * SIN_LUT[((v * 34 * TRIG_STEPS) | 0) & TRIG_MASK];
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const drip = n1(u * 3, v * 1.2);
        const crackle = n2(u * 5, v * 5);
        const glazePool = Math.max(0, 1 - Math.abs(v - 0.32 - drip * 0.18) * 2.4);
        const L = 0.25 + glazePool * 0.12 + (crackle - 0.5) * 0.05 + wheelRing * 0.02;
        const C = 0.085 + glazePool * 0.030;
        const H = 205 - glazePool * 12;
        const i = row + x;
        writeOklchPixel(data, i << 2, L, C, H);
        hBuf[i] = 0.44 + wheelRing * 0.18 + crackle * 0.12;
        rBuf[i] = 0.11 + (1 - glazePool) * 0.07;
      }
    }
    ctx.putImageData(img, 0, 0);
    return finalizePbrSet(c, hBuf, rBuf, size, 1, 1);
  }

  // 9. Mineral Stone Textures (512x512: jasper, chert, translucent amber, jade, bumper, basalt)
  function createMineralStoneTextures(variant, size) {
    size = size || 512;
    const presets = {
      jasper: { L: 0.48, C: 0.172, H: 28, veinL: 0.84, veinC: 0.035, veinH: 64, seed: 711 },
      chert:  { L: 0.44, C: 0.112, H: 226, veinL: 0.20, veinC: 0.055, veinH: 238, seed: 722 },
      amber:  { L: 0.64, C: 0.168, H: 74, veinL: 0.84, veinC: 0.135, veinH: 88, seed: 733 },
      jade:   { L: 0.56, C: 0.152, H: 160, veinL: 0.78, veinC: 0.095, veinH: 152, seed: 744 },
      bumper: { L: 0.44, C: 0.042, H: 208, veinL: 0.62, veinC: 0.030, veinH: 196, seed: 755 },
      basalt: { L: 0.24, C: 0.028, H: 218, veinL: 0.36, veinC: 0.038, veinH: 146, seed: 766 }
    };
    const p = presets[variant] || presets.jasper;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(p.seed, 16);
    const n2 = makeNoise2D(p.seed + 17, 64);
    const rng = makeRng(p.seed + 41);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const micro = n2(u * 3, v * 3);
        const swirl = n1(u * 1.4 + micro * 0.22, v * 2.0);
        const band = 0.5 + 0.5 * SIN_LUT[(((v * 5.0 + swirl * 3.2) * TRIG_STEPS) | 0) & TRIG_MASK];
        const d = 1 - Math.abs(swirl - 0.5) * 2;
        const d2 = d > 0 ? d * d : 0;
        const vein = d2 * d2 * d2;

        let L, C, H;
        if (variant === 'amber') {
          const omb = 1 - band;
          const core = omb * Math.sqrt(omb);
          L = 0.78 * (1 - core) + 0.36 * core + vein * 0.14;
          C = 0.145 * (1 - core) + 0.185 * core;
          H = 84 * (1 - core) + 60 * core;
        } else if (variant === 'chert') {
          L = 0.32 + band * 0.26 + (micro - 0.5) * 0.10 - vein * 0.14;
          C = p.C * (0.82 + band * 0.32);
          H = p.H + (band - 0.5) * 18;
        } else if (variant === 'jasper') {
          L = (0.34 + band * 0.26 + (micro - 0.5) * 0.08) * (1 - vein * 0.75) + p.veinL * (vein * 0.75);
          C = p.C * (1 - vein * 0.78) + p.veinC * (vein * 0.78);
          H = p.H + (band - 0.5) * 10;
        } else {
          L = p.L + (swirl - 0.5) * 0.16 + (micro - 0.5) * 0.07 + vein * (p.veinL - p.L) * 0.5;
          C = p.C * (0.85 + micro * 0.3);
          H = p.H + (micro - 0.5) * 14 + vein * (p.veinH - p.H) * 0.4;
        }

        if (L < 0.14) L = 0.14; else if (L > 0.88) L = 0.88;
        const i = row + x;
        writeOklchPixel(data, i << 2, L, C, H);
        hBuf[i] = 0.38 + micro * 0.36 + vein * 0.18;
        rBuf[i] = 0.48 - vein * 0.18 + (1 - micro) * 0.20;
      }
    }
    ctx.putImageData(img, 0, 0);

    ctx.strokeStyle = oklchCss(p.veinL, p.veinC, p.veinH, variant === 'chert' ? 0.55 : 0.42);
    for (let k = 0; k < 28; k++) {
      let sx = rng() * size;
      let sy = rng() * size;
      ctx.lineWidth = 0.9 + rng() * 1.6;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      for (let s = 0; s < 4; s++) {
        sx += (rng() - 0.5) * 55;
        sy += (rng() - 0.5) * 55;
        ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    return finalizePbrSet(c, hBuf, rBuf, size, 1, 1);
  }

  // 10. Dedicated Acorn Cupule Diamond-Scale Relief Texture (512x512)
  function createAcornCapTextures(size) {
    size = size || 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(1701, 32);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    const freqU = 18.0;
    const freqV = 10.0;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      const vf = v * freqV;
      const overlap = 1 - (vf - Math.floor(vf)) * 0.25;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const uf = u * freqU;
        const d1 = Math.abs(SIN_LUT[(((uf + vf) * 0.5 * TRIG_STEPS) | 0) & TRIG_MASK]);
        const d2 = Math.abs(SIN_LUT[(((uf - vf) * 0.5 * TRIG_STEPS) | 0) & TRIG_MASK]);
        const diamond = Math.sqrt(d1 * d2);
        const grain = n1(u * 3, v * 3);

        const L = 0.16 + diamond * overlap * 0.28 + (grain - 0.5) * 0.05;
        const C = 0.065 + diamond * 0.038;
        const H = 48 + (grain - 0.5) * 10;

        const i = row + x;
        writeOklchPixel(data, i << 2, L, C, H);
        hBuf[i] = 0.10 + diamond * overlap * 0.82 + grain * 0.08;
        rBuf[i] = 0.72 + (1 - diamond) * 0.20;
      }
    }
    ctx.putImageData(img, 0, 0);
    return finalizePbrSet(c, hBuf, rBuf, size, 1, 1);
  }

  // 11. Turned & Carved Wood Grain Textures (512x512)
  function createWoodGrainTextures(tone, size) {
    size = size || 512;
    const tones = {
      warmOak:       { L: 0.56, C: 0.110, H: 64, seed: 801 },
      pinNeutral:    { L: 0.86, C: 0.032, H: 78, seed: 810 },
      pinGrainAlt:   { L: 0.84, C: 0.038, H: 72, seed: 818 },
      darkBark:      { L: 0.26, C: 0.058, H: 54, seed: 804 },
      charredTimber: { L: 0.19, C: 0.038, H: 52, seed: 809 },
      collarNeutral: { L: 0.84, C: 0.025, H: 75, seed: 808 }
    };
    const t = tones[tone] || tones.warmOak;
    const isBark = tone === 'darkBark' || tone === 'charredTimber';
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(t.seed, 16);
    const n2 = makeNoise2D(t.seed + 19, 64);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const i = row + x;
        if (isBark) {
          const fAng = ((((u * 14 + n1(u * 2, v * 3) * 1.4) * 0.5) * TRIG_STEPS) | 0) & TRIG_MASK;
          const plate = Math.sqrt(Math.abs(SIN_LUT[fAng]));
          const detail = n2(u * 5, v * 4);
          const L = Math.max(0.10, t.L * (0.45 + plate * 0.78) + (detail - 0.5) * 0.05);
          writeOklchPixel(data, i << 2, L, t.C * (0.7 + plate * 0.4), t.H + (detail - 0.5) * 10);
          hBuf[i] = 0.10 + plate * 0.74 + detail * 0.14;
          rBuf[i] = 0.78 + (1 - plate) * 0.18;
        } else {
          const warp = n1(u * 1.5, v * 0.7) * 0.20;
          const rAng = (((u * 14 + warp * 16) * TRIG_STEPS) | 0) & TRIG_MASK;
          const ring = 0.5 + 0.5 * SIN_LUT[rAng];
          const fiber = n2(u * 6, v * 1.8);
          writeOklchPixel(
            data,
            i << 2,
            t.L + (ring - 0.5) * 0.11 + (fiber - 0.5) * 0.05,
            t.C * (0.88 + ring * 0.24),
            t.H
          );
          hBuf[i] = 0.40 + ring * 0.30 + fiber * 0.16;
          rBuf[i] = 0.28 + (1 - ring) * 0.14;
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    return finalizePbrSet(c, hBuf, rBuf, size, 1, 1);
  }

  // 12. Moist Amphibian Frog Skin Texture (512x512)
  function createFrogSkinTextures(size) {
    size = size || 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const nBlotch = makeNoise2D(1511, 16);
    const nPore = makeNoise2D(1512, 64);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const b = nBlotch(u * 2.2, v * 2.2);
        const pore = nPore(u * 5, v * 5);
        const isSpot = b < 0.34 ? (0.34 - b) / 0.34 : 0;
        const L = Math.max(0.20, (0.48 + (b - 0.5) * 0.14 + (pore - 0.5) * 0.04) * (1 - isSpot * 0.48));
        const i = row + x;
        writeOklchPixel(data, i << 2, L, 0.155 * (1 - isSpot * 0.35), 138 - isSpot * 18);
        hBuf[i] = 0.44 + pore * 0.28 + isSpot * 0.12;
        rBuf[i] = 0.13 + (1 - pore) * 0.08;
      }
    }
    ctx.putImageData(img, 0, 0);
    return finalizePbrSet(c, hBuf, rBuf, size, 1, 1);
  }

  // 13. Layered Bird Plumage Feather Texture (512x512)
  function createBirdFeatherTextures(variant, size) {
    size = size || 512;
    const isBreast = variant === 'breast';
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(isBreast ? 1525 : 1521, 32);

    const baseL = isBreast ? 0.64 : 0.48;
    const baseC = isBreast ? 0.152 : 0.142;
    const baseH = isBreast ? 52 : 238;

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      const vf = v * 14;
      const rowIdx = vf | 0;
      const rowFrac = vf - rowIdx;
      const stagger = (rowIdx & 1) * 0.5;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const uf = u * 16 + stagger;
        const colFrac = (uf - (uf | 0)) - 0.5;
        const bAng = (((Math.abs(colFrac) * 14 - rowFrac * 6) * TRIG_STEPS) | 0) & TRIG_MASK;
        const barb = 0.5 + 0.5 * SIN_LUT[bAng];
        const scallop = Math.max(0, 1 - (colFrac * colFrac * 2.4 + rowFrac * 0.55));
        const m = n1(u * 2, v * 2);

        let L = baseL + (scallop - 0.5) * 0.15 + (barb - 0.5) * 0.05 + (m - 0.5) * 0.05;
        if (L < 0.24) L = 0.24; else if (L > 0.82) L = 0.82;
        const i = row + x;
        writeOklchPixel(data, i << 2, L, baseC, baseH + (m - 0.5) * 10);
        hBuf[i] = 0.25 + scallop * 0.52 + barb * 0.20;
        rBuf[i] = 0.80 + (1 - barb) * 0.12;
      }
    }
    ctx.putImageData(img, 0, 0);
    return finalizePbrSet(c, hBuf, rBuf, size, 1, 1);
  }

  // 14. Botanical Leaf & Foliage Venation Texture (512x512)
  function createFoliageLeafTextures(size) {
    size = size || 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(1541, 16);
    const n2 = makeNoise2D(1542, 64);

    const midribLut = new Float32Array(size);
    const inv = 1 / size;
    for (let x = 0; x < size; x++) {
      midribLut[x] = Math.exp(-Math.abs(x * inv - 0.5) * 26);
    }

    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const midrib = midribLut[x];
        const vAng = (((v * 14 - Math.abs(u - 0.5) * 9) * TRIG_STEPS) | 0) & TRIG_MASK;
        const lateralVein = 0.5 + 0.5 * SIN_LUT[vAng];
        const cell = n1(u * 3, v * 3) * 0.6 + n2(u * 6, v * 6) * 0.4;
        const L = 0.40 + cell * 0.16 + midrib * 0.10 + lateralVein * 0.03;
        const i = row + x;
        writeOklchPixel(data, i << 2, L, 0.135 + cell * 0.03, 136 + (cell - 0.5) * 16);
        hBuf[i] = 0.35 + midrib * 0.35 + lateralVein * 0.18 + cell * 0.12;
        rBuf[i] = 0.48 + (1 - cell) * 0.22;
      }
    }
    ctx.putImageData(img, 0, 0);
    return finalizePbrSet(c, hBuf, rBuf, size, 1, 1);
  }

  // 15. Woven Linen Cloth Texture (512x512)
  function createWovenClothTextures(size) {
    size = size || 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(1101, 16);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const weft = 0.5 + 0.5 * Math.sin((y / 6) * Math.PI * 2);
      const yCell = (y / 6) | 0;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const warp = 0.5 + 0.5 * SIN_LUT[(((x / 6) * TRIG_STEPS) | 0) & TRIG_MASK];
        const over = (((x / 6) | 0) + yCell) % 2 === 0 ? warp : weft;
        const mott = n1(x * inv, y * inv);
        const i = row + x;
        writeOklchPixel(data, i << 2, 0.68 + (over - 0.5) * 0.14 + (mott - 0.5) * 0.06, 0.052, 80);
        hBuf[i] = 0.28 + over * 0.58;
        rBuf[i] = 0.84 + (1 - over) * 0.12;
      }
    }
    ctx.putImageData(img, 0, 0);
    return finalizePbrSet(c, hBuf, rBuf, size, 2, 2);
  }

  // 16. Forged Hammered Bronze Metal Texture (512x512)
  function createBrushedMetalTextures(size) {
    size = size || 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(1201, 32);
    const n2 = makeNoise2D(1202, 64);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const brush = n2(u * 0.5, v * 8);
        const hammer = n1(u * 2.5, v * 2.5);
        const i = row + x;
        writeOklchPixel(data, i << 2, 0.58 + (brush - 0.5) * 0.12 + (hammer - 0.5) * 0.10, 0.088, 72);
        hBuf[i] = 0.40 + hammer * 0.38 + brush * 0.14;
        rBuf[i] = 0.22 + (1 - brush) * 0.18;
      }
    }
    ctx.putImageData(img, 0, 0);
    return finalizePbrSet(c, hBuf, rBuf, size, 2, 1);
  }

  // 17. Craft Accent & Multi-Strata Powder Mound Textures (512x512)
  function createCraftClayTextures(hue, lum, chr, seed, size) {
    size = size || 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(seed, 16);
    const n2 = makeNoise2D(seed + 9, 64);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const d = n1(u * 2, v * 2) * 0.6 + n2(u * 3, v * 3) * 0.4;
        const i = row + x;
        writeOklchPixel(data, i << 2, lum + (d - 0.5) * 0.09, chr, hue + (d - 0.5) * 8);
        hBuf[i] = 0.42 + d * 0.34;
        rBuf[i] = 0.42 + (1 - d) * 0.22;
      }
    }
    ctx.putImageData(img, 0, 0);
    return finalizePbrSet(c, hBuf, rBuf, size, 1, 1);
  }

  function createPowderStrataTextures(size) {
    size = size || 512;
    const pbr = createCraftClayTextures(64, 0.56, 0.085, 1401, size);
    pbr.addPowderRing = function (rgbHex, radiusNorm) {
      const ctx = pbr.colorCanvas.getContext('2d');
      const cx = size * 0.5;
      const cy = size * 0.5;
      const rOuter = Math.max(18, Math.min(size * 0.49, radiusNorm * size * 0.48));
      const r = (rgbHex >> 16) & 255;
      const g = (rgbHex >> 8) & 255;
      const b = rgbHex & 255;
      const grad = ctx.createRadialGradient(cx, cy, rOuter * 0.14, cx, cy, rOuter);
      grad.addColorStop(0, `rgba(${r},${g},${b},0.50)`);
      grad.addColorStop(0.72, `rgba(${r},${g},${b},0.36)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0.0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
      ctx.fill();
      pbr.map.needsUpdate = true;
    };
    return pbr;
  }

  // 18. White Water Foam Wake & Waterfall Streamline Ribbon Texture (256x256 with alpha)
  function createFoamWakeTexture(size) {
    size = size || 256;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const n1 = makeNoise2D(1801, 16);
    const n2 = makeNoise2D(1802, 32);
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;

    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      const spread = 0.08 + v * 0.40;
      const fadeV = Math.sin(Math.min(1, v * 1.15) * Math.PI) * (1 - v * 0.45);
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const dx = Math.abs(u - 0.5);
        const armDiff = (dx - spread) / 0.065;
        const vArm = armDiff * armDiff < 4 ? Math.exp(-armDiff * armDiff) : 0;
        const inner = dx < spread ? (0.45 * (1 - dx / (spread + 0.01))) : 0;
        const sAng = (((u * 26 + n1(u * 3, v * 2) * 3) * TRIG_STEPS) | 0) & TRIG_MASK;
        const streak = 0.5 + 0.5 * SIN_LUT[sAng];
        const turb = n2(u * 4, v * 3);
        const alpha = Math.max(0, Math.min(1, (vArm * 0.85 + inner * streak) * fadeV * (0.65 + turb * 0.55)));
        const idx = (row + x) << 2;
        data[idx] = 236;
        data[idx + 1] = 247;
        data[idx + 2] = 252;
        data[idx + 3] = (alpha * 235) | 0;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // 19. Two-Stage Concentrated Contact Shadow Decal Texture (256x256, core alpha 0.86)
  function createContactShadowTexture(size) {
    size = size || 256;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const cx = size * 0.5;
    const grad = ctx.createRadialGradient(cx, cx, size * 0.02, cx, cx, size * 0.49);
    grad.addColorStop(0.00, 'rgba(10, 14, 12, 0.86)');
    grad.addColorStop(0.22, 'rgba(10, 14, 12, 0.84)');
    grad.addColorStop(0.48, 'rgba(12, 18, 15, 0.42)');
    grad.addColorStop(0.76, 'rgba(14, 22, 18, 0.12)');
    grad.addColorStop(1.00, 'rgba(14, 22, 18, 0.00)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  // 20. 2D Morning Gorge Sky, Sun Glow & Cumulus/Cirrus Cloud Dome (1024x512)
  function createSkyGradientTexture() {
    const w = 1024;
    const h = 512;
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    const nCloud1 = makeNoise2D(1901, 16);
    const nCloud2 = makeNoise2D(1902, 32);
    const nCloud3 = makeNoise2D(1903, 64);

    const img = ctx.createImageData(w, h);
    const data = img.data;

    // On SphereGeometry, v=0 is zenith (+Y), v=0.50 (y=256) is horizon (Y=0)
    // Visible sky above mountain ridges spans v = 0.40..0.498 (0.4..18 deg elevation)
    const sunU = 0.074;
    const sunV = 0.36;

    const du2Lut = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      let du = Math.abs(x / w - sunU);
      if (du > 0.5) du = 1.0 - du;
      du2Lut[x] = (du * 1.5) * (du * 1.5);
    }

    for (let y = 0; y < h; y++) {
      const v = y / h;
      const row = y * w;

      let baseSkyL, baseSkyC, baseSkyH;
      if (v <= 0.50) {
        const t = v * 2.0;
        baseSkyL = 0.48 + t * 0.35;
        baseSkyC = 0.135 * (1 - t * 0.58);
        baseSkyH = 242 - t * 28;
      } else {
        const t = Math.min(1, (v - 0.50) * 4.0);
        baseSkyL = 0.83 - t * 0.22;
        baseSkyC = 0.056;
        baseSkyH = 214 - t * 35;
      }

      const dv2 = (v - sunV) * (v - sunV);
      const inCloudBand = (v > 0.22 && v < 0.498);
      const bandEnv = inCloudBand ? Math.sin(((v - 0.22) / 0.278) * Math.PI) : 0;

      for (let x = 0; x < w; x++) {
        const u = x / w;
        let skyL = baseSkyL;
        let skyC = baseSkyC;
        let skyH = baseSkyH;

        const d2 = du2Lut[x] + dv2;
        if (d2 < 0.35) {
          const sunGlow = 0.26 / (1 + d2 * 24) + 0.20 / (1 + d2 * 140);
          skyL = Math.min(0.96, skyL + sunGlow * 0.40);
          const warmMix = Math.min(0.76, sunGlow * 1.35);
          skyH = skyH * (1 - warmMix) + 86 * warmMix;
        }

        if (inCloudBand) {
          const cu = u * 4.0;
          const cv = v * 12.0;
          const fbm =
            nCloud1(cu, cv) * 0.52 +
            nCloud2(cu * 2.0 + 0.13, cv * 2.0) * 0.31 +
            nCloud3(cu * 4.0, cv * 4.0) * 0.17;

          const density = (fbm - 0.46) * 2.95 * bandEnv;
          if (density > 0.02) {
            const cloudAlpha = Math.min(0.92, Math.sqrt(density) * 0.90);
            const fbmAbove = nCloud1(cu, cv - 0.14) * 0.65 + nCloud2(cu * 2.0 + 0.13, cv * 2.0 - 0.28) * 0.35;
            const topLight = Math.max(0, Math.min(1, 0.54 + (fbm - fbmAbove) * 2.8 + (0.49 - v) * 0.7));
            const cL = 0.71 + topLight * 0.24; // shaded base 0.71 .. sunlit top 0.95
            const cC = 0.038 * (1 - topLight) + 0.024 * topLight;
            const cH = 226 * (1 - topLight) + 88 * topLight;

            skyL = skyL * (1 - cloudAlpha) + cL * cloudAlpha;
            skyC = skyC * (1 - cloudAlpha) + cC * cloudAlpha;
            skyH = skyH * (1 - cloudAlpha) + cH * cloudAlpha;
          }
        }

        writeOklchPixel(data, (row + x) << 2, skyL, skyC, skyH);
      }
    }

    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  function buildRoomEnvironmentScene() {
    const scene = new THREE.Scene();
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const roomMat = new THREE.MeshStandardMaterial({
      color: oklchHex(0.32, 0.04, 215),
      metalness: 0.0,
      roughness: 0.85,
      side: THREE.BackSide
    });
    const room = new THREE.Mesh(boxGeo, roomMat);
    room.scale.set(30, 24, 30);
    scene.add(room);

    const panels = [
      { pos: [0, 11.2, 0], scale: [15, 0.4, 15], col: oklchHex(0.97, 0.04, 88), int: 5.2 },
      { pos: [-13.5, 5.8, 4.5], scale: [0.4, 8, 11], col: oklchHex(0.96, 0.06, 82), int: 4.0 },
      { pos: [0, 4.2, -14], scale: [14, 7, 0.4], col: oklchHex(0.90, 0.08, 212), int: 3.6 },
      { pos: [13.5, 4.2, -3], scale: [0.4, 6, 10], col: oklchHex(0.68, 0.08, 205), int: 1.4 },
      { pos: [0, -11.4, 0], scale: [24, 0.4, 24], col: oklchHex(0.16, 0.04, 140), int: 0.25 }
    ];
    for (let i = 0; i < panels.length; i++) {
      const p = panels[i];
      const m = new THREE.MeshBasicMaterial({ color: p.col });
      m.color.multiplyScalar(p.int);
      const mesh = new THREE.Mesh(boxGeo, m);
      mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
      mesh.scale.set(p.scale[0], p.scale[1], p.scale[2]);
      scene.add(mesh);
    }
    return scene;
  }

  function createMaterialLibrary() {
    const texSets = {
      cobbleGround: createCobbleGroundTextures(1024, 6, 6),
      wetMudBank: createWetMudBankTextures(512, 4, 6),
      grassMoss: createGrassMossTextures(1024, 4, 6),
      slateLane: createSlateLaneTextures(1024, 1, 1),
      waterRipple: createWaterRippleTextures(1024, 2, 5),
      weatheredPlank: createWeatheredPlankTextures(1024),
      whetstoneCoarse: createWhetstoneTextures('coarse', 512),
      whetstoneFine: createWhetstoneTextures('fine', 512),
      ceramicPot: createCeramicWaterPotTextures(512),
      jasperStone: createMineralStoneTextures('jasper', 512),
      chertStone: createMineralStoneTextures('chert', 512),
      amberStone: createMineralStoneTextures('amber', 512),
      jadeStone: createMineralStoneTextures('jade', 512),
      bumperStone: createMineralStoneTextures('bumper', 512),
      basaltStone: createMineralStoneTextures('basalt', 512),
      acornCap: createAcornCapTextures(512),
      warmOak: createWoodGrainTextures('warmOak', 512),
      pinNeutral: createWoodGrainTextures('pinNeutral', 512),
      pinGrainAlt: createWoodGrainTextures('pinGrainAlt', 512),
      darkBark: createWoodGrainTextures('darkBark', 512),
      charredTimber: createWoodGrainTextures('charredTimber', 512),
      collarNeutral: createWoodGrainTextures('collarNeutral', 512),
      frogSkin: createFrogSkinTextures(512),
      birdFeather: createBirdFeatherTextures('dorsal', 512),
      birdBreast: createBirdFeatherTextures('breast', 512),
      foliageLeaf: createFoliageLeafTextures(512),
      wovenCloth: createWovenClothTextures(512),
      brushedMetal: createBrushedMetalTextures(512),
      creamAccent: createCraftClayTextures(88, 0.88, 0.045, 1503, 512),
      petalCraft: createCraftClayTextures(22, 0.78, 0.14, 1504, 512),
      powderStrata: createPowderStrataTextures(512)
    };

    const aoShadowTex = createContactShadowTexture(256);
    const foamWakeTex = createFoamWakeTexture(256);
    const skyGradientTex = createSkyGradientTexture();
    const registry = [];

    function makeStdMat(name, targetDesc, texKey, opts) {
      const t = texSets[texKey];
      const mat = new THREE.MeshStandardMaterial(Object.assign({
        name: name,
        map: t.map,
        bumpMap: t.bumpMap,
        bumpScale: 0.035,
        roughnessMap: t.roughnessMap,
        roughness: 0.65,
        metalness: 0.03
      }, opts || {}));
      registry.push({
        name,
        target: targetDesc,
        texKey,
        hasMap: !!mat.map,
        hasBump: !!mat.bumpMap,
        hasRough: !!mat.roughnessMap,
        roughness: mat.roughness,
        metalness: mat.metalness
      });
      return mat;
    }

    // 5 distinct waxed wood tones & 3 collar colors for per-pin individuality on the lane (regular Mesh only!)
    const pinBodyVariants = [
      makeStdMat('mat_pin_body_birch', '木彫りピン胴体・白樺蝋引き (512)', 'pinNeutral', { color: oklchHex(0.92, 0.045, 84), roughness: 0.31, metalness: 0.02, bumpScale: 0.020, envMapIntensity: 0.95 }),
      makeStdMat('mat_pin_body_maple', '木彫りピン胴体・飴色メープル (512)', 'pinGrainAlt', { color: oklchHex(0.83, 0.088, 74), roughness: 0.32, metalness: 0.02, bumpScale: 0.022, envMapIntensity: 0.95 }),
      makeStdMat('mat_pin_body_cherry', '木彫りピン胴体・山桜材 (512)', 'pinNeutral', { color: oklchHex(0.76, 0.105, 46), roughness: 0.33, metalness: 0.02, bumpScale: 0.022, envMapIntensity: 0.92 }),
      makeStdMat('mat_pin_body_zelkova', '木彫りピン胴体・琥珀欅材 (512)', 'pinGrainAlt', { color: oklchHex(0.72, 0.115, 62), roughness: 0.34, metalness: 0.02, bumpScale: 0.024, envMapIntensity: 0.90 }),
      makeStdMat('mat_pin_body_ash', '木彫りピン胴体・タモ白木 (512)', 'pinNeutral', { color: oklchHex(0.87, 0.065, 80), roughness: 0.32, metalness: 0.02, bumpScale: 0.021, envMapIntensity: 0.94 })
    ];

    const pinCollarVariants = [
      makeStdMat('mat_pin_collar_crimson', '木彫りピン首帯・茜朱漆 (512)', 'collarNeutral', { color: oklchHex(0.56, 0.175, 27), roughness: 0.28, metalness: 0.04, bumpScale: 0.016, envMapIntensity: 1.05 }),
      makeStdMat('mat_pin_collar_gold', '木彫りピン首帯・山吹金 (512)', 'collarNeutral', { color: oklchHex(0.76, 0.150, 78), roughness: 0.30, metalness: 0.06, bumpScale: 0.016, envMapIntensity: 1.10 }),
      makeStdMat('mat_pin_collar_indigo', '木彫りピン首帯・藍緑漆 (512)', 'collarNeutral', { color: oklchHex(0.48, 0.108, 212), roughness: 0.30, metalness: 0.04, bumpScale: 0.016, envMapIntensity: 1.05 })
    ];

    const pinCapVariants = [
      makeStdMat('mat_pin_cap_oak', 'ピンのどんぐり殻斗帽子・焙煎楢 (512)', 'acornCap', { roughness: 0.78, metalness: 0.02, bumpScale: 0.055, envMapIntensity: 0.45 }),
      makeStdMat('mat_pin_cap_walnut', 'ピンのどんぐり殻斗帽子・濃胡桃 (512)', 'acornCap', { color: 0xcab8a6, roughness: 0.80, metalness: 0.02, bumpScale: 0.058, envMapIntensity: 0.42 }),
      makeStdMat('mat_pin_cap_russet', 'ピンのどんぐり殻斗帽子・赤栗色 (512)', 'acornCap', { color: 0xe6c3a5, roughness: 0.76, metalness: 0.02, bumpScale: 0.054, envMapIntensity: 0.46 })
    ];

    const materials = {
      cobbleGround: makeStdMat('mat_cobble_ground', '河床玉石・水際砂礫州一体地形 (1024x1024, 頂点カラー)', 'cobbleGround', { roughness: 0.78, metalness: 0.02, bumpScale: 0.058, vertexColors: true }),
      wetMudBank: makeStdMat('mat_wet_mud_bank', '水際浸食段差・濡れ川土カットバンク (512)', 'wetMudBank', { roughness: 0.42, metalness: 0.02, bumpScale: 0.050, vertexColors: true }),
      grassBank: makeStdMat('mat_grass_bank', '川岸の野草・深苔・腐植土段丘 (1024x1024)', 'grassMoss', { roughness: 0.82, metalness: 0.01, bumpScale: 0.048, vertexColors: true }),
      waterStream: makeStdMat('mat_water_stream', '深さ吸収グラデーション渓流水面 (1024x1024)', 'waterRipple', { roughness: 0.06, metalness: 0.10, bumpScale: 0.024, transparent: true, opacity: 0.88, vertexColors: true, envMapIntensity: 2.05 }),

      slateLane: makeStdMat('mat_slate_lane', '大判切石の石橋ボウリングレーン (1024x1024, 3ゾーン色調)', 'slateLane', { roughness: 0.44, metalness: 0.04, bumpScale: 0.042, vertexColors: true, envMapIntensity: 0.95 }),
      basaltMasonry: makeStdMat('mat_basalt_masonry', '石橋の縁石・アーチ桁・10本橋脚・台座岩脚 (512)', 'basaltStone', { roughness: 0.66, metalness: 0.03, bumpScale: 0.052, envMapIntensity: 0.65 }),
      bumperRock: makeStdMat('mat_bumper_rock', 'レーン上の濡れバンパー川岩・敷居石 (512)', 'bumperStone', { roughness: 0.26, metalness: 0.05, bumpScale: 0.045, envMapIntensity: 1.30 }),

      riverBouldersInst: makeStdMat('mat_river_boulders_inst', '護岸・上流堰の大岩群 InstancedMesh (48個)', 'basaltStone', { roughness: 0.48, metalness: 0.03, bumpScale: 0.055, envMapIntensity: 0.85 }),
      riverCobblesInst: makeStdMat('mat_river_cobbles_inst', '水際砂礫州の中礫群 InstancedMesh (320個)', 'bumperStone', { roughness: 0.34, metalness: 0.04, bumpScale: 0.035, envMapIntensity: 1.05 }),
      riverGravelInst: makeStdMat('mat_river_gravel_inst', '土手境界の細礫群 InstancedMesh (360個)', 'bumperStone', { roughness: 0.56, metalness: 0.03, bumpScale: 0.030, envMapIntensity: 0.75 }),

      grassTuftsInst: makeStdMat('mat_grass_tufts_inst', '野草束群生 InstancedMesh (420株)', 'grassMoss', { roughness: 0.72, metalness: 0.01, bumpScale: 0.028, side: THREE.DoubleSide }),
      reedClustersInst: makeStdMat('mat_reed_clusters_inst', '水辺のアシ・ガマ抽水植物群 InstancedMesh (140株)', 'foliageLeaf', { roughness: 0.62, metalness: 0.01, bumpScale: 0.026, side: THREE.DoubleSide }),
      broadleafInst: makeStdMat('mat_broadleaf_inst', '岩陰・水辺の広葉シダ・フキ群 InstancedMesh (90株)', 'foliageLeaf', { roughness: 0.52, metalness: 0.02, bumpScale: 0.032, side: THREE.DoubleSide, envMapIntensity: 0.75 }),

      treeBark: makeStdMat('mat_tree_bark', '渓谷樹木20本・右岸流木止まり木の樹皮 (512)', 'darkBark', { roughness: 0.84, metalness: 0.01, bumpScale: 0.062 }),
      treeCanopySun: makeStdMat('mat_tree_canopy_sun', '渓谷樹木の陽当たり樹冠葉塊・スイレン葉 (512)', 'foliageLeaf', { color: 0xd8f0b8, roughness: 0.58, metalness: 0.01, bumpScale: 0.032, side: THREE.DoubleSide }),
      treeCanopyShade: makeStdMat('mat_tree_canopy_shade', '渓谷樹木の陰樹冠葉塊 (512)', 'foliageLeaf', { color: 0x7aa478, roughness: 0.68, metalness: 0.01, bumpScale: 0.032 }),
      mountainNear: makeStdMat('mat_mountain_near', '上流近景の森林山稜 z=-30m', 'grassMoss', { color: oklchHex(0.46, 0.08, 146), roughness: 0.90, metalness: 0.0, bumpScale: 0.03, vertexColors: true }),
      mountainMid: makeStdMat('mat_mountain_mid', '上流中景の霞山稜 z=-45m', 'grassMoss', { color: oklchHex(0.62, 0.06, 182), roughness: 0.92, metalness: 0.0, bumpScale: 0.02, vertexColors: true }),
      mountainFar: makeStdMat('mat_mountain_far', '上流遠景の空気遠近山稜 z=-62m', 'grassMoss', { color: oklchHex(0.76, 0.045, 212), roughness: 0.95, metalness: 0.0, bumpScale: 0.01, vertexColors: true }),

      workbenchPlank: makeStdMat('mat_workbench_plank', '樹皮耳付き古材一枚板の職人作業台 (1024x1024)', 'weatheredPlank', { roughness: 0.58, metalness: 0.02, bumpScale: 0.042, envMapIntensity: 0.78 }),
      pedestalBark: makeStdMat('mat_pedestal_bark', '磨き台支柱・集積囲い丸太杭・バックストップ柱 (512)', 'darkBark', { roughness: 0.80, metalness: 0.02, bumpScale: 0.058 }),
      charredBackstop: makeStdMat('mat_charred_backstop', 'ピンデッキ背後の暗色焼杉バックストップ幕・見本台 (512)', 'charredTimber', { roughness: 0.74, metalness: 0.02, bumpScale: 0.045, envMapIntensity: 0.40 }),
      bowlOak: makeStdMat('mat_bowl_oak', '挽き物の粉受け木鉢・彫り込み原石木箱トレー・砥石台 (512)', 'warmOak', { roughness: 0.50, metalness: 0.03, bumpScale: 0.034, envMapIntensity: 0.72 }),
      linenPad: makeStdMat('mat_linen_pad', '縫い目皺入り麻布クッション・濡れ手拭い・編み縄 (512)', 'wovenCloth', { roughness: 0.88, metalness: 0.0, bumpScale: 0.044 }),
      bronzeBand: makeStdMat('mat_bronze_band', '鋲打ち鍛造真鍮リング・集積囲い箍 (512)', 'brushedMetal', { roughness: 0.24, metalness: 0.88, bumpScale: 0.026, envMapIntensity: 1.65 }),
      whetstoneCoarse: makeStdMat('mat_whetstone_coarse', '作業台右の青灰荒砥石 (512)', 'whetstoneCoarse', { roughness: 0.88, metalness: 0.01, bumpScale: 0.045 }),
      whetstoneFine: makeStdMat('mat_whetstone_fine', '赤研ぎ汁跡付きの黄土仕上砥石 (512)', 'whetstoneFine', { roughness: 0.30, metalness: 0.02, bumpScale: 0.022, envMapIntensity: 1.05 }),
      ceramicPot: makeStdMat('mat_ceramic_pot', '藍緑釉薬の水入れ陶甕 (512)', 'ceramicPot', { roughness: 0.14, metalness: 0.06, bumpScale: 0.020, envMapIntensity: 1.55 }),
      bambooTool: makeStdMat('mat_bamboo_tool', '竹柄杓・棕櫚刷毛柄 (512)', 'pinNeutral', { color: 0xd8cf9e, roughness: 0.38, metalness: 0.02, bumpScale: 0.022, envMapIntensity: 0.80 }),
      showcaseJasper: makeStdMat('mat_showcase_jasper', '右側見本台の鏡面仕上げ赤碧玉見本石 (512)', 'jasperStone', { color: 0xb23b1e, roughness: 0.05, metalness: 0.05, bumpScale: 0.004, envMapIntensity: 2.0 }),
      showcaseJade: makeStdMat('mat_showcase_jade', '右側見本台の鏡面仕上げ翡翠見本石 (512)', 'jadeStone', { roughness: 0.05, metalness: 0.06, bumpScale: 0.004, envMapIntensity: 2.0 }),

      pinBody: pinBodyVariants[1],
      pinAcornCap: pinCapVariants[0],
      pinCollar: pinCollarVariants[0],
      pinBodyVariants,
      pinCollarVariants,
      pinCapVariants,
      pinBodyInst: makeStdMat('mat_pin_body_inst', '集積囲いピンの山・胴体 InstancedMesh (140本)', 'pinNeutral', { roughness: 0.33, metalness: 0.02, bumpScale: 0.022, envMapIntensity: 0.92 }),
      pinCollarInst: makeStdMat('mat_pin_collar_inst', '集積囲いピンの山・首帯 InstancedMesh (140本)', 'collarNeutral', { roughness: 0.30, metalness: 0.04, bumpScale: 0.016, envMapIntensity: 1.0 }),
      pinAcornCapInst: makeStdMat('mat_pin_cap_inst', '集積囲いピンの山・どんぐり殻斗 InstancedMesh (140本)', 'acornCap', { roughness: 0.78, metalness: 0.02, bumpScale: 0.055, envMapIntensity: 0.45 }),

      powderMound: makeStdMat('mat_powder_mound', '受け皿に積もる多層石粉の砂山メッシュ (512)', 'powderStrata', { roughness: 0.92, metalness: 0.01, bumpScale: 0.050 }),
      powderParticlesInst: makeStdMat('mat_powder_particles_inst', '磨いてこぼれる色付き石粉粒子 InstancedMesh (1800粒)', 'powderStrata', { color: 0xffffff, roughness: 0.86, metalness: 0.02, bumpScale: 0.028 }),
      progressDry: makeStdMat('mat_progress_dry', '未達成セットの乾いた川石マーカー (512)', 'bumperStone', { roughness: 0.88, metalness: 0.02, bumpScale: 0.042, envMapIntensity: 0.22 }),
      progressWetJade: makeStdMat('mat_progress_wet_jade', '達成セットの濡れた翡翠石マーカー (512)', 'jadeStone', { roughness: 0.06, metalness: 0.06, bumpScale: 0.012, envMapIntensity: 1.90 }),
      polishHalo: makeStdMat('mat_polish_halo', '磨き段階フィードバック光輪リング Mesh (512)', 'amberStone', { roughness: 0.18, metalness: 0.05, bumpScale: 0.015, emissive: oklchHex(0.45, 0.11, 84), emissiveIntensity: 0.48 }),
      aimPebbleInst: makeStdMat('mat_aim_pebble_inst', '投球軌道ガイド小石 InstancedMesh (18個)', 'amberStone', { color: 0xffffff, roughness: 0.16, metalness: 0.05, bumpScale: 0.018, emissive: oklchHex(0.38, 0.09, 84), emissiveIntensity: 0.42 }),

      frogBody: makeStdMat('mat_frog_skin', '左岸入り江カエルの湿潤両生類皮膚 (512)', 'frogSkin', { roughness: 0.16, metalness: 0.03, bumpScale: 0.026, envMapIntensity: 1.38 }),
      frogBelly: makeStdMat('mat_frog_belly', 'カエルの淡黄緑腹面・鳴嚢・スイレン花弁 (512)', 'creamAccent', { color: 0xe8f0c8, roughness: 0.28, metalness: 0.02, bumpScale: 0.014, envMapIntensity: 0.95 }),
      birdBody: makeStdMat('mat_bird_plumage', '右岸カワセミ風小鳥の瑠璃色背面羽毛 (512)', 'birdFeather', { roughness: 0.84, metalness: 0.01, bumpScale: 0.042, envMapIntensity: 0.32 }),
      birdBreast: makeStdMat('mat_bird_breast', '小鳥の橙茶胸綿毛 (512)', 'birdBreast', { roughness: 0.86, metalness: 0.01, bumpScale: 0.038, envMapIntensity: 0.28 }),
      critterEyeBelly: makeStdMat('mat_critter_accent', '生き物の白目・頬斑・花芯細工 (512)', 'creamAccent', { roughness: 0.24, metalness: 0.04, bumpScale: 0.012 }),
      birdBeak: makeStdMat('mat_bird_beak', '小鳥の湾曲くちばし・脚爪角質 (512)', 'charredTimber', { color: 0x3b3530, roughness: 0.32, metalness: 0.05, bumpScale: 0.015, envMapIntensity: 0.85 }),

      celebrationPetalInst: makeStdMat('mat_celebration_petal_inst', 'ストライク花びら・水しぶき粒子 InstancedMesh (120個)', 'petalCraft', { color: 0xffffff, roughness: 0.28, metalness: 0.04, bumpScale: 0.018, side: THREE.DoubleSide }),
      foamWakeInst: new THREE.MeshBasicMaterial({
        name: 'mat_foam_wake_inst',
        map: foamWakeTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: THREE.DoubleSide
      }),
      waterfallSheet: new THREE.MeshBasicMaterial({
        name: 'mat_waterfall_sheet',
        map: foamWakeTex,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
        side: THREE.DoubleSide
      }),
      aoShadow: new THREE.MeshBasicMaterial({
        name: 'mat_ao_contact_shadow',
        map: aoShadowTex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        toneMapped: false
      }),
      skyDome: new THREE.MeshBasicMaterial({
        name: 'mat_sky_dome',
        map: skyGradientTex,
        side: THREE.BackSide,
        fog: false,
        toneMapped: false
      })
    };

    function createStoneInstanceMaterial(mineralType) {
      const key = mineralType === 'chert' ? 'chertStone' : (mineralType === 'amber' ? 'amberStone' : 'jasperStone');
      const t = texSets[key];
      const isAmber = mineralType === 'amber';
      return new THREE.MeshStandardMaterial({
        name: `mat_main_stone_${mineralType}`,
        map: t.map,
        bumpMap: t.bumpMap,
        bumpScale: 0.034,
        roughnessMap: t.roughnessMap,
        roughness: 0.92,
        metalness: 0.01,
        envMapIntensity: 0.15,
        emissive: isAmber ? oklchHex(0.28, 0.10, 68) : 0x000000,
        emissiveIntensity: isAmber ? 0.04 : 0.0
      });
    }

    ['jasper', 'chert', 'amber'].forEach((mType) => {
      registry.push({
        name: `mat_main_stone_${mType}`,
        target: `主役の自然石（${mType}・72x64実頂点変位＋濡れ艶・透け変化）`,
        texKey: `${mType}Stone`,
        hasMap: true,
        hasBump: true,
        hasRough: true,
        roughness: '0.92->0.05',
        metalness: '0.01->0.06'
      });
    });

    return {
      materials,
      texSets,
      registry,
      createStoneInstanceMaterial
    };
  }

  global.SPBTextures = {
    oklchToRgb,
    oklchCss,
    oklchHex,
    makeRng,
    makeNoise2D,
    buildRoomEnvironmentScene,
    createMaterialLibrary
  };
})(window);
