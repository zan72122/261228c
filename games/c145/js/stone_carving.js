// ============================================================================
// js/stone_carving.js
// 「紡ぎ彫り法」 (Spun-Carving Vertex Displacement Principle):
// Stones are built from high-subdivision SphereGeometry (72 x 64 segments >= 64)
// sculpted via real 3D vertex displacement (faceted mineral planes + ridged
// spherical bands). Polishing physically attenuates vertex displacement
// amplitude, shifts hemisphere asymmetry (center-of-mass curve bias), recomputes
// seamless vertex normals, and lowers material roughness for wet river gloss.
// ============================================================================
(function (global) {
  'use strict';

  const WIDTH_SEGMENTS = 72;   // >= 64 mandatory
  const HEIGHT_SEGMENTS = 64;  // >= 64 mandatory

  // Stroke thresholds matching 核の指示文 verbatim:
  // 0..5   -> ROUGH  (ごつごつの石)
  // 6..14  -> CURVE  (少し磨いた石・曲がって転がる)
  // 15+    -> SMOOTH (つるつるに磨いた石・まっすぐ力強く転がる)
  const CURVE_MIN_STROKES = 6;
  const SMOOTH_MIN_STROKES = 15;

  const MINERAL_DEFS = {
    jasper: {
      type: 'jasper',
      powderHex: 0xc95f3c,
      wetTintHex: 0xb84c2b,
      dryTintHex: 0xd98468
    },
    chert: {
      type: 'chert',
      powderHex: 0x5c829e,
      wetTintHex: 0x3e6888,
      dryTintHex: 0x86a3b8
    },
    amber: {
      type: 'amber',
      powderHex: 0xdba844,
      wetTintHex: 0xc99226,
      dryTintHex: 0xe8c578
    }
  };

  function makeStonePrng(seed) {
    let s = (seed >>> 0) || 1234567;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // Build deterministic 3D sculptural displacement field d0(ux, uy, uz)
  // Pure function of 3D unit direction (ux, uy, uz) so UV seam & poles never tear!
  function buildDisplacementProfile(unitDirs, vertCount, seed) {
    const rng = makeStonePrng(seed);
    const disp = new Float32Array(vertCount);

    // 12 polyhedral cleavage planes for natural angular river cobble corners
    const planes = [];
    for (let k = 0; k < 12; k++) {
      const theta = rng() * Math.PI * 2;
      const z = rng() * 2 - 1;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      planes.push({
        nx: r * Math.cos(theta),
        ny: z * 0.85,
        nz: r * Math.sin(theta),
        cut: 0.56 + rng() * 0.20,
        weight: 0.16 + rng() * 0.12
      });
    }

    // 5 ridged harmonic frequencies + spun-lathe circumferential bands
    const freqs = [];
    for (let j = 0; j < 5; j++) {
      freqs.push({
        fx: (rng() - 0.5) * 7.5,
        fy: (rng() - 0.5) * 7.5,
        fz: (rng() - 0.5) * 7.5,
        phase: rng() * Math.PI * 2,
        amp: 0.065 / (1 + j * 0.35)
      });
    }
    const latheFreq = 4 + Math.floor(rng() * 4);
    const lathePhase = rng() * Math.PI * 2;
    const squashY = 0.86 + rng() * 0.14;
    const stretchX = 0.94 + rng() * 0.16;

    for (let i = 0; i < vertCount; i++) {
      const ux = unitDirs[i * 3];
      const uy = unitDirs[i * 3 + 1];
      const uz = unitDirs[i * 3 + 2];

      // Polyhedral craggy corners & flat facets
      let facetOffset = 0;
      for (let k = 0; k < planes.length; k++) {
        const p = planes[k];
        const dot = ux * p.nx + uy * p.ny + uz * p.nz;
        if (dot > p.cut) {
          // Flat rock cleavage cut
          facetOffset -= (dot - p.cut) * p.weight * 1.65;
        } else if (dot > p.cut - 0.18) {
          // Raised craggy ridge rim around facet
          const rim = 1 - Math.abs(dot - (p.cut - 0.09)) / 0.09;
          facetOffset += rim * p.weight * 0.42;
        }
      }

      // Multi-band ridged 3D mineral undulations
      let ridge = 0;
      for (let j = 0; j < freqs.length; j++) {
        const f = freqs[j];
        const s = Math.sin(ux * f.fx + uy * f.fy + uz * f.fz + f.phase);
        ridge += (0.5 - Math.abs(s)) * 2 * f.amp;
      }

      // Spun-carving circumferential tool grooves (紡ぎ彫り条痕)
      const spunGroove = Math.sin(uy * latheFreq * Math.PI + lathePhase + ux * 1.4) * 0.032;

      // Natural cobble proportions bias (returns to 0 when fully polished into sphere)
      const ellipDelta =
        (stretchX - 1) * (ux * ux - 0.33) * 0.45 +
        (squashY - 1) * (uy * uy - 0.33) * 0.55;

      disp[i] = Math.max(-0.28, Math.min(0.32, facetOffset + ridge + spunGroove + ellipDelta));
    }

    return disp;
  }

  class CarvableStone {
    constructor(mineralType, baseRadius, seed, matLibrary) {
      this.mineralType = mineralType || 'jasper';
      this.mineralDef = MINERAL_DEFS[this.mineralType] || MINERAL_DEFS.jasper;
      this.baseRadius = baseRadius || 0.44;
      this.seed = seed || 1001;

      this.geometry = new THREE.SphereGeometry(this.baseRadius, WIDTH_SEGMENTS, HEIGHT_SEGMENTS);
      const posAttr = this.geometry.attributes.position;
      this.vertCount = posAttr.count;

      this.unitDirs = new Float32Array(this.vertCount * 3);
      for (let i = 0; i < this.vertCount; i++) {
        const x = posAttr.getX(i);
        const y = posAttr.getY(i);
        const z = posAttr.getZ(i);
        const len = Math.hypot(x, y, z) || 1;
        this.unitDirs[i * 3] = x / len;
        this.unitDirs[i * 3 + 1] = y / len;
        this.unitDirs[i * 3 + 2] = z / len;
      }

      this.initialDisp = buildDisplacementProfile(this.unitDirs, this.vertCount, this.seed);
      this.material = matLibrary.createStoneInstanceMaterial(this.mineralType);
      this.mesh = new THREE.Mesh(this.geometry, this.material);
      this.mesh.castShadow = true;
      this.mesh.receiveShadow = true;

      // Polishing state variables
      this.strokes = 0;
      this.polishAccumulator = 0;
      this.leftPolish = 0;
      this.rightPolish = 0;
      this.curveBias = 0; // -1 (hooks left) .. +1 (hooks right)
      this.currentMeanAmplitude = 1.0;

      this.updateGeometryAndMaterial();
    }

    getStage() {
      if (this.strokes >= SMOOTH_MIN_STROKES) return 'POLISH_SMOOTH';
      if (this.strokes >= CURVE_MIN_STROKES) return 'POLISH_CURVE';
      return 'POLISH_ROUGH';
    }

    // Apply polishing drag delta; returns integer newStrokesAdded (0 or 1+)
    applyDragPolish(sideXNorm, dragDistNorm, spinDeltaX, spinDeltaY) {
      const prevStrokes = this.strokes;
      this.polishAccumulator += dragDistNorm;

      // Side-weighted hemisphere abrasion (紡ぎ彫り asymmetric smoothing in Stage B)
      if (sideXNorm < -0.08) {
        this.leftPolish += dragDistNorm * 1.35;
        this.rightPolish += dragDistNorm * 0.45;
      } else if (sideXNorm > 0.08) {
        this.rightPolish += dragDistNorm * 1.35;
        this.leftPolish += dragDistNorm * 0.45;
      } else {
        // Even center drags create a gentle natural spin bias based on swipe sign
        if (spinDeltaX >= 0) {
          this.rightPolish += dragDistNorm * 1.15;
          this.leftPolish += dragDistNorm * 0.65;
        } else {
          this.leftPolish += dragDistNorm * 1.15;
          this.rightPolish += dragDistNorm * 0.65;
        }
      }

      // Spin the stone visibly like a lapidary lathe ("紡ぎ彫り")
      this.mesh.rotation.y += spinDeltaX * 2.6;
      this.mesh.rotation.x += spinDeltaY * 1.9;

      const nextStrokes = Math.floor(this.polishAccumulator);
      const added = Math.max(0, nextStrokes - prevStrokes);
      this.strokes = nextStrokes;

      this._recomputeCurveBias();
      this.updateGeometryAndMaterial();
      return added;
    }

    // Direct setter for deterministic verification & stage setup
    setPolishParameters(strokes, explicitCurveBias) {
      this.strokes = Math.max(0, strokes);
      this.polishAccumulator = this.strokes;
      if (explicitCurveBias !== undefined) {
        this.curveBias = Math.max(-1, Math.min(1, explicitCurveBias));
        if (this.curveBias >= 0) {
          this.rightPolish = this.strokes * (1 + this.curveBias * 0.6);
          this.leftPolish = this.strokes * (1 - this.curveBias * 0.4);
        } else {
          this.leftPolish = this.strokes * (1 - this.curveBias * 0.6);
          this.rightPolish = this.strokes * (1 + this.curveBias * 0.4);
        }
      } else {
        this._recomputeCurveBias();
      }
      this.updateGeometryAndMaterial();
    }

    _recomputeCurveBias() {
      const stage = this.getStage();
      if (stage === 'POLISH_SMOOTH') {
        // Fully polished round sphere rolls dead straight
        const fade = Math.max(0, 1 - (this.strokes - SMOOTH_MIN_STROKES) * 0.45);
        this.curveBias *= fade * 0.12;
      } else if (stage === 'POLISH_CURVE') {
        const total = this.leftPolish + this.rightPolish + 0.001;
        let diff = (this.rightPolish - this.leftPolish) / total;
        // Guarantee a clear curve feel in Stage B ("少し磨いて曲がって転がる")
        if (Math.abs(diff) < 0.35) {
          diff = (diff >= 0 ? 1 : -1) * 0.58;
        }
        this.curveBias = Math.max(-0.95, Math.min(0.95, diff * 1.35));
      } else {
        this.curveBias = 0;
      }
    }

    updateGeometryAndMaterial() {
      const posAttr = this.geometry.attributes.position;
      const arr = posAttr.array;

      // Global polish ratio [0..1] reaching ~0.97 at 16 strokes
      const globalP = Math.min(1, this.polishAccumulator / 16.0);
      const baseAmp = Math.pow(1 - globalP, 1.42);

      // Hemisphere asymmetry active during partial polishing (6..14 strokes)
      const asymEnvelope = Math.sin(Math.min(1, globalP) * Math.PI) * 0.45;
      const biasSign = this.rightPolish >= this.leftPolish ? 1 : -1;

      let sumAbsAmp = 0;
      const R = this.baseRadius;

      for (let i = 0; i < this.vertCount; i++) {
        const ux = this.unitDirs[i * 3];
        const uy = this.unitDirs[i * 3 + 1];
        const uz = this.unitDirs[i * 3 + 2];

        // Polished side becomes smooth sooner; unpolished side retains slight bulge
        const sideFactor = 1 - ux * biasSign * asymEnvelope;
        const localAmp = Math.max(0.012, Math.min(1.0, baseAmp * sideFactor));
        const d = this.initialDisp[i] * localAmp;
        sumAbsAmp += Math.abs(d);

        // Subtle CoM flatten on polished side during Stage B
        const asymShift = (globalP >= 0.32 && globalP < 0.92)
          ? (-ux * biasSign * asymEnvelope * 0.055 * R)
          : 0;

        const rVert = R * (1 + d) + asymShift;
        arr[i * 3] = ux * rVert;
        arr[i * 3 + 1] = uy * rVert;
        arr[i * 3 + 2] = uz * rVert;
      }

      this.currentMeanAmplitude = sumAbsAmp / this.vertCount;
      posAttr.needsUpdate = true;

      // Recompute vertex normals and stitch UV seam normals so polished sphere has zero seam line
      this.geometry.computeVertexNormals();
      const normAttr = this.geometry.attributes.normal;
      const nArr = normAttr.array;
      const stride = WIDTH_SEGMENTS + 1;
      for (let y = 0; y <= HEIGHT_SEGMENTS; y++) {
        const i0 = (y * stride) * 3;
        const i1 = (y * stride + WIDTH_SEGMENTS) * 3;
        const nx = nArr[i0] + nArr[i1];
        const ny = nArr[i0 + 1] + nArr[i1 + 1];
        const nz = nArr[i0 + 2] + nArr[i1 + 2];
        const len = Math.hypot(nx, ny, nz) || 1;
        nArr[i0] = nArr[i1] = nx / len;
        nArr[i0 + 1] = nArr[i1 + 1] = ny / len;
        nArr[i0 + 2] = nArr[i1 + 2] = nz / len;
      }
      normAttr.needsUpdate = true;

      // Wetness, roughness, and reflection evolution ("川の水面や石の濡れ感は反射と粗さの変化で表現")
      const wetProgress = Math.min(1, this.polishAccumulator / 15.5);
      this.material.roughness = 0.86 - wetProgress * 0.78; // 0.86 (dry rough) -> 0.08 (wet mirror gloss)
      this.material.metalness = 0.02 + wetProgress * 0.05;
      this.material.bumpScale = 0.026 * (1 - wetProgress * 0.78);
      this.material.envMapIntensity = 0.25 + wetProgress * 1.48;

      const dryCol = new THREE.Color(this.mineralDef.dryTintHex);
      const wetCol = new THREE.Color(this.mineralDef.wetTintHex);
      this.material.color.copy(dryCol).lerp(wetCol, wetProgress * 0.75);
    }

    dispose() {
      this.geometry.dispose();
      this.material.dispose();
    }
  }

  global.SPBStoneCarving = {
    WIDTH_SEGMENTS,
    HEIGHT_SEGMENTS,
    CURVE_MIN_STROKES,
    SMOOTH_MIN_STROKES,
    MINERAL_DEFS,
    CarvableStone
  };
})(window);
