// ============================================================================
// js/world.js
// True-3D riverside gorge & lapidary bowling bridge construction (v2 overhaul):
// - 120x120m (128x128) meandering riverbed, gravel bars, eroded mud cut-banks
//   & undulating grassy terraces (zero stretched spheres!)
// - 96x96 depth-absorbing mountain stream water + 36 V-chevron foam wakes +
//   upstream meandering river & 14-boulder stone weir waterfall (z = -18m)
// - Box-UV normalized stone bowling bridge with 18 large cut-stone courses,
//   3 distance color zones, 12 basalt curb blocks (2.4m ruler), arch girders,
//   and 10 tapered masonry bridge piers anchored into the riverbed
// - 1.38m oversized turned wooden acorn pins (3 Lathe silhouettes x 5 wood
//   species x 3 collar bands) framed against a dark 1.55m timber-rope backstop
// - Live-edge solid timber craftsman workbench with carved rough-stone tray,
//   pre-dusted polishing basin (45 initial grains + powder ring), 2 mirror-gloss
//   showcase reference stones, coarse/fine whetstones, glazed water pot, bamboo
//   ladle, palm brush, and crumpled wet wiping cloth
// - 15-part wet-skinned amphibian frog in lily-pad cove & 14-part matte-plumage
//   bluebird on gnarled rooted driftwood branch + 728 3-tier rocks + 650
//   3-species clustered plants + 20 sculpted gorge trees + 3 mountain ridges
// ============================================================================
(function (global) {
  'use strict';

  const POWDER_PARTICLE_CAPACITY = 1800;
  const RIVER_BOULDER_COUNT = 48;
  const RIVER_COBBLE_COUNT = 320;
  const RIVER_GRAVEL_COUNT = 360;
  const RIVER_PEBBLE_COUNT = RIVER_BOULDER_COUNT + RIVER_COBBLE_COUNT + RIVER_GRAVEL_COUNT; // 728
  const GRASS_TUFT_COUNT = 420;
  const REED_CLUSTER_COUNT = 140;
  const BROADLEAF_PLANT_COUNT = 90;
  const FOAM_WAKE_COUNT = 36;
  const UPSTREAM_TREE_COUNT = 20;
  const ACCUMULATED_PIN_CAPACITY = 140;
  const CELEBRATION_PETAL_COUNT = 120;
  const AIM_PEBBLE_COUNT = 18;
  const PROGRESS_STONE_COUNT = 9;

  const LANE_Y = 0.28;
  const PEDESTAL_POS = { x: 0.0, y: 1.04, z: 5.28 };
  const TRAY_POS = { x: -2.28, y: 0.36, z: 5.28 };
  const PIN_PEN_POS = { x: 3.48, y: 0.16, z: -7.15 };
  const PIER_Z_STATIONS = [2.4, -0.8, -4.0, -7.2, -10.0];

  // Helper: Beveled rounded slab via ExtrudeGeometry with normalized box-projected UVs
  // Eliminates ExtrudeGeometry raw world-meter UV compression bug completely!
  function createBeveledSlabGeometry(width, depth, thickness, radius, bevel, uvScaleX, uvScaleZ) {
    const hw = Math.max(0.04, width * 0.5 - bevel);
    const hd = Math.max(0.04, depth * 0.5 - bevel);
    const r = Math.min(radius, hw * 0.85, hd * 0.85);
    const shape = new THREE.Shape();
    shape.moveTo(-hw + r, -hd);
    shape.lineTo(hw - r, -hd);
    shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
    shape.lineTo(hw, hd - r);
    shape.quadraticCurveTo(hw, hd, hw - r, hd);
    shape.lineTo(-hw + r, hd);
    shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
    shape.lineTo(-hw, -hd + r);
    shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.02, thickness - bevel * 2),
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: bevel,
      bevelThickness: bevel,
      curveSegments: 14
    });
    geo.rotateX(-Math.PI * 0.5);
    geo.computeVertexNormals();

    // Recompute clean normalized box-projected UVs for top, side, and end faces
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const uvs = new Float32Array(pos.count * 2);
    const sx = uvScaleX || width;
    const sz = uvScaleZ || depth;
    const sy = Math.max(0.5, thickness * 2.5);

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      const nz = Math.abs(norm.getZ(i));

      if (ny >= nx && ny >= nz) {
        uvs[i * 2] = (vx + width * 0.5) / sx;
        uvs[i * 2 + 1] = (vz + depth * 0.5) / sz;
      } else if (nx >= nz) {
        uvs[i * 2] = (vz + depth * 0.5) / sz;
        uvs[i * 2 + 1] = (vy + thickness) / sy;
      } else {
        uvs[i * 2] = (vx + width * 0.5) / sx;
        uvs[i * 2 + 1] = (vy + thickness) / sy;
      }
    }
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    return geo;
  }

  // Helper: 3 distinct oversized turned wooden acorn bowling pin silhouettes (Lathe 36 segs)
  // Standard H=1.38m, Tall Slim H=1.46m, Stout Beret H=1.30m; max body radius <= 0.248m
  function createTurnedPinGeometryVariants() {
    const specs = [
      // Variant 0: Standard plump acorn pin (H = 1.38m, body R = 0.246m, cap R = 0.205m)
      {
        hScale: 1.0,
        rBody: 0.246,
        waistY: 0.77,
        neckR: 0.122,
        capY0: 1.03,
        capYTop: 1.38,
        capR: 0.205,
        seed: 11
      },
      // Variant 1: Tall slim acorn pin (H = 1.46m, body R = 0.232m, elongated cap R = 0.194m)
      {
        hScale: 1.06,
        rBody: 0.232,
        waistY: 0.83,
        neckR: 0.114,
        capY0: 1.08,
        capYTop: 1.46,
        capR: 0.194,
        seed: 23
      },
      // Variant 2: Stout broad-belly beret pin (H = 1.30m, body R = 0.248m, deep beret cap R = 0.212m)
      {
        hScale: 0.94,
        rBody: 0.248,
        waistY: 0.72,
        neckR: 0.128,
        capY0: 0.96,
        capYTop: 1.30,
        capR: 0.212,
        seed: 37
      }
    ];

    return specs.map((sp) => {
      const rb = sp.rBody;
      const wy = sp.waistY;
      const cy0 = sp.capY0;
      const cy1 = sp.capYTop;

      // Monotonic Y Lathe profile for waxed turned wooden body
      const bodyPts = [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(rb * 0.68, 0.015),
        new THREE.Vector2(rb * 0.94, wy * 0.26),
        new THREE.Vector2(rb, wy * 0.48),
        new THREE.Vector2(rb * 0.84, wy * 0.74),
        new THREE.Vector2(sp.neckR, wy * 0.96),
        new THREE.Vector2(sp.neckR * 0.94, wy * 1.08),
        new THREE.Vector2(rb * 0.66, cy0 - 0.05),
        new THREE.Vector2(rb * 0.58, cy0 + 0.03),
        new THREE.Vector2(0.001, cy0 + 0.045)
      ];
      const bodyGeo = new THREE.LatheGeometry(bodyPts, 36);

      // Lacquered neck collar band
      const collarPts = [
        new THREE.Vector2(sp.neckR * 0.95, wy * 0.94),
        new THREE.Vector2(sp.neckR * 1.13, wy * 0.98),
        new THREE.Vector2(sp.neckR * 1.10, wy * 1.06),
        new THREE.Vector2(sp.neckR * 0.94, wy * 1.10)
      ];
      const collarGeo = new THREE.LatheGeometry(collarPts, 36);

      // Sculpted oak acorn cupule cap + stem finial
      const capSpan = cy1 - cy0;
      const capPts = [
        new THREE.Vector2(0.001, cy0),
        new THREE.Vector2(sp.capR * 0.94, cy0 + capSpan * 0.07),
        new THREE.Vector2(sp.capR, cy0 + capSpan * 0.26),
        new THREE.Vector2(sp.capR * 0.82, cy0 + capSpan * 0.52),
        new THREE.Vector2(sp.capR * 0.45, cy0 + capSpan * 0.74),
        new THREE.Vector2(0.032, cy0 + capSpan * 0.81),
        new THREE.Vector2(0.025, cy0 + capSpan * 0.98),
        new THREE.Vector2(0.001, cy1)
      ];
      const capGeo = new THREE.LatheGeometry(capPts, 36);

      // Subtle 3D asymmetric rim wave & bent twig finial so each cap feels naturally grown
      const cPos = capGeo.attributes.position;
      for (let i = 0; i < cPos.count; i++) {
        const vx = cPos.getX(i);
        const vy = cPos.getY(i);
        const vz = cPos.getZ(i);
        const ang = Math.atan2(vz, vx);
        const hFrac = Math.max(0, Math.min(1, (vy - cy0) / capSpan));
        const rimWave = (1 - hFrac) * Math.sin(ang * 3 + sp.seed) * 0.010;
        const scaleBump = Math.sin(ang * 7 + vy * 18) * 0.004 * (1 - hFrac * 0.5);
        const stemBend = hFrac > 0.76 ? Math.pow((hFrac - 0.76) / 0.24, 1.5) * 0.026 : 0;
        cPos.setXYZ(i, vx * (1 + scaleBump) + stemBend, vy + rimWave, vz * (1 + scaleBump));
      }
      capGeo.computeVertexNormals();

      return { bodyGeo, collarGeo, capGeo };
    });
  }

  // Helper: Turned wooden powder-catching basin & central polishing pedestal (LatheGeometry 36 segs)
  function createPolishingStationGeometries() {
    const bowlPts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(1.18, 0.0),
      new THREE.Vector2(1.36, 0.14),
      new THREE.Vector2(1.42, 0.34),
      new THREE.Vector2(1.34, 0.40),
      new THREE.Vector2(1.24, 0.33),
      new THREE.Vector2(1.06, 0.11),
      new THREE.Vector2(0.001, 0.09)
    ];
    const bowlGeo = new THREE.LatheGeometry(bowlPts, 36);

    const pedPts = [
      new THREE.Vector2(0.001, 0.08),
      new THREE.Vector2(0.52, 0.08),
      new THREE.Vector2(0.44, 0.32),
      new THREE.Vector2(0.48, 0.56),
      new THREE.Vector2(0.58, 0.68),
      new THREE.Vector2(0.55, 0.73),
      new THREE.Vector2(0.001, 0.73)
    ];
    const pedestalGeo = new THREE.LatheGeometry(pedPts, 36);

    // Pleated stitched linen bolster cushion (monotonically increasing Y + radial stitching folds)
    const padPts = [
      new THREE.Vector2(0.001, 0.71),
      new THREE.Vector2(0.55, 0.715),
      new THREE.Vector2(0.565, 0.75),
      new THREE.Vector2(0.52, 0.795),
      new THREE.Vector2(0.28, 0.812),
      new THREE.Vector2(0.001, 0.802)
    ];
    const padGeo = new THREE.LatheGeometry(padPts, 40);
    const pPos = padGeo.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const vx = pPos.getX(i);
      const vy = pPos.getY(i);
      const vz = pPos.getZ(i);
      const rad = Math.hypot(vx, vz);
      if (rad > 0.08) {
        const ang = Math.atan2(vz, vx);
        const pleat = Math.abs(Math.sin(ang * 8)) * 0.012 * (rad / 0.56);
        pPos.setXYZ(i, vx * (1 + pleat * 0.4), vy - (1 - Math.abs(Math.sin(ang * 8))) * 0.006, vz * (1 + pleat * 0.4));
      }
    }
    padGeo.computeVertexNormals();

    return { bowlGeo, pedestalGeo, padGeo };
  }

  // Helper: Polar heightfield mesh for the rising multi-strata stone powder mound inside the bowl
  function createPowderMoundGeometry(radialSegs, angularSegs, outerR) {
    const verts = [];
    const uvs = [];
    const indices = [];

    for (let r = 0; r <= radialSegs; r++) {
      const rn = r / radialSegs;
      const rad = 0.34 + rn * (outerR - 0.34);
      for (let a = 0; a <= angularSegs; a++) {
        const ang = (a / angularSegs) * Math.PI * 2;
        const x = Math.cos(ang) * rad;
        const z = Math.sin(ang) * rad;
        verts.push(x, 0.02, z);
        uvs.push(0.5 + (x / (outerR * 2)), 0.5 + (z / (outerR * 2)));
      }
    }

    const stride = angularSegs + 1;
    for (let r = 0; r < radialSegs; r++) {
      for (let a = 0; a < angularSegs; a++) {
        const i0 = r * stride + a;
        const i1 = i0 + 1;
        const i2 = i0 + stride;
        const i3 = i2 + 1;
        indices.push(i0, i2, i1);
        indices.push(i1, i2, i3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Helper: Sculpted Polyhedral Angular River Rock Geometry (3 distinct tiers: boulder / cobble / gravel)
  function createSculptedRockGeometry(radius, detail, seed, flatness, angularity) {
    const rng = global.SPBTextures.makeRng(seed);
    const geo = new THREE.IcosahedronGeometry(radius, detail);
    const planes = [];
    const planeCount = 7 + Math.floor(angularity * 6);
    for (let k = 0; k < planeCount; k++) {
      const th = rng() * Math.PI * 2;
      const z = rng() * 2 - 1;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      planes.push({
        nx: r * Math.cos(th),
        ny: z,
        nz: r * Math.sin(th),
        cut: 0.55 + rng() * 0.26,
        w: (0.18 + rng() * 0.22) * angularity
      });
    }
    const f1 = 2.4 + rng() * 2.2;
    const f2 = 4.6 + rng() * 2.8;
    const ph = rng() * 6.28;

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const len = Math.hypot(vx, vy, vz) || 1;
      const ux = vx / len;
      const uy = vy / len;
      const uz = vz / len;

      let d = 1.0;
      for (let k = 0; k < planes.length; k++) {
        const pl = planes[k];
        const dot = ux * pl.nx + uy * pl.ny + uz * pl.nz;
        if (dot > pl.cut) {
          d -= (dot - pl.cut) * pl.w * 1.65;
        }
      }
      const ridge = (0.5 - Math.abs(Math.sin(ux * f1 + uz * f2 + uy * 2.3 + ph))) * 0.16 * angularity;
      const rFinal = radius * Math.max(0.54, d + ridge);
      pos.setXYZ(i, ux * rFinal * 1.08, uy * rFinal * flatness, uz * rFinal * 0.96);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Helper 1 Vegetation: 5-blade curved wild grass tuft BufferGeometry
  function createGrassTuftGeometry() {
    const positions = [];
    const uvs = [];
    const indices = [];
    let vOffset = 0;

    for (let b = 0; b < 5; b++) {
      const yaw = (b / 5) * Math.PI * 2 + (b % 2) * 0.28;
      const lean = 0.15 + (b % 3) * 0.065;
      const h = 0.30 + ((b * 3) % 4) * 0.075;
      const w = 0.038;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);

      const segs = 4;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const taper = 1 - Math.pow(t, 1.3) * 0.92;
        const bend = t * t * lean;
        const py = t * h;
        for (let side = -1; side <= 1; side += 2) {
          const lx = side * w * taper;
          const lz = bend;
          positions.push(lx * cosY - lz * sinY, py, lx * sinY + lz * cosY);
          uvs.push(side < 0 ? 0 : 1, t);
        }
      }
      for (let s = 0; s < segs; s++) {
        const i0 = vOffset + s * 2;
        indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
      }
      vOffset += (segs + 1) * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Helper 2 Vegetation: Emergent waterside reed & cattail cluster (6 tall stalks + 2 cattail spikes)
  function createReedClusterGeometry() {
    const positions = [];
    const uvs = [];
    const indices = [];
    let vOffset = 0;

    for (let b = 0; b < 6; b++) {
      const yaw = (b / 6) * Math.PI * 2 + 0.19;
      const radOff = 0.04 + (b % 3) * 0.03;
      const lean = 0.11 + (b % 3) * 0.05;
      const h = 0.78 + ((b * 5) % 4) * 0.15; // 0.78..1.23m
      const w = b < 2 ? 0.022 : 0.030;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const ox = cosY * radOff;
      const oz = sinY * radOff;

      const segs = 5;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        // First 2 stalks swell into velvety cattail seed heads near t = 0.72..0.88!
        let widthMult = 1 - Math.pow(t, 1.5) * 0.88;
        if (b < 2 && t >= 0.68 && t <= 0.90) {
          widthMult = 1.95;
        }
        const bend = t * t * lean;
        const py = t * h;
        for (let side = -1; side <= 1; side += 2) {
          const lx = side * w * widthMult;
          const lz = bend;
          positions.push(ox + lx * cosY - lz * sinY, py, oz + lx * sinY + lz * cosY);
          uvs.push(side < 0 ? 0.2 : 0.8, t);
        }
      }
      for (let s = 0; s < segs; s++) {
        const i0 = vOffset + s * 2;
        indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
      }
      vOffset += (segs + 1) * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Helper 3 Vegetation: Broadleaf riverbank fern/hosta rosette (6 arching sculpted leaves)
  function createBroadleafRosetteGeometry() {
    const positions = [];
    const uvs = [];
    const indices = [];
    let vOffset = 0;

    for (let lf = 0; lf < 6; lf++) {
      const yaw = (lf / 6) * Math.PI * 2 + (lf % 2) * 0.21;
      const len = 0.36 + (lf % 3) * 0.08;
      const maxW = 0.11 + (lf % 2) * 0.03;
      const archH = 0.18 + (lf % 2) * 0.06;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);

      const segs = 5;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        // Ovate leaf profile: narrow petiole -> broad blade -> pointed tip
        const leafProfile = t < 0.2 ? 0.18 + t * 2.2 : Math.sin(((t - 0.12) / 0.88) * Math.PI);
        const w = maxW * Math.max(0.03, leafProfile);
        const r = t * len;
        const py = Math.sin(t * Math.PI * 0.78) * archH - t * t * 0.04;

        // V-fold midrib + left/right margins (3 vertices across leaf width)
        for (let col = -1; col <= 1; col++) {
          const lx = col * w;
          const vCup = Math.abs(col) * 0.018 * leafProfile;
          positions.push(lx * cosY - r * sinY, py + vCup, lx * sinY + r * cosY);
          uvs.push(0.5 + col * 0.48, t);
        }
      }
      for (let s = 0; s < segs; s++) {
        const row0 = vOffset + s * 3;
        const row1 = row0 + 3;
        indices.push(row0, row0 + 1, row1, row0 + 1, row1 + 1, row1);
        indices.push(row0 + 1, row0 + 2, row1 + 1, row0 + 2, row1 + 2, row1 + 1);
      }
      vOffset += (segs + 1) * 3;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Helper: Tapered organic bark-displaced tube along a 3D CatmullRomCurve3 (for tree trunks, branches & driftwood)
  function createTaperedBranchGeometry(points, rStart, rEnd, tubularSegs, radialSegs, barkRoughness) {
    const curve = new THREE.CatmullRomCurve3(points);
    const frames = curve.computeFrenetFrames(tubularSegs, false);
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      const pt = curve.getPointAt(t);
      const N = frames.normals[i];
      const B = frames.binormals[i];
      const baseR = rStart * (1 - t) + rEnd * t;

      for (let j = 0; j <= radialSegs; j++) {
        const u = j / radialSegs;
        const ang = u * Math.PI * 2;
        const furrow = 1 + (barkRoughness || 0.08) * Math.sin(ang * 6 + t * 9) * (1 - t * 0.5);
        const r = baseR * furrow;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const vx = pt.x + (N.x * cosA + B.x * sinA) * r;
        const vy = pt.y + (N.y * cosA + B.y * sinA) * r;
        const vz = pt.z + (N.z * cosA + B.z * sinA) * r;
        positions.push(vx, vy, vz);
        uvs.push(u, t * 2.5);
      }
    }

    const stride = radialSegs + 1;
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * stride + j;
        const b = a + stride;
        const c = b + 1;
        const d = a + 1;
        indices.push(a, b, d, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  class RiversideWorld {
    constructor(scene, matLib) {
      this.scene = scene;
      this.matLib = matLib;
      this.mats = matLib.materials;
      this.rng = global.SPBTextures.makeRng(20261228);
      this.terrainNoise1 = global.SPBTextures.makeNoise2D(3101, 24);
      this.terrainNoise2 = global.SPBTextures.makeNoise2D(3102, 64);

      this.dummy = new THREE.Object3D();
      this.pinGeoVariants = createTurnedPinGeometryVariants();
      this.pinGeos = this.pinGeoVariants[0];

      this.activePinGroups = [];
      this.bumperGroups = [];
      this.progressMarkers = [];

      // Powder accumulation state
      this.powderParticles = [];
      this.nextPowderSlot = 0;
      this.totalPowderGrainsSpawned = 0;
      this.moundRadialSegs = 14;
      this.moundAngularSegs = 48;
      this.moundHeights = new Float32Array((this.moundRadialSegs + 1) * (this.moundAngularSegs + 1));

      // Pin pile accumulation state
      this.accumulatedPins = [];
      this.flyingToPilePins = [];
      this.pileRattleTimer = 0;

      // Critter, wake & celebration animation state
      this.frogAlertTimer = 0;
      this.birdAlertTimer = 0;
      this.celebrationParticles = [];
      this.nextPetalSlot = 0;
      this.foamWakeEntries = [];

      this._buildSkyAndTerrain();
      this._buildStreamsAndWater();
      this._buildUpstreamWeirAndGorge();
      this._buildBowlingLane();
      this._buildWorkbenchAndTools();
      this._buildPolishingStation();
      this._buildStoneSelectionTray();
      this._buildPinCollectionPen();
      this._buildProgressRail();
      this._buildCritters();
      this._buildInstancedScenery();
      this._buildAimGuidePebbles();
    }

    _addAOContactShadow(parent, radiusX, radiusZ, yOffset, opacity) {
      const geo = new THREE.PlaneGeometry(radiusX * 2, (radiusZ || radiusX) * 2);
      geo.rotateX(-Math.PI * 0.5);
      const mat = opacity !== undefined ? this.mats.aoShadow.clone() : this.mats.aoShadow;
      if (opacity !== undefined) mat.opacity = opacity;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = yOffset !== undefined ? yOffset : 0.008;
      mesh.renderOrder = 1;
      parent.add(mesh);
      return mesh;
    }

    // Unified deterministic river gorge elevation & strata evaluator
    getTerrainInfo(x, z) {
      const u = (x + 60) / 120;
      const v = (z + 60) / 120;
      const nMacro = this.terrainNoise1(u * 2.2, v * 2.2) - 0.5;
      const nMicro = this.terrainNoise2(u * 6.5, v * 6.5) - 0.5;

      // Upstream meander bend (z < -11.0 bends stream gently toward upper-left)
      const upstreamT = z < -11.0 ? Math.min(1, (-11.0 - z) / 22.0) : 0;
      const riverCenterX = -upstreamT * 3.8 + Math.sin(z * 0.16) * (0.28 + upstreamT * 0.75);
      const meanderShift = nMacro * 1.15 + nMicro * 0.35;

      const relX = x - riverCenterX;
      const absRelX = Math.abs(relX);
      const effBankX = absRelX + meanderShift * 0.55;

      // Upstream weir step at z = -18.0 raises upper river pool by +0.56m
      const weirStep = z < -17.7 ? Math.min(0.56, (-17.7 - z) * 0.42) : 0;

      let y = -0.58 + weirStep;
      let zone = 'DEEP_BED'; // DEEP_BED | SHOAL | CUT_BANK | GRASS_TERRACE

      if (z >= -11.2 && z <= 4.1) {
        // Bowling bridge reach: deep channels along left & right gutters (|x| = 1.45..3.55)
        const absX = Math.abs(x);
        if (absX < 1.45) {
          // Under stone bridge: continuous -0.56m flow channel, rising to -0.36m only at the 5 pier footings
          let pierMound = 0;
          for (let p = 0; p < PIER_Z_STATIONS.length; p++) {
            const dz = Math.abs(z - PIER_Z_STATIONS[p]);
            if (dz < 0.72) {
              pierMound = Math.max(pierMound, Math.cos((dz / 0.72) * Math.PI * 0.5) * 0.21);
            }
          }
          y = -0.56 + pierMound + nMicro * 0.04;
          zone = 'DEEP_BED';
        } else if (absX < 3.55) {
          // Deep side stream trench (y = -0.68 .. -0.45m)
          const tChan = (absX - 1.45) / 2.10;
          const profile = Math.sin(tChan * Math.PI);
          y = -0.46 - profile * 0.22 + nMicro * 0.06;
          zone = 'DEEP_BED';
        } else if (effBankX < 5.15) {
          // Shoreline gravel bar & shallow shoal (|x| = 3.55..5.15m -> y = -0.16..+0.16m)
          const tShoal = Math.max(0, (effBankX - 3.45) / 1.70);
          y = -0.22 + tShoal * 0.36 + nMacro * 0.12 + nMicro * 0.07;
          zone = 'SHOAL';
        } else if (effBankX < 5.85) {
          // Eroded mud cut-bank step (+0.28..+0.46m rise)
          const tCut = (effBankX - 5.15) / 0.70;
          const smoothStep = tCut * tCut * (3 - 2 * tCut);
          y = 0.14 + smoothStep * 0.38 + nMicro * 0.08;
          zone = 'CUT_BANK';
        } else {
          // Multi-frequency undulating grassy/mossy river terrace
          const distOut = effBankX - 5.85;
          const hillUndul =
            Math.sin(x * 0.24 + z * 0.19) * 0.28 +
            nMacro * 0.85 +
            nMicro * 0.22;
          y = 0.52 + Math.min(2.6, distOut * 0.17) + hillUndul * Math.min(1, 0.35 + distOut * 0.15);
          zone = 'GRASS_TERRACE';
        }
      } else {
        // Upstream gorge (z < -11.2) or foreground behind workbench (z > 4.1)
        const halfStreamW = 4.15 + upstreamT * 1.35;
        if (effBankX < halfStreamW * 0.72) {
          const depthCurve = 1 - Math.pow(effBankX / (halfStreamW * 0.72), 2);
          y = -0.34 - depthCurve * 0.32 + weirStep + nMicro * 0.06;
          zone = 'DEEP_BED';
        } else if (effBankX < halfStreamW) {
          const tS = (effBankX - halfStreamW * 0.72) / (halfStreamW * 0.28);
          y = -0.26 + tS * 0.38 + weirStep + nMacro * 0.10 + nMicro * 0.06;
          zone = 'SHOAL';
        } else if (effBankX < halfStreamW + 0.75) {
          const tC = (effBankX - halfStreamW) / 0.75;
          y = 0.12 + tC * tC * (3 - 2 * tC) * 0.40 + weirStep * 0.85 + nMicro * 0.07;
          zone = 'CUT_BANK';
        } else {
          const distOut = effBankX - (halfStreamW + 0.75);
          const hillUndul = Math.sin(x * 0.21 + z * 0.16) * 0.34 + nMacro * 0.95 + nMicro * 0.22;
          y = 0.52 + weirStep * 0.75 + Math.min(3.8, distOut * 0.20) + hillUndul;
          zone = 'GRASS_TERRACE';
        }
      }

      // Sculpted Frog Cove pocket on left bank (x = -3.05, z = -3.2)
      const dFrogCove = Math.hypot((x + 3.15) * 0.85, (z + 3.2) * 0.75);
      if (dFrogCove < 1.55) {
        const wCove = Math.cos((dFrogCove / 1.55) * Math.PI * 0.5);
        y = y * (1 - wCove * 0.65) + (-0.11) * (wCove * 0.65);
        if (zone === 'DEEP_BED') zone = 'SHOAL';
      }

      // Right-shore Pin Collection Peninsula around PIN_PEN_POS (x = 3.48, z = -7.15)
      const dPen = Math.hypot((x - PIN_PEN_POS.x) * 0.68, (z - PIN_PEN_POS.z) * 0.56);
      if (dPen < 2.45) {
        const penLift = Math.cos((dPen / 2.45) * Math.PI * 0.5);
        y = Math.max(y, -0.10 + penLift * 0.28);
        if (y > 0.02) zone = 'SHOAL';
      }

      // Foreground Craftsman Bank Terrace (z > 3.85) supporting the boulder-legged timber workbench
      if (z > 3.85) {
        const foreT = Math.min(1, (z - 3.85) / 1.25);
        const foreY = -0.32 + foreT * 0.34 + nMicro * 0.03;
        if (Math.abs(x) < 4.6) {
          y = Math.max(y, foreY);
          if (foreT > 0.5) zone = 'SHOAL';
        }
      }

      return { y, zone, weirStep, riverCenterX };
    }

    getTerrainHeight(x, z) {
      return this.getTerrainInfo(x, z).y;
    }

    _buildSkyAndTerrain() {
      const TX = global.SPBTextures;

      // 1. 1024x512 2D Cloud & Morning Sun Sky Dome
      const skyGeo = new THREE.SphereGeometry(155, 40, 28);
      const sky = new THREE.Mesh(skyGeo, this.mats.skyDome);
      this.scene.add(sky);

      // 2. Unified 120m x 120m (128 x 128) Riverbed, Gravel Bar & Cut-Bank Base Terrain
      // Completely eliminates the 5 stretched green SphereGeometry sausages of v1!
      const bedGeo = new THREE.PlaneGeometry(120, 120, 128, 128);
      bedGeo.rotateX(-Math.PI * 0.5);
      const pos = bedGeo.attributes.position;
      const uv = bedGeo.attributes.uv;
      const colors = new Float32Array(pos.count * 3);

      const cDeep = new THREE.Color(TX.oklchHex(0.26, 0.04, 195));
      const cUnderBridge = new THREE.Color(TX.oklchHex(0.14, 0.03, 200));
      const cWetShoal = new THREE.Color(TX.oklchHex(0.56, 0.045, 76));
      const cDryGravel = new THREE.Color(TX.oklchHex(0.76, 0.04, 82));
      const cCutMud = new THREE.Color(TX.oklchHex(0.32, 0.065, 62));
      const cHumus = new THREE.Color(TX.oklchHex(0.28, 0.05, 118));
      const tmpCol = new THREE.Color();

      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const info = this.getTerrainInfo(x, z);
        pos.setY(i, info.y);

        // Scale UVs so 1024px cobble texture tiles at realistic ~8.3m physical river scale
        uv.setXY(i, uv.getX(i) * 2.4, uv.getY(i) * 2.4);

        const waterSurfaceY = -0.06 + info.weirStep;
        const depth = waterSurfaceY - info.y;

        if (Math.abs(x) < 1.65 && z > -10.6 && z < 3.9) {
          tmpCol.copy(cUnderBridge);
        } else if (depth > 0.25) {
          const t = Math.min(1, (depth - 0.25) / 0.40);
          tmpCol.copy(cWetShoal).lerp(cDeep, t);
        } else if (info.zone === 'SHOAL') {
          const dryT = Math.max(0, Math.min(1, (info.y - waterSurfaceY + 0.05) / 0.22));
          tmpCol.copy(cWetShoal).lerp(cDryGravel, dryT);
        } else if (info.zone === 'CUT_BANK') {
          tmpCol.copy(cCutMud);
        } else {
          tmpCol.copy(cHumus);
        }

        // Darken ground directly beneath the foreground craftsman workbench
        if (z > 4.0 && z < 6.8 && Math.abs(x + 0.1) < 3.6) {
          tmpCol.multiplyScalar(0.38);
        }

        colors[i * 3] = tmpCol.r;
        colors[i * 3 + 1] = tmpCol.g;
        colors[i * 3 + 2] = tmpCol.b;
      }
      bedGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      bedGeo.computeVertexNormals();

      this.riverbedMesh = new THREE.Mesh(bedGeo, this.mats.cobbleGround);
      this.riverbedMesh.receiveShadow = true;
      this.scene.add(this.riverbedMesh);

      // 3. Left & Right Eroded Mud Cut-Bank + Wild Grass/Moss Terrace Mantles (1024x1024 grassMoss)
      [-1, 1].forEach((side) => {
        // Eroded wet mud cut-bank ribbon along shoreline step
        const mudW = 2.4;
        const mudD = 56.0;
        const mudGeo = new THREE.PlaneGeometry(mudW, mudD, 18, 96);
        mudGeo.rotateX(-Math.PI * 0.5);
        const mPos = mudGeo.attributes.position;
        const mCols = new Float32Array(mPos.count * 3);
        for (let i = 0; i < mPos.count; i++) {
          const localU = (mPos.getX(i) + mudW * 0.5) / mudW; // 0 inner water -> 1 outer bank
          const wz = mPos.getZ(i) - 14.0;
          const upstreamT = wz < -11.0 ? Math.min(1, (-11.0 - wz) / 22.0) : 0;
          const centerShift = -upstreamT * 3.8 + Math.sin(wz * 0.16) * (0.28 + upstreamT * 0.75);
          const baseEdge = (wz < -11.2 ? (4.15 + upstreamT * 1.35) : 4.75);
          const wx = centerShift + side * (baseEdge - 0.5 + localU * mudW);
          const tInfo = this.getTerrainInfo(wx, wz);
          const lip = Math.sin(localU * Math.PI) * 0.035;
          mPos.setXYZ(i, wx, tInfo.y + lip - (localU < 0.12 ? 0.05 : 0), wz);

          const shade = 0.72 + localU * 0.32;
          mCols[i * 3] = shade;
          mCols[i * 3 + 1] = shade;
          mCols[i * 3 + 2] = shade;
        }
        mudGeo.setAttribute('color', new THREE.Float32BufferAttribute(mCols, 3));
        mudGeo.computeVertexNormals();
        const mudMesh = new THREE.Mesh(mudGeo, this.mats.wetMudBank);
        mudMesh.receiveShadow = true;
        this.scene.add(mudMesh);

        // Lush undulating wild-grass & moss upper terrace (1024x1024 grassMoss)
        const turfW = 30.0;
        const turfD = 68.0;
        const turfGeo = new THREE.PlaneGeometry(turfW, turfD, 44, 88);
        turfGeo.rotateX(-Math.PI * 0.5);
        const tPos = turfGeo.attributes.position;
        const tUv = turfGeo.attributes.uv;
        const tCols = new Float32Array(tPos.count * 3);

        for (let i = 0; i < tPos.count; i++) {
          const localU = (tPos.getX(i) + turfW * 0.5) / turfW; // 0 at cut-bank crest -> 1 outer valley wall
          const wz = tPos.getZ(i) - 16.0;
          const upstreamT = wz < -11.0 ? Math.min(1, (-11.0 - wz) / 22.0) : 0;
          const centerShift = -upstreamT * 3.8 + Math.sin(wz * 0.16) * (0.28 + upstreamT * 0.75);
          const crestStart = (wz < -11.2 ? (4.65 + upstreamT * 1.35) : 5.30);
          const wx = centerShift + side * (crestStart + localU * turfW);
          const info = this.getTerrainInfo(wx, wz);
          // Feather inner edge slightly below cut-bank mud lip so soil-to-grass edge is organic
          const edgeDrop = localU < 0.04 ? -(1 - localU / 0.04) * 0.09 : 0.025;
          tPos.setXYZ(i, wx, info.y + edgeDrop, wz);
          tUv.setXY(i, (wx * 0.16), (wz * 0.16));

          // Sunlit crest vs deeper forest shade further out
          const patch = this.terrainNoise1((wx + 40) / 30, (wz + 40) / 30);
          const shade = (0.76 + patch * 0.36) * (1 - localU * 0.22);
          tCols[i * 3] = shade;
          tCols[i * 3 + 1] = shade * 1.02;
          tCols[i * 3 + 2] = shade * 0.96;
        }
        turfGeo.setAttribute('color', new THREE.Float32BufferAttribute(tCols, 3));
        turfGeo.computeVertexNormals();
        const turfMesh = new THREE.Mesh(turfGeo, this.mats.grassBank);
        turfMesh.receiveShadow = true;
        this.scene.add(turfMesh);
      });
    }

    _buildStreamsAndWater() {
      const TX = global.SPBTextures;
      // 96x96 high-subdivision stream surface with depth-based light absorption vertexColors
      this.waterGeo = new THREE.PlaneGeometry(38, 52, 96, 96);
      this.waterGeo.rotateX(-Math.PI * 0.5);
      const wCenterZ = -14.0;
      const pos = this.waterGeo.attributes.position;
      const cols = new Float32Array(pos.count * 3);
      this.waterBaseY = new Float32Array(pos.count);

      const cShallow = new THREE.Color(TX.oklchHex(0.74, 0.075, 178));
      const cMidStream = new THREE.Color(TX.oklchHex(0.42, 0.105, 198));
      const cDeepPool = new THREE.Color(TX.oklchHex(0.18, 0.080, 200));
      const cBridgeAbyss = new THREE.Color(TX.oklchHex(0.10, 0.055, 202));
      const cRapidCrest = new THREE.Color(TX.oklchHex(0.90, 0.035, 200));
      const tmp = new THREE.Color();

      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i);
        const wz = pos.getZ(i) + wCenterZ;
        const info = this.getTerrainInfo(wx, wz);

        // Water level is y = -0.06 downstream, stepping smoothly up over the z = -18.0 stone weir
        const baseLocalY = info.weirStep;
        pos.setY(i, baseLocalY);
        this.waterBaseY[i] = baseLocalY;

        const worldWaterY = -0.06 + baseLocalY;
        const depth = Math.max(0, worldWaterY - info.y);

        if (Math.abs(wx) < 1.68 && wz > -10.6 && wz < 3.85) {
          // Deep shaded water passing directly underneath the stone bowling bridge!
          tmp.copy(cBridgeAbyss);
        } else if (wz < -17.3 && wz > -18.6 && depth > 0.05) {
          // Churning white-water crest tumbling over the z = -18.0 stone weir
          tmp.copy(cMidStream).lerp(cRapidCrest, 0.65);
        } else if (depth < 0.18) {
          tmp.copy(cShallow).lerp(cMidStream, depth / 0.18);
        } else {
          const deepT = Math.min(1, (depth - 0.18) / 0.36);
          tmp.copy(cMidStream).lerp(cDeepPool, deepT);
        }

        cols[i * 3] = tmp.r;
        cols[i * 3 + 1] = tmp.g;
        cols[i * 3 + 2] = tmp.b;
      }

      this.waterGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      this.waterGeo.computeVertexNormals();

      this.waterMesh = new THREE.Mesh(this.waterGeo, this.mats.waterStream);
      this.waterMesh.position.set(0, -0.06, wCenterZ);
      this.waterMesh.receiveShadow = true;
      this.scene.add(this.waterMesh);

      // 36 V-chevron downstream white-foam wakes around bridge piers, boulders & rapids
      const wakeGeo = new THREE.PlaneGeometry(0.82, 1.45, 6, 8);
      wakeGeo.rotateX(-Math.PI * 0.5);
      // Shift origin to upstream apex of the V-wake so wakes trail downstream (+Z)
      wakeGeo.translate(0, 0, 0.68);
      this.foamWakeMesh = new THREE.InstancedMesh(wakeGeo, this.mats.foamWakeInst, FOAM_WAKE_COUNT);
      this.foamWakeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.foamWakeMesh.renderOrder = 2;

      // Register wakes: 10 at bridge piers + 26 around stream boulders, weir base & shoals
      for (let p = 0; p < PIER_Z_STATIONS.length; p++) {
        [-1.24, 1.24].forEach((px) => {
          this.foamWakeEntries.push({
            x: px,
            y: -0.042,
            z: PIER_Z_STATIONS[p] + 0.12,
            yaw: px < 0 ? -0.06 : 0.06,
            sx: 0.85,
            sz: 1.15,
            phase: this.rng() * Math.PI * 2
          });
        });
      }
      // 8 wakes at plunge pool below z = -18.0 stone weir
      for (let w = 0; w < 8; w++) {
        const wx = -3.8 + w * 0.92 + (this.rng() - 0.5) * 0.3;
        this.foamWakeEntries.push({
          x: wx,
          y: -0.035,
          z: -17.5 + (this.rng() - 0.5) * 0.4,
          yaw: 0.12 + (this.rng() - 0.5) * 0.2,
          sx: 1.15 + this.rng() * 0.4,
          sz: 1.4 + this.rng() * 0.5,
          phase: this.rng() * Math.PI * 2
        });
      }
      // Remaining 18 wakes along left & right gutter rapids and frog cove rock
      while (this.foamWakeEntries.length < FOAM_WAKE_COUNT) {
        const idx = this.foamWakeEntries.length;
        const side = idx % 2 === 0 ? -1 : 1;
        const wz = 2.6 - this.rng() * 17.5;
        const wx = side * (2.05 + this.rng() * 1.45);
        this.foamWakeEntries.push({
          x: wx,
          y: -0.044,
          z: wz,
          yaw: side * 0.08 + (this.rng() - 0.5) * 0.16,
          sx: 0.65 + this.rng() * 0.45,
          sz: 0.85 + this.rng() * 0.55,
          phase: this.rng() * Math.PI * 2
        });
      }
      this.scene.add(this.foamWakeMesh);
    }

    _buildUpstreamWeirAndGorge() {
      const TX = global.SPBTextures;
      this.gorgeGroup = new THREE.Group();
      this.scene.add(this.gorgeGroup);

      // 1. Upstream Natural Stone Weir & Mini-Waterfall (z = -18.0, 14 sculpted boulders + cascading chutes)
      const weirBoulderGeo = createSculptedRockGeometry(0.62, 2, 5101, 0.72, 0.95);
      for (let i = 0; i < 14; i++) {
        const t = i / 13;
        const bx = -5.6 + t * 9.8 + (this.rng() - 0.5) * 0.35;
        const bz = -18.0 + Math.sin(t * Math.PI) * 0.55 + (this.rng() - 0.5) * 0.30;
        const rock = new THREE.Mesh(weirBoulderGeo, this.mats.basaltMasonry);
        const s = 0.78 + this.rng() * 0.58;
        // Leave slightly lower spill notches between stones for cascading water chutes
        const isSpillGap = (i % 3 === 1);
        const hMult = isSpillGap ? 0.56 : (0.95 + this.rng() * 0.30);
        rock.position.set(bx, 0.14 + (isSpillGap ? -0.06 : 0.12), bz);
        rock.rotation.set(this.rng() * 0.4, this.rng() * Math.PI * 2, this.rng() * 0.4);
        rock.scale.set(s * 1.15, s * hMult, s);
        rock.castShadow = true;
        rock.receiveShadow = true;
        this.gorgeGroup.add(rock);
      }

      // Cascading white-water waterfall sheets spilling over the weir notches
      this.waterfallSheets = [];
      const chuteXs = [-4.2, -2.5, -0.9, 0.7, 2.2];
      chuteXs.forEach((cx, idx) => {
        const chuteGeo = new THREE.PlaneGeometry(1.25 + (idx % 2) * 0.35, 1.35, 8, 12);
        const cPos = chuteGeo.attributes.position;
        for (let k = 0; k < cPos.count; k++) {
          const vy = cPos.getY(k); // +0.675 top -> -0.675 bottom
          const frac = (0.675 - vy) / 1.35; // 0 top -> 1 bottom
          const dropY = 0.50 * (1 - frac * frac) - 0.05;
          const forwardZ = frac * 0.88;
          cPos.setY(k, dropY);
          cPos.setZ(k, forwardZ);
        }
        chuteGeo.computeVertexNormals();
        const sheet = new THREE.Mesh(chuteGeo, this.mats.waterfallSheet);
        sheet.position.set(cx, 0.0, -18.05 + Math.sin(idx) * 0.2);
        sheet.renderOrder = 3;
        this.gorgeGroup.add(sheet);
        this.waterfallSheets.push(sheet);
      });

      // 2. 20 Sculpted Riparian Gorge Trees (curved tapered trunks + forked branches + displaced foliage clumps)
      // Strictly zero plain cones or plain spheres!
      this.treesGroup = new THREE.Group();
      this.scene.add(this.treesGroup);

      const leafClumpGeos = [
        createSculptedRockGeometry(1.0, 2, 6201, 0.68, 0.52),
        createSculptedRockGeometry(1.0, 2, 6202, 0.62, 0.58),
        createSculptedRockGeometry(1.0, 2, 6203, 0.74, 0.48)
      ];

      const treePlacements = [
        // Foreground-left overhanging canopy tree casting dappled morning leaf shadows across bank & bench corner!
        { x: -7.4, z: 1.8, h: 6.4, leanX: 2.3, leanZ: 0.9, spread: 1.45 },
        // Midground left & right riparian trees flanking the valley
        { x: -8.2, z: -3.5, h: 5.6, leanX: 1.1, leanZ: 0.2, spread: 1.20 },
        { x: -7.6, z: -9.2, h: 6.1, leanX: 0.9, leanZ: 0.3, spread: 1.25 },
        { x: -9.8, z: -14.5, h: 6.8, leanX: 1.0, leanZ: 0.4, spread: 1.35 },
        { x: -11.5, z: -20.5, h: 7.4, leanX: 0.8, leanZ: 0.2, spread: 1.45 },
        { x: -7.2, z: -22.5, h: 5.8, leanX: 0.7, leanZ: 0.4, spread: 1.20 },
        { x: -14.5, z: -11.0, h: 7.2, leanX: 0.6, leanZ: 0.1, spread: 1.35 },
        { x: -15.8, z: -26.0, h: 8.0, leanX: 0.5, leanZ: 0.3, spread: 1.50 },
        { x: -3.8, z: -25.5, h: 6.2, leanX: 0.4, leanZ: 0.5, spread: 1.25 },
        { x: -9.5, z: -28.0, h: 7.5, leanX: 0.6, leanZ: 0.2, spread: 1.40 },
        // Right bank grove
        { x: 7.8, z: -1.6, h: 5.8, leanX: -1.1, leanZ: 0.2, spread: 1.22 },
        { x: 8.6, z: -6.8, h: 6.2, leanX: -0.9, leanZ: 0.3, spread: 1.28 },
        { x: 7.5, z: -12.4, h: 5.9, leanX: -1.0, leanZ: 0.4, spread: 1.22 },
        { x: 9.8, z: -17.2, h: 6.9, leanX: -0.8, leanZ: 0.2, spread: 1.38 },
        { x: 6.4, z: -21.0, h: 5.5, leanX: -0.9, leanZ: 0.3, spread: 1.18 },
        { x: 11.8, z: -24.5, h: 7.6, leanX: -0.6, leanZ: 0.2, spread: 1.45 },
        { x: 14.2, z: -13.5, h: 7.0, leanX: -0.5, leanZ: 0.1, spread: 1.35 },
        { x: 2.2, z: -24.8, h: 6.0, leanX: -0.5, leanZ: 0.4, spread: 1.25 },
        { x: 7.8, z: -27.5, h: 7.2, leanX: -0.4, leanZ: 0.3, spread: 1.40 },
        { x: 16.0, z: -28.0, h: 8.2, leanX: -0.5, leanZ: 0.2, spread: 1.55 }
      ];

      for (let t = 0; t < UPSTREAM_TREE_COUNT; t++) {
        const tp = treePlacements[t];
        const baseY = this.getTerrainHeight(tp.x, tp.z) - 0.12;
        const treeG = new THREE.Group();
        treeG.position.set(tp.x, baseY, tp.z);
        this._addAOContactShadow(treeG, 1.4 * tp.spread, 1.4 * tp.spread, 0.14, 0.85);

        // Curved tapered main trunk
        const trunkPts = [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(tp.leanX * 0.22, tp.h * 0.32, tp.leanZ * 0.22),
          new THREE.Vector3(tp.leanX * 0.58, tp.h * 0.66, tp.leanZ * 0.55),
          new THREE.Vector3(tp.leanX * 0.85, tp.h * 0.92, tp.leanZ * 0.85)
        ];
        const trunkGeo = createTaperedBranchGeometry(trunkPts, 0.28 * tp.spread, 0.08 * tp.spread, 10, 8, 0.12);
        const trunkMesh = new THREE.Mesh(trunkGeo, this.mats.treeBark);
        trunkMesh.castShadow = true;
        trunkMesh.receiveShadow = true;
        treeG.add(trunkMesh);

        // 2 forked secondary limbs + 5 organic sculpted two-tone foliage masses
        const boughs = [
          { dx: tp.leanX + 1.15 * tp.spread, dy: tp.h * 0.78, dz: tp.leanZ + 0.65 },
          { dx: tp.leanX - 0.95 * tp.spread, dy: tp.h * 0.84, dz: tp.leanZ - 0.72 }
        ];
        boughs.forEach((bg) => {
          const limbGeo = createTaperedBranchGeometry([
            new THREE.Vector3(tp.leanX * 0.45, tp.h * 0.54, tp.leanZ * 0.45),
            new THREE.Vector3((tp.leanX * 0.45 + bg.dx) * 0.5, (tp.h * 0.54 + bg.dy) * 0.52, (tp.leanZ * 0.45 + bg.dz) * 0.5),
            new THREE.Vector3(bg.dx, bg.dy, bg.dz)
          ], 0.12 * tp.spread, 0.04 * tp.spread, 6, 6, 0.10);
          const limb = new THREE.Mesh(limbGeo, this.mats.treeBark);
          limb.castShadow = true;
          treeG.add(limb);
        });

        const crownOffsets = [
          { x: tp.leanX * 0.85, y: tp.h * 0.98, z: tp.leanZ * 0.85, r: 1.55 * tp.spread, sun: true },
          { x: tp.leanX + 1.20 * tp.spread, y: tp.h * 0.80, z: tp.leanZ + 0.65, r: 1.30 * tp.spread, sun: false },
          { x: tp.leanX - 1.00 * tp.spread, y: tp.h * 0.86, z: tp.leanZ - 0.70, r: 1.35 * tp.spread, sun: true },
          { x: tp.leanX * 0.70 + 0.4, y: tp.h * 0.72, z: tp.leanZ + 1.05 * tp.spread, r: 1.20 * tp.spread, sun: false },
          { x: tp.leanX * 0.95 - 0.5, y: tp.h * 1.10, z: tp.leanZ * 0.7, r: 1.15 * tp.spread, sun: true }
        ];
        crownOffsets.forEach((co, ci) => {
          const cGeo = leafClumpGeos[(t + ci) % leafClumpGeos.length];
          const cMat = co.sun ? this.mats.treeCanopySun : this.mats.treeCanopyShade;
          const clump = new THREE.Mesh(cGeo, cMat);
          clump.position.set(co.x, co.y, co.z);
          clump.rotation.set((ci - 2) * 0.18, (t * 1.3 + ci) * 0.9, (ci % 2 - 0.5) * 0.22);
          clump.scale.set(co.r * 1.15, co.r * 0.78, co.r);
          clump.castShadow = true;
          clump.receiveShadow = true;
          treeG.add(clump);
        });

        this.treesGroup.add(treeG);
      }

      // 3. 3-Layer Ridge-Noise Displaced Mountain Ranges (z = -30, -45, -62m, atmospheric perspective)
      const ridgeLayers = [
        { z: -30.5, w: 96, baseH: 1.9, amp: 1.85, valleyX: -3.8, valleyW: 9.5, mat: this.mats.mountainNear, seed: 7101, darkL: 0.48 },
        { z: -45.5, w: 136, baseH: 3.1, amp: 2.35, valleyX: -6.2, valleyW: 13.5, mat: this.mats.mountainMid, seed: 7102, darkL: 0.66 },
        { z: -62.5, w: 185, baseH: 4.2, amp: 2.85, valleyX: -1.5, valleyW: 18.0, mat: this.mats.mountainFar, seed: 7103, darkL: 0.80 }
      ];

      ridgeLayers.forEach((rl) => {
        const nRidge1 = TX.makeNoise2D(rl.seed, 16);
        const nRidge2 = TX.makeNoise2D(rl.seed + 5, 40);
        const segX = 72;
        const segY = 14;
        const mGeo = new THREE.PlaneGeometry(rl.w, 22, segX, segY);
        const mPos = mGeo.attributes.position;
        const mCol = new Float32Array(mPos.count * 3);

        for (let i = 0; i < mPos.count; i++) {
          const vx = mPos.getX(i);
          const vyNorm = (mPos.getY(i) + 11) / 22; // 0 bottom -> 1 ridge crest
          const u = (vx + rl.w * 0.5) / rl.w;

          // Sharp watershed ridge noise: 1 - |2*n - 1|
          const r1 = 1 - Math.abs(nRidge1(u * 3.2, 0.35) * 2 - 1);
          const r2 = 1 - Math.abs(nRidge2(u * 7.5, 0.62) * 2 - 1);
          const notch = 1 - 0.62 * Math.exp(-Math.pow((vx - rl.valleyX) / rl.valleyW, 2));
          const crestY = (rl.baseH + (r1 * 0.68 + r2 * 0.32) * rl.amp) * notch;

          const worldY = -0.8 + vyNorm * (crestY + 0.8);
          const gullyZ = (nRidge2(u * 6.0, vyNorm * 2.0) - 0.5) * 4.2 * (1 - vyNorm * 0.35);
          mPos.setXYZ(i, vx, worldY, rl.z + gullyZ);

          // Darken lower valley folds and shaded east slopes
          const slopeShade = rl.darkL + vyNorm * (1 - rl.darkL) + (r2 - 0.5) * 0.12;
          mCol[i * 3] = slopeShade;
          mCol[i * 3 + 1] = slopeShade;
          mCol[i * 3 + 2] = slopeShade * 1.03;
        }
        mGeo.setAttribute('color', new THREE.Float32BufferAttribute(mCol, 3));
        mGeo.computeVertexNormals();
        const mMesh = new THREE.Mesh(mGeo, rl.mat);
        this.gorgeGroup.add(mMesh);
      });
    }

    _buildBowlingLane() {
      const TX = global.SPBTextures;
      this.laneGroup = new THREE.Group();
      this.scene.add(this.laneGroup);

      // 1. Main beveled cut-stone bridge bowling lane (z: +3.85 to -10.70, width: 3.10m, normalized UV: 3.10 x 4.85m = 3 periods = 18 courses!)
      const laneLen = 14.55;
      const laneCenterZ = -3.42;
      const laneGeo = createBeveledSlabGeometry(3.10, laneLen, 0.34, 0.22, 0.06, 3.10, 4.85);

      // 3-zone distance color progression baked into lane vertex colors:
      // Foreground launch (+3.85..+1.5): dry sun-warmed stone
      // Mid span (+1.5..-5.0): river-mist damp stone
      // Far pin-deck stage (-5.2..-10.7): dark wet slate (L ~ 0.24..0.34) for strong pin contrast!
      const lPos = laneGeo.attributes.position;
      const lCols = new Float32Array(lPos.count * 3);
      const cZoneNear = new THREE.Color(1.05, 1.02, 0.97);
      const cZoneMid = new THREE.Color(0.86, 0.90, 0.93);
      const cZonePinDeck = new THREE.Color(0.46, 0.51, 0.58);
      const tmp = new THREE.Color();

      for (let i = 0; i < lPos.count; i++) {
        const vy = lPos.getY(i);
        const wz = lPos.getZ(i) + laneCenterZ;
        if (wz > 1.5) {
          tmp.copy(cZoneNear);
        } else if (wz > -4.8) {
          const t = (1.5 - wz) / 6.3;
          tmp.copy(cZoneNear).lerp(cZoneMid, t);
        } else {
          const t = Math.min(1, (-4.8 - wz) / 1.1);
          tmp.copy(cZoneMid).lerp(cZonePinDeck, t);
        }
        // Darken side & underside faces of the bridge deck slab
        if (vy < 0.18) {
          tmp.multiplyScalar(0.58);
        }
        lCols[i * 3] = tmp.r;
        lCols[i * 3 + 1] = tmp.g;
        lCols[i * 3 + 2] = tmp.b;
      }
      laneGeo.setAttribute('color', new THREE.Float32BufferAttribute(lCols, 3));

      const laneMesh = new THREE.Mesh(laneGeo, this.mats.slateLane);
      laneMesh.position.set(0, -0.02, laneCenterZ);
      laneMesh.receiveShadow = true;
      laneMesh.castShadow = true;
      this.laneGroup.add(laneMesh);

      // 2. Pin-Deck Timber Frame Stage Borders (z = -5.2 to -10.45, low 2.2cm flush inlay)
      const sideFrameGeo = createBeveledSlabGeometry(0.09, 5.25, 0.032, 0.02, 0.01, 0.3, 2.5);
      [-1.41, 1.41].forEach((fx) => {
        const rail = new THREE.Mesh(sideFrameGeo, this.mats.bowlOak);
        rail.position.set(fx, LANE_Y - 0.008, -7.82);
        rail.receiveShadow = true;
        this.laneGroup.add(rail);
      });
      const crossFrameGeo = createBeveledSlabGeometry(2.90, 0.10, 0.028, 0.02, 0.008, 2.9, 0.3);
      const frontDivider = new THREE.Mesh(crossFrameGeo, this.mats.bowlOak);
      frontDivider.position.set(0, LANE_Y - 0.010, -5.22);
      frontDivider.receiveShadow = true;
      this.laneGroup.add(frontDivider);

      // 3. 12 Basalt Curb Blocks along left & right bridge edges (6 per side, 2.4m perspective ruler!)
      const curbBlockGeo = createBeveledSlabGeometry(0.11, 2.26, 0.055, 0.025, 0.014, 0.4, 1.2);
      for (let k = 0; k < 6; k++) {
        const cz = 2.52 - k * 2.40; // +2.52, +0.12, -2.28, -4.68, -7.08, -9.48
        [-1.50, 1.50].forEach((cx) => {
          const curb = new THREE.Mesh(curbBlockGeo, this.mats.basaltMasonry);
          curb.position.set(cx, LANE_Y - 0.01, cz);
          curb.castShadow = true;
          curb.receiveShadow = true;
          this.laneGroup.add(curb);
        });
      }

      // 4. Longitudinal Arch Spandrel Beams & 10 Tapered Masonry Bridge Piers (5 pairs penetrating water to riverbed)
      const pierCapGeo = createBeveledSlabGeometry(0.44, 0.50, 0.14, 0.05, 0.02, 0.6, 0.6);
      const pierShaftPts = [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.28, 0.0),
        new THREE.Vector2(0.25, 0.30),
        new THREE.Vector2(0.22, 0.58),
        new THREE.Vector2(0.001, 0.60)
      ];
      // 4-sided tapered chamfered masonry pier shaft (8 radial segs rotated 22.5 deg for dressed ashlar pillar)
      const pierShaftGeo = new THREE.LatheGeometry(pierShaftPts, 8);
      pierShaftGeo.rotateY(Math.PI / 8);

      const archBeamGeo = createBeveledSlabGeometry(0.22, 3.12, 0.22, 0.04, 0.025, 0.5, 1.6);

      for (let p = 0; p < PIER_Z_STATIONS.length; p++) {
        const pz = PIER_Z_STATIONS[p];
        [-1.24, 1.24].forEach((px) => {
          const pierGroup = new THREE.Group();
          pierGroup.position.set(px, -0.58, pz);

          const shaft = new THREE.Mesh(pierShaftGeo, this.mats.basaltMasonry);
          shaft.scale.set(0.95, 1.0, 1.12);
          shaft.castShadow = true;
          shaft.receiveShadow = true;
          pierGroup.add(shaft);

          const cap = new THREE.Mesh(pierCapGeo, this.mats.basaltMasonry);
          cap.position.y = 0.50;
          cap.castShadow = true;
          cap.receiveShadow = true;
          pierGroup.add(cap);

          // Mossy bollard cap outside gutter threshold (|x| = 1.61 > 1.55) marking pier station
          const bollard = new THREE.Mesh(
            createSculptedRockGeometry(0.095, 1, 7300 + p, 0.72, 0.8),
            this.mats.basaltMasonry
          );
          bollard.position.set(px < 0 ? -0.37 : 0.37, 0.88, 0);
          bollard.castShadow = true;
          pierGroup.add(bollard);

          // Submerged wet-darkened collar ring right at waterline
          this._addAOContactShadow(pierGroup, 0.42, 0.48, 0.525, 0.88);
          this.laneGroup.add(pierGroup);
        });

        // Stone arch spandrel girders connecting adjacent piers beneath the slab
        if (p < PIER_Z_STATIONS.length - 1) {
          const midZ = (pz + PIER_Z_STATIONS[p + 1]) * 0.5;
          [-1.24, 1.24].forEach((px) => {
            const beam = new THREE.Mesh(archBeamGeo, this.mats.basaltMasonry);
            beam.position.set(px, -0.18, midZ);
            beam.castShadow = true;
            beam.receiveShadow = true;
            this.laneGroup.add(beam);
          });
        }
      }

      // 5. Deep Under-Bridge Shadow Plane on water surface (L ~ 0.10..0.15 beneath bridge deck)
      const underBridgeShadow = this._addAOContactShadow(this.laneGroup, 1.78, 7.35, -0.052, 0.84);
      underBridgeShadow.position.z = -3.42;

      // 6. Carved stone launch threshold sill (z = 3.72) with 3 inlaid jade chevron pebbles
      const sillGeo = createBeveledSlabGeometry(3.16, 0.40, 0.065, 0.10, 0.022, 3.16, 0.5);
      const sillMesh = new THREE.Mesh(sillGeo, this.mats.basaltMasonry);
      sillMesh.position.set(0, LANE_Y - 0.022, 3.72);
      sillMesh.receiveShadow = true;
      this.laneGroup.add(sillMesh);

      [-0.75, 0.0, 0.75].forEach((cx) => {
        const chev = new THREE.Mesh(
          createSculptedRockGeometry(0.085, 2, 7400 + Math.round(cx * 10), 0.36, 0.35),
          this.mats.progressWetJade
        );
        chev.scale.set(0.9, 1.0, 1.45);
        chev.position.set(cx, LANE_Y + 0.042, 3.70);
        this.laneGroup.add(chev);
      });

      // 7. Waterside Dark Timber & Rope Pin-Deck Backstop (z = -10.15, height 1.55m, dark L = 0.16..0.24)
      // Creates dramatic dark silhouette contrast directly behind the bright turned wooden pins!
      this.backstopGroup = new THREE.Group();
      this.backstopGroup.position.set(0, LANE_Y, -10.16);
      this.laneGroup.add(this.backstopGroup);

      const bsPostPts = [
        new THREE.Vector2(0.001, -0.35),
        new THREE.Vector2(0.15, -0.35),
        new THREE.Vector2(0.135, 0.45),
        new THREE.Vector2(0.115, 1.35),
        new THREE.Vector2(0.13, 1.52),
        new THREE.Vector2(0.08, 1.60),
        new THREE.Vector2(0.001, 1.62)
      ];
      const bsPostGeo = new THREE.LatheGeometry(bsPostPts, 24);

      [-1.64, 1.64].forEach((px) => {
        const post = new THREE.Mesh(bsPostGeo, this.mats.pedestalBark);
        post.position.set(px, 0, 0);
        post.castShadow = true;
        post.receiveShadow = true;
        this.backstopGroup.add(post);

        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.024, 12, 28), this.mats.bronzeBand);
        collar.rotation.x = Math.PI * 0.5;
        collar.position.set(px, 1.36, 0);
        this.backstopGroup.add(collar);
      });

      // 4 dark charred-cedar cross planks + woven vertical rope bindings forming the dark pin backdrop curtain
      const beamHeights = [0.22, 0.54, 0.86, 1.18];
      const bsBeamGeo = createBeveledSlabGeometry(3.38, 0.11, 0.24, 0.03, 0.015, 3.4, 0.4);
      beamHeights.forEach((by, bi) => {
        const beam = new THREE.Mesh(bsBeamGeo, this.mats.charredBackstop);
        beam.position.set(0, by, -0.02 - (bi % 2) * 0.02);
        beam.rotation.x = 0.06;
        beam.castShadow = true;
        beam.receiveShadow = true;
        this.backstopGroup.add(beam);
      });

      // Vertical dark hemp rope lashings across the backstop screen
      const ropeMat = this.mats.linenPad.clone();
      ropeMat.color.setHex(TX.oklchHex(0.28, 0.05, 72));
      for (let r = -5; r <= 5; r++) {
        const rx = r * 0.27;
        const ropeGeo = createTaperedBranchGeometry([
          new THREE.Vector3(rx, 0.16, 0.04),
          new THREE.Vector3(rx + 0.015, 0.78, 0.05),
          new THREE.Vector3(rx, 1.28, 0.04)
        ], 0.020, 0.018, 8, 6, 0.18);
        const rope = new THREE.Mesh(ropeGeo, ropeMat);
        rope.castShadow = true;
        this.backstopGroup.add(rope);
      }
    }

    _buildWorkbenchAndTools() {
      // Solid 0.22m-thick live-edge aged timber craftsman workbench (7.2m x 2.8m, top at y = 0.22m)
      this.workbenchGroup = new THREE.Group();
      this.workbenchGroup.position.set(-0.15, 0.0, 5.38);
      this.scene.add(this.workbenchGroup);

      // Deep ground shadow beneath entire raised timber bench
      this._addAOContactShadow(this.workbenchGroup, 3.85, 1.62, 0.012, 0.94);

      const benchW = 7.20;
      const benchD = 2.80;
      const benchT = 0.22;
      const benchGeo = createBeveledSlabGeometry(benchW, benchD, benchT, 0.22, 0.042, benchW, benchD);

      // Sculpt natural live-edge wavy timber contours along front & back bark edges while keeping y=0.22 top flat
      const bPos = benchGeo.attributes.position;
      for (let i = 0; i < bPos.count; i++) {
        const vx = bPos.getX(i);
        const vy = bPos.getY(i);
        const vz = bPos.getZ(i);
        if (Math.abs(vz) > benchD * 0.42) {
          const signZ = vz >= 0 ? 1 : -1;
          const liveWave = Math.sin(vx * 1.45 + signZ) * 0.075 + Math.cos(vx * 3.2) * 0.035;
          const barkSlope = vy < benchT * 0.7 ? -0.04 : 0.02;
          bPos.setZ(i, vz + signZ * (liveWave + barkSlope));
        }
      }
      benchGeo.computeVertexNormals();

      this.deckMesh = new THREE.Mesh(benchGeo, this.mats.workbenchPlank);
      this.deckMesh.position.set(0, 0.0, 0);
      this.deckMesh.receiveShadow = true;
      this.deckMesh.castShadow = true;
      this.workbenchGroup.add(this.deckMesh);

      // Live-edge bark strips along front & rear edges of the thick slab
      [-1, 1].forEach((sz) => {
        const barkPts = [];
        for (let s = 0; s <= 12; s++) {
          const t = s / 12;
          const bx = -benchW * 0.48 + t * benchW * 0.96;
          const wave = Math.sin(bx * 1.45 + sz) * 0.075 + Math.cos(bx * 3.2) * 0.035;
          barkPts.push(new THREE.Vector3(bx, 0.105, sz * (benchD * 0.49 + wave)));
        }
        const barkStripGeo = createTaperedBranchGeometry(barkPts, 0.075, 0.072, 24, 7, 0.18);
        const barkStrip = new THREE.Mesh(barkStripGeo, this.mats.pedestalBark);
        barkStrip.scale.set(1, 1.35, 0.7);
        barkStrip.castShadow = true;
        this.workbenchGroup.add(barkStrip);
      });

      // 4 heavy sculpted river-boulder footings supporting the craftsman bench
      const legRockGeo = createSculptedRockGeometry(0.42, 2, 7601, 0.72, 0.92);
      [
        { x: -2.55, z: -0.88 },
        { x: 2.55, z: -0.88 },
        { x: -2.55, z: 0.88 },
        { x: 2.55, z: 0.88 }
      ].forEach((lp, idx) => {
        const leg = new THREE.Mesh(legRockGeo, this.mats.basaltMasonry);
        leg.position.set(lp.x, -0.14, lp.z);
        leg.rotation.y = idx * 1.4;
        leg.scale.set(1.2, 0.9, 1.1);
        leg.castShadow = true;
        leg.receiveShadow = true;
        this.workbenchGroup.add(leg);
      });

      // ======================================================================
      // Right-Side Lapidary Toolset & Mirror-Gloss Finished Reference Stones
      // (Pure visual props outside interactive raycast targets!)
      // ======================================================================
      this.toolsGroup = new THREE.Group();
      this.toolsGroup.position.set(0, 0.22, 0);
      this.scene.add(this.toolsGroup);

      // A. Mirror-Polished Showcase Reference Stand (x = +1.72, z = 5.18)
      const standGroup = new THREE.Group();
      standGroup.position.set(1.72, 0.0, 5.18);
      this.toolsGroup.add(standGroup);
      this._addAOContactShadow(standGroup, 0.56, 0.44, 0.008, 0.92);

      const standTopGeo = createBeveledSlabGeometry(0.86, 0.58, 0.06, 0.16, 0.018, 0.86, 0.58);
      const standTop = new THREE.Mesh(standTopGeo, this.mats.charredBackstop);
      standTop.position.y = 0.08;
      standTop.castShadow = true;
      standTop.receiveShadow = true;
      standGroup.add(standTop);

      // 3 carved cabriole legs under showcase stand
      for (let l = 0; l < 3; l++) {
        const ang = (l / 3) * Math.PI * 2 + 0.5;
        const legG = createTaperedBranchGeometry([
          new THREE.Vector3(Math.cos(ang) * 0.28, 0.0, Math.sin(ang) * 0.20),
          new THREE.Vector3(Math.cos(ang) * 0.32, 0.05, Math.sin(ang) * 0.23),
          new THREE.Vector3(Math.cos(ang) * 0.24, 0.09, Math.sin(ang) * 0.18)
        ], 0.042, 0.032, 5, 6, 0.04);
        const legM = new THREE.Mesh(legG, this.mats.charredBackstop);
        legM.castShadow = true;
        standGroup.add(legM);
      }

      // 2 Mirror-Polished Finished Masterpiece Reference Stones (glossy Jasper + glossy Jade)
      [
        { x: -0.20, z: -0.02, r: 0.235, mat: this.mats.showcaseJasper },
        { x: 0.22, z: 0.04, r: 0.195, mat: this.mats.showcaseJade }
      ].forEach((ms) => {
        const ringPad = new THREE.Mesh(new THREE.TorusGeometry(ms.r * 0.58, 0.026, 12, 28), this.mats.linenPad);
        ringPad.rotation.x = Math.PI * 0.5;
        ringPad.position.set(ms.x, 0.148, ms.z);
        standGroup.add(ringPad);

        const sh = this._addAOContactShadow(standGroup, ms.r * 1.05, ms.r * 1.05, 0.143, 0.90);
        sh.position.x = ms.x;
        sh.position.z = ms.z;

        const gem = new THREE.Mesh(new THREE.SphereGeometry(ms.r, 48, 40), ms.mat);
        gem.position.set(ms.x, 0.145 + ms.r * 0.92, ms.z);
        gem.castShadow = true;
        gem.receiveShadow = true;
        standGroup.add(gem);
      });

      // B. Two-Stage Lapidary Whetstones (Arato coarse & Awasedo fine with red slurry, x = +2.34, z = 5.50)
      const whetGroup = new THREE.Group();
      whetGroup.position.set(2.34, 0.0, 5.50);
      whetGroup.rotation.y = -0.26;
      this.toolsGroup.add(whetGroup);
      this._addAOContactShadow(whetGroup, 0.48, 0.56, 0.008, 0.92);

      const daiGeo = createBeveledSlabGeometry(0.68, 0.86, 0.07, 0.08, 0.018, 0.68, 0.86);
      const dai = new THREE.Mesh(daiGeo, this.mats.bowlOak);
      dai.castShadow = true;
      dai.receiveShadow = true;
      whetGroup.add(dai);

      // Coarse blue-grey sandstone whetstone
      const coarseGeo = createBeveledSlabGeometry(0.26, 0.66, 0.11, 0.025, 0.012, 0.26, 0.66);
      const coarseStone = new THREE.Mesh(coarseGeo, this.mats.whetstoneCoarse);
      coarseStone.position.set(-0.15, 0.065, 0.0);
      coarseStone.castShadow = true;
      coarseStone.receiveShadow = true;
      whetGroup.add(coarseStone);

      // Angled finishing ochre whetstone with red jasper polishing slurry streaks
      const fineGeo = createBeveledSlabGeometry(0.24, 0.62, 0.085, 0.022, 0.010, 0.24, 0.62);
      const fineStone = new THREE.Mesh(fineGeo, this.mats.whetstoneFine);
      fineStone.position.set(0.15, 0.09, -0.02);
      fineStone.rotation.z = 0.14;
      fineStone.rotation.x = -0.06;
      fineStone.castShadow = true;
      fineStone.receiveShadow = true;
      whetGroup.add(fineStone);

      // C. Glazed Ceramic Water Jar + Bamboo Hishaku Ladle (x = +2.16, z = 4.78)
      const potGroup = new THREE.Group();
      potGroup.position.set(2.16, 0.0, 4.78);
      this.toolsGroup.add(potGroup);
      this._addAOContactShadow(potGroup, 0.42, 0.42, 0.008, 0.94);

      const potPts = [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.21, 0.0),
        new THREE.Vector2(0.30, 0.13),
        new THREE.Vector2(0.31, 0.25),
        new THREE.Vector2(0.24, 0.34),
        new THREE.Vector2(0.26, 0.38),
        new THREE.Vector2(0.22, 0.385),
        new THREE.Vector2(0.20, 0.31),
        new THREE.Vector2(0.001, 0.30)
      ];
      const potGeo = new THREE.LatheGeometry(potPts, 36);
      const potMesh = new THREE.Mesh(potGeo, this.mats.ceramicPot);
      potMesh.castShadow = true;
      potMesh.receiveShadow = true;
      potGroup.add(potMesh);

      // Clear water surface disc inside ceramic jar
      const jarWaterGeo = new THREE.CircleGeometry(0.215, 28);
      jarWaterGeo.rotateX(-Math.PI * 0.5);
      const jarWater = new THREE.Mesh(jarWaterGeo, this.mats.progressWetJade);
      jarWater.position.y = 0.325;
      potGroup.add(jarWater);

      // Bamboo Hishaku Ladle resting diagonally across jar rim
      const ladleGroup = new THREE.Group();
      ladleGroup.position.set(0.04, 0.395, 0.02);
      ladleGroup.rotation.y = 0.55;
      potGroup.add(ladleGroup);

      const cupPts = [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.072, 0.004),
        new THREE.Vector2(0.076, 0.095),
        new THREE.Vector2(0.064, 0.098),
        new THREE.Vector2(0.060, 0.015),
        new THREE.Vector2(0.001, 0.015)
      ];
      const ladleCup = new THREE.Mesh(new THREE.LatheGeometry(cupPts, 24), this.mats.bambooTool);
      ladleCup.position.set(-0.08, -0.05, 0);
      ladleCup.rotation.z = 0.22;
      ladleCup.castShadow = true;
      ladleGroup.add(ladleCup);

      const ladleHandleGeo = createTaperedBranchGeometry([
        new THREE.Vector3(-0.04, -0.01, 0),
        new THREE.Vector3(0.16, 0.015, 0),
        new THREE.Vector3(0.42, -0.035, 0)
      ], 0.015, 0.012, 8, 6, 0.03);
      const ladleHandle = new THREE.Mesh(ladleHandleGeo, this.mats.bambooTool);
      ladleHandle.castShadow = true;
      ladleGroup.add(ladleHandle);

      // D. Shuro Palm-Fiber Dust Brush & Crumpled Wet Wiping Cloth (x = +1.58..+1.94, z = 5.66)
      const brushGroup = new THREE.Group();
      brushGroup.position.set(1.56, 0.035, 5.68);
      brushGroup.rotation.y = 0.68;
      this.toolsGroup.add(brushGroup);
      this._addAOContactShadow(brushGroup, 0.22, 0.14, -0.025, 0.88);

      const bHandleGeo = createTaperedBranchGeometry([
        new THREE.Vector3(-0.18, 0.02, 0),
        new THREE.Vector3(-0.02, 0.026, 0)
      ], 0.028, 0.034, 5, 8, 0.05);
      const bHandle = new THREE.Mesh(bHandleGeo, this.mats.bambooTool);
      bHandle.castShadow = true;
      brushGroup.add(bHandle);

      const bCollar = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.009, 10, 20), this.mats.bronzeBand);
      bCollar.rotation.y = Math.PI * 0.5;
      bCollar.position.set(-0.02, 0.026, 0);
      brushGroup.add(bCollar);

      const bristlePts = [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.033, 0.01),
        new THREE.Vector2(0.058, 0.12),
        new THREE.Vector2(0.064, 0.18),
        new THREE.Vector2(0.001, 0.185)
      ];
      const bristleGeo = new THREE.LatheGeometry(bristlePts, 18);
      bristleGeo.rotateZ(-Math.PI * 0.5);
      bristleGeo.scale(1.0, 0.55, 1.35);
      const bristleMesh = new THREE.Mesh(bristleGeo, this.mats.pedestalBark);
      bristleMesh.position.set(-0.02, 0.026, 0);
      bristleMesh.castShadow = true;
      brushGroup.add(bristleMesh);

      // Crumpled folded wet hand-cloth (vertex-displaced folded fabric)
      const clothGeo = new THREE.PlaneGeometry(0.44, 0.34, 18, 14);
      clothGeo.rotateX(-Math.PI * 0.5);
      const clPos = clothGeo.attributes.position;
      for (let i = 0; i < clPos.count; i++) {
        const cx = clPos.getX(i);
        const cz = clPos.getZ(i);
        const edge = Math.max(0, 1 - Math.max(Math.abs(cx) / 0.22, Math.abs(cz) / 0.17));
        const fold = (Math.sin(cx * 22 + cz * 8) * 0.016 + Math.cos(cz * 18) * 0.012) * (0.35 + edge * 0.65);
        clPos.setY(i, 0.018 + edge * 0.026 + fold);
      }
      clothGeo.computeVertexNormals();
      const wetCloth = new THREE.Mesh(clothGeo, this.mats.linenPad);
      wetCloth.position.set(1.92, 0.0, 5.66);
      wetCloth.rotation.y = -0.35;
      wetCloth.castShadow = true;
      wetCloth.receiveShadow = true;
      this.toolsGroup.add(wetCloth);
    }

    _buildPolishingStation() {
      this.stationGroup = new THREE.Group();
      this.stationGroup.position.set(PEDESTAL_POS.x, 0.22, PEDESTAL_POS.z);
      this.scene.add(this.stationGroup);

      const { bowlGeo, pedestalGeo, padGeo } = createPolishingStationGeometries();

      // Deep grounded AO shadow under wooden powder bowl
      this._addAOContactShadow(this.stationGroup, 1.54, 1.54, 0.008, 0.95);

      this.powderBowlMesh = new THREE.Mesh(bowlGeo, this.mats.bowlOak);
      this.powderBowlMesh.castShadow = true;
      this.powderBowlMesh.receiveShadow = true;
      this.stationGroup.add(this.powderBowlMesh);

      this.pedestalMesh = new THREE.Mesh(pedestalGeo, this.mats.pedestalBark);
      this.pedestalMesh.castShadow = true;
      this.pedestalMesh.receiveShadow = true;
      this.stationGroup.add(this.pedestalMesh);

      // Pleated stitched linen polishing bolster cushion
      const padMesh = new THREE.Mesh(padGeo, this.mats.linenPad);
      padMesh.receiveShadow = true;
      padMesh.castShadow = true;
      this.stationGroup.add(padMesh);

      // Forged bronze collar band with 8 domed bronze rivets!
      const ringGeo = new THREE.TorusGeometry(0.558, 0.034, 18, 48);
      ringGeo.rotateX(Math.PI * 0.5);
      const ringMesh = new THREE.Mesh(ringGeo, this.mats.bronzeBand);
      ringMesh.position.y = 0.705;
      ringMesh.castShadow = true;
      this.stationGroup.add(ringMesh);

      const rivetGeo = new THREE.SphereGeometry(0.022, 12, 10);
      for (let rv = 0; rv < 8; rv++) {
        const ang = (rv / 8) * Math.PI * 2;
        const rivet = new THREE.Mesh(rivetGeo, this.mats.bronzeBand);
        rivet.position.set(Math.cos(ang) * 0.585, 0.705, Math.sin(ang) * 0.585);
        rivet.castShadow = true;
        this.stationGroup.add(rivet);
      }

      // Contact shadow directly under the active stone on the linen cushion
      this.activeStoneShadow = this._addAOContactShadow(this.stationGroup, 0.54, 0.54, 0.806, 0.90);

      // Multi-strata rising 3D stone powder mound inside the bowl — pre-seeded with initial powder ring!
      this.powderMoundGeo = createPowderMoundGeometry(this.moundRadialSegs, this.moundAngularSegs, 1.20);
      const stride = this.moundAngularSegs + 1;
      const mPos = this.powderMoundGeo.attributes.position;
      for (let r = 1; r < this.moundRadialSegs; r++) {
        const rn = r / this.moundRadialSegs;
        const ringEnv = Math.sin(rn * Math.PI);
        for (let a = 0; a <= this.moundAngularSegs; a++) {
          const ang = (a / this.moundAngularSegs) * Math.PI * 2;
          const idx = r * stride + a;
          // Initial 0.03..0.06m residual multi-color stone powder traces from prior work
          const h0 = ringEnv * (0.034 + 0.022 * Math.sin(ang * 3 + 0.7) * Math.cos(ang * 2));
          this.moundHeights[idx] = Math.max(0.008, h0);
          mPos.setY(idx, 0.02 + this.moundHeights[idx]);
        }
      }
      mPos.needsUpdate = true;
      this.powderMoundGeo.computeVertexNormals();

      // Paint initial 3-mineral residual powder rings onto mound texture
      if (this.matLib.texSets.powderStrata && this.matLib.texSets.powderStrata.addPowderRing) {
        this.matLib.texSets.powderStrata.addPowderRing(0xc95432, 0.86);
        this.matLib.texSets.powderStrata.addPowderRing(0x567f9c, 0.66);
        this.matLib.texSets.powderStrata.addPowderRing(0xdca43c, 0.48);
      }

      this.powderMoundMesh = new THREE.Mesh(this.powderMoundGeo, this.mats.powderMound);
      this.powderMoundMesh.position.y = 0.095;
      this.powderMoundMesh.receiveShadow = true;
      this.powderMoundMesh.castShadow = true;
      this.stationGroup.add(this.powderMoundMesh);

      // InstancedMesh for 1,800 colorful falling & settled stone powder grains
      const grainGeo = createSculptedRockGeometry(0.030, 1, 7701, 0.68, 0.65);
      this.powderParticlesMesh = new THREE.InstancedMesh(
        grainGeo,
        this.mats.powderParticlesInst,
        POWDER_PARTICLE_CAPACITY
      );
      this.powderParticlesMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.powderParticlesMesh.castShadow = false;
      this.powderParticlesMesh.receiveShadow = true;

      const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
      const initCol = new THREE.Color(0xc95432);
      for (let i = 0; i < POWDER_PARTICLE_CAPACITY; i++) {
        this.powderParticlesMesh.setMatrixAt(i, zeroMat);
        this.powderParticlesMesh.setColorAt(i, initCol);
        this.powderParticles.push({
          active: false,
          settled: false,
          x: 0, y: 0, z: 0,
          vx: 0, vy: 0, vz: 0,
          scale: 1,
          hex: 0xc95432
        });
      }

      // Pre-place 45 initial settled stone powder grains (jasper, chert, amber) inside bowl & on workbench
      const seedHexes = [0xc95432, 0x567f9c, 0xdca43c];
      for (let g = 0; g < 45; g++) {
        const p = this.powderParticles[g];
        const ang = (g / 45) * Math.PI * 2 + (this.rng() - 0.5) * 0.25;
        const onBench = g >= 33;
        const rad = onBench ? (1.36 + this.rng() * 0.34) : (0.50 + this.rng() * 0.62);
        p.active = true;
        p.settled = true;
        p.x = PEDESTAL_POS.x + Math.cos(ang) * rad;
        p.z = PEDESTAL_POS.z + Math.sin(ang) * rad;
        p.y = onBench ? 0.232 : (0.355 + this.rng() * 0.025);
        p.scale = 0.72 + this.rng() * 0.70;
        p.hex = seedHexes[g % 3];

        this.dummy.position.set(p.x, p.y, p.z);
        this.dummy.rotation.set(g * 0.7, g * 1.3, 0);
        this.dummy.scale.set(p.scale, p.scale * 0.65, p.scale);
        this.dummy.updateMatrix();
        this.powderParticlesMesh.setMatrixAt(g, this.dummy.matrix);
        this.powderParticlesMesh.setColorAt(g, new THREE.Color(p.hex));
      }
      this.nextPowderSlot = 45;

      this.powderParticlesMesh.instanceMatrix.needsUpdate = true;
      if (this.powderParticlesMesh.instanceColor) {
        this.powderParticlesMesh.instanceColor.needsUpdate = true;
      }
      this.scene.add(this.powderParticlesMesh);
    }

    _buildStoneSelectionTray() {
      this.trayGroup = new THREE.Group();
      this.trayGroup.position.set(TRAY_POS.x, 0.22, TRAY_POS.z);
      this.scene.add(this.trayGroup);

      this._addAOContactShadow(this.trayGroup, 1.38, 1.02, 0.008, 0.94);

      // Carved wooden box tray base + raised joinery rim walls
      const trayBaseGeo = createBeveledSlabGeometry(2.34, 1.56, 0.13, 0.22, 0.035, 2.34, 1.56);
      const trayMesh = new THREE.Mesh(trayBaseGeo, this.mats.bowlOak);
      trayMesh.castShadow = true;
      trayMesh.receiveShadow = true;
      this.trayGroup.add(trayMesh);

      const rimLongGeo = createBeveledSlabGeometry(2.36, 0.12, 0.09, 0.04, 0.02, 2.36, 0.3);
      [-0.72, 0.72].forEach((rz) => {
        const rim = new THREE.Mesh(rimLongGeo, this.mats.bowlOak);
        rim.position.set(0, 0.11, rz);
        rim.castShadow = true;
        rim.receiveShadow = true;
        this.trayGroup.add(rim);
      });
      const rimShortGeo = createBeveledSlabGeometry(0.12, 1.36, 0.09, 0.04, 0.02, 0.3, 1.36);
      [-1.12, 1.12].forEach((rx) => {
        const rim = new THREE.Mesh(rimShortGeo, this.mats.bowlOak);
        rim.position.set(rx, 0.11, 0);
        rim.castShadow = true;
        rim.receiveShadow = true;
        this.trayGroup.add(rim);
      });

      // 3 candidate slots (wider spacing for 0.84-scale rough candidate stones!)
      this.traySlotOffsets = [
        { x: -0.68, y: 0.48, z: -0.08, mineral: 'jasper' },
        { x: 0.0,   y: 0.48, z: 0.14,  mineral: 'chert' },
        { x: 0.68,  y: 0.48, z: -0.08, mineral: 'amber' }
      ];

      // Wrinkled 3D linen cloth liner draped into the 3 carved tray hollows
      const linerGeo = new THREE.PlaneGeometry(2.08, 1.30, 32, 22);
      linerGeo.rotateX(-Math.PI * 0.5);
      const lnPos = linerGeo.attributes.position;
      for (let i = 0; i < lnPos.count; i++) {
        const lx = lnPos.getX(i);
        const lz = lnPos.getZ(i);
        let hollow = 0;
        for (let s = 0; s < this.traySlotOffsets.length; s++) {
          const sl = this.traySlotOffsets[s];
          const d = Math.hypot(lx - sl.x, lz - sl.z);
          if (d < 0.42) {
            hollow -= Math.cos((d / 0.42) * Math.PI * 0.5) * 0.055;
          }
        }
        const wrinkle = Math.sin(lx * 14 + lz * 9) * 0.010 + Math.cos(lx * 7 - lz * 16) * 0.008;
        const rimLift = Math.pow(Math.max(Math.abs(lx) / 1.04, Math.abs(lz) / 0.65), 3) * 0.04;
        lnPos.setY(i, 0.155 + hollow + wrinkle + rimLift);
      }
      linerGeo.computeVertexNormals();
      const clothMesh = new THREE.Mesh(linerGeo, this.mats.linenPad);
      clothMesh.receiveShadow = true;
      clothMesh.castShadow = true;
      this.trayGroup.add(clothMesh);

      this.traySlotOffsets.forEach((slot) => {
        const sh = this._addAOContactShadow(this.trayGroup, 0.41, 0.41, 0.125, 0.90);
        sh.position.x = slot.x;
        sh.position.z = slot.z;
      });
    }

    _buildPinCollectionPen() {
      const TX = global.SPBTextures;
      this.penGroup = new THREE.Group();
      this.penGroup.position.set(PIN_PEN_POS.x, PIN_PEN_POS.y, PIN_PEN_POS.z);
      this.scene.add(this.penGroup);

      this._addAOContactShadow(this.penGroup, 1.98, 1.98, 0.02, 0.92);

      // Sculpted stone floor plinth inside pen (using normalized bevel slab / sculpted stone)
      const floorGeo = createBeveledSlabGeometry(3.22, 3.22, 0.16, 1.48, 0.04, 3.2, 3.2);
      const floorMesh = new THREE.Mesh(floorGeo, this.mats.basaltMasonry);
      floorMesh.position.y = -0.02;
      floorMesh.receiveShadow = true;
      this.penGroup.add(floorMesh);

      // 10 carved bark log posts + 2 forged bronze hoop rings
      const postPts = [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.115, 0.0),
        new THREE.Vector2(0.10, 0.56),
        new THREE.Vector2(0.075, 0.65),
        new THREE.Vector2(0.001, 0.68)
      ];
      const postGeo = new THREE.LatheGeometry(postPts, 20);
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const hScale = (Math.cos(ang) < -0.55) ? 0.58 : (0.94 + (i % 3) * 0.06);
        const post = new THREE.Mesh(postGeo, this.mats.pedestalBark);
        post.position.set(Math.cos(ang) * 1.48, 0.10, Math.sin(ang) * 1.48);
        post.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.03;
        post.scale.y = hScale;
        post.castShadow = true;
        post.receiveShadow = true;
        this.penGroup.add(post);
      }

      [0.26, 0.48].forEach((ry) => {
        const hoopGeo = new THREE.TorusGeometry(1.48, 0.032, 16, 48);
        hoopGeo.rotateX(Math.PI * 0.5);
        const hoop = new THREE.Mesh(hoopGeo, this.mats.bronzeBand);
        hoop.position.y = ry;
        hoop.castShadow = true;
        this.penGroup.add(hoop);
      });

      // Invisible generous tap collider sphere for rattling the accumulated pin mountain
      this.penHitCollider = new THREE.Mesh(
        new THREE.SphereGeometry(1.95, 16, 12),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      this.penHitCollider.position.set(PIN_PEN_POS.x, PIN_PEN_POS.y + 0.85, PIN_PEN_POS.z);
      this.scene.add(this.penHitCollider);

      // 3 synchronized InstancedMeshes using dedicated InstancedMesh-only materials + per-pin timber colors!
      this.accBodyMesh = new THREE.InstancedMesh(this.pinGeos.bodyGeo, this.mats.pinBodyInst, ACCUMULATED_PIN_CAPACITY);
      this.accCollarMesh = new THREE.InstancedMesh(this.pinGeos.collarGeo, this.mats.pinCollarInst, ACCUMULATED_PIN_CAPACITY);
      this.accCapMesh = new THREE.InstancedMesh(this.pinGeos.capGeo, this.mats.pinAcornCapInst, ACCUMULATED_PIN_CAPACITY);

      this.pinPileWoodColors = [
        new THREE.Color(TX.oklchHex(0.82, 0.06, 84)),
        new THREE.Color(TX.oklchHex(0.73, 0.10, 74)),
        new THREE.Color(TX.oklchHex(0.67, 0.11, 48)),
        new THREE.Color(TX.oklchHex(0.63, 0.12, 62)),
        new THREE.Color(TX.oklchHex(0.77, 0.08, 80))
      ];
      this.pinPileCollarColors = [
        new THREE.Color(TX.oklchHex(0.52, 0.17, 27)),
        new THREE.Color(TX.oklchHex(0.70, 0.15, 78)),
        new THREE.Color(TX.oklchHex(0.44, 0.10, 212))
      ];
      this.pinPileCapColors = [
        new THREE.Color(0xffffff),
        new THREE.Color(0xcab8a6),
        new THREE.Color(0xe6c3a5)
      ];

      [this.accBodyMesh, this.accCollarMesh, this.accCapMesh].forEach((im) => {
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.castShadow = true;
        im.receiveShadow = true;
        const zero = new THREE.Matrix4().makeScale(0, 0, 0);
        const white = new THREE.Color(0xffffff);
        for (let i = 0; i < ACCUMULATED_PIN_CAPACITY; i++) {
          im.setMatrixAt(i, zero);
          im.setColorAt(i, white);
        }
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        this.scene.add(im);
      });
    }

    _buildProgressRail() {
      // 9 river stone markers on 3 sculpted mossy stone cairn pedestals along left stream bank
      // (Replaces the plain 8.2m CylinderGeometry log completely!)
      const railGroup = new THREE.Group();
      railGroup.position.set(-2.06, 0.04, -2.0);
      this.scene.add(railGroup);

      const cairnBaseGeo = createSculptedRockGeometry(0.48, 2, 7801, 0.42, 0.85);
      for (let sg = 0; sg < 3; sg++) {
        const zGroupCenter = 3.3 - (sg * 2.75 + 0.68);
        const plinth = new THREE.Mesh(cairnBaseGeo, this.mats.basaltMasonry);
        plinth.position.set(0, 0.06, zGroupCenter);
        plinth.scale.set(0.75, 0.95, 2.35);
        plinth.castShadow = true;
        plinth.receiveShadow = true;
        railGroup.add(plinth);
        this._addAOContactShadow(railGroup, 0.44, 1.15, -0.06, 0.80).position.z = zGroupCenter;
      }

      for (let i = 0; i < PROGRESS_STONE_COUNT; i++) {
        const stageGroup = Math.floor(i / 3);
        const inStage = i % 3;
        const zLocal = 3.3 - (stageGroup * 2.75 + inStage * 0.68);

        // Bronze ring socket cradling each progress stone
        const cup = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.018, 10, 24), this.mats.bronzeBand);
        cup.rotation.x = Math.PI * 0.5;
        cup.position.set(0, 0.24, zLocal);
        railGroup.add(cup);

        const markerGeo = createSculptedRockGeometry(0.155, 2, 7820 + i * 13, 0.72, 0.42);
        const m = new THREE.Mesh(markerGeo, this.mats.progressDry);
        m.position.set(0, 0.30, zLocal);
        m.rotation.y = i * 1.1;
        m.castShadow = true;
        m.receiveShadow = true;
        railGroup.add(m);
        this.progressMarkers.push(m);
      }
    }

    _buildCritters() {
      // ======================================================================
      // 1. Left Bank Anatomical Wet-Skinned Frog in Sheltered Lily-Pad Cove
      //    (15 sculpted organic parts + flat mossy slabs + 3 notched lily pads + lotus blossom)
      // ======================================================================
      this.frogBasePos = { x: -3.05, y: 0.20, z: -3.20 };
      const coveGroup = new THREE.Group();
      coveGroup.position.set(this.frogBasePos.x, 0.0, this.frogBasePos.z);
      this.scene.add(coveGroup);

      // 3 overlapping flat mossy shoreline slate boulders emerging from left gravel bar
      const slabGeo1 = createSculptedRockGeometry(0.72, 2, 8101, 0.34, 0.78);
      const slabGeo2 = createSculptedRockGeometry(0.48, 2, 8102, 0.38, 0.82);
      const mainSlab = new THREE.Mesh(slabGeo1, this.mats.basaltMasonry);
      mainSlab.position.set(0, -0.02, 0);
      mainSlab.scale.set(1.15, 1.0, 1.05);
      mainSlab.receiveShadow = true;
      mainSlab.castShadow = true;
      coveGroup.add(mainSlab);

      const stepSlab = new THREE.Mesh(slabGeo2, this.mats.bumperRock);
      stepSlab.position.set(-0.58, 0.02, 0.32);
      stepSlab.rotation.y = 0.8;
      stepSlab.receiveShadow = true;
      stepSlab.castShadow = true;
      coveGroup.add(stepSlab);

      // 3 notched floating water-lily pads + 1 multi-petal white water lily flower on the cove water
      const lilySpecs = [
        { x: 0.68, z: 0.46, r: 0.30, rot: 0.4, hasFlower: true },
        { x: 0.44, z: -0.58, r: 0.24, rot: 2.1, hasFlower: false },
        { x: -0.25, z: 0.74, r: 0.22, rot: -1.1, hasFlower: false }
      ];
      lilySpecs.forEach((ls) => {
        // Cleft lily pad sector (thetaLength = 5.85 rad leaving natural V-notch!)
        const padGeo = new THREE.CylinderGeometry(ls.r, ls.r * 0.96, 0.016, 24, 1, false, 0.22, Math.PI * 2 - 0.44);
        const pPos = padGeo.attributes.position;
        for (let i = 0; i < pPos.count; i++) {
          const px = pPos.getX(i);
          const pz = pPos.getZ(i);
          const rad = Math.hypot(px, pz) / ls.r;
          pPos.setY(i, pPos.getY(i) + Math.pow(rad, 3) * 0.014);
        }
        padGeo.computeVertexNormals();
        const pad = new THREE.Mesh(padGeo, this.mats.treeCanopySun);
        pad.position.set(ls.x, -0.045, ls.z);
        pad.rotation.y = ls.rot;
        pad.receiveShadow = true;
        coveGroup.add(pad);

        if (ls.hasFlower) {
          const flowerG = new THREE.Group();
          flowerG.position.set(ls.x + 0.03, -0.03, ls.z - 0.02);
          coveGroup.add(flowerG);
          const petalGeo = createSculptedRockGeometry(0.065, 1, 8115, 0.32, 0.25);
          for (let pt = 0; pt < 8; pt++) {
            const ang = (pt / 8) * Math.PI * 2;
            const petal = new THREE.Mesh(petalGeo, this.mats.frogBelly);
            petal.scale.set(0.65, 0.55, 1.45);
            petal.position.set(Math.cos(ang) * 0.065, 0.028 + (pt % 2) * 0.012, Math.sin(ang) * 0.065);
            petal.rotation.y = -ang + Math.PI * 0.5;
            petal.rotation.x = -0.38 - (pt % 2) * 0.16;
            flowerG.add(petal);
          }
          const stamen = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), this.mats.polishHalo);
          stamen.position.y = 0.038;
          flowerG.add(stamen);
        }
      });

      // Anatomical 15-part Frog Group
      this.frogGroup = new THREE.Group();
      this.frogGroup.position.set(this.frogBasePos.x, this.frogBasePos.y, this.frogBasePos.z);
      this.frogGroup.rotation.y = 0.88;
      this.scene.add(this.frogGroup);
      this._addAOContactShadow(this.frogGroup, 0.38, 0.40, 0.008, 0.90);

      // Sculpted amphibian torso with dorsal spine ridge, hip urostyle & tapering snout
      const torsoGeo = new THREE.SphereGeometry(0.24, 32, 24);
      const ftPos = torsoGeo.attributes.position;
      for (let i = 0; i < ftPos.count; i++) {
        let fx = ftPos.getX(i);
        let fy = ftPos.getY(i);
        let fz = ftPos.getZ(i);
        // Squat posture tilted upward toward front (+Z)
        const spineRidge = fy > 0 ? Math.exp(-Math.abs(fx) * 14) * 0.032 : 0;
        const snoutTaper = fz > 0 ? (1 - fz * 0.95) : 1.08;
        fx *= snoutTaper * 1.06;
        fy = fy * 0.80 + fz * 0.24 + spineRidge;
        fz *= 1.24;
        ftPos.setXYZ(i, fx, fy, fz);
      }
      torsoGeo.computeVertexNormals();
      const fBody = new THREE.Mesh(torsoGeo, this.mats.frogBody);
      fBody.position.set(0, 0.19, -0.02);
      fBody.castShadow = true;
      fBody.receiveShadow = true;
      this.frogGroup.add(fBody);

      // Pale translucent underbelly & pulsing vocal sac (鳴嚢) under lower jaw
      const bellyGeo = createSculptedRockGeometry(0.18, 2, 8121, 0.68, 0.18);
      const fBelly = new THREE.Mesh(bellyGeo, this.mats.frogBelly);
      fBelly.scale.set(0.95, 0.85, 1.15);
      fBelly.position.set(0, 0.15, 0.06);
      this.frogGroup.add(fBelly);

      this.frogVocalSac = new THREE.Mesh(
        createSculptedRockGeometry(0.115, 2, 8122, 0.78, 0.15),
        this.mats.frogBelly
      );
      this.frogVocalSac.position.set(0, 0.21, 0.20);
      this.frogGroup.add(this.frogVocalSac);

      // Brow ridges + golden amphibian eyes + dark horizontal slit pupils (6 parts)
      [-1, 1].forEach((side) => {
        const browGeo = createSculptedRockGeometry(0.088, 2, 8130 + side, 0.75, 0.22);
        const brow = new THREE.Mesh(browGeo, this.mats.frogBody);
        brow.position.set(side * 0.115, 0.36, 0.14);
        brow.castShadow = true;
        this.frogGroup.add(brow);

        const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.066, 18, 14), this.mats.polishHalo);
        eyeball.position.set(side * 0.122, 0.365, 0.165);
        this.frogGroup.add(eyeball);

        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 12), this.mats.birdBeak);
        pupil.scale.set(0.85, 0.48, 0.9);
        pupil.position.set(side * 0.128, 0.368, 0.215);
        this.frogGroup.add(pupil);

        // Folded muscular hind leg: thigh + folded shin + 3-toed webbed foot
        const thighGeo = createTaperedBranchGeometry([
          new THREE.Vector3(side * 0.13, 0.12, -0.14),
          new THREE.Vector3(side * 0.27, 0.19, -0.02),
          new THREE.Vector3(side * 0.25, 0.13, 0.08)
        ], 0.072, 0.056, 7, 8, 0.04);
        const thigh = new THREE.Mesh(thighGeo, this.mats.frogBody);
        thigh.castShadow = true;
        this.frogGroup.add(thigh);

        const shinGeo = createTaperedBranchGeometry([
          new THREE.Vector3(side * 0.25, 0.13, 0.08),
          new THREE.Vector3(side * 0.28, 0.06, -0.10),
          new THREE.Vector3(side * 0.22, 0.025, 0.06)
        ], 0.052, 0.034, 7, 7, 0.04);
        const shin = new THREE.Mesh(shinGeo, this.mats.frogBody);
        shin.castShadow = true;
        this.frogGroup.add(shin);

        const webbedFoot = new THREE.Mesh(
          createSculptedRockGeometry(0.09, 1, 8140 + side, 0.22, 0.55),
          this.mats.frogBody
        );
        webbedFoot.scale.set(0.85, 0.6, 1.35);
        webbedFoot.position.set(side * 0.23, 0.02, 0.13);
        this.frogGroup.add(webbedFoot);

        // Bent forelimb + splayed front hand
        const foreArmGeo = createTaperedBranchGeometry([
          new THREE.Vector3(side * 0.14, 0.17, 0.11),
          new THREE.Vector3(side * 0.19, 0.09, 0.16),
          new THREE.Vector3(side * 0.15, 0.02, 0.22)
        ], 0.040, 0.026, 6, 7, 0.03);
        const foreArm = new THREE.Mesh(foreArmGeo, this.mats.frogBody);
        foreArm.castShadow = true;
        this.frogGroup.add(foreArm);
      });

      // ======================================================================
      // 2. Right Bank Matte-Plumage Kingfisher/Bluebird on Gnarled Rooted Driftwood
      //    (Zero plain CylinderGeometry stump, zero plain ConeGeometry beak!)
      // ======================================================================
      this.birdBasePos = { x: 3.06, y: 0.52, z: -2.55 };

      // Gnarled rooted driftwood branch sweeping out from right bank over the water
      const driftwoodGroup = new THREE.Group();
      this.scene.add(driftwoodGroup);

      const mainDriftGeo = createTaperedBranchGeometry([
        new THREE.Vector3(4.65, -0.08, -2.95),
        new THREE.Vector3(3.95, 0.18, -2.75),
        new THREE.Vector3(3.32, 0.44, -2.60),
        new THREE.Vector3(2.86, 0.53, -2.50),
        new THREE.Vector3(2.58, 0.58, -2.42)
      ], 0.26, 0.058, 16, 10, 0.16);
      const mainDrift = new THREE.Mesh(mainDriftGeo, this.mats.treeBark);
      mainDrift.castShadow = true;
      mainDrift.receiveShadow = true;
      driftwoodGroup.add(mainDrift);

      // 3 gnarled root buttresses anchoring driftwood into shore mud & boulders
      [
        [new THREE.Vector3(4.05, 0.16, -2.75), new THREE.Vector3(3.75, -0.04, -2.35), new THREE.Vector3(3.55, -0.22, -2.18)],
        [new THREE.Vector3(4.15, 0.14, -2.80), new THREE.Vector3(3.85, -0.02, -3.18), new THREE.Vector3(3.62, -0.20, -3.38)],
        [new THREE.Vector3(3.60, 0.32, -2.66), new THREE.Vector3(3.48, 0.04, -2.68), new THREE.Vector3(3.42, -0.22, -2.70)]
      ].forEach((pts) => {
        const rootMesh = new THREE.Mesh(createTaperedBranchGeometry(pts, 0.11, 0.035, 8, 7, 0.15), this.mats.treeBark);
        rootMesh.castShadow = true;
        driftwoodGroup.add(rootMesh);
      });

      // 2 secondary twigs sprouting 6 sculpted willow leaves
      const twigSpecs = [
        [new THREE.Vector3(3.36, 0.43, -2.60), new THREE.Vector3(3.25, 0.62, -2.28), new THREE.Vector3(3.14, 0.74, -2.06)],
        [new THREE.Vector3(2.82, 0.54, -2.49), new THREE.Vector3(2.68, 0.66, -2.68), new THREE.Vector3(2.52, 0.74, -2.82)]
      ];
      const willowLeafGeo = createSculptedRockGeometry(0.08, 1, 8205, 0.18, 0.35);
      twigSpecs.forEach((tPts) => {
        const tw = new THREE.Mesh(createTaperedBranchGeometry(tPts, 0.035, 0.012, 6, 6, 0.08), this.mats.treeBark);
        tw.castShadow = true;
        driftwoodGroup.add(tw);
        for (let lf = 0; lf < 3; lf++) {
          const leaf = new THREE.Mesh(willowLeafGeo, this.mats.treeCanopySun);
          const anchor = tPts[1].clone().lerp(tPts[2], lf * 0.45);
          leaf.position.set(anchor.x + (lf - 1) * 0.05, anchor.y + 0.02, anchor.z + (lf % 2 ? 0.05 : -0.05));
          leaf.scale.set(0.55, 0.4, 1.65);
          leaf.rotation.set(0.3, lf * 1.1, 0.25);
          leaf.castShadow = true;
          driftwoodGroup.add(leaf);
        }
      });

      // Sculpted 14-part Matte-Plumage Bird Group perched atop the driftwood branch
      this.birdGroup = new THREE.Group();
      this.birdGroup.position.set(this.birdBasePos.x, this.birdBasePos.y, this.birdBasePos.z);
      this.birdGroup.rotation.y = -0.98;
      this.scene.add(this.birdGroup);
      this._addAOContactShadow(this.birdGroup, 0.20, 0.20, 0.005, 0.82);

      // Streamlined teardrop bird torso (sculpted vertex modulation)
      const birdTorsoGeo = new THREE.SphereGeometry(0.19, 28, 22);
      const btPos = birdTorsoGeo.attributes.position;
      for (let i = 0; i < btPos.count; i++) {
        let bx = btPos.getX(i);
        let by = btPos.getY(i);
        let bz = btPos.getZ(i);
        // Taper rear (-Z) into tail base, swell warm chest (+Z, -Y)
        const aftTaper = bz < 0 ? Math.max(0.35, 1 + bz * 2.1) : 1.0;
        bx *= 0.88 * aftTaper;
        by = by * 0.96 * aftTaper + bz * 0.16;
        bz *= 1.32;
        btPos.setXYZ(i, bx, by, bz);
      }
      birdTorsoGeo.computeVertexNormals();
      const bBody = new THREE.Mesh(birdTorsoGeo, this.mats.birdBody);
      bBody.position.set(0, 0.21, -0.01);
      bBody.castShadow = true;
      this.birdGroup.add(bBody);

      // Warm orange-rufous downy breast plumage
      const breastGeo = createSculptedRockGeometry(0.145, 2, 8221, 0.88, 0.14);
      const bBreast = new THREE.Mesh(breastGeo, this.mats.birdBreast);
      bBreast.scale.set(0.88, 0.95, 1.08);
      bBreast.position.set(0, 0.185, 0.075);
      this.birdGroup.add(bBreast);

      // Head with subtle ruffled crown crest feathers
      const headGeo = new THREE.SphereGeometry(0.135, 24, 20);
      const bhPos = headGeo.attributes.position;
      for (let i = 0; i < bhPos.count; i++) {
        let hx = bhPos.getX(i);
        let hy = bhPos.getY(i);
        let hz = bhPos.getZ(i);
        const crest = (hy > 0.04 && hz < 0.03) ? Math.exp(-Math.abs(hx) * 18) * 0.038 : 0;
        bhPos.setXYZ(i, hx * 0.92, hy * 0.95 + crest, hz * 1.08 - crest * 0.5);
      }
      headGeo.computeVertexNormals();
      const bHead = new THREE.Mesh(headGeo, this.mats.birdBody);
      bHead.position.set(0, 0.34, 0.11);
      bHead.castShadow = true;
      this.birdGroup.add(bHead);

      // Curved tapering upper & lower mandibles (sculpted curved tube — zero raw ConeGeometry!)
      const upperBillGeo = createTaperedBranchGeometry([
        new THREE.Vector3(0, 0.345, 0.21),
        new THREE.Vector3(0, 0.342, 0.31),
        new THREE.Vector3(0, 0.326, 0.40)
      ], 0.034, 0.004, 6, 7, 0.02);
      const upperBill = new THREE.Mesh(upperBillGeo, this.mats.birdBeak);
      upperBill.scale.set(0.82, 0.72, 1.0);
      upperBill.castShadow = true;
      this.birdGroup.add(upperBill);

      const lowerBillGeo = createTaperedBranchGeometry([
        new THREE.Vector3(0, 0.325, 0.21),
        new THREE.Vector3(0, 0.322, 0.35)
      ], 0.024, 0.004, 5, 6, 0.02);
      const lowerBill = new THREE.Mesh(lowerBillGeo, this.mats.birdBeak);
      lowerBill.scale.set(0.75, 0.65, 1.0);
      this.birdGroup.add(lowerBill);

      // Forked 3-feather tail fan
      for (let tf = -1; tf <= 1; tf++) {
        const tailFGeo = createTaperedBranchGeometry([
          new THREE.Vector3(tf * 0.015, 0.18, -0.18),
          new THREE.Vector3(tf * 0.038, 0.21, -0.32),
          new THREE.Vector3(tf * 0.058, 0.24 + Math.abs(tf) * 0.012, -0.44)
        ], 0.036, 0.016, 6, 6, 0.05);
        tailFGeo.scale(1.15, 0.35, 1.0);
        const tailF = new THREE.Mesh(tailFGeo, this.mats.birdBody);
        tailF.castShadow = true;
        this.birdGroup.add(tailF);
      }

      // Layered airfoil wings with stepped primary feather tips + eyes + white cheek spots + perching legs/claws
      this.birdWings = [];
      [-1, 1].forEach((side) => {
        const wingPivot = new THREE.Group();
        wingPivot.position.set(side * 0.145, 0.25, 0.02);
        this.birdGroup.add(wingPivot);

        for (let pf = 0; pf < 3; pf++) {
          const featherGeo = createTaperedBranchGeometry([
            new THREE.Vector3(0, -pf * 0.022, 0.02 - pf * 0.02),
            new THREE.Vector3(side * 0.045, -0.03 - pf * 0.025, -0.10 - pf * 0.03),
            new THREE.Vector3(side * 0.025, -0.05 - pf * 0.028, -0.24 - pf * 0.035)
          ], 0.048 - pf * 0.008, 0.012, 6, 6, 0.04);
          featherGeo.scale(0.45, 0.85, 1.0);
          const fMesh = new THREE.Mesh(featherGeo, this.mats.birdBody);
          fMesh.castShadow = true;
          wingPivot.add(fMesh);
        }
        this.birdWings.push({ mesh: wingPivot, side });

        // White cheek patch + dark glistening eye
        const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), this.mats.critterEyeBelly);
        cheek.scale.set(0.45, 0.8, 1.15);
        cheek.position.set(side * 0.112, 0.32, 0.125);
        this.birdGroup.add(cheek);

        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 12), this.mats.birdBeak);
        eye.position.set(side * 0.108, 0.355, 0.165);
        this.birdGroup.add(eye);

        // Slender tarsus leg & curved gripping toes wrapping driftwood branch
        const legGeo = createTaperedBranchGeometry([
          new THREE.Vector3(side * 0.06, 0.12, 0.01),
          new THREE.Vector3(side * 0.065, 0.045, 0.03),
          new THREE.Vector3(side * 0.065, 0.005, 0.02)
        ], 0.014, 0.010, 5, 5, 0.02);
        const leg = new THREE.Mesh(legGeo, this.mats.birdBeak);
        this.birdGroup.add(leg);

        const clawGeo = createTaperedBranchGeometry([
          new THREE.Vector3(side * 0.065, -0.01, -0.035),
          new THREE.Vector3(side * 0.065, 0.012, 0.02),
          new THREE.Vector3(side * 0.065, -0.012, 0.065)
        ], 0.009, 0.005, 5, 5, 0.01);
        this.birdGroup.add(new THREE.Mesh(clawGeo, this.mats.birdBeak));
      });
    }

    _buildInstancedScenery() {
      const TX = global.SPBTextures;

      // Helper to keep random shoreline scatter clear of lane deck, workbench, frog & pen interiors
      const isClearForScatter = (x, z, minAbsX) => {
        if (Math.abs(x) < (minAbsX || 1.72) && z < 4.1 && z > -10.8) return false;
        if (z > 3.75 && z < 7.05 && Math.abs(x + 0.15) < 4.0) return false;
        if (Math.hypot(x - PIN_PEN_POS.x, z - PIN_PEN_POS.z) < 1.75) return false;
        if (Math.hypot(x - this.frogBasePos.x, z - this.frogBasePos.z) < 0.72) return false;
        return true;
      };

      // ======================================================================
      // 1. Multi-Tier River Rocks (48 Boulders + 320 Cobbles + 360 Fine Gravel = 728 rocks)
      //    Each tier has its own sculpted polyhedral vertex-displaced geometry!
      // ======================================================================
      const boulderGeo = createSculptedRockGeometry(0.55, 3, 9101, 0.68, 0.95);
      const cobbleGeo = createSculptedRockGeometry(0.18, 2, 9102, 0.54, 0.65);
      const gravelGeo = createSculptedRockGeometry(0.085, 1, 9103, 0.58, 0.80);

      this.riverBouldersMesh = new THREE.InstancedMesh(boulderGeo, this.mats.riverBouldersInst, RIVER_BOULDER_COUNT);
      this.riverCobblesMesh = new THREE.InstancedMesh(cobbleGeo, this.mats.riverCobblesInst, RIVER_COBBLE_COUNT);
      this.riverGravelMesh = new THREE.InstancedMesh(gravelGeo, this.mats.riverGravelInst, RIVER_GRAVEL_COUNT);
      // Alias preserved for external compatibility
      this.riverPebblesMesh = this.riverCobblesMesh;

      [this.riverBouldersMesh, this.riverCobblesMesh, this.riverGravelMesh].forEach((rm) => {
        rm.castShadow = true;
        rm.receiveShadow = true;
      });

      const rockPalette = [
        new THREE.Color(TX.oklchHex(0.52, 0.030, 215)),
        new THREE.Color(TX.oklchHex(0.58, 0.045, 72)),
        new THREE.Color(TX.oklchHex(0.44, 0.035, 200)),
        new THREE.Color(TX.oklchHex(0.64, 0.042, 84)),
        new THREE.Color(TX.oklchHex(0.48, 0.040, 145)),
        new THREE.Color(TX.oklchHex(0.55, 0.052, 46)),
        new THREE.Color(TX.oklchHex(0.38, 0.028, 225))
      ];
      const tmpCol = new THREE.Color();

      // A. 48 Shoreline & Rapids Boulders (clustered along |x| = 3.3..5.9 and upstream gorge)
      const boulderAnchors = [];
      for (let i = 0; i < RIVER_BOULDER_COUNT; i++) {
        let bx, bz;
        if (i % 3 !== 0 && boulderAnchors.length > 0) {
          // Cluster child boulder around a parent boulder
          const parent = boulderAnchors[(this.rng() * boulderAnchors.length) | 0];
          bx = parent.x + (this.rng() - 0.5) * 2.2;
          bz = parent.z + (this.rng() - 0.5) * 2.6;
        } else {
          const side = i % 2 === 0 ? -1 : 1;
          bz = 3.5 - this.rng() * 29.0;
          const upstreamT = bz < -11.0 ? Math.min(1, (-11.0 - bz) / 22.0) : 0;
          const centerShift = -upstreamT * 3.8;
          bx = centerShift + side * (3.35 + this.rng() * 2.45);
        }
        if (!isClearForScatter(bx, bz, 2.3)) {
          bx = (bx >= 0 ? 1 : -1) * (4.2 + this.rng() * 1.6);
        }
        const tInfo = this.getTerrainInfo(bx, bz);
        const s = 0.70 + this.rng() * 1.10; // 0.7..1.8
        const by = tInfo.y + 0.08 * s;
        boulderAnchors.push({ x: bx, y: by, z: bz });

        this.dummy.position.set(bx, by, bz);
        this.dummy.rotation.set((this.rng() - 0.5) * 0.45, this.rng() * Math.PI * 2, (this.rng() - 0.5) * 0.45);
        this.dummy.scale.set(s * (0.9 + this.rng() * 0.3), s * (0.75 + this.rng() * 0.35), s * (0.9 + this.rng() * 0.3));
        this.dummy.updateMatrix();
        this.riverBouldersMesh.setMatrixAt(i, this.dummy.matrix);

        // Partially submerged shoreline boulders look wet & darker
        const isWet = by < 0.08 + tInfo.weirStep;
        tmpCol.copy(rockPalette[i % rockPalette.length]).multiplyScalar(isWet ? 0.68 : 1.05);
        this.riverBouldersMesh.setColorAt(i, tmpCol);
      }

      // B. 320 Medium River Cobbles (gravel bars, shallow riverbed & pier footings)
      for (let i = 0; i < RIVER_COBBLE_COUNT; i++) {
        let px, pz;
        if (i < 60) {
          // Cluster around the 10 stone bridge pier footings
          const pierZ = PIER_Z_STATIONS[i % PIER_Z_STATIONS.length];
          const side = (i % 2 === 0) ? -1 : 1;
          px = side * (0.95 + this.rng() * 0.75);
          pz = pierZ + (this.rng() - 0.5) * 1.1;
        } else {
          const side = i % 2 === 0 ? -1 : 1;
          pz = 6.5 - this.rng() * 29.0;
          const upstreamT = pz < -11.0 ? Math.min(1, (-11.0 - pz) / 22.0) : 0;
          const centerShift = -upstreamT * 3.8;
          px = centerShift + side * (1.85 + Math.pow(this.rng(), 0.75) * 3.65);
          if (!isClearForScatter(px, pz, 1.72)) {
            px = centerShift + side * (3.7 + this.rng() * 1.7);
          }
        }
        const tInfo = this.getTerrainInfo(px, pz);
        const s = 0.65 + this.rng() * 1.35;
        this.dummy.position.set(px, tInfo.y + 0.03 * s, pz);
        this.dummy.rotation.set(this.rng() * 0.35, this.rng() * Math.PI * 2, this.rng() * 0.35);
        this.dummy.scale.set(s * (0.85 + this.rng() * 0.4), s * 0.68, s * (0.85 + this.rng() * 0.4));
        this.dummy.updateMatrix();
        this.riverCobblesMesh.setMatrixAt(i, this.dummy.matrix);

        const isSubmerged = tInfo.y < -0.04 + tInfo.weirStep;
        tmpCol.copy(rockPalette[(i * 3) % rockPalette.length]).multiplyScalar(isSubmerged ? 0.64 : 1.08);
        this.riverCobblesMesh.setColorAt(i, tmpCol);
      }

      // C. 360 Fine Gravel Stones (bridging shoreline mud, cut-bank toes & boulder bases)
      for (let i = 0; i < RIVER_GRAVEL_COUNT; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        let pz = 6.8 - this.rng() * 28.0;
        const upstreamT = pz < -11.0 ? Math.min(1, (-11.0 - pz) / 22.0) : 0;
        const centerShift = -upstreamT * 3.8;
        let px = centerShift + side * (3.45 + this.rng() * 2.45);
        if (!isClearForScatter(px, pz, 1.75)) {
          pz = -2.0 - this.rng() * 12.0;
        }
        const py = this.getTerrainHeight(px, pz);
        const s = 0.65 + this.rng() * 1.25;
        this.dummy.position.set(px, py + 0.018, pz);
        this.dummy.rotation.set(this.rng() * 0.6, this.rng() * Math.PI * 2, this.rng() * 0.6);
        this.dummy.scale.set(s, s * 0.72, s * 1.15);
        this.dummy.updateMatrix();
        this.riverGravelMesh.setMatrixAt(i, this.dummy.matrix);
        tmpCol.copy(rockPalette[(i * 5) % rockPalette.length]);
        this.riverGravelMesh.setColorAt(i, tmpCol);
      }

      [this.riverBouldersMesh, this.riverCobblesMesh, this.riverGravelMesh].forEach((rm) => {
        rm.instanceMatrix.needsUpdate = true;
        if (rm.instanceColor) rm.instanceColor.needsUpdate = true;
        this.scene.add(rm);
      });

      // ======================================================================
      // 2. Clustered Multi-Species Riparian Vegetation (420 Grass + 140 Reeds + 90 Broadleaf = 650)
      //    With Poisson/parent-child clustering & +-18% lightness / +-14 deg hue per instance!
      // ======================================================================
      // A. 420 Wild Grass Tufts on grassy terraces
      const grassGeo = createGrassTuftGeometry();
      this.grassTuftsMesh = new THREE.InstancedMesh(grassGeo, this.mats.grassTuftsInst, GRASS_TUFT_COUNT);
      this.grassTuftsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.grassBaseTransforms = [];

      const grassParents = [];
      for (let p = 0; p < 52; p++) {
        const side = p % 2 === 0 ? -1 : 1;
        const pz = 6.2 - this.rng() * 31.0;
        const upstreamT = pz < -11.0 ? Math.min(1, (-11.0 - pz) / 22.0) : 0;
        const px = (-upstreamT * 3.8) + side * (5.25 + this.rng() * 7.8);
        grassParents.push({ x: px, z: pz, side });
      }

      for (let i = 0; i < GRASS_TUFT_COUNT; i++) {
        const par = grassParents[i % grassParents.length];
        let gx = par.x + (this.rng() - 0.5) * 2.4;
        let gz = par.z + (this.rng() - 0.5) * 2.6;
        if (Math.abs(gx) < 5.0 && gz > -11.5) gx = par.side * (5.15 + this.rng() * 2.0);
        if (!isClearForScatter(gx, gz, 4.6)) gz -= 3.5;
        const gy = this.getTerrainHeight(gx, gz) - 0.01;
        const scale = 0.72 + this.rng() * 1.05;
        const yaw = this.rng() * Math.PI * 2;
        this.grassBaseTransforms.push({ x: gx, y: gy, z: gz, scale, yaw, phase: this.rng() * Math.PI * 2 });

        const lum = 0.62 * (0.82 + this.rng() * 0.36);
        const hue = 128 + (this.rng() - 0.5) * 28;
        tmpCol.setHex(TX.oklchHex(Math.min(0.86, lum), 0.13, hue));
        this.grassTuftsMesh.setColorAt(i, tmpCol);
      }
      if (this.grassTuftsMesh.instanceColor) this.grassTuftsMesh.instanceColor.needsUpdate = true;
      this.scene.add(this.grassTuftsMesh);

      // B. 140 Waterside Reed & Cattail Clusters (emergent shoreline zone |x| = 3.5..5.2, frog cove & piers)
      const reedGeo = createReedClusterGeometry();
      this.reedClustersMesh = new THREE.InstancedMesh(reedGeo, this.mats.reedClustersInst, REED_CLUSTER_COUNT);
      this.reedClustersMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.reedClustersMesh.castShadow = true;
      this.reedBaseTransforms = [];

      const reedColonies = [
        // 5 lush reed clumps framing the left-bank Frog Cove
        { x: -3.72, z: -2.45 }, { x: -3.88, z: -3.55 }, { x: -3.45, z: -4.10 },
        { x: -4.15, z: -0.60 }, { x: -4.25, z: -6.40 }, { x: -4.40, z: -9.40 },
        { x: -5.60, z: -14.2 }, { x: -7.10, z: -18.8 },
        { x: 4.10, z: -1.10 }, { x: 4.20, z: -4.30 }, { x: 4.55, z: -9.80 },
        { x: 4.40, z: -13.6 }, { x: 3.90, z: -17.2 }, { x: -3.95, z: 2.30 }, { x: 3.95, z: 1.90 }
      ];

      for (let i = 0; i < REED_CLUSTER_COUNT; i++) {
        const col = reedColonies[i % reedColonies.length];
        let rx = col.x + (this.rng() - 0.5) * 1.45;
        let rz = col.z + (this.rng() - 0.5) * 1.75;
        if (!isClearForScatter(rx, rz, 2.55)) {
          rx += (rx < 0 ? -0.9 : 0.9);
        }
        const ry = this.getTerrainHeight(rx, rz) - 0.04;
        const scale = 0.76 + this.rng() * 0.52;
        const yaw = this.rng() * Math.PI * 2;
        this.reedBaseTransforms.push({ x: rx, y: ry, z: rz, scale, yaw, phase: this.rng() * Math.PI * 2 });

        const lum = 0.58 * (0.82 + this.rng() * 0.36);
        const hue = 124 + (this.rng() - 0.5) * 28;
        tmpCol.setHex(TX.oklchHex(Math.min(0.82, lum), 0.12, hue));
        this.reedClustersMesh.setColorAt(i, tmpCol);
      }
      if (this.reedClustersMesh.instanceColor) this.reedClustersMesh.instanceColor.needsUpdate = true;
      this.scene.add(this.reedClustersMesh);

      // C. 90 Broadleaf Riverbank Ferns / Butterbur Plants (rock shadows, driftwood root & foreground frame edges)
      const broadleafGeo = createBroadleafRosetteGeometry();
      this.broadleafPlantsMesh = new THREE.InstancedMesh(broadleafGeo, this.mats.broadleafInst, BROADLEAF_PLANT_COUNT);
      this.broadleafPlantsMesh.castShadow = true;
      this.broadleafPlantsMesh.receiveShadow = true;

      for (let i = 0; i < BROADLEAF_PLANT_COUNT; i++) {
        let fx, fz;
        if (i < 16) {
          // Foreground left & right natural botanical framing alongside the timber workbench!
          const side = i % 2 === 0 ? -1 : 1;
          fx = side * (3.95 + this.rng() * 1.65);
          fz = 3.2 + this.rng() * 3.2;
        } else if (i < 52 && boulderAnchors.length > 0) {
          // Nestled in the cool moist shade of shoreline boulders
          const b = boulderAnchors[i % boulderAnchors.length];
          const ang = this.rng() * Math.PI * 2;
          fx = b.x + Math.cos(ang) * 0.62;
          fz = b.z + Math.sin(ang) * 0.62;
          if (Math.abs(fx) < 3.6 && fz > -11.0) fx = (fx < 0 ? -1 : 1) * (4.3 + this.rng());
        } else {
          const side = i % 2 === 0 ? -1 : 1;
          fz = 2.8 - this.rng() * 24.0;
          const upstreamT = fz < -11.0 ? Math.min(1, (-11.0 - fz) / 22.0) : 0;
          fx = (-upstreamT * 3.8) + side * (4.65 + this.rng() * 3.8);
        }
        if (!isClearForScatter(fx, fz, 3.5)) fx += (fx < 0 ? -1.4 : 1.4);
        const fy = this.getTerrainHeight(fx, fz) - 0.01;
        const s = 0.85 + this.rng() * 0.80;

        this.dummy.position.set(fx, fy, fz);
        this.dummy.rotation.set((this.rng() - 0.5) * 0.16, this.rng() * Math.PI * 2, (this.rng() - 0.5) * 0.16);
        this.dummy.scale.set(s, s, s);
        this.dummy.updateMatrix();
        this.broadleafPlantsMesh.setMatrixAt(i, this.dummy.matrix);

        const lum = 0.54 * (0.82 + this.rng() * 0.36);
        const hue = 138 + (this.rng() - 0.5) * 26;
        tmpCol.setHex(TX.oklchHex(Math.min(0.80, lum), 0.135, hue));
        this.broadleafPlantsMesh.setColorAt(i, tmpCol);
      }
      this.broadleafPlantsMesh.instanceMatrix.needsUpdate = true;
      if (this.broadleafPlantsMesh.instanceColor) this.broadleafPlantsMesh.instanceColor.needsUpdate = true;
      this.scene.add(this.broadleafPlantsMesh);

      // ======================================================================
      // 3. 120 Celebration Petals & Water Splash Droplets InstancedMesh
      // ======================================================================
      const petalGeo = createSculptedRockGeometry(0.075, 1, 9301, 0.38, 0.30);
      petalGeo.scale(1.1, 1.0, 1.45);
      this.celebrationPetalsMesh = new THREE.InstancedMesh(
        petalGeo,
        this.mats.celebrationPetalInst,
        CELEBRATION_PETAL_COUNT
      );
      this.celebrationPetalsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      const defCol = new THREE.Color(0xffb49a);
      for (let i = 0; i < CELEBRATION_PETAL_COUNT; i++) {
        this.celebrationPetalsMesh.setMatrixAt(i, zero);
        this.celebrationPetalsMesh.setColorAt(i, defCol);
        this.celebrationParticles.push({
          active: false,
          x: 0, y: 0, z: 0,
          vx: 0, vy: 0, vz: 0,
          life: 0, maxLife: 1,
          rot: 0, scale: 1
        });
      }
      this.celebrationPetalsMesh.instanceMatrix.needsUpdate = true;
      this.scene.add(this.celebrationPetalsMesh);
    }

    _buildAimGuidePebbles() {
      const aimGeo = createSculptedRockGeometry(0.085, 2, 9401, 0.54, 0.35);
      aimGeo.scale(1.0, 1.0, 1.25);
      this.aimGuidePebblesMesh = new THREE.InstancedMesh(aimGeo, this.mats.aimPebbleInst, AIM_PEBBLE_COUNT);
      this.aimGuidePebblesMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.hideAimGuide();
      this.scene.add(this.aimGuidePebblesMesh);
    }

    updateAimGuide(points, timeSec) {
      const warmCol = new THREE.Color(0xf6d36b);
      const splashCol = new THREE.Color(0x7cc8e8);
      for (let i = 0; i < AIM_PEBBLE_COUNT; i++) {
        const pt = points[i];
        if (!pt) {
          this.dummy.scale.set(0, 0, 0);
        } else {
          const fade = 1 - (i / AIM_PEBBLE_COUNT) * 0.55;
          const bob = Math.sin(timeSec * 5.5 - i * 0.45) * 0.03;
          this.dummy.position.set(pt.x, LANE_Y + 0.07 + pt.y * 0.6 + bob, pt.z);
          this.dummy.rotation.set(0, i * 0.4, 0);
          const s = fade * (pt.inGutter ? 0.65 : 1.0);
          this.dummy.scale.set(s, s, s);
          this.aimGuidePebblesMesh.setColorAt(i, pt.inGutter ? splashCol : warmCol);
        }
        this.dummy.updateMatrix();
        this.aimGuidePebblesMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.aimGuidePebblesMesh.instanceMatrix.needsUpdate = true;
      if (this.aimGuidePebblesMesh.instanceColor) {
        this.aimGuidePebblesMesh.instanceColor.needsUpdate = true;
      }
    }

    hideAimGuide() {
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < AIM_PEBBLE_COUNT; i++) {
        this.aimGuidePebblesMesh.setMatrixAt(i, zero);
      }
      this.aimGuidePebblesMesh.instanceMatrix.needsUpdate = true;
    }

    // Build oversized turned wooden acorn pins (3 silhouettes x 5 wood tones x 3 collar bands) & bumper rocks
    setupLaneSet(pinsData, bumpersData) {
      this.activePinGroups.forEach((g) => this.scene.remove(g.root));
      this.activePinGroups = [];
      this.bumperGroups.forEach((b) => this.scene.remove(b));
      this.bumperGroups = [];

      // Spawn sculpted river bumper rocks (Stage 2 & 3)
      (bumpersData || []).forEach((bmp, bi) => {
        const g = new THREE.Group();
        g.position.set(bmp.x, LANE_Y, bmp.z);
        this._addAOContactShadow(g, bmp.r * 1.32, bmp.r * 1.32, 0.008, 0.94);

        const rGeo = createSculptedRockGeometry(bmp.r, 3, 9500 + bi * 17, 0.68, 0.72);
        const rMesh = new THREE.Mesh(rGeo, this.mats.bumperRock);
        rMesh.position.y = bmp.r * 0.46;
        rMesh.castShadow = true;
        rMesh.receiveShadow = true;
        g.add(rMesh);

        this.scene.add(g);
        this.bumperGroups.push(g);
      });

      // Spawn individualized turned wooden acorn bowling pins (H = 1.30..1.46m)
      pinsData.forEach((p) => {
        const hash = (p.id * 73 + Math.round(Math.abs(p.z) * 10) * 19) >>> 0;
        const geoIdx = hash % this.pinGeoVariants.length;
        const woodIdx = (p.id * 3 + hash) % this.mats.pinBodyVariants.length;
        const collarIdx = (p.id + hash) % this.mats.pinCollarVariants.length;
        const capIdx = (p.id * 5 + hash) % this.mats.pinCapVariants.length;
        const pinScale = 0.96 + ((hash % 10) * 0.009); // 0.96 .. 1.041
        const yaw = ((hash % 360) / 360) * Math.PI * 2;
        const capTiltX = (((hash >> 3) % 15) - 7) * 0.0095; // +-0.066 rad
        const capTiltZ = (((hash >> 7) % 15) - 7) * 0.0095;

        const vGeos = this.pinGeoVariants[geoIdx];
        const root = new THREE.Group();
        root.position.set(p.x, LANE_Y, p.z);

        const shadow = this._addAOContactShadow(root, 0.33 * pinScale, 0.33 * pinScale, 0.008, 0.94);

        const pivot = new THREE.Group();
        const inner = new THREE.Group();
        inner.rotation.y = yaw;
        inner.scale.setScalar(pinScale);

        const body = new THREE.Mesh(vGeos.bodyGeo, this.mats.pinBodyVariants[woodIdx]);
        const collar = new THREE.Mesh(vGeos.collarGeo, this.mats.pinCollarVariants[collarIdx]);
        const cap = new THREE.Mesh(vGeos.capGeo, this.mats.pinCapVariants[capIdx]);
        // Subtle jaunty tilt on the acorn beret cap around its crown seat
        cap.rotation.x = capTiltX;
        cap.rotation.z = capTiltZ;

        body.castShadow = cap.castShadow = true;
        body.receiveShadow = cap.receiveShadow = true;
        inner.add(body, collar, cap);
        pivot.add(inner);
        root.add(pivot);

        this.scene.add(root);
        this.activePinGroups.push({
          id: p.id,
          x: p.x,
          z: p.z,
          woodIdx,
          collarIdx,
          capIdx,
          standing: true,
          root,
          pivot,
          shadow
        });
      });
    }

    syncPinsFromSimulation(simPins) {
      for (let i = 0; i < simPins.length; i++) {
        const sp = simPins[i];
        const pg = this.activePinGroups.find((g) => g.id === sp.id);
        if (!pg) continue;
        pg.root.position.set(sp.x, LANE_Y, sp.z);
        if (sp.tiltAngle > 0.001) {
          const axLen = Math.hypot(sp.tiltAxisX, sp.tiltAxisZ) || 1;
          const axis = new THREE.Vector3(sp.tiltAxisX / axLen, 0, sp.tiltAxisZ / axLen);
          pg.pivot.setRotationFromAxisAngle(axis, sp.tiltAngle);
          pg.pivot.position.y = Math.sin(sp.tiltAngle) * 0.21;
          pg.shadow.material.opacity = Math.max(0.22, 0.94 - sp.tiltAngle * 0.42);
        }
      }
    }

    collectFallenPinsToPile(fallenSimPins) {
      const fallenIds = new Set(fallenSimPins.map((p) => p.id));
      const remaining = [];

      this.activePinGroups.forEach((pg) => {
        if (fallenIds.has(pg.id)) {
          const sp = fallenSimPins.find((f) => f.id === pg.id);
          const slotIdx = this.accumulatedPins.length;
          const layer = Math.floor(slotIdx / 16);
          const ringIdx = slotIdx % 16;
          const goldenAng = slotIdx * 2.39996;
          const rad = Math.min(1.16, 0.22 + Math.sqrt(ringIdx / 16) * 0.94) * (1 - layer * 0.06);
          const tx = PIN_PEN_POS.x + Math.cos(goldenAng) * Math.max(0.12, rad);
          const tz = PIN_PEN_POS.z + Math.sin(goldenAng) * Math.max(0.12, rad);
          const ty = PIN_PEN_POS.y + 0.26 + layer * 0.24 + (slotIdx % 3) * 0.04;

          const targetQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(
            (this.rng() - 0.5) * 1.85 + Math.PI * 0.42,
            this.rng() * Math.PI * 2,
            (this.rng() - 0.5) * 1.85
          ));

          this.flyingToPilePins.push({
            group: pg.root,
            woodIdx: pg.woodIdx || 0,
            collarIdx: pg.collarIdx || 0,
            capIdx: pg.capIdx || 0,
            startX: sp ? sp.x : pg.x,
            startY: LANE_Y + 0.20,
            startZ: sp ? sp.z : pg.z,
            targetX: tx,
            targetY: ty,
            targetZ: tz,
            targetQuat,
            t: 0,
            duration: 0.48 + (slotIdx % 5) * 0.05
          });
        } else {
          remaining.push(pg);
        }
      });

      this.activePinGroups = remaining;
    }

    _commitPinToInstancedPile(pInfo) {
      this.scene.remove(pInfo.group);
      const idx = this.accumulatedPins.length % ACCUMULATED_PIN_CAPACITY;
      const entry = {
        idx,
        x: pInfo.targetX,
        y: pInfo.targetY,
        z: pInfo.targetZ,
        quat: pInfo.targetQuat,
        scale: 0.78 + (idx % 5) * 0.025,
        seed: this.rng() * Math.PI * 2
      };
      if (this.accumulatedPins.length < ACCUMULATED_PIN_CAPACITY) {
        this.accumulatedPins.push(entry);
      } else {
        this.accumulatedPins[idx] = entry;
      }

      // Preserve the knocked pin's individual timber tone, collar band & acorn cap shade in the pile!
      this.accBodyMesh.setColorAt(idx, this.pinPileWoodColors[pInfo.woodIdx % this.pinPileWoodColors.length]);
      this.accCollarMesh.setColorAt(idx, this.pinPileCollarColors[pInfo.collarIdx % this.pinPileCollarColors.length]);
      this.accCapMesh.setColorAt(idx, this.pinPileCapColors[pInfo.capIdx % this.pinPileCapColors.length]);
      if (this.accBodyMesh.instanceColor) this.accBodyMesh.instanceColor.needsUpdate = true;
      if (this.accCollarMesh.instanceColor) this.accCollarMesh.instanceColor.needsUpdate = true;
      if (this.accCapMesh.instanceColor) this.accCapMesh.instanceColor.needsUpdate = true;

      this._refreshAccumulatedPinMatrix(entry, 0);
      this.accBodyMesh.instanceMatrix.needsUpdate = true;
      this.accCollarMesh.instanceMatrix.needsUpdate = true;
      this.accCapMesh.instanceMatrix.needsUpdate = true;
    }

    _refreshAccumulatedPinMatrix(entry, rattleAmp) {
      const d = this.dummy;
      const hop = rattleAmp > 0 ? Math.abs(Math.sin(rattleAmp * 16 + entry.seed)) * 0.18 * rattleAmp : 0;
      d.position.set(entry.x, entry.y + hop, entry.z);
      d.quaternion.copy(entry.quat);
      if (rattleAmp > 0) {
        d.rotateZ(Math.sin(rattleAmp * 22 + entry.seed) * 0.24 * rattleAmp);
      }
      const s = entry.scale || 0.82;
      d.scale.set(s, s, s);
      d.updateMatrix();
      this.accBodyMesh.setMatrixAt(entry.idx, d.matrix);
      this.accCollarMesh.setMatrixAt(entry.idx, d.matrix);
      this.accCapMesh.setMatrixAt(entry.idx, d.matrix);
    }

    triggerPileRattle() {
      if (this.accumulatedPins.length === 0) return false;
      this.pileRattleTimer = 1.0;
      return true;
    }

    emitStonePowderStroke(mineralDef, worldOrigin, strokesAdded) {
      let grainsSpawned = 0;
      const color = new THREE.Color(mineralDef.powderHex);

      for (let s = 0; s < strokesAdded; s++) {
        const count = 4 + Math.floor(this.rng() * 5); // 4..8 grains per stroke
        grainsSpawned += count;

        for (let k = 0; k < count; k++) {
          const slot = this.nextPowderSlot % POWDER_PARTICLE_CAPACITY;
          this.nextPowderSlot++;
          this.totalPowderGrainsSpawned++;

          const ang = this.rng() * Math.PI * 2;
          const speedR = 0.65 + this.rng() * 1.15;
          const p = this.powderParticles[slot];
          p.active = true;
          p.settled = false;
          p.x = worldOrigin.x + Math.cos(ang) * 0.34;
          p.y = worldOrigin.y - 0.08 + (this.rng() - 0.5) * 0.16;
          p.z = worldOrigin.z + Math.sin(ang) * 0.34;
          p.vx = Math.cos(ang) * speedR;
          p.vy = 0.25 + this.rng() * 0.65;
          p.vz = Math.sin(ang) * speedR;
          p.scale = 0.72 + this.rng() * 0.75;
          p.hex = mineralDef.powderHex;

          this.powderParticlesMesh.setColorAt(slot, color);
        }
      }

      if (this.powderParticlesMesh.instanceColor) {
        this.powderParticlesMesh.instanceColor.needsUpdate = true;
      }
      return grainsSpawned;
    }

    _elevatePowderMoundAt(worldX, worldZ, mineralHex) {
      const lx = worldX - PEDESTAL_POS.x;
      const lz = worldZ - PEDESTAL_POS.z;
      const rad = Math.hypot(lx, lz);
      if (rad < 0.30 || rad > 1.22) return 0.35;

      const ang = (Math.atan2(lz, lx) + Math.PI * 2) % (Math.PI * 2);
      const rNorm = Math.max(0, Math.min(1, (rad - 0.34) / (1.20 - 0.34)));
      const aNorm = ang / (Math.PI * 2);

      const rCenter = Math.round(rNorm * this.moundRadialSegs);
      const aCenter = Math.round(aNorm * this.moundAngularSegs) % this.moundAngularSegs;
      const stride = this.moundAngularSegs + 1;

      const posAttr = this.powderMoundGeo.attributes.position;
      let peakLocal = 0.02;

      for (let dr = -2; dr <= 2; dr++) {
        const rr = rCenter + dr;
        if (rr < 1 || rr >= this.moundRadialSegs) continue;
        for (let da = -3; da <= 3; da++) {
          const aa = (aCenter + da + this.moundAngularSegs) % this.moundAngularSegs;
          const falloff = Math.exp(-(dr * dr * 0.45 + da * da * 0.22));
          const idx = rr * stride + aa;
          this.moundHeights[idx] = Math.min(0.42, this.moundHeights[idx] + 0.0052 * falloff);
          const newY = 0.02 + this.moundHeights[idx];
          posAttr.setY(idx, newY);
          if (aa === 0) {
            const seamIdx = rr * stride + this.moundAngularSegs;
            this.moundHeights[seamIdx] = this.moundHeights[idx];
            posAttr.setY(seamIdx, newY);
          }
          if (newY > peakLocal) peakLocal = newY;
        }
      }

      posAttr.needsUpdate = true;
      this.powderMoundGeo.computeVertexNormals();

      if (this.totalPowderGrainsSpawned % 6 === 0 && this.matLib.texSets.powderStrata.addPowderRing) {
        this.matLib.texSets.powderStrata.addPowderRing(mineralHex, 0.35 + rNorm * 0.65);
      }

      return 0.22 + 0.095 + peakLocal;
    }

    updateProgressStones(clearedSetsCount) {
      for (let i = 0; i < this.progressMarkers.length; i++) {
        const cleared = i < clearedSetsCount;
        this.progressMarkers[i].material = cleared ? this.mats.progressWetJade : this.mats.progressDry;
        const s = cleared ? 1.18 : 1.0;
        this.progressMarkers[i].scale.set(s, s, s);
      }
    }

    spawnSplashOrCelebration(worldX, worldY, worldZ, isWaterSplash, count) {
      const n = count || 28;
      const waterCols = [new THREE.Color(0x9be2ff), new THREE.Color(0xe6f8ff), new THREE.Color(0x6ec4e8)];
      const strikeCols = [new THREE.Color(0xff9e80), new THREE.Color(0xffdf72), new THREE.Color(0x88e6b6), new THREE.Color(0x9ad8ff)];
      const palette = isWaterSplash ? waterCols : strikeCols;

      for (let i = 0; i < n; i++) {
        const slot = this.nextPetalSlot % CELEBRATION_PETAL_COUNT;
        this.nextPetalSlot++;
        const p = this.celebrationParticles[slot];
        const ang = this.rng() * Math.PI * 2;
        const spd = (isWaterSplash ? 1.2 : 2.2) + this.rng() * 2.4;
        p.active = true;
        p.x = worldX + (this.rng() - 0.5) * 0.4;
        p.y = worldY + 0.15;
        p.z = worldZ + (this.rng() - 0.5) * 0.4;
        p.vx = Math.cos(ang) * spd;
        p.vy = (isWaterSplash ? 2.6 : 3.8) + this.rng() * 2.6;
        p.vz = Math.sin(ang) * spd;
        p.life = 0;
        p.maxLife = 0.85 + this.rng() * 0.55;
        p.rot = this.rng() * Math.PI * 2;
        p.scale = isWaterSplash ? (0.65 + this.rng() * 0.6) : (0.95 + this.rng() * 0.85);
        this.celebrationPetalsMesh.setColorAt(slot, palette[i % palette.length]);
      }
      if (this.celebrationPetalsMesh.instanceColor) {
        this.celebrationPetalsMesh.instanceColor.needsUpdate = true;
      }
    }

    triggerCritterReaction(side) {
      if (side < 0) {
        this.frogAlertTimer = 1.45;
      } else if (side > 0) {
        this.birdAlertTimer = 1.45;
      } else {
        this.frogAlertTimer = 1.6;
        this.birdAlertTimer = 1.6;
      }
    }

    update(dt, timeSec) {
      // 1. Animate anisotropic stream current, waterfall cascade & 36 V-chevron foam wakes
      const wMap = this.mats.waterStream.map;
      const wBump = this.mats.waterStream.bumpMap;
      const wRough = this.mats.waterStream.roughnessMap;
      if (wMap) wMap.offset.y -= dt * 0.24;
      if (wBump) wBump.offset.y -= dt * 0.24;
      if (wRough) wRough.offset.y -= dt * 0.24;

      if (this.mats.waterfallSheet.map) {
        this.mats.waterfallSheet.map.offset.y -= dt * 0.85;
      }

      const wPos = this.waterGeo.attributes.position;
      for (let i = 0; i < wPos.count; i++) {
        const wx = wPos.getX(i);
        const wz = wPos.getZ(i);
        const wave = Math.sin(wx * 1.6 + timeSec * 2.5) * 0.018 + Math.cos(wz * 1.3 - timeSec * 3.1) * 0.016;
        wPos.setY(i, this.waterBaseY[i] + wave);
      }
      wPos.needsUpdate = true;

      for (let i = 0; i < this.foamWakeEntries.length; i++) {
        const fw = this.foamWakeEntries[i];
        const pulse = 1 + Math.sin(timeSec * 3.8 + fw.phase) * 0.14;
        this.dummy.position.set(fw.x, fw.y + Math.sin(timeSec * 2.6 + fw.phase) * 0.006, fw.z);
        this.dummy.rotation.set(0, fw.yaw, 0);
        this.dummy.scale.set(fw.sx * pulse, 1, fw.sz * (1.05 - (pulse - 1) * 0.5));
        this.dummy.updateMatrix();
        this.foamWakeMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.foamWakeMesh.instanceMatrix.needsUpdate = true;

      // 2. Sway riverbank wild grass (420) & emergent waterside reeds (140)
      for (let i = 0; i < GRASS_TUFT_COUNT; i++) {
        const g = this.grassBaseTransforms[i];
        this.dummy.position.set(g.x, g.y, g.z);
        const sway = Math.sin(timeSec * 2.0 + g.phase + g.z * 0.25) * 0.12;
        this.dummy.rotation.set(sway, g.yaw, sway * 0.5);
        this.dummy.scale.set(g.scale, g.scale, g.scale);
        this.dummy.updateMatrix();
        this.grassTuftsMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.grassTuftsMesh.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < REED_CLUSTER_COUNT; i++) {
        const r = this.reedBaseTransforms[i];
        this.dummy.position.set(r.x, r.y, r.z);
        const sway = Math.sin(timeSec * 1.45 + r.phase + r.z * 0.2) * 0.085;
        this.dummy.rotation.set(sway, r.yaw, sway * 0.6);
        this.dummy.scale.set(r.scale, r.scale, r.scale);
        this.dummy.updateMatrix();
        this.reedClustersMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.reedClustersMesh.instanceMatrix.needsUpdate = true;

      // 3. Update falling stone powder grains -> settle onto rising powder mound!
      let powderDirty = false;
      for (let i = 0; i < POWDER_PARTICLE_CAPACITY; i++) {
        const p = this.powderParticles[i];
        if (!p.active || p.settled) continue;
        powderDirty = true;

        p.vy -= 9.8 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vx *= 0.94;
        p.vz *= 0.94;

        const dx = p.x - PEDESTAL_POS.x;
        const dz = p.z - PEDESTAL_POS.z;
        const r = Math.hypot(dx, dz);
        if (r < 0.44 && r > 0.001) {
          p.x = PEDESTAL_POS.x + (dx / r) * 0.45;
          p.z = PEDESTAL_POS.z + (dz / r) * 0.45;
        } else if (r > 1.15) {
          p.x = PEDESTAL_POS.x + (dx / r) * 1.14;
          p.z = PEDESTAL_POS.z + (dz / r) * 1.14;
        }

        if (p.y <= 0.42) {
          const surfaceY = this._elevatePowderMoundAt(p.x, p.z, p.hex || 0xc95432);
          p.y = surfaceY + 0.014;
          p.settled = true;
        }

        this.dummy.position.set(p.x, p.y, p.z);
        this.dummy.rotation.set(i * 0.7, i * 1.3, 0);
        this.dummy.scale.set(p.scale, p.scale * 0.65, p.scale);
        this.dummy.updateMatrix();
        this.powderParticlesMesh.setMatrixAt(i, this.dummy.matrix);
      }
      if (powderDirty) {
        this.powderParticlesMesh.instanceMatrix.needsUpdate = true;
      }

      // 4. Animate knocked pins flying into the Accumulated Pin Pile pen
      for (let i = this.flyingToPilePins.length - 1; i >= 0; i--) {
        const fp = this.flyingToPilePins[i];
        fp.t += dt / fp.duration;
        if (fp.t >= 1) {
          this._commitPinToInstancedPile(fp);
          this.flyingToPilePins.splice(i, 1);
        } else {
          const u = fp.t;
          const arc = Math.sin(u * Math.PI) * 1.75;
          fp.group.position.set(
            fp.startX + (fp.targetX - fp.startX) * u,
            fp.startY + (fp.targetY - fp.startY) * u + arc,
            fp.startZ + (fp.targetZ - fp.startZ) * u
          );
          fp.group.rotation.x += dt * 7.5;
          fp.group.rotation.z += dt * 5.2;
        }
      }

      // 5. Animate Pin Pile rattle when tapped
      if (this.pileRattleTimer > 0) {
        this.pileRattleTimer = Math.max(0, this.pileRattleTimer - dt * 1.8);
        for (let i = 0; i < this.accumulatedPins.length; i++) {
          this._refreshAccumulatedPinMatrix(this.accumulatedPins[i], this.pileRattleTimer);
        }
        this.accBodyMesh.instanceMatrix.needsUpdate = true;
        this.accCollarMesh.instanceMatrix.needsUpdate = true;
        this.accCapMesh.instanceMatrix.needsUpdate = true;
      }

      // 6. Animate organic frog (vocal sac breathing + alert leap) & bluebird (feather wings + hop)
      if (this.frogAlertTimer > 0) {
        this.frogAlertTimer = Math.max(0, this.frogAlertTimer - dt);
        const hop = Math.abs(Math.sin(this.frogAlertTimer * 10.5)) * 0.48;
        this.frogGroup.position.y = this.frogBasePos.y + hop;
        this.frogGroup.rotation.y = 0.88 + Math.sin(this.frogAlertTimer * 14) * 0.55;
        if (this.frogVocalSac) this.frogVocalSac.scale.setScalar(1.25 + Math.sin(this.frogAlertTimer * 22) * 0.2);
      } else {
        this.frogGroup.position.y = this.frogBasePos.y + Math.sin(timeSec * 2.2) * 0.010;
        this.frogGroup.rotation.y = 0.88 + Math.sin(timeSec * 0.9) * 0.06;
        if (this.frogVocalSac) {
          const sacPulse = 1 + Math.max(0, Math.sin(timeSec * 3.1)) * 0.22;
          this.frogVocalSac.scale.set(sacPulse, sacPulse * 0.9, sacPulse);
        }
      }

      if (this.birdAlertTimer > 0) {
        this.birdAlertTimer = Math.max(0, this.birdAlertTimer - dt);
        const hop = Math.abs(Math.sin(this.birdAlertTimer * 12.0)) * 0.44;
        this.birdGroup.position.y = this.birdBasePos.y + hop;
        const flap = Math.sin(this.birdAlertTimer * 26) * 0.78;
        this.birdWings.forEach((w) => { w.mesh.rotation.z = w.side * (0.35 + flap); });
      } else {
        this.birdGroup.position.y = this.birdBasePos.y + Math.cos(timeSec * 2.6) * 0.012;
        this.birdGroup.rotation.y = -0.98 + Math.cos(timeSec * 1.3) * 0.11;
        this.birdWings.forEach((w) => { w.mesh.rotation.z = 0; });
      }

      // 7. Update celebration petals / water droplets
      let petalsDirty = false;
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < CELEBRATION_PETAL_COUNT; i++) {
        const cp = this.celebrationParticles[i];
        if (!cp.active) continue;
        petalsDirty = true;
        cp.life += dt;
        if (cp.life >= cp.maxLife) {
          cp.active = false;
          this.celebrationPetalsMesh.setMatrixAt(i, zero);
          continue;
        }
        cp.vy -= 8.2 * dt;
        cp.x += cp.vx * dt;
        cp.y += cp.vy * dt;
        cp.z += cp.vz * dt;
        cp.rot += dt * 6;
        const fade = 1 - cp.life / cp.maxLife;
        this.dummy.position.set(cp.x, Math.max(-0.05, cp.y), cp.z);
        this.dummy.rotation.set(cp.rot, cp.rot * 0.7, 0);
        const s = cp.scale * fade;
        this.dummy.scale.set(s, s, s);
        this.dummy.updateMatrix();
        this.celebrationPetalsMesh.setMatrixAt(i, this.dummy.matrix);
      }
      if (petalsDirty) {
        this.celebrationPetalsMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  global.SPBWorld = {
    POWDER_PARTICLE_CAPACITY,
    RIVER_BOULDER_COUNT,
    RIVER_COBBLE_COUNT,
    RIVER_GRAVEL_COUNT,
    RIVER_PEBBLE_COUNT,
    GRASS_TUFT_COUNT,
    REED_CLUSTER_COUNT,
    BROADLEAF_PLANT_COUNT,
    FOAM_WAKE_COUNT,
    UPSTREAM_TREE_COUNT,
    ACCUMULATED_PIN_CAPACITY,
    CELEBRATION_PETAL_COUNT,
    AIM_PEBBLE_COUNT,
    PROGRESS_STONE_COUNT,
    LANE_Y,
    PEDESTAL_POS,
    TRAY_POS,
    PIN_PEN_POS,
    RiversideWorld
  };
})(window);
