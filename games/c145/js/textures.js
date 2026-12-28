// ============================================================================
// js/textures.js
// OKLCH color palette (fast LUT-accelerated), RoomEnvironment for PMREM
// reflections, and runtime Canvas 2D procedural texture generators
// (map / bumpMap / roughnessMap at 1024x1024 for ground/lane & 512x512 for all).
// ============================================================================
(function (global) {
  'use strict';

  // Fast 4096-entry sRGB gamma LUT & trig LUTs so 1024x1024 / 512x512 PBR generation runs <300ms
  const GAMMA_LUT = new Uint8Array(4096);
  for (let i = 0; i < 4096; i++) {
    const c = i / 4095;
    const s = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    GAMMA_LUT[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
  }

  const TRIG_STEPS = 1440;
  const COS_LUT = new Float32Array(TRIG_STEPS);
  const SIN_LUT = new Float32Array(TRIG_STEPS);
  for (let i = 0; i < TRIG_STEPS; i++) {
    const rad = (i / TRIG_STEPS) * Math.PI * 2;
    COS_LUT[i] = Math.cos(rad);
    SIN_LUT[i] = Math.sin(rad);
  }

  function linearToByte(c) {
    if (c <= 0) return 0;
    if (c >= 1) return 255;
    return GAMMA_LUT[(c * 4095) | 0];
  }

  function oklchToRgb(L, C, hDeg) {
    let hIdx = (((hDeg % 360) + 360) * 4) | 0;
    if (hIdx >= TRIG_STEPS) hIdx -= TRIG_STEPS;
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

    return [linearToByte(rLin), linearToByte(gLin), linearToByte(bLin)];
  }

  // Direct fast write into ImageData buffer without allocating temporary 3-element arrays
  function writeOklchPixel(data, pixelOffset, L, C, hDeg) {
    let hIdx = (((hDeg % 360) + 360) * 4) | 0;
    if (hIdx >= TRIG_STEPS) hIdx %= TRIG_STEPS;
    const a = C * COS_LUT[hIdx];
    const b = C * SIN_LUT[hIdx];

    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    data[pixelOffset]     = linearToByte(+4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
    data[pixelOffset + 1] = linearToByte(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
    data[pixelOffset + 2] = linearToByte(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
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

  function makeNoise2D(seed, grid) {
    const rng = makeRng(seed);
    const table = new Float32Array(grid * grid);
    for (let i = 0; i < table.length; i++) table[i] = rng();
    return function (u, v) {
      const x = (((u % 1) + 1) % 1) * grid;
      const y = (((v % 1) + 1) % 1) * grid;
      const x0 = (x | 0) % grid;
      const y0 = (y | 0) % grid;
      const x1 = (x0 + 1) % grid;
      const y1 = (y0 + 1) % grid;
      const fx = x - (x | 0);
      const fy = y - (y | 0);
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const row0 = y0 * grid;
      const row1 = y1 * grid;
      const n00 = table[row0 + x0];
      const n10 = table[row0 + x1];
      const n01 = table[row1 + x0];
      const n11 = table[row1 + x1];
      return (n00 * (1 - sx) + n10 * sx) * (1 - sy) + (n01 * (1 - sx) + n11 * sx) * sy;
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
      const idx = i * 4;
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

  // 1. Riverbed & Gravel Ground Texture (1024x1024)
  function createCobbleGroundTextures(size, repX, repY) {
    size = size || 1024;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(101, 16);
    const n2 = makeNoise2D(202, 48);
    const rng = makeRng(303);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const m2 = n2(u, v);
        const baseN = n1(u, v) * 0.65 + m2 * 0.35;
        const i = row + x;
        writeOklchPixel(data, i * 4, 0.44 + baseN * 0.16, 0.055 + m2 * 0.03, 68 + baseN * 18);
        hBuf[i] = 0.25 + baseN * 0.32;
        rBuf[i] = 0.78 - baseN * 0.16;
      }
    }
    ctx.putImageData(img, 0, 0);

    for (let k = 0; k < 420; k++) {
      const px = rng() * size;
      const py = rng() * size;
      const rx = 5 + rng() * 14;
      const ry = rx * (0.65 + rng() * 0.5);
      const rot = rng() * Math.PI;
      const hue = [42, 72, 215, 95][(rng() * 4) | 0] + (rng() - 0.5) * 18;
      const lum = 0.38 + rng() * 0.28;
      const chr = 0.03 + rng() * 0.06;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      const grad = ctx.createRadialGradient(-rx * 0.25, -ry * 0.25, 1, 0, 0, rx);
      grad.addColorStop(0, oklchCss(lum + 0.11, chr, hue));
      grad.addColorStop(0.75, oklchCss(lum, chr, hue));
      grad.addColorStop(1, oklchCss(Math.max(0.18, lum - 0.14), chr * 0.8, hue));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const minX = Math.max(0, (px - rx - 1) | 0);
      const maxX = Math.min(size - 1, (px + rx + 2) | 0);
      const minY = Math.max(0, (py - ry - 1) | 0);
      const maxY = Math.min(size - 1, (py + ry + 2) | 0);
      for (let yy = minY; yy <= maxY; yy++) {
        const dy = (yy - py) / ry;
        const row = yy * size;
        for (let xx = minX; xx <= maxX; xx++) {
          const dx = (xx - px) / rx;
          const d2 = dx * dx + dy * dy;
          if (d2 < 1) {
            const dome = Math.sqrt(1 - d2);
            const idx = row + xx;
            const nh = 0.42 + dome * 0.52;
            if (nh > hBuf[idx]) hBuf[idx] = nh;
            rBuf[idx] = 0.48 + (1 - dome) * 0.25;
          }
        }
      }
    }

    return finalizePbrSet(c, hBuf, rBuf, size, repX || 5, repY || 5);
  }

  // 2. River Flagstone Bowling Lane Texture (1024x1024)
  function createSlateLaneTextures(size, repX, repY) {
    size = size || 1024;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(404, 24);
    const n2 = makeNoise2D(505, 64);
    const rng = makeRng(606);

    ctx.fillStyle = oklchCss(0.34, 0.04, 135);
    ctx.fillRect(0, 0, size, size);
    hBuf.fill(0.14);
    rBuf.fill(0.88);

    const rows = 10;
    const cols = 4;
    const cellW = size / cols;
    const cellH = size / rows;
    const inv = 1 / size;

    for (let r = 0; r < rows; r++) {
      const stagger = (r % 2) * (cellW * 0.35);
      for (let col = -1; col <= cols; col++) {
        const x0 = col * cellW + stagger + 6;
        const y0 = r * cellH + 6;
        const w = cellW - 12;
        const h = cellH - 12;
        const lum = 0.54 + (rng() - 0.5) * 0.10;
        const hue = 215 + (rng() - 0.5) * 38;
        const chr = 0.025 + rng() * 0.03;

        const g = ctx.createLinearGradient(x0, y0, x0 + w, y0 + h);
        g.addColorStop(0, oklchCss(lum + 0.05, chr, hue));
        g.addColorStop(0.5, oklchCss(lum, chr, hue));
        g.addColorStop(1, oklchCss(lum - 0.05, chr, hue));
        ctx.fillStyle = g;

        const rad = 14;
        ctx.beginPath();
        ctx.moveTo(x0 + rad, y0);
        ctx.lineTo(x0 + w - rad, y0);
        ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + rad);
        ctx.lineTo(x0 + w, y0 + h - rad);
        ctx.quadraticCurveTo(x0 + w, y0 + h, x0 + w - rad, y0 + h);
        ctx.lineTo(x0 + rad, y0 + h);
        ctx.quadraticCurveTo(x0, y0 + h, x0, y0 + h - rad);
        ctx.lineTo(x0, y0 + rad);
        ctx.quadraticCurveTo(x0, y0, x0 + rad, y0);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = oklchCss(lum + 0.09, chr * 0.7, hue, 0.55);
        ctx.lineWidth = 3;
        ctx.stroke();

        const minX = Math.max(0, x0 | 0);
        const maxX = Math.min(size - 1, (x0 + w) | 0);
        const minY = Math.max(0, y0 | 0);
        const maxY = Math.min(size - 1, (y0 + h) | 0);
        for (let yy = minY; yy <= maxY; yy++) {
          const edgeY = Math.min(yy - y0, y0 + h - yy);
          const row = yy * size;
          for (let xx = minX; xx <= maxX; xx++) {
            const edgeX = Math.min(xx - x0, x0 + w - xx);
            const bevel = Math.min(1, Math.min(edgeX, edgeY) / 14);
            const grain = n1(xx * inv * 2, yy * inv * 2) * 0.14 + n2(xx * inv * 4, yy * inv * 4) * 0.08;
            const idx = row + xx;
            hBuf[idx] = 0.35 + bevel * 0.45 + grain;
            rBuf[idx] = 0.36 + (1 - bevel) * 0.25 + grain * 0.4;
          }
        }
      }
    }

    return finalizePbrSet(c, hBuf, rBuf, size, repX || 1, repY || 3);
  }

  // 3. Mineral Stone Auxiliary Texture (512x512)
  function createMineralStoneTextures(variant, size) {
    size = size || 512;
    const presets = {
      jasper: { L: 0.56, C: 0.145, H: 34, veinL: 0.72, veinH: 58, seed: 711 },
      chert:  { L: 0.54, C: 0.095, H: 232, veinL: 0.74, veinH: 205, seed: 722 },
      amber:  { L: 0.72, C: 0.135, H: 84, veinL: 0.86, veinH: 92, seed: 733 },
      jade:   { L: 0.62, C: 0.145, H: 162, veinL: 0.80, veinH: 154, seed: 744 },
      bumper: { L: 0.49, C: 0.045, H: 205, veinL: 0.65, veinH: 195, seed: 755 }
    };
    const p = presets[variant] || presets.jasper;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(p.seed, 14);
    const n2 = makeNoise2D(p.seed + 17, 42);
    const rng = makeRng(p.seed + 31);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const micro = n2(u * 3, v * 3);
        const swirl = n1(u + micro * 0.18, v * 1.4);
        const d = 1 - Math.abs(swirl - 0.5) * 2;
        const vein = d * d * d * d;
        const L = p.L + (swirl - 0.5) * 0.14 + vein * (p.veinL - p.L) * 0.55;
        const C = p.C * (0.85 + micro * 0.3);
        const H = p.H + (micro - 0.5) * 14 + vein * (p.veinH - p.H) * 0.4;
        const i = row + x;
        writeOklchPixel(data, i * 4, L, C, H);
        hBuf[i] = 0.42 + micro * 0.28 + vein * 0.18;
        rBuf[i] = 0.56 - vein * 0.22 + (1 - micro) * 0.16;
      }
    }
    ctx.putImageData(img, 0, 0);

    ctx.fillStyle = oklchCss(Math.min(0.9, p.veinL + 0.08), p.C * 0.5, p.veinH, 0.45);
    for (let k = 0; k < 180; k++) {
      ctx.beginPath();
      ctx.arc(rng() * size, rng() * size, 1.2 + rng() * 3.0, 0, Math.PI * 2);
      ctx.fill();
    }

    return finalizePbrSet(c, hBuf, rBuf, size, 1, 1);
  }

  // 4. Carved Wood Grain Texture (512x512)
  function createWoodGrainTextures(tone, size) {
    size = size || 512;
    const tones = {
      warmOak:       { L: 0.60, C: 0.115, H: 66, seed: 801 },
      pinMaple:      { L: 0.76, C: 0.095, H: 78, seed: 802 },
      acornCap:      { L: 0.44, C: 0.110, H: 52, seed: 803 },
      darkBark:      { L: 0.36, C: 0.075, H: 54, seed: 804 },
      crimsonCollar: { L: 0.55, C: 0.175, H: 28, seed: 805 }
    };
    const t = tones[tone] || tones.warmOak;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(t.seed, 12);
    const n2 = makeNoise2D(t.seed + 19, 40);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const warp = n1(u * 1.5, v * 0.6) * 0.18;
        const ring = 0.5 + 0.5 * Math.sin((u * 16 + warp * 18) * Math.PI * 2);
        const fiber = n2(u * 6, v * 1.5);
        const i = row + x;
        writeOklchPixel(data, i * 4, t.L + (ring - 0.5) * 0.11 + (fiber - 0.5) * 0.05, t.C * (0.88 + ring * 0.24), t.H);
        hBuf[i] = 0.38 + ring * 0.34 + fiber * 0.16;
        rBuf[i] = 0.52 + (1 - ring) * 0.22;
      }
    }
    ctx.putImageData(img, 0, 0);

    return finalizePbrSet(c, hBuf, rBuf, size, 1, 1);
  }

  // 5. Riverside Grass & Moss Turf Texture (512x512)
  function createGrassMossTextures(size, repX, repY) {
    size = size || 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(901, 18);
    const n2 = makeNoise2D(902, 52);
    const rng = makeRng(903);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const patch = n1(u, v);
        const detail = n2(u * 2, v * 2);
        const i = row + x;
        writeOklchPixel(data, i * 4, 0.50 + patch * 0.16 + (detail - 0.5) * 0.07, 0.125 + patch * 0.04, 134 + (patch - 0.5) * 22);
        hBuf[i] = 0.30 + detail * 0.40;
        rBuf[i] = 0.74 + (1 - detail) * 0.16;
      }
    }
    ctx.putImageData(img, 0, 0);

    ctx.lineWidth = 1.6;
    for (let k = 0; k < 600; k++) {
      const gx = rng() * size;
      const gy = rng() * size;
      const len = 6 + rng() * 11;
      const ang = -Math.PI / 2 + (rng() - 0.5) * 0.9;
      ctx.strokeStyle = oklchCss(0.58 + rng() * 0.16, 0.15, 132 + (rng() - 0.5) * 18, 0.7);
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + Math.cos(ang) * len, gy + Math.sin(ang) * len);
      ctx.stroke();
    }

    return finalizePbrSet(c, hBuf, rBuf, size, repX || 4, repY || 6);
  }

  // 6. Stream Water Ripple Texture (512x512)
  function createWaterRippleTextures(size, repX, repY) {
    size = size || 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(1001, 16);
    const n2 = makeNoise2D(1002, 36);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const w1 = Math.sin((v * 8 + n1(u * 2, v * 2) * 0.9) * Math.PI * 2);
        const w2 = Math.cos((u * 6 + n2(u * 2, v * 3) * 0.8) * Math.PI * 2);
        const base = 0.5 + 0.25 * w1 + 0.25 * w2;
        const caustic = base * base;
        const i = row + x;
        writeOklchPixel(data, i * 4, 0.56 + caustic * 0.24, 0.105 - caustic * 0.035, 216 - caustic * 12);
        hBuf[i] = 0.35 + caustic * 0.58;
        rBuf[i] = 0.06 + (1 - caustic) * 0.10;
      }
    }
    ctx.putImageData(img, 0, 0);

    return finalizePbrSet(c, hBuf, rBuf, size, repX || 2, repY || 6);
  }

  // 7. Woven Linen Cloth Texture (512x512)
  function createWovenClothTextures(size) {
    size = size || 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(1101, 20);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const weft = 0.5 + 0.5 * Math.sin((y / 6) * Math.PI * 2);
      const yCell = (y / 6) | 0;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const warp = 0.5 + 0.5 * Math.sin((x / 6) * Math.PI * 2);
        const over = (((x / 6) | 0) + yCell) % 2 === 0 ? warp : weft;
        const mott = n1(x * inv, y * inv);
        const i = row + x;
        writeOklchPixel(data, i * 4, 0.72 + (over - 0.5) * 0.12 + (mott - 0.5) * 0.05, 0.048, 82);
        hBuf[i] = 0.30 + over * 0.55;
        rBuf[i] = 0.82 + (1 - over) * 0.12;
      }
    }
    ctx.putImageData(img, 0, 0);

    return finalizePbrSet(c, hBuf, rBuf, size, 2, 2);
  }

  // 8. Hammered Warm Bronze Metal Texture (512x512)
  function createBrushedMetalTextures(size) {
    size = size || 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(1201, 24);
    const n2 = makeNoise2D(1202, 72);

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = 1 / size;
    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        const brush = n2(u * 0.5, v * 8);
        const hammer = n1(u * 2, v * 2);
        const i = row + x;
        writeOklchPixel(data, i * 4, 0.62 + (brush - 0.5) * 0.12 + (hammer - 0.5) * 0.08, 0.085, 74);
        hBuf[i] = 0.42 + hammer * 0.35 + brush * 0.15;
        rBuf[i] = 0.24 + (1 - brush) * 0.16;
      }
    }
    ctx.putImageData(img, 0, 0);

    return finalizePbrSet(c, hBuf, rBuf, size, 2, 1);
  }

  // 9. Clay/Painted Critter & Petal Craft Texture (512x512)
  function createCraftClayTextures(hue, lum, chr, seed, size) {
    size = size || 512;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const hBuf = new Float32Array(size * size);
    const rBuf = new Float32Array(size * size);
    const n1 = makeNoise2D(seed, 22);
    const n2 = makeNoise2D(seed + 9, 54);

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
        writeOklchPixel(data, i * 4, lum + (d - 0.5) * 0.09, chr, hue + (d - 0.5) * 8);
        hBuf[i] = 0.45 + d * 0.30;
        rBuf[i] = 0.42 + (1 - d) * 0.20;
      }
    }
    ctx.putImageData(img, 0, 0);
    return finalizePbrSet(c, hBuf, rBuf, size, 1, 1);
  }

  // 10. Dynamic Multi-Strata Stone Powder Mound Texture (512x512)
  function createPowderStrataTextures(size) {
    size = size || 512;
    const pbr = createCraftClayTextures(68, 0.68, 0.09, 1401, size);
    pbr.addPowderRing = function (rgbHex, radiusNorm) {
      const ctx = pbr.colorCanvas.getContext('2d');
      const cx = size * 0.5;
      const cy = size * 0.5;
      const rOuter = Math.max(18, Math.min(size * 0.49, radiusNorm * size * 0.48));
      const r = (rgbHex >> 16) & 255;
      const g = (rgbHex >> 8) & 255;
      const b = rgbHex & 255;
      const grad = ctx.createRadialGradient(cx, cy, rOuter * 0.12, cx, cy, rOuter);
      grad.addColorStop(0, `rgba(${r},${g},${b},0.48)`);
      grad.addColorStop(0.7, `rgba(${r},${g},${b},0.34)`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0.0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
      ctx.fill();
      pbr.map.needsUpdate = true;
    };
    return pbr;
  }

  function createContactShadowTexture(size) {
    size = size || 256;
    const c = createCanvas(size, size);
    const ctx = c.getContext('2d');
    const cx = size / 2;
    const grad = ctx.createRadialGradient(cx, cx, size * 0.05, cx, cx, size * 0.49);
    grad.addColorStop(0.0, 'rgba(18, 24, 20, 0.62)');
    grad.addColorStop(0.45, 'rgba(20, 28, 22, 0.34)');
    grad.addColorStop(0.78, 'rgba(22, 30, 24, 0.11)');
    grad.addColorStop(1.0, 'rgba(22, 30, 24, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function createSkyGradientTexture() {
    const c = createCanvas(512, 512);
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, oklchCss(0.58, 0.125, 242));
    grad.addColorStop(0.36, oklchCss(0.72, 0.095, 228));
    grad.addColorStop(0.62, oklchCss(0.84, 0.058, 92));
    grad.addColorStop(1.0, oklchCss(0.76, 0.052, 165));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    const tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  function buildRoomEnvironmentScene() {
    if (THREE.RoomEnvironment) {
      return new THREE.RoomEnvironment();
    }
    const scene = new THREE.Scene();
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const roomMat = new THREE.MeshStandardMaterial({
      color: oklchHex(0.72, 0.03, 215),
      metalness: 0.0,
      roughness: 0.85,
      side: THREE.BackSide
    });
    const room = new THREE.Mesh(boxGeo, roomMat);
    room.scale.set(30, 24, 30);
    scene.add(room);

    const panels = [
      { pos: [0, 11.2, 0], scale: [14, 0.4, 14], col: oklchHex(0.96, 0.03, 88), int: 4.2 },
      { pos: [-13.5, 4.5, 3], scale: [0.4, 8, 10], col: oklchHex(0.85, 0.08, 225), int: 2.6 },
      { pos: [13.5, 5.0, -4], scale: [0.4, 7, 10], col: oklchHex(0.90, 0.07, 75), int: 2.8 },
      { pos: [0, 3.5, -14], scale: [12, 6, 0.4], col: oklchHex(0.88, 0.06, 195), int: 2.4 },
      { pos: [0, -11.4, 0], scale: [22, 0.4, 22], col: oklchHex(0.52, 0.06, 145), int: 1.1 }
    ];
    for (const p of panels) {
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
      cobbleGround: createCobbleGroundTextures(1024, 5, 5),
      slateLane: createSlateLaneTextures(1024, 1, 3),
      jasperStone: createMineralStoneTextures('jasper', 512),
      chertStone: createMineralStoneTextures('chert', 512),
      amberStone: createMineralStoneTextures('amber', 512),
      jadeStone: createMineralStoneTextures('jade', 512),
      bumperStone: createMineralStoneTextures('bumper', 512),
      warmOak: createWoodGrainTextures('warmOak', 512),
      pinMaple: createWoodGrainTextures('pinMaple', 512),
      acornCap: createWoodGrainTextures('acornCap', 512),
      darkBark: createWoodGrainTextures('darkBark', 512),
      crimsonCollar: createWoodGrainTextures('crimsonCollar', 512),
      grassMoss: createGrassMossTextures(512, 4, 6),
      waterRipple: createWaterRippleTextures(512, 2, 7),
      wovenCloth: createWovenClothTextures(512),
      brushedMetal: createBrushedMetalTextures(512),
      frogClay: createCraftClayTextures(142, 0.62, 0.16, 1501, 512),
      birdClay: createCraftClayTextures(235, 0.64, 0.15, 1502, 512),
      creamAccent: createCraftClayTextures(88, 0.88, 0.04, 1503, 512),
      petalCraft: createCraftClayTextures(22, 0.78, 0.14, 1504, 512),
      powderStrata: createPowderStrataTextures(512)
    };

    const aoShadowTex = createContactShadowTexture(256);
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
        metalness: 0.04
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

    const materials = {
      cobbleGround: makeStdMat('mat_cobble_ground', '川原地面・川底・遠景丘裾', 'cobbleGround', { roughness: 0.84, metalness: 0.02, bumpScale: 0.055 }),
      grassBank: makeStdMat('mat_grass_bank', '川岸の草苔土手・遠景丘', 'grassMoss', { roughness: 0.82, metalness: 0.02, bumpScale: 0.045 }),
      grassTufts: makeStdMat('mat_grass_tufts', '川岸の草束 (InstancedMesh)', 'grassMoss', { roughness: 0.76, metalness: 0.02, bumpScale: 0.03, side: THREE.DoubleSide }),
      slateLane: makeStdMat('mat_slate_lane', '川原の板石ボーリングレーン・発射敷居', 'slateLane', { roughness: 0.42, metalness: 0.05, bumpScale: 0.038, envMapIntensity: 0.9 }),
      waterStream: makeStdMat('mat_water_stream', '左右ガター小川の水面', 'waterRipple', { roughness: 0.07, metalness: 0.14, bumpScale: 0.032, transparent: true, opacity: 0.84, envMapIntensity: 1.85 }),
      riverPebbles: makeStdMat('mat_river_pebbles', '川原と川底の小石群 (InstancedMesh)', 'bumperStone', { roughness: 0.36, metalness: 0.04, bumpScale: 0.03, envMapIntensity: 1.05 }),
      bumperRock: makeStdMat('mat_bumper_rock', '第2段階レーン上の丸石バンパー岩', 'bumperStone', { roughness: 0.28, metalness: 0.05, bumpScale: 0.045, envMapIntensity: 1.25 }),
      pedestalBark: makeStdMat('mat_pedestal_bark', '磨き切り株台・丸太囲い杭・進行杭', 'darkBark', { roughness: 0.78, metalness: 0.02, bumpScale: 0.055 }),
      bowlOak: makeStdMat('mat_bowl_oak', '挽き物の粉受け木鉢・石置き木トレー', 'warmOak', { roughness: 0.56, metalness: 0.03, bumpScale: 0.035, envMapIntensity: 0.65 }),
      linenPad: makeStdMat('mat_linen_pad', '磨き台と石トレーの麻布クッション', 'wovenCloth', { roughness: 0.90, metalness: 0.0, bumpScale: 0.04 }),
      bronzeBand: makeStdMat('mat_bronze_band', '磨き台と集積囲いの真鍮金具リング', 'brushedMetal', { roughness: 0.26, metalness: 0.88, bumpScale: 0.025, envMapIntensity: 1.6 }),
      pinBody: makeStdMat('mat_pin_body', '木彫りボーリングピン胴体（レーン＆ピンの山）', 'pinMaple', { roughness: 0.48, metalness: 0.03, bumpScale: 0.028, envMapIntensity: 0.75 }),
      pinAcornCap: makeStdMat('mat_pin_acorn_cap', '木彫りピンのどんぐり帽子（レーン＆ピンの山）', 'acornCap', { roughness: 0.62, metalness: 0.03, bumpScale: 0.04 }),
      pinCollar: makeStdMat('mat_pin_collar', '木彫りピンの朱塗り首帯（レーン＆ピンの山）', 'crimsonCollar', { roughness: 0.40, metalness: 0.04, bumpScale: 0.02 }),
      powderMound: makeStdMat('mat_powder_mound', '受け皿に積もる多層石粉の砂山メッシュ', 'powderStrata', { roughness: 0.92, metalness: 0.01, bumpScale: 0.05 }),
      powderParticles: makeStdMat('mat_powder_particles', '磨いてこぼれる色付き石粉粒子 (InstancedMesh)', 'powderStrata', { roughness: 0.88, metalness: 0.02, bumpScale: 0.03 }),
      progressDry: makeStdMat('mat_progress_dry', '未達成セットの乾いた川石マーカー', 'bumperStone', { roughness: 0.85, metalness: 0.02, bumpScale: 0.04, envMapIntensity: 0.3 }),
      progressWetJade: makeStdMat('mat_progress_wet_jade', '達成セットの濡れた翡翠石マーカー', 'jadeStone', { roughness: 0.08, metalness: 0.06, bumpScale: 0.018, envMapIntensity: 1.75 }),
      aimPebble: makeStdMat('mat_aim_pebble', '投球ドラッグ中の軌道ガイド小石 (InstancedMesh)', 'amberStone', { roughness: 0.18, metalness: 0.05, bumpScale: 0.02, emissive: oklchHex(0.45, 0.10, 84), emissiveIntensity: 0.45 }),
      frogBody: makeStdMat('mat_frog_body', '左岸ガター反応役のカエル木彫り人形', 'frogClay', { roughness: 0.44, metalness: 0.03, bumpScale: 0.025 }),
      birdBody: makeStdMat('mat_bird_body', '右岸ガター反応役の小鳥木彫り人形', 'birdClay', { roughness: 0.44, metalness: 0.03, bumpScale: 0.025 }),
      critterEyeBelly: makeStdMat('mat_critter_accent', 'カエル・小鳥の目と腹・くちばし細工', 'creamAccent', { roughness: 0.35, metalness: 0.04, bumpScale: 0.015 }),
      celebrationPetal: makeStdMat('mat_celebration_petal', 'ストライク＆水しぶき演出の花びら・水粒 (InstancedMesh)', 'petalCraft', { roughness: 0.32, metalness: 0.04, bumpScale: 0.02, side: THREE.DoubleSide }),
      aoShadow: new THREE.MeshBasicMaterial({
        name: 'mat_ao_contact_shadow',
        map: aoShadowTex,
        transparent: true,
        opacity: 0.88,
        depthWrite: false
      }),
      skyDome: new THREE.MeshBasicMaterial({
        name: 'mat_sky_dome',
        map: skyGradientTex,
        side: THREE.BackSide,
        fog: false
      })
    };

    function createStoneInstanceMaterial(mineralType) {
      const key = mineralType === 'chert' ? 'chertStone' : (mineralType === 'amber' ? 'amberStone' : 'jasperStone');
      const t = texSets[key];
      return new THREE.MeshStandardMaterial({
        name: `mat_main_stone_${mineralType}`,
        map: t.map,
        bumpMap: t.bumpMap,
        bumpScale: 0.018,
        roughnessMap: t.roughnessMap,
        roughness: 0.86,
        metalness: 0.03,
        envMapIntensity: 0.25
      });
    }

    ['jasper', 'chert', 'amber'].forEach((mType) => {
      registry.push({
        name: `mat_main_stone_${mType}`,
        target: `主役の自然石（${mType}・72x64実頂点変位ジオメトリ＋濡れ艶変化）`,
        texKey: `${mType}Stone`,
        hasMap: true,
        hasBump: true,
        hasRough: true,
        roughness: '0.86->0.08',
        metalness: 0.03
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
    buildRoomEnvironmentScene,
    createMaterialLibrary
  };
})(window);
