(function (global) {
  'use strict';

  var MATERIAL_REGISTRY = [];

  // Precompute seamless 256x256 tileable noise & 3-octave FBM LUTs once (~2ms) so 1024x1024 & 512x512 textures build in <120ms!
  var LUT_SIZE = 256;
  var LUT_MASK = 255;
  var NOISE_LUT = new Float32Array(LUT_SIZE * LUT_SIZE);
  var FBM_LUT = new Float32Array(LUT_SIZE * LUT_SIZE);

  (function initNoiseLuts() {
    function gridHash(ix, iy, period, seed) {
      var px = ((ix % period) + period) % period;
      var py = ((iy % period) + period) % period;
      var n = (px * 374761393 + py * 668265263 + seed * 1442695041) | 0;
      n = (n ^ (n >>> 13)) * 1274126177;
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }

    function periodicNoise(nx, ny, cells, seed) {
      var gx = nx * cells;
      var gy = ny * cells;
      var xi = Math.floor(gx);
      var yi = Math.floor(gy);
      var xf = gx - xi;
      var yf = gy - yi;
      var u = xf * xf * (3 - 2 * xf);
      var v = yf * yf * (3 - 2 * yf);
      var a = gridHash(xi, yi, cells, seed);
      var b = gridHash(xi + 1, yi, cells, seed);
      var c = gridHash(xi, yi + 1, cells, seed);
      var d = gridHash(xi + 1, yi + 1, cells, seed);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }

    for (var y = 0; y < LUT_SIZE; y++) {
      var ny = y / LUT_SIZE;
      for (var x = 0; x < LUT_SIZE; x++) {
        var nx = x / LUT_SIZE;
        var idx = y * LUT_SIZE + x;
        NOISE_LUT[idx] = periodicNoise(nx, ny, 64, 137);
        FBM_LUT[idx] =
          0.52 * periodicNoise(nx, ny, 8, 251) +
          0.31 * periodicNoise(nx, ny, 16, 509) +
          0.17 * periodicNoise(nx, ny, 32, 773);
      }
    }
  })();

  function sampleLut(lut, fx, fy) {
    var ix = ((fx * LUT_SIZE) | 0) & LUT_MASK;
    var iy = ((fy * LUT_SIZE) | 0) & LUT_MASK;
    return lut[(iy << 8) + ix];
  }

  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function clampByte(v) {
    return v < 0 ? 0 : v > 255 ? 255 : v | 0;
  }

  function wrapCanvasTexture(canvas, isColor, repeatX, repeatY) {
    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    if (isColor) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  function buildTextureTrio(w, h, repeatX, repeatY, pixelFn) {
    var mapCanvas = document.createElement('canvas');
    mapCanvas.width = w;
    mapCanvas.height = h;
    var bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = w;
    bumpCanvas.height = h;
    var roughCanvas = document.createElement('canvas');
    roughCanvas.width = w;
    roughCanvas.height = h;

    var mCtx = mapCanvas.getContext('2d');
    var bCtx = bumpCanvas.getContext('2d');
    var rCtx = roughCanvas.getContext('2d');

    var mImg = mCtx.createImageData(w, h);
    var bImg = bCtx.createImageData(w, h);
    var rImg = rCtx.createImageData(w, h);

    var md = mImg.data;
    var bd = bImg.data;
    var rd = rImg.data;

    var out = { r: 200, g: 200, b: 200, bump: 128, rough: 128 };
    var invW = 1.0 / w;
    var invH = 1.0 / h;
    for (var y = 0; y < h; y++) {
      var ny = y * invH;
      var rowOff = y * w;
      for (var x = 0; x < w; x++) {
        var nx = x * invW;
        pixelFn(nx, ny, out);
        var idx = (rowOff + x) << 2;
        md[idx] = clampByte(out.r);
        md[idx + 1] = clampByte(out.g);
        md[idx + 2] = clampByte(out.b);
        md[idx + 3] = 255;

        var bv = clampByte(out.bump);
        bd[idx] = bv;
        bd[idx + 1] = bv;
        bd[idx + 2] = bv;
        bd[idx + 3] = 255;

        var rv = clampByte(out.rough);
        rd[idx] = rv;
        rd[idx + 1] = rv;
        rd[idx + 2] = rv;
        rd[idx + 3] = 255;
      }
    }

    mCtx.putImageData(mImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    return {
      map: wrapCanvasTexture(mapCanvas, true, repeatX, repeatY),
      bumpMap: wrapCanvasTexture(bumpCanvas, false, repeatX, repeatY),
      roughnessMap: wrapCanvasTexture(roughCanvas, false, repeatX, repeatY),
      resolution: w + 'x' + h
    };
  }

  // 1. Warm Honey Oak Workbench Wood (1024x1024 ground/desk surface)
  function generateOakWoodTextures(w, h, repX, repY) {
    var cLight = OKLCH.oklchToRgb(0.63, 0.092, 69);
    var cDark = OKLCH.oklchToRgb(0.45, 0.078, 59);
    return buildTextureTrio(w, h, repX, repY, function (nx, ny, out) {
      var ny5 = ny * 5.0;
      var plankIdx = ny5 | 0;
      var plankSeam = Math.abs(ny5 - Math.round(ny5));
      var warp = sampleLut(FBM_LUT, nx * 0.65 + plankIdx * 0.23, ny * 1.45) * 0.42;
      var ring = Math.sin((ny * 32.0 + warp * 13.5 + plankIdx * 2.1) * Math.PI);
      var grain = 0.5 + 0.5 * ring;
      var fineFiber = sampleLut(NOISE_LUT, nx * 2.4, ny * 0.45 + plankIdx * 0.17);
      var t = grain * 0.68 + fineFiber * 0.32;
      if (plankSeam < 0.014) t *= 0.35;
      out.r = (cDark.r + (cLight.r - cDark.r) * t) * 255;
      out.g = (cDark.g + (cLight.g - cDark.g) * t) * 255;
      out.b = (cDark.b + (cLight.b - cDark.b) * t) * 255;
      out.bump = plankSeam < 0.014 ? 42 : 95 + t * 115;
      out.rough = plankSeam < 0.014 ? 225 : 185 - t * 65;
    });
  }

  // 2. Deep Walnut Hardwood Trim & Shelves (512x512)
  function generateDarkWalnutTextures(w, h, repX, repY) {
    var cLight = OKLCH.oklchToRgb(0.39, 0.064, 56);
    var cDark = OKLCH.oklchToRgb(0.25, 0.045, 48);
    return buildTextureTrio(w, h, repX, repY, function (nx, ny, out) {
      var swirl = sampleLut(FBM_LUT, nx * 0.9, ny * 1.3);
      var wave = 0.5 + 0.5 * Math.sin((nx * 24.0 + swirl * 9.5) * Math.PI);
      var pore = sampleLut(NOISE_LUT, nx * 0.85, ny * 1.9);
      var t = wave * 0.72 + pore * 0.28;
      out.r = (cDark.r + (cLight.r - cDark.r) * t) * 255;
      out.g = (cDark.g + (cLight.g - cDark.g) * t) * 255;
      out.b = (cDark.b + (cLight.b - cDark.b) * t) * 255;
      out.bump = 90 + t * 110;
      out.rough = 175 - t * 55;
    });
  }

  // 3. Woven Natural Linen Studio Mat (512x512)
  function generateWovenFabricTextures(w, h, repX, repY) {
    var cLight = OKLCH.oklchToRgb(0.73, 0.040, 80);
    var cDark = OKLCH.oklchToRgb(0.58, 0.050, 73);
    return buildTextureTrio(w, h, repX, repY, function (nx, ny, out) {
      var wx = Math.sin(nx * Math.PI * 112.0);
      var wy = Math.sin(ny * Math.PI * 112.0);
      var overUnder = ((((nx * 56) | 0) + ((ny * 56) | 0)) & 1) ? 0.056 : -0.056;
      var weave = 0.5 + 0.24 * Math.abs(wx) + 0.24 * Math.abs(wy) + overUnder;
      var slub = sampleLut(FBM_LUT, nx * 1.8, ny * 1.8) * 0.22;
      var t = weave * 0.8 + slub;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      out.r = (cDark.r + (cLight.r - cDark.r) * t) * 255;
      out.g = (cDark.g + (cLight.g - cDark.g) * t) * 255;
      out.b = (cDark.b + (cLight.b - cDark.b) * t) * 255;
      out.bump = 75 + t * 145;
      out.rough = 235 - t * 38;
    });
  }

  // 4. Studio Corkboard & Warm Plaster Wall (1024x1024)
  function generateCorkWallTextures(w, h, repX, repY) {
    var cBase = OKLCH.oklchToRgb(0.58, 0.082, 64);
    var cDark = OKLCH.oklchToRgb(0.41, 0.068, 54);
    var cHighlight = OKLCH.oklchToRgb(0.67, 0.076, 70);
    return buildTextureTrio(w, h, repX, repY, function (nx, ny, out) {
      var gran1 = sampleLut(NOISE_LUT, nx * 1.5, ny * 1.5);
      var gran2 = sampleLut(NOISE_LUT, nx * 3.1 + 0.37, ny * 3.1 + 0.19);
      var cloud = sampleLut(FBM_LUT, nx, ny);
      var cell = gran1 * 0.52 + gran2 * 0.33 + cloud * 0.15;
      var r, g, b;
      if (cell < 0.36) {
        var u = cell / 0.36;
        r = cDark.r + (cBase.r - cDark.r) * u;
        g = cDark.g + (cBase.g - cDark.g) * u;
        b = cDark.b + (cBase.b - cDark.b) * u;
      } else {
        var u2 = (cell - 0.36) / 0.64;
        r = cBase.r + (cHighlight.r - cBase.r) * u2;
        g = cBase.g + (cHighlight.g - cBase.g) * u2;
        b = cBase.b + (cHighlight.b - cBase.b) * u2;
      }
      out.r = r * 255;
      out.g = g * 255;
      out.b = b * 255;
      out.bump = 65 + cell * 160;
      out.rough = 240 - cell * 42;
    });
  }

  // 5. Molded Ivory Acrylic Pegboard Plastic (512x512)
  function generatePegboardPlasticTextures(w, h, repX, repY) {
    var cLight = OKLCH.oklchToRgb(0.89, 0.024, 88);
    var cShade = OKLCH.oklchToRgb(0.79, 0.030, 84);
    return buildTextureTrio(w, h, repX, repY, function (nx, ny, out) {
      var microMatte = sampleLut(NOISE_LUT, nx * 2.5, ny * 2.5);
      var gx = Math.abs(((nx * 16) % 1) - 0.5) * 2.0;
      var gy = Math.abs(((ny * 16) % 1) - 0.5) * 2.0;
      var rib = Math.max(gx, gy) > 0.92 ? 0.85 : 1.0;
      var t = (0.55 + microMatte * 0.45) * rib;
      out.r = (cShade.r + (cLight.r - cShade.r) * t) * 255;
      out.g = (cShade.g + (cLight.g - cShade.g) * t) * 255;
      out.b = (cShade.b + (cLight.b - cShade.b) * t) * 255;
      out.bump = 108 + microMatte * 65 - (1 - rib) * 70;
      out.rough = 128 + (1 - microMatte) * 48;
    });
  }

  // 6. Toy Polyethylene Bead Resin (512x512)
  function generateBeadResinTextures(w, h, repX, repY) {
    return buildTextureTrio(w, h, repX, repY, function (nx, ny, out) {
      var extrudeLine = 0.5 + 0.5 * Math.sin(nx * Math.PI * 38.0);
      var waxy = sampleLut(FBM_LUT, nx * 2.0, ny * 2.0);
      var sheen = 0.86 + extrudeLine * 0.06 + waxy * 0.08;
      var val = sheen * 255;
      out.r = val;
      out.g = val;
      out.b = val * 0.99;
      out.bump = 112 + extrudeLine * 46 + waxy * 42;
      out.rough = 148 - waxy * 54 - extrudeLine * 18;
    });
  }

  // 7. Glazed Speckled Stoneware Ceramic Dish (512x512)
  function generateCeramicGlazeTextures(w, h, repX, repY) {
    var cGlaze = OKLCH.oklchToRgb(0.86, 0.030, 84);
    var cRim = OKLCH.oklchToRgb(0.75, 0.048, 72);
    var cSpeck = OKLCH.oklchToRgb(0.46, 0.055, 58);
    return buildTextureTrio(w, h, repX, repY, function (nx, ny, out) {
      var dx = nx - 0.5;
      var dy = ny - 0.5;
      var rad = Math.sqrt(dx * dx + dy * dy) * 2.0;
      var wheelRing = 0.5 + 0.5 * Math.sin(rad * Math.PI * 26.0);
      var speckleNoise = sampleLut(NOISE_LUT, nx * 2.3 + 0.11, ny * 2.3 + 0.43);
      var isSpeck = speckleNoise > 0.865;
      var t = Math.min(1, rad * 0.45) * 0.5 + wheelRing * 0.18;
      var r = cGlaze.r * (1 - t) + cRim.r * t;
      var g = cGlaze.g * (1 - t) + cRim.g * t;
      var b = cGlaze.b * (1 - t) + cRim.b * t;
      if (isSpeck) {
        r = cSpeck.r;
        g = cSpeck.g;
        b = cSpeck.b;
      }
      out.r = r * 255;
      out.g = g * 255;
      out.b = b * 255;
      out.bump = isSpeck ? 92 : 120 + wheelRing * 36;
      out.rough = isSpeck ? 155 : 68 + wheelRing * 28;
    });
  }

  // 8. Brushed Anisotropic Metal & Enamel (512x512)
  function generateMetalOrEnamelTextures(w, h, repX, repY, baseOklch, darkOklch, brushScale, offset) {
    var cBase = OKLCH.oklchToRgb(baseOklch.L, baseOklch.C, baseOklch.h);
    var cDark = OKLCH.oklchToRgb(darkOklch.L, darkOklch.C, darkOklch.h);
    return buildTextureTrio(w, h, repX, repY, function (nx, ny, out) {
      var streak = sampleLut(NOISE_LUT, nx * 0.22 + offset, ny * brushScale + offset);
      var shimmer = sampleLut(FBM_LUT, nx + offset, ny + offset);
      var t = streak * 0.62 + shimmer * 0.38;
      out.r = (cDark.r + (cBase.r - cDark.r) * t) * 255;
      out.g = (cDark.g + (cBase.g - cDark.g) * t) * 255;
      out.b = (cDark.b + (cBase.b - cDark.b) * t) * 255;
      out.bump = 104 + streak * 72;
      out.rough = 92 + (1 - t) * 66;
    });
  }

  // 9. Translucent Cellulose Baking Parchment Sheet (512x512)
  function generateParchmentPaperTextures(w, h, repX, repY) {
    var cLight = OKLCH.oklchToRgb(0.93, 0.018, 88);
    var cFiber = OKLCH.oklchToRgb(0.84, 0.028, 82);
    return buildTextureTrio(w, h, repX, repY, function (nx, ny, out) {
      var fiber = sampleLut(FBM_LUT, nx * 2.5, ny * 2.5);
      var d1 = (nx + ny * 0.35 - 0.68) * 26.0;
      var d2 = (ny - nx * 0.25 - 0.42) * 28.0;
      var crease1 = Math.exp(-d1 * d1);
      var crease2 = Math.exp(-d2 * d2);
      var crinkle = Math.min(1, fiber * 0.78 + (crease1 + crease2) * 0.35);
      out.r = (cFiber.r + (cLight.r - cFiber.r) * crinkle) * 255;
      out.g = (cFiber.g + (cLight.g - cFiber.g) * crinkle) * 255;
      out.b = (cFiber.b + (cLight.b - cFiber.b) * crinkle) * 255;
      out.bump = 105 + crinkle * 105;
      out.rough = 175 - crinkle * 40;
    });
  }

  function createRadialContactShadowTexture(size) {
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size * 0.49);
    g.addColorStop(0.0, 'rgba(24, 13, 5, 0.62)');
    g.addColorStop(0.45, 'rgba(28, 15, 6, 0.36)');
    g.addColorStop(0.78, 'rgba(32, 18, 8, 0.11)');
    g.addColorStop(1.0, 'rgba(32, 18, 8, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createSkyGradientTexture(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    var ctx = c.getContext('2d');
    var S = OKLCH.STUDIO_OKLCH;
    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, OKLCH.oklchToCss(S.skyTop.L, S.skyTop.C, S.skyTop.h));
    g.addColorStop(0.52, OKLCH.oklchToCss(S.skyMid.L, S.skyMid.C, S.skyMid.h));
    g.addColorStop(1.0, OKLCH.oklchToCss(S.skyHorizon.L, S.skyHorizon.C, S.skyHorizon.h));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    var rng = makeRng(12345);
    for (var i = 0; i < 18; i++) {
      var cx = rng() * w;
      var cy = (0.14 + rng() * 0.44) * h;
      var rx = (0.08 + rng() * 0.18) * w;
      var cg = ctx.createRadialGradient(cx, cy, rx * 0.1, cx, cy, rx);
      cg.addColorStop(0, 'rgba(255, 249, 236, 0.24)');
      cg.addColorStop(1, 'rgba(255, 249, 236, 0.0)');
      ctx.fillStyle = cg;
      ctx.fillRect(cx - rx, cy - rx, rx * 2, rx * 2);
    }
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createSteamPuffTexture(size) {
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(size / 2, size / 2, size * 0.04, size / 2, size / 2, size * 0.48);
    g.addColorStop(0.0, 'rgba(255, 252, 246, 0.65)');
    g.addColorStop(0.5, 'rgba(255, 250, 242, 0.26)');
    g.addColorStop(1.0, 'rgba(255, 250, 242, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function registerMaterial(id, surfaceLabel, texName, trio, params) {
    var cfg = Object.assign(
      {
        map: trio.map,
        bumpMap: trio.bumpMap,
        roughnessMap: trio.roughnessMap,
        bumpScale: 0.018,
        roughness: 0.5,
        metalness: 0.04
      },
      params || {}
    );
    var mat = new THREE.MeshStandardMaterial(cfg);
    MATERIAL_REGISTRY.push({
      id: id,
      surface: surfaceLabel,
      generator: texName + ' (' + trio.resolution + ')',
      map: id + '.map',
      bumpMap: id + '.bumpMap',
      roughnessMap: id + '.roughnessMap',
      roughness: cfg.roughness,
      metalness: cfg.metalness
    });
    return mat;
  }

  function buildAllStudioMaterials() {
    MATERIAL_REGISTRY.length = 0;

    var oakTrio = generateOakWoodTextures(1024, 1024, 2, 2);
    var walnutTrio = generateDarkWalnutTextures(512, 512, 2, 1);
    var linenTrio = generateWovenFabricTextures(512, 512, 3, 3);
    var corkTrio = generateCorkWallTextures(1024, 1024, 3, 2);
    var pegboardTrio = generatePegboardPlasticTextures(512, 512, 2, 2);
    var beadTrio = generateBeadResinTextures(512, 512, 1, 1);
    var ceramicTrio = generateCeramicGlazeTextures(512, 512, 1, 1);
    var steelTrio = generateMetalOrEnamelTextures(
      512, 512, 1, 1,
      { L: 0.78, C: 0.014, h: 250 },
      { L: 0.58, C: 0.018, h: 250 },
      3.4, 0.13
    );
    var brassTrio = generateMetalOrEnamelTextures(
      512, 512, 1, 1,
      { L: 0.76, C: 0.125, h: 83 },
      { L: 0.56, C: 0.108, h: 74 },
      2.6, 0.37
    );
    var ironCoralTrio = generateMetalOrEnamelTextures(
      512, 512, 1, 1,
      { L: 0.60, C: 0.172, h: 31 },
      { L: 0.45, C: 0.148, h: 27 },
      0.8, 0.61
    );
    var parchmentTrio = generateParchmentPaperTextures(512, 512, 1, 1);

    var mats = {
      matWorkbenchOak: registerMaterial(
        'matWorkbenchOak',
        '作業台天板・木工テーブル（オーク材）',
        'generateOakWoodTextures',
        oakTrio,
        { roughness: 0.58, metalness: 0.02, bumpScale: 0.022 }
      ),
      matWalnutTrim: registerMaterial(
        'matWalnutTrim',
        '飾り棚・余りビーズ枠・アイロン持ち手・視点ノブ（ウォールナット材）',
        'generateDarkWalnutTextures',
        walnutTrio,
        { roughness: 0.46, metalness: 0.04, bumpScale: 0.018 }
      ),
      matLinenMat: registerMaterial(
        'matLinenMat',
        '作業マット・アイロン布コード（織りリネン布）',
        'generateWovenFabricTextures',
        linenTrio,
        { roughness: 0.88, metalness: 0.0, bumpScale: 0.024 }
      ),
      matCorkWall: registerMaterial(
        'matCorkWall',
        '工房背面コルクボード壁',
        'generateCorkWallTextures',
        corkTrio,
        { roughness: 0.90, metalness: 0.0, bumpScale: 0.026 }
      ),
      matPegboardAcrylic: registerMaterial(
        'matPegboardAcrylic',
        'アイロンビーズ型板・ペグ突起（アイボリーアクリル樹脂）',
        'generatePegboardPlasticTextures',
        pegboardTrio,
        { roughness: 0.36, metalness: 0.03, bumpScale: 0.012 }
      ),
      matBeadResin: registerMaterial(
        'matBeadResin',
        '未溶融・粒くっきりアイロンビーズ＆余りビーズ（ポリエチレン樹脂）',
        'generateBeadResinTextures',
        beadTrio,
        { roughness: 0.36, metalness: 0.03, bumpScale: 0.014, color: 0xffffff }
      ),
      matBeadGlossy: registerMaterial(
        'matBeadGlossy',
        '熱融合コア・ツヤツヤ完成プレート・とろけプレート（高光沢溶融樹脂）',
        'generateBeadResinTextures',
        beadTrio,
        { roughness: 0.15, metalness: 0.05, bumpScale: 0.008, color: 0xffffff }
      ),
      matCeramicBowl: registerMaterial(
        'matCeramicBowl',
        '8色ビーズ小皿・アイロン置き台（釉薬ストーンウェア陶器）',
        'generateCeramicGlazeTextures',
        ceramicTrio,
        { roughness: 0.20, metalness: 0.05, bumpScale: 0.012 }
      ),
      matBrushedSteel: registerMaterial(
        'matBrushedSteel',
        'アイロン底面ソールプレート（ヘアラインステンレス金属）',
        'generateMetalOrEnamelTextures(steel)',
        steelTrio,
        { roughness: 0.22, metalness: 0.88, bumpScale: 0.012 }
      ),
      matBrassHook: registerMaterial(
        'matBrassHook',
        '壁掛けコレクションフック・アイロンダイヤル金具（真鍮金属）',
        'generateMetalOrEnamelTextures(brass)',
        brassTrio,
        { roughness: 0.26, metalness: 0.84, bumpScale: 0.012 }
      ),
      matIronShell: registerMaterial(
        'matIronShell',
        'アイロン本体カバー（コーラルホーロー塗装金属）',
        'generateMetalOrEnamelTextures(enamel)',
        ironCoralTrio,
        { roughness: 0.24, metalness: 0.16, bumpScale: 0.010 }
      ),
      matParchmentSheet: registerMaterial(
        'matParchmentSheet',
        'クッキングシート（半透明パーチメント紙）',
        'generateParchmentPaperTextures',
        parchmentTrio,
        {
          roughness: 0.62,
          metalness: 0.0,
          bumpScale: 0.015,
          transparent: true,
          opacity: 0.48,
          side: THREE.DoubleSide,
          depthWrite: false
        }
      ),

      texContactShadow: createRadialContactShadowTexture(512),
      texSkyGradient: createSkyGradientTexture(512, 512),
      texSteamPuff: createSteamPuffTexture(128),
      beadTrio: beadTrio
    };

    return mats;
  }

  global.TEXTURES = {
    MATERIAL_REGISTRY: MATERIAL_REGISTRY,
    buildAllStudioMaterials: buildAllStudioMaterials
  };
})(window);
