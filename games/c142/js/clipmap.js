/* ============================================================================
 * clipmap.js
 * 遠景クリップマップ・インポスター法 (Camera-Centered Geometry Clipmap +
 * Distance-Switched Real-Mesh <-> Low-Poly Solid Impostor System)
 *
 * Clipmap Rings (4 Levels):
 *   - Level 0 (Inner Core):  0m ..  40m radius ( 80x80m),   64x64 grid (1.25m cell)
 *   - Level 1 (Ring 1):     40m .. 120m radius (240x240m),  48x48 grid (5.00m cell)
 *   - Level 2 (Ring 2):    120m .. 320m radius (640x640m),  40x40 grid (16.0m cell)
 *   - Level 3 (Ring 3):    320m .. 800m radius (1600x1600m),32x32 grid (50.0m cell)
 *
 * Scenery Distance-Switched Solid Impostor Bands (Zero 2D billboard sprites):
 *   - Near Band (0m <= d < 75m):     High-detail multi-part Real Mesh (InstancedMesh)
 *   - Mid Band  (75m <= d < 260m):   Tier-1 Low-Poly Solid Impostor (InstancedMesh)
 *   - Far Band  (260m <= d < 720m):  Tier-2 Horizon Silhouette Solid Impostor + Fog
 * ============================================================================ */
(function (global) {
  'use strict';

  const CLIPMAP_SPECS = [
    { level: 0, innerHalf: 0,   outerHalf: 40,  divisions: 64, cellSize: 1.25, snapStep: 2.5 },
    { level: 1, innerHalf: 40,  outerHalf: 120, divisions: 48, cellSize: 5.00, snapStep: 10.0 },
    { level: 2, innerHalf: 120, outerHalf: 320, divisions: 40, cellSize: 16.0, snapStep: 32.0 },
    { level: 3, innerHalf: 320, outerHalf: 800, divisions: 32, cellSize: 50.0, snapStep: 100.0 }
  ];

  const LOD_DISTANCES = {
    NEAR_REAL_MAX: 75.0,
    MID_IMPOSTOR_MAX: 260.0,
    FAR_IMPOSTOR_MAX: 720.0
  };

  // Continuous deterministic elevation function for wide town & surrounding hills
  function sampleTownTerrainHeight(wx, wz) {
    // Keep street gameplay corridor & town plaza flat so road/porches sit cleanly
    const absX = Math.abs(wx);
    let corridorMask = 1.0;
    if (wz > -55 && wz < 340) {
      if (absX <= 15.5) {
        return -0.05;
      } else if (absX < 42.0) {
        const t = (absX - 15.5) / (42.0 - 15.5);
        corridorMask = t * t * (3 - 2 * t);
      }
    } else if (absX < 42.0) {
      const tz = wz <= -55 ? Math.min(1, (-55 - wz) / 45) : Math.min(1, (wz - 340) / 45);
      const tx = absX <= 15.5 ? 0 : (absX - 15.5) / 26.5;
      const m = Math.max(tz, tx);
      corridorMask = m * m * (3 - 2 * m);
    }

    // Layered smooth rolling hills & terraced town blocks
    const h1 = Math.sin(wx * 0.011 + 0.4) * Math.cos(wz * 0.009 - 0.3) * 9.5;
    const h2 = Math.sin(wx * 0.026 - wz * 0.019 + 1.2) * 4.2;
    const h3 = Math.cos((wx + wz) * 0.0045) * 11.0;
    const ridge = Math.max(0, (Math.hypot(wx, wz - 130) - 180) * 0.032);
    const rawH = Math.max(-0.4, h1 + h2 + Math.max(0, h3) * 0.65 + ridge);

    return -0.05 + rawH * corridorMask;
  }

  // Vertex color in OKLCH based on terrain altitude & distance warmth
  function computeTerrainVertexColor(height, outColor) {
    const t = Math.max(0, Math.min(1, (height + 0.2) / 26.0));
    const L = 0.56 + t * 0.10;
    const C = 0.13 - t * 0.035;
    const H = 136 - t * 18;
    const rgb = global.SkateTextures.oklchToRgb255(L, C, H);
    outColor.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
  }

  // Builds a hollow square ring BufferGeometry (or solid grid when innerHalf === 0)
  function buildClipmapRingGeometry(spec) {
    const N = spec.divisions;
    const outer = spec.outerHalf;
    const inner = spec.innerHalf;
    const step = (outer * 2) / N;

    const positions = [];
    const uvs = [];
    const colors = [];
    const indices = [];

    // Full (N+1)x(N+1) vertex lattice; skip triangles strictly inside the inner hole
    for (let iz = 0; iz <= N; iz++) {
      const lz = -outer + iz * step;
      for (let ix = 0; ix <= N; ix++) {
        const lx = -outer + ix * step;
        positions.push(lx, 0, lz);
        uvs.push(lx * 0.06, lz * 0.06);
        colors.push(0.5, 0.72, 0.42);
      }
    }

    const rowStride = N + 1;
    // Slight overlap margin (half a cell inward) prevents any seam crack between rings!
    const holeBound = inner > 0 ? inner - step * 0.55 : -1;

    for (let iz = 0; iz < N; iz++) {
      const cz = -outer + (iz + 0.5) * step;
      for (let ix = 0; ix < N; ix++) {
        const cx = -outer + (ix + 0.5) * step;
        if (holeBound > 0 && Math.abs(cx) < holeBound && Math.abs(cz) < holeBound) {
          continue;
        }
        const i00 = iz * rowStride + ix;
        const i10 = i00 + 1;
        const i01 = (iz + 1) * rowStride + ix;
        const i11 = i01 + 1;
        indices.push(i00, i01, i10);
        indices.push(i10, i01, i11);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geom.setIndex(indices);
    geom.userData.localCoords = new Float32Array(positions.length / 3 * 2);
    for (let i = 0, j = 0; i < positions.length; i += 3, j += 2) {
      geom.userData.localCoords[j] = positions[i];
      geom.userData.localCoords[j + 1] = positions[i + 2];
    }
    return geom;
  }

  function updateClipmapRingMesh(ringObj, camX, camZ, force) {
    const spec = ringObj.spec;
    const snapX = Math.round(camX / spec.snapStep) * spec.snapStep;
    const snapZ = Math.round(camZ / spec.snapStep) * spec.snapStep;
    if (!force && snapX === ringObj.lastSnapX && snapZ === ringObj.lastSnapZ) {
      return;
    }
    ringObj.lastSnapX = snapX;
    ringObj.lastSnapZ = snapZ;
    ringObj.mesh.position.set(snapX, 0, snapZ);

    const geom = ringObj.mesh.geometry;
    const pos = geom.attributes.position;
    const col = geom.attributes.color;
    const uv = geom.attributes.uv;
    const local = geom.userData.localCoords;
    const tmpColor = new THREE.Color();
    const outer = spec.outerHalf;

    for (let i = 0; i < pos.count; i++) {
      const lx = local[i * 2];
      const lz = local[i * 2 + 1];
      const wx = snapX + lx;
      const wz = snapZ + lz;
      let wy = sampleTownTerrainHeight(wx, wz);

      // Gentle skirt drop right at outer boundary so coarse ring never pokes above fine ring
      const edgeRatio = Math.max(Math.abs(lx), Math.abs(lz)) / outer;
      if (spec.level > 0 && edgeRatio < (spec.innerHalf / outer) + 0.04) {
        wy -= 0.06 * spec.level;
      }

      pos.setY(i, wy);
      uv.setXY(i, wx * 0.055, wz * 0.055);
      computeTerrainVertexColor(wy, tmpColor);
      col.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
    }

    pos.needsUpdate = true;
    col.needsUpdate = true;
    uv.needsUpdate = true;
    geom.computeVertexNormals();
    geom.computeBoundingSphere();
  }

  // Deterministic PRNG for town layout
  function seededRand(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function createClipmapImpostorSystem(scene, mats) {
    const G = global.SkateGeometries;
    const root = new THREE.Group();
    root.name = 'ClipmapImpostorWorld';
    scene.add(root);

    // 1. Build 4 Camera-Centered Clipmap Rings
    const rings = CLIPMAP_SPECS.map(function (spec) {
      const geom = buildClipmapRingGeometry(spec);
      const mesh = new THREE.Mesh(geom, mats.mat_terrain_grass);
      mesh.receiveShadow = spec.level <= 1;
      mesh.frustumCulled = false;
      mesh.name = 'ClipmapRing_L' + spec.level;
      root.add(mesh);
      return {
        spec: spec,
        mesh: mesh,
        lastSnapX: Infinity,
        lastSnapZ: Infinity
      };
    });

    // 2. Generate 240 Town Buildings & 280 Town Trees across surrounding blocks
    const rand = seededRand(20261228);
    const buildings = [];
    const trees = [];

    for (let i = 0; i < 240; i++) {
      // Distribute across near, mid, and far city rings outside the street corridor
      const side = i % 2 === 0 ? -1 : 1;
      const band = i < 90 ? 0 : i < 180 ? 1 : 2;
      const distX = band === 0
        ? 22 + rand() * 48
        : band === 1
          ? 70 + rand() * 160
          : 230 + rand() * 380;
      const wx = side * distX;
      const wz = -120 + rand() * 820;
      const wy = sampleTownTerrainHeight(wx, wz) - 0.15;
      const sx = 4.2 + rand() * 4.4;
      const sy = 4.0 + rand() * 6.5;
      const sz = 4.2 + rand() * 4.4;
      const rotY = Math.floor(rand() * 4) * (Math.PI * 0.5) + (rand() - 0.5) * 0.18;
      buildings.push({
        x: wx, y: wy, z: wz,
        sx: sx, sy: sy, sz: sz,
        rotY: rotY
      });
    }

    for (let i = 0; i < 280; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const band = i < 110 ? 0 : i < 210 ? 1 : 2;
      const distX = band === 0
        ? 17.5 + rand() * 52
        : band === 1
          ? 68 + rand() * 175
          : 240 + rand() * 410;
      const wx = side * distX;
      const wz = -140 + rand() * 860;
      const wy = sampleTownTerrainHeight(wx, wz) - 0.08;
      const scale = 2.6 + rand() * 3.2;
      const rotY = rand() * Math.PI * 2;
      trees.push({
        x: wx, y: wy, z: wz,
        scale: scale,
        rotY: rotY
      });
    }

    // 3. InstancedMesh Pools for Near Real-Mesh vs Mid Solid-Impostor vs Far Solid-Impostor
    // Near Building Real Mesh (Body + Beveled Overhanging Roof)
    const nearBldgBodyGeo = G.createBeveledHouseBodyGeometry(1.0, 0.72, 0.30, 1.0, 0.04);
    const nearBldgRoofGeo = G.createBeveledRoofGeometry(1.14, 0.32, 0.08, 1.12, 0.03);
    nearBldgRoofGeo.translate(0, 0.71, 0);

    const bldgNearBodyIM = new THREE.InstancedMesh(nearBldgBodyGeo, mats.mat_wall_cream_stone, buildings.length);
    const bldgNearRoofIM = new THREE.InstancedMesh(nearBldgRoofGeo, mats.mat_roof_slate, buildings.length);
    bldgNearBodyIM.castShadow = true;
    bldgNearBodyIM.receiveShadow = true;
    bldgNearRoofIM.castShadow = true;

    // Mid & Far Solid Impostor Buildings (low-poly solid 3D volumes + fog)
    const bldgMidImpostorIM = new THREE.InstancedMesh(
      G.createSolidBuildingImpostorMidGeometry(),
      mats.mat_wall_cream_stone,
      buildings.length
    );
    const bldgFarImpostorIM = new THREE.InstancedMesh(
      G.createSolidBuildingImpostorFarGeometry(),
      mats.mat_roof_slate,
      buildings.length
    );

    // Near Tree Real Mesh (28-seg Lathe Trunk + 28-seg Sculpted Canopy)
    const nearTreeTrunkGeo = G.createTreeTrunkGeometry(0.42, 0.09, 0.055);
    const nearTreeCrownGeo = new THREE.SphereGeometry(0.38, 26, 24);
    nearTreeCrownGeo.scale(1.0, 1.18, 1.0);
    nearTreeCrownGeo.translate(0, 0.68, 0);

    const treeNearTrunkIM = new THREE.InstancedMesh(nearTreeTrunkGeo, mats.mat_wood_warm, trees.length);
    const treeNearCrownIM = new THREE.InstancedMesh(nearTreeCrownGeo, mats.mat_foliage_hedge, trees.length);
    treeNearCrownIM.castShadow = true;
    treeNearCrownIM.receiveShadow = true;

    // Mid & Far Solid Impostor Trees (low-poly solid 3D volumes + fog)
    const treeMidImpostorIM = new THREE.InstancedMesh(
      G.createSolidTreeImpostorMidGeometry(),
      mats.mat_foliage_hedge,
      trees.length
    );
    const treeFarImpostorIM = new THREE.InstancedMesh(
      G.createSolidTreeImpostorFarGeometry(),
      mats.mat_foliage_hedge,
      trees.length
    );

    const allIMs = [
      bldgNearBodyIM, bldgNearRoofIM, bldgMidImpostorIM, bldgFarImpostorIM,
      treeNearTrunkIM, treeNearCrownIM, treeMidImpostorIM, treeFarImpostorIM
    ];
    allIMs.forEach(function (im) {
      im.frustumCulled = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      root.add(im);
    });

    const dummy = new THREE.Object3D();
    let lastLodCamX = Infinity;
    let lastLodCamZ = Infinity;

    const stats = {
      ringLevels: CLIPMAP_SPECS.length,
      nearRealBuildings: 0,
      midImpostorBuildings: 0,
      farImpostorBuildings: 0,
      nearRealTrees: 0,
      midImpostorTrees: 0,
      farImpostorTrees: 0
    };

    function updateLODInstances(camX, camY, camZ, force) {
      const movedSq = (camX - lastLodCamX) * (camX - lastLodCamX) + (camZ - lastLodCamZ) * (camZ - lastLodCamZ);
      if (!force && movedSq < 0.64) return;
      lastLodCamX = camX;
      lastLodCamZ = camZ;

      const dNearSq = LOD_DISTANCES.NEAR_REAL_MAX * LOD_DISTANCES.NEAR_REAL_MAX;
      const dMidSq = LOD_DISTANCES.MID_IMPOSTOR_MAX * LOD_DISTANCES.MID_IMPOSTOR_MAX;
      const dFarSq = LOD_DISTANCES.FAR_IMPOSTOR_MAX * LOD_DISTANCES.FAR_IMPOSTOR_MAX;

      let nbNear = 0, nbMid = 0, nbFar = 0;
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        const dx = b.x - camX;
        const dy = b.y - camY;
        const dz = b.z - camZ;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq > dFarSq) continue;

        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, b.rotY, 0);
        dummy.scale.set(b.sx, b.sy, b.sz);
        dummy.updateMatrix();

        if (dSq < dNearSq) {
          bldgNearBodyIM.setMatrixAt(nbNear, dummy.matrix);
          bldgNearRoofIM.setMatrixAt(nbNear, dummy.matrix);
          nbNear++;
        } else if (dSq < dMidSq) {
          bldgMidImpostorIM.setMatrixAt(nbMid, dummy.matrix);
          nbMid++;
        } else {
          bldgFarImpostorIM.setMatrixAt(nbFar, dummy.matrix);
          nbFar++;
        }
      }

      bldgNearBodyIM.count = nbNear;
      bldgNearRoofIM.count = nbNear;
      bldgMidImpostorIM.count = nbMid;
      bldgFarImpostorIM.count = nbFar;
      bldgNearBodyIM.instanceMatrix.needsUpdate = true;
      bldgNearRoofIM.instanceMatrix.needsUpdate = true;
      bldgMidImpostorIM.instanceMatrix.needsUpdate = true;
      bldgFarImpostorIM.instanceMatrix.needsUpdate = true;

      let ntNear = 0, ntMid = 0, ntFar = 0;
      for (let i = 0; i < trees.length; i++) {
        const tr = trees[i];
        const dx = tr.x - camX;
        const dy = tr.y - camY;
        const dz = tr.z - camZ;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq > dFarSq) continue;

        dummy.position.set(tr.x, tr.y, tr.z);
        dummy.rotation.set(0, tr.rotY, 0);
        dummy.scale.set(tr.scale, tr.scale, tr.scale);
        dummy.updateMatrix();

        if (dSq < dNearSq) {
          treeNearTrunkIM.setMatrixAt(ntNear, dummy.matrix);
          treeNearCrownIM.setMatrixAt(ntNear, dummy.matrix);
          ntNear++;
        } else if (dSq < dMidSq) {
          treeMidImpostorIM.setMatrixAt(ntMid, dummy.matrix);
          ntMid++;
        } else {
          treeFarImpostorIM.setMatrixAt(ntFar, dummy.matrix);
          ntFar++;
        }
      }

      treeNearTrunkIM.count = ntNear;
      treeNearCrownIM.count = ntNear;
      treeMidImpostorIM.count = ntMid;
      treeFarImpostorIM.count = ntFar;
      treeNearTrunkIM.instanceMatrix.needsUpdate = true;
      treeNearCrownIM.instanceMatrix.needsUpdate = true;
      treeMidImpostorIM.instanceMatrix.needsUpdate = true;
      treeFarImpostorIM.instanceMatrix.needsUpdate = true;

      stats.nearRealBuildings = nbNear;
      stats.midImpostorBuildings = nbMid;
      stats.farImpostorBuildings = nbFar;
      stats.nearRealTrees = ntNear;
      stats.midImpostorTrees = ntMid;
      stats.farImpostorTrees = ntFar;
    }

    function update(cameraPos, force) {
      for (let i = 0; i < rings.length; i++) {
        updateClipmapRingMesh(rings[i], cameraPos.x, cameraPos.z, force);
      }
      updateLODInstances(cameraPos.x, cameraPos.y, cameraPos.z, force);
    }

    // Initialize centered at start camera position
    update(new THREE.Vector3(0, 5.5, -10), true);

    return {
      root: root,
      specs: CLIPMAP_SPECS,
      lodDistances: LOD_DISTANCES,
      stats: stats,
      sampleHeight: sampleTownTerrainHeight,
      update: update
    };
  }

  global.SkateClipmap = {
    CLIPMAP_SPECS: CLIPMAP_SPECS,
    LOD_DISTANCES: LOD_DISTANCES,
    sampleTownTerrainHeight: sampleTownTerrainHeight,
    createClipmapImpostorSystem: createClipmapImpostorSystem
  };
})(window);
