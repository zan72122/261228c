// ============================================================================
// True 3D Pond Stage Environment
// Sky gradient dome, 1024x1024 pond bed & dynamic water mesh, Lathe wood posts,
// brass lanterns, InstancedMesh lily pads/reeds/pebbles/fireflies, AO shadows,
// dynamic 3D water ripples, and celebratory golden lotus blossoms
// ============================================================================
(function () {
  'use strict';

  const { PALETTE, oklchToRgb, oklchToHexInt } = window.GameConfig;

  function buildPondEnvironment(scene, textures) {
    const envGroup = new THREE.Group();
    scene.add(envGroup);

    // 1. OKLCH Gradient Twilight Sky Dome (Vertex-colored high-segment hemisphere)
    const skyGeo = new THREE.SphereGeometry(56, 36, 24);
    const posAttr = skyGeo.attributes.position;
    const skyColors = new Float32Array(posAttr.count * 3);
    const cZenith = oklchToRgb(0.17, 0.068, 266);
    const cMid = oklchToRgb(0.28, 0.082, 246);
    const cHorizon = oklchToRgb(0.41, 0.092, 214);
    const cWarmRim = oklchToRgb(0.46, 0.098, 64);

    for (let i = 0; i < posAttr.count; i++) {
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const t = Math.max(0, Math.min(1, (y + 4) / 52));
      let r, g, b;
      if (t < 0.35) {
        const k = t / 0.35;
        const backGlow = Math.max(0, -z / 56) * (1 - k) * 0.48;
        r = cHorizon.r + (cMid.r - cHorizon.r) * k + (cWarmRim.r - cHorizon.r) * backGlow;
        g = cHorizon.g + (cMid.g - cHorizon.g) * k + (cWarmRim.g - cHorizon.g) * backGlow;
        b = cHorizon.b + (cMid.b - cHorizon.b) * k + (cWarmRim.b - cHorizon.b) * backGlow;
      } else {
        const k = (t - 0.35) / 0.65;
        r = cMid.r + (cZenith.r - cMid.r) * k;
        g = cMid.g + (cZenith.g - cMid.g) * k;
        b = cMid.b + (cZenith.b - cMid.b) * k;
      }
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
    const skyMesh = new THREE.Mesh(skyGeo, matSkyDome);
    envGroup.add(skyMesh);

    // Shared Radial AO Contact Shadow Material
    const matContactShadow = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    });
    matContactShadow.name = 'matContactShadow';

    // 2. Submerged Pond Mud & Pebble Bed (1024x1024 texture) + Shoreline Rim
    const matPondGround = new THREE.MeshStandardMaterial({
      map: textures.pondGround.map,
      bumpMap: textures.pondGround.bumpMap,
      bumpScale: 0.14,
      roughnessMap: textures.pondGround.roughnessMap,
      roughness: 0.92,
      metalness: 0.02
    });
    matPondGround.name = 'matPondGround';

    const bedGeo = new THREE.CircleGeometry(38, 64);
    bedGeo.rotateX(-Math.PI / 2);
    const bedMesh = new THREE.Mesh(bedGeo, matPondGround);
    bedMesh.position.y = -0.82;
    bedMesh.receiveShadow = true;
    envGroup.add(bedMesh);

    // Raised distant shoreline ring bank
    const bankPts = [
      new THREE.Vector2(10.8, -0.85),
      new THREE.Vector2(12.2, -0.15),
      new THREE.Vector2(14.5, 0.42),
      new THREE.Vector2(18.5, 0.85),
      new THREE.Vector2(26.0, 1.35),
      new THREE.Vector2(36.0, 0.6)
    ];
    const bankGeo = new THREE.LatheGeometry(bankPts, 56);
    const bankMesh = new THREE.Mesh(bankGeo, matPondGround);
    bankMesh.receiveShadow = true;
    envGroup.add(bankMesh);

    // 3. Reflective Translucent Pond Water Surface (1024x1024 texture, dynamic wave vertices)
    const matPondWater = new THREE.MeshStandardMaterial({
      map: textures.water.map,
      bumpMap: textures.water.bumpMap,
      bumpScale: 0.08,
      roughnessMap: textures.water.roughnessMap,
      roughness: 0.13,
      metalness: 0.18,
      transparent: true,
      opacity: 0.86,
      envMapIntensity: 1.45
    });
    matPondWater.name = 'matPondWater';

    const waterGeo = new THREE.PlaneGeometry(44, 44, 56, 56);
    waterGeo.rotateX(-Math.PI / 2);
    const waterBaseY = new Float32Array(waterGeo.attributes.position.count);
    for (let i = 0; i < waterBaseY.length; i++) {
      waterBaseY[i] = waterGeo.attributes.position.getY(i);
    }
    const waterMesh = new THREE.Mesh(waterGeo, matPondWater);
    waterMesh.position.y = 0.0;
    waterMesh.receiveShadow = true;
    envGroup.add(waterMesh);

    // 4. Turned Wooden Stage Posts & Brushed Brass Choir Lanterns (LatheGeometry)
    const matStageWoodPost = new THREE.MeshStandardMaterial({
      map: textures.wood.map,
      bumpMap: textures.wood.bumpMap,
      bumpScale: 0.09,
      roughnessMap: textures.wood.roughnessMap,
      roughness: 0.82,
      metalness: 0.04
    });
    matStageWoodPost.name = 'matStageWoodPost';

    const matBrassLantern = new THREE.MeshStandardMaterial({
      map: textures.brass.map,
      bumpMap: textures.brass.bumpMap,
      bumpScale: 0.05,
      roughnessMap: textures.brass.roughnessMap,
      roughness: 0.26,
      metalness: 0.88,
      envMapIntensity: 1.4
    });
    matBrassLantern.name = 'matBrassLantern';

    const matLanternGlass = new THREE.MeshPhysicalMaterial({
      map: textures.starCrystal.map,
      bumpMap: textures.starCrystal.bumpMap,
      bumpScale: 0.02,
      roughnessMap: textures.starCrystal.roughnessMap,
      color: oklchToHexInt(0.86, 0.16, 74),
      emissive: oklchToHexInt(0.76, 0.18, 66),
      emissiveIntensity: 1.1,
      roughness: 0.18,
      metalness: 0.05,
      clearcoat: 0.8
    });
    matLanternGlass.name = 'matLanternGlass';

    const postProfile = [
      new THREE.Vector2(0.28, -0.9),
      new THREE.Vector2(0.26, 1.4),
      new THREE.Vector2(0.21, 1.55),
      new THREE.Vector2(0.25, 1.72),
      new THREE.Vector2(0.20, 2.35),
      new THREE.Vector2(0.27, 2.48),
      new THREE.Vector2(0.14, 2.62),
      new THREE.Vector2(0.0, 2.66)
    ];
    const postGeo = new THREE.LatheGeometry(postProfile, 28);

    const lanternCapProfile = [
      new THREE.Vector2(0.0, 0.56),
      new THREE.Vector2(0.10, 0.48),
      new THREE.Vector2(0.42, 0.22),
      new THREE.Vector2(0.46, 0.16),
      new THREE.Vector2(0.22, 0.14)
    ];
    const lanternCapGeo = new THREE.LatheGeometry(lanternCapProfile, 28);
    const lanternCoreGeo = new THREE.SphereGeometry(0.23, 24, 20);
    const shadowDiscGeo = new THREE.CircleGeometry(1, 32);
    shadowDiscGeo.rotateX(-Math.PI / 2);

    const lanternConfigs = [
      { x: -7.1, z: -2.2, light: true },
      { x: -3.7, z: -3.7, light: false },
      { x: 3.7, z: -3.7, light: false },
      { x: 7.1, z: -2.2, light: true }
    ];
    const lanternMeshes = [];

    lanternConfigs.forEach(function (cfg) {
      const g = new THREE.Group();
      g.position.set(cfg.x, 0, cfg.z);

      const post = new THREE.Mesh(postGeo, matStageWoodPost);
      post.castShadow = true;
      post.receiveShadow = true;
      g.add(post);

      const cap = new THREE.Mesh(lanternCapGeo, matBrassLantern);
      cap.position.y = 2.72;
      cap.castShadow = true;
      g.add(cap);

      const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.045, 16, 28), matBrassLantern);
      baseRing.rotation.x = Math.PI / 2;
      baseRing.position.y = 2.62;
      g.add(baseRing);

      const bulb = new THREE.Mesh(lanternCoreGeo, matLanternGlass);
      bulb.position.y = 2.76;
      g.add(bulb);
      lanternMeshes.push(bulb);

      // Grounding AO shadow on water surface around post
      const ao = new THREE.Mesh(shadowDiscGeo, matContactShadow);
      ao.scale.set(0.75, 1, 0.75);
      ao.position.y = 0.015;
      g.add(ao);

      if (cfg.light) {
        const pt = new THREE.PointLight(PALETTE.lanternGlow, 1.15, 15, 2);
        pt.position.set(0, 2.75, 0.35);
        g.add(pt);
      }

      envGroup.add(g);
    });

    // 5. Shoreline Mossy Boulders (Smooth high-segment sculpted rocks + AO contact shadows)
    const matShoreStone = new THREE.MeshStandardMaterial({
      map: textures.stone.map,
      bumpMap: textures.stone.bumpMap,
      bumpScale: 0.12,
      roughnessMap: textures.stone.roughnessMap,
      roughness: 0.86,
      metalness: 0.03
    });
    matShoreStone.name = 'matShoreStone';

    const boulderGeo = new THREE.SphereGeometry(1, 28, 22);
    const bPos = boulderGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const vx = bPos.getX(i);
      const vy = bPos.getY(i);
      const vz = bPos.getZ(i);
      const deform = 1 + 0.14 * Math.sin(vx * 3.1 + vz * 2.4) + 0.09 * Math.cos(vy * 4.0);
      bPos.setXYZ(i, vx * deform, vy * 0.68 * deform, vz * deform);
    }
    boulderGeo.computeVertexNormals();

    const boulderSpots = [
      [-8.8, -0.15, 1.6, 1.35, 0.4],
      [8.9, -0.15, 1.5, 1.45, -0.7],
      [-6.2, -0.18, -5.2, 1.7, 1.1],
      [0.2, -0.22, -6.1, 2.0, 0.2],
      [6.4, -0.18, -5.1, 1.65, 2.1]
    ];
    boulderSpots.forEach(function (bs) {
      const rock = new THREE.Mesh(boulderGeo, matShoreStone);
      rock.position.set(bs[0], bs[1], bs[2]);
      rock.scale.setScalar(bs[3]);
      rock.rotation.y = bs[4];
      rock.castShadow = true;
      rock.receiveShadow = true;
      envGroup.add(rock);

      const ao = new THREE.Mesh(shadowDiscGeo, matContactShadow);
      ao.position.set(bs[0], 0.014, bs[2]);
      ao.scale.set(bs[3] * 1.38, 1, bs[3] * 1.38);
      envGroup.add(ao);
    });

    // 6. InstancedMesh #1: 36 Decorative Background Lily Pads
    const matDecorLilyPad = new THREE.MeshStandardMaterial({
      map: textures.lilyPad.map,
      bumpMap: textures.lilyPad.bumpMap,
      bumpScale: 0.06,
      roughnessMap: textures.lilyPad.roughnessMap,
      color: oklchToHexInt(0.56, 0.135, 144),
      roughness: 0.56,
      metalness: 0.03
    });
    matDecorLilyPad.name = 'matDecorLilyPad';

    const smallPadShape = new THREE.Shape();
    const padSegs = 28;
    smallPadShape.moveTo(0.06, 0);
    for (let i = 1; i <= padSegs; i++) {
      const a = 0.22 + (i / padSegs) * (Math.PI * 2 - 0.44);
      smallPadShape.lineTo(Math.cos(a) * 0.55, Math.sin(a) * 0.55);
    }
    smallPadShape.closePath();
    const smallPadGeo = new THREE.ExtrudeGeometry(smallPadShape, {
      depth: 0.035,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.02,
      bevelSegments: 3,
      curveSegments: 24
    });
    smallPadGeo.rotateX(Math.PI / 2);

    const decorPadCount = 36;
    const decorPadInst = new THREE.InstancedMesh(smallPadGeo, matDecorLilyPad, decorPadCount);
    decorPadInst.receiveShadow = true;
    decorPadInst.castShadow = true;
    const decorPadData = [];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < decorPadCount; i++) {
      const ring = i < 18 ? 7.6 + (i % 3) * 0.9 : 10.0 + (i % 4) * 0.85;
      const angle = (i / (decorPadCount / 2)) * Math.PI * 2 + (i % 3) * 0.21;
      const px = Math.cos(angle) * ring;
      const pz = Math.sin(angle) * ring * 0.72 - 0.8;
      const sc = 0.68 + (i % 5) * 0.16;
      const rot = angle + i * 1.1;
      decorPadData.push({ x: px, z: pz, scale: sc, rot: rot, phase: i * 0.6 });
      dummy.position.set(px, 0.035, pz);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      decorPadInst.setMatrixAt(i, dummy.matrix);
    }
    decorPadInst.instanceMatrix.needsUpdate = true;
    envGroup.add(decorPadInst);

    // 7. InstancedMesh #2 & #3: 90 Swaying Pond Reeds & 45 Cattail Heads
    const matReedStalk = new THREE.MeshStandardMaterial({
      map: textures.lilyPad.map,
      bumpMap: textures.lilyPad.bumpMap,
      bumpScale: 0.05,
      roughnessMap: textures.lilyPad.roughnessMap,
      color: oklchToHexInt(0.49, 0.125, 134),
      roughness: 0.68,
      metalness: 0.02
    });
    matReedStalk.name = 'matReedStalk';

    const matCattailHead = new THREE.MeshStandardMaterial({
      map: textures.wood.map,
      bumpMap: textures.wood.bumpMap,
      bumpScale: 0.08,
      roughnessMap: textures.wood.roughnessMap,
      color: oklchToHexInt(0.36, 0.085, 52),
      roughness: 0.88,
      metalness: 0.01
    });
    matCattailHead.name = 'matCattailHead';

    const reedGeo = new THREE.CylinderGeometry(0.024, 0.048, 2.4, 12, 4);
    reedGeo.translate(0, 1.1, 0);
    const reedCount = 90;
    const reedInst = new THREE.InstancedMesh(reedGeo, matReedStalk, reedCount);
    reedInst.castShadow = true;

    const cattailProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.075, 0.06),
      new THREE.Vector2(0.082, 0.28),
      new THREE.Vector2(0.075, 0.44),
      new THREE.Vector2(0.0, 0.50)
    ];
    const cattailGeo = new THREE.LatheGeometry(cattailProfile, 24);
    cattailGeo.translate(0, 1.72, 0);
    const cattailCount = 45;
    const cattailInst = new THREE.InstancedMesh(cattailGeo, matCattailHead, cattailCount);
    cattailInst.castShadow = true;

    const reedData = [];
    for (let i = 0; i < reedCount; i++) {
      // Cluster reeds behind and flanking the pond stage (leaving front camera view clear)
      const t = i / (reedCount - 1);
      const arcAngle = -Math.PI * 1.08 + t * Math.PI * 1.16; // back arc
      const rDist = 8.8 + ((i * 7) % 5) * 0.55;
      const rx = Math.cos(arcAngle) * rDist * 1.18;
      const rz = Math.sin(arcAngle) * rDist * 0.78 - 1.1;
      const sc = 0.78 + ((i * 13) % 7) * 0.09;
      const lean = (((i * 5) % 9) - 4) * 0.035;
      reedData.push({ x: rx, z: rz, scale: sc, lean: lean, phase: i * 0.43 });
    }
    envGroup.add(reedInst);
    envGroup.add(cattailInst);

    // 8. InstancedMesh #4: 55 Shoreline Rounded Pebbles
    const pebbleGeo = new THREE.SphereGeometry(0.28, 24, 18);
    pebbleGeo.scale(1.2, 0.65, 1.0);
    const pebbleCount = 55;
    const pebbleInst = new THREE.InstancedMesh(pebbleGeo, matShoreStone, pebbleCount);
    pebbleInst.receiveShadow = true;
    for (let i = 0; i < pebbleCount; i++) {
      const ang = (i / pebbleCount) * Math.PI * 2;
      const rad = 10.2 + ((i * 11) % 6) * 0.45;
      dummy.position.set(Math.cos(ang) * rad * 1.12, -0.18 + (i % 3) * 0.06, Math.sin(ang) * rad * 0.78 - 0.6);
      dummy.rotation.set((i % 4) * 0.2, ang, 0);
      dummy.scale.setScalar(0.7 + (i % 5) * 0.25);
      dummy.updateMatrix();
      pebbleInst.setMatrixAt(i, dummy.matrix);
    }
    pebbleInst.instanceMatrix.needsUpdate = true;
    envGroup.add(pebbleInst);

    // 9. InstancedMesh #5: 48 Ambient Floating Fireflies
    const matFireflyGlow = new THREE.MeshStandardMaterial({
      map: textures.starCrystal.map,
      bumpMap: textures.starCrystal.bumpMap,
      bumpScale: 0.02,
      roughnessMap: textures.starCrystal.roughnessMap,
      color: oklchToHexInt(0.88, 0.175, 96),
      emissive: oklchToHexInt(0.82, 0.185, 94),
      emissiveIntensity: 1.3,
      roughness: 0.2,
      metalness: 0.05
    });
    matFireflyGlow.name = 'matFireflyGlow';

    const fireflyGeo = new THREE.SphereGeometry(0.065, 24, 16);
    const fireflyCount = 48;
    const fireflyInst = new THREE.InstancedMesh(fireflyGeo, matFireflyGlow, fireflyCount);
    fireflyInst.frustumCulled = false;
    const fireflyData = [];
    for (let i = 0; i < fireflyCount; i++) {
      const ang = (i / fireflyCount) * Math.PI * 2;
      const r = 3.2 + ((i * 17) % 11) * 0.68;
      fireflyData.push({
        baseX: Math.cos(ang) * r,
        baseY: 0.8 + (i % 6) * 0.55,
        baseZ: Math.sin(ang) * r * 0.68 - 0.5,
        speed: 0.7 + (i % 5) * 0.22,
        phase: i * 0.83
      });
    }
    envGroup.add(fireflyInst);

    // 10. Dynamic 3D Water Ripple Ring Pool (TorusGeometry rings expanding on splashes/orbs)
    const matWaterRipple = new THREE.MeshStandardMaterial({
      map: textures.water.map,
      bumpMap: textures.water.bumpMap,
      bumpScale: 0.03,
      roughnessMap: textures.water.roughnessMap,
      color: oklchToHexInt(0.76, 0.125, 202),
      emissive: oklchToHexInt(0.55, 0.135, 198),
      emissiveIntensity: 0.65,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.75,
      depthWrite: false
    });
    matWaterRipple.name = 'matWaterRipple';

    const rippleGeo = new THREE.TorusGeometry(0.45, 0.032, 14, 36);
    rippleGeo.rotateX(Math.PI / 2);
    const ripples = [];
    for (let i = 0; i < 24; i++) {
      const mat = matWaterRipple.clone();
      mat.name = 'matWaterRipple';
      const mesh = new THREE.Mesh(rippleGeo, mat);
      mesh.visible = false;
      mesh.position.y = 0.035;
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

    // 11. Celebratory Golden 3D Lotus Blossoms (bloom during STATE_ENSEMBLE_WAVE_SYMPHONY!)
    const matLotusBloom = new THREE.MeshStandardMaterial({
      map: textures.starCrystal.map,
      bumpMap: textures.starCrystal.bumpMap,
      bumpScale: 0.04,
      roughnessMap: textures.starCrystal.roughnessMap,
      color: PALETTE.lotusGold,
      emissive: oklchToHexInt(0.72, 0.17, 74),
      emissiveIntensity: 0.55,
      roughness: 0.24,
      metalness: 0.18
    });
    matLotusBloom.name = 'matLotusBloom';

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
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 18), matLanternGlass);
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

    // Per-frame ambient update
    function update(time, dt) {
      // Gently scroll water texture & ripple water vertices
      textures.water.map.offset.x = Math.sin(time * 0.12) * 0.08;
      textures.water.map.offset.y = time * 0.018;
      textures.water.bumpMap.offset.x = textures.water.map.offset.x;
      textures.water.bumpMap.offset.y = textures.water.map.offset.y;

      const wPos = waterGeo.attributes.position;
      for (let i = 0; i < wPos.count; i++) {
        const wx = wPos.getX(i);
        const wz = wPos.getZ(i);
        const waveY = Math.sin(wx * 0.55 + time * 1.6) * 0.025 + Math.cos(wz * 0.65 + time * 1.3) * 0.022;
        wPos.setY(i, waveY);
      }
      wPos.needsUpdate = true;

      // Update swaying reeds & cattails
      for (let i = 0; i < reedCount; i++) {
        const rd = reedData[i];
        const sway = Math.sin(time * 1.5 + rd.phase) * 0.075 + rd.lean;
        dummy.position.set(rd.x, -0.15, rd.z);
        dummy.rotation.set(sway * 0.5, rd.phase, sway);
        dummy.scale.setScalar(rd.scale);
        dummy.updateMatrix();
        reedInst.setMatrixAt(i, dummy.matrix);
        if (i < cattailCount) {
          cattailInst.setMatrixAt(i, dummy.matrix);
        }
      }
      reedInst.instanceMatrix.needsUpdate = true;
      cattailInst.instanceMatrix.needsUpdate = true;

      // Bob decorative lily pads
      for (let i = 0; i < decorPadCount; i++) {
        const dp = decorPadData[i];
        dummy.position.set(dp.x, 0.032 + Math.sin(time * 1.4 + dp.phase) * 0.018, dp.z);
        dummy.rotation.set(Math.sin(time + dp.phase) * 0.03, dp.rot, Math.cos(time + dp.phase) * 0.03);
        dummy.scale.setScalar(dp.scale);
        dummy.updateMatrix();
        decorPadInst.setMatrixAt(i, dummy.matrix);
      }
      decorPadInst.instanceMatrix.needsUpdate = true;

      // Float fireflies
      for (let i = 0; i < fireflyCount; i++) {
        const ff = fireflyData[i];
        const fx = ff.baseX + Math.sin(time * ff.speed + ff.phase) * 0.55;
        const fy = ff.baseY + Math.sin(time * (ff.speed * 1.3) + ff.phase * 1.7) * 0.28;
        const fz = ff.baseZ + Math.cos(time * ff.speed + ff.phase) * 0.45;
        const pulse = 0.65 + 0.45 * Math.sin(time * 3.2 + ff.phase);
        dummy.position.set(fx, fy, fz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(pulse);
        dummy.updateMatrix();
        fireflyInst.setMatrixAt(i, dummy.matrix);
      }
      fireflyInst.instanceMatrix.needsUpdate = true;

      // Lantern warm flicker
      for (let i = 0; i < lanternMeshes.length; i++) {
        lanternMeshes[i].scale.setScalar(0.96 + 0.05 * Math.sin(time * 4.1 + i * 1.5));
      }

      // Expand & fade active 3D pond ripples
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
          rp.mesh.material.opacity = 0.82 * (1 - p);
        }
      }

      // Update celebratory golden lotus blossoms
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
      spawnRipple: spawnRipple,
      triggerLotusSymphonyBloom: triggerLotusSymphonyBloom,
      update: update
    };
  }

  window.PondStage = {
    buildPondEnvironment: buildPondEnvironment
  };
})();
