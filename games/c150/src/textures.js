(function (global) {
  'use strict';

  const Utils = global.GameUtils;

  function makeCanvas(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }

  function deriveBumpAndRoughnessFromCanvas(srcCanvas, opts) {
    const THREE = global.THREE;
    const size = srcCanvas.width;
    const srcCtx = srcCanvas.getContext('2d');
    const srcData = srcCtx.getImageData(0, 0, size, size).data;

    const bumpCanvas = makeCanvas(size);
    const roughCanvas = makeCanvas(size);
    const bCtx = bumpCanvas.getContext('2d');
    const rCtx = roughCanvas.getContext('2d');
    const bImg = bCtx.createImageData(size, size);
    const rImg = rCtx.createImageData(size, size);

    const bumpGain = opts.bumpGain !== undefined ? opts.bumpGain : 1.15;
    const roughBase = opts.roughBase !== undefined ? opts.roughBase : 140;
    const roughSpan = opts.roughSpan !== undefined ? opts.roughSpan : 95;
    const invertRough = !!opts.invertRough;

    for (let i = 0; i < srcData.length; i += 4) {
      const lum = (0.299 * srcData[i] + 0.587 * srcData[i + 1] + 0.114 * srcData[i + 2]) / 255;
      const centered = (lum - 0.5) * bumpGain + 0.5;
      const bVal = Math.round(Utils.clamp(centered, 0, 1) * 255);

      const rNorm = invertRough ? lum : (1.0 - lum);
      const rVal = Math.round(Utils.clamp(roughBase + (rNorm - 0.5) * roughSpan, 12, 248));

      bImg.data[i] = bImg.data[i + 1] = bImg.data[i + 2] = bVal;
      bImg.data[i + 3] = 255;

      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = rVal;
      rImg.data[i + 3] = 255;
    }

    bCtx.putImageData(bImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    const wrap = (canvas, isSRGB, repX, repY) => {
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repX || 1, repY || 1);
      if (isSRGB && THREE.sRGBEncoding) {
        tex.encoding = THREE.sRGBEncoding;
      }
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    };

    const rx = opts.repeatX || 1;
    const ry = opts.repeatY || 1;
    return {
      name: opts.name,
      size: size + 'x' + size,
      map: wrap(srcCanvas, true, rx, ry),
      bumpMap: wrap(bumpCanvas, false, rx, ry),
      roughnessMap: wrap(roughCanvas, false, rx, ry)
    };
  }

  // 1. Ground 1: Station Polished Granite Terrazzo Tiles (1024x1024)
  function generateStoneTileTextureSet(rng) {
    const size = 1024;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');

    ctx.fillStyle = Utils.oklchToCss(0.75, 0.022, 78);
    ctx.fillRect(0, 0, size, size);

    const grid = 6;
    const cell = size / grid;
    for (let gx = 0; gx < grid; gx++) {
      for (let gy = 0; gy < grid; gy++) {
        const lShift = (rng() - 0.5) * 0.04;
        ctx.fillStyle = Utils.oklchToCss(0.77 + lShift, 0.020, 76 + (rng() - 0.5) * 12);
        ctx.fillRect(gx * cell + 3, gy * cell + 3, cell - 6, cell - 6);
      }
    }

    for (let i = 0; i < 4800; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 1 + rng() * 3.0;
      const bright = rng() > 0.48;
      ctx.fillStyle = bright
        ? Utils.oklchToCss(0.85, 0.016, 82, 0.36)
        : Utils.oklchToCss(0.58, 0.026, 66, 0.30);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = Utils.oklchToCss(0.63, 0.022, 74, 0.65);
    ctx.lineWidth = 3;
    for (let g = 0; g <= grid; g++) {
      const p = g * cell;
      ctx.beginPath();
      ctx.moveTo(p, 0); ctx.lineTo(p, size);
      ctx.moveTo(0, p); ctx.lineTo(size, p);
      ctx.stroke();
    }

    return deriveBumpAndRoughnessFromCanvas(c, {
      name: 'StoneTile_1024',
      bumpGain: 1.25,
      roughBase: 142,
      roughSpan: 95,
      repeatX: 3,
      repeatY: 2
    });
  }

  // 2. Ground 2: Shinkansen Cabin Woven Herringbone Carpet (1024x1024)
  function generateCabinCarpetTextureSet(rng) {
    const size = 1024;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');

    ctx.fillStyle = Utils.oklchToCss(0.46, 0.048, 248);
    ctx.fillRect(0, 0, size, size);

    const step = 16;
    ctx.lineWidth = 3;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const zig = ((x / step) + (y / step)) % 2 === 0;
        ctx.strokeStyle = zig
          ? Utils.oklchToCss(0.53, 0.055, 245, 0.65)
          : Utils.oklchToCss(0.38, 0.042, 252, 0.65);
        ctx.beginPath();
        if (zig) {
          ctx.moveTo(x, y); ctx.lineTo(x + step, y + step);
        } else {
          ctx.moveTo(x + step, y); ctx.lineTo(x, y + step);
        }
        ctx.stroke();
      }
    }

    ctx.fillStyle = Utils.oklchToCss(0.58, 0.075, 232, 0.25);
    for (let y = 64; y < size; y += 128) {
      ctx.fillRect(0, y, size, 14);
    }

    for (let i = 0; i < 5000; i++) {
      ctx.fillStyle = Utils.oklchToCss(0.35 + rng() * 0.28, 0.04, 245, 0.28);
      ctx.fillRect(rng() * size, rng() * size, 3, 2);
    }

    return deriveBumpAndRoughnessFromCanvas(c, {
      name: 'CabinCarpet_1024',
      bumpGain: 1.25,
      roughBase: 198,
      roughSpan: 70,
      repeatX: 4,
      repeatY: 2
    });
  }

  // 3. Ground 3: Scenic Meadow Grass & Soil (1024x1024)
  function generateGrassEarthTextureSet(rng) {
    const size = 1024;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');

    ctx.fillStyle = Utils.oklchToCss(0.56, 0.125, 142);
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 90; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 30 + rng() * 85;
      const grad = ctx.createRadialGradient(x, y, 2, x, y, rad);
      grad.addColorStop(0, Utils.oklchToCss(0.49 + (rng() - 0.5) * 0.1, 0.11, 132 + (rng() - 0.5) * 24, 0.55));
      grad.addColorStop(1, Utils.oklchToCss(0.56, 0.12, 142, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    for (let i = 0; i < 7500; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const h = 6 + rng() * 14;
      const tilt = (rng() - 0.5) * 7;
      ctx.strokeStyle = Utils.oklchToCss(0.46 + rng() * 0.22, 0.13, 135 + rng() * 20, 0.65);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + tilt, y - h);
      ctx.stroke();
    }

    return deriveBumpAndRoughnessFromCanvas(c, {
      name: 'GrassEarth_1024',
      bumpGain: 1.3,
      roughBase: 190,
      roughSpan: 75,
      repeatX: 6,
      repeatY: 3
    });
  }

  // 4. Brushed Stainless Metal (512x512)
  function generateBrushedMetalTextureSet(rng) {
    const size = 512;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');

    ctx.fillStyle = Utils.oklchToCss(0.76, 0.012, 240);
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 2400; i++) {
      const y = rng() * size;
      const x = rng() * size;
      const len = 30 + rng() * 160;
      const l = 0.66 + rng() * 0.22;
      ctx.strokeStyle = Utils.oklchToCss(l, 0.01, 240, 0.35);
      ctx.lineWidth = 0.8 + rng() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y);
      ctx.stroke();
    }

    ctx.strokeStyle = Utils.oklchToCss(0.54, 0.015, 240, 0.55);
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, size - 12, size - 12);

    return deriveBumpAndRoughnessFromCanvas(c, {
      name: 'BrushedMetal_512',
      bumpGain: 0.95,
      roughBase: 76,
      roughSpan: 70,
      repeatX: 1,
      repeatY: 1
    });
  }

  // 5. Shinkansen Painted Aerodynamic Aluminum Shell (512x512)
  function generatePaintedShellTextureSet(rng) {
    const size = 512;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, Utils.oklchToCss(0.89, 0.012, 235));
    grad.addColorStop(0.5, Utils.oklchToCss(0.86, 0.014, 235));
    grad.addColorStop(1, Utils.oklchToCss(0.83, 0.016, 235));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 2000; i++) {
      ctx.fillStyle = Utils.oklchToCss(0.82 + rng() * 0.09, 0.012, 235, 0.24);
      ctx.fillRect(rng() * size, rng() * size, 2, 2);
    }

    // Subtle horizontal coach sheen bands (no harsh vertical grid seams on curved nose/snow!)
    ctx.fillStyle = Utils.oklchToCss(0.91, 0.01, 235, 0.18);
    ctx.fillRect(0, size * 0.28, size, size * 0.08);

    return deriveBumpAndRoughnessFromCanvas(c, {
      name: 'PaintedShell_512',
      bumpGain: 0.70,
      roughBase: 68,
      roughSpan: 50,
      repeatX: 2,
      repeatY: 1
    });
  }

  // 6. Woven Seat & Furoshiki Fabric (512x512)
  function generateWovenFabricTextureSet(rng) {
    const size = 512;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');

    ctx.fillStyle = Utils.oklchToCss(0.76, 0.02, 230);
    ctx.fillRect(0, 0, size, size);

    const pitch = 8;
    for (let y = 0; y < size; y += pitch) {
      for (let x = 0; x < size; x += pitch) {
        const even = ((x / pitch) + (y / pitch)) % 2 === 0;
        ctx.fillStyle = even
          ? Utils.oklchToCss(0.82 + (rng() - 0.5) * 0.04, 0.02, 230, 0.65)
          : Utils.oklchToCss(0.68 + (rng() - 0.5) * 0.04, 0.02, 230, 0.65);
        ctx.fillRect(x + 1, y + 1, pitch - 2, pitch - 2);
      }
    }

    ctx.strokeStyle = Utils.oklchToCss(0.58, 0.02, 230, 0.35);
    ctx.lineWidth = 1.5;
    for (let d = -size; d < size * 2; d += 64) {
      ctx.beginPath();
      ctx.moveTo(d, 0); ctx.lineTo(d + size, size);
      ctx.moveTo(d, size); ctx.lineTo(d + size, 0);
      ctx.stroke();
    }

    return deriveBumpAndRoughnessFromCanvas(c, {
      name: 'WovenFabric_512',
      bumpGain: 1.35,
      roughBase: 192,
      roughSpan: 68,
      repeatX: 2,
      repeatY: 2
    });
  }

  // 7. Gorilla Fur & Leathery Skin Relief (512x512)
  function generateGorillaFurSkinTextureSet(rng) {
    const size = 512;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');

    ctx.fillStyle = Utils.oklchToCss(0.62, 0.02, 55);
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 6500; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 8 + rng() * 18;
      const curve = (rng() - 0.5) * 8;
      const lum = 0.46 + rng() * 0.34;
      ctx.strokeStyle = Utils.oklchToCss(lum, 0.022, 55, 0.58);
      ctx.lineWidth = 1.3 + rng() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + curve, y + len * 0.5, x + curve * 0.6, y + len);
      ctx.stroke();
    }

    return deriveBumpAndRoughnessFromCanvas(c, {
      name: 'GorillaFur_512',
      bumpGain: 1.45,
      roughBase: 175,
      roughSpan: 85,
      repeatX: 2,
      repeatY: 2
    });
  }

  // 8. Natural Wood & Bamboo Grain (512x512)
  function generateWoodBambooTextureSet(rng) {
    const size = 512;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');

    ctx.fillStyle = Utils.oklchToCss(0.72, 0.085, 74);
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 2) {
      const wave = Math.sin(y * 0.045) * 0.04 + (rng() - 0.5) * 0.03;
      ctx.fillStyle = Utils.oklchToCss(0.70 + wave, 0.088, 72 + wave * 40, 0.65);
      ctx.fillRect(0, y, size, 2);
    }

    for (let i = 0; i < 48; i++) {
      const y = rng() * size;
      ctx.strokeStyle = Utils.oklchToCss(0.55, 0.09, 64, 0.42);
      ctx.lineWidth = 1 + rng() * 2.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.33, y + (rng() - 0.5) * 26, size * 0.66, y + (rng() - 0.5) * 26, size, y);
      ctx.stroke();
    }

    return deriveBumpAndRoughnessFromCanvas(c, {
      name: 'WoodGrain_512',
      bumpGain: 1.25,
      roughBase: 148,
      roughSpan: 80,
      repeatX: 1,
      repeatY: 1
    });
  }

  // 9. Scenic Sparkling River Water Surface (512x512)
  function generateWaterSurfaceTextureSet(rng) {
    const size = 512;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');

    ctx.fillStyle = Utils.oklchToCss(0.58, 0.125, 228);
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 320; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const w = 35 + rng() * 110;
      const h = 5 + rng() * 12;
      const bright = rng() > 0.35;
      ctx.strokeStyle = bright
        ? Utils.oklchToCss(0.79, 0.085, 218, 0.38)
        : Utils.oklchToCss(0.45, 0.135, 236, 0.36);
      ctx.lineWidth = 1.8 + rng() * 2.2;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.5, y);
      ctx.quadraticCurveTo(x, y + (rng() - 0.5) * h * 2, x + w * 0.5, y);
      ctx.stroke();
    }

    return deriveBumpAndRoughnessFromCanvas(c, {
      name: 'RiverWater_512',
      bumpGain: 1.4,
      roughBase: 36,
      roughSpan: 48,
      invertRough: true,
      repeatX: 6,
      repeatY: 2
    });
  }

  // 10. Organic Peel & Stitched Leather Texture (512x512)
  function generateOrganicLeatherPeelTextureSet(rng) {
    const size = 512;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');

    ctx.fillStyle = Utils.oklchToCss(0.78, 0.03, 82);
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 2200; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rx = 3 + rng() * 7;
      const ry = 2 + rng() * 5;
      ctx.strokeStyle = Utils.oklchToCss(0.68 + (rng() - 0.5) * 0.14, 0.035, 78, 0.42);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
      ctx.stroke();
    }

    return deriveBumpAndRoughnessFromCanvas(c, {
      name: 'OrganicPeel_512',
      bumpGain: 1.2,
      roughBase: 126,
      roughSpan: 82,
      repeatX: 1,
      repeatY: 1
    });
  }

  function createContactShadowTexture() {
    const THREE = global.THREE;
    const size = 256;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.05, size * 0.5, size * 0.5, size * 0.48);
    grad.addColorStop(0.0, 'rgba(12, 16, 26, 0.56)');
    grad.addColorStop(0.45, 'rgba(14, 18, 28, 0.30)');
    grad.addColorStop(0.78, 'rgba(16, 20, 30, 0.09)');
    grad.addColorStop(1.0, 'rgba(16, 20, 30, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function createSkyDomeTexture() {
    const THREE = global.THREE;
    const size = 512;
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0.0, Utils.oklchToCss(0.54, 0.115, 246));
    grad.addColorStop(0.36, Utils.oklchToCss(0.71, 0.088, 234));
    grad.addColorStop(0.54, Utils.oklchToCss(0.84, 0.048, 212));
    grad.addColorStop(0.62, Utils.oklchToCss(0.87, 0.045, 92));
    grad.addColorStop(1.0, Utils.oklchToCss(0.68, 0.06, 138));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  function createMaterialLibrary() {
    const THREE = global.THREE;
    const rng = Utils.createPRNG(20261229);

    const sets = {
      stoneTile: generateStoneTileTextureSet(rng),
      cabinCarpet: generateCabinCarpetTextureSet(rng),
      grassEarth: generateGrassEarthTextureSet(rng),
      brushedMetal: generateBrushedMetalTextureSet(rng),
      paintedShell: generatePaintedShellTextureSet(rng),
      wovenFabric: generateWovenFabricTextureSet(rng),
      gorillaFur: generateGorillaFurSkinTextureSet(rng),
      woodGrain: generateWoodBambooTextureSet(rng),
      riverWater: generateWaterSurfaceTextureSet(rng),
      organicPeel: generateOrganicLeatherPeelTextureSet(rng)
    };

    const registry = [];
    function registerStdMat(id, label, texSet, params) {
      const mat = new THREE.MeshStandardMaterial(Object.assign({
        map: texSet.map,
        bumpMap: texSet.bumpMap,
        roughnessMap: texSet.roughnessMap,
        bumpScale: params.bumpScale !== undefined ? params.bumpScale : 0.018
      }, params));
      registry.push({
        id,
        label,
        map: texSet.name + '_map',
        bumpMap: texSet.name + '_bump',
        roughnessMap: texSet.name + '_rough',
        roughness: mat.roughness,
        metalness: mat.metalness
      });
      return mat;
    }

    const mats = {
      stationFloor: registerStdMat('matStationFloor', '駅コンコース・ホーム石タイル床', sets.stoneTile, {
        color: Utils.oklchToHex(0.84, 0.018, 82),
        roughness: 0.62,
        metalness: 0.06,
        bumpScale: 0.018
      }),
      tactileYellow: registerStdMat('matTactileYellow', 'ホーム点字誘導ブロック', sets.organicPeel, {
        color: Utils.oklchToHex(0.80, 0.165, 88),
        roughness: 0.52,
        metalness: 0.05,
        bumpScale: 0.025
      }),
      cabinFloor: registerStdMat('matCabinFloor', '新幹線車内ヘリンボーン絨毯床', sets.cabinCarpet, {
        color: Utils.oklchToHex(0.62, 0.05, 246),
        roughness: 0.88,
        metalness: 0.02,
        bumpScale: 0.024
      }),
      scenicGrass: registerStdMat('matScenicGrass', '車窓遠景の草原・築堤地面', sets.grassEarth, {
        color: Utils.oklchToHex(0.68, 0.11, 142),
        roughness: 0.86,
        metalness: 0.02,
        bumpScale: 0.03
      }),
      scenicRiver: registerStdMat('matScenicRiver', '車窓の清流・川面', sets.riverWater, {
        color: Utils.oklchToHex(0.72, 0.11, 226),
        roughness: 0.16,
        metalness: 0.22,
        bumpScale: 0.032
      }),
      scenicRock: registerStdMat('matScenicRock', '遠景の山肌・川辺の岩・石バラスト', sets.organicPeel, {
        color: Utils.oklchToHex(0.48, 0.055, 246),
        roughness: 0.84,
        metalness: 0.04,
        bumpScale: 0.026
      }),
      fujiSnow: registerStdMat('matFujiSnow', '遠景富士山頂の冠雪面', sets.paintedShell, {
        color: Utils.oklchToHex(0.90, 0.014, 235),
        roughness: 0.58,
        metalness: 0.04,
        bumpScale: 0.008
      }),

      gateSteel: registerStdMat('matGateSteel', '自動改札機ヘアラインステンレス筐体', sets.brushedMetal, {
        color: Utils.oklchToHex(0.82, 0.014, 240),
        roughness: 0.26,
        metalness: 0.86,
        bumpScale: 0.012
      }),
      gateAccentWide: registerStdMat('matGateAccentWide', '幅広改札レーン案内パネル', sets.paintedShell, {
        color: Utils.oklchToHex(0.68, 0.15, 152),
        roughness: 0.32,
        metalness: 0.22,
        bumpScale: 0.01
      }),
      gateFlap: registerStdMat('matGateFlap', '自動改札フラップ扉', sets.paintedShell, {
        color: Utils.oklchToHex(0.66, 0.16, 32),
        roughness: 0.28,
        metalness: 0.18,
        bumpScale: 0.01
      }),
      shinkansenIvory: registerStdMat('matShinkansenIvory', '新幹線アイボリーホワイト塗装外板', sets.paintedShell, {
        color: Utils.oklchToHex(0.89, 0.014, 235),
        roughness: 0.25,
        metalness: 0.24,
        bumpScale: 0.008
      }),
      shinkansenBlue: registerStdMat('matShinkansenBlue', '新幹線ディープブルー帯塗装', sets.paintedShell, {
        color: Utils.oklchToHex(0.38, 0.145, 256),
        roughness: 0.26,
        metalness: 0.28,
        bumpScale: 0.008
      }),
      cabinInteriorWall: registerStdMat('matCabinInteriorWall', '車内化粧パネル内壁・荷棚構造', sets.paintedShell, {
        color: Utils.oklchToHex(0.85, 0.022, 85),
        roughness: 0.44,
        metalness: 0.12,
        bumpScale: 0.01
      }),
      rackMetal: registerStdMat('matRackMetal', '網棚アルミパイプ・手すり・金具', sets.brushedMetal, {
        color: Utils.oklchToHex(0.84, 0.012, 235),
        roughness: 0.24,
        metalness: 0.88,
        bumpScale: 0.01
      }),
      brassHardware: registerStdMat('matBrassHardware', 'トランク真鍮留め具・駅ベル装飾', sets.brushedMetal, {
        color: Utils.oklchToHex(0.76, 0.135, 82),
        roughness: 0.25,
        metalness: 0.88,
        bumpScale: 0.012
      }),
      windowGlass: registerStdMat('matWindowGlass', '新幹線パノラマ車窓強化ガラス', sets.paintedShell, {
        color: Utils.oklchToHex(0.82, 0.055, 222),
        roughness: 0.08,
        metalness: 0.15,
        transparent: true,
        opacity: 0.30,
        bumpScale: 0.002
      }),
      windowShade: registerStdMat('matWindowShade', '車窓ロールカーテン布地', sets.wovenFabric, {
        color: Utils.oklchToHex(0.82, 0.045, 82),
        roughness: 0.76,
        metalness: 0.04,
        bumpScale: 0.016
      }),

      seatPlushTeal: registerStdMat('matSeatPlushTeal', '普通車リクライニング座席モケット布', sets.wovenFabric, {
        color: Utils.oklchToHex(0.50, 0.118, 236),
        roughness: 0.82,
        metalness: 0.03,
        bumpScale: 0.024
      }),
      seatWindowVip: registerStdMat('matSeatWindowVip', '奥の特等窓際席モケット布', sets.wovenFabric, {
        color: Utils.oklchToHex(0.53, 0.128, 212),
        roughness: 0.78,
        metalness: 0.04,
        bumpScale: 0.024
      }),
      seatHeadrestCover: registerStdMat('matSeatHeadrestCover', '座席ヘッドレスト白リネンカバー', sets.wovenFabric, {
        color: Utils.oklchToHex(0.88, 0.012, 85),
        roughness: 0.75,
        metalness: 0.02,
        bumpScale: 0.018
      }),
      passengerCloth: registerStdMat('matPassengerCloth', '他の乗客の衣服ファブリック', sets.wovenFabric, {
        color: Utils.oklchToHex(0.64, 0.065, 65),
        roughness: 0.80,
        metalness: 0.02,
        bumpScale: 0.02
      }),

      gorillaDarkFur: registerStdMat('matGorillaDarkFur', '主役ゴリラ濃茶チャコール体毛', sets.gorillaFur, {
        color: Utils.oklchToHex(0.28, 0.026, 52),
        roughness: 0.80,
        metalness: 0.04,
        bumpScale: 0.032
      }),
      gorillaSilverFur: registerStdMat('matGorillaSilverFur', '主役ゴリラ背中のシルバーバック毛並み', sets.gorillaFur, {
        color: Utils.oklchToHex(0.64, 0.018, 240),
        roughness: 0.72,
        metalness: 0.08,
        bumpScale: 0.028
      }),
      gorillaSkin: registerStdMat('matGorillaSkin', '主役ゴリラ顔面・胸板・手足の革質肌', sets.organicPeel, {
        color: Utils.oklchToHex(0.36, 0.032, 46),
        roughness: 0.58,
        metalness: 0.06,
        bumpScale: 0.018
      }),
      gorillaEyeSclera: registerStdMat('matGorillaEyeSclera', '主役ゴリラ白目（アイボリー角膜）', sets.paintedShell, {
        color: Utils.oklchToHex(0.89, 0.018, 84),
        roughness: 0.14,
        metalness: 0.05,
        bumpScale: 0.003
      }),
      gorillaEyePupil: registerStdMat('matGorillaEyePupil', '主役ゴリラ黒目・虹彩', sets.paintedShell, {
        color: Utils.oklchToHex(0.20, 0.03, 48),
        roughness: 0.10,
        metalness: 0.08,
        bumpScale: 0.003
      }),

      bananaGold: registerStdMat('matBananaGold', '完熟バナナ束の果皮', sets.organicPeel, {
        color: Utils.oklchToHex(0.80, 0.165, 90),
        roughness: 0.46,
        metalness: 0.04,
        bumpScale: 0.02
      }),
      leatherTrunk: registerStdMat('matLeatherTrunk', '革製旅行トランク外装', sets.organicPeel, {
        color: Utils.oklchToHex(0.46, 0.105, 54),
        roughness: 0.50,
        metalness: 0.08,
        bumpScale: 0.024
      }),
      furoshikiCloth: registerStdMat('matFuroshikiCloth', 'おみやげ唐草・朱色風呂敷包み', sets.wovenFabric, {
        color: Utils.oklchToHex(0.58, 0.175, 28),
        roughness: 0.78,
        metalness: 0.03,
        bumpScale: 0.024
      }),
      ekibenWood: registerStdMat('matEkibenWood', '特製木箱駅弁・経木折箱', sets.woodGrain, {
        color: Utils.oklchToHex(0.76, 0.095, 78),
        roughness: 0.64,
        metalness: 0.03,
        bumpScale: 0.022
      }),
      cushionMint: registerStdMat('matCushionMint', 'ふかふか緑クッション布地', sets.wovenFabric, {
        color: Utils.oklchToHex(0.68, 0.135, 156),
        roughness: 0.84,
        metalness: 0.02,
        bumpScale: 0.026
      }),
      bambooTube: registerStdMat('matBambooTube', '竹筒おみやげ・車窓の木幹', sets.woodGrain, {
        color: Utils.oklchToHex(0.64, 0.115, 124),
        roughness: 0.52,
        metalness: 0.05,
        bumpScale: 0.022
      }),
      treeFoliage: registerStdMat('matTreeFoliage', '車窓の杉並木・緑葉', sets.grassEarth, {
        color: Utils.oklchToHex(0.46, 0.118, 150),
        roughness: 0.82,
        metalness: 0.02,
        bumpScale: 0.028
      }),

      heartRuby: registerStdMat('matHeartRuby', '機嫌蓄積の立体ハート', sets.paintedShell, {
        color: Utils.oklchToHex(0.64, 0.21, 16),
        emissive: Utils.oklchToHex(0.28, 0.10, 16),
        roughness: 0.24,
        metalness: 0.14,
        bumpScale: 0.008
      }),
      cloudPuff: registerStdMat('matCloudPuff', '機嫌蓄積のもくもく困り雲', sets.wovenFabric, {
        color: Utils.oklchToHex(0.66, 0.028, 252),
        emissive: Utils.oklchToHex(0.18, 0.015, 252),
        roughness: 0.86,
        metalness: 0.02,
        bumpScale: 0.02
      }),
      beaconTidy: registerStdMat('matBeaconTidy', '整頓スロット（網棚・足元）誘導リング', sets.paintedShell, {
        color: Utils.oklchToHex(0.76, 0.16, 156),
        emissive: Utils.oklchToHex(0.38, 0.11, 156),
        roughness: 0.30,
        metalness: 0.10,
        transparent: true,
        opacity: 0.86,
        bumpScale: 0.005
      }),
      beaconClutter: registerStdMat('matBeaconClutter', '座席上・通路スロット誘導リング＆警告灯', sets.paintedShell, {
        color: Utils.oklchToHex(0.76, 0.16, 68),
        emissive: Utils.oklchToHex(0.40, 0.12, 68),
        roughness: 0.30,
        metalness: 0.10,
        transparent: true,
        opacity: 0.84,
        bumpScale: 0.005
      }),
      beaconSeatInvite: registerStdMat('matBeaconSeatInvite', '着席可能シート誘導ゴールドリング', sets.paintedShell, {
        color: Utils.oklchToHex(0.84, 0.16, 88),
        emissive: Utils.oklchToHex(0.46, 0.12, 88),
        roughness: 0.26,
        metalness: 0.18,
        transparent: true,
        opacity: 0.88,
        bumpScale: 0.005
      })
    };

    const contactShadowTex = createContactShadowTexture();
    mats.contactShadow = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });

    const skyTex = createSkyDomeTexture();
    mats.skyDome = new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false
    });

    return {
      sets,
      mats,
      registry
    };
  }

  global.TextureSystem = {
    createMaterialLibrary
  };
})(typeof window !== 'undefined' ? window : globalThis);
