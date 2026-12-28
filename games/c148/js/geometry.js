// ============================================================================
// js/geometry.js
// RoomEnvironment (for PMREMGenerator), watertight RoundedBoxGeometry with
// 3x2 non-overlapping UV islands, beveled ExtrudeGeometry & LatheGeometry helpers
// ============================================================================
(function (global) {
  'use strict';

  // Official-style RoomEnvironment scene for THREE.PMREMGenerator.fromScene()
  class RoomEnvironment extends THREE.Scene {
    constructor() {
      super();
      const boxGeo = new THREE.BoxGeometry(1, 1, 1);
      boxGeo.deleteAttribute('uv');

      const roomMat = new THREE.MeshStandardMaterial({
        side: THREE.BackSide,
        color: ColorMath.oklchHexInt(0.30, 0.02, 75),
        metalness: 0.0,
        roughness: 0.85
      });
      const room = new THREE.Mesh(boxGeo, roomMat);
      room.scale.set(32, 24, 32);
      this.add(room);

      const makePanel = (L, C, h, intensity, pos, scl) => {
        const mat = new THREE.MeshBasicMaterial({
          color: ColorMath.oklchThreeColor(L, C, h).multiplyScalar(intensity)
        });
        const mesh = new THREE.Mesh(boxGeo, mat);
        mesh.position.set(pos[0], pos[1], pos[2]);
        mesh.scale.set(scl[0], scl[1], scl[2]);
        this.add(mesh);
      };

      // Warm sunlit clerestory & window emitters + cool skylight fill
      makePanel(0.92, 0.08, 82, 4.5, [0, 10.5, 0], [12, 0.3, 12]);
      makePanel(0.88, 0.11, 70, 3.8, [-14.5, 4.0, 3.0], [0.4, 8.0, 10.0]);
      makePanel(0.84, 0.10, 235, 3.2, [14.5, 5.0, -2.0], [0.4, 8.0, 10.0]);
      makePanel(0.90, 0.09, 95, 3.4, [0.0, 4.5, -14.8], [10.0, 7.0, 0.4]);
      makePanel(0.78, 0.12, 155, 2.2, [0.0, 2.5, 14.8], [8.0, 5.0, 0.4]);
      makePanel(0.65, 0.05, 68, 1.4, [0.0, -11.2, 0.0], [14.0, 0.3, 14.0]);
    }
  }

  // Watertight RoundedBoxGeometry with smooth C1 corner normals and a clean
  // 3x2 non-overlapping UV atlas so texture-space weathering masks never bleed
  // across opposite faces.
  function createRoundedBoxGeometry(width, height, depth, radius, bevelSegs, innerSegs) {
    const r = Math.min(radius || 0.06, width * 0.45, height * 0.45, depth * 0.45);
    const bSeg = Math.max(2, bevelSegs || 4);
    const mSeg = Math.max(2, innerSegs || 4);

    const hx = Math.max(0.0001, width * 0.5 - r);
    const hy = Math.max(0.0001, height * 0.5 - r);
    const hz = Math.max(0.0001, depth * 0.5 - r);

    function buildAxisCoords(halfTotal, halfCore) {
      const arr = [];
      const rim = halfTotal - halfCore;
      for (let i = 0; i < bSeg; i++) {
        const t = i / bSeg;
        arr.push(-halfTotal + rim * t);
      }
      for (let i = 0; i <= mSeg; i++) {
        const t = i / mSeg;
        arr.push(-halfCore + 2 * halfCore * t);
      }
      for (let i = 1; i <= bSeg; i++) {
        const t = i / bSeg;
        arr.push(halfCore + rim * t);
      }
      return arr;
    }

    const xs = buildAxisCoords(width * 0.5, hx);
    const ys = buildAxisCoords(height * 0.5, hy);
    const zs = buildAxisCoords(depth * 0.5, hz);

    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    // 6 faces mapped to (col, row) in 3x2 UV layout
    const faces = [
      { axis: 'z', sign: +1, uArr: xs, vArr: ys, uHalf: width * 0.5, vHalf: height * 0.5, wVal: depth * 0.5, col: 0, row: 1, flip: false },
      { axis: 'z', sign: -1, uArr: xs, vArr: ys, uHalf: width * 0.5, vHalf: height * 0.5, wVal: -depth * 0.5, col: 1, row: 1, flip: true },
      { axis: 'x', sign: +1, uArr: zs, vArr: ys, uHalf: depth * 0.5, vHalf: height * 0.5, wVal: width * 0.5, col: 2, row: 1, flip: true },
      { axis: 'x', sign: -1, uArr: zs, vArr: ys, uHalf: depth * 0.5, vHalf: height * 0.5, wVal: -width * 0.5, col: 0, row: 0, flip: false },
      { axis: 'y', sign: +1, uArr: xs, vArr: zs, uHalf: width * 0.5, vHalf: depth * 0.5, wVal: height * 0.5, col: 1, row: 0, flip: true },
      { axis: 'y', sign: -1, uArr: xs, vArr: zs, uHalf: width * 0.5, vHalf: depth * 0.5, wVal: -height * 0.5, col: 2, row: 0, flip: false }
    ];

    const pad = 0.012;
    let vertOffset = 0;

    for (let f = 0; f < faces.length; f++) {
      const face = faces[f];
      const nu = face.uArr.length;
      const nv = face.vArr.length;
      const uMinCell = face.col / 3 + pad;
      const uMaxCell = (face.col + 1) / 3 - pad;
      const vMinCell = face.row / 2 + pad;
      const vMaxCell = (face.row + 1) / 2 - pad;

      for (let iv = 0; iv < nv; iv++) {
        const cv = face.vArr[iv];
        const vNorm = (cv + face.vHalf) / (2 * face.vHalf);
        for (let iu = 0; iu < nu; iu++) {
          const cu = face.uArr[iu];
          const uNorm = (cu + face.uHalf) / (2 * face.uHalf);

          let qx = 0, qy = 0, qz = 0;
          if (face.axis === 'z') { qx = cu; qy = cv; qz = face.wVal; }
          else if (face.axis === 'x') { qx = face.wVal; qy = cv; qz = cu; }
          else { qx = cu; qy = face.wVal; qz = cv; }

          const cx = ColorMath.clamp(qx, -hx, hx);
          const cy = ColorMath.clamp(qy, -hy, hy);
          const cz = ColorMath.clamp(qz, -hz, hz);

          let dx = qx - cx;
          let dy = qy - cy;
          let dz = qz - cz;
          const len = Math.hypot(dx, dy, dz);

          let px, py, pz, nx, ny, nz;
          if (len > 1e-6) {
            nx = dx / len;
            ny = dy / len;
            nz = dz / len;
            px = cx + nx * r;
            py = cy + ny * r;
            pz = cz + nz * r;
          } else {
            px = qx; py = qy; pz = qz;
            nx = face.axis === 'x' ? face.sign : 0;
            ny = face.axis === 'y' ? face.sign : 0;
            nz = face.axis === 'z' ? face.sign : 0;
          }

          positions.push(px, py, pz);
          normals.push(nx, ny, nz);
          uvs.push(
            uMinCell + uNorm * (uMaxCell - uMinCell),
            vMinCell + vNorm * (vMaxCell - vMinCell)
          );
        }
      }

      for (let iv = 0; iv < nv - 1; iv++) {
        for (let iu = 0; iu < nu - 1; iu++) {
          const a = vertOffset + iv * nu + iu;
          const b = a + 1;
          const c = a + nu;
          const d = c + 1;
          if (!face.flip) {
            indices.push(a, b, d, a, d, c);
          } else {
            indices.push(a, d, b, a, c, d);
          }
        }
      }
      vertOffset += nu * nv;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  // Normalize ExtrudeGeometry UVs cleanly into [0, 1] x [0, 1] bounding box
  function normalizeExtrudeUVs(geo) {
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    const sx = Math.max(0.001, bb.max.x - bb.min.x);
    const sy = Math.max(0.001, bb.max.y - bb.min.y);
    for (let i = 0; i < pos.count; i++) {
      const u = (pos.getX(i) - bb.min.x) / sx;
      const v = (pos.getY(i) - bb.min.y) / sy;
      uv.setXY(i, u, v);
    }
    uv.needsUpdate = true;
    return geo;
  }

  // Gothic / Roman arched crown molding for bookshelves & stained-glass window
  function createArchFrameGeometry(outerW, outerH, innerW, innerH, depth, bevel) {
    const shape = new THREE.Shape();
    const hw = outerW * 0.5;
    shape.moveTo(-hw, 0);
    shape.lineTo(-hw, outerH - hw);
    shape.absarc(0, outerH - hw, hw, Math.PI, 0, true);
    shape.lineTo(hw, 0);
    shape.closePath();

    const hole = new THREE.Path();
    const ihw = innerW * 0.5;
    hole.moveTo(-ihw, 0.05);
    hole.lineTo(-ihw, innerH - ihw);
    hole.absarc(0, innerH - ihw, ihw, Math.PI, 0, true);
    hole.lineTo(ihw, 0.05);
    hole.closePath();
    shape.holes.push(hole);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: depth,
      bevelEnabled: true,
      bevelThickness: bevel || 0.04,
      bevelSize: bevel || 0.04,
      bevelSegments: 4,
      curveSegments: 28
    });
    geo.center();
    return normalizeExtrudeUVs(geo);
  }

  // Individual feather-blade geometry for the Stained Glass Wings
  function createWingFeatherGeometry(length, width, thickness) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(length * 0.28, width * 0.65, length * 0.72, width * 0.55, length, 0.04);
    shape.bezierCurveTo(length * 0.74, -width * 0.45, length * 0.25, -width * 0.40, 0, 0);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness || 0.05,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 3,
      curveSegments: 24
    });
    return normalizeExtrudeUVs(geo);
  }

  // Turned wooden baluster leg (LatheGeometry, 28 segments)
  function createBalusterLegGeometry(height, maxRadius) {
    const pts = [];
    const steps = 26;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = t * height;
      const profile =
        0.52 +
        0.32 * Math.sin(t * Math.PI) +
        0.16 * Math.sin(t * Math.PI * 5.0) * (1 - 0.4 * t);
      pts.push(new THREE.Vector2(Math.max(0.03, maxRadius * profile), y));
    }
    return new THREE.LatheGeometry(pts, 28);
  }

  // Fluffy billowy Dust Mound (LatheGeometry, 28 radial segments)
  function createDustMoundGeometry(radius, height) {
    const pts = [new THREE.Vector2(0.001, height)];
    const steps = 20;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps; // 0 top -> 1 base
      const r = radius * (Math.sin(t * Math.PI * 0.54) + 0.08 * Math.sin(t * Math.PI * 3.0));
      const y = height * Math.cos(t * Math.PI * 0.5) * (1 + 0.06 * Math.sin(t * Math.PI * 4.0));
      pts.push(new THREE.Vector2(Math.max(0.01, r), Math.max(0, y)));
    }
    pts.push(new THREE.Vector2(0.001, 0));
    return new THREE.LatheGeometry(pts, 28);
  }

  // Brass hose nozzle (LatheGeometry, 28 segments)
  function createBrassNozzleGeometry() {
    const pts = [
      new THREE.Vector2(0.028, 0.42),
      new THREE.Vector2(0.042, 0.40),
      new THREE.Vector2(0.036, 0.34),
      new THREE.Vector2(0.058, 0.25),
      new THREE.Vector2(0.078, 0.22),
      new THREE.Vector2(0.078, 0.17),
      new THREE.Vector2(0.062, 0.14),
      new THREE.Vector2(0.066, 0.04),
      new THREE.Vector2(0.055, 0.0)
    ];
    return new THREE.LatheGeometry(pts, 28);
  }

  // Courtyard stone planter urn (LatheGeometry, 28 segments)
  function createPlanterUrnGeometry(radius, height) {
    const pts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(radius * 0.72, 0),
      new THREE.Vector2(radius * 0.65, height * 0.16),
      new THREE.Vector2(radius * 0.88, height * 0.55),
      new THREE.Vector2(radius * 1.02, height * 0.86),
      new THREE.Vector2(radius * 1.08, height * 0.94),
      new THREE.Vector2(radius * 1.00, height),
      new THREE.Vector2(radius * 0.84, height),
      new THREE.Vector2(radius * 0.80, height * 0.86),
      new THREE.Vector2(0.01, height * 0.84)
    ];
    return new THREE.LatheGeometry(pts, 28);
  }

  global.GeometryKit = {
    RoomEnvironment: RoomEnvironment,
    createRoundedBoxGeometry: createRoundedBoxGeometry,
    normalizeExtrudeUVs: normalizeExtrudeUVs,
    createArchFrameGeometry: createArchFrameGeometry,
    createWingFeatherGeometry: createWingFeatherGeometry,
    createBalusterLegGeometry: createBalusterLegGeometry,
    createDustMoundGeometry: createDustMoundGeometry,
    createBrassNozzleGeometry: createBrassNozzleGeometry,
    createPlanterUrnGeometry: createPlanterUrnGeometry
  };
})(window);
