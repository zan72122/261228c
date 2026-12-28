// ============================================================================
// js/weathering.js
// Texture-Space Weathering Dirt Mask Engine ("ウェザリング法")
// Fast pre-indexed fixed-point bilinear dirty-rect compositor (< 5ms/update)
// ============================================================================
(function (global) {
  'use strict';

  const CM = global.ColorMath;
  const TK = global.TextureKit;

  const GRIME_SIZE = 512;
  const GRIME_MASK = 511;
  const sharedGrimeRGB = new Uint8Array(GRIME_SIZE * GRIME_SIZE * 3);
  (function buildSharedGrimeAtlas() {
    const ashLight = CM.oklchToRgb(0.67, 0.014, 84);
    const ashMid = CM.oklchToRgb(0.55, 0.018, 80);
    const sootCorner = CM.oklchToRgb(0.39, 0.020, 74);

    for (let y = 0; y < GRIME_SIZE; y++) {
      const v = y / GRIME_SIZE;
      const nyA = (y & 255) << 8;
      const nyB = ((y * 3) & 255) << 8;
      for (let x = 0; x < GRIME_SIZE; x++) {
        const u = x / GRIME_SIZE;
        const clump = TK.noiseTableA[nyA + (x & 255)];
        const fine = TK.noiseTableB[nyB + ((x * 3) & 255)];
        const drip = 0.5 + 0.5 * Math.sin((u * 13.0 + clump * 1.4) * Math.PI * 2) * (0.4 + 0.6 * v);
        const darkMix = Math.min(0.75, (1 - drip) * 0.34);

        let r = ashMid.r + (ashLight.r - ashMid.r) * clump + (fine - 0.5) * 26;
        let g = ashMid.g + (ashLight.g - ashMid.r) * clump + (fine - 0.5) * 26;
        let b = ashMid.b + (ashLight.b - ashMid.b) * clump + (fine - 0.5) * 24;

        const idx = (y * GRIME_SIZE + x) * 3;
        sharedGrimeRGB[idx] = Math.min(255, Math.max(0, (r * (1 - darkMix) + sootCorner.r * darkMix) | 0));
        sharedGrimeRGB[idx + 1] = Math.min(255, Math.max(0, (g * (1 - darkMix) + sootCorner.g * darkMix) | 0));
        sharedGrimeRGB[idx + 2] = Math.min(255, Math.max(0, (b * (1 - darkMix) + sootCorner.b * darkMix) | 0));
      }
    }
  })();

  class WeatheringSurface {
    constructor(opts) {
      this.id = opts.id;
      this.stage = opts.stage || 1;
      this.colorDomain = opts.colorDomain || 'NEUTRAL';
      this.maskRes = opts.maskRes || 128;
      this.isBoxAtlas = !!opts.isBoxAtlas; // true when using 3x2 RoundedBoxGeometry UV islands
      this.seed = opts.seed || 11;
      this.seedOffX = (this.seed * 73) & GRIME_MASK;
      this.seedOffY = (this.seed * 139) & GRIME_MASK;
      this.texSet = opts.texSet;
      this.texSize = this.texSet.size;

      this.baseColorData = this.texSet.rawColorData ||
        this.texSet.colorCanvas.getContext('2d').getImageData(0, 0, this.texSize, this.texSize).data;
      this.baseRoughData = this.texSet.rawRoughData ||
        this.texSet.roughnessCanvas.getContext('2d').getImageData(0, 0, this.texSize, this.texSize).data;

      this.liveColorCanvas = document.createElement('canvas');
      this.liveColorCanvas.width = this.texSize;
      this.liveColorCanvas.height = this.texSize;
      this.liveColorCtx = this.liveColorCanvas.getContext('2d');
      this.liveColorImg = this.liveColorCtx.createImageData(this.texSize, this.texSize);

      this.liveRoughCanvas = document.createElement('canvas');
      this.liveRoughCanvas.width = this.texSize;
      this.liveRoughCanvas.height = this.texSize;
      this.liveRoughCtx = this.liveRoughCanvas.getContext('2d');
      this.liveRoughImg = this.liveRoughCtx.createImageData(this.texSize, this.texSize);

      this._x0Lut = new Int32Array(this.texSize);
      this._x1Lut = new Int32Array(this.texSize);
      this._txLut = new Float32Array(this.texSize);
      const invScale = this.maskRes / this.texSize;
      for (let p = 0; p < this.texSize; p++) {
        const g = (p + 0.5) * invScale - 0.5;
        const i0 = g < 0 ? 0 : g >= this.maskRes - 1 ? this.maskRes - 1 : g | 0;
        const i1 = i0 + 1 < this.maskRes ? i0 + 1 : this.maskRes - 1;
        this._x0Lut[p] = i0;
        this._x1Lut[p] = i1;
        this._txLut[p] = g < 0 ? 0 : g >= this.maskRes - 1 ? 0 : g - i0;
      }

      this.map = new THREE.CanvasTexture(this.liveColorCanvas);
      this.bumpMap = this.texSet.bumpMap;
      this.roughnessMap = new THREE.CanvasTexture(this.liveRoughCanvas);

      const totalCells = this.maskRes * this.maskRes;
      this.dirt = new Float32Array(totalCells);
      this.initialDirt = new Float32Array(totalCells);
      this.crevice = new Float32Array(totalCells);
      this.initialDirtSum = 0;
      this.currentDirtSum = 0;
      this.cleanRatio = 0;

      this.trackMosaicSectors = !!opts.trackMosaicSectors;
      this.sectorInitialSum = { WARM: 0, COOL: 0, VERDANT: 0 };
      this.sectorCurrentSum = { WARM: 0, COOL: 0, VERDANT: 0 };
      this.sectorOwner = this.trackMosaicSectors ? new Uint8Array(totalCells) : null;

      this.material = new THREE.MeshStandardMaterial({
        map: this.map,
        bumpMap: this.bumpMap,
        bumpScale: opts.bumpScale !== undefined ? opts.bumpScale : 0.025,
        roughnessMap: this.roughnessMap,
        roughness: opts.roughness !== undefined ? opts.roughness : 1.0,
        metalness: opts.metalness !== undefined ? opts.metalness : 0.05
      });

      this.resetWeathering();
    }

    resetWeathering() {
      const M = this.maskRes;
      const cField = this.texSet.creviceField;
      const cRes = this.texSet.creviceRes || 128;

      this.initialDirtSum = 0;
      if (this.trackMosaicSectors) {
        this.sectorInitialSum.WARM = 0;
        this.sectorInitialSum.COOL = 0;
        this.sectorInitialSum.VERDANT = 0;
      }

      for (let iy = 0; iy < M; iy++) {
        const vCanvas = (iy + 0.5) / M; // 0 top .. 1 bottom
        const uvV = 1.0 - vCanvas;      // Three.js UV v (0 bottom .. 1 top)
        const ev = Math.pow(Math.abs(2 * vCanvas - 1), 2.3) * 0.55;
        const nyA = ((iy * 2 + this.seed * 7) & 255) << 8;

        for (let ix = 0; ix < M; ix++) {
          const u = (ix + 0.5) / M;
          const idx = iy * M + ix;

          // On 3x2 RoundedBoxGeometry atlases, hidden bottom underside (col=2, row=0 -> u>0.66, uvV<0.5)
          // and wall-flush back face (col=1, row=1 -> 0.33<u<0.66, uvV>0.5) start clean so occluded
          // faces against walls/floors never trap unreachable dirt!
          if (this.isBoxAtlas) {
            const isBottomUnderside = (u > 0.666 && uvV < 0.5);
            const isBackAgainstWall = (u > 0.333 && u < 0.666 && uvV >= 0.5);
            if (isBottomUnderside || isBackAgainstWall) {
              this.dirt[idx] = 0;
              this.initialDirt[idx] = 0;
              this.crevice[idx] = 0;
              continue;
            }
          }

          let matCrevice = 0.2;
          if (cField) {
            const cx = Math.min(cRes - 1, (u * cRes) | 0);
            const cy = Math.min(cRes - 1, (vCanvas * cRes) | 0);
            matCrevice = cField[cy * cRes + cx];
          }

          const edgePool = Math.min(1, Math.pow(Math.abs(2 * u - 1), 2.3) * 0.55 + ev);
          const crev = Math.min(1, matCrevice * 0.65 + edgePool * 0.55);
          this.crevice[idx] = crev;

          const s1 = Math.sin((u * 9.0 + this.seed * 0.37) * Math.PI * 2);
          const s2 = Math.sin((u * 21.0 - this.seed * 0.19) * Math.PI * 2);
          const rainStreak = Math.pow(0.5 + 0.5 * s1 * s2, 1.6) * (0.42 + 0.58 * (1.0 - vCanvas));
          const blotch = TK.noiseTableA[nyA + ((ix * 2 + this.seed * 13) & 255)];

          const d0 = CM.clamp(
            0.58 + 0.26 * crev + 0.20 * edgePool + 0.24 * rainStreak + 0.22 * (blotch - 0.42),
            0.46,
            1.0
          );
          this.dirt[idx] = d0;
          this.initialDirt[idx] = d0;
          this.initialDirtSum += d0;

          if (this.trackMosaicSectors) {
            const dx = u - 0.5;
            const dy = uvV - 0.5;
            const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
            if (deg >= 135 && deg < 255) {
              this.sectorOwner[idx] = 1;
              this.sectorInitialSum.WARM += d0;
            } else if (deg >= 255 || deg < 15) {
              this.sectorOwner[idx] = 2;
              this.sectorInitialSum.COOL += d0;
            } else {
              this.sectorOwner[idx] = 3;
              this.sectorInitialSum.VERDANT += d0;
            }
          }
        }
      }

      this.currentDirtSum = this.initialDirtSum;
      if (this.trackMosaicSectors) {
        this.sectorCurrentSum.WARM = this.sectorInitialSum.WARM;
        this.sectorCurrentSum.COOL = this.sectorInitialSum.COOL;
        this.sectorCurrentSum.VERDANT = this.sectorInitialSum.VERDANT;
      }
      this.cleanRatio = 0;
      this.compositeDirtyRect(0, 0, M - 1, M - 1);
    }

    splatterOverloadDirt(amount) {
      const M = this.maskRes;
      let newSum = 0;
      if (this.trackMosaicSectors) {
        this.sectorCurrentSum.WARM = 0;
        this.sectorCurrentSum.COOL = 0;
        this.sectorCurrentSum.VERDANT = 0;
      }
      for (let iy = 0; iy < M; iy++) {
        const nyA = ((iy * 3 + 55) & 255) << 8;
        for (let ix = 0; ix < M; ix++) {
          const idx = iy * M + ix;
          if (this.isBoxAtlas && this.initialDirt[idx] === 0) continue;
          const splat = TK.noiseTableA[nyA + ((ix * 3 + 91) & 255)];
          this.dirt[idx] = Math.min(1.0, this.dirt[idx] + amount * (0.55 + 0.65 * splat));
          newSum += this.dirt[idx];
          if (this.trackMosaicSectors) {
            const s = this.sectorOwner[idx];
            if (s === 1) this.sectorCurrentSum.WARM += this.dirt[idx];
            else if (s === 2) this.sectorCurrentSum.COOL += this.dirt[idx];
            else if (s === 3) this.sectorCurrentSum.VERDANT += this.dirt[idx];
          }
        }
      }
      this.currentDirtSum = newSum;
      this.cleanRatio = CM.clamp(1 - this.currentDirtSum / Math.max(1e-5, this.initialDirtSum), 0, 1);
      this.compositeDirtyRect(0, 0, M - 1, M - 1);
    }

    scrubAtUV(u, v, radiusUV, strength, toolMode) {
      const M = this.maskRes;
      const cx = u * M;
      const cy = (1.0 - v) * M;
      const rCells = Math.max(2.0, radiusUV * M);

      const ix0 = Math.max(0, Math.floor(cx - rCells));
      const ix1 = Math.min(M - 1, Math.ceil(cx + rCells));
      const iy0 = Math.max(0, Math.floor(cy - rCells));
      const iy1 = Math.min(M - 1, Math.ceil(cy + rCells));

      let removed = 0;
      const secRem = { WARM: 0, COOL: 0, VERDANT: 0 };

      for (let iy = iy0; iy <= iy1; iy++) {
        const dy = (iy + 0.5 - cy) / rCells;
        for (let ix = ix0; ix <= ix1; ix++) {
          const dx = (ix + 0.5 - cx) / rCells;
          const d2 = dx * dx + dy * dy;
          if (d2 >= 1.0) continue;

          const idx = iy * M + ix;
          const oldD = this.dirt[idx];
          if (oldD <= 0.001) continue;

          const ang = Math.atan2(dy, dx);
          const profile = toolMode === 'HOSE'
            ? 0.86 + 0.22 * Math.sin(ang * 9.0 + d2 * 8.0)
            : 0.82 + 0.26 * Math.sin(ang * 14.0);

          const om = 1.0 - d2;
          const falloff = om * om * profile;
          const crevResist = 1.0 - 0.42 * this.crevice[idx];
          const delta = Math.min(oldD, strength * falloff * crevResist);

          if (delta > 0.0005) {
            this.dirt[idx] = oldD - delta;
            removed += delta;
            if (this.trackMosaicSectors) {
              const s = this.sectorOwner[idx];
              if (s === 1) { this.sectorCurrentSum.WARM -= delta; secRem.WARM += delta; }
              else if (s === 2) { this.sectorCurrentSum.COOL -= delta; secRem.COOL += delta; }
              else if (s === 3) { this.sectorCurrentSum.VERDANT -= delta; secRem.VERDANT += delta; }
            }
          }
        }
      }

      if (removed > 0) {
        this.currentDirtSum = Math.max(0, this.currentDirtSum - removed);
        this.cleanRatio = CM.clamp(1.0 - this.currentDirtSum / Math.max(1e-5, this.initialDirtSum), 0, 1);
        this.compositeDirtyRect(ix0, iy0, ix1, iy1);
      }

      return {
        removedNormalized: removed / Math.max(1, M * M),
        removedRaw: removed,
        sectorRemoved: secRem
      };
    }

    compositeDirtyRect(ix0, iy0, ix1, iy1) {
      const S = this.texSize;
      const M = this.maskRes;
      const scale = S / M;

      const px0 = Math.max(0, Math.floor((ix0 - 1) * scale));
      const py0 = Math.max(0, Math.floor((iy0 - 1) * scale));
      const px1 = Math.min(S - 1, Math.ceil((ix1 + 2) * scale));
      const py1 = Math.min(S - 1, Math.ceil((iy1 + 2) * scale));
      const pw = px1 - px0 + 1;
      const ph = py1 - py0 + 1;
      if (pw <= 0 || ph <= 0) return;

      const baseC = this.baseColorData;
      const baseR = this.baseRoughData;
      const outC = this.liveColorImg.data;
      const outR = this.liveRoughImg.data;
      const dirt = this.dirt;
      const x0Lut = this._x0Lut;
      const x1Lut = this._x1Lut;
      const txLut = this._txLut;
      const offX = this.seedOffX;
      const offY = this.seedOffY;

      for (let py = py0; py <= py1; py++) {
        const y0 = x0Lut[py];
        const y1 = x1Lut[py];
        const ty = txLut[py];
        const row0 = y0 * M;
        const row1 = y1 * M;
        const grimeRow = ((py + offY) & GRIME_MASK) * GRIME_SIZE;

        for (let px = px0; px <= px1; px++) {
          const x0 = x0Lut[px];
          const x1 = x1Lut[px];
          const tx = txLut[px];

          const d00 = dirt[row0 + x0];
          const dTop = d00 + (dirt[row0 + x1] - d00) * tx;
          const d01 = dirt[row1 + x0];
          const dBot = d01 + (dirt[row1 + x1] - d01) * tx;
          const d = dTop + (dBot - dTop) * ty;

          let dustAlpha = d * (1.28 - 0.28 * d);
          if (dustAlpha > 1) dustAlpha = 1;
          else if (dustAlpha < 0) dustAlpha = 0;
          const cleanAlpha = 1.0 - dustAlpha;

          const pIdx = (py * S + px) << 2;
          const gIdx = (grimeRow + ((px + offX) & GRIME_MASK)) * 3;

          outC[pIdx] = (baseC[pIdx] * cleanAlpha + sharedGrimeRGB[gIdx] * dustAlpha) | 0;
          outC[pIdx + 1] = (baseC[pIdx + 1] * cleanAlpha + sharedGrimeRGB[gIdx + 1] * dustAlpha) | 0;
          outC[pIdx + 2] = (baseC[pIdx + 2] * cleanAlpha + sharedGrimeRGB[gIdx + 2] * dustAlpha) | 0;
          outC[pIdx + 3] = 255;

          const rVal = (baseR[pIdx] * cleanAlpha + 246 * dustAlpha) | 0;
          outR[pIdx] = outR[pIdx + 1] = outR[pIdx + 2] = rVal;
          outR[pIdx + 3] = 255;
        }
      }

      this.liveColorCtx.putImageData(this.liveColorImg, 0, 0, px0, py0, pw, ph);
      this.liveRoughCtx.putImageData(this.liveRoughImg, 0, 0, px0, py0, pw, ph);
      this.map.needsUpdate = true;
      this.roughnessMap.needsUpdate = true;
    }
  }

  global.WeatheringKit = {
    WeatheringSurface: WeatheringSurface
  };
})(window);
