// ============================================================================
// High-Speed LUT Procedural Canvas2D Texture Suite
// 11 Texture Sets >= 512x512 (Pond Water & Ground 1024x1024)
// Precomputes tileable 256x256 FBM & Noise LUTs + Sin LUT for <150ms startup
// Every material set derives matched map + bumpMap + roughnessMap from shared height/albedo
// ============================================================================
(function () {
  'use strict';

  const { oklchToRgb } = window.GameConfig;

  // 1. Precomputed 256x256 Tileable Noise & 3-Octave FBM LUTs + 1024-entry Sin LUT
  const PERM = new Uint8Array(512);
  const NOISE_LUT = new Float32Array(256 * 256);
  const FBM_LUT = new Float32Array(256 * 256);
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

    const inv = 1 / 256;
    for (let y = 0; y < 256; y++) {
      const v = y * inv;
      const row = y << 8;
      for (let x = 0; x < 256; x++) {
        const u = x * inv;
        const n1 = tileNoise(u, v, 8);
        const n2 = tileNoise(u, v, 16);
        const n3 = tileNoise(u, v, 32);
        NOISE_LUT[row | x] = n3;
        FBM_LUT[row | x] = n1 * 0.5714 + n2 * 0.2857 + n3 * 0.1429;
      }
    }
  })();

  function fastSin(turns) {
    return SIN_LUT[(Math.floor(turns * 1024) & 1023)];
  }

  function fastCos(turns) {
    return SIN_LUT[((Math.floor(turns * 1024) + 256) & 1023)];
  }

  function sampleFbm(px, py, shift) {
    const sx = (px >> shift) & 255;
    const sy = (py >> shift) & 255;
    return FBM_LUT[(sy << 8) | sx];
  }

  function sampleNoise(px, py, shift) {
    const sx = (px >> shift) & 255;
    const sy = (py >> shift) & 255;
    return NOISE_LUT[(sy << 8) | sx];
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clampByte(v) {
    return v < 0 ? 0 : v > 255 ? 255 : v | 0;
  }

  function buildTextureTriplet(size, repeatX, repeatY, rowColFn) {
    const mapCanvas = document.createElement('canvas');
    const bumpCanvas = document.createElement('canvas');
    const roughCanvas = document.createElement('canvas');
    mapCanvas.width = bumpCanvas.width = roughCanvas.width = size;
    mapCanvas.height = bumpCanvas.height = roughCanvas.height = size;

    const mapCtx = mapCanvas.getContext('2d');
    const bumpCtx = bumpCanvas.getContext('2d');
    const roughCtx = roughCanvas.getContext('2d');

    const mapImg = mapCtx.createImageData(size, size);
    const bumpImg = bumpCtx.createImageData(size, size);
    const roughImg = roughCtx.createImageData(size, size);

    const md = mapImg.data;
    const bd = bumpImg.data;
    const rd = roughImg.data;

    const out = { r: 128, g: 128, b: 128, bump: 128, rough: 128 };
    const inv = 1 / size;

    for (let y = 0; y < size; y++) {
      const v = y * inv;
      const rowOffset = y * size;
      for (let x = 0; x < size; x++) {
        const u = x * inv;
        rowColFn(x, y, u, v, out);
        const idx = (rowOffset + x) << 2;

        md[idx] = clampByte(out.r);
        md[idx + 1] = clampByte(out.g);
        md[idx + 2] = clampByte(out.b);
        md[idx + 3] = 255;

        const bv = clampByte(out.bump);
        bd[idx] = bv;
        bd[idx + 1] = bv;
        bd[idx + 2] = bv;
        bd[idx + 3] = 255;

        const rv = clampByte(out.rough);
        rd[idx] = rv;
        rd[idx + 1] = rv;
        rd[idx + 2] = rv;
        rd[idx + 3] = 255;
      }
    }

    mapCtx.putImageData(mapImg, 0, 0);
    bumpCtx.putImageData(bumpImg, 0, 0);
    roughCtx.putImageData(roughImg, 0, 0);

    const mapTex = new THREE.CanvasTexture(mapCanvas);
    const bumpTex = new THREE.CanvasTexture(bumpCanvas);
    const roughTex = new THREE.CanvasTexture(roughCanvas);
    mapTex.encoding = THREE.sRGBEncoding;

    [mapTex, bumpTex, roughTex].forEach(function (t) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX, repeatY);
      t.needsUpdate = true;
    });

    return { map: mapTex, bumpMap: bumpTex, roughnessMap: roughTex };
  }

  // 1. Pond Water Surface (1024x1024)
  function createWaterTextureSet() {
    const deep = oklchToRgb(0.27, 0.088, 236);
    const mid = oklchToRgb(0.37, 0.102, 214);
    const glint = oklchToRgb(0.56, 0.105, 198);
    return buildTextureTriplet(1024, 5, 5, function (x, y, u, v, out) {
      const n1 = sampleFbm(x, y, 2);
      const n2 = sampleFbm(x + 380, y + 195, 1);
      const wave = 0.5 + 0.5 * fastSin(u * 6 + n1 * 2.2) * fastCos(v * 6 + n2 * 2.2);
      const diff = Math.abs(n1 - n2) * 3.4;
      const cBase = diff < 1 ? (1 - diff) : 0;
      const caustic = cBase * cBase;
      const t = wave * 0.55 + n1 * 0.45;

      out.r = lerp(deep.r, mid.r, t) + caustic * (glint.r - mid.r) * 0.65;
      out.g = lerp(deep.g, mid.g, t) + caustic * (glint.g - mid.g) * 0.65;
      out.b = lerp(deep.b, mid.b, t) + caustic * (glint.b - mid.b) * 0.65;
      out.bump = 90 + wave * 95 + caustic * 55;
      out.rough = 26 + (1 - caustic) * 32;
    });
  }

  // 2. Pond Mud & Pebble Ground Bed (1024x1024)
  function createPondGroundTextureSet() {
    const mud = oklchToRgb(0.24, 0.048, 82);
    const sand = oklchToRgb(0.36, 0.062, 86);
    const moss = oklchToRgb(0.32, 0.095, 142);
    return buildTextureTriplet(1024, 6, 6, function (x, y, u, v, out) {
      const base = sampleFbm(x, y, 2);
      const grain = sampleNoise(x, y, 1);
      const mossRaw = (sampleFbm(x + 512, y + 205, 2) - 0.48) * 3.2;
      const mossMask = mossRaw < 0 ? 0 : (mossRaw > 1 ? 1 : mossRaw);
      const pebble = grain * grain;
      const mix = base * 0.72 + pebble * 0.28;

      const r = lerp(mud.r, sand.r, mix);
      const g = lerp(mud.g, sand.g, mix);
      const b = lerp(mud.b, sand.b, mix);

      out.r = lerp(r, moss.r, mossMask * 0.7);
      out.g = lerp(g, moss.g, mossMask * 0.7);
      out.b = lerp(b, moss.b, mossMask * 0.7);
      out.bump = 65 + base * 95 + pebble * 85;
      out.rough = 175 + (1 - pebble) * 55 + mossMask * 20;
    });
  }

  // 3. Botanical Lily Pad Leaf (512x512)
  function createLilyPadTextureSet() {
    const leafDark = oklchToRgb(0.42, 0.135, 144);
    const leafBright = oklchToRgb(0.58, 0.165, 136);
    const veinCol = oklchToRgb(0.68, 0.155, 124);
    return buildTextureTriplet(512, 1, 1, function (x, y, u, v, out) {
      const dx = u - 0.5;
      const dy = v - 0.5;
      const rad = Math.sqrt(dx * dx + dy * dy) * 2;
      const angTurns = Math.atan2(dy, dx) / (Math.PI * 2);
      const n = sampleFbm(x, y, 1);
      const cSpoke = Math.abs(fastCos(angTurns * 9 + n * 0.1));
      const cSpoke4 = cSpoke * cSpoke * cSpoke * cSpoke;
      const spoke = cSpoke4 * cSpoke4 * Math.max(0, 1 - rad * 0.75);
      const dew = sampleNoise(x, y, 0) > 0.90 ? 1 : 0;

      const t = Math.max(0, Math.min(1, 0.35 + n * 0.55 - rad * 0.2));
      out.r = lerp(lerp(leafDark.r, leafBright.r, t), veinCol.r, spoke * 0.68) + dew * 26;
      out.g = lerp(lerp(leafDark.g, leafBright.g, t), veinCol.g, spoke * 0.68) + dew * 30;
      out.b = lerp(lerp(leafDark.b, leafBright.b, t), veinCol.b, spoke * 0.68) + dew * 22;
      out.bump = 96 + spoke * 110 + dew * 48 + n * 24;
      out.rough = dew ? 32 : (95 + (1 - spoke) * 58);
    });
  }

  // 4. Cute Amphibian Ceramic-Gummy Skin (512x512)
  function createFrogSkinTextureSet() {
    return buildTextureTriplet(512, 2, 2, function (x, y, u, v, out) {
      const softCloud = sampleFbm(x, y, 1);
      const microPore = sampleNoise(x, y, 0);
      const spotRaw = (sampleFbm(x + 150, y + 340, 1) - 0.56) * 2.2;
      const gentleSpot = spotRaw > 0 ? spotRaw : 0;
      const lum = 205 + (softCloud - 0.5) * 42 + gentleSpot * 24 + (microPore - 0.5) * 10;

      out.r = lum * 0.98;
      out.g = lum * 1.02;
      out.b = lum * 0.95;
      out.bump = 118 + softCloud * 26 + microPore * 16;
      out.rough = 62 + (1 - softCloud) * 44;
    });
  }

  // 5. Translucent Gummy Cheek Balloon (512x512)
  function createCheekGummyTextureSet() {
    return buildTextureTriplet(512, 2, 2, function (x, y, u, v, out) {
      const n = sampleFbm(x, y, 1);
      const swirl = 0.5 + 0.5 * fastSin(u * 3 + v * 2 + n * 0.8);
      const fine = sampleNoise(x, y, 0);
      const base = 222 + swirl * 26 + (fine - 0.5) * 8;
      out.r = base;
      out.g = base * 0.99;
      out.b = base * 1.01;
      out.bump = 122 + swirl * 18 + fine * 8;
      out.rough = 24 + (1 - swirl) * 22;
    });
  }

  // 6. Aged Stage Wood Grain (512x512)
  function createWoodTextureSet() {
    const darkWood = oklchToRgb(0.32, 0.068, 56);
    const lightWood = oklchToRgb(0.49, 0.092, 64);
    return buildTextureTriplet(512, 2, 3, function (x, y, u, v, out) {
      const warp = sampleFbm(x, y, 1);
      const ring = 0.5 + 0.5 * fastSin(u * 14 + warp * 2.8);
      const fiber = sampleNoise(x * 2, y >> 1, 0);
      const t = ring * 0.68 + fiber * 0.32;

      out.r = lerp(darkWood.r, lightWood.r, t);
      out.g = lerp(darkWood.g, lightWood.g, t);
      out.b = lerp(darkWood.b, lightWood.b, t);
      out.bump = 75 + ring * 95 + fiber * 55;
      out.rough = 158 + (1 - ring) * 62;
    });
  }

  // 7. Mossy Shoreline Stone (512x512)
  function createStoneTextureSet() {
    const rockDark = oklchToRgb(0.34, 0.025, 245);
    const rockLight = oklchToRgb(0.54, 0.030, 235);
    const mossCol = oklchToRgb(0.45, 0.125, 138);
    return buildTextureTriplet(512, 2, 2, function (x, y, u, v, out) {
      const crag = sampleFbm(x, y, 1);
      const speckle = sampleNoise(x, y, 0);
      const mRaw = (sampleFbm(x + 200, y + 310, 1) - 0.53) * 3.6;
      const mossPatch = mRaw < 0 ? 0 : (mRaw > 1 ? 1 : mRaw);
      const t = crag * 0.72 + speckle * 0.28;

      const rr = lerp(rockDark.r, rockLight.r, t);
      const rg = lerp(rockDark.g, rockLight.g, t);
      const rb = lerp(rockDark.b, rockLight.b, t);

      out.r = lerp(rr, mossCol.r, mossPatch * 0.8);
      out.g = lerp(rg, mossCol.g, mossPatch * 0.8);
      out.b = lerp(rb, mossCol.b, mossPatch * 0.8);
      out.bump = 60 + crag * 125 + speckle * 45;
      out.rough = 165 + (1 - speckle) * 55 + mossPatch * 25;
    });
  }

  // 8. Brushed Brass Metal (512x512)
  function createBrassMetalTextureSet() {
    const brassBase = oklchToRgb(0.72, 0.135, 78);
    const brassDark = oklchToRgb(0.48, 0.098, 70);
    return buildTextureTriplet(512, 2, 2, function (x, y, u, v, out) {
      const streak = sampleNoise(x * 3, y >> 2, 0);
      const patina = sampleFbm(x, y, 1);
      const t = streak * 0.6 + patina * 0.4;

      out.r = lerp(brassDark.r, brassBase.r, t);
      out.g = lerp(brassDark.g, brassBase.g, t);
      out.b = lerp(brassDark.b, brassBase.b, t);
      out.bump = 105 + streak * 75 + patina * 30;
      out.rough = 48 + (1 - streak) * 56;
    });
  }

  // 9. Woven Choir Ribbon Cloth (512x512)
  function createFabricTextureSet() {
    return buildTextureTriplet(512, 3, 3, function (x, y, u, v, out) {
      const warpThread = 0.5 + 0.5 * fastSin(u * 48);
      const weftThread = 0.5 + 0.5 * fastSin(v * 48);
      const twill = warpThread * 0.5 + weftThread * 0.5;
      const fold = sampleFbm(x, y, 1);
      const lum = 195 + twill * 38 + (fold - 0.5) * 26;

      out.r = lum;
      out.g = lum;
      out.b = lum;
      out.bump = 90 + twill * 115;
      out.rough = 188 + (1 - twill) * 48;
    });
  }

  // 10. Sparkling High-Note Star Crystal & Lotus Petal (512x512)
  function createStarCrystalTextureSet() {
    return buildTextureTriplet(512, 1, 1, function (x, y, u, v, out) {
      const facet = sampleFbm(x, y, 1);
      const n = sampleNoise(x, y, 0);
      const sparkle = n * n * n;
      const lum = 212 + facet * 32 + sparkle * 35;
      out.r = lum;
      out.g = lum * 0.98;
      out.b = lum * 0.92;
      out.bump = 110 + facet * 90 + sparkle * 55;
      out.rough = 34 + (1 - sparkle) * 42;
    });
  }

  // 11. Resonant Low-Note Sound Orb Pearl (512x512)
  function createSoundOrbTextureSet() {
    return buildTextureTriplet(512, 1, 1, function (x, y, u, v, out) {
      const ring = 0.5 + 0.5 * fastSin(v * 5 + sampleFbm(x, y, 1) * 0.9);
      const lum = 204 + ring * 42;
      out.r = lum;
      out.g = lum * 0.96;
      out.b = lum * 0.98;
      out.bump = 108 + ring * 82;
      out.rough = 30 + (1 - ring) * 38;
    });
  }

  // Radial AO Contact Shadow Texture (256x256 smooth dark gradient)
  function createContactShadowTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.49);
    grad.addColorStop(0.0, 'rgba(6, 12, 22, 0.72)');
    grad.addColorStop(0.52, 'rgba(6, 12, 22, 0.36)');
    grad.addColorStop(1.0, 'rgba(6, 12, 22, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  class RoomEnvironment extends THREE.Scene {
    constructor() {
      super();
      const geometry = new THREE.BoxGeometry();
      geometry.deleteAttribute('uv');

      const roomMaterial = new THREE.MeshStandardMaterial({
        side: THREE.BackSide,
        color: 0x26324b,
        metalness: 0.0,
        roughness: 0.85
      });
      const room = new THREE.Mesh(geometry, roomMaterial);
      room.scale.set(30, 26, 30);
      this.add(room);

      const mainLight = new THREE.PointLight(0xdce8ff, 90, 60, 2);
      mainLight.position.set(0, 10, 4);
      this.add(mainLight);

      const warmLight = new THREE.PointLight(0xffb86b, 65, 50, 2);
      warmLight.position.set(-10, 4, 8);
      this.add(warmLight);

      const panelMatSky = new THREE.MeshBasicMaterial({ color: 0x9fc4ff });
      const topPanel = new THREE.Mesh(geometry, panelMatSky);
      topPanel.position.set(0, 12.2, 0);
      topPanel.scale.set(14, 0.4, 14);
      this.add(topPanel);

      const panelMatWarm = new THREE.MeshBasicMaterial({ color: 0xffcb80 });
      const leftPanel = new THREE.Mesh(geometry, panelMatWarm);
      leftPanel.position.set(-13.5, 3.5, 4.0);
      leftPanel.scale.set(0.4, 7.0, 9.0);
      this.add(leftPanel);

      const rightPanel = new THREE.Mesh(geometry, panelMatWarm);
      rightPanel.position.set(13.5, 3.5, 4.0);
      rightPanel.scale.set(0.4, 7.0, 9.0);
      this.add(rightPanel);

      const panelMatAqua = new THREE.MeshBasicMaterial({ color: 0x54b6c8 });
      const frontPanel = new THREE.Mesh(geometry, panelMatAqua);
      frontPanel.position.set(0, 2.0, 14.0);
      frontPanel.scale.set(12.0, 5.0, 0.4);
      this.add(frontPanel);
    }
  }

  function createAllTextures() {
    return {
      water: createWaterTextureSet(),
      pondGround: createPondGroundTextureSet(),
      lilyPad: createLilyPadTextureSet(),
      frogSkin: createFrogSkinTextureSet(),
      cheekGummy: createCheekGummyTextureSet(),
      wood: createWoodTextureSet(),
      stone: createStoneTextureSet(),
      brass: createBrassMetalTextureSet(),
      fabric: createFabricTextureSet(),
      starCrystal: createStarCrystalTextureSet(),
      soundOrb: createSoundOrbTextureSet(),
      contactShadow: createContactShadowTexture()
    };
  }

  window.GameTextures = {
    createAllTextures: createAllTextures,
    RoomEnvironment: RoomEnvironment
  };
})();
