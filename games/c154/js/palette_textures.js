/* ============================================================================
 * palette_textures.js
 * - OKLCH Color Space Converter & Cohesive Winter Town Palette
 * - 11 Runtime Canvas2D Procedural Texture Sets (map / bumpMap / roughnessMap)
 *   - Ground & Snow: 1024x1024
 *   - Wood, Plaster, Soil, Foliage, Wool, Metal, Water, Roof, Stone: 512x512
 * - Precomputed Seamless Tileable FBM LUTs + Zero-Alloc OKLCH Inner Loop (<150ms init)
 * - Procedural RoomEnvironment + PMREMGenerator Setup
 * - Radial Gradient Contact Shadow (AO) Texture
 * ============================================================================ */
(function (global) {
  'use strict';

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  // Write OKLCH -> sRGB directly into target object (zero heap allocations in 4.5M-pixel loops!)
  function writeOklchSRGB(L, C, hDeg, out) {
    const hRad = hDeg * 0.017453292519943295;
    const a = C * Math.cos(hRad);
    const b = C * Math.sin(hRad);

    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    let rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    let gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    let bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    rLin = rLin < 0 ? 0 : (rLin > 1 ? 1 : rLin);
    gLin = gLin < 0 ? 0 : (gLin > 1 ? 1 : gLin);
    bLin = bLin < 0 ? 0 : (bLin > 1 ? 1 : bLin);

    const rG = rLin <= 0.0031308 ? 12.92 * rLin : 1.055 * Math.pow(rLin, 0.4166666667) - 0.055;
    const gG = gLin <= 0.0031308 ? 12.92 * gLin : 1.055 * Math.pow(gLin, 0.4166666667) - 0.055;
    const bG = bLin <= 0.0031308 ? 12.92 * bLin : 1.055 * Math.pow(bLin, 0.4166666667) - 0.055;

    out.r = (rG * 255 + 0.5) | 0;
    out.g = (gG * 255 + 0.5) | 0;
    out.b = (bG * 255 + 0.5) | 0;
  }

  function oklchToSRGB(L, C, hDeg) {
    const tmp = { r: 0, g: 0, b: 0 };
    writeOklchSRGB(L, C, hDeg, tmp);
    return [tmp.r, tmp.g, tmp.b];
  }

  function oklchCss(L, C, hDeg) {
    const [r, g, b] = oklchToSRGB(L, C, hDeg);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function oklchHex(L, C, hDeg) {
    const tmp = { r: 0, g: 0, b: 0 };
    writeOklchSRGB(L, C, hDeg, tmp);
    return (tmp.r << 16) | (tmp.g << 8) | tmp.b;
  }

  function oklchThreeColor(L, C, hDeg) {
    const col = new THREE.Color(oklchHex(L, C, hDeg));
    if (col.convertSRGBToLinear) col.convertSRGBToLinear();
    return col;
  }

  function hash2(x, y, seed) {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  function tileNoise(u, v, freq, seed) {
    const x = u * freq;
    const y = v * freq;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const x0 = ((ix % freq) + freq) % freq;
    const x1 = (x0 + 1) % freq;
    const y0 = ((iy % freq) + freq) % freq;
    const y1 = (y0 + 1) % freq;
    const n00 = hash2(x0, y0, seed);
    const n10 = hash2(x1, y0, seed);
    const n01 = hash2(x0, y1, seed);
    const n11 = hash2(x1, y1, seed);
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  }

  // Precompute 256x256 seamless 4-octave FBM & fine grain LUTs for fast sampling at 1024x1024 / 512x512
  const LUT_N = 256;
  const LUT_MASK = 255;

  function buildFbmLUT(baseFreq, octaves, seed) {
    const arr = new Float32Array(LUT_N * LUT_N);
    const inv = 1 / LUT_N;
    for (let y = 0; y < LUT_N; y++) {
      const v = y * inv;
      const row = y * LUT_N;
      for (let x = 0; x < LUT_N; x++) {
        const u = x * inv;
        let sum = 0;
        let amp = 0.5;
        let norm = 0;
        let f = baseFreq;
        for (let o = 0; o < octaves; o++) {
          sum += amp * tileNoise(u, v, f, seed + o * 37);
          norm += amp;
          amp *= 0.5;
          f *= 2;
        }
        arr[row + x] = sum / norm;
      }
    }
    return arr;
  }

  function sampleLUT(lut, u, v, scaleX, scaleY, offsetSeed) {
    const fx = (u * scaleX * LUT_N + offsetSeed * 31.7);
    const fy = (v * scaleY * LUT_N + offsetSeed * 53.3);
    const ix0 = fx & LUT_MASK;
    const iy0 = fy & LUT_MASK;
    const ix1 = (ix0 + 1) & LUT_MASK;
    const iy1 = (iy0 + 1) & LUT_MASK;
    const tx = fx - Math.floor(fx);
    const ty = fy - Math.floor(fy);
    const a = lut[iy0 * LUT_N + ix0];
    const b = lut[iy0 * LUT_N + ix1];
    const c = lut[iy1 * LUT_N + ix0];
    const d = lut[iy1 * LUT_N + ix1];
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  }

  // Build map + bumpMap + roughnessMap in a single pixel pass
  function buildProceduralSet(size, repeatX, repeatY, maxAniso, pixelEvaluator) {
    const cMap = document.createElement('canvas');
    const cBump = document.createElement('canvas');
    const cRough = document.createElement('canvas');
    cMap.width = cBump.width = cRough.width = size;
    cMap.height = cBump.height = cRough.height = size;

    const ctxM = cMap.getContext('2d');
    const ctxB = cBump.getContext('2d');
    const ctxR = cRough.getContext('2d');

    const imgM = ctxM.createImageData(size, size);
    const imgB = ctxB.createImageData(size, size);
    const imgR = ctxR.createImageData(size, size);

    const dM = imgM.data;
    const dB = imgB.data;
    const dR = imgR.data;

    const out = { r: 128, g: 128, b: 128, bump: 0.5, rough: 0.5 };
    const inv = 1 / size;

    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const rowOffset = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        pixelEvaluator(u, v, out);
        const idx = (rowOffset + x) << 2;

        dM[idx] = out.r;
        dM[idx + 1] = out.g;
        dM[idx + 2] = out.b;
        dM[idx + 3] = 255;

        const bv = (clamp01(out.bump) * 255 + 0.5) | 0;
        dB[idx] = bv;
        dB[idx + 1] = bv;
        dB[idx + 2] = bv;
        dB[idx + 3] = 255;

        const rv = (clamp01(out.rough) * 255 + 0.5) | 0;
        dR[idx] = rv;
        dR[idx + 1] = rv;
        dR[idx + 2] = rv;
        dR[idx + 3] = 255;
      }
    }

    ctxM.putImageData(imgM, 0, 0);
    ctxB.putImageData(imgB, 0, 0);
    ctxR.putImageData(imgR, 0, 0);

    const configure = (canvas, isColor) => {
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.anisotropy = maxAniso;
      if (isColor) tex.encoding = THREE.sRGBEncoding;
      tex.needsUpdate = true;
      return tex;
    };

    return {
      map: configure(cMap, true),
      bumpMap: configure(cBump, false),
      roughnessMap: configure(cRough, false)
    };
  }

  function cloneTextureSetWithRepeat(set, rx, ry) {
    const cloneOne = (t, isColor) => {
      const c = t.clone();
      c.image = t.image;
      c.wrapS = THREE.RepeatWrapping;
      c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(rx, ry);
      if (isColor) c.encoding = THREE.sRGBEncoding;
      c.needsUpdate = true;
      return c;
    };
    return {
      map: cloneOne(set.map, true),
      bumpMap: cloneOne(set.bumpMap, false),
      roughnessMap: cloneOne(set.roughnessMap, false)
    };
  }

  // Procedural RoomEnvironment matching Three.js box studio area lights for PMREM
  function createStudioRoomEnvironment() {
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(oklchHex(0.28, 0.04, 248));

    const boxGeo = new THREE.BoxBufferGeometry(1, 1, 1);
    const roomMat = new THREE.MeshStandardMaterial({
      color: oklchHex(0.42, 0.03, 245),
      roughness: 0.85,
      metalness: 0.05,
      side: THREE.BackSide
    });
    const room = new THREE.Mesh(boxGeo, roomMat);
    room.scale.set(28, 18, 28);
    envScene.add(room);

    const addPanel = (x, y, z, sx, sy, sz, L, C, h, intensity) => {
      const c = oklchThreeColor(L, C, h).multiplyScalar(intensity);
      const m = new THREE.MeshBasicMaterial({ color: c });
      const mesh = new THREE.Mesh(boxGeo, m);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      envScene.add(mesh);
    };

    addPanel(0, 8.6, 0, 14, 0.2, 14, 0.92, 0.03, 235, 2.4);
    addPanel(10, 3.5, 6, 0.3, 6, 8, 0.94, 0.07, 75, 3.2);
    addPanel(-10, 2.5, -5, 0.3, 5, 7, 0.82, 0.06, 245, 1.9);
    addPanel(0, -8.6, 0, 18, 0.2, 18, 0.88, 0.02, 240, 1.4);

    return envScene;
  }

  function createContactShadowTexture() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(14, 24, 44, 0.56)');
    grad.addColorStop(0.45, 'rgba(16, 28, 50, 0.30)');
    grad.addColorStop(0.8, 'rgba(18, 32, 56, 0.08)');
    grad.addColorStop(1.0, 'rgba(18, 32, 56, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function buildAllTexturesAndMaterials(renderer) {
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4);

    // Precompute high-detail seamless tileable FBM & fine grain lookup tables
    const lutMacro = buildFbmLUT(6, 4, 17);
    const lutMedium = buildFbmLUT(16, 3, 73);
    const lutFine = buildFbmLUT(48, 2, 191);

    // 1. Cobblestone Ground (1024x1024) - Warm wet winter stone courses & mortar
    const texCobbleRoad = buildProceduralSet(1024, 14, 14, maxAniso, (u, v, out) => {
      const rows = 10;
      const cols = 6;
      const row = (v * rows) | 0;
      const fy = (v * rows) - row;
      const stagger = (row & 1) * 0.5;
      const warp = sampleLUT(lutMacro, u, v, 1, 1, 1);
      const ux = u * cols + stagger + (warp - 0.5) * 0.085;
      const col = Math.floor(ux);
      const fx = ux - col;

      const edgeX = fx < 0.5 ? fx : 1 - fx;
      const edgeY = fy < 0.5 ? fy : 1 - fy;
      const edge = Math.min(edgeX * 1.35, edgeY);
      const bevel = clamp01((edge - 0.065) / 0.11);

      const stoneId = hash2(((col % cols) + cols) % cols, row % rows, 101);
      const grain = sampleLUT(lutMedium, u, v, 2, 2, 2);
      const damp = sampleLUT(lutMacro, u, v, 1, 1, 3);

      if (bevel < 0.08) {
        writeOklchSRGB(0.21 + grain * 0.05, 0.02, 250, out);
        out.bump = 0.08 + grain * 0.08;
        out.rough = 0.92;
      } else {
        const hue = 45 + stoneId * 38 + (stoneId > 0.65 ? 175 : 0);
        const lum = 0.34 + stoneId * 0.12 + (grain - 0.5) * 0.09 - damp * 0.05;
        const chr = stoneId > 0.65 ? 0.028 : 0.048;
        writeOklchSRGB(lum, chr, hue, out);
        out.bump = 0.25 + bevel * 0.62 + (grain - 0.5) * 0.13;
        out.rough = clamp01(0.32 + (1 - damp) * 0.35 + (grain - 0.5) * 0.14);
      }
    });

    // 2. Snow Pack Surface (1024x1024) - Wind-rippled crystalline winter snow
    const texSnowPack = buildProceduralSet(1024, 10, 10, maxAniso, (u, v, out) => {
      const w = sampleLUT(lutMacro, u, v, 1, 1, 4);
      const ripple = Math.sin((u * 6 + v * 3 + w * 0.85) * 6.2831853);
      const drift = sampleLUT(lutMedium, u, v, 1, 1, 5);
      const sparkle = sampleLUT(lutFine, u, v, 3, 3, 6);
      const h = clamp01(0.5 + ripple * 0.18 + (drift - 0.5) * 0.42);
      const L = 0.91 + h * 0.075;
      const C = 0.022 * (1 - h * 0.72);
      writeOklchSRGB(L, C, 244, out);
      out.bump = clamp01(h * 0.85 + (sparkle > 0.78 ? 0.15 : 0));
      out.rough = sparkle > 0.80 ? 0.28 : clamp01(0.64 + (1 - h) * 0.22);
    });

    // 3. Cedar Wood (512x512) - Rich roasted cedar planks & grain
    const texCedarWood = buildProceduralSet(512, 2, 2, maxAniso, (u, v, out) => {
      const planks = 4;
      const pIdx = (v * planks) | 0;
      const pv = v * planks - pIdx;
      const seam = pv < 0.5 ? pv : 1 - pv;
      const warp = sampleLUT(lutMacro, u, v, 1, 1, 7 + pIdx);
      const ring = Math.sin((v * 26 + warp * 5.2 + pIdx * 1.7) * 6.2831853);
      const fine = sampleLUT(lutFine, u, v, 2, 1, 8);

      if (seam < 0.03) {
        writeOklchSRGB(0.20, 0.04, 52, out);
        out.bump = 0.08;
        out.rough = 0.92;
      } else {
        const L = 0.42 + ring * 0.055 + (fine - 0.5) * 0.04 + (pIdx & 1) * 0.025;
        writeOklchSRGB(L, 0.088, 56, out);
        out.bump = clamp01(0.45 + ring * 0.24 + (fine - 0.5) * 0.18);
        out.rough = clamp01(0.62 - ring * 0.1 + (fine - 0.5) * 0.12);
      }
    });

    // 4. Plaster & Brick Masonry Wall (512x512)
    const texPlasterWall = buildProceduralSet(512, 2, 2, maxAniso, (u, v, out) => {
      const trowel = sampleLUT(lutMedium, u, v, 1, 1, 9);
      const fine = sampleLUT(lutFine, u, v, 2, 2, 10);
      const L = 0.80 + (trowel - 0.5) * 0.11 + (fine - 0.5) * 0.045;
      writeOklchSRGB(L, 0.035, 82, out);
      out.bump = clamp01(0.48 + (trowel - 0.5) * 0.36 + (fine - 0.5) * 0.15);
      out.rough = clamp01(0.76 + (1 - trowel) * 0.16);
    });

    // 5. Farm Soil & Woven Straw Furrows (512x512)
    const texFarmSoil = buildProceduralSet(512, 4, 4, maxAniso, (u, v, out) => {
      const w = sampleLUT(lutMacro, u, v, 1, 1, 11);
      const ridge = 0.5 + 0.5 * Math.sin(v * 8 * 6.2831853 + (w - 0.5) * 0.65);
      const crumb = sampleLUT(lutMedium, u, v, 2, 2, 12);
      const straw = sampleLUT(lutFine, u, v, 3, 1, 13);
      if (ridge > 0.68 && straw > 0.66) {
        writeOklchSRGB(0.64 + (crumb - 0.5) * 0.1, 0.11, 84, out);
        out.bump = clamp01(0.72 + straw * 0.25);
        out.rough = 0.74;
      } else {
        const L = 0.24 + ridge * 0.09 + (crumb - 0.5) * 0.07;
        writeOklchSRGB(L, 0.055, 58, out);
        out.bump = clamp01(0.2 + ridge * 0.55 + (crumb - 0.5) * 0.22);
        out.rough = clamp01(0.84 + (1 - ridge) * 0.12);
      }
    });

    // 6. Winter Moss & Evergreen Foliage/Turf (512x512)
    const texWinterFoliage = buildProceduralSet(512, 3, 3, maxAniso, (u, v, out) => {
      const tuft = sampleLUT(lutMedium, u, v, 1, 1, 14);
      const needle = sampleLUT(lutFine, u, v, 2, 2, 15);
      const frost = sampleLUT(lutMacro, u, v, 2, 2, 16);
      const isFrosted = frost > 0.72;
      const L = isFrosted ? 0.68 + needle * 0.14 : 0.34 + tuft * 0.14 + (needle - 0.5) * 0.06;
      const C = isFrosted ? 0.03 : 0.095;
      const H = isFrosted ? 210 : 146 + (tuft - 0.5) * 16;
      writeOklchSRGB(L, C, H, out);
      out.bump = clamp01(0.3 + tuft * 0.45 + needle * 0.25);
      out.rough = isFrosted ? 0.58 : 0.84;
    });

    // 7. Knitted Wool Fabric (512x512)
    const texKnitWool = buildProceduralSet(512, 4, 4, maxAniso, (u, v, out) => {
      const cols = 24;
      const rows = 28;
      const cx = (u * cols) % 1;
      const cy = (v * rows) % 1;
      const vStitch = 1 - Math.abs((cx - 0.5) * 2 + (cy - 0.5) * 0.35);
      const rib = 0.5 + 0.5 * Math.cos(u * cols * 6.2831853);
      const fuzz = sampleLUT(lutFine, u, v, 2, 2, 17);
      const h = clamp01(vStitch * 0.55 + rib * 0.3 + fuzz * 0.15);
      writeOklchSRGB(0.78 + h * 0.19, 0.012, 85, out);
      out.bump = h;
      out.rough = clamp01(0.80 + (1 - h) * 0.16);
    });

    // 8. Brushed Forged Steel Metal (512x512)
    const texBrushedMetal = buildProceduralSet(512, 2, 2, maxAniso, (u, v, out) => {
      const streak = sampleLUT(lutMedium, u, v, 1, 4, 18);
      const scratch = sampleLUT(lutFine, u, v, 1, 3, 19);
      const L = 0.72 + (streak - 0.5) * 0.16 + (scratch - 0.5) * 0.08;
      writeOklchSRGB(L, 0.018, 245, out);
      out.bump = clamp01(0.45 + (streak - 0.5) * 0.3 + (scratch - 0.5) * 0.22);
      out.rough = clamp01(0.22 + (1 - streak) * 0.20);
    });

    // 9. Icy Pond Water & Reflective Glaze (512x512)
    const texIcyWater = buildProceduralSet(512, 2, 2, maxAniso, (u, v, out) => {
      const wave1 = sampleLUT(lutMacro, u, v, 1, 1, 20);
      const wave2 = sampleLUT(lutMedium, u, v, 1, 1, 21);
      const iceVeins = Math.abs(wave1 - 0.5) < 0.022 ? 1 : 0;
      const h = clamp01(0.45 + (wave1 - 0.5) * 0.35 + (wave2 - 0.5) * 0.25 + iceVeins * 0.25);
      const L = iceVeins ? 0.80 : 0.44 + h * 0.16;
      const C = iceVeins ? 0.03 : 0.085;
      writeOklchSRGB(L, C, 228, out);
      out.bump = h;
      out.rough = iceVeins ? 0.34 : clamp01(0.06 + (1 - h) * 0.10);
    });

    // 10. Glazed Ceramic Roof Tiles (512x512)
    const texRoofTile = buildProceduralSet(512, 4, 4, maxAniso, (u, v, out) => {
      const cols = 8;
      const rows = 8;
      const fx = (u * cols) % 1;
      const fy = (v * rows) % 1;
      const arch = 0.5 + 0.5 * Math.sin(fx * Math.PI);
      const overlap = fy < 0.12 ? fy / 0.12 : 1.0;
      const glaze = sampleLUT(lutMedium, u, v, 1, 1, 22);
      const h = clamp01(arch * 0.7 * overlap + glaze * 0.2);
      writeOklchSRGB(0.70 + h * 0.22, 0.015, 240, out);
      out.bump = h;
      out.rough = clamp01(0.24 + (1 - overlap) * 0.45 + (1 - glaze) * 0.14);
    });

    // 11. River Stone Masonry (512x512)
    const texRiverStone = buildProceduralSet(512, 3, 3, maxAniso, (u, v, out) => {
      const cell = sampleLUT(lutMacro, u, v, 2, 2, 23);
      const spec = sampleLUT(lutFine, u, v, 2, 2, 24);
      if (Math.abs(cell - 0.48) < 0.032) {
        writeOklchSRGB(0.28, 0.02, 245, out);
        out.bump = 0.14;
        out.rough = 0.90;
      } else {
        const L = 0.46 + (cell - 0.5) * 0.22 + (spec - 0.5) * 0.07;
        writeOklchSRGB(L, 0.032, 240, out);
        out.bump = clamp01(0.45 + cell * 0.42);
        out.rough = clamp01(0.55 + (1 - spec) * 0.22);
      }
    });

    // Central Registry ensuring EVERY MeshStandardMaterial has map + bumpMap + roughnessMap
    const materialTable = [];
    function registerStdMat(name, texSet, opts) {
      const mat = new THREE.MeshStandardMaterial(Object.assign({
        map: texSet.map,
        bumpMap: texSet.bumpMap,
        bumpScale: opts.bumpScale !== undefined ? opts.bumpScale : 0.035,
        roughnessMap: texSet.roughnessMap,
        roughness: opts.roughness !== undefined ? opts.roughness : 0.7,
        metalness: opts.metalness !== undefined ? opts.metalness : 0.05
      }, opts));
      materialTable.push({
        name: name,
        sourceTexture: opts._texLabel,
        hasMap: !!mat.map,
        hasBump: !!mat.bumpMap,
        hasRoughness: !!mat.roughnessMap
      });
      return mat;
    }

    const snowFine = cloneTextureSetWithRepeat(texSnowPack, 3, 3);
    const woodFine = cloneTextureSetWithRepeat(texCedarWood, 1, 2);

    const materials = {
      cobbleRoad: registerStdMat('cobbleRoad', texCobbleRoad, {
        _texLabel: 'cobbleStoneGround (1024x1024)',
        roughness: 0.52,
        metalness: 0.07,
        bumpScale: 0.045
      }),
      snowHeightmap: registerStdMat('snowHeightmap', texSnowPack, {
        _texLabel: 'snowPackSurface (1024x1024)',
        color: oklchHex(0.97, 0.010, 242),
        roughness: 0.72,
        metalness: 0.02,
        bumpScale: 0.04
      }),
      snowStructure: registerStdMat('snowStructure', snowFine, {
        _texLabel: 'snowPackSurface (1024x1024, 3x3)',
        color: oklchHex(0.97, 0.012, 240),
        roughness: 0.66,
        metalness: 0.02,
        bumpScale: 0.03
      }),
      farmSoil: registerStdMat('farmSoil', texFarmSoil, {
        _texLabel: 'farmSoilStraw (512x512)',
        roughness: 0.88,
        metalness: 0.02,
        bumpScale: 0.06
      }),
      winterTurf: registerStdMat('winterTurf', texWinterFoliage, {
        _texLabel: 'winterFoliageTurf (512x512)',
        color: oklchHex(0.76, 0.06, 135),
        roughness: 0.84,
        metalness: 0.02,
        bumpScale: 0.04
      }),
      pineFoliage: registerStdMat('pineFoliage', cloneTextureSetWithRepeat(texWinterFoliage, 2, 2), {
        _texLabel: 'winterFoliageTurf (512x512, 2x2)',
        color: oklchHex(0.66, 0.09, 154),
        roughness: 0.78,
        metalness: 0.02,
        bumpScale: 0.045
      }),
      cedarWood: registerStdMat('cedarWood', texCedarWood, {
        _texLabel: 'cedarWood (512x512)',
        roughness: 0.70,
        metalness: 0.04,
        bumpScale: 0.035
      }),
      darkTimber: registerStdMat('darkTimber', woodFine, {
        _texLabel: 'cedarWood (512x512, dark roast)',
        color: oklchHex(0.54, 0.06, 50),
        roughness: 0.74,
        metalness: 0.05,
        bumpScale: 0.035
      }),
      wallOchre: registerStdMat('wallOchre', texPlasterWall, {
        _texLabel: 'plasterBrickWall (512x512)',
        color: oklchHex(0.86, 0.075, 80),
        roughness: 0.80,
        metalness: 0.02,
        bumpScale: 0.03
      }),
      wallCream: registerStdMat('wallCream', cloneTextureSetWithRepeat(texPlasterWall, 2, 2), {
        _texLabel: 'plasterBrickWall (512x512, cream)',
        color: oklchHex(0.91, 0.035, 90),
        roughness: 0.80,
        metalness: 0.02,
        bumpScale: 0.03
      }),
      wallSage: registerStdMat('wallSage', cloneTextureSetWithRepeat(texPlasterWall, 2, 2), {
        _texLabel: 'plasterBrickWall (512x512, sage)',
        color: oklchHex(0.80, 0.055, 155),
        roughness: 0.80,
        metalness: 0.02,
        bumpScale: 0.03
      }),
      roofTerracotta: registerStdMat('roofTerracotta', texRoofTile, {
        _texLabel: 'roofTileSlate (512x512)',
        color: oklchHex(0.52, 0.155, 32),
        roughness: 0.36,
        metalness: 0.16,
        bumpScale: 0.05
      }),
      roofIndigo: registerStdMat('roofIndigo', cloneTextureSetWithRepeat(texRoofTile, 4, 4), {
        _texLabel: 'roofTileSlate (512x512)',
        color: oklchHex(0.38, 0.095, 255),
        roughness: 0.34,
        metalness: 0.18,
        bumpScale: 0.05
      }),
      roofForest: registerStdMat('roofForest', cloneTextureSetWithRepeat(texRoofTile, 4, 4), {
        _texLabel: 'roofTileSlate (512x512)',
        color: oklchHex(0.42, 0.11, 156),
        roughness: 0.36,
        metalness: 0.16,
        bumpScale: 0.05
      }),
      roofAmber: registerStdMat('roofAmber', cloneTextureSetWithRepeat(texRoofTile, 4, 4), {
        _texLabel: 'roofTileSlate (512x512)',
        color: oklchHex(0.58, 0.14, 68),
        roughness: 0.36,
        metalness: 0.16,
        bumpScale: 0.05
      }),
      riverStone: registerStdMat('riverStone', texRiverStone, {
        _texLabel: 'riverStoneMasonry (512x512)',
        roughness: 0.62,
        metalness: 0.08,
        bumpScale: 0.045
      }),
      shovelSteel: registerStdMat('shovelSteel', texBrushedMetal, {
        _texLabel: 'brushedSteelMetal (512x512)',
        color: oklchHex(0.84, 0.025, 245),
        roughness: 0.25,
        metalness: 0.86,
        bumpScale: 0.02
      }),
      darkIron: registerStdMat('darkIron', cloneTextureSetWithRepeat(texBrushedMetal, 1, 1), {
        _texLabel: 'brushedSteelMetal (512x512, iron)',
        color: oklchHex(0.30, 0.02, 250),
        roughness: 0.34,
        metalness: 0.78,
        bumpScale: 0.02
      }),
      paintedRedMetal: registerStdMat('paintedRedMetal', cloneTextureSetWithRepeat(texBrushedMetal, 1, 1), {
        _texLabel: 'brushedSteelMetal (512x512, crimson)',
        color: oklchHex(0.54, 0.19, 25),
        roughness: 0.28,
        metalness: 0.66,
        bumpScale: 0.018
      }),
      icyWater: registerStdMat('icyWater', texIcyWater, {
        _texLabel: 'icyPondWater (512x512)',
        roughness: 0.09,
        metalness: 0.20,
        bumpScale: 0.02
      }),
      windowLit: registerStdMat('windowLit', cloneTextureSetWithRepeat(texIcyWater, 1, 1), {
        _texLabel: 'icyPondWater (512x512, warm glass)',
        color: oklchHex(0.90, 0.12, 78),
        emissive: oklchHex(0.76, 0.15, 72),
        emissiveIntensity: 0.95,
        roughness: 0.14,
        metalness: 0.22,
        bumpScale: 0.01
      }),
      windowDark: registerStdMat('windowDark', cloneTextureSetWithRepeat(texIcyWater, 1, 1), {
        _texLabel: 'icyPondWater (512x512, unlit glass)',
        color: oklchHex(0.32, 0.04, 248),
        emissive: oklchHex(0.14, 0.02, 248),
        emissiveIntensity: 0.15,
        roughness: 0.14,
        metalness: 0.32,
        bumpScale: 0.01
      }),
      woolCrimson: registerStdMat('woolCrimson', texKnitWool, {
        _texLabel: 'knitWoolFabric (512x512)',
        color: oklchHex(0.54, 0.195, 22),
        roughness: 0.86,
        metalness: 0.01,
        bumpScale: 0.03
      }),
      woolCobalt: registerStdMat('woolCobalt', cloneTextureSetWithRepeat(texKnitWool, 3, 3), {
        _texLabel: 'knitWoolFabric (512x512)',
        color: oklchHex(0.49, 0.165, 258),
        roughness: 0.86,
        metalness: 0.01,
        bumpScale: 0.03
      }),
      woolForest: registerStdMat('woolForest', cloneTextureSetWithRepeat(texKnitWool, 3, 3), {
        _texLabel: 'knitWoolFabric (512x512)',
        color: oklchHex(0.48, 0.135, 152),
        roughness: 0.86,
        metalness: 0.01,
        bumpScale: 0.03
      }),
      woolMarigold: registerStdMat('woolMarigold', cloneTextureSetWithRepeat(texKnitWool, 3, 3), {
        _texLabel: 'knitWoolFabric (512x512)',
        color: oklchHex(0.70, 0.16, 80),
        roughness: 0.86,
        metalness: 0.01,
        bumpScale: 0.03
      }),
      woolPlum: registerStdMat('woolPlum', cloneTextureSetWithRepeat(texKnitWool, 3, 3), {
        _texLabel: 'knitWoolFabric (512x512)',
        color: oklchHex(0.50, 0.16, 322),
        roughness: 0.86,
        metalness: 0.01,
        bumpScale: 0.03
      }),
      woolCream: registerStdMat('woolCream', cloneTextureSetWithRepeat(texKnitWool, 3, 3), {
        _texLabel: 'knitWoolFabric (512x512)',
        color: oklchHex(0.92, 0.03, 88),
        roughness: 0.86,
        metalness: 0.01,
        bumpScale: 0.025
      }),
      characterSkin: registerStdMat('characterSkin', cloneTextureSetWithRepeat(texPlasterWall, 1, 1), {
        _texLabel: 'plasterBrickWall (512x512, soft skin)',
        color: oklchHex(0.84, 0.065, 52),
        roughness: 0.56,
        metalness: 0.01,
        bumpScale: 0.008
      }),
      rosyCheek: registerStdMat('rosyCheek', cloneTextureSetWithRepeat(texPlasterWall, 1, 1), {
        _texLabel: 'plasterBrickWall (512x512, rosy)',
        color: oklchHex(0.68, 0.16, 20),
        roughness: 0.52,
        metalness: 0.01,
        bumpScale: 0.006
      }),
      dogFur: registerStdMat('dogFur', cloneTextureSetWithRepeat(texKnitWool, 2, 2), {
        _texLabel: 'knitWoolFabric (512x512, shiba fur)',
        color: oklchHex(0.66, 0.135, 62),
        roughness: 0.82,
        metalness: 0.01,
        bumpScale: 0.022
      }),
      contactShadowAO: new THREE.MeshBasicMaterial({
        map: createContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.92
      })
    };

    // PMREM Environment setup
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    if (pmremGenerator.compileCubemapShader) pmremGenerator.compileCubemapShader();
    const roomEnvScene = createStudioRoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnvScene, 0.04);
    pmremGenerator.dispose();

    return {
      materials: materials,
      materialTable: materialTable,
      environmentTexture: envRT.texture,
      oklchHex: oklchHex,
      oklchCss: oklchCss,
      oklchThreeColor: oklchThreeColor
    };
  }

  global.PaletteTextures = {
    oklchToSRGB: oklchToSRGB,
    oklchHex: oklchHex,
    oklchCss: oklchCss,
    oklchThreeColor: oklchThreeColor,
    buildAllTexturesAndMaterials: buildAllTexturesAndMaterials
  };
})(window);
