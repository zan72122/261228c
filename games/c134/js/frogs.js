// ============================================================================
// 5 Sculpted 3D Choir Frogs, Translucent Gummy Cheeks, Internal Star/Orb
// Accumulations, Beveled Stage Lily Pads, and 3D Projectile Emissions
// ============================================================================
(function () {
  'use strict';

  const {
    MECHANISM_CONFIG,
    PALETTE,
    FROG_PROFILES,
    oklchToHexInt
  } = window.GameConfig;

  // Build beveled 5-pointed 3D star geometry (for high-note star motes & dizzy crown)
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

  // Build beveled heart-notched 3D stage lily pad
  function createStageLilyPadGeometry(radius) {
    const shape = new THREE.Shape();
    const segs = 40;
    shape.moveTo(0.10, 0);
    for (let i = 0; i <= segs; i++) {
      const a = 0.19 + (i / segs) * (Math.PI * 2 - 0.38);
      const wave = 1 + 0.025 * Math.sin(a * 7);
      shape.lineTo(Math.cos(a) * radius * wave, Math.sin(a) * radius * wave);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.07,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.035,
      bevelSegments: 4,
      curveSegments: 32
    });
    geo.rotateX(Math.PI / 2);
    return geo;
  }

  // Build plump pear-shaped 3D frog torso using LatheGeometry (32 segments)
  function createFrogTorsoGeometry() {
    const pts = [
      new THREE.Vector2(0.0, 0.02),
      new THREE.Vector2(0.38, 0.03),
      new THREE.Vector2(0.54, 0.16),
      new THREE.Vector2(0.58, 0.36),
      new THREE.Vector2(0.53, 0.58),
      new THREE.Vector2(0.42, 0.78),
      new THREE.Vector2(0.28, 0.90),
      new THREE.Vector2(0.0, 0.94)
    ];
    return new THREE.LatheGeometry(pts, 32);
  }

  function createChoirFrogs(scene, textures, pond) {
    const frogsGroup = new THREE.Group();
    scene.add(frogsGroup);

    // Shared high-resolution sculpted geometries
    const padGeo = createStageLilyPadGeometry(1.06);
    const torsoGeo = createFrogTorsoGeometry();
    const bellyGeo = new THREE.SphereGeometry(0.43, 28, 22);
    bellyGeo.scale(0.92, 1.05, 0.58);

    const upperHeadGeo = new THREE.SphereGeometry(0.46, 32, 24);
    upperHeadGeo.scale(1.18, 0.76, 1.02);

    const lowerJawGeo = new THREE.SphereGeometry(0.41, 28, 20);
    lowerJawGeo.scale(1.12, 0.46, 0.98);

    const mouthInnerGeo = new THREE.SphereGeometry(0.33, 24, 18);
    mouthInnerGeo.scale(1.02, 0.36, 0.86);

    const eyeSocketGeo = new THREE.SphereGeometry(0.19, 26, 20);
    const eyeWhiteGeo = new THREE.SphereGeometry(0.165, 26, 20);
    const pupilGeo = new THREE.SphereGeometry(0.092, 24, 18);

    const cheekSphereGeo = new THREE.SphereGeometry(1.0, 32, 24);
    const shadowDiscGeo = new THREE.CircleGeometry(1.0, 32);
    shadowDiscGeo.rotateX(-Math.PI / 2);

    const limbThighGeo = new THREE.SphereGeometry(0.23, 24, 18);
    limbThighGeo.scale(0.82, 1.18, 1.25);
    const footGeo = new THREE.SphereGeometry(0.19, 24, 16);
    footGeo.scale(1.15, 0.42, 1.45);
    const armGeo = new THREE.CylinderGeometry(0.085, 0.095, 0.46, 24);

    // Bow-tie beveled wing geometry
    const bowShape = new THREE.Shape();
    bowShape.moveTo(0, 0.03);
    bowShape.lineTo(0.22, 0.13);
    bowShape.quadraticCurveTo(0.26, 0, 0.22, -0.13);
    bowShape.lineTo(0, -0.03);
    bowShape.lineTo(-0.22, -0.13);
    bowShape.quadraticCurveTo(-0.26, 0, -0.22, 0.13);
    bowShape.closePath();
    const bowGeo = new THREE.ExtrudeGeometry(bowShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.018,
      bevelSegments: 3
    });
    bowGeo.center();

    // Accumulation geometries: Type 1 (Beveled 3D Star Mote) & Type 2 (3D Sound Orb)
    const starMoteGeo = createBeveledStarGeometry(0.105, 0.048, 0.036);
    const soundOrbGeo = new THREE.SphereGeometry(0.155, 24, 18);
    const dizzyStarGeo = createBeveledStarGeometry(0.12, 0.055, 0.035);

    // Shared Stage Materials (all equipped with map, bumpMap, roughnessMap)
    const matStageLilyPad = new THREE.MeshStandardMaterial({
      map: textures.lilyPad.map,
      bumpMap: textures.lilyPad.bumpMap,
      bumpScale: 0.07,
      roughnessMap: textures.lilyPad.roughnessMap,
      color: PALETTE.lilyPadRich,
      roughness: 0.48,
      metalness: 0.04
    });
    matStageLilyPad.name = 'matStageLilyPad';

    const matFrogMouthInner = new THREE.MeshStandardMaterial({
      map: textures.frogSkin.map,
      bumpMap: textures.frogSkin.bumpMap,
      bumpScale: 0.02,
      roughnessMap: textures.frogSkin.roughnessMap,
      color: oklchToHexInt(0.56, 0.185, 22),
      roughness: 0.35,
      metalness: 0.02
    });
    matFrogMouthInner.name = 'matFrogMouthInner';

    const matFrogEyeWhite = new THREE.MeshStandardMaterial({
      map: textures.cheekGummy.map,
      bumpMap: textures.cheekGummy.bumpMap,
      bumpScale: 0.01,
      roughnessMap: textures.cheekGummy.roughnessMap,
      color: oklchToHexInt(0.95, 0.015, 95),
      roughness: 0.14,
      metalness: 0.02,
      envMapIntensity: 1.25
    });
    matFrogEyeWhite.name = 'matFrogEyeWhite';

    const matFrogEyePupil = new THREE.MeshStandardMaterial({
      map: textures.cheekGummy.map,
      bumpMap: textures.cheekGummy.bumpMap,
      bumpScale: 0.01,
      roughnessMap: textures.cheekGummy.roughnessMap,
      color: oklchToHexInt(0.18, 0.03, 255),
      roughness: 0.10,
      metalness: 0.08,
      envMapIntensity: 1.4
    });
    matFrogEyePupil.name = 'matFrogEyePupil';

    const matStarMote = new THREE.MeshStandardMaterial({
      map: textures.starCrystal.map,
      bumpMap: textures.starCrystal.bumpMap,
      bumpScale: 0.04,
      roughnessMap: textures.starCrystal.roughnessMap,
      color: PALETTE.starHigh,
      emissive: oklchToHexInt(0.80, 0.175, 86),
      emissiveIntensity: 0.92,
      roughness: 0.18,
      metalness: 0.25
    });
    matStarMote.name = 'matStarMote';

    const matSoundOrb = new THREE.MeshStandardMaterial({
      map: textures.soundOrb.map,
      bumpMap: textures.soundOrb.bumpMap,
      bumpScale: 0.05,
      roughnessMap: textures.soundOrb.roughnessMap,
      color: PALETTE.orbLow,
      emissive: oklchToHexInt(0.66, 0.195, 355),
      emissiveIntensity: 0.88,
      roughness: 0.16,
      metalness: 0.20
    });
    matSoundOrb.name = 'matSoundOrb';

    const matDizzyStar = new THREE.MeshStandardMaterial({
      map: textures.brass.map,
      bumpMap: textures.brass.bumpMap,
      bumpScale: 0.04,
      roughnessMap: textures.brass.roughnessMap,
      color: oklchToHexInt(0.86, 0.17, 85),
      emissive: oklchToHexInt(0.76, 0.16, 78),
      emissiveIntensity: 0.75,
      roughness: 0.22,
      metalness: 0.75
    });
    matDizzyStar.name = 'matDizzyStar';

    const frogs = [];
    const hitTargets = [];

    FROG_PROFILES.forEach(function (prof, idx) {
      const root = new THREE.Group();
      root.position.set(prof.anchorX, 0, prof.anchorZ);
      frogsGroup.add(root);

      // Lily Pad Water Contact AO Shadow
      const padWaterAO = new THREE.Mesh(shadowDiscGeo, pond.matContactShadow);
      padWaterAO.scale.set(1.26 * Math.sqrt(prof.scale), 1, 1.26 * Math.sqrt(prof.scale));
      padWaterAO.position.y = 0.012;
      root.add(padWaterAO);

      // Floating Stage Lily Pad Group (tilts & sinks with note weight & lateral collisions)
      const padPivot = new THREE.Group();
      padPivot.position.y = 0.06;
      root.add(padPivot);

      const padMesh = new THREE.Mesh(padGeo, matStageLilyPad);
      const padScale = 0.86 + prof.scale * 0.22;
      padMesh.scale.set(padScale, 1.0, padScale);
      padMesh.rotation.y = -Math.PI * 0.5 + (idx - 2) * 0.16;
      padMesh.castShadow = true;
      padMesh.receiveShadow = true;
      padPivot.add(padMesh);

      // Frog-to-LilyPad Contact AO Shadow
      const frogPadAO = new THREE.Mesh(shadowDiscGeo, pond.matContactShadow);
      frogPadAO.scale.set(0.68 * prof.scale, 1, 0.68 * prof.scale);
      frogPadAO.position.y = 0.018;
      padPivot.add(frogPadAO);

      // Frog Body Actor Group (flips upside-down around center when overloaded/tumbled!)
      const actorPivot = new THREE.Group();
      actorPivot.position.y = 0.02;
      actorPivot.scale.setScalar(prof.scale);
      padPivot.add(actorPivot);

      const flipContainer = new THREE.Group();
      flipContainer.position.y = 0.55;
      actorPivot.add(flipContainer);

      const bodyOffset = new THREE.Group();
      bodyOffset.position.y = -0.55;
      flipContainer.add(bodyOffset);

      // Per-frog OKLCH materials (with procedural map/bumpMap/roughnessMap)
      const matSkin = new THREE.MeshStandardMaterial({
        map: textures.frogSkin.map,
        bumpMap: textures.frogSkin.bumpMap,
        bumpScale: 0.038,
        roughnessMap: textures.frogSkin.roughnessMap,
        color: oklchToHexInt(prof.skinOklch[0], prof.skinOklch[1], prof.skinOklch[2]),
        roughness: 0.34,
        metalness: 0.03,
        envMapIntensity: 1.15
      });
      matSkin.name = 'matFrogSkin';

      const matBelly = new THREE.MeshStandardMaterial({
        map: textures.frogSkin.map,
        bumpMap: textures.frogSkin.bumpMap,
        bumpScale: 0.022,
        roughnessMap: textures.frogSkin.roughnessMap,
        color: oklchToHexInt(prof.bellyOklch[0], prof.bellyOklch[1], prof.bellyOklch[2]),
        roughness: 0.42,
        metalness: 0.02
      });
      matBelly.name = 'matFrogBelly';

      const matRibbon = new THREE.MeshStandardMaterial({
        map: textures.fabric.map,
        bumpMap: textures.fabric.bumpMap,
        bumpScale: 0.045,
        roughnessMap: textures.fabric.roughnessMap,
        color: oklchToHexInt(prof.ribbonOklch[0], prof.ribbonOklch[1], prof.ribbonOklch[2]),
        roughness: 0.78,
        metalness: 0.02
      });
      matRibbon.name = 'matFrogRibbon';

      const matCheek = new THREE.MeshPhysicalMaterial({
        map: textures.cheekGummy.map,
        bumpMap: textures.cheekGummy.bumpMap,
        bumpScale: 0.02,
        roughnessMap: textures.cheekGummy.roughnessMap,
        color: oklchToHexInt(prof.cheekOklch[0], prof.cheekOklch[1], prof.cheekOklch[2]),
        emissive: oklchToHexInt(prof.cheekOklch[0] * 0.75, prof.cheekOklch[1], prof.cheekOklch[2]),
        emissiveIntensity: 0.14,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
        roughness: 0.14,
        metalness: 0.04,
        clearcoat: 0.92,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.45
      });
      matCheek.name = 'matCheekTranslucent';

      // Torso & Belly
      const torsoMesh = new THREE.Mesh(torsoGeo, matSkin);
      torsoMesh.castShadow = true;
      torsoMesh.receiveShadow = true;
      bodyOffset.add(torsoMesh);

      const bellyMesh = new THREE.Mesh(bellyGeo, matBelly);
      bellyMesh.position.set(0, 0.42, 0.24);
      bellyMesh.castShadow = true;
      bodyOffset.add(bellyMesh);

      // Cute Woven Choir Bow-Tie
      const bowMesh = new THREE.Mesh(bowGeo, matRibbon);
      bowMesh.position.set(0, 0.73, 0.40);
      bowMesh.rotation.x = -0.15;
      bowMesh.castShadow = true;
      bodyOffset.add(bowMesh);

      // Hind Legs & Front Arms
      [-1, 1].forEach(function (side) {
        const thigh = new THREE.Mesh(limbThighGeo, matSkin);
        thigh.position.set(side * 0.47, 0.24, -0.02);
        thigh.rotation.z = -side * 0.25;
        thigh.castShadow = true;
        bodyOffset.add(thigh);

        const foot = new THREE.Mesh(footGeo, matSkin);
        foot.position.set(side * 0.52, 0.07, 0.22);
        foot.rotation.y = side * 0.28;
        foot.castShadow = true;
        bodyOffset.add(foot);

        const arm = new THREE.Mesh(armGeo, matSkin);
        arm.position.set(side * 0.34, 0.36, 0.30);
        arm.rotation.z = side * 0.24;
        arm.rotation.x = 0.25;
        arm.castShadow = true;
        bodyOffset.add(arm);
      });

      // Head Group
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.92, 0.06);
      bodyOffset.add(headGroup);

      const upperHead = new THREE.Mesh(upperHeadGeo, matSkin);
      upperHead.position.set(0, 0.14, 0.02);
      upperHead.castShadow = true;
      upperHead.receiveShadow = true;
      headGroup.add(upperHead);

      const mouthInner = new THREE.Mesh(mouthInnerGeo, matFrogMouthInner);
      mouthInner.position.set(0, 0.02, 0.14);
      headGroup.add(mouthInner);

      // Articulated Lower Jaw Pivot
      const jawPivot = new THREE.Group();
      jawPivot.position.set(0, 0.03, -0.12);
      headGroup.add(jawPivot);

      const lowerJaw = new THREE.Mesh(lowerJawGeo, matBelly);
      lowerJaw.position.set(0, -0.04, 0.18);
      lowerJaw.castShadow = true;
      jawPivot.add(lowerJaw);

      // Big Expressive Frog Eyes on Top of Head
      const eyeGroups = [];
      [-1, 1].forEach(function (side) {
        const eg = new THREE.Group();
        eg.position.set(side * 0.26, 0.36, 0.12);
        headGroup.add(eg);

        const lid = new THREE.Mesh(eyeSocketGeo, matSkin);
        lid.position.set(0, 0, -0.03);
        lid.castShadow = true;
        eg.add(lid);

        const white = new THREE.Mesh(eyeWhiteGeo, matFrogEyeWhite);
        white.position.set(0, 0.01, 0.04);
        eg.add(white);

        const pupil = new THREE.Mesh(pupilGeo, matFrogEyePupil);
        pupil.position.set(0, 0.01, 0.145);
        pupil.scale.set(1, 1, 0.55);
        eg.add(pupil);

        eyeGroups.push({ group: eg, pupil: pupil });
      });

      // Left & Right Translucent Gummy Cheek Groups (World-scaled via Mechanism Simulation!)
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

      // Pre-create internal 3D Star Motes or Sound Orbs inside Left & Right cheeks (renderOrder 5 < 10)
      const isStarType = prof.accumulationType === 'STAR_MOTE';
      const innerNoteGeo = isStarType ? starMoteGeo : soundOrbGeo;
      const innerNoteMat = isStarType ? matStarMote : matSoundOrb;
      const innerLeftNotes = [];
      const innerRightNotes = [];

      for (let n = 0; n < MECHANISM_CONFIG.MAX_VISIBLE_INNER_NOTES; n++) {
        // Golden-angle spherical packing inside unit cheek sphere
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

      // Orbiting 3D Dizzy Star Crown (visible ONLY in STATE_OVERLOAD_TUMBLE!)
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

      // Invisible generous raycast hitbox sphere covering frog + cheeks for effortless 5yo tap & drag
      const hitGeo = new THREE.SphereGeometry(0.95, 16, 12);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.set(0, 0.72, 0.05);
      hitMesh.userData.frogId = idx;
      actorPivot.add(hitMesh);
      hitTargets.push(hitMesh);
      // Also allow raycasting directly on inflated cheeks and lily pad!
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
        status: 'SINGING', // 'SINGING' | 'CLOSED_STORING' | 'RUSHING' | 'TUMBLED_DIZZY'
        stage: 0,          // 0: singing, 1: puff, 2: body-exceeding balloon, 3: neighbor-shoving, 4: rush/uncork
        mouthClosed: false,
        canCloseMouth: true,
        storedNotes: [],   // Queue of exact MIDI pitches captured while mouth closed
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
          // High-note stars shoot gracefully or rocket rapidly into the twilight sky!
          const spread = overloadChaos ? 4.2 : (isRush ? 2.4 : 0.8);
          p.vx = (Math.random() - 0.5) * spread;
          p.vy = isRush ? (4.8 + Math.random() * 2.6) : (1.8 + Math.random() * 0.7);
          p.vz = (Math.random() - 0.35) * spread;
          p.maxAge = isRush ? 1.45 : 1.15;
          p.mesh.scale.setScalar(isRush ? 1.45 : 0.95);
        } else {
          // Low-note large sound orbs arc out like cannonballs and bounce/ripple across the pond!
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

        // Apply world position from Mechanism Simulation solver
        f.root.position.set(f.posX, 0, f.posZ);

        // Lily pad sink (from stored note load) + bob + lateral shove tilt
        const bob = Math.sin(time * 2.0 + i * 1.1) * 0.022;
        const targetSink = -Math.min(0.25, f.storedNotes.length * 0.011);
        f.padSinkY += (targetSink - f.padSinkY) * Math.min(1, dt * 8);
        f.padPivot.position.y = 0.06 + f.padSinkY + bob;
        f.padPivot.rotation.z += (f.padTiltZ - f.padPivot.rotation.z) * Math.min(1, dt * 10);
        f.padPivot.rotation.x += (f.padTiltX - f.padPivot.rotation.x) * Math.min(1, dt * 10);
        f.padTiltZ *= Math.pow(0.08, dt);
        f.padTiltX *= Math.pow(0.08, dt);

        // Flip upside-down smoothly when in STATE_OVERLOAD_TUMBLE
        f.flipTarget = f.status === 'TUMBLED_DIZZY' ? Math.PI : 0;
        f.flipAngle += (f.flipTarget - f.flipAngle) * Math.min(1, dt * 11);
        f.flipContainer.rotation.z = f.flipAngle;
        f.dizzyCrown.visible = f.status === 'TUMBLED_DIZZY';
        if (f.dizzyCrown.visible) {
          f.dizzyCrown.rotation.y = time * 4.2;
          f.dizzyCrown.position.y = 1.18 * sc + Math.sin(time * 5.0) * 0.06;
        }

        // Breathing & comical straining animation
        f.singPulse = Math.max(0, f.singPulse - dt * 3.5);
        let breathX = 1.0 + Math.sin(time * 3.0 + i) * 0.022 + f.singPulse * 0.05;
        let breathY = 1.0 - Math.sin(time * 3.0 + i) * 0.020 + f.singPulse * 0.04;
        if (f.mouthClosed && f.status !== 'TUMBLED_DIZZY') {
          const strain = Math.min(1, (f.cheekRadius - f.baseCheekRadius) / 1.1);
          const tremble = Math.sin(time * (16 + strain * 18)) * 0.018 * strain;
          breathX += strain * 0.06 + tremble;
          breathY -= strain * 0.04 - tremble;
        }
        f.actorPivot.scale.set(sc * breathX, sc * breathY, sc * breathX);

        // Jaw articulation: tight shut ("むぎゅっ") vs chattering rush vs singing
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

        // Expressive eyes (widen comically as cheeks inflate; cross-eyed spin when dizzy!)
        const fullness = Math.max(0, (f.cheekRadius - f.baseCheekRadius) / (MECHANISM_CONFIG.MAX_CHEEK_RADIUS - f.baseCheekRadius));
        const eyeScale = 1.0 + fullness * 0.34 + f.shoveIntensity * 0.16;
        for (let e = 0; e < f.eyeGroups.length; e++) {
          const eg = f.eyeGroups[e];
          eg.group.scale.setScalar(eyeScale);
          if (f.status === 'TUMBLED_DIZZY') {
            const sp = time * 8 * (e === 0 ? 1 : -1);
            eg.pupil.position.set(Math.cos(sp) * 0.045, Math.sin(sp) * 0.045, 0.145);
          } else if (f.mouthClosed) {
            // Cross eyes inward comically as pressure builds!
            eg.pupil.position.set((e === 0 ? 1 : -1) * fullness * 0.042, 0.01, 0.145);
          } else {
            eg.pupil.position.set(0, 0.01, 0.145);
          }
        }

        // Translucent Gummy Cheeks size & contact-squash from Mechanism Simulation!
        const localR = f.cheekRadius / sc;
        const cheekOffset = 0.34 + localR * 0.72;
        f.cheekLeftGroup.position.set(-cheekOffset, 0.04 + localR * 0.12, 0.08);
        f.cheekRightGroup.position.set(cheekOffset, 0.04 + localR * 0.12, 0.08);

        // Elastic squash when pressing against neighbor cheek ("むぎゅーっ")
        const sqL = Math.min(0.32, f.cheekSquashL);
        const sqR = Math.min(0.32, f.cheekSquashR);
        f.cheekLeftMesh.scale.set(localR * (1 - sqL), localR * (1 + sqL * 0.55), localR * (1 + sqL * 0.45));
        f.cheekRightMesh.scale.set(localR * (1 - sqR), localR * (1 + sqR * 0.55), localR * (1 + sqR * 0.45));

        // Glow brighter as notes pack in
        f.matCheek.emissiveIntensity = 0.12 + fullness * 0.58;
        f.matCheek.opacity = 0.44 + Math.min(0.22, fullness * 0.22);

        // Render physical accumulated 3D Star Motes / Sound Orbs INSIDE the translucent cheeks!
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

        // Expand hitbox generously with cheek inflation so bloated cheeks are effortless to tap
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
          p.vy -= 1.2 * dt; // Gentle float-arc into night sky
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          p.mesh.rotation.z += dt * 7.5;
          p.mesh.rotation.y += dt * 5.0;
        } else {
          // Bass sound orbs fall with gravity and bounce off the pond surface spawning 3D water ripples!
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
