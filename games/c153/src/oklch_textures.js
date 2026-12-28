/* ============================================================================
 * OKLCH Color System & Procedural Canvas2D Material Texture Generator
 * Generates 9 procedural texture sets (map / bumpMap / roughnessMap) >= 512x512
 * (1024x1024 for tabletop & terrace floor surfaces). Zero external image files.
 * ============================================================================ */
(function (global) {
  'use strict';

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  const SRGB_LUT = new Uint8Array(4097);
  for (let i = 0; i <= 4096; i++) {
    const c = i / 4096;
    const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    SRGB_LUT[i] = Math.round(clamp01(v) * 255);
  }
  const DEG2RAD = Math.PI / 180;
  const _rgbScratch = [0, 0, 0];

  // Perceptual OKLCH (L in 0..1, C in 0..0.4, hDeg in 0..360) -> sRGB [0..255]
  function oklchToRgb(L, C, hDeg, outArr) {
    const hRad = hDeg * DEG2RAD;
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

    const ri = rLin <= 0 ? 0 : rLin >= 1 ? 4096 : (rLin * 4096) | 0;
    const gi = gLin <= 0 ? 0 : gLin >= 1 ? 4096 : (gLin * 4096) | 0;
    const bi = bLin <= 0 ? 0 : bLin >= 1 ? 4096 : (bLin * 4096) | 0;
    const dst = outArr || [0, 0, 0];
    dst[0] = SRGB_LUT[ri];
    dst[1] = SRGB_LUT[gi];
    dst[2] = SRGB_LUT[bi];
    return dst;
  }

  function oklchCss(L, C, hDeg, alpha) {
    const [r, g, b] = oklchToRgb(L, C, hDeg);
    return alpha !== undefined ? `rgba(${r},${g},${b},${alpha})` : `rgb(${r},${g},${b})`;
  }

  function oklchHex(L, C, hDeg) {
    const [r, g, b] = oklchToRgb(L, C, hDeg);
    return (r << 16) | (g << 8) | b;
  }

  // Deterministic PRNG + 2D Value Noise for clean procedural synthesis
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeNoiseGrid(gridSize, seed) {
    const rand = mulberry32(seed);
    const g = new Float32Array(gridSize * gridSize);
    for (let i = 0; i < g.length; i++) g[i] = rand();
    return function sample(u, v) {
      const x = ((u % 1) + 1) % 1 * gridSize;
      const y = ((v % 1) + 1) % 1 * gridSize;
      const x0 = Math.floor(x) % gridSize;
      const y0 = Math.floor(y) % gridSize;
      const x1 = (x0 + 1) % gridSize;
      const y1 = (y0 + 1) % gridSize;
      const fx = x - Math.floor(x);
      const fy = y - Math.floor(y);
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const n00 = g[y0 * gridSize + x0];
      const n10 = g[y0 * gridSize + x1];
      const n01 = g[y1 * gridSize + x0];
      const n11 = g[y1 * gridSize + x1];
      return (n00 * (1 - sx) + n10 * sx) * (1 - sy) + (n01 * (1 - sx) + n11 * sx) * sy;
    };
  }

  function fbm2D(n1, n2, n3, u, v) {
    return 0.56 * n1(u, v) + 0.30 * n2(u * 2.13, v * 2.07) + 0.14 * n3(u * 4.31, v * 4.19);
  }

  function createCanvas(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }

  function finalizeTextureTriplet(mapCanvas, bumpCanvas, roughCanvas, repeatX, repeatY) {
    const map = new THREE.CanvasTexture(mapCanvas);
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    const roughnessMap = new THREE.CanvasTexture(roughCanvas);

    if ('colorSpace' in map) {
      map.colorSpace = 'srgb';
    } else if (THREE.sRGBEncoding) {
      map.encoding = THREE.sRGBEncoding;
    }

    [map, bumpMap, roughnessMap].forEach((t) => {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX || 1, repeatY || 1);
      t.needsUpdate = true;
    });

    return { map, bumpMap, roughnessMap };
  }

  // Derive synchronized map, bumpMap, roughnessMap pixel-by-pixel from unified height+albedo field
  function synthesizePixelMaps(size, pixelFn, repeatX, repeatY) {
    const cMap = createCanvas(size);
    const cBump = createCanvas(size);
    const cRough = createCanvas(size);
    const ctxM = cMap.getContext('2d');
    const ctxB = cBump.getContext('2d');
    const ctxR = cRough.getContext('2d');

    const imgM = ctxM.createImageData(size, size);
    const imgB = ctxB.createImageData(size, size);
    const imgR = ctxR.createImageData(size, size);
    const dM = imgM.data;
    const dB = imgB.data;
    const dR = imgR.data;

    const inv = 1 / size;
    const out = { L: 0.5, C: 0.05, H: 50, bump: 0.5, rough: 0.5 };

    for (let y = 0; y < size; y++) {
      const v = y * inv;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        pixelFn(u, v, out);
        const idx = (y * size + x) * 4;
        oklchToRgb(clamp01(out.L), out.C > 0 ? out.C : 0, out.H, _rgbScratch);
        const r = _rgbScratch[0], g = _rgbScratch[1], b = _rgbScratch[2];
        dM[idx] = r;
        dM[idx + 1] = g;
        dM[idx + 2] = b;
        dM[idx + 3] = 255;

        const bv = Math.round(clamp01(out.bump) * 255);
        dB[idx] = bv;
        dB[idx + 1] = bv;
        dB[idx + 2] = bv;
        dB[idx + 3] = 255;

        const rv = Math.round(clamp01(out.rough) * 255);
        dR[idx] = rv;
        dR[idx + 1] = rv;
        dR[idx + 2] = rv;
        dR[idx + 3] = 255;
      }
    }

    ctxM.putImageData(imgM, 0, 0);
    ctxB.putImageData(imgB, 0, 0);
    ctxR.putImageData(imgR, 0, 0);
    return finalizeTextureTriplet(cMap, cBump, cRough, repeatX, repeatY);
  }

  // 1. Walnut Cafe Tabletop Wood (1024x1024)
  function generateWalnutWoodTexture() {
    const n1 = makeNoiseGrid(24, 101);
    const n2 = makeNoiseGrid(48, 202);
    const n3 = makeNoiseGrid(96, 303);
    return synthesizePixelMaps(1024, (u, v, out) => {
      const plankIdx = Math.floor(v * 5);
      const plankSeam = Math.min((v * 5) % 1, 1 - ((v * 5) % 1));
      const seamGroove = plankSeam < 0.014 ? plankSeam / 0.014 : 1.0;
      const offset = plankIdx * 0.27;
      const warp = fbm2D(n1, n2, n3, u * 1.4 + offset, v * 3.2) * 0.16;
      const rings = 0.5 + 0.5 * Math.sin(((v + offset) * 26.0 + warp * 24.0) * Math.PI);
      const pores = n3(u * 18.0, v * 3.5);
      const poreDip = pores < 0.16 ? 0.22 : 0.0;
      const grain = rings * 0.65 + n2(u * 6.0, v * 1.8) * 0.35;

      out.L = (0.35 + grain * 0.14 - poreDip * 0.24) * (0.62 + 0.38 * seamGroove);
      out.C = 0.072 + grain * 0.025;
      out.H = 51 + rings * 6;
      out.bump = (0.52 + grain * 0.26 - poreDip * 0.45) * seamGroove;
      out.rough = 0.44 + (1 - grain) * 0.18 + poreDip * 0.22 + (1 - seamGroove) * 0.25;
    }, 2, 2);
  }

  // 2. Cafe Terrace Terracotta Stone Tile Floor (1024x1024)
  function generateTerracottaFloorTexture() {
    const n1 = makeNoiseGrid(20, 404);
    const n2 = makeNoiseGrid(44, 505);
    const n3 = makeNoiseGrid(88, 606);
    return synthesizePixelMaps(1024, (u, v, out) => {
      const gx = (u * 6) % 1;
      const gy = (v * 6) % 1;
      const tileId = (Math.floor(u * 6) * 7 + Math.floor(v * 6) * 13) % 5;
      const edge = Math.min(gx, 1 - gx, gy, 1 - gy);
      const isMortar = edge < 0.038;
      const m = fbm2D(n1, n2, n3, u * 3.0, v * 3.0);
      if (isMortar) {
        out.L = 0.42 + m * 0.08;
        out.C = 0.022;
        out.H = 72;
        out.bump = 0.22 + m * 0.12;
        out.rough = 0.88;
      } else {
        const bevel = Math.min(1, (edge - 0.038) / 0.035);
        const mottling = m * 0.12 + (tileId - 2) * 0.015;
        out.L = 0.47 + mottling;
        out.C = 0.095 + m * 0.025;
        out.H = 42 + tileId * 2.2;
        out.bump = 0.45 + bevel * 0.35 + m * 0.16;
        out.rough = 0.62 + (1 - m) * 0.18;
      }
    }, 6, 6);
  }

  // 3. Woven Linen Coaster / Placemat Fabric (512x512)
  function generateLinenWeaveTexture() {
    const n1 = makeNoiseGrid(24, 707);
    const n2 = makeNoiseGrid(48, 808);
    return synthesizePixelMaps(512, (u, v, out) => {
      const wx = Math.sin(u * Math.PI * 96);
      const wy = Math.sin(v * Math.PI * 96);
      const overUnder = Math.sin(u * Math.PI * 48) * Math.sin(v * Math.PI * 48);
      const thread = 0.5 + 0.25 * Math.abs(wx) + 0.25 * Math.abs(wy) + 0.12 * overUnder;
      const slub = n1(u * 4, v * 14) * 0.08 + n2(u * 14, v * 4) * 0.08;
      out.L = 0.78 + (thread - 0.6) * 0.14 + slub - 0.04;
      out.C = 0.038 + slub * 0.15;
      out.H = 82;
      out.bump = clamp01(0.35 + thread * 0.45);
      out.rough = clamp01(0.76 + (1 - thread) * 0.18);
    }, 2, 2);
  }

  // 4. Cooked Brown-Sugar Tapioca Pearl Skin (512x512)
  function generateBrownSugarTapiocaTexture() {
    const n1 = makeNoiseGrid(16, 909);
    const n2 = makeNoiseGrid(32, 1010);
    const n3 = makeNoiseGrid(64, 1111);
    return synthesizePixelMaps(512, (u, v, out) => {
      const marble = fbm2D(n1, n2, n3, u * 2.4, v * 2.4);
      const dimple = n3(u * 9.0, v * 9.0);
      const syrupStreak = 0.5 + 0.5 * Math.sin((u * 3 + marble * 4.5) * Math.PI);
      out.L = 0.21 + marble * 0.11 + syrupStreak * 0.06;
      out.C = 0.058 + syrupStreak * 0.038;
      out.H = 46 + marble * 14;
      out.bump = 0.48 + marble * 0.24 + dimple * 0.16;
      out.rough = 0.12 + (1 - syrupStreak) * 0.14 + dimple * 0.06;
    }, 1, 1);
  }

  // 5. Golden Honey-Amber XL Mochi Tapioca Skin (512x512)
  function generateAmberMochiTapiocaTexture() {
    const n1 = makeNoiseGrid(16, 1212);
    const n2 = makeNoiseGrid(32, 1313);
    const n3 = makeNoiseGrid(64, 1414);
    return synthesizePixelMaps(512, (u, v, out) => {
      const swirl = fbm2D(n1, n2, n3, u * 2.8, v * 2.6);
      const coreGlow = 0.5 + 0.5 * Math.cos((v - 0.5) * Math.PI * 1.6);
      const micro = n3(u * 8.0, v * 8.0);
      out.L = 0.48 + swirl * 0.16 + coreGlow * 0.08;
      out.C = 0.138 + swirl * 0.032;
      out.H = 68 + swirl * 10;
      out.bump = 0.5 + swirl * 0.25 + micro * 0.15;
      out.rough = 0.11 + (1 - swirl) * 0.13;
    }, 1, 1);
  }

  // 6. Royal Milk Tea Creamy Swirl Surface (512x512)
  function generateMilkTeaTexture() {
    const n1 = makeNoiseGrid(18, 1515);
    const n2 = makeNoiseGrid(36, 1616);
    const n3 = makeNoiseGrid(72, 1717);
    return synthesizePixelMaps(512, (u, v, out) => {
      const dx = u - 0.5;
      const dy = v - 0.5;
      const r = Math.sqrt(dx * dx + dy * dy);
      const ang = Math.atan2(dy, dx);
      const spiral = 0.5 + 0.5 * Math.sin(ang * 2.0 + r * 14.0 + n1(u * 2, v * 2) * 4.0);
      const cream = fbm2D(n1, n2, n3, u * 3.0 + spiral * 0.15, v * 3.0);
      const microFoam = r > 0.36 ? n3(u * 14, v * 14) * 0.14 : 0;
      out.L = 0.66 + cream * 0.12 + spiral * 0.05 + microFoam;
      out.C = 0.082 - spiral * 0.018;
      out.H = 66 + cream * 6;
      out.bump = 0.46 + spiral * 0.18 + microFoam * 1.4;
      out.rough = 0.16 + microFoam * 1.8 + (1 - cream) * 0.10;
    }, 1, 1);
  }

  // 7. Clear Cup / Glass Bowl / Boba Straw Condensation & Extrusion Sheen (512x512)
  function generateClearGlassDewTexture(isStrawStriped) {
    const n1 = makeNoiseGrid(24, isStrawStriped ? 1818 : 1919);
    const n2 = makeNoiseGrid(64, isStrawStriped ? 2020 : 2121);
    return synthesizePixelMaps(512, (u, v, out) => {
      const dew = n2(u * 9.0, v * 9.0);
      const droplet = dew > 0.77 ? (dew - 0.77) / 0.23 : 0;
      const sheen = n1(u * 3.0, v * 2.0);
      if (isStrawStriped) {
        const stripe = 0.5 + 0.5 * Math.sin((u * 6.0 + v * 1.5) * Math.PI * 2);
        const isCoral = stripe > 0.58;
        out.L = isCoral ? 0.70 + sheen * 0.08 : 0.88 + sheen * 0.05;
        out.C = isCoral ? 0.145 : 0.025;
        out.H = isCoral ? 20 : 75;
        out.bump = 0.46 + (isCoral ? 0.12 : 0) + droplet * 0.35;
        out.rough = 0.08 + (1 - sheen) * 0.07 + droplet * 0.12;
      } else {
        out.L = 0.88 + sheen * 0.06 + droplet * 0.04;
        out.C = 0.018;
        out.H = 215;
        out.bump = 0.45 + droplet * 0.48 + sheen * 0.08;
        out.rough = 0.06 + droplet * 0.16 + (1 - sheen) * 0.05;
      }
    }, 1, 1);
  }

  // 8. Frosted Crystal Ice Cube Texture (512x512)
  function generateIceCrystalTexture() {
    const n1 = makeNoiseGrid(20, 2222);
    const n2 = makeNoiseGrid(40, 2323);
    const n3 = makeNoiseGrid(80, 2424);
    return synthesizePixelMaps(512, (u, v, out) => {
      const f = fbm2D(n1, n2, n3, u * 3.4, v * 3.4);
      const crack = 1.0 - Math.min(1, Math.abs(f - 0.52) * 18.0);
      const microBubbles = n3(u * 12, v * 12) > 0.82 ? 0.25 : 0.0;
      out.L = 0.86 + crack * 0.08 + microBubbles * 0.05 - (1 - f) * 0.06;
      out.C = 0.032 + (1 - crack) * 0.015;
      out.H = 224;
      out.bump = 0.50 + f * 0.25 - crack * 0.28 + microBubbles * 0.2;
      out.rough = 0.09 + crack * 0.24 + microBubbles * 0.18;
    }, 1, 1);
  }

  // 9. Ceramic Stoneware Glaze, Brushed Brass Metal & Botanical Leaf Veins (512x512 each)
  function generateCeramicGlazeTexture(baseL, baseC, baseH, seed) {
    const n1 = makeNoiseGrid(20, seed);
    const n2 = makeNoiseGrid(64, seed + 77);
    return synthesizePixelMaps(512, (u, v, out) => {
      const glaze = n1(u * 3.0, v * 3.0);
      const speckle = n2(u * 14.0, v * 14.0) < 0.09 ? 1.0 : 0.0;
      out.L = baseL + glaze * 0.07 - speckle * 0.18;
      out.C = baseC + glaze * 0.02 + speckle * 0.03;
      out.H = baseH + glaze * 5;
      out.bump = 0.52 + glaze * 0.18 - speckle * 0.25;
      out.rough = 0.18 + (1 - glaze) * 0.10 + speckle * 0.24;
    }, 1, 1);
  }

  function generateBrushedMetalTexture() {
    const n1 = makeNoiseGrid(32, 3131);
    const n2 = makeNoiseGrid(96, 3232);
    return synthesizePixelMaps(512, (u, v, out) => {
      const brush = n2(u * 2.0, v * 28.0) * 0.7 + n1(u * 4.0, v * 8.0) * 0.3;
      out.L = 0.74 + brush * 0.12;
      out.C = 0.075 + brush * 0.015;
      out.H = 78;
      out.bump = 0.42 + brush * 0.32;
      out.rough = 0.22 + (1 - brush) * 0.16;
    }, 1, 1);
  }

  function generateBotanicalLeafTexture() {
    const n1 = makeNoiseGrid(24, 4141);
    const n2 = makeNoiseGrid(48, 4242);
    return synthesizePixelMaps(512, (u, v, out) => {
      const midrib = Math.exp(-Math.abs(u - 0.5) * 32.0);
      const sideVein = 0.5 + 0.5 * Math.sin((v * 14.0 - Math.abs(u - 0.5) * 8.0) * Math.PI * 2);
      const vein = Math.max(midrib, sideVein > 0.86 ? 0.55 : 0);
      const cell = n1(u * 5, v * 5) * 0.6 + n2(u * 12, v * 12) * 0.4;
      out.L = 0.46 + cell * 0.11 + vein * 0.10;
      out.C = 0.128 + cell * 0.025;
      out.H = 146 - vein * 8;
      out.bump = 0.44 + cell * 0.20 + vein * 0.34;
      out.rough = 0.34 + (1 - cell) * 0.18;
    }, 1, 1);
  }

  // Material Registry ensuring EVERY major & prop material has map, bumpMap, roughnessMap
  function buildAllMaterials(envMap) {
    const tex = {
      walnutWood: generateWalnutWoodTexture(),
      terracottaFloor: generateTerracottaFloorTexture(),
      linenWeave: generateLinenWeaveTexture(),
      tapiocaBrownSugar: generateBrownSugarTapiocaTexture(),
      tapiocaAmberMochi: generateAmberMochiTapiocaTexture(),
      milkTea: generateMilkTeaTexture(),
      clearGlass: generateClearGlassDewTexture(false),
      stripedStraw: generateClearGlassDewTexture(true),
      iceCrystal: generateIceCrystalTexture(),
      ceramicCream: generateCeramicGlazeTexture(0.83, 0.032, 84, 2601),
      ceramicSagePot: generateCeramicGlazeTexture(0.54, 0.075, 165, 2701),
      macaronBerry: generateCeramicGlazeTexture(0.63, 0.145, 12, 2801),
      macaronMatcha: generateCeramicGlazeTexture(0.64, 0.118, 136, 2901),
      brushedBrass: generateBrushedMetalTexture(),
      leafFoliage: generateBotanicalLeafTexture()
    };

    function makeStd(name, tSet, opts) {
      const mat = new THREE.MeshStandardMaterial(Object.assign({
        map: tSet.map,
        bumpMap: tSet.bumpMap,
        roughnessMap: tSet.roughnessMap,
        bumpScale: 0.015,
        envMap: envMap,
        envMapIntensity: 1.0
      }, opts || {}));
      mat.name = name;
      return mat;
    }

    function makePhys(name, tSet, opts) {
      const mat = new THREE.MeshPhysicalMaterial(Object.assign({
        map: tSet.map,
        bumpMap: tSet.bumpMap,
        roughnessMap: tSet.roughnessMap,
        bumpScale: 0.008,
        envMap: envMap,
        envMapIntensity: 1.35
      }, opts || {}));
      mat.name = name;
      return mat;
    }

    const materials = {
      walnutTableMat: makeStd('walnutTableMat', tex.walnutWood, {
        roughness: 0.54, metalness: 0.03, bumpScale: 0.022, envMapIntensity: 0.85
      }),
      terracottaFloorMat: makeStd('terracottaFloorMat', tex.terracottaFloor, {
        roughness: 0.72, metalness: 0.02, bumpScale: 0.028, envMapIntensity: 0.65
      }),
      linenCoasterMat: makeStd('linenCoasterMat', tex.linenWeave, {
        roughness: 0.86, metalness: 0.0, bumpScale: 0.018, envMapIntensity: 0.45
      }),
      brownSugarPearlMat: makePhys('brownSugarPearlMat', tex.tapiocaBrownSugar, {
        roughness: 0.15, metalness: 0.02, clearcoat: 0.92, clearcoatRoughness: 0.08,
        bumpScale: 0.010, envMapIntensity: 1.45
      }),
      amberMochiPearlMat: makePhys('amberMochiPearlMat', tex.tapiocaAmberMochi, {
        roughness: 0.14, metalness: 0.02, clearcoat: 0.95, clearcoatRoughness: 0.07,
        bumpScale: 0.010, envMapIntensity: 1.50
      }),
      milkTeaVolumeMat: makePhys('milkTeaVolumeMat', tex.milkTea, {
        roughness: 0.18, metalness: 0.0, transparent: true, opacity: 0.44,
        depthWrite: false, bumpScale: 0.006, envMapIntensity: 1.10, side: THREE.DoubleSide
      }),
      milkTeaMeniscusMat: makePhys('milkTeaMeniscusMat', tex.milkTea, {
        roughness: 0.16, metalness: 0.01, transparent: true, opacity: 0.84,
        clearcoat: 0.75, clearcoatRoughness: 0.12, bumpScale: 0.009, envMapIntensity: 1.25
      }),
      clearCupGlassMat: makePhys('clearCupGlassMat', tex.clearGlass, {
        roughness: 0.07, metalness: 0.05, transparent: true, opacity: 0.27,
        depthWrite: false, clearcoat: 1.0, clearcoatRoughness: 0.05,
        bumpScale: 0.006, envMapIntensity: 1.65, side: THREE.DoubleSide
      }),
      glassBowlMat: makePhys('glassBowlMat', tex.clearGlass, {
        roughness: 0.06, metalness: 0.06, transparent: true, opacity: 0.34,
        depthWrite: false, clearcoat: 1.0, clearcoatRoughness: 0.05,
        bumpScale: 0.006, envMapIntensity: 1.75, side: THREE.DoubleSide
      }),
      bobaStrawMat: makePhys('bobaStrawMat', tex.stripedStraw, {
        roughness: 0.09, metalness: 0.04, transparent: true, opacity: 0.46,
        depthWrite: false, clearcoat: 0.95, clearcoatRoughness: 0.06,
        bumpScale: 0.008, envMapIntensity: 1.50, side: THREE.DoubleSide
      }),
      iceCubeMat: makePhys('iceCubeMat', tex.iceCrystal, {
        roughness: 0.11, metalness: 0.02, transparent: true, opacity: 0.64,
        clearcoat: 1.0, clearcoatRoughness: 0.06, bumpScale: 0.014, envMapIntensity: 1.55
      }),
      teaBubbleMat: makePhys('teaBubbleMat', tex.iceCrystal, {
        roughness: 0.06, metalness: 0.04, transparent: true, opacity: 0.58,
        clearcoat: 1.0, bumpScale: 0.004, envMapIntensity: 1.60
      }),
      ceramicSaucerMat: makeStd('ceramicSaucerMat', tex.ceramicCream, {
        roughness: 0.22, metalness: 0.04, bumpScale: 0.010, envMapIntensity: 1.15
      }),
      ceramicPlanterMat: makeStd('ceramicPlanterMat', tex.ceramicSagePot, {
        roughness: 0.28, metalness: 0.04, bumpScale: 0.014, envMapIntensity: 1.05
      }),
      macaronBerryMat: makeStd('macaronBerryMat', tex.macaronBerry, {
        roughness: 0.46, metalness: 0.01, bumpScale: 0.014, envMapIntensity: 0.75
      }),
      macaronMatchaMat: makeStd('macaronMatchaMat', tex.macaronMatcha, {
        roughness: 0.46, metalness: 0.01, bumpScale: 0.014, envMapIntensity: 0.75
      }),
      brushedBrassMat: makeStd('brushedBrassMat', tex.brushedBrass, {
        roughness: 0.26, metalness: 0.88, bumpScale: 0.008, envMapIntensity: 1.65
      }),
      plantLeafMat: makeStd('plantLeafMat', tex.leafFoliage, {
        roughness: 0.38, metalness: 0.02, bumpScale: 0.016, envMapIntensity: 0.90,
        side: THREE.DoubleSide
      }),
      pipDoneMat: makePhys('pipDoneMat', tex.tapiocaAmberMochi, {
        roughness: 0.14, metalness: 0.12, emissive: new THREE.Color(oklchHex(0.45, 0.12, 72)),
        emissiveIntensity: 0.55, clearcoat: 0.9, bumpScale: 0.006, envMapIntensity: 1.4
      }),
      pipPendingMat: makeStd('pipPendingMat', tex.ceramicCream, {
        color: new THREE.Color(oklchHex(0.72, 0.03, 75)),
        roughness: 0.45, metalness: 0.02, bumpScale: 0.008, envMapIntensity: 0.8
      })
    };

    return { tex, materials };
  }

  global.OKLCHTextures = {
    oklchToRgb,
    oklchCss,
    oklchHex,
    buildAllMaterials
  };
})(window);
