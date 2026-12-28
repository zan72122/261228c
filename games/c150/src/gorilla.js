(function (global) {
  'use strict';

  const Utils = global.GameUtils;

  function createHeartExtrudeGeometry() {
    const THREE = global.THREE;
    const s = new THREE.Shape();
    s.moveTo(0, -0.10);
    s.bezierCurveTo(-0.02, -0.08, -0.13, 0.00, -0.13, 0.075);
    s.bezierCurveTo(-0.13, 0.135, -0.075, 0.165, -0.035, 0.145);
    s.bezierCurveTo(-0.012, 0.132, -0.003, 0.115, 0, 0.102);
    s.bezierCurveTo(0.003, 0.115, 0.012, 0.132, 0.035, 0.145);
    s.bezierCurveTo(0.075, 0.165, 0.13, 0.135, 0.13, 0.075);
    s.bezierCurveTo(0.13, 0.00, 0.02, -0.08, 0, -0.10);

    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.045,
      bevelEnabled: true,
      bevelSegments: 5,
      steps: 1,
      bevelSize: 0.022,
      bevelThickness: 0.022,
      curveSegments: 28
    });
    geo.center();
    return geo;
  }

  function createCloudGroup(matCloud) {
    const THREE = global.THREE;
    const grp = new THREE.Group();
    const lobes = [
      [0, 0.02, 0, 0.095],
      [-0.075, 0.0, 0.01, 0.072],
      [0.078, -0.005, -0.01, 0.074],
      [0.025, 0.045, 0.02, 0.068]
    ];
    const baseSphere = new THREE.SphereGeometry(1, 24, 18);
    for (let i = 0; i < lobes.length; i++) {
      const [lx, ly, lz, r] = lobes[i];
      const m = new THREE.Mesh(baseSphere, matCloud);
      m.position.set(lx, ly, lz);
      m.scale.set(r * 1.15, r * 0.88, r);
      m.castShadow = true;
      grp.add(m);
    }
    return grp;
  }

  // Builds the articulated 3D protagonist Gorilla directly from all 32 bred genes
  function createGorillaActor(breedingWinner, mats) {
    const THREE = global.THREE;
    const g = breedingWinner.genes;

    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    // Grounded Radial AO Contact Shadow
    const shadowGeo = new THREE.PlaneGeometry(1.45, 1.35);
    shadowGeo.rotateX(-Math.PI * 0.5);
    const contactShadow = new THREE.Mesh(shadowGeo, mats.contactShadow);
    contactShadow.position.y = 0.006;
    root.add(contactShadow);

    const avgLeg = (g.G30_thighLenL + g.G31_thighLenR) * 0.5;
    const hipBaseY = avgLeg + 0.09;
    bodyPivot.position.y = hipBaseY;

    // Torso group tilted by G10_torsoForwardLean (facing +X by default, so local +Z is forward)
    // Let's build gorilla in local coordinates facing +Z, and rotate root.rotation.y = Math.PI/2 when walking +X!
    const torsoGroup = new THREE.Group();
    torsoGroup.rotation.x = g.G10_torsoForwardLean;
    bodyPivot.add(torsoGroup);

    // 1. LatheGeometry Torso sculpted from G01_torsoHeight, G02_torsoWidth, G03_chestDepth, G04_bellyRoundness, G09_pelvisWidth
    const lathePts = [];
    const profileSteps = 22;
    for (let i = 0; i <= profileSteps; i++) {
      const t = i / profileSteps; // 0 = pelvis bottom, 1 = neck base
      const y = t * g.G01_torsoHeight;
      const pelvisR = g.G09_pelvisWidth * 0.5;
      const chestR = g.G02_torsoWidth * 0.5;
      const bellyBulge = Math.sin(Math.PI * Math.pow(t, 0.75)) * g.G04_bellyRoundness * 0.45;
      let r = Utils.lerp(pelvisR, chestR, Math.sin(t * Math.PI * 0.65)) + bellyBulge;
      if (t < 0.12) {
        r *= Math.sin((t / 0.12) * Math.PI * 0.5) * 0.92 + 0.08;
      } else if (t > 0.88) {
        r *= Math.cos(((t - 0.88) / 0.12) * Math.PI * 0.45);
      }
      lathePts.push(new THREE.Vector2(Math.max(0.02, r), y));
    }
    const torsoGeo = new THREE.LatheGeometry(lathePts, 32);
    const torsoMesh = new THREE.Mesh(torsoGeo, mats.gorillaDarkFur);
    const depthRatio = (g.G03_chestDepth + g.G04_bellyRoundness * 0.35) / Math.max(0.3, g.G02_torsoWidth);
    torsoMesh.scale.set(1.0, 1.0, Utils.clamp(depthRatio, 0.72, 1.08));
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    torsoGroup.add(torsoMesh);

    // Silverback Saddle (G08_silverbackHump)
    const silverGeo = new THREE.SphereGeometry(1, 30, 24);
    const silverMesh = new THREE.Mesh(silverGeo, mats.gorillaSilverFur);
    silverMesh.scale.set(
      g.G02_torsoWidth * 0.48,
      g.G01_torsoHeight * 0.42,
      g.G03_chestDepth * 0.38 + g.G08_silverbackHump * 0.65
    );
    silverMesh.position.set(0, g.G01_torsoHeight * 0.56, -g.G03_chestDepth * 0.16);
    silverMesh.castShadow = true;
    silverMesh.receiveShadow = true;
    torsoGroup.add(silverMesh);

    // Leathery Pectoral Chest Pads & Belly Patch
    const pecGeo = new THREE.SphereGeometry(1, 26, 20);
    for (let side = -1; side <= 1; side += 2) {
      const pec = new THREE.Mesh(pecGeo, mats.gorillaSkin);
      pec.scale.set(g.G02_torsoWidth * 0.22, g.G01_torsoHeight * 0.17, g.G03_chestDepth * 0.20);
      pec.position.set(side * g.G02_torsoWidth * 0.17, g.G01_torsoHeight * 0.67, g.G03_chestDepth * 0.36);
      pec.castShadow = true;
      torsoGroup.add(pec);
    }
    const bellyPatch = new THREE.Mesh(pecGeo, mats.gorillaSkin);
    bellyPatch.scale.set(g.G02_torsoWidth * 0.30, g.G01_torsoHeight * 0.28, g.G03_chestDepth * 0.24 + g.G04_bellyRoundness * 0.35);
    bellyPatch.position.set(0, g.G01_torsoHeight * 0.34, g.G03_chestDepth * 0.30);
    torsoGroup.add(bellyPatch);

    // 2. Head & Face Group (G11..G24)
    const headPivot = new THREE.Group();
    headPivot.position.set(0, g.G01_torsoHeight * 0.95, g.G03_chestDepth * 0.10);
    headPivot.rotation.x = -g.G10_torsoForwardLean * 0.65;
    torsoGroup.add(headPivot);

    const headR = g.G11_headRadius;
    const craniumGeo = new THREE.SphereGeometry(headR, 32, 26);
    const craniumMesh = new THREE.Mesh(craniumGeo, mats.gorillaDarkFur);
    craniumMesh.position.set(0, headR * 0.65, 0);
    craniumMesh.scale.set(1.0, 1.05, 0.98);
    craniumMesh.castShadow = true;
    craniumMesh.receiveShadow = true;
    headPivot.add(craniumMesh);

    // Sagittal Cranial Crest (G12_cranialCrestHeight)
    const crestGeo = new THREE.SphereGeometry(1, 28, 22);
    const crestMesh = new THREE.Mesh(crestGeo, mats.gorillaDarkFur);
    crestMesh.scale.set(headR * 0.64, headR * 0.45 + g.G12_cranialCrestHeight * 0.75, headR * 0.76);
    crestMesh.position.set(0, headR * 1.25 + g.G12_cranialCrestHeight * 0.22, -headR * 0.10);
    crestMesh.castShadow = true;
    headPivot.add(crestMesh);

    // Facial Skin Mask Plate
    const faceMask = new THREE.Mesh(crestGeo, mats.gorillaSkin);
    faceMask.scale.set(headR * 0.74, headR * 0.66, headR * 0.52);
    faceMask.position.set(0, headR * 0.64, headR * 0.60);
    headPivot.add(faceMask);

    // Expressive Brow Ridge (G13_browRidgeProtrusion, G14_browArchTilt)
    const browGroup = new THREE.Group();
    browGroup.position.set(0, headR * 0.88, headR * 0.74 + g.G13_browRidgeProtrusion * 0.38);
    headPivot.add(browGroup);

    const browHalfGeo = Utils.createRoundedBoxGeometry(headR * 0.78, headR * 0.22, g.G13_browRidgeProtrusion * 1.15, 0.025, 4);
    const browL = new THREE.Mesh(browHalfGeo, mats.gorillaSkin);
    browL.position.set(-headR * 0.32, 0, 0);
    browL.rotation.z = g.G14_browArchTilt;
    browL.castShadow = true;
    const browR = new THREE.Mesh(browHalfGeo, mats.gorillaSkin);
    browR.position.set(headR * 0.32, 0, 0);
    browR.rotation.z = -g.G14_browArchTilt;
    browR.castShadow = true;
    browGroup.add(browL, browR);

    // Cheeks (G24_cheekPuff)
    for (let side = -1; side <= 1; side += 2) {
      const cheek = new THREE.Mesh(crestGeo, mats.gorillaSkin);
      const cp = g.G24_cheekPuff;
      cheek.scale.set(headR * 0.30 + cp * 0.45, headR * 0.26 + cp * 0.35, headR * 0.26 + cp * 0.35);
      cheek.position.set(side * headR * 0.46, headR * 0.48, headR * 0.66);
      headPivot.add(cheek);
    }

    // Muzzle, Nostrils & Hinged Jaw (G15_muzzleWidth, G16_muzzleProtrusion, G17_jawDropHeight, G18_nostrilSpread)
    const muzzleMesh = new THREE.Mesh(crestGeo, mats.gorillaSkin);
    muzzleMesh.scale.set(g.G15_muzzleWidth * 0.56, headR * 0.36, g.G16_muzzleProtrusion * 0.78);
    muzzleMesh.position.set(0, headR * 0.44, headR * 0.72 + g.G16_muzzleProtrusion * 0.34);
    muzzleMesh.castShadow = true;
    headPivot.add(muzzleMesh);

    const nostrilGeo = new THREE.SphereGeometry(0.022, 24, 18);
    for (let side = -1; side <= 1; side += 2) {
      const nostril = new THREE.Mesh(nostrilGeo, mats.gorillaDarkFur);
      nostril.position.set(
        side * g.G18_nostrilSpread * 0.5,
        headR * 0.52,
        headR * 0.74 + g.G16_muzzleProtrusion * 0.85
      );
      nostril.scale.set(1.0, 1.25, 0.7);
      headPivot.add(nostril);
    }

    const jawPivot = new THREE.Group();
    jawPivot.position.set(0, headR * 0.28, headR * 0.56);
    headPivot.add(jawPivot);
    const jawMesh = new THREE.Mesh(crestGeo, mats.gorillaSkin);
    jawMesh.scale.set(g.G15_muzzleWidth * 0.48, g.G17_jawDropHeight * 0.55, g.G16_muzzleProtrusion * 0.68);
    jawMesh.position.set(0, -g.G17_jawDropHeight * 0.15, g.G16_muzzleProtrusion * 0.32);
    jawPivot.add(jawMesh);

    // Eyes (G19_eyeSpacing, G20_eyeRadiusL, G21_eyeRadiusR)
    function buildEye(radius, xPos) {
      const eyeGrp = new THREE.Group();
      eyeGrp.position.set(xPos, headR * 0.72, headR * 0.78);
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 20), mats.gorillaEyeSclera);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.56, 24, 18), mats.gorillaEyePupil);
      pupil.position.set(0, 0, radius * 0.62);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.20, 16, 12), mats.gorillaEyeSclera);
      glint.position.set(radius * 0.22, radius * 0.24, radius * 0.98);
      eyeGrp.add(sclera, pupil, glint);
      return { eyeGrp, pupil };
    }
    const eyeL = buildEye(g.G20_eyeRadiusL, -g.G19_eyeSpacing * 0.5);
    const eyeR = buildEye(g.G21_eyeRadiusR, +g.G19_eyeSpacing * 0.5);
    headPivot.add(eyeL.eyeGrp, eyeR.eyeGrp);

    // Ears (G22_earRadiusL, G23_earRadiusR)
    function buildEar(earR, side) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(earR, 24, 18), mats.gorillaSkin);
      ear.scale.set(0.45, 1.05, 0.85);
      ear.position.set(side * (headR * 0.94), headR * 0.68, -headR * 0.04);
      ear.castShadow = true;
      return ear;
    }
    headPivot.add(buildEar(g.G22_earRadiusL, -1), buildEar(g.G23_earRadiusR, +1));

    // 3. Articulated Arms (G05, G06, G07, G25..G29)
    function buildArm(side, span, upperLen, foreLen) {
      const shoulderPivot = new THREE.Group();
      shoulderPivot.position.set(side * span, g.G01_torsoHeight * g.G07_shoulderHeightRatio, 0.02);
      shoulderPivot.rotation.z = side * 0.14;
      torsoGroup.add(shoulderPivot);

      const shoulderBall = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 18), mats.gorillaDarkFur);
      shoulderBall.castShadow = true;
      shoulderPivot.add(shoulderBall);

      const upperGeo = new THREE.CylinderGeometry(0.105, 0.092, upperLen, 26);
      const upperMesh = new THREE.Mesh(upperGeo, mats.gorillaDarkFur);
      upperMesh.position.y = -upperLen * 0.5;
      upperMesh.castShadow = true;
      shoulderPivot.add(upperMesh);

      const elbowPivot = new THREE.Group();
      elbowPivot.position.y = -upperLen;
      elbowPivot.rotation.x = -0.32;
      shoulderPivot.add(elbowPivot);

      const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.092, 24, 18), mats.gorillaDarkFur);
      elbowPivot.add(elbowBall);

      const foreGeo = new THREE.CylinderGeometry(0.095, 0.108, foreLen, 26);
      const foreMesh = new THREE.Mesh(foreGeo, mats.gorillaDarkFur);
      foreMesh.position.y = -foreLen * 0.5;
      foreMesh.castShadow = true;
      elbowPivot.add(foreMesh);

      const handScale = g.G29_knuckleHandScale;
      const handGeo = Utils.createRoundedBoxGeometry(handScale * 1.15, handScale * 0.85, handScale * 1.25, 0.032, 4);
      const handMesh = new THREE.Mesh(handGeo, mats.gorillaSkin);
      handMesh.position.set(0, -foreLen - handScale * 0.25, handScale * 0.15);
      handMesh.castShadow = true;
      elbowPivot.add(handMesh);

      return { shoulderPivot, elbowPivot, handMesh };
    }

    const armL = buildArm(-1, g.G05_shoulderSpanL, g.G25_upperArmLenL, g.G27_forearmLenL);
    const armR = buildArm(+1, g.G06_shoulderSpanR, g.G26_upperArmLenR, g.G28_forearmLenR);

    // 4. Articulated Legs & Feet (G30, G31, G32)
    function buildLeg(side, legLen) {
      const hipPivot = new THREE.Group();
      hipPivot.position.set(side * g.G09_pelvisWidth * 0.34, 0.04, 0);
      bodyPivot.add(hipPivot);

      const legGeo = new THREE.CylinderGeometry(0.112, 0.092, legLen, 26);
      const legMesh = new THREE.Mesh(legGeo, mats.gorillaDarkFur);
      legMesh.position.y = -legLen * 0.5;
      legMesh.castShadow = true;
      hipPivot.add(legMesh);

      const footGeo = Utils.createRoundedBoxGeometry(0.145, 0.085, g.G32_footLength, 0.028, 4);
      const footMesh = new THREE.Mesh(footGeo, mats.gorillaSkin);
      footMesh.position.set(0, -legLen - 0.03, g.G32_footLength * 0.22);
      footMesh.castShadow = true;
      hipPivot.add(footMesh);

      return { hipPivot, footMesh };
    }

    const legL = buildLeg(-1, g.G30_thighLenL);
    const legR = buildLeg(+1, g.G31_thighLenR);

    // 5. Accumulation #2: 3D Overhead Mood Aura (Hearts & Clouds)
    const auraGroup = new THREE.Group();
    const auraBaseY = hipBaseY + g.G01_torsoHeight + headR * 1.9 + g.G12_cranialCrestHeight;
    auraGroup.position.set(0, auraBaseY, 0);
    root.add(auraGroup);

    const heartGeo = createHeartExtrudeGeometry();
    const heartMeshes = [];
    const cloudMeshes = [];

    function addHeartAura() {
      if (heartMeshes.length >= 8) return heartMeshes.length;
      const m = new THREE.Mesh(heartGeo, mats.heartRuby);
      m.castShadow = true;
      m.scale.setScalar(0.01);
      m.userData.popT = 0;
      auraGroup.add(m);
      heartMeshes.push(m);
      return heartMeshes.length;
    }

    function addCloudAura() {
      if (cloudMeshes.length >= 8) return cloudMeshes.length;
      const c = createCloudGroup(mats.cloudPuff);
      c.scale.setScalar(0.01);
      c.userData.popT = 0;
      auraGroup.add(c);
      cloudMeshes.push(c);
      return cloudMeshes.length;
    }

    function clearAuras() {
      while (heartMeshes.length > 0) {
        auraGroup.remove(heartMeshes.pop());
      }
      while (cloudMeshes.length > 0) {
        auraGroup.remove(cloudMeshes.pop());
      }
    }

    // Physical effective shoulder clearance width derived directly from bred genes
    const effectiveShoulderWidth = g.G05_shoulderSpanL + g.G06_shoulderSpanR;

    const animState = {
      walkPhase: 0,
      squishAmount: 0,
      drumTimer: 0,
      munchTimer: 0,
      shrugTimer: 0,
      posture: 'STANDING' // 'STANDING' | 'WEDGED' | 'SEATED_RELAXED' | 'SEATED_TIGHT' | 'FLOOR_PLOP'
    };

    function updateAnimation(dt, time, moveSpeed, moodBalance) {
      // Orbit & pop-in animations for accumulated Hearts & Clouds
      for (let i = 0; i < heartMeshes.length; i++) {
        const hm = heartMeshes[i];
        hm.userData.popT = Math.min(1, hm.userData.popT + dt * 3.8);
        const s = 0.85 + Math.sin(hm.userData.popT * Math.PI * 0.8) * 0.25;
        hm.scale.setScalar(hm.userData.popT * s);
        const ang = time * 1.45 + (i / Math.max(1, heartMeshes.length)) * Math.PI * 2;
        const rad = 0.36 + Math.min(0.16, heartMeshes.length * 0.02);
        hm.position.set(
          Math.cos(ang) * rad,
          0.12 + Math.sin(time * 2.6 + i) * 0.055,
          Math.sin(ang) * rad
        );
        hm.rotation.y = -ang + Math.PI * 0.5;
      }

      for (let i = 0; i < cloudMeshes.length; i++) {
        const cm = cloudMeshes[i];
        cm.userData.popT = Math.min(1, cm.userData.popT + dt * 3.2);
        cm.scale.setScalar(cm.userData.popT * (0.95 + Math.sin(time * 3.2 + i) * 0.06));
        const ang = -time * 1.05 + (i / Math.max(1, cloudMeshes.length)) * Math.PI * 2;
        const rad = 0.44 + Math.min(0.16, cloudMeshes.length * 0.02);
        cm.position.set(
          Math.cos(ang) * rad,
          0.30 + Math.cos(time * 2.1 + i * 1.4) * 0.04,
          Math.sin(ang) * rad
        );
        cm.rotation.y = time * 0.6 + i;
      }

      // Expressive brow & jaw driven by accumulated mood
      const browMood = moodBalance >= 0 ? -0.07 : 0.14;
      browL.rotation.z = g.G14_browArchTilt + browMood;
      browR.rotation.z = -g.G14_browArchTilt - browMood;

      if (animState.drumTimer > 0) {
        animState.drumTimer = Math.max(0, animState.drumTimer - dt);
      }
      if (animState.munchTimer > 0) {
        animState.munchTimer = Math.max(0, animState.munchTimer - dt);
      }
      if (animState.shrugTimer > 0) {
        animState.shrugTimer = Math.max(0, animState.shrugTimer - dt);
      }

      // Squish spring decay
      animState.squishAmount = Utils.lerp(animState.squishAmount, animState.posture === 'WEDGED' ? 1.0 : 0.0, Math.min(1, dt * 10));
      const sq = animState.squishAmount;

      const breath = Math.sin(time * 2.4) * 0.018;

      if (animState.posture === 'SEATED_RELAXED' || animState.posture === 'SEATED_TIGHT') {
        const tight = animState.posture === 'SEATED_TIGHT';
        bodyPivot.position.y = Utils.lerp(bodyPivot.position.y, 0.34, Math.min(1, dt * 9));
        torsoGroup.rotation.x = Utils.lerp(torsoGroup.rotation.x, tight ? 0.08 : -0.10, Math.min(1, dt * 8));
        torsoGroup.scale.set(tight ? 0.90 : 1.02, 1.0 + breath, 1.0 + breath);

        legL.hipPivot.rotation.x = -1.32;
        legR.hipPivot.rotation.x = -1.32;
        legL.hipPivot.rotation.z = tight ? 0.04 : -0.16;
        legR.hipPivot.rotation.z = tight ? -0.04 : 0.16;

        if (animState.drumTimer > 0) {
          const d = Math.sin(time * 22);
          armL.shoulderPivot.rotation.x = -0.95 + d * 0.25;
          armR.shoulderPivot.rotation.x = -0.95 - d * 0.25;
          armL.elbowPivot.rotation.x = -1.15;
          armR.elbowPivot.rotation.x = -1.15;
          jawPivot.rotation.x = 0.18;
        } else if (animState.munchTimer > 0) {
          armR.shoulderPivot.rotation.x = -1.25;
          armR.elbowPivot.rotation.x = -1.30;
          armL.shoulderPivot.rotation.x = -0.45;
          armL.elbowPivot.rotation.x = -0.55;
          jawPivot.rotation.x = Math.abs(Math.sin(time * 14)) * 0.24;
        } else {
          armL.shoulderPivot.rotation.x = -0.55 + Math.sin(time * 1.7) * 0.05;
          armR.shoulderPivot.rotation.x = -0.55 + Math.cos(time * 1.7) * 0.05;
          armL.elbowPivot.rotation.x = -0.68;
          armR.elbowPivot.rotation.x = -0.68;
          jawPivot.rotation.x = moodBalance > 0 ? 0.08 : 0.02;
        }
        headPivot.rotation.y = Math.sin(time * 1.1) * (tight ? 0.12 : 0.28);
        contactShadow.scale.set(1.05, 1.05, 1.0);
      } else if (animState.posture === 'FLOOR_PLOP') {
        // Un-autocorrected Overload / Aisle-Stuck Comical Cross-Legged Floor Plop
        bodyPivot.position.y = Utils.lerp(bodyPivot.position.y, 0.16, Math.min(1, dt * 8));
        torsoGroup.rotation.x = Utils.lerp(torsoGroup.rotation.x, 0.16, Math.min(1, dt * 8));
        torsoGroup.scale.set(1.06, 0.94 + breath, 1.04);

        legL.hipPivot.rotation.x = -1.45;
        legR.hipPivot.rotation.x = -1.45;
        legL.hipPivot.rotation.z = -0.38;
        legR.hipPivot.rotation.z = 0.38;

        // Comical sheepish head-scratch & shrug
        const scratch = Math.sin(time * 7.5) * 0.16;
        armR.shoulderPivot.rotation.x = -1.85 + scratch;
        armR.elbowPivot.rotation.x = -1.45;
        armL.shoulderPivot.rotation.x = -0.5 + (animState.shrugTimer > 0 ? Math.sin(time * 14) * 0.3 : 0);
        armL.elbowPivot.rotation.x = -0.75;
        headPivot.rotation.z = Math.sin(time * 2.2) * 0.12;
        headPivot.rotation.y = Math.sin(time * 1.4) * 0.18;
        jawPivot.rotation.x = 0.10;
        contactShadow.scale.set(1.22, 1.18, 1.0);
      } else {
        // STANDING or WEDGED waddle
        if (moveSpeed > 0.05) {
          animState.walkPhase += dt * Math.min(14, 5 + moveSpeed * 2.6);
        }
        const stride = moveSpeed > 0.05 ? Math.sin(animState.walkPhase) : 0;
        const bob = moveSpeed > 0.05 ? Math.abs(Math.cos(animState.walkPhase)) * 0.055 : 0;

        bodyPivot.position.y = hipBaseY + bob - sq * 0.05;
        torsoGroup.rotation.x = g.G10_torsoForwardLean + stride * 0.04;
        torsoGroup.rotation.z = stride * 0.07 + (sq > 0.1 ? Math.sin(time * 18) * 0.08 * sq : 0);
        torsoGroup.scale.set(
          1.0 - sq * 0.26,
          1.0 + sq * 0.16 + breath,
          1.0 + sq * 0.14 + breath
        );

        legL.hipPivot.rotation.x = stride * 0.48 + (sq > 0.2 ? Math.sin(time * 16) * 0.25 * sq : 0);
        legR.hipPivot.rotation.x = -stride * 0.48 - (sq > 0.2 ? Math.sin(time * 16) * 0.25 * sq : 0);
        legL.hipPivot.rotation.z = 0;
        legR.hipPivot.rotation.z = 0;

        if (animState.drumTimer > 0) {
          const d = Math.sin(time * 22);
          armL.shoulderPivot.rotation.x = -0.95 + d * 0.26;
          armR.shoulderPivot.rotation.x = -0.95 - d * 0.26;
          armL.elbowPivot.rotation.x = -1.15;
          armR.elbowPivot.rotation.x = -1.15;
        } else if (sq > 0.25) {
          // Wedged comical paddle arms
          armL.shoulderPivot.rotation.x = -0.85 + Math.sin(time * 16) * 0.32;
          armR.shoulderPivot.rotation.x = -0.85 - Math.sin(time * 16) * 0.32;
          armL.elbowPivot.rotation.x = -0.85;
          armR.elbowPivot.rotation.x = -0.85;
        } else {
          armL.shoulderPivot.rotation.x = -stride * 0.42 - 0.12;
          armR.shoulderPivot.rotation.x = stride * 0.42 - 0.12;
          armL.elbowPivot.rotation.x = -0.34;
          armR.elbowPivot.rotation.x = -0.34;
        }
        headPivot.rotation.z = 0;
        headPivot.rotation.y = Math.sin(time * 1.6) * 0.10;
        jawPivot.rotation.x = sq > 0.3 ? 0.20 : 0.04;
        contactShadow.scale.set(1.0 - sq * 0.12, 1.0 + sq * 0.12, 1.0);
      }

      auraGroup.position.y = bodyPivot.position.y + g.G01_torsoHeight + headR * 1.75 + g.G12_cranialCrestHeight;
    }

    return {
      root,
      bodyPivot,
      torsoGroup,
      headPivot,
      genes: g,
      effectiveShoulderWidth,
      heartMeshes,
      cloudMeshes,
      animState,
      addHeartAura,
      addCloudAura,
      clearAuras,
      updateAnimation
    };
  }

  global.GorillaBuilder = {
    createGorillaActor
  };
})(typeof window !== 'undefined' ? window : globalThis);
