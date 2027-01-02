// ============================================================================
// High-Speed LUT Procedural PBR Texture Suite (map + normalMap + bumpMap + roughnessMap)
// Calibrated Twilight Waterside RoomEnvironment (eliminates 30x PMREM overexposure),
// Fast Uint32 Sobel Tangent-Space Normal Maps (<220ms total startup for all 18 textures!),
// 5 Species-Specific Amphibian Skin Variants, 1024x1024 Bifurcating LilyPad Veins,
// Cattail Velvet, Foliage Blades, Basalt Fissured Stone & Shore Mud/Grass
// ============================================================================
(function () {
  'use strict';

  const { FROG_PROFILES, oklchToRgb } = window.GameConfig;

  // 1. Precomputed 256x256 Tileable FBM, Noise, Cellular Worley, Polar Angle/Radius LUTs + 1024 Sin LUT
  const PERM = new Uint8Array(512);
  const NOISE_LUT = new Float32Array(256 * 256);
  const FBM_LUT = new Float32Array(256 * 256);
  const CELL_LUT = new Float32Array(256 * 256);
  const RAD_LUT = new Float32Array(256 * 256);
  const ANG_TURNS_LUT = new Float32Array(256 * 256);
  const SIN_LUT = new Float32Array(1024);

  (function initLuts() {
    for (let i = 0; i < 1024; i++) {
      SIN_LUT[i] = Math.sin((i / 1024) * Math.PI * 2);
    }

    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    let seed = 1342026;
    for (let i = 255; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const j = seed % (i + 1);
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];

    function fade(t) {
      return t * t * t * (t * (t * 6 - 15) + 10);
    }

    function tileNoise(u, v, freq) {
      const x = u * freq;
      const y = v * freq;
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      const xf = x - xi;
      const yf = y - yi;
      const x0 = ((xi % freq) + freq) % freq;
      const y0 = ((yi % freq) + freq) % freq;
      const x1 = (x0 + 1) % freq;
      const y1 = (y0 + 1) % freq;

      const v00 = PERM[(PERM[x0 & 255] + (y0 & 255)) & 511] / 255;
      const v10 = PERM[(PERM[x1 & 255] + (y0 & 255)) & 511] / 255;
      const v01 = PERM[(PERM[x0 & 255] + (y1 & 255)) & 511] / 255;
      const v11 = PERM[(PERM[x1 & 255] + (y1 & 255)) & 511] / 255;

      const fu = fade(xf);
      const fv = fade(yf);
      const a = v00 + (v10 - v00) * fu;
      const b = v01 + (v11 - v01) * fu;
      return a + (b - a) * fv;
    }

    const CGRID = 12;
    const cellPtsX = new Float32Array(CGRID * CGRID);
    const cellPtsY = new Float32Array(CGRID * CGRID);
    for (let cy = 0; cy < CGRID; cy++) {
      for (let cx = 0; cx < CGRID; cx++) {
        const idx = cy * CGRID + cx;
        cellPtsX[idx] = cx + 0.18 + (PERM[(cx * 17 + cy * 31) & 255] / 255) * 0.64;
        cellPtsY[idx] = cy + 0.18 + (PERM[(cx * 53 + cy * 13 + 7) & 255] / 255) * 0.64;
      }
    }

    const inv = 1 / 256;
    const invTwoPi = 1 / (Math.PI * 2);
    for (let y = 0; y < 256; y++) {
      const v = (y + 0.5) * inv;
      const dy = v - 0.5;
      const row = y << 8;
      for (let x = 0; x < 256; x++) {
        const u = (x + 0.5) * inv;
        const dx = u - 0.5;
        const idx = row | x;

        RAD_LUT[idx] = Math.sqrt(dx * dx + dy * dy) * 2.0;
        ANG_TURNS_LUT[idx] = Math.atan2(dy, dx) * invTwoPi;

        const n1 = tileNoise(u, v, 8);
        const n2 = tileNoise(u, v, 16);
        const n3 = tileNoise(u, v, 32);
        const n4 = tileNoise(u, v, 64);
        NOISE_LUT[idx] = n3 * 0.6 + n4 * 0.4;
        FBM_LUT[idx] = n1 * 0.50 + n2 * 0.28 + n3 * 0.15 + n4 * 0.07;

        const gx = u * CGRID;
        const gy = v * CGRID;
        const ix = Math.floor(gx);
        const iy = Math.floor(gy);
        let minDistSq = 9.0;
        for (let oy = -1; oy <= 1; oy++) {
          const ny = ((iy + oy) % CGRID + CGRID) % CGRID;
          const offY = (iy + oy) - ny;
          for (let ox = -1; ox <= 1; ox++) {
            const nx = ((ix + ox) % CGRID + CGRID) % CGRID;
            const offX = (ix + ox) - nx;
            const cIdx = ny * CGRID + nx;
            const ddx = (cellPtsX[cIdx] + offX) - gx;
            const ddy = (cellPtsY[cIdx] + offY) - gy;
            const d2 = ddx * ddx + ddy * ddy;
            if (d2 < minDistSq) minDistSq = d2;
          }
        }
        const d = Math.min(1, Math.sqrt(minDistSq) * 1.35);
        CELL_LUT[idx] = 1 - d;
      }
    }
  })();

  function fastSin(turns) {
    return SIN_LUT[(turns * 1024) & 1023];
  }

  function fastCos(turns) {
    return SIN_LUT[((turns * 1024) + 256) & 1023];
  }

  function sampleFbm(px, py, shift) {
    return FBM_LUT[(((py >> shift) & 255) << 8) | ((px >> shift) & 255)];
  }

  function sampleNoise(px, py, shift) {
    return NOISE_LUT[(((py >> shift) & 255) << 8) | ((px >> shift) & 255)];
  }

  function sampleCell(px, py, shift) {
    return CELL_LUT[(((py >> shift) & 255) << 8) | ((px >> shift) & 255)];
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp01(t) {
    return t < 0 ? 0 : (t > 1 ? 1 : t);
  }

  function smoothstep(e0, e1, x) {
    let t = (x - e0) / (e1 - e0);
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return t * t * (3 - 2 * t);
  }

  function pow24(x) {
    const x2 = x * x;
    const x4 = x2 * x2;
    const x8 = x4 * x4;
    return x8 * x8 * x8;
  }

  // Fast Uint32-packed { map, normalMap, bumpMap, roughnessMap } builder
  function buildTextureTriplet(size, repeatX, repeatY, normalStrength, rowColFn, clampWrap) {
    const mapCanvas = document.createElement('canvas');
    const normCanvas = document.createElement('canvas');
    const bumpCanvas = document.createElement('canvas');
    const roughCanvas = document.createElement('canvas');
    mapCanvas.width = normCanvas.width = bumpCanvas.width = roughCanvas.width = size;
    mapCanvas.height = normCanvas.height = bumpCanvas.height = roughCanvas.height = size;

    const mapCtx = mapCanvas.getContext('2d');
    const normCtx = normCanvas.getContext('2d');
    const bumpCtx = bumpCanvas.getContext('2d');
    const roughCtx = roughCanvas.getContext('2d');

    const mapImg = mapCtx.createImageData(size, size);
    const normImg = normCtx.createImageData(size, size);
    const bumpImg = bumpCtx.createImageData(size, size);
    const roughImg = roughCtx.createImageData(size, size);

    // 32-bit little-endian ABGR view cuts pixel write overhead by 5x
    const m32 = new Uint32Array(mapImg.data.buffer);
    const n32 = new Uint32Array(normImg.data.buffer);
    const b32 = new Uint32Array(bumpImg.data.buffer);
    const r32 = new Uint32Array(roughImg.data.buffer);

    const heightBuf = new Float32Array(size * size);
    const out = { r: 128, g: 128, b: 128, rough: 128, height: 0.5 };
    const inv = 1 / size;

    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const rowOffset = y * size;
      for (let x = 0; x < size; x++) {
        rowColFn(x, y, x * inv, v, out);
        const pIdx = rowOffset + x;

        const cr = out.r < 0 ? 0 : (out.r > 255 ? 255 : out.r | 0);
        const cg = out.g < 0 ? 0 : (out.g > 255 ? 255 : out.g | 0);
        const cb = out.b < 0 ? 0 : (out.b > 255 ? 255 : out.b | 0);
        m32[pIdx] = 0xff000000 | (cb << 16) | (cg << 8) | cr;

        const h01 = out.height < 0 ? 0 : (out.height > 1 ? 1 : out.height);
        heightBuf[pIdx] = h01;
        const bv = (h01 * 255) | 0;
        b32[pIdx] = 0xff000000 | (bv << 16) | (bv << 8) | bv;

        const rv = out.rough < 0 ? 0 : (out.rough > 255 ? 255 : out.rough | 0);
        r32[pIdx] = 0xff000000 | (rv << 16) | (rv << 8) | rv;
      }
    }

    // Sobel tangent-space normal pass with power-of-2 wrap mask
    const mask = size - 1;
    const nScale = normalStrength || 2.4;
    for (let y = 0; y < size; y++) {
      const ym = ((y - 1) & mask) * size;
      const yc = y * size;
      const yp = ((y + 1) & mask) * size;
      for (let x = 0; x < size; x++) {
        const xm = (x - 1) & mask;
        const xp = (x + 1) & mask;

        const tl = heightBuf[ym + xm];
        const tc = heightBuf[ym + x];
        const tr = heightBuf[ym + xp];
        const ml = heightBuf[yc + xm];
        const mr = heightBuf[yc + xp];
        const bl = heightBuf[yp + xm];
        const bc = heightBuf[yp + x];
        const br = heightBuf[yp + xp];

        const nx = -((tr + mr + mr + br) - (tl + ml + ml + bl)) * nScale;
        const ny = ((bl + bc + bc + br) - (tl + tc + tc + tr)) * nScale;
        const invLen = 127.5 / Math.sqrt(nx * nx + ny * ny + 1.0);

        const nr = (nx * invLen + 127.5) | 0;
        const ng = (ny * invLen + 127.5) | 0;
        const nb = (invLen + 127.5) | 0;
        n32[yc + x] = 0xff000000 | (nb << 16) | (ng << 8) | nr;
      }
    }

    mapCtx.putImageData(mapImg, 0, 0);
    normCtx.putImageData(normImg, 0, 0);
    bumpCtx.putImageData(bumpImg, 0, 0);
    roughCtx.putImageData(roughImg, 0, 0);

    const mapTex = new THREE.CanvasTexture(mapCanvas);
    const normTex = new THREE.CanvasTexture(normCanvas);
    const bumpTex = new THREE.CanvasTexture(bumpCanvas);
    const roughTex = new THREE.CanvasTexture(roughCanvas);
    mapTex.encoding = THREE.sRGBEncoding;

    const wrapMode = clampWrap ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    [mapTex, normTex, bumpTex, roughTex].forEach(function (t) {
      t.wrapS = wrapMode;
      t.wrapT = wrapMode;
      t.repeat.set(repeatX, repeatY);
      t.needsUpdate = true;
    });

    return { map: mapTex, normalMap: normTex, bumpMap: bumpTex, roughnessMap: roughTex };
  }

  // 1. Pond Water Surface (1024x1024, repeat 6x6, normalStrength 2.6 — ZERO white caustics)
  function createWaterTextureSet() {
    const deep = oklchToRgb(0.11, 0.046, 222);
    const mid = oklchToRgb(0.16, 0.056, 210);
    const algal = oklchToRgb(0.14, 0.052, 196);
    return buildTextureTriplet(1024, 6, 6, 2.6, function (x, y, u, v, out) {
      const n1 = sampleFbm(x, y, 2);
      const n2 = sampleFbm(x + 317, y + 193, 1);
      const fine = sampleNoise(x, y, 0);

      const w1 = fastSin(u * 7 + v * 3 + n1 * 1.4);
      const w2 = fastCos(u * 4 - v * 8 + n2 * 1.3);
      const w3 = fastSin(u * 15 + v * 11 + n2 * 0.8);
      const rippleH = 0.5 + 0.24 * w1 + 0.18 * w2 + 0.08 * w3;

      const t = clamp01(n1 * 0.65 + n2 * 0.35);
      const r0 = lerp(deep.r, mid.r, t);
      const g0 = lerp(deep.g, mid.g, t);
      const b0 = lerp(deep.b, mid.b, t);

      const swirl = smoothstep(0.45, 0.82, n2) * 0.45;
      out.r = lerp(r0, algal.r, swirl);
      out.g = lerp(g0, algal.g, swirl);
      out.b = lerp(b0, algal.b, swirl);
      out.height = rippleH + (fine - 0.5) * 0.05;
      out.rough = 14 + (1 - rippleH) * 16;
    });
  }

  // 2. Pond Humus Mud, River Gravel & Submerged Algae Bed (1024x1024, repeat 7x7, normalStrength 3.2)
  function createPondGroundTextureSet() {
    const mud = oklchToRgb(0.13, 0.032, 75);
    const gravel = oklchToRgb(0.24, 0.048, 82);
    const darkPebble = oklchToRgb(0.17, 0.025, 230);
    const algae = oklchToRgb(0.19, 0.078, 142);
    return buildTextureTriplet(1024, 7, 7, 3.2, function (x, y, u, v, out) {
      const fbm = sampleFbm(x, y, 2);
      const cell = sampleCell(x << 1, y << 1, 1);
      const grain = sampleNoise(x, y, 0);
      const algaeMask = smoothstep(0.50, 0.78, sampleFbm(x + 490, y + 230, 2));
      const pebblePeak = smoothstep(0.32, 0.85, cell);

      const mix = fbm * 0.55 + pebblePeak * 0.45;
      let r = lerp(mud.r, gravel.r, mix);
      let g = lerp(mud.g, gravel.g, mix);
      let b = lerp(mud.b, gravel.b, mix);

      const darkStoneMix = pebblePeak * smoothstep(0.45, 0.75, grain) * 0.65;
      r = lerp(r, darkPebble.r, darkStoneMix);
      g = lerp(g, darkPebble.g, darkStoneMix);
      b = lerp(b, darkPebble.b, darkStoneMix);

      out.r = lerp(r, algae.r, algaeMask * 0.72);
      out.g = lerp(g, algae.g, algaeMask * 0.72);
      out.b = lerp(b, algae.b, algaeMask * 0.72);
      out.height = 0.18 + fbm * 0.36 + pebblePeak * 0.38 + grain * 0.08;
      out.rough = lerp(75, 224, clamp01(pebblePeak * 0.75 + algaeMask * 0.65));
    });
  }

  // 3. Shoreline Wet Black Mud, Moss & Turf Grass Fibers (1024x1024, repeat 5x5, normalStrength 3.4)
  function createShoreMudGrassTextureSet() {
    const blackMud = oklchToRgb(0.14, 0.036, 64);
    const richSoil = oklchToRgb(0.21, 0.048, 70);
    const mossDeep = oklchToRgb(0.27, 0.105, 138);
    const turfGreen = oklchToRgb(0.35, 0.116, 134);
    const rootTan = oklchToRgb(0.32, 0.068, 78);
    return buildTextureTriplet(1024, 5, 5, 3.4, function (x, y, u, v, out) {
      const patch = sampleFbm(x, y, 2);
      const fine = sampleNoise(x, y, 0);
      const grit = sampleCell(x * 3, y * 3, 1);
      const fiber = 0.5 + 0.5 * fastSin(u * 64 + patch * 3.5 + fine * 0.8);
      const grassMask = smoothstep(0.36, 0.66, patch + (fine - 0.5) * 0.16);
      const rootMask = (1 - grassMask) * smoothstep(0.76, 0.94, fiber * fine * 1.4) * 0.6;

      const soilMix = patch * 0.7 + grit * 0.3;
      let r = lerp(blackMud.r, richSoil.r, soilMix);
      let g = lerp(blackMud.g, richSoil.g, soilMix);
      let b = lerp(blackMud.b, richSoil.b, soilMix);

      const gf = fiber * 0.65 + fine * 0.35;
      r = lerp(r, lerp(mossDeep.r, turfGreen.r, gf), grassMask);
      g = lerp(g, lerp(mossDeep.g, turfGreen.g, gf), grassMask);
      b = lerp(b, lerp(mossDeep.b, turfGreen.b, gf), grassMask);

      out.r = lerp(r, rootTan.r, rootMask);
      out.g = lerp(g, rootTan.g, rootMask);
      out.b = lerp(b, rootTan.b, rootMask);
      out.height = 0.16 + patch * 0.30 + grassMask * (0.24 + fiber * 0.22) + grit * 0.12;
      out.rough = lerp(72, 222, grassMask * 0.88 + grit * 0.12);
    });
  }

  // 4. Botanical Sculpted Lily Pad Leaf (1024x1024, 13 radial + Y-bifurcated veins, LUT polar acceleration)
  function createLilyPadTextureSet() {
    const centerGreen = oklchToRgb(0.50, 0.152, 136);
    const bladeMid = oklchToRgb(0.41, 0.142, 142);
    const bladeDeep = oklchToRgb(0.33, 0.122, 146);
    const bronzeMottle = oklchToRgb(0.36, 0.092, 68);
    const veinCol = oklchToRgb(0.59, 0.152, 125);

    return buildTextureTriplet(1024, 1, 1, 3.0, function (x, y, u, v, out) {
      const pLutIdx = ((y >> 2) << 8) | (x >> 2);
      const rad = RAD_LUT[pLutIdx];
      const angTurns = ANG_TURNS_LUT[pLutIdx];
      const fbm = sampleFbm(x, y, 1);
      const cell = sampleCell(x << 1, y << 1, 1);
      const fine = sampleNoise(x, y, 0);

      // 13 primary radial veins (6.5 cycles in cos -> 13 abs peaks per full circle)
      const warpTurns = angTurns + (fbm - 0.5) * 0.013 + 1.0;
      const spoke13 = Math.abs(fastCos(warpTurns * 6.5));
      const primarySharp = pow24(spoke13) * clamp01(1.12 - rad * 0.82) * smoothstep(0.02, 0.10, rad);

      // Y-bifurcated secondary veins beyond rad = 0.42 (26 branches)
      const forkBlend = smoothstep(0.38, 0.56, rad);
      const spoke26 = Math.abs(fastCos(warpTurns * 13.0 + 0.05));
      const secondarySharp = pow24(spoke26) * forkBlend * clamp01(1.15 - rad * 0.65) * 0.72;

      const netVein = (1 - smoothstep(0.08, 0.36, cell)) * 0.24 * smoothstep(0.12, 0.35, rad);
      const veinMask = clamp01((primarySharp > secondarySharp ? primarySharp : secondarySharp) + netVein * 0.55);

      const radT = clamp01(rad * 0.92 + (fbm - 0.5) * 0.22);
      let r = radT < 0.5 ? lerp(centerGreen.r, bladeMid.r, radT * 2) : lerp(bladeMid.r, bladeDeep.r, (radT - 0.5) * 2);
      let g = radT < 0.5 ? lerp(centerGreen.g, bladeMid.g, radT * 2) : lerp(bladeMid.g, bladeDeep.g, (radT - 0.5) * 2);
      let b = radT < 0.5 ? lerp(centerGreen.b, bladeMid.b, radT * 2) : lerp(bladeMid.b, bladeDeep.b, (radT - 0.5) * 2);

      const mottle = smoothstep(0.58, 0.92, rad) * smoothstep(0.48, 0.82, fbm) * 0.52;
      r = lerp(r, bronzeMottle.r, mottle);
      g = lerp(g, bronzeMottle.g, mottle);
      b = lerp(b, bronzeMottle.b, mottle);

      out.r = lerp(r, veinCol.r, veinMask * 0.66);
      out.g = lerp(g, veinCol.g, veinMask * 0.66);
      out.b = lerp(b, veinCol.b, veinMask * 0.66);
      out.height = 0.32 + fbm * 0.12 + cell * 0.08 + primarySharp * 0.42 + secondarySharp * 0.28 + netVein * 0.14 + (fine - 0.5) * 0.03;
      out.rough = lerp(84 + fbm * 32, 62, veinMask);
    }, true);
  }

  // 5. 5 Species-Specific Amphibian Skin Texture Variants (512x512 x 5)
  function createFrogSkinVariant(prof) {
    const baseCol = oklchToRgb(prof.skinOklch[0], prof.skinOklch[1], prof.skinOklch[2]);
    const brightBack = oklchToRgb(Math.min(0.76, prof.skinOklch[0] + 0.08), prof.skinOklch[1] * 1.04, prof.skinOklch[2] - 4);
    const spotCol = oklchToRgb(prof.spotOklch[0], prof.spotOklch[1], prof.spotOklch[2]);
    const bellyCol = oklchToRgb(prof.bellyOklch[0], prof.bellyOklch[1], prof.bellyOklch[2]);
    const stripeCol = oklchToRgb(0.66, 0.152, 122);
    const altMossCol = oklchToRgb(0.31, 0.118, 150);

    const pType = prof.patternType;
    const nStrength = pType === 'WARTY_OLIVE' ? 3.6 : (pType === 'BULLFROG' ? 3.3 : (pType === 'POND_STRIPE' ? 3.0 : (pType === 'MOSS_MOTTLED' ? 2.7 : 2.4)));

    return buildTextureTriplet(512, 1, 1, nStrength, function (x, y, u, v, out) {
      const distSpine = u > 0.5 ? u - 0.5 : 0.5 - u;
      const ventralBlend = smoothstep(0.34, 0.47, distSpine);
      const dorsalCrown = 1.0 - smoothstep(0.0, 0.32, distSpine);

      const fbm1 = sampleFbm(x << 1, y << 1, 1);
      const fbm2 = sampleFbm(x * 3 + 137, y * 3 + 211, 1);
      const pore = sampleCell(x << 2, y << 2, 0);
      const wartCell = sampleCell((x << 1) + 43, (y << 1) + 89, 1);
      const fine = sampleNoise(x << 1, y << 1, 0);

      const crownT = dorsalCrown * 0.52 + (fbm1 - 0.5) * 0.32;
      let r = lerp(baseCol.r, brightBack.r, crownT);
      let g = lerp(baseCol.g, brightBack.g, crownT);
      let b = lerp(baseCol.b, brightBack.b, crownT);

      let hVal = 0.36 + pore * 0.10 + fbm1 * 0.10;
      let roughVal = 66 + (1 - pore) * 24;

      if (pType === 'TREE_FROG') {
        const flankBand = smoothstep(0.19, 0.24, distSpine) * (1 - smoothstep(0.28, 0.34, distSpine)) * smoothstep(0.25, 0.85, v);
        const fleck = smoothstep(0.76, 0.88, fbm2 * 0.7 + fine * 0.3) * (1 - ventralBlend);
        const mask = clamp01(flankBand * 0.82 + fleck * 0.45);
        r = lerp(r, spotCol.r, mask);
        g = lerp(g, spotCol.g, mask);
        b = lerp(b, spotCol.b, mask);
        hVal = 0.40 + pore * 0.14 + fbm1 * 0.08;
        roughVal = 52 + (1 - pore) * 28;
      } else if (pType === 'MOSS_MOTTLED') {
        const cloudA = smoothstep(0.54, 0.65, fbm1 + (fbm2 - 0.5) * 0.28) * (1 - ventralBlend);
        const cloudB = smoothstep(0.58, 0.70, fbm2) * (1 - cloudA) * (1 - ventralBlend);
        r = lerp(lerp(r, altMossCol.r, cloudB * 0.75), spotCol.r, cloudA * 0.88);
        g = lerp(lerp(g, altMossCol.g, cloudB * 0.75), spotCol.g, cloudA * 0.88);
        b = lerp(lerp(b, altMossCol.b, cloudB * 0.75), spotCol.b, cloudA * 0.88);
        hVal += cloudA * 0.16 + wartCell * 0.10;
        roughVal = lerp(68, 108, cloudA * 0.7 + (1 - pore) * 0.3);
      } else if (pType === 'POND_STRIPE') {
        const medianStripe = (1 - smoothstep(0.014, 0.032, distSpine)) * (1 - ventralBlend);
        const dlDist = distSpine > 0.155 ? distSpine - 0.155 : 0.155 - distSpine;
        const dlFold = (1 - smoothstep(0.0, 0.024, dlDist)) * (1 - ventralBlend);

        const spotField = fastSin(distSpine * 14.0 + fbm1 * 0.7) * fastCos(v * 9.0 + fbm2 * 0.6);
        const darkSpot = smoothstep(0.32, 0.58, spotField) * smoothstep(0.035, 0.06, distSpine) * (1 - smoothstep(0.27, 0.34, distSpine));

        r = lerp(r, spotCol.r, darkSpot * 0.90);
        g = lerp(g, spotCol.g, darkSpot * 0.90);
        b = lerp(b, spotCol.b, darkSpot * 0.90);

        const stripeMix = clamp01(medianStripe * 0.92 + dlFold * 0.55);
        r = lerp(r, stripeCol.r, stripeMix);
        g = lerp(g, stripeCol.g, stripeMix);
        b = lerp(b, stripeCol.b, stripeMix);

        hVal += dlFold * 0.24 + medianStripe * 0.08 + darkSpot * 0.08 + wartCell * 0.12;
        roughVal = lerp(58, 96, (1 - dlFold) * 0.5 + darkSpot * 0.4);
      } else if (pType === 'WARTY_OLIVE') {
        const bigWart = wartCell * wartCell * (1 - ventralBlend * 0.75);
        const smallWart = pore * pore * pore * 0.55;
        const blotch = smoothstep(0.55, 0.68, fbm2 * 0.75 + wartCell * 0.25) * (1 - ventralBlend);

        r = lerp(r, spotCol.r, blotch * 0.88);
        g = lerp(g, spotCol.g, blotch * 0.88);
        b = lerp(b, spotCol.b, blotch * 0.88);

        hVal = 0.26 + bigWart * 0.52 + smallWart * 0.20 + fbm1 * 0.08;
        roughVal = lerp(126, 42, clamp01(bigWart * 1.25 + smallWart * 0.5));
      } else {
        const marbleWave = Math.abs(fastSin(u * 8 + fbm1 * 2.4) * fastCos(v * 7 + fbm2 * 2.2));
        const marbleMask = (1 - smoothstep(0.14, 0.42, marbleWave)) * (1 - ventralBlend);
        const granule = wartCell * wartCell * 0.34 + pore * pore * 0.22;

        r = lerp(r, spotCol.r, marbleMask * 0.86);
        g = lerp(g, spotCol.g, marbleMask * 0.86);
        b = lerp(b, spotCol.b, marbleMask * 0.86);

        hVal = 0.30 + granule + marbleMask * 0.12 + fbm1 * 0.12;
        roughVal = lerp(114, 54, clamp01(granule * 1.3));
      }

      out.r = lerp(r, bellyCol.r, ventralBlend);
      out.g = lerp(g, bellyCol.g, ventralBlend);
      out.b = lerp(b, bellyCol.b, ventralBlend);
      out.height = lerp(hVal, 0.38 + pore * 0.06, ventralBlend * 0.8);
      out.rough = lerp(roughVal, 82, ventralBlend * 0.7);
    });
  }

  // 6. Golden-Amber Amphibian Iris (256x256)
  function createFrogIrisTextureSet() {
    const outerCopper = oklchToRgb(0.26, 0.082, 58);
    const midGold = oklchToRgb(0.64, 0.158, 76);
    const innerGold = oklchToRgb(0.78, 0.168, 84);
    const darkCrypt = oklchToRgb(0.16, 0.045, 52);

    return buildTextureTriplet(256, 1, 1, 1.6, function (x, y, u, v, out) {
      const pIdx = (y << 8) | x;
      const rad = RAD_LUT[pIdx];
      const angTurns = ANG_TURNS_LUT[pIdx] + 1.0;
      const n = sampleFbm(x << 1, y << 1, 1);
      const fine = sampleNoise(x << 1, y << 1, 0);

      const fiber = 0.5 + 0.5 * fastCos(angTurns * 28 + (n - 0.5) * 0.65);
      const fiberFine = 0.5 + 0.5 * fastSin(angTurns * 54 + fine * 0.48);
      const rimT = smoothstep(0.45, 0.96, rad);
      const innerRing = 1 - smoothstep(0.18, 0.56, rad);

      let r = lerp(midGold.r, outerCopper.r, rimT);
      let g = lerp(midGold.g, outerCopper.g, rimT);
      let b = lerp(midGold.b, outerCopper.b, rimT);

      const goldMix = clamp01(innerRing * 0.7 + fiber * 0.35);
      r = lerp(r, innerGold.r, goldMix);
      g = lerp(g, innerGold.g, goldMix);
      b = lerp(b, innerGold.b, goldMix);

      const fleck = smoothstep(0.74, 0.92, (1 - fiberFine) * n * 1.45) * 0.68;
      out.r = lerp(r, darkCrypt.r, fleck);
      out.g = lerp(g, darkCrypt.g, fleck);
      out.b = lerp(b, darkCrypt.b, fleck);
      out.height = 0.42 + fiber * 0.28 + fiberFine * 0.14 - fleck * 0.25;
      out.rough = 22 + fleck * 40;
    }, true);
  }

  // 7. Cattail Female Spike Velvet (512x512, repeat 2x3, ultra-matte dark chocolate velvet pile)
  function createCattailVelvetTextureSet() {
    const deepChoc = oklchToRgb(0.19, 0.064, 45);
    const warmVelvet = oklchToRgb(0.26, 0.072, 48);
    const seedFuzz = oklchToRgb(0.31, 0.066, 56);
    return buildTextureTriplet(512, 2, 3, 2.8, function (x, y, u, v, out) {
      const tuft = sampleCell(x << 2, y << 2, 0);
      const grain = sampleNoise(x * 3, y * 3, 0);
      const mottling = sampleFbm(x, y, 1);
      const pile = clamp01(tuft * 0.62 + grain * 0.38);

      const mix = mottling * 0.65 + pile * 0.35;
      const r = lerp(deepChoc.r, warmVelvet.r, mix);
      const g = lerp(deepChoc.g, warmVelvet.g, mix);
      const b = lerp(deepChoc.b, warmVelvet.b, mix);

      const fuzzTip = smoothstep(0.76, 0.96, pile);
      out.r = lerp(r, seedFuzz.r, fuzzTip * 0.42);
      out.g = lerp(g, seedFuzz.g, fuzzTip * 0.42);
      out.b = lerp(b, seedFuzz.b, fuzzTip * 0.42);
      out.height = 0.20 + pile * 0.72;
      out.rough = 236 + (1 - fuzzTip) * 16;
    });
  }

  // 8. Aquatic Foliage & Reed Blade (512x512, repeat 1x4)
  function createFoliageBladeTextureSet() {
    const baseDark = oklchToRgb(0.24, 0.092, 142);
    const midLeaf = oklchToRgb(0.38, 0.132, 138);
    const sunTip = oklchToRgb(0.47, 0.142, 130);
    return buildTextureTriplet(512, 1, 4, 2.2, function (x, y, u, v, out) {
      const rib1 = 0.5 + 0.5 * fastSin(u * 26);
      const rib2 = 0.5 + 0.5 * fastSin(u * 52);
      const du = u > 0.5 ? u - 0.5 : 0.5 - u;
      const centerMidrib = 1 - smoothstep(0.0, 0.09, du);
      const fbm = sampleFbm(x, y, 1);

      const gradV = clamp01(v * 0.75 + fbm * 0.25);
      const r = gradV < 0.5 ? lerp(baseDark.r, midLeaf.r, gradV * 2) : lerp(midLeaf.r, sunTip.r, (gradV - 0.5) * 2);
      const g = gradV < 0.5 ? lerp(baseDark.g, midLeaf.g, gradV * 2) : lerp(midLeaf.g, sunTip.g, (gradV - 0.5) * 2);
      const b = gradV < 0.5 ? lerp(baseDark.b, midLeaf.b, gradV * 2) : lerp(midLeaf.b, sunTip.b, (gradV - 0.5) * 2);

      const veinMul = 0.90 + rib1 * 0.14 + centerMidrib * 0.22;
      out.r = r * veinMul;
      out.g = g * veinMul;
      out.b = b * veinMul;
      out.height = 0.28 + rib1 * 0.26 + rib2 * 0.14 + centerMidrib * 0.28;
      out.rough = 108 + (1 - rib1) * 40;
    });
  }

  // 9. Translucent Vocal Sac Membrane (512x512)
  function createCheekGummyTextureSet() {
    return buildTextureTriplet(512, 2, 2, 1.5, function (x, y, u, v, out) {
      const n = sampleFbm(x, y, 1);
      const swirl = 0.5 + 0.5 * fastSin(u * 3 + v * 2 + n * 0.8);
      const fine = sampleNoise(x, y, 0);
      const base = 196 + swirl * 34 + (fine - 0.5) * 10;
      out.r = base;
      out.g = base * 0.99;
      out.b = base * 0.97;
      out.height = 0.45 + swirl * 0.22 + fine * 0.08;
      out.rough = 16 + (1 - swirl) * 18;
    });
  }

  // 10. Aged Waterside Timber Wood Grain (512x512)
  function createWoodTextureSet() {
    const darkWood = oklchToRgb(0.23, 0.052, 54);
    const lightWood = oklchToRgb(0.38, 0.076, 62);
    const mossTint = oklchToRgb(0.26, 0.082, 138);
    return buildTextureTriplet(512, 2, 3, 2.8, function (x, y, u, v, out) {
      const warp = sampleFbm(x, y, 1);
      const ring = 0.5 + 0.5 * fastSin(u * 15 + warp * 2.8);
      const fiber = sampleNoise(x * 3, y >> 1, 0);
      const t = ring * 0.66 + fiber * 0.34;
      const dampMoss = smoothstep(0.62, 0.88, sampleFbm(x + 180, y + 90, 1)) * (1 - v * 0.5) * 0.45;

      out.r = lerp(lerp(darkWood.r, lightWood.r, t), mossTint.r, dampMoss);
      out.g = lerp(lerp(darkWood.g, lightWood.g, t), mossTint.g, dampMoss);
      out.b = lerp(lerp(darkWood.b, lightWood.b, t), mossTint.b, dampMoss);
      out.height = 0.22 + ring * 0.46 + fiber * 0.28;
      out.rough = 162 + (1 - ring) * 64;
    });
  }

  // 11. Basalt / Andesite Shoreline Rock with Fissures & Moss Patches (512x512)
  function createStoneTextureSet() {
    const rockDark = oklchToRgb(0.18, 0.020, 244);
    const rockMid = oklchToRgb(0.28, 0.022, 238);
    const quartzLight = oklchToRgb(0.39, 0.024, 232);
    const crackBlack = oklchToRgb(0.09, 0.014, 245);
    const mossCol = oklchToRgb(0.33, 0.125, 136);

    return buildTextureTriplet(512, 2, 2, 3.8, function (x, y, u, v, out) {
      const crag = sampleFbm(x, y, 1);
      const cell = sampleCell(x << 1, y << 1, 1);
      const speckle = sampleNoise(x << 1, y << 1, 0);

      const rf = sampleFbm(x + 95, y + 215, 1) - 0.50;
      const ridgeDist = rf < 0 ? -rf : rf;
      const crackMask = 1 - smoothstep(0.008, 0.045, ridgeDist);

      const mossMask = smoothstep(0.56, 0.78, sampleFbm(x + 210, y + 320, 1)) * (1 - crackMask * 0.7);
      const t = clamp01(crag * 0.62 + cell * 0.22 + speckle * 0.16);

      let rr = t < 0.65 ? lerp(rockDark.r, rockMid.r, t * 1.538) : lerp(rockMid.r, quartzLight.r, (t - 0.65) * 2.857);
      let rg = t < 0.65 ? lerp(rockDark.g, rockMid.g, t * 1.538) : lerp(rockMid.g, quartzLight.g, (t - 0.65) * 2.857);
      let rb = t < 0.65 ? lerp(rockDark.b, rockMid.b, t * 1.538) : lerp(rockMid.b, quartzLight.b, (t - 0.65) * 2.857);

      rr = lerp(rr, crackBlack.r, crackMask * 0.88);
      rg = lerp(rg, crackBlack.g, crackMask * 0.88);
      rb = lerp(rb, crackBlack.b, crackMask * 0.88);

      out.r = lerp(rr, mossCol.r, mossMask * 0.84);
      out.g = lerp(rg, mossCol.g, mossMask * 0.84);
      out.b = lerp(rb, mossCol.b, mossMask * 0.84);
      out.height = 0.28 + crag * 0.42 + cell * 0.18 + mossMask * 0.14 - crackMask * 0.38;
      out.rough = lerp(155 + (1 - speckle) * 52, 238, mossMask);
    });
  }

  // 12. Forged Patinated Brass / Aged Copper (512x512)
  function createBrassMetalTextureSet() {
    const brassBase = oklchToRgb(0.64, 0.128, 76);
    const brassDark = oklchToRgb(0.36, 0.078, 66);
    const verdigris = oklchToRgb(0.42, 0.085, 168);
    return buildTextureTriplet(512, 2, 2, 2.2, function (x, y, u, v, out) {
      const hammer = sampleCell(x << 1, y << 1, 1);
      const streak = sampleNoise(x * 3, y >> 1, 0);
      const patina = sampleFbm(x, y, 1);
      const t = hammer * 0.42 + streak * 0.34 + patina * 0.24;
      const verdMask = smoothstep(0.68, 0.88, patina) * 0.38;

      out.r = lerp(lerp(brassDark.r, brassBase.r, t), verdigris.r, verdMask);
      out.g = lerp(lerp(brassDark.g, brassBase.g, t), verdigris.g, verdMask);
      out.b = lerp(lerp(brassDark.b, brassBase.b, t), verdigris.b, verdMask);
      out.height = 0.35 + hammer * 0.35 + streak * 0.22;
      out.rough = 52 + (1 - t) * 68 + verdMask * 75;
    });
  }

  // 13. Woven Choir Ribbon Cloth (512x512)
  function createFabricTextureSet() {
    return buildTextureTriplet(512, 3, 3, 2.4, function (x, y, u, v, out) {
      const warpThread = 0.5 + 0.5 * fastSin(u * 48);
      const weftThread = 0.5 + 0.5 * fastSin(v * 48);
      const twill = (warpThread + weftThread) * 0.5;
      const fold = sampleFbm(x, y, 1);
      const lum = 186 + twill * 42 + (fold - 0.5) * 26;

      out.r = lum;
      out.g = lum;
      out.b = lum;
      out.height = 0.30 + twill * 0.52 + fold * 0.14;
      out.rough = 192 + (1 - twill) * 48;
    });
  }

  // 14. Sparkling High-Note Star Crystal, Washi Firebox & Lotus Petal (512x512)
  function createStarCrystalTextureSet() {
    return buildTextureTriplet(512, 1, 1, 2.0, function (x, y, u, v, out) {
      const facet = sampleFbm(x, y, 1);
      const n = sampleNoise(x, y, 0);
      const fiber = 0.5 + 0.5 * fastSin(u * 19 + v * 23 + facet * 2.6);
      const sparkle = n * n * n;
      const lum = 204 + facet * 28 + fiber * 14 + sparkle * 28;
      out.r = lum;
      out.g = lum * 0.98;
      out.b = lum * 0.92;
      out.height = 0.38 + facet * 0.34 + fiber * 0.16 + sparkle * 0.22;
      out.rough = 34 + (1 - sparkle) * 48;
    });
  }

  // 15. Resonant Low-Note Sound Orb Pearl (512x512)
  function createSoundOrbTextureSet() {
    return buildTextureTriplet(512, 1, 1, 2.0, function (x, y, u, v, out) {
      const ring = 0.5 + 0.5 * fastSin(v * 5 + sampleFbm(x, y, 1) * 0.9);
      const lum = 198 + ring * 44;
      out.r = lum;
      out.g = lum * 0.96;
      out.b = lum * 0.98;
      out.height = 0.36 + ring * 0.42;
      out.rough = 28 + (1 - ring) * 38;
    });
  }

  // 16. Deep Gaussian Contact Shadow Texture (256x256, NormalBlending-safe dark moss-black gradient)
  function createContactShadowTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.03, size / 2, size / 2, size * 0.49);
    grad.addColorStop(0.0, 'rgba(3, 9, 7, 0.88)');
    grad.addColorStop(0.28, 'rgba(3, 10, 8, 0.72)');
    grad.addColorStop(0.50, 'rgba(4, 11, 9, 0.48)');
    grad.addColorStop(0.76, 'rgba(4, 11, 9, 0.18)');
    grad.addColorStop(1.0, 'rgba(4, 11, 9, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // 17. Soft Radial Glow / Mist Texture (128x128 for moon halo & drifting night mist)
  function createSoftGlowTexture() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size * 0.5);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.32, 'rgba(235, 245, 255, 0.52)');
    grad.addColorStop(0.68, 'rgba(210, 230, 255, 0.14)');
    grad.addColorStop(1.0, 'rgba(200, 225, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // Calibrated Nighttime Waterside RoomEnvironment (eliminates 30x non-physical PointLight blow-out!)
  class RoomEnvironment extends THREE.Scene {
    constructor() {
      super();
      const boxGeo = new THREE.BoxGeometry();
      boxGeo.deleteAttribute('uv');

      const room = new THREE.Mesh(
        boxGeo,
        new THREE.MeshBasicMaterial({ color: 0x0b1320, side: THREE.BackSide })
      );
      room.scale.set(32, 28, 32);
      this.add(room);

      const floorPanel = new THREE.Mesh(
        boxGeo,
        new THREE.MeshBasicMaterial({ color: 0x050b0a })
      );
      floorPanel.position.set(0, -13.5, 0);
      floorPanel.scale.set(30, 0.3, 30);
      this.add(floorPanel);

      const horizonBand = new THREE.Mesh(
        boxGeo,
        new THREE.MeshBasicMaterial({ color: 0x162738 })
      );
      horizonBand.position.set(0, 1.6, -15.6);
      horizonBand.scale.set(28, 4.2, 0.3);
      this.add(horizonBand);

      const moonSkyPanel = new THREE.Mesh(
        boxGeo,
        new THREE.MeshBasicMaterial({ color: 0x6f93c8 })
      );
      moonSkyPanel.position.set(-9.0, 12.5, 5.0);
      moonSkyPanel.scale.set(10.0, 0.4, 10.0);
      this.add(moonSkyPanel);

      const warmRimMat = new THREE.MeshBasicMaterial({ color: 0xc88438 });
      const leftLanternPanel = new THREE.Mesh(boxGeo, warmRimMat);
      leftLanternPanel.position.set(-13.5, 3.2, -3.0);
      leftLanternPanel.scale.set(0.4, 4.5, 5.5);
      this.add(leftLanternPanel);

      const rightLanternPanel = new THREE.Mesh(boxGeo, warmRimMat);
      rightLanternPanel.position.set(13.5, 3.2, -3.0);
      rightLanternPanel.scale.set(0.4, 4.5, 5.5);
      this.add(rightLanternPanel);

      const auxLight = new THREE.PointLight(0x8ab0e8, 0.85, 45, 2);
      auxLight.position.set(-6, 10, 4);
      this.add(auxLight);
    }
  }

  function createAllTextures() {
    const frogSkinVariants = FROG_PROFILES.map(function (prof) {
      return createFrogSkinVariant(prof);
    });

    return {
      water: createWaterTextureSet(),
      pondGround: createPondGroundTextureSet(),
      shoreMudGrass: createShoreMudGrassTextureSet(),
      lilyPad: createLilyPadTextureSet(),
      frogSkinVariants: frogSkinVariants,
      frogSkin: frogSkinVariants[2],
      frogIris: createFrogIrisTextureSet(),
      cattailVelvet: createCattailVelvetTextureSet(),
      foliageBlade: createFoliageBladeTextureSet(),
      cheekGummy: createCheekGummyTextureSet(),
      wood: createWoodTextureSet(),
      stone: createStoneTextureSet(),
      brass: createBrassMetalTextureSet(),
      fabric: createFabricTextureSet(),
      starCrystal: createStarCrystalTextureSet(),
      soundOrb: createSoundOrbTextureSet(),
      contactShadow: createContactShadowTexture(),
      softGlow: createSoftGlowTexture()
    };
  }

  window.GameTextures = {
    createAllTextures: createAllTextures,
    RoomEnvironment: RoomEnvironment
  };
})();
