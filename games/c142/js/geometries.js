/* ============================================================================
 * geometries.js
 * Smooth beveled, rounded, and high-subdivision (>=24 segments) 3D geometry
 * builders. Zero raw BoxGeometry or low-poly spheres on hero/gameplay objects.
 * ============================================================================ */
(function (global) {
  'use strict';

  // True 3D RoundedBoxGeometry with smooth spherical corners & cylindrical edges
  function createRoundedBoxGeometry(width, height, depth, radius, smoothness) {
    const segs = Math.max(3, smoothness || 4);
    const rx = Math.min(radius, width * 0.48, height * 0.48, depth * 0.48);
    const hx = Math.max(0.0001, width * 0.5 - rx);
    const hy = Math.max(0.0001, height * 0.5 - rx);
    const hz = Math.max(0.0001, depth * 0.5 - rx);

    // Subdivide a cube and project onto a rounded-box signed surface
    const grid = segs * 4;
    const geom = new THREE.BoxGeometry(1, 1, 1, grid, grid, grid);
    const pos = geom.attributes.position;
    const norm = geom.attributes.normal;
    const uv = geom.attributes.uv;

    const v = new THREE.Vector3();
    const n = new THREE.Vector3();

    for (let i = 0; i < pos.count; i++) {
      // Map unit cube [-0.5, 0.5] to inner core + rounded shell
      const ux = pos.getX(i) * 2; // [-1, 1]
      const uy = pos.getY(i) * 2;
      const uz = pos.getZ(i) * 2;

      // Distribute points smoothly across flat core and corner fillets
      const sx = ux < 0 ? -1 : 1;
      const sy = uy < 0 ? -1 : 1;
      const sz = uz < 0 ? -1 : 1;
      const ax = Math.abs(ux);
      const ay = Math.abs(uy);
      const az = Math.abs(uz);

      // Threshold where flat face transitions into rounded fillet
      const tx = width > 0 ? hx / (width * 0.5) : 0.7;
      const ty = height > 0 ? hy / (height * 0.5) : 0.7;
      const tz = depth > 0 ? hz / (depth * 0.5) : 0.7;

      let cx = ax <= tx ? (tx > 0 ? (ax / tx) * hx : 0) : hx;
      let cy = ay <= ty ? (ty > 0 ? (ay / ty) * hy : 0) : hy;
      let cz = az <= tz ? (tz > 0 ? (az / tz) * hz : 0) : hz;

      const ox = ax > tx ? (ax - tx) / Math.max(0.0001, 1 - tx) : 0;
      const oy = ay > ty ? (ay - ty) / Math.max(0.0001, 1 - ty) : 0;
      const oz = az > tz ? (az - tz) / Math.max(0.0001, 1 - tz) : 0;

      n.set(sx * ox, sy * oy, sz * oz);
      if (n.lengthSq() < 1e-8) {
        // Pure flat face normal
        if (ax >= ay && ax >= az) n.set(sx, 0, 0);
        else if (ay >= ax && ay >= az) n.set(0, sy, 0);
        else n.set(0, 0, sz);
        v.set(sx * cx, sy * cy, sz * cz).addScaledVector(n, rx);
      } else {
        n.normalize();
        v.set(sx * cx, sy * cy, sz * cz).addScaledVector(n, rx);
      }

      pos.setXYZ(i, v.x, v.y, v.z);
      norm.setXYZ(i, n.x, n.y, n.z);

      // Clean tri-planar style UV scaling
      if (Math.abs(n.x) > 0.65) {
        uv.setXY(i, (v.z / depth + 0.5), (v.y / height + 0.5));
      } else if (Math.abs(n.y) > 0.65) {
        uv.setXY(i, (v.x / width + 0.5), (v.z / depth + 0.5));
      } else {
        uv.setXY(i, (v.x / width + 0.5), (v.y / height + 0.5));
      }
    }

    pos.needsUpdate = true;
    norm.needsUpdate = true;
    uv.needsUpdate = true;
    geom.computeBoundingSphere();
    return geom;
  }

  // Beveled Gabled House Wall ExtrudeGeometry
  function createBeveledHouseBodyGeometry(width, wallH, peakRise, depth, bevel) {
    const hw = width * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, 0);
    shape.lineTo(hw, 0);
    shape.lineTo(hw, wallH);
    shape.lineTo(0, wallH + peakRise);
    shape.lineTo(-hw, wallH);
    shape.closePath();

    const bv = bevel !== undefined ? bevel : 0.12;
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.2, depth - bv * 2),
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: bv,
      bevelThickness: bv
    });
    geom.translate(0, 0, -(depth - bv * 2) * 0.5);
    geom.computeVertexNormals();
    return geom;
  }

  // Beveled Overhanging Gabled Roof ExtrudeGeometry
  function createBeveledRoofGeometry(width, peakRise, thickness, depth, bevel) {
    const hw = width * 0.5;
    const slopeAngle = Math.atan2(peakRise, hw);
    const perpY = thickness / Math.cos(slopeAngle);

    const shape = new THREE.Shape();
    shape.moveTo(-hw, 0);
    shape.lineTo(0, peakRise);
    shape.lineTo(hw, 0);
    shape.lineTo(hw, perpY);
    shape.lineTo(0, peakRise + perpY);
    shape.lineTo(-hw, perpY);
    shape.closePath();

    const bv = bevel !== undefined ? bevel : 0.08;
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.2, depth - bv * 2),
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: bv,
      bevelThickness: bv
    });
    geom.translate(0, 0, -(depth - bv * 2) * 0.5);
    geom.computeVertexNormals();
    return geom;
  }

  // Beveled Curved Shop Awning ExtrudeGeometry
  function createAwningGeometry(width, dropH, projD) {
    const shape = new THREE.Shape();
    shape.moveTo(0, dropH);
    shape.quadraticCurveTo(projD * 0.55, dropH * 0.78, projD, 0.18);
    shape.lineTo(projD, 0);
    shape.lineTo(projD - 0.14, 0);
    shape.quadraticCurveTo(projD * 0.5, dropH * 0.62, 0, dropH - 0.14);
    shape.closePath();

    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.2, width - 0.12),
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.05,
      bevelThickness: 0.05
    });
    geom.translate(0, 0, -(width - 0.12) * 0.5);
    // Rotate so width is along Z or X cleanly (default: width along X, projects +Z)
    geom.rotateY(Math.PI * 0.5);
    geom.computeVertexNormals();
    return geom;
  }

  // LatheGeometry helper with >=28 radial segments
  function createLatheFromPairs(pairs, radialSegs) {
    const pts = pairs.map(function (p) {
      return new THREE.Vector2(Math.max(0.0001, p[0]), p[1]);
    });
    const geom = new THREE.LatheGeometry(pts, Math.max(24, radialSegs || 28));
    geom.computeVertexNormals();
    return geom;
  }

  // High-subdivision Lathe Tree Trunk (28 radial segments)
  function createTreeTrunkGeometry(height, baseR, topR) {
    return createLatheFromPairs([
      [baseR * 1.32, 0],
      [baseR * 1.08, height * 0.16],
      [baseR * 0.88, height * 0.45],
      [topR * 1.06, height * 0.78],
      [topR, height],
      [0.001, height + 0.04]
    ], 28);
  }

  // High-subdivision Lathe Streetlamp Post (28 radial segments)
  function createLampPostGeometry(height) {
    return createLatheFromPairs([
      [0.26, 0],
      [0.24, 0.25],
      [0.16, 0.42],
      [0.14, 0.85],
      [0.09, 1.15],
      [0.075, height - 0.2],
      [0.13, height - 0.08],
      [0.18, height],
      [0.001, height + 0.02]
    ], 28);
  }

  // Rounded Delivery Van Body ExtrudeGeometry
  function createVanBodyGeometry(length, height, width) {
    const hl = length * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(-hl, 0.28);
    shape.lineTo(hl - 0.35, 0.28);
    shape.quadraticCurveTo(hl, 0.28, hl, 0.62);
    shape.lineTo(hl, height * 0.52);
    shape.quadraticCurveTo(hl - 0.08, height * 0.62, hl - 0.52, height * 0.90);
    shape.quadraticCurveTo(hl - 0.72, height, hl - 1.05, height);
    shape.lineTo(-hl + 0.28, height);
    shape.quadraticCurveTo(-hl, height, -hl, height - 0.28);
    shape.closePath();

    const bv = 0.14;
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.3, width - bv * 2),
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: bv,
      bevelThickness: bv
    });
    geom.translate(0, 0, -(width - bv * 2) * 0.5);
    geom.computeVertexNormals();
    return geom;
  }

  // Closed Parcel Mesh Factory (3 distinct silhouettes matching street branches)
  function createClosedParcelMesh(parcelType, mats) {
    const group = new THREE.Group();
    if (parcelType === 'ROUND_HATBOX') {
      // Left Dog Alley parcel: plump round ribboned hatbox (Lathe 28 segs)
      const drum = new THREE.Mesh(
        createLatheFromPairs([
          [0.001, 0],
          [0.28, 0],
          [0.30, 0.04],
          [0.30, 0.30],
          [0.325, 0.31],
          [0.325, 0.39],
          [0.29, 0.41],
          [0.001, 0.41]
        ], 28),
        mats.mat_parcel_berry
      );
      drum.castShadow = true;
      drum.receiveShadow = true;
      group.add(drum);

      const bow = new THREE.Mesh(
        new THREE.TorusGeometry(0.11, 0.032, 16, 28),
        mats.mat_accent_gold
      );
      bow.rotation.x = Math.PI * 0.5;
      bow.position.y = 0.42;
      group.add(bow);
    } else if (parcelType === 'LONG_TUBE') {
      // Right Drone Arcade parcel: beveled turquoise cylindrical case (28 segs)
      const tube = new THREE.Mesh(
        createLatheFromPairs([
          [0.001, -0.36],
          [0.16, -0.36],
          [0.18, -0.31],
          [0.18, 0.31],
          [0.16, 0.36],
          [0.001, 0.36]
        ], 28),
        mats.mat_parcel_turquoise
      );
      tube.rotation.z = Math.PI * 0.5;
      tube.position.y = 0.19;
      tube.castShadow = true;
      tube.receiveShadow = true;
      group.add(tube);

      const strap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.192, 0.192, 0.12, 28),
        mats.mat_accent_gold
      );
      strap.rotation.z = Math.PI * 0.5;
      strap.position.y = 0.19;
      group.add(strap);
    } else {
      // Center Van Ave default: beveled kraft carton + ribbon band
      const box = new THREE.Mesh(
        createRoundedBoxGeometry(0.58, 0.42, 0.50, 0.06, 3),
        mats.mat_parcel_kraft
      );
      box.position.y = 0.21;
      box.castShadow = true;
      box.receiveShadow = true;
      group.add(box);

      const band = new THREE.Mesh(
        createRoundedBoxGeometry(0.60, 0.44, 0.11, 0.02, 2),
        mats.mat_fabric_awning
      );
      band.position.y = 0.21;
      group.add(band);
    }
    group.userData.parcelType = parcelType;
    return group;
  }

  // Opened Empty Box Mesh Factory (Accumulation 1: stacked at delivered porches!)
  function createOpenEmptyBoxMesh(mats, variantIdx) {
    const group = new THREE.Group();
    const bodyMat = variantIdx % 3 === 1
      ? mats.mat_parcel_berry
      : variantIdx % 3 === 2
        ? mats.mat_parcel_turquoise
        : mats.mat_parcel_kraft;

    const w = 0.62;
    const h = 0.38;
    const d = 0.54;
    const wallT = 0.055;

    // Bottom + 4 walls forming an unmistakably open hollow carton!
    const bottom = new THREE.Mesh(createRoundedBoxGeometry(w, wallT, d, 0.015, 2), bodyMat);
    bottom.position.y = wallT * 0.5;
    group.add(bottom);

    const wallFBGeo = createRoundedBoxGeometry(w, h, wallT, 0.018, 2);
    const frontW = new THREE.Mesh(wallFBGeo, bodyMat);
    frontW.position.set(0, h * 0.5, d * 0.5 - wallT * 0.5);
    frontW.castShadow = true;
    frontW.receiveShadow = true;
    const backW = new THREE.Mesh(wallFBGeo, bodyMat);
    backW.position.set(0, h * 0.5, -d * 0.5 + wallT * 0.5);
    backW.castShadow = true;
    group.add(frontW, backW);

    const wallLRGeo = createRoundedBoxGeometry(wallT, h, d - wallT * 2, 0.018, 2);
    const leftW = new THREE.Mesh(wallLRGeo, bodyMat);
    leftW.position.set(-w * 0.5 + wallT * 0.5, h * 0.5, 0);
    leftW.castShadow = true;
    const rightW = new THREE.Mesh(wallLRGeo, bodyMat);
    rightW.position.set(w * 0.5 - wallT * 0.5, h * 0.5, 0);
    rightW.castShadow = true;
    group.add(leftW, rightW);

    // 4 Open folded-out cardboard flaps around top rim
    const flapFBGeo = createRoundedBoxGeometry(w * 0.94, 0.035, 0.22, 0.01, 2);
    const flapF = new THREE.Mesh(flapFBGeo, mats.mat_parcel_kraft);
    flapF.position.set(0, h + 0.03, d * 0.5 + 0.08);
    flapF.rotation.x = 0.55;
    flapF.castShadow = true;
    const flapB = new THREE.Mesh(flapFBGeo, mats.mat_parcel_kraft);
    flapB.position.set(0, h + 0.03, -d * 0.5 - 0.08);
    flapB.rotation.x = -0.52;
    group.add(flapF, flapB);

    const flapLRGeo = createRoundedBoxGeometry(0.20, 0.035, d * 0.90, 0.01, 2);
    const flapL = new THREE.Mesh(flapLRGeo, mats.mat_parcel_kraft);
    flapL.position.set(-w * 0.5 - 0.07, h + 0.03, 0);
    flapL.rotation.z = 0.58;
    const flapR = new THREE.Mesh(flapLRGeo, mats.mat_parcel_kraft);
    flapR.position.set(w * 0.5 + 0.07, h + 0.03, 0);
    flapR.rotation.z = -0.58;
    group.add(flapL, flapR);

    return group;
  }

  // Low-poly solid 3D impostor geometries (NON-billboard solid 3D volumes!)
  function createSolidBuildingImpostorMidGeometry() {
    // 10-triangle gabled solid house prism (clean 3D massing block, zero flat plates)
    const shape = new THREE.Shape();
    shape.moveTo(-0.5, 0);
    shape.lineTo(0.5, 0);
    shape.lineTo(0.5, 0.72);
    shape.lineTo(0, 1.05);
    shape.lineTo(-0.5, 0.72);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: 1.0,
      bevelEnabled: false,
      steps: 1
    });
    g.translate(0, 0, -0.5);
    g.computeVertexNormals();
    return g;
  }

  function createSolidBuildingImpostorFarGeometry() {
    // Ultra-low-poly 5-sided pitched silhouette solid block for distant fog horizon
    const g = new THREE.CylinderGeometry(0.56, 0.68, 1.0, 5, 1);
    g.translate(0, 0.5, 0);
    g.computeVertexNormals();
    return g;
  }

  function createSolidTreeImpostorMidGeometry() {
    // 8-segment tapered solid canopy + stem lathe proxy (solid 3D volume, not sprite)
    const pts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.14, 0),
      new THREE.Vector2(0.12, 0.28),
      new THREE.Vector2(0.52, 0.32),
      new THREE.Vector2(0.42, 0.72),
      new THREE.Vector2(0.18, 0.96),
      new THREE.Vector2(0.01, 1.04)
    ];
    const g = new THREE.LatheGeometry(pts, 8);
    g.computeVertexNormals();
    return g;
  }

  function createSolidTreeImpostorFarGeometry() {
    // 5-segment pyramidal grove mass solid proxy for distant horizon rings
    const g = new THREE.ConeGeometry(0.52, 1.02, 5, 1);
    g.translate(0, 0.51, 0);
    g.computeVertexNormals();
    return g;
  }

  global.SkateGeometries = {
    createRoundedBoxGeometry: createRoundedBoxGeometry,
    createBeveledHouseBodyGeometry: createBeveledHouseBodyGeometry,
    createBeveledRoofGeometry: createBeveledRoofGeometry,
    createAwningGeometry: createAwningGeometry,
    createLatheFromPairs: createLatheFromPairs,
    createTreeTrunkGeometry: createTreeTrunkGeometry,
    createLampPostGeometry: createLampPostGeometry,
    createVanBodyGeometry: createVanBodyGeometry,
    createClosedParcelMesh: createClosedParcelMesh,
    createOpenEmptyBoxMesh: createOpenEmptyBoxMesh,
    createSolidBuildingImpostorMidGeometry: createSolidBuildingImpostorMidGeometry,
    createSolidBuildingImpostorFarGeometry: createSolidBuildingImpostorFarGeometry,
    createSolidTreeImpostorMidGeometry: createSolidTreeImpostorMidGeometry,
    createSolidTreeImpostorFarGeometry: createSolidTreeImpostorFarGeometry
  };
})(window);
