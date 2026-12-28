/* ============================================================================
 * textures.js
 * OKLCH color system, fast noise helpers, 8 Canvas2D Procedural Texture Sets
 * (each generating map + bumpMap + roughnessMap at 1024x1024 or 512x512),
 * radial AO contact shadow generator, and complete PBR Material Registry.
 * ============================================================================ */
(function (global) {
  'use strict';

  // Precomputed linear -> sRGB 8-bit LUT (4096 entries) for fast texture baking
  const LINEAR_TO_SRGB_LUT = new Uint8Array(4096);
  for (let i = 0; i < 4096; i++) {
    const lin = i / 4095;
    const s = lin <= 0.0031308 ? 12.92 * lin : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
    LINEAR_TO_SRGB_LUT[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  // Exact OKLCH -> sRGB [r, g, b] (0..255)
  function oklchToRgb255(L, C, hDeg) {
    const hRad = (hDeg * Math.PI) / 180;
    const a = C * Math.cos(hRad);
    const b = C * Math.sin(hRad);

    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    const rLin = clamp01(+4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
    const gLin = clamp01(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
    const bLin = clamp01(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);

    return [
      LINEAR_TO_SRGB_LUT[(rLin * 4095) | 0],
      LINEAR_TO_SRGB_LUT[(gLin * 4095) | 0],
      LINEAR_TO_SRGB_LUT[(bLin * 4095) | 0]
    ];
  }

  function oklchCss(L, C, hDeg) {
    const [r, g, b] = oklchToRgb255(L, C, hDeg);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function oklchThreeColor(L, C, hDeg) {
    const [r, g, b] = oklchToRgb255(L, C, hDeg);
    return new THREE.Color(r / 255, g / 255, b / 255);
  }

  // Fast deterministic 2D integer hash & tileable value noise
  function hash2i(x, y, seed) {
    let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
    h = ((h ^ (h >>> 13)) * 1274126177) | 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function tileNoise2D(nx, ny, period, seed) {
    const x = nx * period;
    const y = ny * period;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = x - x0;
    const ty = y - y0;
    const ux = tx * tx * (3 - 2 * tx);
    const uy = ty * ty * (3 - 2 * ty);
    const ix0 = ((x0 % period) + period) % period;
    const iy0 = ((y0 % period) + period) % period;
    const ix1 = (ix0 + 1) % period;
    const iy1 = (iy0 + 1) % period;

    const v00 = hash2i(ix0, iy0, seed);
    const v10 = hash2i(ix1, iy0, seed);
    const v01 = hash2i(ix0, iy1, seed);
    const v11 = hash2i(ix1, iy1, seed);

    const a = v00 + (v10 - v00) * ux;
    const b = v01 + (v11 - v01) * ux;
    return a + (b - a) * uy;
  }

  // Converts a drawn color canvas into { map, bumpMap, roughnessMap } in one pass
  function deriveMapsFromColorCanvas(colorCanvas, opts) {
    const w = colorCanvas.width;
    const h = colorCanvas.height;
    const ctx = colorCanvas.getContext('2d');
    const src = ctx.getImageData(0, 0, w, h).data;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = w;
    bumpCanvas.height = h;
    const bumpCtx = bumpCanvas.getContext('2d');
    const bumpImg = bumpCtx.createImageData(w, h);
    const bumpData = bumpImg.data;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = w;
    roughCanvas.height = h;
    const roughCtx = roughCanvas.getContext('2d');
    const roughImg = roughCtx.createImageData(w, h);
    const roughData = roughImg.data;

    const bumpGain = opts.bumpGain !== undefined ? opts.bumpGain : 1.0;
    const bumpBias = opts.bumpBias !== undefined ? opts.bumpBias : 0;
    const invertBump = !!opts.invertBump;
    const roughBase = opts.roughBase !== undefined ? opts.roughBase : 155;
    const roughSpan = opts.roughSpan !== undefined ? opts.roughSpan : 85;
    const invertRough = !!opts.invertRough;
    const microGrain = opts.microGrain !== undefined ? opts.microGrain : 14;
    const seed = opts.seed || 17;

    let state = (seed * 1664525 + 1013904223) >>> 0;
    const len = w * h * 4;

    for (let i = 0; i < len; i += 4) {
      state = (state * 1664525 + 1013904223) >>> 0;
      const jitter = ((state >>> 24) / 255 - 0.5) * microGrain;

      const r = src[i];
      const g = src[i + 1];
      const b = src[i + 2];
      let lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (invertBump) lum = 255 - lum;

      let bv = (lum - 128) * bumpGain + 128 + bumpBias + jitter;
      bv = bv < 0 ? 0 : bv > 255 ? 255 : bv | 0;

      const norm = (invertRough ? lum : 255 - lum) / 255;
      let rv = roughBase + (norm - 0.5) * roughSpan + jitter * 0.7;
      rv = rv < 12 ? 12 : rv > 250 ? 250 : rv | 0;

      bumpData[i] = bv;
      bumpData[i + 1] = bv;
      bumpData[i + 2] = bv;
      bumpData[i + 3] = 255;

      roughData[i] = rv;
      roughData[i + 1] = rv;
      roughData[i + 2] = rv;
      roughData[i + 3] = 255;
    }

    bumpCtx.putImageData(bumpImg, 0, 0);
    roughCtx.putImageData(roughImg, 0, 0);

    const repeatX = opts.repeatX || 1;
    const repeatY = opts.repeatY || 1;

    function wrapTex(cnv, isColor) {
      const tex = new THREE.CanvasTexture(cnv);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.anisotropy = 4;
      if (isColor) {
        tex.encoding = THREE.sRGBEncoding;
      }
      tex.needsUpdate = true;
      return tex;
    }

    return {
      map: wrapTex(colorCanvas, true),
      bumpMap: wrapTex(bumpCanvas, false),
      roughnessMap: wrapTex(roughCanvas, false)
    };
  }

  // 1. Ground Asphalt & Cobble Border Texture (1024x1024)
  function generateAsphaltRoadTexture(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    // Rich dark slate-blue asphalt base in OKLCH (avoiding flat gray)
    ctx.fillStyle = oklchCss(0.34, 0.025, 250);
    ctx.fillRect(0, 0, w, h);

    // Subtle wheel wear tracks along street lanes
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0.0, oklchCss(0.46, 0.04, 72));
    grad.addColorStop(0.08, oklchCss(0.42, 0.03, 68));
    grad.addColorStop(0.10, oklchCss(0.31, 0.022, 252));
    grad.addColorStop(0.32, oklchCss(0.36, 0.024, 248));
    grad.addColorStop(0.50, oklchCss(0.33, 0.022, 250));
    grad.addColorStop(0.68, oklchCss(0.36, 0.024, 248));
    grad.addColorStop(0.90, oklchCss(0.31, 0.022, 252));
    grad.addColorStop(0.92, oklchCss(0.42, 0.03, 68));
    grad.addColorStop(1.0, oklchCss(0.46, 0.04, 72));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Cobblestone sidewalk strips on left & right edges (text-free geometric stones)
    const stoneRows = 32;
    const rowH = h / stoneRows;
    for (let r = 0; r < stoneRows; r++) {
      const y = r * rowH;
      for (let side = 0; side < 2; side++) {
        const baseX = side === 0 ? 0 : w * 0.91;
        const stripW = w * 0.09;
        const cols = 3;
        const colW = stripW / cols;
        for (let col = 0; col < cols; col++) {
          const jitterL = (hash2i(r, col + side * 7, 11) - 0.5) * 0.08;
          ctx.fillStyle = oklchCss(0.54 + jitterL, 0.045, 68 + jitterL * 80);
          ctx.fillRect(baseX + col * colW + 2, y + 2, colW - 4, rowH - 4);
        }
      }
    }

    // Center & lane decorative stone dashes (pure geometric blocks, zero text)
    ctx.fillStyle = oklchCss(0.76, 0.07, 84);
    for (let k = 0; k < 8; k++) {
      const y = k * (h / 8) + 18;
      ctx.fillRect(w * 0.365 - 6, y, 12, h / 16);
      ctx.fillRect(w * 0.635 - 6, y, 12, h / 16);
    }

    // Aggregate mineral speckles across asphalt
    for (let i = 0; i < 9500; i++) {
      const px = hash2i(i, 1, 31) * w;
      const py = hash2i(i, 2, 37) * h;
      const sz = 1 + hash2i(i, 3, 41) * 2.4;
      const bright = hash2i(i, 4, 43) > 0.5;
      ctx.fillStyle = bright ? 'rgba(220,228,242,0.16)' : 'rgba(14,18,28,0.24)';
      ctx.fillRect(px, py, sz, sz);
    }

    return deriveMapsFromColorCanvas(c, {
      bumpGain: 1.35,
      roughBase: 192,
      roughSpan: 75,
      microGrain: 22,
      repeatX: 1,
      repeatY: 16,
      seed: 101
    });
  }

  // 2. Grass & Soil Terrain Texture (1024x1024)
  function generateGrassSoilTexture(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    ctx.fillStyle = oklchCss(0.54, 0.14, 138);
    ctx.fillRect(0, 0, w, h);

    // Dappled meadow & damp soil patches
    const cells = 32;
    const step = w / cells;
    for (let gy = 0; gy < cells; gy++) {
      for (let gx = 0; gx < cells; gx++) {
        const n = tileNoise2D(gx / cells, gy / cells, 8, 202);
        const n2 = tileNoise2D(gx / cells, gy / cells, 16, 209);
        const L = 0.45 + n * 0.18 + (n2 - 0.5) * 0.07;
        const C = 0.11 + n * 0.06;
        const H = 128 + n2 * 22;
        ctx.fillStyle = oklchCss(L, C, H);
        ctx.fillRect(gx * step, gy * step, step + 1, step + 1);
      }
    }

    // Individual grass blade strokes & clover dots
    ctx.lineWidth = 2.0;
    for (let i = 0; i < 6500; i++) {
      const px = hash2i(i, 5, 53) * w;
      const py = hash2i(i, 6, 59) * h;
      const lean = (hash2i(i, 7, 61) - 0.5) * 8;
      const bladeH = 6 + hash2i(i, 8, 67) * 10;
      const lVar = 0.42 + hash2i(i, 9, 71) * 0.26;
      ctx.strokeStyle = oklchCss(lVar, 0.15, 134 + lean * 1.5);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + lean, py - bladeH);
      ctx.stroke();
    }

    // Tiny sunlit wildflower dots
    for (let i = 0; i < 420; i++) {
      const px = hash2i(i, 10, 73) * w;
      const py = hash2i(i, 11, 79) * h;
      ctx.fillStyle = i % 3 === 0 ? oklchCss(0.84, 0.15, 92) : oklchCss(0.88, 0.04, 95);
      ctx.beginPath();
      ctx.arc(px, py, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    return deriveMapsFromColorCanvas(c, {
      bumpGain: 1.25,
      roughBase: 205,
      roughSpan: 55,
      microGrain: 18,
      repeatX: 6,
      repeatY: 6,
      seed: 202
    });
  }

  // 3. Brick & Cut-Stone Masonry Texture (512x512)
  function generateBrickStoneTexture(w, h, baseHue, baseL, baseC) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    // Recessed mortar bed
    ctx.fillStyle = oklchCss(Math.max(0.28, baseL - 0.18), 0.025, 75);
    ctx.fillRect(0, 0, w, h);

    const rows = 16;
    const cols = 8;
    const rowH = h / rows;
    const colW = w / cols;
    const mortar = 3.5;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (colW * 0.5);
      for (let col = -1; col <= cols; col++) {
        const bx = col * colW + offset;
        const by = r * rowH;
        const v1 = hash2i(col + 10, r, 307);
        const v2 = hash2i(col + 30, r, 311);
        const L = baseL + (v1 - 0.5) * 0.11;
        const C = Math.max(0.02, baseC + (v2 - 0.5) * 0.04);
        ctx.fillStyle = oklchCss(L, C, baseHue + (v1 - 0.5) * 10);
        ctx.fillRect(bx + mortar * 0.5, by + mortar * 0.5, colW - mortar, rowH - mortar);

        // Top bevel highlight on each brick
        ctx.fillStyle = 'rgba(255,248,235,0.14)';
        ctx.fillRect(bx + mortar * 0.5, by + mortar * 0.5, colW - mortar, 2.5);
      }
    }

    // Subtle mineral pitting
    for (let i = 0; i < 2600; i++) {
      const px = hash2i(i, 1, 313) * w;
      const py = hash2i(i, 2, 317) * h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(25,18,14,0.14)' : 'rgba(255,245,232,0.10)';
      ctx.fillRect(px, py, 2, 2);
    }

    return deriveMapsFromColorCanvas(c, {
      bumpGain: 1.55,
      roughBase: 202,
      roughSpan: 65,
      microGrain: 15,
      repeatX: 2,
      repeatY: 2,
      seed: 303
    });
  }

  // 4. Wood Grain & Planks Texture (512x512)
  function generateWoodGrainTexture(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    ctx.fillStyle = oklchCss(0.60, 0.11, 64);
    ctx.fillRect(0, 0, w, h);

    const planks = 6;
    const plankW = w / planks;
    for (let p = 0; p < planks; p++) {
      const x0 = p * plankW;
      const toneShift = (hash2i(p, 3, 401) - 0.5) * 0.08;
      ctx.fillStyle = oklchCss(0.58 + toneShift, 0.115, 62 + toneShift * 40);
      ctx.fillRect(x0, 0, plankW, h);

      // Cathedral wood grain waves
      for (let line = 0; line < 36; line++) {
        const lx = x0 + (line / 36) * plankW;
        ctx.strokeStyle = line % 2 === 0
          ? oklchCss(0.46 + toneShift, 0.10, 56)
          : oklchCss(0.66 + toneShift, 0.11, 68);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let y = 0; y <= h; y += 16) {
          const wave = Math.sin((y / h) * Math.PI * 4 + line * 0.45 + p) * 3.5;
          if (y === 0) ctx.moveTo(lx + wave, y);
          else ctx.lineTo(lx + wave, y);
        }
        ctx.stroke();
      }

      // Plank seam groove
      ctx.fillStyle = oklchCss(0.32, 0.06, 52);
      ctx.fillRect(x0, 0, 3, h);
    }

    return deriveMapsFromColorCanvas(c, {
      bumpGain: 1.35,
      roughBase: 168,
      roughSpan: 64,
      microGrain: 12,
      repeatX: 1,
      repeatY: 1,
      seed: 404
    });
  }

  // 5. Woven Fabric & Striped Awning Texture (512x512)
  function generateFabricCanvasTexture(w, h, striped) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    if (striped) {
      const stripes = 8;
      const sw = w / stripes;
      for (let s = 0; s < stripes; s++) {
        ctx.fillStyle = s % 2 === 0
          ? oklchCss(0.62, 0.19, 28)   // vibrant coral-red stripe
          : oklchCss(0.90, 0.035, 88); // warm cream canvas stripe
        ctx.fillRect(s * sw, 0, sw, h);
      }
    } else {
      ctx.fillStyle = oklchCss(0.76, 0.05, 85);
      ctx.fillRect(0, 0, w, h);
    }

    // Crisp warp & weft woven canvas threads
    const step = 4;
    for (let y = 0; y < h; y += step) {
      ctx.fillStyle = (y / step) % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(20,16,30,0.09)';
      ctx.fillRect(0, y, w, 2);
    }
    for (let x = 0; x < w; x += step) {
      ctx.fillStyle = (x / step) % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(20,16,30,0.08)';
      ctx.fillRect(x, 0, 2, h);
    }

    return deriveMapsFromColorCanvas(c, {
      bumpGain: 1.15,
      roughBase: 212,
      roughSpan: 42,
      microGrain: 14,
      repeatX: striped ? 1 : 2,
      repeatY: striped ? 1 : 2,
      seed: striped ? 505 : 506
    });
  }

  // 6. Brushed Anodized Metal Texture (512x512)
  function generateBrushedMetalTexture(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0.0, oklchCss(0.76, 0.025, 240));
    grad.addColorStop(0.5, oklchCss(0.84, 0.02, 235));
    grad.addColorStop(1.0, oklchCss(0.72, 0.03, 245));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Fine directional brushed streaks
    for (let y = 0; y < h; y += 2) {
      const a = 0.04 + hash2i(y, 2, 601) * 0.09;
      ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,' + a + ')' : 'rgba(25,35,50,' + a + ')';
      ctx.fillRect(0, y, w, 1.5);
    }

    // Subtle panel seam & corner rivets (purely geometric)
    ctx.strokeStyle = 'rgba(30,40,56,0.32)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    const rivetPos = [24, w - 24];
    for (const rx of rivetPos) {
      for (const ry of rivetPos) {
        ctx.fillStyle = 'rgba(245,250,255,0.55)';
        ctx.beginPath();
        ctx.arc(rx, ry, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    return deriveMapsFromColorCanvas(c, {
      bumpGain: 0.9,
      roughBase: 68,
      roughSpan: 48,
      microGrain: 8,
      repeatX: 1,
      repeatY: 1,
      seed: 607
    });
  }

  // 7. Water Puddle Ripple Texture (512x512)
  function generateWaterRippleTexture(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    const rad = ctx.createRadialGradient(w * 0.5, h * 0.5, 16, w * 0.5, h * 0.5, w * 0.5);
    rad.addColorStop(0.0, oklchCss(0.68, 0.12, 232));
    rad.addColorStop(0.65, oklchCss(0.58, 0.13, 238));
    rad.addColorStop(1.0, oklchCss(0.48, 0.09, 244));
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    // Concentric interference wave rings
    const centers = [
      [w * 0.5, h * 0.5, 8],
      [w * 0.34, h * 0.42, 5],
      [w * 0.66, h * 0.58, 5]
    ];
    for (const [cx, cy, count] of centers) {
      for (let r = 1; r <= count; r++) {
        ctx.strokeStyle = r % 2 === 0 ? 'rgba(225,248,255,0.26)' : 'rgba(20,55,95,0.18)';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 26, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    return deriveMapsFromColorCanvas(c, {
      bumpGain: 1.2,
      roughBase: 26,
      roughSpan: 24,
      invertRough: true,
      microGrain: 4,
      repeatX: 1,
      repeatY: 1,
      seed: 707
    });
  }

  // 8. Kraft Cardboard Parcel Texture (512x512, text-free geometric tape & star emblem)
  function generateCardboardParcelTexture(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    ctx.fillStyle = oklchCss(0.73, 0.095, 74);
    ctx.fillRect(0, 0, w, h);

    // Corrugated fluting ridges & recycled paper fibers
    for (let y = 0; y < h; y += 4) {
      ctx.fillStyle = (y / 4) % 2 === 0 ? 'rgba(255,245,225,0.08)' : 'rgba(70,45,20,0.08)';
      ctx.fillRect(0, y, w, 2);
    }
    for (let i = 0; i < 3200; i++) {
      const px = hash2i(i, 2, 809) * w;
      const py = hash2i(i, 3, 811) * h;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(95,62,30,0.18)' : 'rgba(255,248,230,0.15)';
      ctx.fillRect(px, py, 3, 1.5);
    }

    // Glossy cross packing-tape strips (brighter -> smoother roughness)
    ctx.fillStyle = oklchCss(0.86, 0.07, 86);
    ctx.fillRect(w * 0.43, 0, w * 0.14, h);
    ctx.fillRect(0, h * 0.44, w, h * 0.12);

    // Pure geometric star stamp in corner (zero text/numbers!)
    ctx.fillStyle = oklchCss(0.58, 0.18, 28);
    const sx = w * 0.22;
    const sy = h * 0.22;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const ang = (k * Math.PI) / 5 - Math.PI / 2;
      const rad = k % 2 === 0 ? 24 : 11;
      const px = sx + Math.cos(ang) * rad;
      const py = sy + Math.sin(ang) * rad;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    return deriveMapsFromColorCanvas(c, {
      bumpGain: 1.15,
      roughBase: 176,
      roughSpan: 95,
      microGrain: 12,
      repeatX: 1,
      repeatY: 1,
      seed: 808
    });
  }

  // Grounded radial AO contact shadow texture (256x256)
  function generateContactShadowTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
    g.addColorStop(0.0, 'rgba(14, 20, 36, 0.58)');
    g.addColorStop(0.45, 'rgba(16, 24, 42, 0.34)');
    g.addColorStop(0.78, 'rgba(18, 26, 46, 0.10)');
    g.addColorStop(1.0, 'rgba(18, 26, 46, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  // Complete Material Registry — guarantees every PBR material has map, bumpMap, roughnessMap
  function buildMaterialLibrary() {
    const texSets = {
      asphalt_1024: generateAsphaltRoadTexture(1024, 1024),
      grass_1024: generateGrassSoilTexture(1024, 1024),
      brick_terracotta_512: generateBrickStoneTexture(512, 512, 34, 0.58, 0.14),
      stone_cream_512: generateBrickStoneTexture(512, 512, 78, 0.77, 0.055),
      wood_512: generateWoodGrainTexture(512, 512),
      fabric_plain_512: generateFabricCanvasTexture(512, 512, false),
      fabric_striped_512: generateFabricCanvasTexture(512, 512, true),
      metal_512: generateBrushedMetalTexture(512, 512),
      water_512: generateWaterRippleTexture(512, 512),
      cardboard_512: generateCardboardParcelTexture(512, 512)
    };

    const registry = {};
    const tableLog = [];

    function registerPBR(name, texKey, params) {
      const set = texSets[texKey];
      const mat = new THREE.MeshStandardMaterial(Object.assign({
        map: set.map,
        bumpMap: set.bumpMap,
        roughnessMap: set.roughnessMap,
        bumpScale: 0.035,
        roughness: 0.75,
        metalness: 0.04,
        envMapIntensity: 1.0
      }, params));
      mat.name = name;
      registry[name] = mat;
      tableLog.push({
        name: name,
        texKey: texKey,
        hasMap: !!mat.map,
        hasBump: !!mat.bumpMap,
        hasRough: !!mat.roughnessMap,
        roughness: mat.roughness,
        metalness: mat.metalness
      });
      return mat;
    }

    // 1. Road & Rubber
    registerPBR('mat_road_asphalt', 'asphalt_1024', {
      color: oklchThreeColor(0.92, 0.01, 250),
      bumpScale: 0.045,
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.75
    });
    registerPBR('mat_rubber_wheel', 'asphalt_1024', {
      color: oklchThreeColor(0.32, 0.03, 255),
      bumpScale: 0.025,
      roughness: 0.78,
      metalness: 0.08
    });

    // 2. Terrain Grass & Foliage
    registerPBR('mat_terrain_grass', 'grass_1024', {
      color: oklchThreeColor(0.95, 0.02, 138),
      bumpScale: 0.05,
      roughness: 0.90,
      metalness: 0.02,
      vertexColors: true
    });
    registerPBR('mat_foliage_hedge', 'grass_1024', {
      color: oklchThreeColor(0.76, 0.14, 142),
      bumpScale: 0.06,
      roughness: 0.84,
      metalness: 0.02
    });

    // 3. Masonry Walls & Roofs
    registerPBR('mat_wall_terracotta', 'brick_terracotta_512', {
      color: oklchThreeColor(0.94, 0.03, 34),
      bumpScale: 0.055,
      roughness: 0.86,
      metalness: 0.02
    });
    registerPBR('mat_wall_cream_stone', 'stone_cream_512', {
      color: oklchThreeColor(0.96, 0.02, 82),
      bumpScale: 0.045,
      roughness: 0.84,
      metalness: 0.02
    });
    registerPBR('mat_roof_slate', 'brick_terracotta_512', {
      color: oklchThreeColor(0.46, 0.09, 252),
      bumpScale: 0.05,
      roughness: 0.72,
      metalness: 0.12
    });
    registerPBR('mat_roof_coral', 'brick_terracotta_512', {
      color: oklchThreeColor(0.62, 0.16, 32),
      bumpScale: 0.05,
      roughness: 0.74,
      metalness: 0.08
    });

    // 4. Woodwork
    registerPBR('mat_wood_warm', 'wood_512', {
      color: oklchThreeColor(0.92, 0.04, 66),
      bumpScale: 0.04,
      roughness: 0.68,
      metalness: 0.03
    });
    registerPBR('mat_wood_dark', 'wood_512', {
      color: oklchThreeColor(0.48, 0.08, 54),
      bumpScale: 0.045,
      roughness: 0.74,
      metalness: 0.04
    });

    // 5. Fabrics, Characters & Dog Coat
    registerPBR('mat_fabric_uniform', 'fabric_plain_512', {
      color: oklchThreeColor(0.62, 0.17, 248), // Cobalt courier jacket
      bumpScale: 0.025,
      roughness: 0.80,
      metalness: 0.03
    });
    registerPBR('mat_fabric_cap', 'fabric_plain_512', {
      color: oklchThreeColor(0.76, 0.17, 78), // Sunny courier helmet/cap
      bumpScale: 0.02,
      roughness: 0.55,
      metalness: 0.08
    });
    registerPBR('mat_fabric_awning', 'fabric_striped_512', {
      color: oklchThreeColor(0.98, 0.01, 90),
      bumpScale: 0.03,
      roughness: 0.82,
      metalness: 0.02,
      side: THREE.DoubleSide
    });
    registerPBR('mat_skin_character', 'fabric_plain_512', {
      color: oklchThreeColor(0.82, 0.08, 58),
      bumpScale: 0.008,
      roughness: 0.64,
      metalness: 0.02
    });
    registerPBR('mat_fur_dog', 'fabric_plain_512', {
      color: oklchThreeColor(0.72, 0.12, 68),
      bumpScale: 0.03,
      roughness: 0.86,
      metalness: 0.01
    });

    // 6. Metals (Vans, Drones, Mailboxes, Lamps, Accents)
    registerPBR('mat_metal_van_teal', 'metal_512', {
      color: oklchThreeColor(0.66, 0.13, 204),
      bumpScale: 0.018,
      roughness: 0.26,
      metalness: 0.76,
      envMapIntensity: 1.45
    });
    registerPBR('mat_metal_van_amber', 'metal_512', {
      color: oklchThreeColor(0.74, 0.16, 76),
      bumpScale: 0.018,
      roughness: 0.28,
      metalness: 0.72,
      envMapIntensity: 1.45
    });
    registerPBR('mat_metal_drone', 'metal_512', {
      color: oklchThreeColor(0.78, 0.08, 255),
      bumpScale: 0.02,
      roughness: 0.22,
      metalness: 0.86,
      envMapIntensity: 1.65
    });
    registerPBR('mat_metal_crimson', 'metal_512', {
      color: oklchThreeColor(0.58, 0.20, 27), // Cheerful red mailboxes & skate trucks
      bumpScale: 0.018,
      roughness: 0.30,
      metalness: 0.74,
      envMapIntensity: 1.4
    });
    registerPBR('mat_accent_gold', 'metal_512', {
      color: oklchThreeColor(0.83, 0.16, 86),
      bumpScale: 0.015,
      roughness: 0.24,
      metalness: 0.80,
      envMapIntensity: 1.6
    });

    // 7. Water & Glass
    registerPBR('mat_water_puddle', 'water_512', {
      color: oklchThreeColor(0.72, 0.11, 232),
      bumpScale: 0.032,
      roughness: 0.07,
      metalness: 0.18,
      envMapIntensity: 1.95,
      transparent: true,
      opacity: 0.88
    });
    registerPBR('mat_glass_window', 'water_512', {
      color: oklchThreeColor(0.80, 0.09, 224),
      bumpScale: 0.008,
      roughness: 0.09,
      metalness: 0.28,
      envMapIntensity: 2.0
    });

    // 8. Cardboard Parcels & Empty Boxes (3 branch types!)
    registerPBR('mat_parcel_kraft', 'cardboard_512', {
      color: oklchThreeColor(0.95, 0.02, 76),
      bumpScale: 0.035,
      roughness: 0.76,
      metalness: 0.04
    });
    registerPBR('mat_parcel_berry', 'cardboard_512', {
      color: oklchThreeColor(0.74, 0.16, 16), // Left Dog Alley round hatbox parcel
      bumpScale: 0.035,
      roughness: 0.72,
      metalness: 0.05
    });
    registerPBR('mat_parcel_turquoise', 'cardboard_512', {
      color: oklchThreeColor(0.76, 0.13, 186), // Right Drone Arcade tube parcel
      bumpScale: 0.035,
      roughness: 0.72,
      metalness: 0.05
    });

    // Auxiliary contact shadow decal material
    const contactShadowTex = generateContactShadowTexture();
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    contactShadowMat.name = 'mat_contact_ao';

    return {
      mats: registry,
      texSets: texSets,
      contactShadowMat: contactShadowMat,
      tableLog: tableLog
    };
  }

  global.SkateTextures = {
    oklchToRgb255: oklchToRgb255,
    oklchCss: oklchCss,
    oklchThreeColor: oklchThreeColor,
    buildMaterialLibrary: buildMaterialLibrary
  };
})(window);
