// ============================================================================
// True 3D Twilight Waterside Pond Environment (4-Layer Spatial Depth)
// - Layer 4: 48x32 Sky Dome, Hazy Moon & Dual Halo, 3 Night Cloud Layers, 110 Twinkling Stars, 2 FBM Mountain Ridges
// - Layer 3: 3 Weeping Willows (Tube trunks + hanging curtains), 5 Waterside Broadleaf Trees, 4 Drifting Mist Ribbons
// - Layer 2: Bathymetric Pond Bed (-2.15m..-0.08m), Dynamic 3-Wave Fresnel Water with Analytical Normals,
//            Organic Mud/Grass Shore Bank, 14 Wooden Stakes, 4x18 Polyhedral Fissured Rocks + 10 3D Moss Cushions,
//            75 Varied Pebbles, 8 Clumped Cattail Colonies (84 Curved Stems, 38 Velvet Spikes + Male Tips, 180 Twisted Blades),
//            220 Bank Grass Tufts, 16 Kakitsubata Irises, 42 Sculpted Decor Pads + 5 Blush Waterlily Buds,
//            4 Architectural Waterside Lanterns (Foundation Stone, Octagonal Post, Lattice Firebox, Swept Pagoda Roof, 4 PointLights)
// - Layer 1: Foreground 4-Corner Backlit Sedge & Hanging Willow Frond Framing (Unobstructed Stage & No-Op Raycast)
// ============================================================================
(function () {
  'use strict';

  const { PALETTE, oklchToRgb, oklchToHexInt } = window.GameConfig;

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function smoothstep(e0, e1, x) {
    const t = clamp01((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function noopRaycast() {}

  // Deterministic PRNG for reproducible natural layouts
  function createRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // Cupped, rimmed, radial-veined 3D sculpted lily pad geometry (shared generator for decor & foreground pads)
  function createCuppedPadGeometry(radius, radialSegs, ringSegs) {
    const notchHalf = 0.20;
    const span = Math.PI * 2 - notchHalf * 2;
    const positions = [];
    const normals = [];
    const uvs = [];
    const colors = [];
    const indices = [];

    // Build top surface rings (r=0..radius) + outer rolled rim + bottom surface
    const totalRings = ringSegs + 2; // ringSegs top, +1 outer rim edge, +1 bottom outer
    for (let ir = 0; ir <= totalRings; ir++) {
      let t, isRim, isBottom;
      if (ir <= ringSegs) {
        t = ir / ringSegs;
        isRim = false;
        isBottom = false;
      } else if (ir === ringSegs + 1) {
        t = 1.012;
        isRim = true;
        isBottom = false;
      } else {
        t = 0.96;
        isRim = false;
        isBottom = true;
      }

      for (let ia = 0; ia <= radialSegs; ia++) {
        const uAng = ia / radialSegs;
        const ang = notchHalf + uAng * span;
        const wave = 1.0 + 0.032 * Math.sin(ang * 7.0 + 0.4) + 0.018 * Math.cos(ang * 11.0 - 0.7);
        const r = radius * Math.min(1.015, t) * (t > 0.1 ? lerp(1.0, wave, t) : 1.0);

        const px = Math.cos(ang) * r;
        const pz = Math.sin(ang) * r;

        const tClamped = Math.min(1, t);
        const cupY = 0.046 * Math.pow(tClamped, 2.35);
        const spoke13 = Math.pow(Math.abs(Math.cos(ang * 6.5)), 12);
        const veinY = spoke13 * 0.006 * tClamped * (1 - tClamped * 0.35);

        let py;
        if (isBottom) {
          py = cupY - 0.042;
        } else if (isRim) {
          py = cupY + 0.006 - 0.018;
        } else {
          py = cupY + veinY;
        }

        positions.push(px, py, pz);
        normals.push(0, isBottom ? -1 : 1, 0);
        uvs.push(0.5 + (px / (radius * 1.05)) * 0.48, 0.5 + (pz / (radius * 1.05)) * 0.48);

        // Subtle center-to-rim botanical vertex tint
        const rimMix = smoothstep(0.66, 1.0, tClamped);
        colors.push(
          lerp(1.02, 0.92, rimMix),
          lerp(1.04, 0.80, rimMix),
          lerp(0.98, 0.74, rimMix)
        );
      }
    }

    const stride = radialSegs + 1;
    for (let ir = 0; ir < totalRings; ir++) {
      for (let ia = 0; ia < radialSegs; ia++) {
        const a = ir * stride + ia;
        const b = a + 1;
        const c = (ir + 1) * stride + ia;
        const d = c + 1;
        // ang increases from +X toward +Z (clockwise from +Y), so (a, d, c) and (a, b, d) face +Y upward!
        indices.push(a, d, c);
        indices.push(a, b, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Sculpted angular polyhedral shoreline rock with plane fractures, wet waterline darkening & top moss vertex colors
  function createPolyhedralRockGeometry(seed, flatScaleY) {
    const rng = createRng(seed);
    const geo = new THREE.IcosahedronGeometry(1.0, 3);
    const pos = geo.attributes.position;

    // 8 random fracture cleavage planes
    const planes = [];
    for (let p = 0; p < 8; p++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi) * 0.85 + 0.1;
      const nz = Math.sin(phi) * Math.sin(theta);
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      planes.push({
        nx: nx / len,
        ny: ny / len,
        nz: nz / len,
        dist: 0.58 + rng() * 0.26
      });
    }

    const sx = 0.88 + rng() * 0.34;
    const sy = (flatScaleY || 0.64) * (0.85 + rng() * 0.30);
    const sz = 0.86 + rng() * 0.34;
    const phaseA = rng() * 6.28;
    const phaseB = rng() * 6.28;

    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i);
      let vy = pos.getY(i);
      let vz = pos.getZ(i);

      // Soft plane slicing for crisp angular geological facets & ledges
      for (let p = 0; p < planes.length; p++) {
        const pl = planes[p];
        const dot = vx * pl.nx + vy * pl.ny + vz * pl.nz;
        if (dot > pl.dist) {
          const excess = (dot - pl.dist) * 0.76;
          vx -= pl.nx * excess;
          vy -= pl.ny * excess;
          vz -= pl.nz * excess;
        }
      }

      // Craggy micro-ridge & cleavage groove
      const groove = Math.abs(Math.sin(vx * 3.8 + vz * 2.9 + phaseA));
      const crag = 0.94 + 0.11 * Math.cos(vy * 5.2 + vx * 2.4 + phaseB) - (groove < 0.14 ? (0.14 - groove) * 0.45 : 0);

      vx *= sx * crag;
      vy *= sy * crag;
      vz *= sz * crag;

      // Flatten mud-buried base
      if (vy < -0.34) {
        vy = -0.34 + (vy + 0.34) * 0.22;
      }

      pos.setXYZ(i, vx, vy, vz);
    }

    geo.computeVertexNormals();

    // Generate UV spherical/triplanar approximation + Vertex Colors (wet dark waterline + mossy top)
    const norm = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const uvs = new Float32Array(pos.count * 2);
    const mossRgb = oklchToRgb(0.42, 0.135, 136);

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const ny = norm.getY(i);

      uvs[i * 2] = (vx + vz) * 0.45 + 0.5;
      uvs[i * 2 + 1] = vy * 0.65 + (vx - vz) * 0.25 + 0.5;

      // Waterline soaking: dark wet stone near base (vy < 0.04)
      const wetFactor = lerp(0.36, 1.08, smoothstep(-0.16, 0.12, vy));
      // Top moss accumulation on upward-facing facets above waterline
      const mossAmt = smoothstep(0.50, 0.84, ny) * smoothstep(0.02, 0.18, vy);

      const baseR = wetFactor;
      const baseG = wetFactor * 1.01;
      const baseB = wetFactor * 1.03;

      colors[i * 3] = lerp(baseR, (mossRgb.r / 255) * 1.35, mossAmt * 0.78);
      colors[i * 3 + 1] = lerp(baseG, (mossRgb.g / 255) * 1.35, mossAmt * 0.78);
      colors[i * 3 + 2] = lerp(baseB, (mossRgb.b / 255) * 1.35, mossAmt * 0.78);
    }

    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }

  // Arching V-creased & twisted cattail/reed ribbon blade geometry
  function createArchingBladeGeometry(length, baseWidth, archDrop, twistRad) {
    const segsL = 12;
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let il = 0; il <= segsL; il++) {
      const t = il / segsL;
      const y = length * (t - 0.34 * Math.pow(t, 2.5)) * (1 - archDrop * 0.18);
      const xOut = archDrop * length * 0.52 * Math.pow(t, 1.85);
      const w = baseWidth * (1 - Math.pow(t, 1.45) * 0.93) * (0.72 + 0.28 * Math.sin(Math.min(1, t * 4) * Math.PI * 0.5));
      const vCrease = w * 0.26 * (1 - t * 0.6);
      const tw = twistRad * t;
      const cosT = Math.cos(tw);
      const sinT = Math.sin(tw);

      // 3 vertices across width: left (-w), midrib (0, raised crease), right (+w)
      const offsets = [
        [-w, 0],
        [0, vCrease],
        [w, 0]
      ];
      for (let iw = 0; iw < 3; iw++) {
        const localZ = offsets[iw][0];
        const localX = offsets[iw][1];
        const rx = xOut + localX * cosT - localZ * sinT;
        const rz = localX * sinT + localZ * cosT;
        positions.push(rx, y, rz);
        uvs.push(iw * 0.5, t);
      }
    }

    for (let il = 0; il < segsL; il++) {
      const row0 = il * 3;
      const row1 = (il + 1) * 3;
      for (let iw = 0; iw < 2; iw++) {
        const a = row0 + iw;
        const b = row0 + iw + 1;
        const c = row1 + iw;
        const d = row1 + iw + 1;
        indices.push(a, c, d);
        indices.push(a, d, b);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Multi-blade shore grass tuft (4 fanning curved blades in 1 draw-efficient mesh)
  function createGrassTuftGeometry() {
    const positions = [];
    const uvs = [];
    const indices = [];
    const bladeCount = 5;
    const segs = 5;
    let vOffset = 0;

    for (let b = 0; b < bladeCount; b++) {
      const yaw = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.35;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const h = 0.42 + (b % 3) * 0.13;
      const lean = 0.16 + (b % 2) * 0.09;
      const w0 = 0.036;

      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const py = h * (t - 0.18 * t * t);
        const rOut = 0.02 + lean * t * t;
        const w = w0 * (1 - t * 0.92);

        const lx0 = rOut * cosY - (-w) * sinY;
        const lz0 = rOut * sinY + (-w) * cosY;
        const lx1 = rOut * cosY - w * sinY;
        const lz1 = rOut * sinY + w * cosY;

        positions.push(lx0, py, lz0, lx1, py, lz1);
        uvs.push(0, t, 1, t);
      }

      for (let s = 0; s < segs; s++) {
        const a = vOffset + s * 2;
        const b1 = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, d, a, d, b1);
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

  // Distant FBM mountain / forested hill silhouette ribbon
  function createRidgeSilhouetteGeometry(width, zPos, segs, minH, maxH, seedOffset, dipX, dipDepth) {
    const positions = [];
    const colors = [];
    const indices = [];

    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const x = (u - 0.5) * width;
      const n =
        0.50 * Math.sin(x * 0.11 + seedOffset) +
        0.28 * Math.cos(x * 0.23 - seedOffset * 1.4) +
        0.14 * Math.sin(x * 0.47 + seedOffset * 2.1) +
        0.08 * Math.cos(x * 0.89 + seedOffset * 0.7);
      const normN = clamp01(0.5 + n * 0.55);
      let h = lerp(minH, maxH, normN);

      // Carve a graceful scenic mountain saddle under the moon vista
      if (dipX !== undefined) {
        const distDip = Math.abs(x - dipX);
        const dipMask = 1 - smoothstep(1.5, 8.5, distDip);
        h -= dipDepth * dipMask;
      }
      // Gently taper extreme outer edges
      const edgeFade = 1 - smoothstep(0.78, 1.0, Math.abs(u - 0.5) * 2);
      h = Math.max(0.35, h * (0.45 + 0.55 * edgeFade));

      positions.push(x, -1.2, zPos);
      colors.push(0.52, 0.56, 0.62);

      positions.push(x, h, zPos);
      colors.push(1.0, 1.04, 1.10);
    }

    for (let i = 0; i < segs; i++) {
      const b0 = i * 2;
      const t0 = b0 + 1;
      const b1 = b0 + 2;
      const t1 = b0 + 3;
      indices.push(b0, b1, t1, b0, t1, t0);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function buildPondEnvironment(scene, textures) {
    const envGroup = new THREE.Group();
    scene.add(envGroup);
    const rng = createRng(2026134);

    // ========================================================================
    // LAYER 4: 48x32 Twilight Sky Dome, Hazy Moon + Halo, Clouds, 110 Stars & 2 Mountain Ridges
    // ========================================================================
    const skyGeo = new THREE.SphereGeometry(58, 48, 32);
    const posAttr = skyGeo.attributes.position;
    const skyColors = new Float32Array(posAttr.count * 3);
    const cZenith = oklchToRgb(0.12, 0.048, 262);
    const cMid = oklchToRgb(0.19, 0.058, 248);
    const cHorizon = oklchToRgb(0.28, 0.064, 224);
    const cMoonGlow = oklchToRgb(0.38, 0.055, 228);

    const moonDir = new THREE.Vector3(-9.8, 3.05, -45.5).normalize();
    const tmpDir = new THREE.Vector3();

    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      tmpDir.set(vx, vy, vz).normalize();

      const t = clamp01((vy + 2.0) / 36.0);
      let r, g, b;
      if (t < 0.28) {
        const k = t / 0.28;
        r = lerp(cHorizon.r, cMid.r, k);
        g = lerp(cHorizon.g, cMid.g, k);
        b = lerp(cHorizon.b, cMid.b, k);
      } else {
        const k = (t - 0.28) / 0.72;
        r = lerp(cMid.r, cZenith.r, k);
        g = lerp(cMid.g, cZenith.g, k);
        b = lerp(cMid.b, cZenith.b, k);
      }

      const moonAlign = Math.max(0, tmpDir.dot(moonDir));
      const aura = Math.pow(moonAlign, 10) * 0.52;
      r = lerp(r, cMoonGlow.r, aura);
      g = lerp(g, cMoonGlow.g, aura);
      b = lerp(b, cMoonGlow.b, aura);

      skyColors[i * 3] = r / 255;
      skyColors[i * 3 + 1] = g / 255;
      skyColors[i * 3 + 2] = b / 255;
    }
    skyGeo.setAttribute('color', new THREE.BufferAttribute(skyColors, 3));

    const matSkyDome = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      fog: false
    });
    matSkyDome.name = 'matSkyDome';
    envGroup.add(new THREE.Mesh(skyGeo, matSkyDome));

    // Hazy Twilight Moon (朧月) + Dual Soft Radial Halo positioned in the visible upper-left sky vista
    const moonGroup = new THREE.Group();
    moonGroup.position.set(-9.8, 3.05, -45.5);
    envGroup.add(moonGroup);

    const moonDiscGeo = new THREE.SphereGeometry(0.84, 28, 20);
    const matMoonBody = new THREE.MeshBasicMaterial({
      color: oklchToHexInt(0.93, 0.032, 92),
      fog: false
    });
    const moonMesh = new THREE.Mesh(moonDiscGeo, matMoonBody);
    moonMesh.scale.set(1, 1, 0.35);
    moonGroup.add(moonMesh);

    const haloPlaneGeo = new THREE.PlaneGeometry(1, 1);
    const matMoonHaloInner = new THREE.MeshBasicMaterial({
      map: textures.softGlow,
      color: oklchToHexInt(0.86, 0.052, 224),
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false
    });
    const haloInner = new THREE.Mesh(haloPlaneGeo, matMoonHaloInner);
    haloInner.scale.set(4.2, 4.2, 1);
    moonGroup.add(haloInner);

    const matMoonHaloOuter = new THREE.MeshBasicMaterial({
      map: textures.softGlow,
      color: oklchToHexInt(0.68, 0.068, 234),
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false
    });
    const haloOuter = new THREE.Mesh(haloPlaneGeo, matMoonHaloOuter);
    haloOuter.scale.set(9.4, 7.2, 1);
    moonGroup.add(haloOuter);

    // 3 Moonlit Night Cloud Ribbons
    const nightClouds = [];
    const cloudConfigs = [
      { x: -11.5, y: 2.75, z: -44.2, sx: 11.5, sy: 1.45, op: 0.24, col: oklchToHexInt(0.42, 0.056, 234), spd: 0.14 },
      { x: -5.2, y: 3.35, z: -44.6, sx: 9.8, sy: 1.25, op: 0.20, col: oklchToHexInt(0.36, 0.052, 238), spd: -0.11 },
      { x: 6.4, y: 2.95, z: -44.0, sx: 13.0, sy: 1.55, op: 0.18, col: oklchToHexInt(0.32, 0.048, 242), spd: 0.09 }
    ];
    cloudConfigs.forEach(function (cc) {
      const cMat = new THREE.MeshBasicMaterial({
        map: textures.softGlow,
        color: cc.col,
        transparent: true,
        opacity: cc.op,
        depthWrite: false,
        fog: false
      });
      const cm = new THREE.Mesh(haloPlaneGeo, cMat);
      cm.position.set(cc.x, cc.y, cc.z);
      cm.scale.set(cc.sx, cc.sy, 1);
      cm.raycast = noopRaycast;
      envGroup.add(cm);
      nightClouds.push({ mesh: cm, baseX: cc.x, spd: cc.spd });
    });

    // 110 Twinkling Sky Stars (InstancedMesh)
    const starCount = 110;
    const skyStarGeo = new THREE.OctahedronGeometry(0.082, 0);
    const matSkyStar = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    const skyStarInst = new THREE.InstancedMesh(skyStarGeo, matSkyStar, starCount);
    skyStarInst.frustumCulled = false;
    const skyStarData = [];
    const tmpCol = new THREE.Color();
    const dummy = new THREE.Object3D();

    for (let i = 0; i < starCount; i++) {
      // First 58 stars populate the horizon-to-mid-sky band visible at startup; rest fill higher zenith
      const inBand = i < 58;
      const sx = (rng() - 0.5) * (inBand ? 46 : 64);
      const sy = inBand ? (2.15 + rng() * 2.55) : (4.8 + rng() * 19.0);
      const sz = -42.5 - rng() * 9.5;
      const sc = 0.55 + rng() * 0.85;
      skyStarData.push({ x: sx, y: sy, z: sz, baseScale: sc, phase: rng() * 6.28, speed: 1.6 + rng() * 2.6 });

      const huePick = i % 4 === 0 ? oklchToHexInt(0.88, 0.06, 86) : oklchToHexInt(0.88, 0.045, 232);
      tmpCol.setHex(huePick);
      skyStarInst.setColorAt(i, tmpCol);
      dummy.position.set(sx, sy, sz);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      skyStarInst.setMatrixAt(i, dummy.matrix);
    }
    skyStarInst.instanceColor.needsUpdate = true;
    skyStarInst.instanceMatrix.needsUpdate = true;
    envGroup.add(skyStarInst);

    // 2-Layer Distant FBM Mountain & Forested Hill Ridges (z = -41m & z = -27m)
    const farRidgeGeo = createRidgeSilhouetteGeometry(92, -41.0, 96, 1.55, 3.25, 1.2, -9.8, 0.92);
    const matFarRidge = new THREE.MeshBasicMaterial({
      color: oklchToHexInt(0.16, 0.046, 246),
      vertexColors: true,
      side: THREE.DoubleSide,
      fog: true
    });
    const farRidgeMesh = new THREE.Mesh(farRidgeGeo, matFarRidge);
    farRidgeMesh.raycast = noopRaycast;
    envGroup.add(farRidgeMesh);

    const midRidgeGeo = createRidgeSilhouetteGeometry(76, -27.0, 96, 0.92, 2.35, 3.7, -9.8, 0.85);
    const matMidRidge = new THREE.MeshBasicMaterial({
      color: oklchToHexInt(0.13, 0.044, 212),
      vertexColors: true,
      side: THREE.DoubleSide,
      fog: true
    });
    const midRidgeMesh = new THREE.Mesh(midRidgeGeo, matMidRidge);
    midRidgeMesh.raycast = noopRaycast;
    envGroup.add(midRidgeMesh);

    // Shared Radial AO Contact Shadow Material (NormalBlending-safe dark moss-black Gaussian)
    const matContactShadow = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    matContactShadow.name = 'matContactShadow';

    // ========================================================================
    // LAYER 2A: Bathymetric Pond Bed (-2.15m..-0.08m) & Organic Mud/Grass Shore Bank
    // ========================================================================
    // Organic elliptical shoreline contour centered at (0, -0.55)
    function getShoreContourRadius(theta) {
      const ca = Math.cos(theta);
      const sa = Math.sin(theta);
      const rx = 8.45;
      const rz = sa < 0 ? 5.65 : 11.6;
      const baseR = 1.0 / Math.sqrt((ca * ca) / (rx * rx) + (sa * sa) / (rz * rz));
      const cove =
        0.52 * Math.sin(theta * 3.0 + 0.65) +
        0.34 * Math.cos(theta * 5.0 - 0.45) +
        0.18 * Math.sin(theta * 8.0 + 1.25);
      return baseR + cove * 0.62;
    }

    function getShorePoint(theta, radialFactor) {
      const r = getShoreContourRadius(theta) * (radialFactor === undefined ? 1.0 : radialFactor);
      return {
        x: Math.cos(theta) * r,
        z: Math.sin(theta) * r - 0.55,
        r: r
      };
    }

    function getBedHeight(x, z) {
      const dx = x;
      const dz = z + 0.55;
      const r = Math.sqrt(dx * dx + dz * dz);
      const theta = Math.atan2(dz, dx);
      const edge = getShoreContourRadius(theta);
      const u = r / Math.max(1.0, edge);

      if (u >= 1.04) return -0.05;
      // Deep central/back abyss (-2.14m), stage shelf (~-1.15m), rising smoothly to -0.08m at shore
      const basin = 1.0 - smoothstep(0.0, 1.02, u);
      const deepCore = 1.0 - smoothstep(0.0, 0.68, u);
      return -0.08 - 1.18 * Math.pow(basin, 1.15) - 0.89 * Math.pow(deepCore, 1.7);
    }

    // 1) Bathymetric Pond Bed Mesh (72 angular x 36 radial rings, radius 38m)
    const matPondGround = new THREE.MeshStandardMaterial({
      map: textures.pondGround.map,
      normalMap: textures.pondGround.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.pondGround.roughnessMap,
      roughness: 0.90,
      metalness: 0.02,
      vertexColors: true
    });
    matPondGround.name = 'matPondGround';

    const bedAngSegs = 72;
    const bedRadSegs = 36;
    const bedPos = [];
    const bedUvs = [];
    const bedCols = [];
    const bedIdx = [];

    for (let ir = 0; ir <= bedRadSegs; ir++) {
      const tr = ir / bedRadSegs;
      const rad = Math.pow(tr, 1.25) * 38.0;
      for (let ia = 0; ia <= bedAngSegs; ia++) {
        const ang = (ia / bedAngSegs) * Math.PI * 2;
        const bx = Math.cos(ang) * rad;
        const bz = Math.sin(ang) * rad - 0.55;
        const by = getBedHeight(bx, bz);

        bedPos.push(bx, by, bz);
        bedUvs.push(bx * 0.045 + 0.5, bz * 0.045 + 0.5);

        // Darken abyssal basin while leaving shallow littoral gravel/mud crisp
        const shallowT = smoothstep(-1.55, -0.32, by);
        bedCols.push(
          lerp(0.15, 1.0, shallowT),
          lerp(0.21, 1.0, shallowT),
          lerp(0.24, 1.0, shallowT)
        );
      }
    }

    const bedStride = bedAngSegs + 1;
    for (let ir = 0; ir < bedRadSegs; ir++) {
      for (let ia = 0; ia < bedAngSegs; ia++) {
        const a = ir * bedStride + ia;
        const b = a + 1;
        const c = (ir + 1) * bedStride + ia;
        const d = c + 1;
        bedIdx.push(a, d, c, a, b, d);
      }
    }
    const bedGeo = new THREE.BufferGeometry();
    bedGeo.setAttribute('position', new THREE.Float32BufferAttribute(bedPos, 3));
    bedGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bedUvs, 2));
    bedGeo.setAttribute('color', new THREE.Float32BufferAttribute(bedCols, 3));
    bedGeo.setIndex(bedIdx);
    bedGeo.computeVertexNormals();

    const bedMesh = new THREE.Mesh(bedGeo, matPondGround);
    bedMesh.receiveShadow = true;
    envGroup.add(bedMesh);

    // 2) Organic Undulating Mud & Grass Shore Bank Terrain (112 angular x 26 radial rings)
    const matShoreBank = new THREE.MeshStandardMaterial({
      map: textures.shoreMudGrass.map,
      normalMap: textures.shoreMudGrass.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: textures.shoreMudGrass.roughnessMap,
      roughness: 0.88,
      metalness: 0.02,
      vertexColors: true
    });
    matShoreBank.name = 'matShoreBank';

    function getBankElevation(theta, ringT, wx, wz) {
      // Depress front camera opening (z > +3.6, |x| < 7.2) below water so view is clear
      const frontOpen = smoothstep(3.2, 6.2, wz) * (1.0 - smoothstep(5.8, 9.2, Math.abs(wx)));

      const moundNoise =
        0.22 * Math.sin(theta * 4.0 + ringT * 5.5) +
        0.14 * Math.cos(theta * 7.0 - ringT * 3.8);

      let y;
      if (ringT < 0.09) {
        // Submerged mud toe (-0.34m -> 0.0m waterline)
        y = lerp(-0.34, 0.0, ringT / 0.09);
      } else if (ringT < 0.22) {
        // Wet black mud littoral shelf (0.0m -> 0.24m)
        const k = (ringT - 0.09) / 0.13;
        y = lerp(0.0, 0.24, k) + moundNoise * 0.08 * k;
      } else if (ringT < 0.52) {
        // Swelling grassy bank berm (0.24m -> 1.42m)
        const k = smoothstep(0.0, 1.0, (ringT - 0.22) / 0.30);
        y = lerp(0.24, 1.38, k) + moundNoise * 0.32;
      } else {
        // Outer meadow gently settles to 0.78..1.05m so distant mountain ridges stay unobstructed
        const k = smoothstep(0.0, 1.0, (ringT - 0.52) / 0.48);
        y = lerp(1.38, 0.84, k) + moundNoise * 0.24 * (1 - k * 0.5);
      }

      return lerp(y, -0.88, frontOpen);
    }

    const bankAngSegs = 112;
    const bankRadSegs = 26;
    const bankPos = [];
    const bankUvs = [];
    const bankCols = [];
    const bankIdx = [];

    for (let ir = 0; ir <= bankRadSegs; ir++) {
      const ringT = ir / bankRadSegs;
      for (let ia = 0; ia <= bankAngSegs; ia++) {
        const theta = (ia / bankAngSegs) * Math.PI * 2;
        const edge = getShoreContourRadius(theta);
        const rad = edge * 0.90 + Math.pow(ringT, 1.42) * 26.5;
        const wx = Math.cos(theta) * rad;
        const wz = Math.sin(theta) * rad - 0.55;
        const wy = getBankElevation(theta, ringT, wx, wz);

        bankPos.push(wx, wy, wz);
        bankUvs.push(wx * 0.075, wz * 0.075);

        // Dark soaked mud at waterline (wy < 0.20m) transitioning to lush grassy bank top
        const wetT = smoothstep(-0.04, 0.28, wy);
        const grassTopT = smoothstep(0.26, 0.85, wy);
        const cr = lerp(0.36, lerp(0.76, 0.96, grassTopT), wetT);
        const cg = lerp(0.34, lerp(0.78, 1.08, grassTopT), wetT);
        const cb = lerp(0.31, lerp(0.70, 0.94, grassTopT), wetT);
        bankCols.push(cr, cg, cb);
      }
    }

    const bankStride = bankAngSegs + 1;
    for (let ir = 0; ir < bankRadSegs; ir++) {
      for (let ia = 0; ia < bankAngSegs; ia++) {
        const a = ir * bankStride + ia;
        const b = a + 1;
        const c = (ir + 1) * bankStride + ia;
        const d = c + 1;
        bankIdx.push(a, d, c, a, b, d);
      }
    }
    const shoreBankGeo = new THREE.BufferGeometry();
    shoreBankGeo.setAttribute('position', new THREE.Float32BufferAttribute(bankPos, 3));
    shoreBankGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bankUvs, 2));
    shoreBankGeo.setAttribute('color', new THREE.Float32BufferAttribute(bankCols, 3));
    shoreBankGeo.setIndex(bankIdx);
    shoreBankGeo.computeVertexNormals();

    const shoreBankMesh = new THREE.Mesh(shoreBankGeo, matShoreBank);
    shoreBankMesh.receiveShadow = true;
    shoreBankMesh.castShadow = true;
    envGroup.add(shoreBankMesh);

    // ========================================================================
    // LAYER 2B: Dynamic 3-Wave Fresnel Water Surface (88x88) with Analytical Normals
    // ========================================================================
    function getWaterSurfaceY(x, z, time) {
      return (
        Math.sin(x * 0.62 + z * 0.28 + time * 1.55) * 0.015 +
        Math.sin(-x * 0.46 + z * 0.72 + time * 1.28) * 0.011 +
        Math.cos(x * 1.12 - z * 0.86 + time * 2.05) * 0.006
      );
    }

    const waterGeo = new THREE.PlaneGeometry(44, 44, 88, 88);
    waterGeo.rotateX(-Math.PI / 2);

    const wPosInit = waterGeo.attributes.position;
    const waterColors = new Float32Array(wPosInit.count * 3);
    for (let i = 0; i < wPosInit.count; i++) {
      const wx = wPosInit.getX(i);
      const wz = wPosInit.getZ(i);
      const bedY = getBedHeight(wx, wz);
      const shallowMix = smoothstep(-1.35, -0.25, bedY);
      // Deep water stays dark abyssal navy-teal; shallow littoral margins tint toward olive green
      waterColors[i * 3] = lerp(0.68, 1.16, shallowMix);
      waterColors[i * 3 + 1] = lerp(0.76, 1.32, shallowMix);
      waterColors[i * 3 + 2] = lerp(0.84, 0.94, shallowMix);
    }
    waterGeo.setAttribute('color', new THREE.BufferAttribute(waterColors, 3));

    const matPondWater = new THREE.MeshPhysicalMaterial({
      map: textures.water.map,
      normalMap: textures.water.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: textures.water.roughnessMap,
      roughness: 0.08,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 0.95,
      transparent: true,
      opacity: 0.89,
      vertexColors: true
    });
    matPondWater.name = 'matPondWater';

    const waterMesh = new THREE.Mesh(waterGeo, matPondWater);
    waterMesh.position.y = 0.0;
    waterMesh.receiveShadow = true;
    envGroup.add(waterMesh);

    const shadowDiscGeo = new THREE.CircleGeometry(1, 32);
    shadowDiscGeo.rotateX(-Math.PI / 2);

    // ========================================================================
    // LAYER 2C: 14 Weathered Wooden Retaining Stakes Along Bank Waterline
    // ========================================================================
    const stakeGeo = new THREE.CylinderGeometry(0.082, 0.112, 1.15, 9, 6);
    const stPos = stakeGeo.attributes.position;
    const stCols = new Float32Array(stPos.count * 3);
    for (let i = 0; i < stPos.count; i++) {
      let vx = stPos.getX(i);
      let vy = stPos.getY(i);
      let vz = stPos.getZ(i);
      // Chamfer top tip & add slight weathered log irregularity
      if (vy > 0.44) {
        const taper = 1.0 - ((vy - 0.44) / 0.14) * 0.42;
        vx *= taper;
        vz *= taper;
      }
      const grainWarp = 1.0 + 0.06 * Math.sin(vy * 7.0 + vx * 12.0);
      stPos.setXYZ(i, vx * grainWarp, vy, vz * grainWarp);

      const wet = smoothstep(-0.22, 0.12, vy);
      const c = lerp(0.35, 1.02, wet);
      stCols[i * 3] = c;
      stCols[i * 3 + 1] = c * 0.98;
      stCols[i * 3 + 2] = c * 0.95;
    }
    stakeGeo.setAttribute('color', new THREE.BufferAttribute(stCols, 3));
    stakeGeo.computeVertexNormals();

    const matWoodenStake = new THREE.MeshStandardMaterial({
      map: textures.wood.map,
      normalMap: textures.wood.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: textures.wood.roughnessMap,
      roughness: 0.88,
      metalness: 0.02,
      vertexColors: true
    });
    matWoodenStake.name = 'matWoodenStake';

    const stakeAngles = [
      -2.98, -2.91, -2.35, -2.28, -2.21,
      -1.72, -1.65, -1.24, -1.17,
      -0.78, -0.71, -0.16, -0.09, 0.18
    ];
    stakeAngles.forEach(function (ang, idx) {
      const pt = getShorePoint(ang, 0.96 + (idx % 3) * 0.025);
      const stake = new THREE.Mesh(stakeGeo, matWoodenStake);
      const hScale = 0.72 + (idx % 4) * 0.11;
      stake.position.set(pt.x, 0.18 * hScale, pt.z);
      stake.scale.set(0.9 + (idx % 3) * 0.1, hScale, 0.9 + (idx % 3) * 0.1);
      stake.rotation.set(((idx % 5) - 2) * 0.032, idx * 0.9, ((idx % 3) - 1) * 0.045);
      stake.castShadow = true;
      stake.receiveShadow = true;
      envGroup.add(stake);

      const ao = new THREE.Mesh(shadowDiscGeo, matContactShadow);
      ao.position.set(pt.x, 0.015, pt.z);
      ao.scale.set(0.28, 1, 0.28);
      envGroup.add(ao);
    });

    // ========================================================================
    // LAYER 2D: 4 Architectural Waterside Lanterns (All 4 with Warm PointLights)
    // ========================================================================
    const matStageWoodPost = new THREE.MeshStandardMaterial({
      map: textures.wood.map,
      normalMap: textures.wood.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: textures.wood.roughnessMap,
      roughness: 0.82,
      metalness: 0.04,
      vertexColors: true
    });
    matStageWoodPost.name = 'matStageWoodPost';

    const matBrassLantern = new THREE.MeshStandardMaterial({
      map: textures.brass.map,
      normalMap: textures.brass.normalMap,
      normalScale: new THREE.Vector2(0.60, 0.60),
      roughnessMap: textures.brass.roughnessMap,
      roughness: 0.30,
      metalness: 0.86,
      envMapIntensity: 1.15
    });
    matBrassLantern.name = 'matBrassLantern';

    const matLanternGlass = new THREE.MeshPhysicalMaterial({
      map: textures.starCrystal.map,
      normalMap: textures.starCrystal.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughnessMap: textures.starCrystal.roughnessMap,
      color: oklchToHexInt(0.88, 0.15, 76),
      emissive: oklchToHexInt(0.78, 0.182, 65),
      emissiveIntensity: 1.18,
      roughness: 0.22,
      metalness: 0.02,
      clearcoat: 0.65,
      vertexColors: true
    });
    matLanternGlass.name = 'matLanternGlass';

    const matShoreStone = new THREE.MeshStandardMaterial({
      map: textures.stone.map,
      normalMap: textures.stone.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: textures.stone.roughnessMap,
      roughness: 0.86,
      metalness: 0.03,
      vertexColors: true
    });
    matShoreStone.name = 'matShoreStone';

    // 1) Foundation Stone (沓石)
    const foundationRockGeo = createPolyhedralRockGeometry(8812, 0.44);

    // 2) Chamfered Octagonal Tapered Timber Post with wet-darkened base
    const octPostGeo = new THREE.CylinderGeometry(0.155, 0.225, 2.38, 8, 8);
    octPostGeo.translate(0, 1.04, 0);
    const opPos = octPostGeo.attributes.position;
    const opCols = new Float32Array(opPos.count * 3);
    for (let i = 0; i < opPos.count; i++) {
      const py = opPos.getY(i);
      const wet = smoothstep(-0.08, 0.36, py);
      const c = lerp(0.36, 1.04, wet);
      opCols[i * 3] = c;
      opCols[i * 3 + 1] = c * 0.99;
      opCols[i * 3 + 2] = c * 0.96;
    }
    octPostGeo.setAttribute('color', new THREE.BufferAttribute(opCols, 3));

    // Pedestal tray (受台) & Cross Bracket arms (肘木)
    const pedestalProfile = [
      new THREE.Vector2(0.14, 2.22),
      new THREE.Vector2(0.19, 2.28),
      new THREE.Vector2(0.34, 2.38),
      new THREE.Vector2(0.36, 2.44),
      new THREE.Vector2(0.28, 2.46)
    ];
    const pedestalGeo = new THREE.LatheGeometry(pedestalProfile, 8);
    const pedCount = pedestalGeo.attributes.position.count;
    const pedCols = new Float32Array(pedCount * 3).fill(1.0);
    pedestalGeo.setAttribute('color', new THREE.BufferAttribute(pedCols, 3));
    pedestalGeo.computeVertexNormals();

    const bracketBarGeo = new THREE.BoxGeometry(0.58, 0.075, 0.11);
    const bCols = new Float32Array(bracketBarGeo.attributes.position.count * 3).fill(0.95);
    bracketBarGeo.setAttribute('color', new THREE.BufferAttribute(bCols, 3));

    // 3) Washi Paper Hexagonal/Cylindrical Firebox Core (火袋) + 6 Lattice Corner Mullions & Frame Rails
    const fireboxGeo = new THREE.CylinderGeometry(0.225, 0.215, 0.46, 12, 4);
    const fbPos = fireboxGeo.attributes.position;
    const fbCols = new Float32Array(fbPos.count * 3);
    for (let i = 0; i < fbPos.count; i++) {
      const fy = fbPos.getY(i); // -0.23..+0.23
      const lowerWarm = 1.0 - smoothstep(-0.20, 0.22, fy);
      fbCols[i * 3] = lerp(0.92, 1.12, lowerWarm);
      fbCols[i * 3 + 1] = lerp(0.86, 1.04, lowerWarm);
      fbCols[i * 3 + 2] = lerp(0.76, 0.90, lowerWarm);
    }
    fireboxGeo.setAttribute('color', new THREE.BufferAttribute(fbCols, 3));

    const mullionGeo = new THREE.BoxGeometry(0.032, 0.48, 0.032);
    const latticeRingGeo = new THREE.CylinderGeometry(0.255, 0.255, 0.034, 6, 1, true);

    // 4) Swept Octagonal Pagoda Eaves Roof (八角反り笠 — bottom-to-top profile for outward normals!)
    const pagodaCapProfile = [
      new THREE.Vector2(0.26, 2.91),
      new THREE.Vector2(0.54, 2.94),
      new THREE.Vector2(0.59, 3.00), // upturned flared eaves rim (軒先の反り)
      new THREE.Vector2(0.45, 3.05),
      new THREE.Vector2(0.26, 3.19),
      new THREE.Vector2(0.11, 3.31),
      new THREE.Vector2(0.0, 3.35)
    ];
    const pagodaCapGeo = new THREE.LatheGeometry(pagodaCapProfile, 8);
    pagodaCapGeo.computeVertexNormals();

    // Top Finial (宝珠)
    const finialProfile = [
      new THREE.Vector2(0.0, 3.33),
      new THREE.Vector2(0.095, 3.36),
      new THREE.Vector2(0.065, 3.41),
      new THREE.Vector2(0.082, 3.46),
      new THREE.Vector2(0.035, 3.53),
      new THREE.Vector2(0.0, 3.58)
    ];
    const finialGeo = new THREE.LatheGeometry(finialProfile, 14);
    finialGeo.computeVertexNormals();

    const collarBandGeo = new THREE.CylinderGeometry(0.208, 0.214, 0.065, 8);

    const lanternConfigs = [
      { x: -7.30, z: -2.00, scale: 1.03, yaw: 0.24, intensity: 1.05, dist: 13.5, patina: 0xffe4b8 },
      { x: -3.90, z: -4.10, scale: 0.95, yaw: -0.19, intensity: 0.72, dist: 10.5, patina: 0xd9c8a9 },
      { x: 3.60, z: -3.80, scale: 0.97, yaw: 0.33, intensity: 0.72, dist: 10.5, patina: 0xe6cfa8 },
      { x: 7.40, z: -2.30, scale: 1.05, yaw: -0.27, intensity: 1.05, dist: 13.5, patina: 0xffdfad }
    ];
    const lanternCores = [];
    const lanternLights = [];

    lanternConfigs.forEach(function (cfg) {
      const g = new THREE.Group();
      g.position.set(cfg.x, 0, cfg.z);
      g.rotation.y = cfg.yaw;
      g.scale.setScalar(cfg.scale);

      // Mossy foundation boulder emerging from water
      const katsuIshi = new THREE.Mesh(foundationRockGeo, matShoreStone);
      katsuIshi.position.set(0, -0.05, 0);
      katsuIshi.scale.set(0.56, 0.52, 0.54);
      katsuIshi.rotation.y = cfg.yaw * 2.1;
      katsuIshi.castShadow = true;
      katsuIshi.receiveShadow = true;
      g.add(katsuIshi);

      // Octagonal tapered timber post + cross brackets + pedestal
      const post = new THREE.Mesh(octPostGeo, matStageWoodPost);
      post.castShadow = true;
      post.receiveShadow = true;
      g.add(post);

      const brk1 = new THREE.Mesh(bracketBarGeo, matStageWoodPost);
      brk1.position.y = 2.22;
      g.add(brk1);
      const brk2 = new THREE.Mesh(bracketBarGeo, matStageWoodPost);
      brk2.position.y = 2.22;
      brk2.rotation.y = Math.PI / 2;
      g.add(brk2);

      const ped = new THREE.Mesh(pedestalGeo, matStageWoodPost);
      ped.castShadow = true;
      g.add(ped);

      // Per-lantern weathered brass patina material
      const brassMat = matBrassLantern.clone();
      brassMat.name = 'matBrassLantern';
      brassMat.color.setHex(cfg.patina);

      // 2 forged brass collar bands along timber post
      [0.72, 1.66].forEach(function (by, bi) {
        const band = new THREE.Mesh(collarBandGeo, brassMat);
        band.position.y = by;
        band.scale.setScalar(bi === 0 ? 1.0 : 0.86);
        g.add(band);
      });

      // Glowing washi firebox core
      const firebox = new THREE.Mesh(fireboxGeo, matLanternGlass);
      firebox.position.y = 2.69;
      g.add(firebox);
      lanternCores.push(firebox);

      // 6 Corner Lattice Mullions + 3 Horizontal Lattice Frame Rails
      for (let m = 0; m < 6; m++) {
        const ma = (m / 6) * Math.PI * 2;
        const mul = new THREE.Mesh(mullionGeo, brassMat);
        mul.position.set(Math.cos(ma) * 0.242, 2.69, Math.sin(ma) * 0.242);
        mul.rotation.y = -ma;
        mul.castShadow = true;
        g.add(mul);
      }
      [2.49, 2.69, 2.89].forEach(function (ry) {
        const rail = new THREE.Mesh(latticeRingGeo, brassMat);
        rail.material.side = THREE.DoubleSide;
        rail.position.y = ry;
        g.add(rail);
      });

      // Swept octagonal pagoda roof + finial
      const roof = new THREE.Mesh(pagodaCapGeo, brassMat);
      roof.material.side = THREE.DoubleSide;
      roof.castShadow = true;
      g.add(roof);

      const finial = new THREE.Mesh(finialGeo, brassMat);
      g.add(finial);

      // Water contact AO shadow around foundation stone
      const ao = new THREE.Mesh(shadowDiscGeo, matContactShadow);
      ao.scale.set(0.95, 1, 0.95);
      ao.position.y = 0.015;
      g.add(ao);

      // All 4 lanterns emit warm amber PointLight onto surrounding reeds, rocks & dark water!
      const pt = new THREE.PointLight(PALETTE.lanternGlow, cfg.intensity, cfg.dist, 2);
      pt.position.set(0, 2.68, 0.24);
      pt.castShadow = false;
      g.add(pt);
      lanternLights.push({ light: pt, baseInt: cfg.intensity });

      envGroup.add(g);
    });

    // ========================================================================
    // LAYER 2E: 4 Sculpted Rock Variants x 18 Boulders + 10 3D Moss Cushions + 75 Varied Pebbles
    // ========================================================================
    const rockGeos = [
      createPolyhedralRockGeometry(101, 0.66),
      createPolyhedralRockGeometry(207, 0.56),
      createPolyhedralRockGeometry(319, 0.74),
      createPolyhedralRockGeometry(433, 0.50)
    ];

    // Thick 3D Moss Cushion Patch Geometry & Matte Velvet-Moss Material
    const mossCushionGeo = new THREE.SphereGeometry(0.45, 18, 12);
    const mcPos = mossCushionGeo.attributes.position;
    for (let i = 0; i < mcPos.count; i++) {
      const mx = mcPos.getX(i);
      let my = mcPos.getY(i);
      const mz = mcPos.getZ(i);
      const lump = 1.0 + 0.18 * Math.sin(mx * 7.5 + mz * 6.0);
      my = my < 0 ? my * 0.22 : my * 0.42 * lump;
      mcPos.setXYZ(i, mx * lump, my, mz * lump);
    }
    mossCushionGeo.computeVertexNormals();

    const matMossCushion = new THREE.MeshStandardMaterial({
      map: textures.shoreMudGrass.map,
      normalMap: textures.shoreMudGrass.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: oklchToHexInt(0.38, 0.138, 136),
      roughness: 0.95,
      metalness: 0.0
    });
    matMossCushion.name = 'matMossCushion';

    // 18 Rocks arranged in natural parent-child shoreline clusters (left bank, right bank, back coves)
    const rockClusters = [
      { ang: 3.04, rMul: 0.97, sx: 1.45, sy: 1.15, sz: 1.32, yaw: 0.4, gIdx: 0, moss: true },
      { ang: 2.93, rMul: 0.92, sx: 0.78, sy: 0.65, sz: 0.84, yaw: 1.6, gIdx: 1, moss: false },
      { ang: -2.74, rMul: 0.98, sx: 1.32, sy: 1.08, sz: 1.24, yaw: 2.3, gIdx: 2, moss: true },
      { ang: -2.63, rMul: 0.91, sx: 0.68, sy: 0.58, sz: 0.72, yaw: 0.8, gIdx: 3, moss: false },
      { ang: -2.08, rMul: 0.96, sx: 1.62, sy: 1.18, sz: 1.38, yaw: 1.1, gIdx: 0, moss: true },
      { ang: -1.96, rMul: 0.90, sx: 0.88, sy: 0.70, sz: 0.82, yaw: 2.9, gIdx: 1, moss: true },
      { ang: -1.54, rMul: 0.99, sx: 1.85, sy: 1.22, sz: 1.48, yaw: 0.3, gIdx: 2, moss: true },
      { ang: -1.42, rMul: 0.93, sx: 0.96, sy: 0.74, sz: 0.90, yaw: 1.9, gIdx: 3, moss: true },
      { ang: -1.33, rMul: 0.88, sx: 0.54, sy: 0.45, sz: 0.58, yaw: 0.7, gIdx: 1, moss: false },
      { ang: -0.96, rMul: 0.97, sx: 1.54, sy: 1.14, sz: 1.34, yaw: 2.1, gIdx: 0, moss: true },
      { ang: -0.85, rMul: 0.91, sx: 0.76, sy: 0.62, sz: 0.78, yaw: 0.5, gIdx: 2, moss: false },
      { ang: -0.44, rMul: 0.98, sx: 1.42, sy: 1.12, sz: 1.28, yaw: 1.4, gIdx: 3, moss: true },
      { ang: -0.34, rMul: 0.92, sx: 0.74, sy: 0.58, sz: 0.70, yaw: 2.8, gIdx: 1, moss: false },
      { ang: 0.04, rMul: 0.97, sx: 1.52, sy: 1.18, sz: 1.35, yaw: -0.6, gIdx: 2, moss: true },
      { ang: 0.14, rMul: 0.91, sx: 0.84, sy: 0.66, sz: 0.80, yaw: 1.2, gIdx: 0, moss: true },
      { ang: 0.23, rMul: 0.87, sx: 0.50, sy: 0.42, sz: 0.54, yaw: 2.4, gIdx: 3, moss: false },
      { ang: 2.74, rMul: 0.99, sx: 1.18, sy: 0.94, sz: 1.12, yaw: -1.1, gIdx: 3, moss: false },
      { ang: 0.36, rMul: 0.99, sx: 1.14, sy: 0.90, sz: 1.08, yaw: 0.9, gIdx: 1, moss: false }
    ];

    rockClusters.forEach(function (rc) {
      const pt = getShorePoint(rc.ang, rc.rMul);
      const rock = new THREE.Mesh(rockGeos[rc.gIdx], matShoreStone);
      rock.position.set(pt.x, -0.06, pt.z);
      rock.scale.set(rc.sx, rc.sy, rc.sz);
      rock.rotation.y = rc.yaw;
      rock.castShadow = true;
      rock.receiveShadow = true;
      envGroup.add(rock);

      const ao = new THREE.Mesh(shadowDiscGeo, matContactShadow);
      ao.position.set(pt.x, 0.015, pt.z);
      ao.scale.set(rc.sx * 1.28, 1, rc.sz * 1.28);
      envGroup.add(ao);

      if (rc.moss) {
        const cushion = new THREE.Mesh(mossCushionGeo, matMossCushion);
        cushion.position.set(pt.x + (rng() - 0.5) * 0.18, rc.sy * 0.44 - 0.04, pt.z + (rng() - 0.5) * 0.18);
        cushion.scale.set(rc.sx * 0.85, rc.sy * 0.72, rc.sz * 0.82);
        cushion.rotation.y = rc.yaw + 0.6;
        cushion.receiveShadow = true;
        envGroup.add(cushion);
      }
    });

    // 75 Irregular 3-Axis Deformed Shoreline Pebbles (Dedicated InstancedMesh Material + setColorAt)
    const pebbleGeo = new THREE.IcosahedronGeometry(0.24, 2);
    const pbPos = pebbleGeo.attributes.position;
    const pbCols = new Float32Array(pbPos.count * 3).fill(1.0);
    for (let i = 0; i < pbPos.count; i++) {
      const px = pbPos.getX(i);
      const py = pbPos.getY(i);
      const pz = pbPos.getZ(i);
      const d = 1.0 + 0.16 * Math.sin(px * 9.0 + pz * 7.0);
      pbPos.setXYZ(i, px * 1.24 * d, py * 0.58 * d, pz * 0.96 * d);
    }
    pebbleGeo.setAttribute('color', new THREE.BufferAttribute(pbCols, 3));
    pebbleGeo.computeVertexNormals();

    const matShorePebble = matShoreStone.clone();
    matShorePebble.name = 'matShorePebble';
    const pebbleCount = 75;
    const pebbleInst = new THREE.InstancedMesh(pebbleGeo, matShorePebble, pebbleCount);
    pebbleInst.receiveShadow = true;

    const pebbleTints = [
      oklchToHexInt(0.52, 0.02, 240),
      oklchToHexInt(0.62, 0.045, 72),
      oklchToHexInt(0.44, 0.025, 220),
      oklchToHexInt(0.56, 0.095, 138)
    ];
    for (let i = 0; i < pebbleCount; i++) {
      // Distribute along left, back, and right littoral margins
      const ang = -Math.PI * 1.12 + (i / (pebbleCount - 1)) * Math.PI * 1.24 + (rng() - 0.5) * 0.08;
      const rMul = 0.87 + rng() * 0.16;
      const pt = getShorePoint(ang, rMul);
      const wy = getBedHeight(pt.x, pt.z) * 0.45 + 0.02;
      dummy.position.set(pt.x, Math.max(-0.22, wy), pt.z);
      dummy.rotation.set(rng() * 0.5, rng() * 6.28, rng() * 0.5);
      dummy.scale.set(0.65 + rng() * 0.85, 0.6 + rng() * 0.6, 0.65 + rng() * 0.85);
      dummy.updateMatrix();
      pebbleInst.setMatrixAt(i, dummy.matrix);

      tmpCol.setHex(pebbleTints[i % pebbleTints.length]);
      pebbleInst.setColorAt(i, tmpCol);
    }
    pebbleInst.instanceColor.needsUpdate = true;
    pebbleInst.instanceMatrix.needsUpdate = true;
    envGroup.add(pebbleInst);

    // ========================================================================
    // LAYER 2F: 8 Clumped Cattail Colonies (84 Curved Stems, 38 Velvet Spikes + Male Tips, 180 Twisted Blades)
    // ========================================================================
    const matReedStalk = new THREE.MeshStandardMaterial({
      map: textures.foliageBlade.map,
      normalMap: textures.foliageBlade.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: textures.foliageBlade.roughnessMap,
      color: 0xffffff,
      roughness: 0.64,
      metalness: 0.02
    });
    matReedStalk.name = 'matReedStalk';

    const matCattailHead = new THREE.MeshStandardMaterial({
      map: textures.cattailVelvet.map,
      normalMap: textures.cattailVelvet.normalMap,
      normalScale: new THREE.Vector2(0.80, 0.80),
      roughnessMap: textures.cattailVelvet.roughnessMap,
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.0
    });
    matCattailHead.name = 'matCattailHead';

    const matCattailMaleSpike = new THREE.MeshStandardMaterial({
      map: textures.foliageBlade.map,
      normalMap: textures.foliageBlade.normalMap,
      color: oklchToHexInt(0.46, 0.085, 74),
      roughness: 0.88,
      metalness: 0.0
    });
    matCattailMaleSpike.name = 'matCattailMaleSpike';

    const matReedBlade = new THREE.MeshStandardMaterial({
      map: textures.foliageBlade.map,
      normalMap: textures.foliageBlade.normalMap,
      normalScale: new THREE.Vector2(0.60, 0.60),
      roughnessMap: textures.foliageBlade.roughnessMap,
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.02,
      side: THREE.DoubleSide
    });
    matReedBlade.name = 'matReedBlade';

    // Curved stem geometry: height 2.20m, quadratic arch bend = +0.28m along local +X
    const STEM_H = 2.20;
    const STEM_BEND = 0.28;
    const reedGeo = new THREE.CylinderGeometry(0.018, 0.042, STEM_H, 10, 10);
    reedGeo.translate(0, STEM_H * 0.5, 0);
    const rPos = reedGeo.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const ry = rPos.getY(i);
      const t = clamp01(ry / STEM_H);
      rPos.setX(i, rPos.getX(i) + STEM_BEND * t * t);
    }
    reedGeo.computeVertexNormals();

    // Exact tangent alignment at yHead = 1.56m along the curved stem
    const yHead = 1.56;
    const tHead = yHead / STEM_H;
    const xHead = STEM_BEND * tHead * tHead;
    const dxdyHead = (2 * STEM_BEND * yHead) / (STEM_H * STEM_H);
    const headTiltZ = -Math.atan(dxdyHead);

    // Plump rounded female cattail velvet spike (length 0.42m, radius 0.072m)
    const cattailProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.046, 0.022),
      new THREE.Vector2(0.071, 0.065),
      new THREE.Vector2(0.074, 0.21),
      new THREE.Vector2(0.070, 0.36),
      new THREE.Vector2(0.044, 0.405),
      new THREE.Vector2(0.0, 0.42)
    ];
    const cattailGeo = new THREE.LatheGeometry(cattailProfile, 24);
    cattailGeo.rotateZ(headTiltZ);
    cattailGeo.translate(xHead, yHead, 0);
    cattailGeo.computeVertexNormals();

    // Thin top male flower spike extending 0.20m out of the female spike tip
    const maleSpikeGeo = new THREE.CylinderGeometry(0.004, 0.014, 0.21, 9);
    maleSpikeGeo.translate(0, 0.42 + 0.095, 0);
    maleSpikeGeo.rotateZ(headTiltZ);
    maleSpikeGeo.translate(xHead, yHead, 0);

    const reedCount = 84;
    const cattailCount = 38;
    const reedInst = new THREE.InstancedMesh(reedGeo, matReedStalk, reedCount);
    reedInst.castShadow = true;
    const cattailInst = new THREE.InstancedMesh(cattailGeo, matCattailHead, cattailCount);
    cattailInst.castShadow = true;
    const cattailMaleInst = new THREE.InstancedMesh(maleSpikeGeo, matCattailMaleSpike, cattailCount);
    cattailMaleInst.castShadow = true;

    // 8 natural shoreline clump centers (flanking left, back coves, right — leaving moon vista & front clear)
    const clumpAngles = [-3.02, -2.56, -2.02, -1.52, -1.04, -0.58, -0.14, 0.24];
    const clumpCenters = clumpAngles.map(function (ang, ci) {
      const pt = getShorePoint(ang, 0.92 + (ci % 2) * 0.04);
      return { x: pt.x, z: pt.z, ang: ang };
    });

    const stalkPalette = [
      oklchToHexInt(0.56, 0.132, 136),
      oklchToHexInt(0.48, 0.118, 142),
      oklchToHexInt(0.60, 0.125, 118),
      oklchToHexInt(0.52, 0.105, 102)
    ];

    // Interleave stems across the 8 clumps so the first 38 stems (with cattail heads) populate ALL 8 clumps!
    const reedData = [];
    for (let i = 0; i < reedCount; i++) {
      const clump = clumpCenters[i % clumpCenters.length];
      const jitterR = 0.16 + rng() * 0.72;
      const jitterA = rng() * Math.PI * 2;
      const rx = clump.x + Math.cos(jitterA) * jitterR;
      const rz = clump.z + Math.sin(jitterA) * jitterR * 0.78;
      const sc = 0.76 + rng() * 0.44;
      const yaw = jitterA + (rng() - 0.5) * 0.8;
      const lean = (rng() - 0.5) * 0.09;
      reedData.push({ x: rx, z: rz, scale: sc, yaw: yaw, lean: lean, phase: rng() * 6.28 });

      tmpCol.setHex(stalkPalette[i % stalkPalette.length]);
      reedInst.setColorAt(i, tmpCol);
      if (i < cattailCount) {
        tmpCol.setHex(i % 3 === 0 ? oklchToHexInt(0.92, 0.03, 50) : 0xffffff);
        cattailInst.setColorAt(i, tmpCol);
      }
    }
    reedInst.instanceColor.needsUpdate = true;
    cattailInst.instanceColor.needsUpdate = true;
    envGroup.add(reedInst);
    envGroup.add(cattailInst);
    envGroup.add(cattailMaleInst);

    // 180 Arching Twisted Cattail/Reed Leaf Blades sprouting from the 8 clumps
    const bladeCount = 180;
    const bladeGeo = createArchingBladeGeometry(1.72, 0.088, 0.78, 0.44);
    const bladeInst = new THREE.InstancedMesh(bladeGeo, matReedBlade, bladeCount);
    bladeInst.castShadow = true;
    bladeInst.receiveShadow = true;

    const bladePalette = [
      oklchToHexInt(0.54, 0.138, 138),
      oklchToHexInt(0.45, 0.125, 145),
      oklchToHexInt(0.60, 0.135, 126),
      oklchToHexInt(0.52, 0.108, 92) // weathered autumn-amber blade accent
    ];
    const bladeData = [];
    for (let i = 0; i < bladeCount; i++) {
      const clump = clumpCenters[i % clumpCenters.length];
      const jr = 0.08 + rng() * 0.82;
      const ja = rng() * Math.PI * 2;
      const bx = clump.x + Math.cos(ja) * jr;
      const bz = clump.z + Math.sin(ja) * jr * 0.78;
      const sc = 0.70 + rng() * 0.56;
      const yaw = ja + (rng() - 0.5) * 0.55;
      bladeData.push({ x: bx, z: bz, scale: sc, yaw: yaw, phase: rng() * 6.28 });

      tmpCol.setHex(bladePalette[i % bladePalette.length]);
      bladeInst.setColorAt(i, tmpCol);
    }
    bladeInst.instanceColor.needsUpdate = true;
    envGroup.add(bladeInst);

    // 220 Shore Bank Grass Tufts densely covering the mud/grass berm slopes
    const tuftCount = 220;
    const grassTuftGeo = createGrassTuftGeometry();
    const matBankGrass = matReedBlade.clone();
    matBankGrass.name = 'matBankGrass';
    const grassTuftInst = new THREE.InstancedMesh(grassTuftGeo, matBankGrass, tuftCount);
    grassTuftInst.receiveShadow = true;

    for (let i = 0; i < tuftCount; i++) {
      // Span visible left bank, back shore, and right bank (-PI*1.16 .. +PI*0.16)
      const theta = -Math.PI * 1.15 + (i / (tuftCount - 1)) * Math.PI * 1.30 + (rng() - 0.5) * 0.06;
      const ringT = 0.15 + rng() * 0.42;
      const edge = getShoreContourRadius(theta);
      const rad = edge * 0.90 + Math.pow(ringT, 1.42) * 26.5;
      const gx = Math.cos(theta) * rad;
      const gz = Math.sin(theta) * rad - 0.55;
      const gy = getBankElevation(theta, ringT, gx, gz);

      dummy.position.set(gx, gy - 0.03, gz);
      dummy.rotation.set((rng() - 0.5) * 0.16, rng() * 6.28, (rng() - 0.5) * 0.16);
      dummy.scale.set(0.85 + rng() * 0.65, 0.72 + rng() * 0.75, 0.85 + rng() * 0.65);
      dummy.updateMatrix();
      grassTuftInst.setMatrixAt(i, dummy.matrix);

      tmpCol.setHex(bladePalette[(i * 3) % bladePalette.length]);
      grassTuftInst.setColorAt(i, tmpCol);
    }
    grassTuftInst.instanceColor.needsUpdate = true;
    grassTuftInst.instanceMatrix.needsUpdate = true;
    envGroup.add(grassTuftInst);

    // 16 Waterside Kakitsubata Iris Clumps (Sword leaves + Deep Violet-Indigo Blossoms with Yellow Guide)
    const irisLeafGeo = createArchingBladeGeometry(1.05, 0.062, 0.34, 0.12);
    const irisStalkGeo = new THREE.CylinderGeometry(0.012, 0.018, 0.86, 7);
    irisStalkGeo.translate(0, 0.43, 0);

    const irisPetalShape = new THREE.Shape();
    irisPetalShape.moveTo(0, 0);
    irisPetalShape.quadraticCurveTo(0.075, 0.09, 0.055, 0.22);
    irisPetalShape.quadraticCurveTo(0, 0.27, -0.055, 0.22);
    irisPetalShape.quadraticCurveTo(-0.075, 0.09, 0, 0);
    const irisPetalGeo = new THREE.ExtrudeGeometry(irisPetalShape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
      curveSegments: 10
    });

    const matIrisLeaf = new THREE.MeshStandardMaterial({
      map: textures.foliageBlade.map,
      normalMap: textures.foliageBlade.normalMap,
      color: oklchToHexInt(0.46, 0.138, 140),
      roughness: 0.58,
      side: THREE.DoubleSide
    });
    matIrisLeaf.name = 'matIrisLeaf';

    const matIrisPetal = new THREE.MeshStandardMaterial({
      color: oklchToHexInt(0.40, 0.168, 286),
      emissive: oklchToHexInt(0.18, 0.09, 286),
      emissiveIntensity: 0.22,
      roughness: 0.42,
      side: THREE.DoubleSide
    });
    matIrisPetal.name = 'matIrisPetal';

    const matIrisNectar = new THREE.MeshStandardMaterial({
      color: oklchToHexInt(0.82, 0.165, 90),
      roughness: 0.38
    });

    const irisAngles = [
      -2.86, -2.81, -2.77, -2.18,
      -2.13, -1.78, -1.73, -1.29,
      -1.25, -0.82, -0.77, -0.38,
      -0.33, 0.08, 0.13, 2.98
    ];
    irisAngles.forEach(function (ang, idx) {
      const pt = getShorePoint(ang, 0.96 + (idx % 3) * 0.03);
      const ig = new THREE.Group();
      ig.position.set(pt.x, -0.04, pt.z);
      ig.rotation.y = idx * 1.3;
      const sc = 0.86 + (idx % 4) * 0.12;
      ig.scale.setScalar(sc);

      // 5 sword leaves fanning out
      for (let l = 0; l < 5; l++) {
        const lf = new THREE.Mesh(irisLeafGeo, matIrisLeaf);
        lf.rotation.y = (l / 5) * Math.PI * 2 + 0.3;
        lf.scale.setScalar(0.82 + (l % 2) * 0.22);
        lf.castShadow = true;
        ig.add(lf);
      }

      // Flower stem + 3 drooping falls + 3 upright standards + yellow nectar crest
      const st = new THREE.Mesh(irisStalkGeo, matIrisLeaf);
      ig.add(st);

      const bloom = new THREE.Group();
      bloom.position.set(0, 0.86, 0);
      for (let p = 0; p < 3; p++) {
        const pa = (p / 3) * Math.PI * 2;
        const fall = new THREE.Mesh(irisPetalGeo, matIrisPetal);
        fall.rotation.set(1.18, pa, 0);
        bloom.add(fall);

        const std = new THREE.Mesh(irisPetalGeo, matIrisPetal);
        std.scale.setScalar(0.76);
        std.rotation.set(0.32, pa + Math.PI / 3, 0);
        bloom.add(std);
      }
      const crest = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), matIrisNectar);
      crest.scale.set(1, 0.6, 1);
      crest.position.y = 0.02;
      bloom.add(crest);
      ig.add(bloom);

      envGroup.add(ig);
    });

    // ========================================================================
    // LAYER 2G: 42 Sculpted Background Lily Pads (setColorAt) + 5 Blush Waterlily Buds
    // ========================================================================
    const decorPadGeo = createCuppedPadGeometry(0.58, 32, 6);
    const matDecorLilyPad = new THREE.MeshPhysicalMaterial({
      map: textures.lilyPad.map,
      normalMap: textures.lilyPad.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: textures.lilyPad.roughnessMap,
      color: 0xffffff,
      roughness: 0.48,
      metalness: 0.02,
      clearcoat: 0.26,
      clearcoatRoughness: 0.36,
      vertexColors: true
    });
    matDecorLilyPad.name = 'matDecorLilyPad';

    const decorPadCount = 42;
    const decorPadInst = new THREE.InstancedMesh(decorPadGeo, matDecorLilyPad, decorPadCount);
    decorPadInst.receiveShadow = true;
    decorPadInst.castShadow = true;

    const padTintPalette = [
      oklchToHexInt(0.62, 0.142, 142),
      oklchToHexInt(0.55, 0.135, 148),
      oklchToHexInt(0.66, 0.148, 132),
      oklchToHexInt(0.54, 0.118, 114),
      oklchToHexInt(0.52, 0.105, 86) // bronzed russet-olive pad
    ];
    const decorPadData = [];
    for (let i = 0; i < decorPadCount; i++) {
      // Cluster naturally in shallow bays behind and beside the stage without overlapping the 5 stage pads
      const ang = -Math.PI * 1.18 + (i / (decorPadCount - 1)) * Math.PI * 1.36 + (rng() - 0.5) * 0.12;
      const rFactor = 0.64 + (i % 4) * 0.075 + rng() * 0.06;
      const pt = getShorePoint(ang, rFactor);
      const sc = 0.64 + rng() * 0.66;
      const rot = rng() * Math.PI * 2;
      decorPadData.push({ x: pt.x, z: pt.z, scale: sc, rot: rot, phase: rng() * 6.28 });

      tmpCol.setHex(padTintPalette[i % padTintPalette.length]);
      decorPadInst.setColorAt(i, tmpCol);
    }
    decorPadInst.instanceColor.needsUpdate = true;
    envGroup.add(decorPadInst);

    // 5 Natural Blush-Pink / Cream Waterlily Buds (Non-emissive botanical buds among background pads)
    const matBudSepal = new THREE.MeshStandardMaterial({
      color: oklchToHexInt(0.35, 0.115, 142),
      roughness: 0.55
    });
    const matBudPetal = new THREE.MeshPhysicalMaterial({
      color: oklchToHexInt(0.76, 0.078, 12),
      roughness: 0.36,
      clearcoat: 0.35,
      clearcoatRoughness: 0.25
    });
    matBudPetal.name = 'matWaterlilyBud';

    const budPetalGeo = irisPetalGeo.clone();
    budPetalGeo.scale(1.15, 0.95, 1.4);
    const budSpots = [
      [-6.1, -1.1],
      [-4.8, -3.2],
      [-1.5, -3.8],
      [2.1, -3.5],
      [5.9, -1.4]
    ];
    const naturalBuds = [];
    budSpots.forEach(function (bs, bi) {
      const bg = new THREE.Group();
      bg.position.set(bs[0], 0.02, bs[1]);
      const sc = 0.88 + (bi % 3) * 0.14;
      bg.scale.setScalar(sc);

      for (let s = 0; s < 4; s++) {
        const sep = new THREE.Mesh(budPetalGeo, matBudSepal);
        sep.rotation.set(0.62, (s / 4) * Math.PI * 2, 0);
        bg.add(sep);
      }
      for (let p = 0; p < 6; p++) {
        const pet = new THREE.Mesh(budPetalGeo, matBudPetal);
        pet.rotation.set(0.28 + (bi % 2) * 0.14, (p / 6) * Math.PI * 2 + 0.25, 0);
        pet.scale.setScalar(0.88);
        pet.castShadow = true;
        bg.add(pet);
      }
      envGroup.add(bg);
      naturalBuds.push({ group: bg, x: bs[0], z: bs[1], phase: bi * 1.1 });
    });

    // ========================================================================
    // LAYER 3: Back-Shore Weeping Willows (3) + Broadleaf Trees (5) + Drifting Water Mist (4)
    // ========================================================================
    const matTreeBark = new THREE.MeshStandardMaterial({
      map: textures.wood.map,
      normalMap: textures.wood.normalMap,
      color: oklchToHexInt(0.24, 0.042, 62),
      roughness: 0.92
    });
    matTreeBark.name = 'matTreeBark';

    const matWillowFoliage = new THREE.MeshStandardMaterial({
      map: textures.foliageBlade.map,
      normalMap: textures.foliageBlade.normalMap,
      color: oklchToHexInt(0.27, 0.088, 148),
      roughness: 0.78,
      side: THREE.DoubleSide
    });
    matWillowFoliage.name = 'matWillowFoliage';

    const matBroadleafCanopy = new THREE.MeshStandardMaterial({
      map: textures.shoreMudGrass.map,
      normalMap: textures.shoreMudGrass.normalMap,
      color: oklchToHexInt(0.22, 0.076, 152),
      roughness: 0.88
    });
    matBroadleafCanopy.name = 'matBroadleafCanopy';

    // Hanging weeping willow curtain ribbon geometry
    const willowCurtainGeo = (function () {
      const pos = [];
      const uvs = [];
      const idx = [];
      const strands = 3;
      const segs = 7;
      let vo = 0;
      for (let st = 0; st < strands; st++) {
        const ox = (st - 1) * 0.16;
        const oz = ((st % 2) - 0.5) * 0.12;
        const len = 1.85 + (st % 2) * 0.42;
        for (let s = 0; s <= segs; s++) {
          const t = s / segs;
          const py = -len * t;
          const swayX = ox + Math.sin(t * 2.4 + st) * 0.08;
          // Leaflets widen slightly in middle, taper to delicate tip
          const w = 0.085 * Math.sin(Math.max(0.08, t) * Math.PI * 0.92) + 0.012;
          pos.push(swayX - w, py, oz, swayX + w, py, oz);
          uvs.push(0, t, 1, t);
        }
        for (let s = 0; s < segs; s++) {
          const a = vo + s * 2;
          idx.push(a, a + 2, a + 3, a, a + 3, a + 1);
        }
        vo += (segs + 1) * 2;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    })();

    const canopyPuffGeo = new THREE.IcosahedronGeometry(1.0, 2);
    const cpPos = canopyPuffGeo.attributes.position;
    for (let i = 0; i < cpPos.count; i++) {
      const cx = cpPos.getX(i);
      const cy = cpPos.getY(i);
      const cz = cpPos.getZ(i);
      const puff = 1.0 + 0.16 * Math.sin(cx * 4.2 + cy * 3.8 + cz * 4.0);
      cpPos.setXYZ(i, cx * 1.25 * puff, cy * 0.76 * puff, cz * 1.15 * puff);
    }
    canopyPuffGeo.computeVertexNormals();

    // 3 Weeping Willows positioned to frame left-back, center-right-back, and right-back
    // (preserving an open moonlit mountain vista gap around x = -10.5..-6.8!)
    const willowCurtainPivots = [];
    const willowSpecs = [
      { x: -13.6, y: 0.75, z: -11.4, sc: 1.05, leanX: 1.15, yaw: 0.35 },
      { x: -2.6, y: 0.82, z: -12.6, sc: 1.12, leanX: -0.75, yaw: -0.25 },
      { x: 10.8, y: 0.78, z: -10.8, sc: 1.08, leanX: -1.10, yaw: 0.55 }
    ];

    willowSpecs.forEach(function (ws, wi) {
      const wg = new THREE.Group();
      wg.position.set(ws.x, ws.y, ws.z);
      wg.scale.setScalar(ws.sc);
      wg.rotation.y = ws.yaw;

      // Curved trunk via TubeGeometry
      const trunkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.4, 0),
        new THREE.Vector3(ws.leanX * 0.25, 0.9, 0.15),
        new THREE.Vector3(ws.leanX * 0.55, 2.05, 0.32),
        new THREE.Vector3(ws.leanX * 0.75, 2.85, 0.42)
      ]);
      const trunkMesh = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 12, 0.24, 8, false), matTreeBark);
      trunkMesh.raycast = noopRaycast;
      wg.add(trunkMesh);

      // 4 Arching main boughs + crown puffs + hanging willow curtains
      for (let b = 0; b < 4; b++) {
        const ba = (b / 4) * Math.PI * 2 + 0.4;
        const bx = Math.cos(ba) * 1.85 + ws.leanX * 0.65;
        const bz = Math.sin(ba) * 1.55 + 0.35;
        const boughCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(ws.leanX * 0.62, 2.35, 0.35),
          new THREE.Vector3((ws.leanX * 0.62 + bx) * 0.55, 3.25, bz * 0.55),
          new THREE.Vector3(bx, 2.85, bz)
        ]);
        const bough = new THREE.Mesh(new THREE.TubeGeometry(boughCurve, 9, 0.11, 7, false), matTreeBark);
        bough.raycast = noopRaycast;
        wg.add(bough);

        const crown = new THREE.Mesh(canopyPuffGeo, matWillowFoliage);
        crown.position.set(bx * 0.85, 3.05, bz * 0.85);
        crown.scale.set(1.15, 0.82, 1.05);
        crown.raycast = noopRaycast;
        wg.add(crown);

        // Hanging willow curtains dangling toward the pond surface
        for (let c = 0; c < 5; c++) {
          const frac = 0.45 + (c / 4) * 0.55;
          const pt = boughCurve.getPoint(frac);
          const pivot = new THREE.Group();
          pivot.position.set(pt.x + (c - 2) * 0.22, pt.y, pt.z + ((c % 2) - 0.5) * 0.26);
          pivot.rotation.y = ba + c * 0.5;
          const curtain = new THREE.Mesh(willowCurtainGeo, matWillowFoliage);
          curtain.raycast = noopRaycast;
          pivot.add(curtain);
          wg.add(pivot);
          willowCurtainPivots.push({ pivot: pivot, phase: wi * 1.7 + b * 0.9 + c * 0.6 });
        }
      }

      envGroup.add(wg);
    });

    // 5 Waterside Broadleaf Trees framing the background forest edge
    const broadleafSpecs = [
      { x: -17.2, y: 0.7, z: -14.8, sc: 1.25 },
      { x: -5.4, y: 0.8, z: -15.4, sc: 0.96 },
      { x: 2.4, y: 0.8, z: -14.2, sc: 1.08 },
      { x: 6.8, y: 0.75, z: -15.0, sc: 1.18 },
      { x: 15.2, y: 0.7, z: -13.6, sc: 1.28 }
    ];
    broadleafSpecs.forEach(function (bs, bi) {
      const tg = new THREE.Group();
      tg.position.set(bs.x, bs.y, bs.z);
      tg.scale.setScalar(bs.sc);

      const tCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.3, 0),
        new THREE.Vector3((bi % 2 === 0 ? 0.2 : -0.2), 1.1, 0.1),
        new THREE.Vector3(0, 2.2, 0.15)
      ]);
      const tr = new THREE.Mesh(new THREE.TubeGeometry(tCurve, 8, 0.19, 7, false), matTreeBark);
      tr.raycast = noopRaycast;
      tg.add(tr);

      const offsets = [
        [0, 2.45, 0, 1.35],
        [-0.95, 2.15, 0.25, 1.05],
        [0.95, 2.20, -0.15, 1.10],
        [0.15, 2.95, -0.20, 0.95]
      ];
      offsets.forEach(function (of) {
        const lobe = new THREE.Mesh(canopyPuffGeo, matBroadleafCanopy);
        lobe.position.set(of[0], of[1], of[2]);
        lobe.scale.setScalar(of[3]);
        lobe.raycast = noopRaycast;
        tg.add(lobe);
      });

      envGroup.add(tg);
    });

    // 4 Drifting Low Night Mist Ribbons over the back pond water
    const mistRibbons = [];
    const mistSpecs = [
      { x: -7.5, y: 0.36, z: -8.2, sx: 11.5, sy: 0.85, op: 0.17, spd: 0.22 },
      { x: 3.8, y: 0.42, z: -9.6, sx: 13.0, sy: 0.95, op: 0.16, spd: -0.18 },
      { x: -2.2, y: 0.52, z: -12.4, sx: 16.5, sy: 1.15, op: 0.18, spd: 0.15 },
      { x: 8.2, y: 0.38, z: -7.6, sx: 10.2, sy: 0.80, op: 0.14, spd: -0.20 }
    ];
    mistSpecs.forEach(function (ms, mi) {
      const mMat = new THREE.MeshBasicMaterial({
        map: textures.softGlow,
        color: oklchToHexInt(0.38, 0.048, 228),
        transparent: true,
        opacity: ms.op,
        depthWrite: false,
        fog: true
      });
      const mm = new THREE.Mesh(haloPlaneGeo, mMat);
      mm.position.set(ms.x, ms.y, ms.z);
      mm.scale.set(ms.sx, ms.sy, 1);
      mm.raycast = noopRaycast;
      envGroup.add(mm);
      mistRibbons.push({ mesh: mm, baseX: ms.x, spd: ms.spd, phase: mi * 1.6 });
    });

    // ========================================================================
    // LAYER 1: Foreground 4-Corner Silhouette Framing (Zero Stage/Raycast Interference)
    // ========================================================================
    const fgGroup = new THREE.Group();
    envGroup.add(fgGroup);

    const matFgSilhouette = new THREE.MeshStandardMaterial({
      map: textures.foliageBlade.map,
      color: oklchToHexInt(0.15, 0.055, 156),
      roughness: 0.84,
      side: THREE.DoubleSide
    });
    matFgSilhouette.name = 'matForegroundSilhouette';

    // Bottom-Left & Bottom-Right water corners (x = ±2.85..±5.85, z = +5.35..+7.1 -> ndcX ~ ±0.70..±1.02, ndcY < -0.60)
    const fgSedgeGeo = createArchingBladeGeometry(0.96, 0.068, 0.58, 0.30);
    const matFgSedgeInst = matFgSilhouette.clone();
    matFgSedgeInst.name = 'matForegroundSedgeInst';
    const fgSedgeInst = new THREE.InstancedMesh(fgSedgeGeo, matFgSedgeInst, 36);
    fgSedgeInst.raycast = noopRaycast;
    let sIdx = 0;
    for (let side = -1; side <= 1; side += 2) {
      for (let k = 0; k < 18; k++) {
        const fx = side * (2.88 + (k % 6) * 0.48 + rng() * 0.22);
        const fz = 5.38 + Math.floor(k / 6) * 0.52 + rng() * 0.20;
        dummy.position.set(fx, -0.06, fz);
        dummy.rotation.set(0, (side < 0 ? 0.35 : Math.PI - 0.35) + (rng() - 0.5) * 0.90, 0);
        dummy.scale.setScalar(0.62 + (k % 4) * 0.12);
        dummy.updateMatrix();
        fgSedgeInst.setMatrixAt(sIdx++, dummy.matrix);
      }

      // Mossy corner stone strictly in bottom-left / bottom-right corner
      const fgStone = new THREE.Mesh(rockGeos[side < 0 ? 1 : 3], matShoreStone);
      fgStone.position.set(side * 3.75, -0.16, 5.72);
      fgStone.scale.set(0.68, 0.46, 0.60);
      fgStone.rotation.y = side * 0.8;
      fgStone.raycast = noopRaycast;
      fgGroup.add(fgStone);
    }
    fgSedgeInst.instanceMatrix.needsUpdate = true;
    fgGroup.add(fgSedgeInst);

    // 3 Foreground corner floating lily pads (with vertexColors-compatible material)
    const matFgPad = matFgSilhouette.clone();
    matFgPad.vertexColors = true;
    const fgPadSpots = [
      [-2.95, 5.48, 0.72, 0.5],
      [3.05, 5.42, 0.76, 2.1],
      [4.15, 5.82, 0.60, 3.8]
    ];
    fgPadSpots.forEach(function (fp) {
      const pm = new THREE.Mesh(decorPadGeo, matFgPad);
      pm.position.set(fp[0], 0.015, fp[1]);
      pm.scale.setScalar(fp[2]);
      pm.rotation.y = fp[3];
      pm.raycast = noopRaycast;
      fgGroup.add(pm);
    });

    // Top-Left & Top-Right hanging weeping willow silhouette fronds (ndcX ~ ±0.64..±1.04, ndcY > +0.62)
    const fgTwigGeo = (function () {
      const pos = [];
      const uvs = [];
      const idx = [];
      const segs = 6;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const py = -0.86 * t;
        const px = 0.22 * Math.sin(t * 1.6);
        const w = 0.062 * Math.sin(Math.max(0.1, t) * Math.PI * 0.9) + 0.008;
        pos.push(px - w, py, 0, px + w, py, 0);
        uvs.push(0, t, 1, t);
      }
      for (let s = 0; s < segs; s++) {
        const a = s * 2;
        idx.push(a, a + 2, a + 3, a, a + 3, a + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    })();

    const fgWillowFronds = [];
    for (let side = -1; side <= 1; side += 2) {
      const cornerBoughCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 5.65, 6.55, 5.65),
        new THREE.Vector3(side * 3.95, 6.26, 5.55),
        new THREE.Vector3(side * 2.55, 6.02, 5.45)
      ]);
      const boughMesh = new THREE.Mesh(new THREE.TubeGeometry(cornerBoughCurve, 10, 0.050, 6, false), matTreeBark);
      boughMesh.raycast = noopRaycast;
      fgGroup.add(boughMesh);

      for (let f = 0; f < 8; f++) {
        const u = 0.10 + (f / 7) * 0.88;
        const pt = cornerBoughCurve.getPoint(u);
        const pivot = new THREE.Group();
        pivot.position.set(pt.x, pt.y, pt.z + ((f % 2) - 0.5) * 0.16);
        pivot.rotation.y = side * 0.25 + (f % 3) * 0.35;
        const frond = new THREE.Mesh(fgTwigGeo, matFgSilhouette);
        const scY = lerp(1.02, 0.64, u);
        frond.scale.set(side * -0.92, scY, 0.92);
        frond.raycast = noopRaycast;
        pivot.add(frond);
        fgGroup.add(pivot);
        fgWillowFronds.push({ pivot: pivot, phase: f * 0.7 + (side < 0 ? 0 : 2.1) });
      }
    }

    // ========================================================================
    // Ambient Fireflies (48), Dynamic 3D Water Ripple Pool (24), & Golden Symphony Lotus Blooms
    // ========================================================================
    const matFireflyGlow = new THREE.MeshStandardMaterial({
      map: textures.starCrystal.map,
      color: oklchToHexInt(0.88, 0.175, 96),
      emissive: oklchToHexInt(0.82, 0.185, 94),
      emissiveIntensity: 1.35,
      roughness: 0.2,
      metalness: 0.05
    });
    matFireflyGlow.name = 'matFireflyGlow';

    const fireflyGeo = new THREE.SphereGeometry(0.058, 16, 12);
    const fireflyCount = 48;
    const fireflyInst = new THREE.InstancedMesh(fireflyGeo, matFireflyGlow, fireflyCount);
    fireflyInst.frustumCulled = false;
    const fireflyData = [];
    for (let i = 0; i < fireflyCount; i++) {
      const ang = (i / fireflyCount) * Math.PI * 2;
      const r = 3.4 + ((i * 17) % 11) * 0.68;
      fireflyData.push({
        baseX: Math.cos(ang) * r,
        baseY: 0.65 + (i % 6) * 0.52,
        baseZ: Math.sin(ang) * r * 0.66 - 0.6,
        speed: 0.65 + (i % 5) * 0.20,
        phase: i * 0.83
      });
    }
    envGroup.add(fireflyInst);

    // Dynamic 3D Water Ripple Ring Pool
    const matWaterRipple = new THREE.MeshStandardMaterial({
      map: textures.water.map,
      normalMap: textures.water.normalMap,
      color: oklchToHexInt(0.76, 0.125, 202),
      emissive: oklchToHexInt(0.55, 0.135, 198),
      emissiveIntensity: 0.65,
      roughness: 0.14,
      metalness: 0.1,
      transparent: true,
      opacity: 0.75,
      depthWrite: false
    });
    matWaterRipple.name = 'matWaterRipple';

    const rippleGeo = new THREE.TorusGeometry(0.45, 0.030, 14, 36);
    rippleGeo.rotateX(Math.PI / 2);
    const ripples = [];
    for (let i = 0; i < 24; i++) {
      const mat = matWaterRipple.clone();
      mat.name = 'matWaterRipple';
      const mesh = new THREE.Mesh(rippleGeo, mat);
      mesh.visible = false;
      mesh.position.y = 0.035;
      mesh.raycast = noopRaycast;
      envGroup.add(mesh);
      ripples.push({ mesh: mesh, active: false, age: 0, maxAge: 1.2, maxScale: 3.2 });
    }

    function spawnRipple(x, z, maxScale, tintHex) {
      for (let i = 0; i < ripples.length; i++) {
        const rp = ripples[i];
        if (!rp.active) {
          rp.active = true;
          rp.age = 0;
          rp.maxAge = 1.05 + (maxScale || 2.6) * 0.18;
          rp.maxScale = maxScale || 2.6;
          rp.mesh.position.set(x, 0.035, z);
          rp.mesh.scale.setScalar(0.35);
          if (tintHex !== undefined) {
            rp.mesh.material.emissive.setHex(tintHex);
          } else {
            rp.mesh.material.emissive.setHex(oklchToHexInt(0.58, 0.135, 198));
          }
          rp.mesh.material.opacity = 0.82;
          rp.mesh.visible = true;
          return;
        }
      }
    }

    // Celebratory Golden 3D Lotus Blossoms (bloom during STATE_ENSEMBLE_WAVE_SYMPHONY!)
    const matLotusBloom = new THREE.MeshStandardMaterial({
      map: textures.starCrystal.map,
      normalMap: textures.starCrystal.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: textures.starCrystal.roughnessMap,
      color: PALETTE.lotusGold,
      emissive: oklchToHexInt(0.72, 0.17, 74),
      emissiveIntensity: 0.58,
      roughness: 0.22,
      metalness: 0.18
    });
    matLotusBloom.name = 'matLotusBloom';

    const matLotusCore = new THREE.MeshStandardMaterial({
      color: oklchToHexInt(0.86, 0.16, 74),
      emissive: oklchToHexInt(0.76, 0.18, 66),
      emissiveIntensity: 1.05,
      roughness: 0.2
    });

    const lotusBloomGroup = new THREE.Group();
    lotusBloomGroup.visible = false;
    envGroup.add(lotusBloomGroup);

    const petalShape = new THREE.Shape();
    petalShape.moveTo(0, 0);
    petalShape.quadraticCurveTo(0.18, 0.24, 0, 0.58);
    petalShape.quadraticCurveTo(-0.18, 0.24, 0, 0);
    const petalGeo = new THREE.ExtrudeGeometry(petalShape, {
      depth: 0.03,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 3,
      curveSegments: 20
    });

    const lotusPositions = [
      [-3.5, 1.85],
      [-1.2, 2.15],
      [1.2, 2.15],
      [3.5, 1.85]
    ];
    const lotusFlowers = [];
    lotusPositions.forEach(function (lp) {
      const fl = new THREE.Group();
      fl.position.set(lp[0], 0.06, lp[1]);
      const petals = [];
      for (let p = 0; p < 8; p++) {
        const pivot = new THREE.Group();
        pivot.rotation.y = (p / 8) * Math.PI * 2;
        const pm = new THREE.Mesh(petalGeo, matLotusBloom);
        pm.rotation.x = 0.55;
        pm.castShadow = true;
        pivot.add(pm);
        fl.add(pivot);
        petals.push(pm);
      }
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 18), matLotusCore);
      core.position.y = 0.12;
      fl.add(core);
      lotusBloomGroup.add(fl);
      lotusFlowers.push({ group: fl, petals: petals });
    });

    let lotusBloomTimer = 0;
    function triggerLotusSymphonyBloom(duration) {
      lotusBloomTimer = Math.max(lotusBloomTimer, duration || 4.8);
      lotusBloomGroup.visible = true;
    }

    // ========================================================================
    // Per-Frame Pond & Atmospheric Animation Update
    // ========================================================================
    function update(time, dt) {
      // 1) Scroll capillary normal/albedo map & update 3-wave water vertices + exact analytical normals!
      const offX = Math.sin(time * 0.11) * 0.06;
      const offY = time * 0.015;
      textures.water.map.offset.set(offX, offY);
      textures.water.normalMap.offset.set(offX, offY);
      textures.water.roughnessMap.offset.set(offX, offY);

      const wPos = waterGeo.attributes.position;
      const wNorm = waterGeo.attributes.normal;
      const t1 = time * 1.55;
      const t2 = time * 1.28;
      const t3 = time * 2.05;

      for (let i = 0; i < wPos.count; i++) {
        const wx = wPos.getX(i);
        const wz = wPos.getZ(i);

        const p1 = wx * 0.62 + wz * 0.28 + t1;
        const p2 = -wx * 0.46 + wz * 0.72 + t2;
        const p3 = wx * 1.12 - wz * 0.86 + t3;

        const wy = Math.sin(p1) * 0.015 + Math.sin(p2) * 0.011 + Math.cos(p3) * 0.006;
        wPos.setY(i, wy);

        // Exact partial derivatives dh/dx and dh/dz for glistening moonlight & lantern wave facets
        const c1 = Math.cos(p1) * 0.015;
        const c2 = Math.cos(p2) * 0.011;
        const s3 = -Math.sin(p3) * 0.006;

        const dhdx = c1 * 0.62 - c2 * 0.46 + s3 * 1.12;
        const dhdz = c1 * 0.28 + c2 * 0.72 - s3 * 0.86;

        const nx = -dhdx;
        const ny = 1.0;
        const nz = -dhdz;
        const invL = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        wNorm.setXYZ(i, nx * invL, ny * invL, nz * invL);
      }
      wPos.needsUpdate = true;
      wNorm.needsUpdate = true;

      // 2) Sway curved cattail stems + synchronized velvet heads + male tips
      for (let i = 0; i < reedCount; i++) {
        const rd = reedData[i];
        const sway = Math.sin(time * 1.35 + rd.phase) * 0.062 + rd.lean;
        dummy.position.set(rd.x, -0.14, rd.z);
        dummy.rotation.set(sway * 0.45, rd.yaw, sway);
        dummy.scale.setScalar(rd.scale);
        dummy.updateMatrix();
        reedInst.setMatrixAt(i, dummy.matrix);
        if (i < cattailCount) {
          cattailInst.setMatrixAt(i, dummy.matrix);
          cattailMaleInst.setMatrixAt(i, dummy.matrix);
        }
      }
      reedInst.instanceMatrix.needsUpdate = true;
      cattailInst.instanceMatrix.needsUpdate = true;
      cattailMaleInst.instanceMatrix.needsUpdate = true;

      // 3) Sway 180 arching reed leaf blades
      for (let i = 0; i < bladeCount; i++) {
        const bd = bladeData[i];
        const sway = Math.sin(time * 1.65 + bd.phase) * 0.075;
        dummy.position.set(bd.x, -0.06, bd.z);
        dummy.rotation.set(sway * 0.4, bd.yaw, sway);
        dummy.scale.setScalar(bd.scale);
        dummy.updateMatrix();
        bladeInst.setMatrixAt(i, dummy.matrix);
      }
      bladeInst.instanceMatrix.needsUpdate = true;

      // 4) Bob 42 sculpted background lily pads & 5 blush waterlily buds on exact wave surface
      for (let i = 0; i < decorPadCount; i++) {
        const dp = decorPadData[i];
        const wy = getWaterSurfaceY(dp.x, dp.z, time);
        dummy.position.set(dp.x, wy + 0.014, dp.z);
        dummy.rotation.set(Math.sin(time + dp.phase) * 0.028, dp.rot, Math.cos(time + dp.phase) * 0.028);
        dummy.scale.setScalar(dp.scale);
        dummy.updateMatrix();
        decorPadInst.setMatrixAt(i, dummy.matrix);
      }
      decorPadInst.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < naturalBuds.length; i++) {
        const nb = naturalBuds[i];
        nb.group.position.y = getWaterSurfaceY(nb.x, nb.z, time) + 0.012;
        nb.group.rotation.z = Math.sin(time * 1.3 + nb.phase) * 0.04;
      }

      // 5) Gentle breeze on weeping willow curtains, foreground willow fronds, night mist & clouds
      for (let i = 0; i < willowCurtainPivots.length; i++) {
        const wc = willowCurtainPivots[i];
        wc.pivot.rotation.z = Math.sin(time * 1.15 + wc.phase) * 0.055;
        wc.pivot.rotation.x = Math.cos(time * 0.95 + wc.phase) * 0.035;
      }
      for (let i = 0; i < fgWillowFronds.length; i++) {
        const fw = fgWillowFronds[i];
        fw.pivot.rotation.z = Math.sin(time * 1.25 + fw.phase) * 0.042;
      }
      for (let i = 0; i < mistRibbons.length; i++) {
        const mr = mistRibbons[i];
        mr.mesh.position.x = mr.baseX + Math.sin(time * 0.14 + mr.phase) * 2.2;
      }
      for (let i = 0; i < nightClouds.length; i++) {
        const nc = nightClouds[i];
        nc.mesh.position.x = nc.baseX + Math.sin(time * 0.06 * nc.spd + i) * 1.8;
      }

      // 6) Twinkle 110 stars & float 48 fireflies
      for (let i = 0; i < starCount; i++) {
        const st = skyStarData[i];
        const tw = st.baseScale * (0.68 + 0.36 * Math.sin(time * st.speed + st.phase));
        dummy.position.set(st.x, st.y, st.z);
        dummy.rotation.set(0, 0, time * 0.3);
        dummy.scale.setScalar(tw);
        dummy.updateMatrix();
        skyStarInst.setMatrixAt(i, dummy.matrix);
      }
      skyStarInst.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < fireflyCount; i++) {
        const ff = fireflyData[i];
        const fx = ff.baseX + Math.sin(time * ff.speed + ff.phase) * 0.55;
        const fy = ff.baseY + Math.sin(time * (ff.speed * 1.3) + ff.phase * 1.7) * 0.26;
        const fz = ff.baseZ + Math.cos(time * ff.speed + ff.phase) * 0.45;
        const pulse = 0.62 + 0.46 * Math.sin(time * 3.2 + ff.phase);
        dummy.position.set(fx, fy, fz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(pulse);
        dummy.updateMatrix();
        fireflyInst.setMatrixAt(i, dummy.matrix);
      }
      fireflyInst.instanceMatrix.needsUpdate = true;

      // 7) Subtle warm candle flicker in all 4 lanterns
      for (let i = 0; i < lanternCores.length; i++) {
        const flk = 0.97 + 0.04 * Math.sin(time * 4.3 + i * 1.7) + 0.02 * Math.cos(time * 9.1 + i);
        lanternCores[i].scale.set(1, flk, 1);
        lanternLights[i].light.intensity = lanternLights[i].baseInt * flk;
      }

      // 8) Expand & fade active 3D pond ripples
      for (let i = 0; i < ripples.length; i++) {
        const rp = ripples[i];
        if (!rp.active) continue;
        rp.age += dt;
        const p = rp.age / rp.maxAge;
        if (p >= 1) {
          rp.active = false;
          rp.mesh.visible = false;
        } else {
          const s = 0.35 + (rp.maxScale - 0.35) * (1 - Math.pow(1 - p, 2.2));
          rp.mesh.scale.set(s, s, 1);
          rp.mesh.position.y = getWaterSurfaceY(rp.mesh.position.x, rp.mesh.position.z, time) + 0.028;
          rp.mesh.material.opacity = 0.82 * (1 - p);
        }
      }

      // 9) Update celebratory golden lotus blossoms
      if (lotusBloomTimer > 0) {
        lotusBloomTimer = Math.max(0, lotusBloomTimer - dt);
        const openAmt = Math.min(1, lotusBloomTimer > 0.6 ? 1 : lotusBloomTimer / 0.6);
        for (let i = 0; i < lotusFlowers.length; i++) {
          const lf = lotusFlowers[i];
          lf.group.rotation.y += dt * 0.9;
          lf.group.scale.setScalar(0.3 + 0.85 * openAmt);
          for (let p = 0; p < lf.petals.length; p++) {
            lf.petals[p].rotation.x = 0.3 + openAmt * 0.72;
          }
        }
        if (lotusBloomTimer <= 0) {
          lotusBloomGroup.visible = false;
        }
      }
    }

    return {
      envGroup: envGroup,
      waterMesh: waterMesh,
      lotusBloomGroup: lotusBloomGroup,
      matContactShadow: matContactShadow,
      getWaterSurfaceY: getWaterSurfaceY,
      getBedHeight: getBedHeight,
      spawnRipple: spawnRipple,
      triggerLotusSymphonyBloom: triggerLotusSymphonyBloom,
      update: update
    };
  }

  window.PondStage = {
    buildPondEnvironment: buildPondEnvironment
  };
})();
