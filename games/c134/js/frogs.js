// ============================================================================
// 5 Organically Sculpted Amphibian Choir Frogs (5 Species Morphologies & Skins),
// Wet Mucus Clearcoat PBR, Dynamic Vocal-Sac Translucent Cheeks, Internal Star/Orb
// Accumulations, Cupped Radial-Veined Stage Lily Pads (y=0.0 seat), Underwater Stems,
// 28 Real 3D Water Droplet Beads, and Multi-Layer Grounded Contact Shadows
// ============================================================================
(function () {
  'use strict';

  const {
    MECHANISM_CONFIG,
    PALETTE,
    FROG_PROFILES,
    oklchToRgb,
    oklchToHexInt
  } = window.GameConfig;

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

  // Beveled 5-pointed 3D star geometry (for high-note star motes & dizzy crown)
  function createBeveledStarGeometry(outerR, innerR, depth) {
    const shape = new THREE.Shape();
    const pts = 5;
    for (let i = 0; i < pts * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i / (pts * 2)) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: depth,
      bevelEnabled: true,
      bevelThickness: depth * 0.45,
      bevelSize: outerR * 0.14,
      bevelSegments: 3,
      curveSegments: 16
    });
    geo.center();
    return geo;
  }

  // Helper to evaluate local stage pad surface height at radial ratio t in [0..1] and angle ang
  function evalPadSurfaceY(t, ang) {
    const tc = clamp01(t);
    const cupY = 0.048 * Math.pow(tc, 2.4);
    const spoke13 = Math.pow(Math.abs(Math.cos(ang * 6.5)), 12);
    const veinY = spoke13 * 0.008 * smoothstep(0.08, 0.35, tc) * (1.0 - tc * 0.25);
    return cupY + veinY;
  }

  // Sculpted cupped, radial-veined, thick-rimmed 3D stage lily pad (center seat strictly at local y = 0.0!)
  function createStageLilyPadGeometry(radius, centerOklch, rimOklch) {
    const radialSegs = 56;
    const ringSegs = 12;
    const sinusHalf = 0.18; // 0.36 rad total V-sinus stem notch
    const span = Math.PI * 2 - sinusHalf * 2;

    const cCenter = oklchToRgb(centerOklch[0], centerOklch[1], centerOklch[2]);
    const cRim = oklchToRgb(rimOklch[0], rimOklch[1], rimOklch[2]);
    // Normalize vertex color relative to cCenter so texture albedo isn't double-darkened
    const baseR = Math.max(40, cCenter.r);
    const baseG = Math.max(40, cCenter.g);
    const baseB = Math.max(40, cCenter.b);

    const positions = [];
    const uvs = [];
    const colors = [];
    const indices = [];

    // Rings: 0..ringSegs (top blade), ringSegs+1 (rolled outer upper lip), ringSegs+2 (outer lower bevel), ringSegs+3 (underside)
    const totalRings = ringSegs + 3;
    for (let ir = 0; ir <= totalRings; ir++) {
      let tRing, rimState;
      if (ir <= ringSegs) {
        tRing = ir / ringSegs;
        rimState = 0;
      } else if (ir === ringSegs + 1) {
        tRing = 1.014;
        rimState = 1;
      } else if (ir === ringSegs + 2) {
        tRing = 1.006;
        rimState = 2;
      } else {
        tRing = 0.25;
        rimState = 3;
      }

      for (let ia = 0; ia <= radialSegs; ia++) {
        const uAng = ia / radialSegs;
        const ang = sinusHalf + uAng * span;

        // Soften sinus notch corners into organic heart-lobed margins
        const notchDist = Math.min(uAng, 1.0 - uAng);
        const lobeRound = smoothstep(0.0, 0.055, notchDist);
        const marginWave = 1.0 + 0.024 * Math.sin(ang * 7.0 + 0.3) + 0.013 * Math.cos(ang * 11.0 - 0.8);
        const r = radius * tRing * lerp(0.16, marginWave * (0.82 + 0.18 * lobeRound), smoothstep(0.0, 0.22, tRing));

        const px = Math.cos(ang) * r;
        const pz = Math.sin(ang) * r;

        const surfY = evalPadSurfaceY(Math.min(1, tRing), ang);
        let py;
        if (rimState === 0) {
          py = surfY;
        } else if (rimState === 1) {
          py = surfY + 0.008;
        } else if (rimState === 2) {
          py = surfY - 0.047;
        } else {
          py = -0.055;
        }

        positions.push(px, py, pz);
        uvs.push(
          clamp01(0.5 + (px / (radius * 1.05)) * 0.48),
          clamp01(0.5 + (pz / (radius * 1.05)) * 0.48)
        );

        const rimT = smoothstep(0.60, 0.99, Math.min(1, tRing)) + (1 - lobeRound) * 0.35;
        const rt = clamp01(rimT);
        const underShade = rimState >= 2 ? 0.58 : 1.0;
        const vr = lerp(1.04, (cRim.r / baseR) * 1.05, rt) * underShade;
        const vg = lerp(1.04, (cRim.g / baseG) * 1.05, rt) * underShade;
        const vb = lerp(1.02, (cRim.b / baseB) * 1.05, rt) * underShade;
        colors.push(vr, vg, vb);
      }
    }

    const stride = radialSegs + 1;
    for (let ir = 0; ir < totalRings; ir++) {
      for (let ia = 0; ia < radialSegs; ia++) {
        const a = ir * stride + ia;
        const b = a + 1;
        const c = (ir + 1) * stride + ia;
        const d = c + 1;
        // ang sweeps clockwise from +Y view, so (a, d, c) and (a, b, d) produce outward +Y / outer rim normals!
        indices.push(a, d, c, a, b, d);
      }
    }

    // Close V-sinus side walls so notch has solid 0.055m botanical leaf thickness
    for (let side = 0; side < 2; side++) {
      const ia = side === 0 ? 0 : radialSegs;
      for (let ir = 0; ir < ringSegs; ir++) {
        const top0 = ir * stride + ia;
        const top1 = (ir + 1) * stride + ia;
        // Add small downward lip triangles along sinus cut
        const baseIdx = positions.length / 3;
        const p0x = positions[top0 * 3];
        const p0y = positions[top0 * 3 + 1];
        const p0z = positions[top0 * 3 + 2];
        const p1x = positions[top1 * 3];
        const p1y = positions[top1 * 3 + 1];
        const p1z = positions[top1 * 3 + 2];

        positions.push(p0x, p0y, p0z, p1x, p1y, p1z, p0x, p0y - 0.045, p0z, p1x, p1y - 0.045, p1z);
        uvs.push(0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5);
        colors.push(0.75, 0.68, 0.58, 0.75, 0.68, 0.58, 0.52, 0.48, 0.42, 0.52, 0.48, 0.42);
        if (side === 0) {
          indices.push(baseIdx, baseIdx + 1, baseIdx + 3, baseIdx, baseIdx + 3, baseIdx + 2);
        } else {
          indices.push(baseIdx, baseIdx + 3, baseIdx + 1, baseIdx, baseIdx + 2, baseIdx + 3);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Surface-tension flattened 3D water droplet bead geometry
  function createWaterDropletGeometry() {
    const geo = new THREE.SphereGeometry(1.0, 18, 14);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      let vy = pos.getY(i);
      const vz = pos.getZ(i);
      // Flatten underside meniscus where droplet meets waxy cuticle
      if (vy < 0) {
        vy *= 0.42;
      } else {
        vy *= 0.74;
      }
      const spread = 1.0 + (vy < 0 ? 0.10 * (-vy) : 0);
      pos.setXYZ(i, vx * spread, vy + 0.36, vz * spread);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Asymmetric Sculpted Amphibian Torso (36x28, dorsolateral ridges, urostyle curve, belly fullness & dorsal warts)
  // UV convention: u=0.5 along dorsal spine (-Z), u=0/1 at ventral belly (+Z) -> outward winding (a, b, d), (a, d, c)
  function createSculptedFrogTorsoGeometry(morph) {
    const radSegs = 36;
    const hSegs = 28;
    const tw = morph.torsoW;
    const th = morph.torsoH;
    const wartAmt = morph.wartAmt;

    const positions = [];
    const uvs = [];
    const indices = [];

    for (let iv = 0; iv <= hSegs; iv++) {
      const v = iv / hSegs;
      const py = (0.015 + 0.925 * v) * th;

      // Plump sitting amphibian profile: wide hip/pelvis, full mid-body, smooth shoulder/neck taper
      let baseR;
      if (v < 0.08) {
        baseR = 0.44 * Math.sin((v / 0.08) * Math.PI * 0.5);
      } else if (v > 0.93) {
        baseR = 0.35 * Math.cos(((v - 0.93) / 0.07) * Math.PI * 0.5);
      } else {
        const bodyArch = Math.sin(Math.pow((v - 0.04) / 0.94, 0.78) * Math.PI);
        baseR = 0.33 + 0.24 * bodyArch;
      }

      // Forward-leaning posture centerline
      const centerZ = -0.05 + 0.13 * Math.pow(v, 1.32);

      for (let iu = 0; iu <= radSegs; iu++) {
        const u = iu / radSegs;
        const ang = u * Math.PI * 2;
        const dirX = Math.sin(ang); // +X at u=0.25, -X at u=0.75
        const dirZ = Math.cos(ang); // +Z (belly) at u=0/1, -Z (dorsal spine) at u=0.5

        const distSpine = Math.abs(u - 0.5);

        // Ventral belly fullness (+Z) vs arched dorsal back & urostyle hump (-Z)
        const bellySwell = Math.max(0, dirZ) * 0.11 * Math.sin(clamp01((v - 0.06) / 0.86) * Math.PI);
        const urostyleHump = Math.max(0, -dirZ) * 0.045 * Math.exp(-Math.pow((v - 0.36) / 0.18, 2));

        // 2 Amphibian dorsolateral dermal ridges (背側線) running down back flanks
        const dlRidge =
          Math.exp(-Math.pow((distSpine - 0.155) / 0.030, 2)) *
          0.028 *
          Math.sin(clamp01((v - 0.10) / 0.82) * Math.PI);

        // Subtle median vertebral groove between dorsolateral folds
        const spineGroove = -0.009 * Math.exp(-Math.pow(distSpine / 0.035, 2)) * Math.sin(v * Math.PI);

        // Procedural dorsal wart displacement for warty species
        let wartDisp = 0;
        if (wartAmt > 0.1 && dirZ < 0.18 && v > 0.12 && v < 0.88) {
          const wWave = Math.sin(u * 44.0 + v * 19.0) * Math.cos(v * 31.0 - u * 28.0);
          if (wWave > 0.42) {
            wartDisp = Math.pow((wWave - 0.42) / 0.58, 1.6) * 0.030 * wartAmt;
          }
        }

        const rLocal = baseR + bellySwell + urostyleHump + dlRidge + spineGroove + wartDisp;
        const px = dirX * rLocal * tw;
        const pz = centerZ + dirZ * rLocal * (0.94 + 0.06 * tw);

        positions.push(px, py, pz);
        uvs.push(u, v);
      }
    }

    const stride = radSegs + 1;
    for (let iv = 0; iv < hSegs; iv++) {
      for (let iu = 0; iu < radSegs; iu++) {
        const a = iv * stride + iu;
        const b = a + 1;
        const c = (iv + 1) * stride + iu;
        const d = c + 1;
        indices.push(a, b, d, a, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Sculpted Ventral Belly / Chest Pad seamlessly contoured onto torso front
  function createSculptedBellyGeometry(morph) {
    const geo = new THREE.SphereGeometry(0.42, 26, 20);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i) * 0.90 * morph.torsoW;
      let vy = pos.getY(i) * 1.04 * morph.torsoH;
      let vz = pos.getZ(i) * 0.52;
      if (vz < 0) vz *= 0.35;
      // Gently taper chest toward throat
      const taper = 1.0 - 0.16 * clamp01((vy + 0.42) / 0.84);
      pos.setXYZ(i, vx * taper, vy, vz);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Sculpted Amphibian Upper Cranium with Brow Swellings, Pointed Snout & 2 Nostril Mounds (鼻孔隆起)
  function createSculptedFrogHeadGeometry(morph) {
    const geo = new THREE.SphereGeometry(1.0, 36, 26);
    const pos = geo.attributes.position;
    const uvs = geo.attributes.uv;
    const hw = morph.headW;
    const sl = morph.snoutL;

    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i);
      const ny = pos.getY(i);
      const nz = pos.getZ(i);

      // Wide amphibian cheek/jaw base tapering into rounded triangular frog snout (+Z)
      const forwardT = smoothstep(-0.15, 0.95, nz);
      const snoutNarrow = 1.0 - 0.36 * Math.pow(forwardT, 1.35);

      let px = nx * 0.54 * hw * snoutNarrow;
      let py = (ny > 0 ? ny * 0.34 : ny * 0.19) + 0.03 * forwardT;
      let pz = nz * (nz >= 0 ? 0.50 * sl : 0.45);

      // Supraorbital brow arches cradling the eye sockets
      const eyeDistL = Math.hypot(nx + 0.48, ny - 0.55, nz - 0.18);
      const eyeDistR = Math.hypot(nx - 0.48, ny - 0.55, nz - 0.18);
      const browArch = (Math.exp(-eyeDistL * eyeDistL * 6.5) + Math.exp(-eyeDistR * eyeDistR * 6.5)) * 0.045;
      py += browArch;

      // Pair of raised nostril mounds (鼻孔隆起) near snout tip
      const nosDistL = Math.hypot(nx + 0.21, ny - 0.26, nz - 0.84);
      const nosDistR = Math.hypot(nx - 0.21, ny - 0.26, nz - 0.84);
      const nosMound = (Math.exp(-nosDistL * nosDistL * 38.0) + Math.exp(-nosDistR * nosDistR * 38.0)) * 0.028;
      py += nosMound * 0.85;
      pz += nosMound * 0.65;

      // Flatten upper lip plane slightly so jaw closes cleanly
      if (ny < -0.35) {
        py = lerp(py, -0.055, smoothstep(-0.35, -0.85, ny));
      }

      pos.setXYZ(i, px, py, pz);

      // Dorsal-centered UV so median dorsal stripe (u=0.5) & lateral eye-bands (|u-0.5|~0.24) align naturally!
      const u = clamp01(0.5 + nx * 0.38);
      const v = clamp01(0.52 + nz * 0.42);
      uvs.setXY(i, u, v);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Sculpted U-Arched Amphibian Lower Jaw & Soft Gular Throat Sac
  function createSculptedJawGeometry(morph) {
    const geo = new THREE.SphereGeometry(1.0, 30, 20);
    const pos = geo.attributes.position;
    const hw = morph.headW;
    const sl = morph.snoutL;

    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i);
      const ny = pos.getY(i);
      const nz = pos.getZ(i);

      const forwardT = smoothstep(-0.15, 0.95, nz);
      const snoutNarrow = 1.0 - 0.37 * Math.pow(forwardT, 1.35);

      const px = nx * 0.49 * hw * snoutNarrow;
      let py = ny > 0 ? ny * 0.08 : ny * 0.21 * (1.0 - 0.25 * forwardT);
      const pz = nz * (nz >= 0 ? 0.46 * sl : 0.36);

      pos.setXYZ(i, px, py, pz);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Variable-radius curved limb tube along CatmullRomCurve3 with smooth closed end caps (eliminates raw cylinders!)
  function createCurvedLimbGeometry(curve, tubularSegs, radialSegs, radiusFn) {
    const frames = curve.computeFrenetFrames(tubularSegs, false);
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let it = 0; it <= tubularSegs; it++) {
      const t = it / tubularSegs;
      const pt = curve.getPointAt(t);
      const N = frames.normals[it];
      const B = frames.binormals[it];
      const r = radiusFn(t);

      for (let ir = 0; ir <= radialSegs; ir++) {
        const u = ir / radialSegs;
        const ang = u * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);

        const px = pt.x + r * (ca * N.x + sa * B.x);
        const py = pt.y + r * (ca * N.y + sa * B.y);
        const pz = pt.z + r * (ca * N.z + sa * B.z);
        positions.push(px, py, pz);
        // Keep UVs inside dorsal-flank skin zone [0.22..0.78] so limbs inherit species spots/warts cleanly
        uvs.push(0.22 + u * 0.56, t);
      }
    }

    const stride = radialSegs + 1;
    for (let it = 0; it < tubularSegs; it++) {
      for (let ir = 0; ir < radialSegs; ir++) {
        const a = it * stride + ir;
        const b = a + 1;
        const c = (it + 1) * stride + ir;
        const d = c + 1;
        // (T x R_ang) points inward for (N*cos + B*sin), so (a, c, d), (a, d, b) faces outward!
        indices.push(a, c, d, a, d, b);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Sculpted Muscular Amphibian Thigh (大腿) & Folded Shin/Calf (下腿)
  function createMuscularSegmentGeometry(length, maxR, bulgePos) {
    const geo = new THREE.SphereGeometry(1.0, 24, 18);
    const pos = geo.attributes.position;
    const uvs = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i);
      const ny = pos.getY(i);
      const nz = pos.getZ(i);
      const t = (ny + 1) * 0.5; // 0 at joint A, 1 at joint B
      const muscleBell = 0.58 + 0.52 * Math.sin(Math.pow(t, bulgePos) * Math.PI);
      const px = nx * maxR * 0.88 * muscleBell;
      const py = ny * (length * 0.5);
      const pz = nz * maxR * 1.12 * muscleBell;
      pos.setXYZ(i, px, py, pz);
      uvs.setXY(i, 0.24 + (nx * 0.5 + 0.5) * 0.52, t);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // 4-Toe Webbed Amphibian Hind Foot (水かき足) + 4 Toe Sucker Pads (吸盤パッド)
  function buildWebbedFootGroup(side, matSkin) {
    const footGroup = new THREE.Group();

    const toeTips = [
      { x: -0.15 * side, z: 0.22 },
      { x: -0.04 * side, z: 0.30 },
      { x: 0.09 * side, z: 0.28 },
      { x: 0.20 * side, z: 0.19 }
    ];
    // Order counter-clockwise in XY shape plane before rotating onto XZ
    const ordered = side > 0 ? toeTips : toeTips.slice().reverse();

    const shape = new THREE.Shape();
    shape.moveTo(-0.07, -0.12);
    shape.quadraticCurveTo(-0.11, 0.02, ordered[0].x, ordered[0].z);
    for (let t = 0; t < ordered.length - 1; t++) {
      const cur = ordered[t];
      const nxt = ordered[t + 1];
      // Scalloped concave webbing membrane between toes!
      const midX = (cur.x + nxt.x) * 0.5 * 0.70;
      const midZ = (cur.z + nxt.z) * 0.5 * 0.68;
      shape.quadraticCurveTo(midX, midZ, nxt.x, nxt.z);
    }
    shape.quadraticCurveTo(0.11, 0.02, 0.07, -0.12);
    shape.quadraticCurveTo(0, -0.15, -0.07, -0.12);

    const webGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.020,
      bevelEnabled: true,
      bevelThickness: 0.011,
      bevelSize: 0.012,
      bevelSegments: 3,
      curveSegments: 14
    });
    webGeo.rotateX(Math.PI / 2);
    // Remap UVs into dorsal skin zone
    const wUv = webGeo.attributes.uv;
    for (let i = 0; i < wUv.count; i++) {
      wUv.setXY(i, 0.35 + clamp01(wUv.getX(i)) * 0.30, 0.35 + clamp01(wUv.getY(i)) * 0.30);
    }

    const webMesh = new THREE.Mesh(webGeo, matSkin);
    webMesh.position.y = 0.024;
    webMesh.castShadow = true;
    webMesh.receiveShadow = true;
    footGroup.add(webMesh);

    // 4 Rounded Toe-Tip Sucker Pads resting directly on lily pad surface
    const padGeo = new THREE.SphereGeometry(0.036, 12, 10);
    padGeo.scale(1.08, 0.58, 1.18);
    const pUv = padGeo.attributes.uv;
    for (let i = 0; i < pUv.count; i++) {
      pUv.setXY(i, 0.48, 0.48);
    }
    toeTips.forEach(function (tp) {
      const tipPad = new THREE.Mesh(padGeo, matSkin);
      tipPad.position.set(tp.x, 0.018, tp.z);
      tipPad.castShadow = true;
      footGroup.add(tipPad);
    });

    return footGroup;
  }

  // 4-Fingered Amphibian Front Hand + Finger-Tip Pads
  function buildFrontHandGroup(side, matSkin) {
    const handGroup = new THREE.Group();

    const fingerTips = [
      { x: -0.10 * side, z: 0.11 },
      { x: -0.03 * side, z: 0.16 },
      { x: 0.05 * side, z: 0.15 },
      { x: 0.12 * side, z: 0.09 }
    ];
    const ordered = side > 0 ? fingerTips : fingerTips.slice().reverse();

    const shape = new THREE.Shape();
    shape.moveTo(-0.05, -0.06);
    shape.lineTo(ordered[0].x, ordered[0].z);
    for (let f = 0; f < ordered.length - 1; f++) {
      const cur = ordered[f];
      const nxt = ordered[f + 1];
      const notchX = (cur.x + nxt.x) * 0.42;
      const notchZ = (cur.z + nxt.z) * 0.42;
      shape.quadraticCurveTo(notchX, notchZ, nxt.x, nxt.z);
    }
    shape.lineTo(0.05, -0.06);
    shape.quadraticCurveTo(0, -0.08, -0.05, -0.06);

    const handGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.010,
      bevelSize: 0.010,
      bevelSegments: 2,
      curveSegments: 10
    });
    handGeo.rotateX(Math.PI / 2);
    const hUv = handGeo.attributes.uv;
    for (let i = 0; i < hUv.count; i++) {
      hUv.setXY(i, 0.40 + clamp01(hUv.getX(i)) * 0.20, 0.40 + clamp01(hUv.getY(i)) * 0.20);
    }

    const handMesh = new THREE.Mesh(handGeo, matSkin);
    handMesh.position.y = 0.022;
    handMesh.castShadow = true;
    handGroup.add(handMesh);

    const tipGeo = new THREE.SphereGeometry(0.027, 10, 8);
    tipGeo.scale(1.05, 0.62, 1.12);
    const tUv = tipGeo.attributes.uv;
    for (let i = 0; i < tUv.count; i++) {
      tUv.setXY(i, 0.48, 0.48);
    }
    fingerTips.forEach(function (ft) {
      const tip = new THREE.Mesh(tipGeo, matSkin);
      tip.position.set(ft.x, 0.016, ft.z);
      tip.castShadow = true;
      handGroup.add(tip);
    });

    return handGroup;
  }

  function createChoirFrogs(scene, textures, pond) {
    const frogsGroup = new THREE.Group();
    scene.add(frogsGroup);

    // Shared auxiliary geometries
    const mouthInnerGeo = new THREE.SphereGeometry(0.32, 24, 18);
    mouthInnerGeo.scale(1.02, 0.34, 0.85);
    const tongueGeo = new THREE.SphereGeometry(0.16, 16, 12);
    tongueGeo.scale(1.05, 0.28, 1.25);

    const cheekSphereGeo = new THREE.SphereGeometry(1.0, 32, 24);
    const shadowDiscGeo = new THREE.CircleGeometry(1.0, 32);
    shadowDiscGeo.rotateX(-Math.PI / 2);

    // Fleshy Amphibian Eyelid Hood + Iris Dome + Horizontal Oval Pupil + Wet Cornea Dome
    const upperLidGeo = new THREE.SphereGeometry(0.195, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.68);
    const lowerLidGeo = new THREE.TorusGeometry(0.162, 0.036, 10, 22);
    const eyeIrisGeo = new THREE.SphereGeometry(0.164, 26, 20);
    // Align sphere pole UV (+Z front) for frogIris radial map
    const eiPos = eyeIrisGeo.attributes.position;
    const eiUv = eyeIrisGeo.attributes.uv;
    for (let i = 0; i < eiPos.count; i++) {
      const ex = eiPos.getX(i) / 0.164;
      const ey = eiPos.getY(i) / 0.164;
      eiUv.setXY(i, clamp01(0.5 + ex * 0.48), clamp01(0.5 + ey * 0.48));
    }

    const pupilGeo = new THREE.SphereGeometry(0.082, 22, 16);
    const corneaGeo = new THREE.SphereGeometry(0.172, 26, 20);

    // Tympanum (eardrum) disc + dermal ring & Nostril pit
    const tympanumDiscGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.018, 18);
    tympanumDiscGeo.rotateZ(Math.PI / 2);
    const tUv = tympanumDiscGeo.attributes.uv;
    for (let i = 0; i < tUv.count; i++) tUv.setXY(i, 0.25, 0.52);

    const tympanumRingGeo = new THREE.TorusGeometry(0.095, 0.016, 10, 20);
    tympanumRingGeo.rotateY(Math.PI / 2);
    const trUv = tympanumRingGeo.attributes.uv;
    for (let i = 0; i < trUv.count; i++) trUv.setXY(i, 0.48, 0.52);

    const nostrilPitGeo = new THREE.SphereGeometry(0.019, 10, 8);
    nostrilPitGeo.scale(1.1, 0.7, 0.8);

    const wartNoduleGeo = new THREE.SphereGeometry(0.032, 10, 8);
    wartNoduleGeo.scale(1.1, 0.62, 1.1);
    const wnUv = wartNoduleGeo.attributes.uv;
    for (let i = 0; i < wnUv.count; i++) wnUv.setXY(i, 0.36, 0.48);

    // Muscular Thigh & Shin base geometries
    const thighBaseGeo = createMuscularSegmentGeometry(0.54, 0.21, 0.82);
    const shinBaseGeo = createMuscularSegmentGeometry(0.46, 0.145, 0.90);

    // Bow-tie beveled wing geometry
    const bowShape = new THREE.Shape();
    bowShape.moveTo(0, 0.03);
    bowShape.lineTo(0.21, 0.125);
    bowShape.quadraticCurveTo(0.25, 0, 0.21, -0.125);
    bowShape.lineTo(0, -0.03);
    bowShape.lineTo(-0.21, -0.125);
    bowShape.quadraticCurveTo(-0.25, 0, -0.21, 0.125);
    bowShape.closePath();
    const bowGeo = new THREE.ExtrudeGeometry(bowShape, {
      depth: 0.042,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.016,
      bevelSegments: 3
    });
    bowGeo.center();

    // Real 3D Water Droplet Bead geometry & refractive PhysicalMaterial
    const dropletGeo = createWaterDropletGeometry();
    const matWaterDrop = new THREE.MeshPhysicalMaterial({
      color: 0xeef8ff,
      transparent: true,
      opacity: 0.78,
      roughness: 0.02,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.01,
      ior: 1.333,
      envMapIntensity: 1.65
    });
    matWaterDrop.name = 'matWaterDroplet';

    const matLotusStem = new THREE.MeshStandardMaterial({
      map: textures.foliageBlade.map,
      normalMap: textures.foliageBlade.normalMap,
      color: oklchToHexInt(0.28, 0.082, 128),
      roughness: 0.74,
      metalness: 0.01
    });
    matLotusStem.name = 'matLotusStem';

    // Accumulation geometries: Type 1 (Beveled 3D Star Mote) & Type 2 (3D Sound Orb)
    const starMoteGeo = createBeveledStarGeometry(0.105, 0.048, 0.036);
    const soundOrbGeo = new THREE.SphereGeometry(0.155, 24, 18);
    const dizzyStarGeo = createBeveledStarGeometry(0.12, 0.055, 0.035);

    // Shared Biological & Musical Materials
    const matFrogMouthInner = new THREE.MeshPhysicalMaterial({
      color: oklchToHexInt(0.42, 0.155, 20),
      roughness: 0.26,
      clearcoat: 0.85,
      clearcoatRoughness: 0.10
    });
    matFrogMouthInner.name = 'matFrogMouthInner';

    const matFrogTongue = new THREE.MeshPhysicalMaterial({
      color: oklchToHexInt(0.56, 0.165, 18),
      roughness: 0.28,
      clearcoat: 0.90,
      clearcoatRoughness: 0.08
    });

    const matNostrilDark = new THREE.MeshStandardMaterial({
      color: 0x070d0a,
      roughness: 0.45
    });

    const matFrogEyeIris = new THREE.MeshPhysicalMaterial({
      map: textures.frogIris.map,
      normalMap: textures.frogIris.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: textures.frogIris.roughnessMap,
      color: 0xffffff,
      roughness: 0.16,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.35
    });
    matFrogEyeIris.name = 'matFrogEyeWhite';

    const matFrogEyePupil = new THREE.MeshPhysicalMaterial({
      color: 0x05070c,
      roughness: 0.06,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.45
    });
    matFrogEyePupil.name = 'matFrogEyePupil';

    const matEyeCornea = new THREE.MeshPhysicalMaterial({
      color: 0xf4f9ff,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      roughness: 0.02,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.01,
      ior: 1.38,
      envMapIntensity: 1.65
    });
    matEyeCornea.name = 'matFrogEyeCornea';

    const matStarMote = new THREE.MeshStandardMaterial({
      map: textures.starCrystal.map,
      normalMap: textures.starCrystal.normalMap,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughnessMap: textures.starCrystal.roughnessMap,
      color: PALETTE.starHigh,
      emissive: oklchToHexInt(0.80, 0.175, 86),
      emissiveIntensity: 0.94,
      roughness: 0.18,
      metalness: 0.25
    });
    matStarMote.name = 'matStarMote';

    const matSoundOrb = new THREE.MeshStandardMaterial({
      map: textures.soundOrb.map,
      normalMap: textures.soundOrb.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: textures.soundOrb.roughnessMap,
      color: PALETTE.orbLow,
      emissive: oklchToHexInt(0.66, 0.195, 355),
      emissiveIntensity: 0.90,
      roughness: 0.16,
      metalness: 0.20
    });
    matSoundOrb.name = 'matSoundOrb';

    const matDizzyStar = new THREE.MeshStandardMaterial({
      map: textures.brass.map,
      normalMap: textures.brass.normalMap,
      roughnessMap: textures.brass.roughnessMap,
      color: oklchToHexInt(0.86, 0.17, 85),
      emissive: oklchToHexInt(0.76, 0.16, 78),
      emissiveIntensity: 0.78,
      roughness: 0.22,
      metalness: 0.75
    });
    matDizzyStar.name = 'matDizzyStar';

    const frogs = [];
    const hitTargets = [];

    // Deterministic droplet layout angles & radial ratios (5-6 droplets per pad -> 28 total)
    const dropletTemplates = [
      [0.52, 0.74, 0.044],
      [1.38, 0.82, 0.032],
      [2.45, 0.77, 0.052],
      [3.68, 0.85, 0.028],
      [4.75, 0.72, 0.048],
      [5.62, 0.83, 0.035]
    ];

    FROG_PROFILES.forEach(function (prof, idx) {
      const morph = prof.morph;
      const skinSet = textures.frogSkinVariants[idx];

      const root = new THREE.Group();
      root.position.set(prof.anchorX, 0, prof.anchorZ);
      frogsGroup.add(root);

      const padRadius = 1.06;
      const padScale = 0.86 + prof.scale * 0.23 + (idx % 2 === 0 ? 0.03 : -0.02);

      // 1) Lily Pad-to-Water Meniscus Contact Shadow (dynamically synced to pond wave height!)
      const padWaterAO = new THREE.Mesh(shadowDiscGeo, pond.matContactShadow);
      const meniscusR = padRadius * padScale * 1.18;
      padWaterAO.scale.set(meniscusR, 1, meniscusR);
      padWaterAO.position.y = 0.024;
      root.add(padWaterAO);

      // 2) Floating Stage Lily Pad Pivot Group (seat surface y = 0.0!)
      const padPivot = new THREE.Group();
      padPivot.position.y = 0.048;
      root.add(padPivot);

      // Individual stage lily pad sculpted geometry & botanical material
      const stagePadGeo = createStageLilyPadGeometry(padRadius, prof.padOklch, prof.padRimOklch);
      const matStagePad = new THREE.MeshPhysicalMaterial({
        map: textures.lilyPad.map,
        normalMap: textures.lilyPad.normalMap,
        normalScale: new THREE.Vector2(0.72, 0.72),
        roughnessMap: textures.lilyPad.roughnessMap,
        color: oklchToHexInt(prof.padOklch[0] * 1.18, prof.padOklch[1], prof.padOklch[2]),
        roughness: 0.46,
        metalness: 0.02,
        clearcoat: 0.28,
        clearcoatRoughness: 0.35,
        vertexColors: true
      });
      matStagePad.name = 'matStageLilyPad';

      const padRotY = -Math.PI * 0.5 + (idx - 2) * 0.24 + (idx % 2 === 0 ? 0.14 : -0.11);
      const padMesh = new THREE.Mesh(stagePadGeo, matStagePad);
      padMesh.scale.set(padScale, 1.0, padScale);
      padMesh.rotation.y = padRotY;
      padMesh.castShadow = true;
      padMesh.receiveShadow = true;
      padPivot.add(padMesh);

      // 3) Underwater S-Curved Lotus Stem descending to pond bed
      const stemCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.035, 0),
        new THREE.Vector3((idx - 2) * 0.06, -0.38, -0.08),
        new THREE.Vector3(-(idx - 2) * 0.05, -0.78, 0.06),
        new THREE.Vector3((idx - 2) * 0.09, -1.20, -0.18)
      ]);
      const stemMesh = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 10, 0.042, 8, false), matLotusStem);
      padPivot.add(stemMesh);

      // 4) Real 3D Water Droplet Beads (5-6 per pad = 28 total across 5 pads) + micro contact shadows
      const dropCount = idx % 2 === 0 ? 6 : 5;
      for (let d = 0; d < dropCount; d++) {
        const tmpl = dropletTemplates[d];
        const localAng = tmpl[0] + idx * 0.52;
        // Avoid the V-sinus notch near localAng ~ 0 / 2PI
        const safeAng = 0.32 + (localAng % (Math.PI * 2 - 0.64));
        const tRad = tmpl[1];
        const dropR = tmpl[2] * (0.9 + (idx % 3) * 0.12);

        const lx = Math.cos(safeAng) * padRadius * tRad;
        const lz = Math.sin(safeAng) * padRadius * tRad;
        const ly = evalPadSurfaceY(tRad, safeAng);

        const dropMesh = new THREE.Mesh(dropletGeo, matWaterDrop);
        dropMesh.position.set(lx, ly + 0.002, lz);
        dropMesh.scale.set(dropR / padScale, dropR * 0.92, dropR / padScale);
        padMesh.add(dropMesh);

        const dropAO = new THREE.Mesh(shadowDiscGeo, pond.matContactShadow);
        dropAO.position.set(lx, ly + 0.003, lz);
        dropAO.scale.set((dropR * 1.35) / padScale, 1, (dropR * 1.35) / padScale);
        padMesh.add(dropAO);
      }

      // 5) Multi-Layer Unburied Frog-to-Pad Contact Shadows (strictly y = +0.012..+0.018 above y = 0.0 seat!)
      const frogPadAO = new THREE.Mesh(shadowDiscGeo, pond.matContactShadow);
      frogPadAO.scale.set(0.74 * prof.scale, 1, 0.70 * prof.scale);
      frogPadAO.position.y = 0.012;
      padPivot.add(frogPadAO);

      // 4 Limb (2 Webbed Hind Feet + 2 Front Hands) Grounding Contact Shadows aligned with frog's yawRad
      const limbShadowGroup = new THREE.Group();
      limbShadowGroup.rotation.y = prof.yawRad;
      padPivot.add(limbShadowGroup);

      [-1, 1].forEach(function (side) {
        const footAO = new THREE.Mesh(shadowDiscGeo, pond.matContactShadow);
        const fx = side * 0.50 * morph.torsoW * prof.scale;
        const fz = 0.22 * prof.scale;
        const ft = Math.min(1, Math.hypot(fx, fz) / (padRadius * padScale));
        footAO.position.set(fx, evalPadSurfaceY(ft, Math.PI * 0.5) + 0.013, fz);
        footAO.scale.set(0.24 * prof.scale, 1, 0.29 * prof.scale);
        limbShadowGroup.add(footAO);

        const handAO = new THREE.Mesh(shadowDiscGeo, pond.matContactShadow);
        const hx = side * 0.27 * morph.torsoW * prof.scale;
        const hz = 0.38 * prof.scale;
        const ht = Math.min(1, Math.hypot(hx, hz) / (padRadius * padScale));
        handAO.position.set(hx, evalPadSurfaceY(ht, Math.PI * 0.5) + 0.013, hz);
        handAO.scale.set(0.16 * prof.scale, 1, 0.17 * prof.scale);
        limbShadowGroup.add(handAO);
      });

      // 6) Frog Actor Group (turned naturally by prof.yawRad; flips upside-down when overloaded!)
      const actorPivot = new THREE.Group();
      actorPivot.position.y = 0.008;
      actorPivot.rotation.y = prof.yawRad;
      actorPivot.scale.setScalar(prof.scale);
      padPivot.add(actorPivot);

      const flipContainer = new THREE.Group();
      flipContainer.position.y = 0.55;
      actorPivot.add(flipContainer);

      const bodyOffset = new THREE.Group();
      bodyOffset.position.y = -0.55;
      flipContainer.add(bodyOffset);

      // 7) Wet Amphibian Mucus Clearcoat PBR Skin & Belly Materials
      const nStrengthVec = 0.48 + morph.wartAmt * 0.24;
      const matSkin = new THREE.MeshPhysicalMaterial({
        color: 0xffffff, // Full species pattern & coloration baked directly into skinSet.map!
        map: skinSet.map,
        normalMap: skinSet.normalMap,
        normalScale: new THREE.Vector2(nStrengthVec, nStrengthVec),
        roughnessMap: skinSet.roughnessMap,
        roughness: 0.52,
        metalness: 0.01,
        clearcoat: 0.92,
        clearcoatRoughness: 0.07,
        envMapIntensity: 0.95
      });
      matSkin.name = 'matFrogSkin';

      const matBelly = new THREE.MeshPhysicalMaterial({
        color: oklchToHexInt(prof.bellyOklch[0], prof.bellyOklch[1], prof.bellyOklch[2]),
        normalMap: skinSet.normalMap,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughness: 0.56,
        metalness: 0.01,
        clearcoat: 0.55,
        clearcoatRoughness: 0.16,
        envMapIntensity: 0.85
      });
      matBelly.name = 'matFrogBelly';

      const matRibbon = new THREE.MeshStandardMaterial({
        map: textures.fabric.map,
        normalMap: textures.fabric.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: textures.fabric.roughnessMap,
        color: oklchToHexInt(prof.ribbonOklch[0], prof.ribbonOklch[1], prof.ribbonOklch[2]),
        roughness: 0.78,
        metalness: 0.02
      });
      matRibbon.name = 'matFrogRibbon';

      // Dynamic Vocal-Sac Translucent Material (tucked & skin-toned at Stage 0, vivid luminous sac when inflated!)
      const skinHexColor = new THREE.Color(oklchToHexInt(prof.skinOklch[0], prof.skinOklch[1], prof.skinOklch[2]));
      const sacHexColor = new THREE.Color(oklchToHexInt(prof.cheekOklch[0], prof.cheekOklch[1], prof.cheekOklch[2]));
      const sacEmissiveColor = new THREE.Color(oklchToHexInt(prof.cheekOklch[0] * 0.78, prof.cheekOklch[1], prof.cheekOklch[2]));

      const matCheek = new THREE.MeshPhysicalMaterial({
        map: textures.cheekGummy.map,
        normalMap: textures.cheekGummy.normalMap,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughnessMap: textures.cheekGummy.roughnessMap,
        color: skinHexColor.clone(),
        emissive: sacEmissiveColor.clone(),
        emissiveIntensity: 0.0,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        roughness: 0.12,
        metalness: 0.02,
        clearcoat: 0.96,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.15
      });
      matCheek.name = 'matCheekTranslucent';

      // 8) Sculpted Torso, Dorsal Wart Nodules, Belly & Woven Bow-Tie
      const torsoGeo = createSculptedFrogTorsoGeometry(morph);
      const torsoMesh = new THREE.Mesh(torsoGeo, matSkin);
      torsoMesh.castShadow = true;
      torsoMesh.receiveShadow = true;
      bodyOffset.add(torsoMesh);

      if (morph.wartAmt >= 0.25) {
        const wartCount = morph.wartAmt > 0.5 ? 11 : 7;
        for (let w = 0; w < wartCount; w++) {
          const wy = (0.28 + (w / wartCount) * 0.52) * morph.torsoH;
          const sideAng = Math.PI + ((w % 2 === 0 ? 1 : -1) * (0.14 + (w % 3) * 0.19));
          const wr = 0.48 * morph.torsoW * (1 - Math.abs(wy - 0.5) * 0.32);
          const wart = new THREE.Mesh(wartNoduleGeo, matSkin);
          wart.position.set(Math.sin(sideAng) * wr, wy, Math.cos(sideAng) * wr * 0.94);
          wart.scale.setScalar(0.75 + morph.wartAmt * 0.65);
          bodyOffset.add(wart);
        }
      }

      const bellyGeo = createSculptedBellyGeometry(morph);
      const bellyMesh = new THREE.Mesh(bellyGeo, matBelly);
      bellyMesh.position.set(0, 0.42 * morph.torsoH, 0.23);
      bellyMesh.castShadow = true;
      bodyOffset.add(bellyMesh);

      const bowMesh = new THREE.Mesh(bowGeo, matRibbon);
      bowMesh.position.set(0, 0.72 * morph.torsoH, 0.38);
      bowMesh.rotation.x = -0.15;
      bowMesh.castShadow = true;
      bodyOffset.add(bowMesh);

      // 9) 3-Segment Folded Hind Legs (Thigh + Folded Shin + 4-Toe Webbed Foot) & Curved Jointed 4-Fingered Arms
      [-1, 1].forEach(function (side) {
        // Muscular Thigh angled outward-back from hip
        const thigh = new THREE.Mesh(thighBaseGeo, matSkin);
        thigh.position.set(side * 0.46 * morph.torsoW, 0.25, -0.06);
        thigh.rotation.set(-0.62, side * 0.38, -side * 0.48);
        thigh.scale.setScalar(0.95 + morph.torsoW * 0.08);
        thigh.castShadow = true;
        thigh.receiveShadow = true;
        bodyOffset.add(thigh);

        // Folded Shin/Calf tucked forward from outer knee toward ankle
        const shin = new THREE.Mesh(shinBaseGeo, matSkin);
        shin.position.set(side * 0.54 * morph.torsoW, 0.14, 0.04);
        shin.rotation.set(0.88, side * 0.22, side * 0.32);
        shin.castShadow = true;
        shin.receiveShadow = true;
        bodyOffset.add(shin);

        // 4-Toe Webbed Foot with Toe Pads flush on lily pad
        const webbedFoot = buildWebbedFootGroup(side, matSkin);
        webbedFoot.position.set(side * 0.49 * morph.torsoW, 0.0, 0.16);
        webbedFoot.rotation.y = side * 0.26;
        bodyOffset.add(webbedFoot);

        // Curved Jointed Forelimb (Shoulder -> Bowed Elbow -> Wrist — zero CylinderGeometry!)
        const armCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.31 * morph.torsoW, 0.50 * morph.torsoH, 0.16),
          new THREE.Vector3(side * 0.42 * morph.torsoW, 0.28 * morph.torsoH, 0.25),
          new THREE.Vector3(side * 0.27 * morph.torsoW, 0.045, 0.36)
        ]);
        const armGeo = createCurvedLimbGeometry(armCurve, 14, 16, function (t) {
          // Upper arm swell -> slight elbow narrow -> forearm swell -> slender wrist
          const elbowDip = 1.0 - 0.14 * Math.exp(-Math.pow((t - 0.48) / 0.14, 2));
          return lerp(0.088, 0.056, Math.pow(t, 0.85)) * elbowDip;
        });
        const armMesh = new THREE.Mesh(armGeo, matSkin);
        armMesh.castShadow = true;
        armMesh.receiveShadow = true;
        bodyOffset.add(armMesh);

        // 4-Fingered Front Hand resting naturally on lily pad
        const frontHand = buildFrontHandGroup(side, matSkin);
        frontHand.position.set(side * 0.27 * morph.torsoW, 0.0, 0.36);
        frontHand.rotation.y = -side * 0.18;
        bodyOffset.add(frontHand);
      });

      // 10) Sculpted Amphibian Head, Nostril Pits, Tympanum Eardrums, Mouth Cavity & Articulated Jaw
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.89 * morph.torsoH, 0.07);
      bodyOffset.add(headGroup);

      const upperHeadGeo = createSculptedFrogHeadGeometry(morph);
      const upperHead = new THREE.Mesh(upperHeadGeo, matSkin);
      upperHead.position.set(0, 0.12, 0.02);
      upperHead.castShadow = true;
      upperHead.receiveShadow = true;
      headGroup.add(upperHead);

      // Pair of dark Nostril Pits & Sculpted Tympanum Eardrum Discs (especially large on Baritone/Bass)
      const tympScale = prof.id >= 3 ? 1.26 : 0.86;
      [-1, 1].forEach(function (side) {
        const nostril = new THREE.Mesh(nostrilPitGeo, matNostrilDark);
        nostril.position.set(side * 0.095 * morph.headW, 0.21, 0.43 * morph.snoutL);
        headGroup.add(nostril);

        const tympGroup = new THREE.Group();
        tympGroup.position.set(side * 0.47 * morph.headW, 0.12, -0.09);
        tympGroup.rotation.set(0.08, side * 0.26, -side * 0.14);
        tympGroup.scale.setScalar(tympScale);
        const tDisc = new THREE.Mesh(tympanumDiscGeo, matSkin);
        const tRing = new THREE.Mesh(tympanumRingGeo, matSkin);
        tympGroup.add(tDisc, tRing);
        headGroup.add(tympGroup);
      });

      // Mouth Inner Cavity + Fleshy Tongue
      const mouthInner = new THREE.Mesh(mouthInnerGeo, matFrogMouthInner);
      mouthInner.position.set(0, 0.04, 0.14);
      const tongue = new THREE.Mesh(tongueGeo, matFrogTongue);
      tongue.position.set(0, -0.02, 0.04);
      mouthInner.add(tongue);
      headGroup.add(mouthInner);

      // Articulated Lower Jaw Pivot
      const jawPivot = new THREE.Group();
      jawPivot.position.set(0, 0.05, -0.12);
      headGroup.add(jawPivot);

      const lowerJawGeo = createSculptedJawGeometry(morph);
      const lowerJaw = new THREE.Mesh(lowerJawGeo, matBelly);
      lowerJaw.position.set(0, -0.02, 0.16);
      lowerJaw.castShadow = true;
      jawPivot.add(lowerJaw);

      // 11) Expressive Amphibian Eyes (Eyelid Hoods + Golden-Amber Iris + Horizontal Oval Pupil + Glossy Cornea)
      const eyeGroups = [];
      [-1, 1].forEach(function (side) {
        const eg = new THREE.Group();
        eg.position.set(side * 0.255 * morph.headW, 0.34, 0.11);
        headGroup.add(eg);

        const upperLid = new THREE.Mesh(upperLidGeo, matSkin);
        upperLid.position.set(0, 0.01, -0.02);
        upperLid.rotation.x = -0.52;
        upperLid.rotation.z = -side * 0.15;
        upperLid.castShadow = true;
        eg.add(upperLid);

        const lowerLid = new THREE.Mesh(lowerLidGeo, matSkin);
        lowerLid.position.set(0, -0.04, 0.02);
        lowerLid.rotation.x = Math.PI * 0.42;
        eg.add(lowerLid);

        const iris = new THREE.Mesh(eyeIrisGeo, matFrogEyeIris);
        iris.position.set(0, 0.01, 0.035);
        eg.add(iris);

        // Classic amphibian horizontal oval pupil!
        const pupil = new THREE.Mesh(pupilGeo, matFrogEyePupil);
        pupil.position.set(0, 0.01, 0.152);
        pupil.scale.set(1.26, 0.68, 0.55);
        eg.add(pupil);

        const cornea = new THREE.Mesh(corneaGeo, matEyeCornea);
        cornea.position.set(0, 0.01, 0.038);
        cornea.renderOrder = 8;
        eg.add(cornea);

        eyeGroups.push({ group: eg, pupil: pupil, baseEyeScale: morph.eyeSize });
      });

      // 12) Left & Right Translucent Vocal-Sac Cheek Groups
      const cheekLeftGroup = new THREE.Group();
      const cheekRightGroup = new THREE.Group();
      headGroup.add(cheekLeftGroup);
      headGroup.add(cheekRightGroup);

      const cheekLeftMesh = new THREE.Mesh(cheekSphereGeo, matCheek);
      const cheekRightMesh = new THREE.Mesh(cheekSphereGeo, matCheek);
      cheekLeftMesh.renderOrder = 10;
      cheekRightMesh.renderOrder = 10;
      cheekLeftMesh.castShadow = true;
      cheekRightMesh.castShadow = true;
      cheekLeftGroup.add(cheekLeftMesh);
      cheekRightGroup.add(cheekRightMesh);

      // Internal 3D Star Motes or Sound Orbs orbiting inside translucent vocal sacs (renderOrder 5 < 10)
      const isStarType = prof.accumulationType === 'STAR_MOTE';
      const innerNoteGeo = isStarType ? starMoteGeo : soundOrbGeo;
      const innerNoteMat = isStarType ? matStarMote : matSoundOrb;
      const innerLeftNotes = [];
      const innerRightNotes = [];

      for (let n = 0; n < MECHANISM_CONFIG.MAX_VISIBLE_INNER_NOTES; n++) {
        const phi = Math.acos(1 - 2 * ((n + 0.5) / MECHANISM_CONFIG.MAX_VISIBLE_INNER_NOTES));
        const theta = Math.PI * (1 + Math.sqrt(5)) * n;
        const radialLayer = 0.24 + 0.48 * Math.cbrt((n + 1) / MECHANISM_CONFIG.MAX_VISIBLE_INNER_NOTES);
        const dir = new THREE.Vector3(
          Math.sin(phi) * Math.cos(theta),
          Math.cos(phi),
          Math.sin(phi) * Math.sin(theta)
        ).multiplyScalar(radialLayer);

        const mL = new THREE.Mesh(innerNoteGeo, innerNoteMat);
        mL.visible = false;
        mL.renderOrder = 5;
        cheekLeftGroup.add(mL);
        innerLeftNotes.push({ mesh: mL, basePos: dir.clone(), phase: n * 0.77 });

        const mR = new THREE.Mesh(innerNoteGeo, innerNoteMat);
        mR.visible = false;
        mR.renderOrder = 5;
        cheekRightGroup.add(mR);
        innerRightNotes.push({ mesh: mR, basePos: dir.clone(), phase: n * 0.77 + 1.4 });
      }

      // 13) Orbiting 3D Dizzy Star Crown (visible ONLY in STATE_OVERLOAD_TUMBLE!)
      const dizzyCrown = new THREE.Group();
      dizzyCrown.position.set(0, 1.38, 0.05);
      dizzyCrown.visible = false;
      padPivot.add(dizzyCrown);
      for (let s = 0; s < 4; s++) {
        const st = new THREE.Mesh(dizzyStarGeo, matDizzyStar);
        const a = (s / 4) * Math.PI * 2;
        st.position.set(Math.cos(a) * 0.48, 0, Math.sin(a) * 0.48);
        dizzyCrown.add(st);
      }

      // 14) Invisible Generous Raycast Hitbox Sphere + Direct Part Hit Targets
      const hitGeo = new THREE.SphereGeometry(0.95, 16, 12);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.set(0, 0.72, 0.05);
      hitMesh.userData.frogId = idx;
      actorPivot.add(hitMesh);
      hitTargets.push(hitMesh);

      cheekLeftMesh.userData.frogId = idx;
      cheekRightMesh.userData.frogId = idx;
      torsoMesh.userData.frogId = idx;
      upperHead.userData.frogId = idx;
      hitTargets.push(cheekLeftMesh, cheekRightMesh, torsoMesh, upperHead);

      const frogObj = {
        id: idx,
        profile: prof,
        root: root,
        padPivot: padPivot,
        padWaterAO: padWaterAO,
        frogPadAO: frogPadAO,
        limbShadowGroup: limbShadowGroup,
        actorPivot: actorPivot,
        flipContainer: flipContainer,
        headGroup: headGroup,
        jawPivot: jawPivot,
        mouthInner: mouthInner,
        eyeGroups: eyeGroups,
        cheekLeftGroup: cheekLeftGroup,
        cheekRightGroup: cheekRightGroup,
        cheekLeftMesh: cheekLeftMesh,
        cheekRightMesh: cheekRightMesh,
        matCheek: matCheek,
        skinHexColor: skinHexColor,
        sacHexColor: sacHexColor,
        innerLeftNotes: innerLeftNotes,
        innerRightNotes: innerRightNotes,
        dizzyCrown: dizzyCrown,
        hitMesh: hitMesh,

        // Physics & Mechanism Simulation State Variables
        posX: prof.anchorX,
        posZ: prof.anchorZ,
        velX: 0,
        velZ: 0,
        cheekRadius: MECHANISM_CONFIG.BASE_CHEEK_RADIUS * prof.scale,
        baseCheekRadius: MECHANISM_CONFIG.BASE_CHEEK_RADIUS * prof.scale,
        cheekSquashL: 0,
        cheekSquashR: 0,
        worldCheekL: new THREE.Vector3(),
        worldCheekR: new THREE.Vector3(),

        // Logical & Musical State Variables
        status: 'SINGING',
        stage: 0,
        mouthClosed: false,
        canCloseMouth: true,
        storedNotes: [],
        closedDuration: 0,
        rushTimer: 0,
        rushBurstCount: 0,
        jawAngle: 0.12,
        jawTarget: 0.12,
        singPulse: 0,
        shoveIntensity: 0,
        shovedByFrogId: -1,
        padSinkY: 0,
        padTiltZ: 0,
        padTiltX: 0,
        flipAngle: 0,
        flipTarget: 0
      };

      frogs.push(frogObj);
    });

    // 3D Emitted Projectile Pool (Star Motes shooting to sky & Sound Orbs splashing onto pond!)
    const projectilesGroup = new THREE.Group();
    scene.add(projectilesGroup);
    const projectiles = [];

    for (let i = 0; i < 90; i++) {
      const isStar = i < 54;
      const mesh = new THREE.Mesh(
        isStar ? starMoteGeo : soundOrbGeo,
        isStar ? matStarMote : matSoundOrb
      );
      mesh.visible = false;
      mesh.castShadow = false;
      projectilesGroup.add(mesh);
      projectiles.push({
        mesh: mesh,
        isStar: isStar,
        active: false,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        age: 0,
        maxAge: 1.4,
        bounced: false
      });
    }

    function emitNoteProjectile(frog, isRush, overloadChaos) {
      const wantStar = frog.profile.accumulationType === 'STAR_MOTE';
      for (let i = 0; i < projectiles.length; i++) {
        const p = projectiles[i];
        if (p.active || p.isStar !== wantStar) continue;

        p.active = true;
        p.age = 0;
        p.bounced = false;
        p.x = frog.posX + (Math.random() - 0.5) * 0.35;
        p.y = 1.05 * frog.profile.scale;
        p.z = frog.posZ + 0.38 * frog.profile.scale;

        if (wantStar) {
          const spread = overloadChaos ? 4.2 : (isRush ? 2.4 : 0.8);
          p.vx = (Math.random() - 0.5) * spread;
          p.vy = isRush ? (4.8 + Math.random() * 2.6) : (1.8 + Math.random() * 0.7);
          p.vz = (Math.random() - 0.35) * spread;
          p.maxAge = isRush ? 1.45 : 1.15;
          p.mesh.scale.setScalar(isRush ? 1.45 : 0.95);
        } else {
          const spread = overloadChaos ? 4.5 : (isRush ? 3.2 : 1.1);
          p.vx = (Math.random() - 0.5) * spread;
          p.vy = isRush ? (3.2 + Math.random() * 1.6) : (1.5 + Math.random() * 0.5);
          p.vz = 1.1 + Math.random() * (isRush ? 2.6 : 1.0);
          p.maxAge = 1.55;
          p.mesh.scale.setScalar(isRush ? 1.55 : 1.05);
        }

        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.visible = true;
        return;
      }
    }

    function updateFrogsVisuals(time, dt) {
      for (let i = 0; i < frogs.length; i++) {
        const f = frogs[i];
        const sc = f.profile.scale;

        // 1) Apply world position from Mechanism Simulation solver
        f.root.position.set(f.posX, 0, f.posZ);

        // 2) Sync meniscus water contact AO & stage lily pad height directly to pond wave height!
        const waterY = pond.getWaterSurfaceY ? pond.getWaterSurfaceY(f.posX, f.posZ, time) : 0.0;
        f.padWaterAO.position.y = waterY + 0.024;

        const bob = Math.sin(time * 2.0 + i * 1.1) * 0.014;
        const targetSink = -Math.min(0.24, f.storedNotes.length * 0.011);
        f.padSinkY += (targetSink - f.padSinkY) * Math.min(1, dt * 8);
        f.padPivot.position.y = waterY + 0.044 + f.padSinkY + bob;
        f.padPivot.rotation.z += (f.padTiltZ - f.padPivot.rotation.z) * Math.min(1, dt * 10);
        f.padPivot.rotation.x += (f.padTiltX - f.padPivot.rotation.x) * Math.min(1, dt * 10);
        f.padTiltZ *= Math.pow(0.08, dt);
        f.padTiltX *= Math.pow(0.08, dt);

        // 3) Dynamic Torso & Cheek Contact AO expansion on stage pad
        const extraCheekAO = Math.max(0, f.cheekRadius - f.baseCheekRadius) * 0.58;
        f.frogPadAO.scale.set(0.74 * sc + extraCheekAO, 1, 0.70 * sc + extraCheekAO * 0.35);

        // 4) Flip upside-down smoothly when in STATE_OVERLOAD_TUMBLE
        f.flipTarget = f.status === 'TUMBLED_DIZZY' ? Math.PI : 0;
        f.flipAngle += (f.flipTarget - f.flipAngle) * Math.min(1, dt * 11);
        f.flipContainer.rotation.z = f.flipAngle;
        f.limbShadowGroup.visible = f.flipAngle < 1.1;
        f.dizzyCrown.visible = f.status === 'TUMBLED_DIZZY';
        if (f.dizzyCrown.visible) {
          f.dizzyCrown.rotation.y = time * 4.2;
          f.dizzyCrown.position.y = 1.18 * sc + Math.sin(time * 5.0) * 0.06;
        }

        // 5) Breathing & comical straining animation
        f.singPulse = Math.max(0, f.singPulse - dt * 3.5);
        let breathX = 1.0 + Math.sin(time * 2.9 + i * 1.3) * 0.020 + f.singPulse * 0.048;
        let breathY = 1.0 - Math.sin(time * 2.9 + i * 1.3) * 0.018 + f.singPulse * 0.038;
        if (f.mouthClosed && f.status !== 'TUMBLED_DIZZY') {
          const strain = Math.min(1, (f.cheekRadius - f.baseCheekRadius) / 1.1);
          const tremble = Math.sin(time * (16 + strain * 18)) * 0.018 * strain;
          breathX += strain * 0.06 + tremble;
          breathY -= strain * 0.04 - tremble;
        }
        f.actorPivot.scale.set(sc * breathX, sc * breathY, sc * breathX);

        // 6) Jaw articulation: tight shut ("むぎゅっ") vs chattering rush vs singing
        if (f.mouthClosed && f.status !== 'TUMBLED_DIZZY') {
          f.jawTarget = 0.0;
        } else if (f.status === 'RUSHING') {
          f.jawTarget = 0.25 + 0.42 * Math.abs(Math.sin(time * 38 + i));
        } else if (f.status === 'TUMBLED_DIZZY') {
          f.jawTarget = 0.32;
        }
        f.jawAngle += (f.jawTarget - f.jawAngle) * Math.min(1, dt * 18);
        if (!f.mouthClosed && f.status === 'SINGING') {
          f.jawTarget = Math.max(0.06, f.jawTarget - dt * 2.2);
        }
        f.jawPivot.rotation.x = f.jawAngle;
        f.mouthInner.visible = f.jawAngle > 0.05;

        // 7) Expressive Amphibian Eyes (species eyeSize + pressure widening + cross-eye + dizzy spin)
        const fullness = clamp01((f.cheekRadius - f.baseCheekRadius) / (MECHANISM_CONFIG.MAX_CHEEK_RADIUS - f.baseCheekRadius));
        const eyeBoost = 1.0 + fullness * 0.32 + f.shoveIntensity * 0.15;
        for (let e = 0; e < f.eyeGroups.length; e++) {
          const eg = f.eyeGroups[e];
          eg.group.scale.setScalar(eg.baseEyeScale * eyeBoost);
          if (f.status === 'TUMBLED_DIZZY') {
            const sp = time * 8 * (e === 0 ? 1 : -1);
            eg.pupil.position.set(Math.cos(sp) * 0.042, Math.sin(sp) * 0.042, 0.152);
          } else if (f.mouthClosed) {
            eg.pupil.position.set((e === 0 ? 1 : -1) * fullness * 0.042, 0.01, 0.152);
          } else {
            eg.pupil.position.set(0, 0.01, 0.152);
          }
        }

        // 8) Dynamic Translucent Vocal-Sac Cheeks:
        //    Stage 0 (fullness < 0.03): tucked cleanly inside jaw contour, skin-tinted, low opacity (zero white balloons!)
        //    Stage 1..3: rapidly pops outward into vivid glossy translucent vocal sac revealing orbiting 3D stars/orbs!
        const localR = f.cheekRadius / sc;
        const sacEngage = smoothstep(0.005, 0.11, fullness);
        const cheekOffset = lerp(0.23 + localR * 0.42, 0.34 + localR * 0.72, sacEngage);

        f.cheekLeftGroup.position.set(-cheekOffset, 0.03 + localR * 0.11 * sacEngage, 0.08);
        f.cheekRightGroup.position.set(cheekOffset, 0.03 + localR * 0.11 * sacEngage, 0.08);

        const sqL = Math.min(0.32, f.cheekSquashL);
        const sqR = Math.min(0.32, f.cheekSquashR);
        const restShrink = lerp(0.76, 1.0, sacEngage);
        f.cheekLeftMesh.scale.set(
          localR * restShrink * (1 - sqL),
          localR * restShrink * (1 + sqL * 0.55),
          localR * restShrink * (1 + sqL * 0.45)
        );
        f.cheekRightMesh.scale.set(
          localR * restShrink * (1 - sqR),
          localR * restShrink * (1 + sqR * 0.55),
          localR * restShrink * (1 + sqR * 0.45)
        );

        f.matCheek.color.copy(f.skinHexColor).lerp(f.sacHexColor, sacEngage);
        f.matCheek.opacity = lerp(0.16, 0.50 + fullness * 0.18, sacEngage);
        f.matCheek.emissiveIntensity = sacEngage * (0.16 + fullness * 0.62);

        // 9) Render accumulated 3D Star Motes / Sound Orbs INSIDE the translucent cheeks
        const totalVis = Math.min(f.storedNotes.length, MECHANISM_CONFIG.MAX_VISIBLE_INNER_NOTES * 2);
        const leftCount = Math.ceil(totalVis / 2);
        const rightCount = Math.floor(totalVis / 2);
        const noteUnitScale = f.profile.accumulationType === 'STAR_MOTE'
          ? Math.max(0.75, localR * 1.45)
          : Math.max(0.72, localR * 1.38);

        for (let n = 0; n < MECHANISM_CONFIG.MAX_VISIBLE_INNER_NOTES; n++) {
          const itemL = f.innerLeftNotes[n];
          if (n < leftCount) {
            itemL.mesh.visible = true;
            const orbit = time * (2.2 + fullness * 3.5) + itemL.phase;
            itemL.mesh.position.set(
              (itemL.basePos.x * (1 - sqL) + Math.sin(orbit) * 0.08) * localR,
              (itemL.basePos.y + Math.cos(orbit * 1.2) * 0.08) * localR,
              (itemL.basePos.z + Math.sin(orbit * 0.9) * 0.08) * localR
            );
            itemL.mesh.rotation.set(orbit, orbit * 0.8, 0);
            itemL.mesh.scale.setScalar(noteUnitScale);
          } else {
            itemL.mesh.visible = false;
          }

          const itemR = f.innerRightNotes[n];
          if (n < rightCount) {
            itemR.mesh.visible = true;
            const orbit = time * (2.2 + fullness * 3.5) + itemR.phase;
            itemR.mesh.position.set(
              (itemR.basePos.x * (1 - sqR) + Math.cos(orbit) * 0.08) * localR,
              (itemR.basePos.y + Math.sin(orbit * 1.2) * 0.08) * localR,
              (itemR.basePos.z + Math.cos(orbit * 0.9) * 0.08) * localR
            );
            itemR.mesh.rotation.set(orbit * 0.9, orbit, 0);
            itemR.mesh.scale.setScalar(noteUnitScale);
          } else {
            itemR.mesh.visible = false;
          }
        }

        // 10) Expand hitbox generously with cheek inflation
        f.hitMesh.scale.set(1 + localR * 1.35, 1 + localR * 0.7, 1 + localR * 0.9);
      }

      // Update emitted 3D sky stars & pond bouncing sound orbs
      for (let i = 0; i < projectiles.length; i++) {
        const p = projectiles[i];
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.maxAge) {
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
        if (p.isStar) {
          p.vy -= 1.2 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          p.mesh.rotation.z += dt * 7.5;
          p.mesh.rotation.y += dt * 5.0;
        } else {
          p.vy -= 9.2 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          if (p.y <= 0.14 && p.vy < 0) {
            p.y = 0.14;
            p.vy = -p.vy * 0.56;
            if (!p.bounced) {
              p.bounced = true;
              pond.spawnRipple(p.x, p.z, 2.9, PALETTE.orbLow);
            }
          }
        }
        const fadeOut = 1 - Math.pow(p.age / p.maxAge, 2.4);
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.scale.multiplyScalar(fadeOut > 0.95 ? 1 : 0.985);
      }
    }

    return {
      frogs: frogs,
      hitTargets: hitTargets,
      emitNoteProjectile: emitNoteProjectile,
      updateFrogsVisuals: updateFrogsVisuals
    };
  }

  window.ChoirFrogs = {
    createChoirFrogs: createChoirFrogs
  };
})();
