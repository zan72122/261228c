/* ============================================================================
 * entities.js
 * True-3D Mesh Builders & Entity Controllers for:
 *   - SkaterCourier (roller-skating courier + backpack parcel stack + dizzy stars)
 *   - 6 DeliveryHouses (porch welcome mats, waving residents, Accumulation 1:
 *     stacked open EmptyBoxes)
 *   - Street Hazards (6 PopSigns, 4 FriendlyDogs, 8 WaterPuddles, 4 StreetVans,
 *     5 PatrolDrones, 2 ParcelRefillStands)
 *   - Stage 3 ClosingStreetWallUnits (16 articulated street-side buildings/hedges/
 *     awnings/vans that lean & slide inward narrowing the street!)
 *   - Accumulation 2: Persistent DroppedParcels remaining on the road & deflecting
 *     dogs and vans
 *   - End-of-route TownPlaza (festival windmills, recovery handcart, wooden gate)
 * ============================================================================ */
(function (global) {
  'use strict';

  function createContactShadow(contactMat, rx, rz) {
    const geom = new THREE.PlaneGeometry(rx * 2, rz * 2);
    geom.rotateX(-Math.PI * 0.5);
    const mesh = new THREE.Mesh(geom, contactMat);
    mesh.position.y = 0.018;
    mesh.renderOrder = 1;
    return mesh;
  }

  // 1. Hero Roller-Skating Courier
  function createSkaterCourier(mats, contactMat) {
    const G = global.SkateGeometries;
    const root = new THREE.Group();
    root.name = 'SkaterCourier';

    const shadow = createContactShadow(contactMat, 0.95, 1.05);
    root.add(shadow);

    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    // Helper to build one detailed 4-wheeled roller skate
    const wheelGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.08, 24);
    wheelGeo.rotateZ(Math.PI * 0.5);
    const wheels = [];

    function buildSkateLeg(sideSign) {
      const hip = new THREE.Group();
      hip.position.set(sideSign * 0.24, 0.86, 0);

      const legMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.095, 0.52, 24),
        mats.mat_fabric_uniform
      );
      legMesh.position.y = -0.26;
      legMesh.castShadow = true;
      hip.add(legMesh);

      // Skate boot (rounded box + lathe cuff)
      const boot = new THREE.Group();
      boot.position.set(0, -0.58, 0.05);

      const bootUpper = new THREE.Mesh(
        G.createRoundedBoxGeometry(0.24, 0.22, 0.44, 0.07, 3),
        mats.mat_wall_cream_stone
      );
      bootUpper.position.y = 0.08;
      bootUpper.castShadow = true;
      boot.add(bootUpper);

      const plate = new THREE.Mesh(
        G.createRoundedBoxGeometry(0.22, 0.06, 0.46, 0.02, 2),
        mats.mat_metal_crimson
      );
      plate.position.y = -0.04;
      boot.add(plate);

      // 4 spinning roller wheels
      const offsets = [
        [-0.13, -0.11, 0.14],
        [0.13, -0.11, 0.14],
        [-0.13, -0.11, -0.14],
        [0.13, -0.11, -0.14]
      ];
      offsets.forEach(function (o) {
        const w = new THREE.Mesh(wheelGeo, mats.mat_rubber_wheel);
        w.position.set(o[0], o[1], o[2]);
        w.castShadow = true;
        boot.add(w);
        wheels.push(w);
      });

      hip.add(boot);
      return hip;
    }

    const leftLeg = buildSkateLeg(-1);
    const rightLeg = buildSkateLeg(1);
    bodyPivot.add(leftLeg, rightLeg);

    // Upper body group (ducks/crouches smoothly!)
    const torsoGroup = new THREE.Group();
    torsoGroup.position.y = 0.88;
    bodyPivot.add(torsoGroup);

    const torsoMesh = new THREE.Mesh(
      G.createLatheFromPairs([
        [0.01, 0.0],
        [0.34, 0.04],
        [0.38, 0.28],
        [0.36, 0.62],
        [0.24, 0.76],
        [0.01, 0.78]
      ], 28),
      mats.mat_fabric_uniform
    );
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    torsoGroup.add(torsoMesh);

    // Arms
    function buildArm(sideSign) {
      const shoulder = new THREE.Group();
      shoulder.position.set(sideSign * 0.40, 0.62, 0);
      const upper = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.085, 0.46, 24),
        mats.mat_fabric_uniform
      );
      upper.position.y = -0.20;
      upper.castShadow = true;
      shoulder.add(upper);

      const hand = new THREE.Mesh(
        new THREE.SphereGeometry(0.105, 24, 24),
        mats.mat_skin_character
      );
      hand.position.y = -0.45;
      hand.castShadow = true;
      shoulder.add(hand);
      return shoulder;
    }

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    torsoGroup.add(leftArm, rightArm);

    // Head & sunny skater helmet
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.98, 0.04);
    torsoGroup.add(headGroup);

    const headMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 28, 24),
      mats.mat_skin_character
    );
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    // Expressive glossy eyes (facing +Z forward direction; camera is behind, plus turns show face!)
    const eyeGeo = new THREE.SphereGeometry(0.045, 24, 24);
    const eyeL = new THREE.Mesh(eyeGeo, mats.mat_rubber_wheel);
    eyeL.position.set(-0.10, 0.03, 0.25);
    const eyeR = new THREE.Mesh(eyeGeo, mats.mat_rubber_wheel);
    eyeR.position.set(0.10, 0.03, 0.25);
    headGroup.add(eyeL, eyeR);

    const helmet = new THREE.Mesh(
      G.createLatheFromPairs([
        [0.31, 0.02],
        [0.325, 0.12],
        [0.28, 0.26],
        [0.14, 0.34],
        [0.001, 0.36]
      ], 28),
      mats.mat_fabric_cap
    );
    helmet.position.y = 0.02;
    helmet.castShadow = true;
    headGroup.add(helmet);

    // Backpack Parcel Rack (holds up to 6 visible 3D parcels!)
    const rackGroup = new THREE.Group();
    rackGroup.position.set(0, 0.24, -0.34);
    torsoGroup.add(rackGroup);

    const rackFrame = new THREE.Mesh(
      G.createRoundedBoxGeometry(0.68, 0.10, 0.56, 0.03, 2),
      mats.mat_wood_warm
    );
    rackFrame.castShadow = true;
    rackGroup.add(rackFrame);

    const rackBack = new THREE.Mesh(
      G.createRoundedBoxGeometry(0.64, 0.72, 0.08, 0.03, 2),
      mats.mat_wood_dark
    );
    rackBack.position.set(0, 0.36, 0.24);
    rackBack.castShadow = true;
    rackGroup.add(rackBack);

    const parcelStackGroup = new THREE.Group();
    parcelStackGroup.position.set(0, 0.06, -0.02);
    rackGroup.add(parcelStackGroup);

    // Comical dizzy stars halo (visible only in STATE_OVERLOAD_CART_TUMBLE)
    const dizzyRing = new THREE.Group();
    dizzyRing.position.set(0, 1.55, 0);
    dizzyRing.visible = false;
    torsoGroup.add(dizzyRing);
    for (let s = 0; s < 3; s++) {
      const ang = (s * Math.PI * 2) / 3;
      const star = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.14, 1),
        mats.mat_accent_gold
      );
      star.scale.set(1.2, 1.2, 0.5);
      star.position.set(Math.cos(ang) * 0.48, 0, Math.sin(ang) * 0.48);
      dizzyRing.add(star);
    }

    const carriedMeshes = [];

    function rebuildRackParcels(parcelTypes) {
      while (parcelStackGroup.children.length > 0) {
        parcelStackGroup.remove(parcelStackGroup.children[0]);
      }
      carriedMeshes.length = 0;
      let curY = 0;
      for (let i = 0; i < parcelTypes.length; i++) {
        const pType = parcelTypes[i];
        const m = G.createClosedParcelMesh(pType, mats);
        m.scale.set(0.86, 0.86, 0.86);
        m.position.set(((i % 2) - 0.5) * 0.05, curY, 0);
        m.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.08;
        parcelStackGroup.add(m);
        carriedMeshes.push(m);
        curY += pType === 'LONG_TUBE' ? 0.34 : 0.36;
      }
    }

    return {
      root: root,
      bodyPivot: bodyPivot,
      torsoGroup: torsoGroup,
      headGroup: headGroup,
      leftLeg: leftLeg,
      rightLeg: rightLeg,
      leftArm: leftArm,
      rightArm: rightArm,
      wheels: wheels,
      shadow: shadow,
      dizzyRing: dizzyRing,
      parcelStackGroup: parcelStackGroup,
      rebuildRackParcels: rebuildRackParcels
    };
  }

  // 2. Delivery Houses (6 houses across 3 stages & 3 street corridors)
  const HOUSE_LAYOUTS = [
    { id: 0, z: 26,  houseX: -9.6, porchX: -4.7, side: -1, stage: 1, branch: 'LEFT_DOG_ALLEY',     parcelTheme: 'ROUND_HATBOX',  roofMat: 'mat_roof_coral', wallMat: 'mat_wall_cream_stone' },
    { id: 1, z: 46,  houseX:  4.2, porchX:  1.0, side:  1, stage: 1, branch: 'CENTER_VAN_AVE',     parcelTheme: 'SQUARE_CARTON', roofMat: 'mat_roof_slate', wallMat: 'mat_wall_terracotta' },
    { id: 2, z: 90,  houseX: -9.8, porchX: -4.8, side: -1, stage: 2, branch: 'LEFT_DOG_ALLEY',     parcelTheme: 'ROUND_HATBOX',  roofMat: 'mat_roof_slate', wallMat: 'mat_wall_terracotta' },
    { id: 3, z: 120, houseX: -3.8, porchX: -0.6, side: -1, stage: 2, branch: 'CENTER_VAN_AVE',     parcelTheme: 'SQUARE_CARTON', roofMat: 'mat_roof_coral', wallMat: 'mat_wall_cream_stone' },
    { id: 4, z: 184, houseX: -8.6, porchX: -3.3, side: -1, stage: 3, branch: 'LEFT_DOG_ALLEY',     parcelTheme: 'ROUND_HATBOX',  roofMat: 'mat_roof_coral', wallMat: 'mat_wall_cream_stone' },
    { id: 5, z: 224, houseX:  8.6, porchX:  3.2, side:  1, stage: 3, branch: 'RIGHT_DRONE_ARCADE', parcelTheme: 'LONG_TUBE',     roofMat: 'mat_roof_slate', wallMat: 'mat_wall_terracotta' }
  ];

  function createDeliveryHouses(scene, mats, contactMat) {
    const G = global.SkateGeometries;
    const houses = [];

    const houseBodyGeo = G.createBeveledHouseBodyGeometry(4.6, 3.4, 1.7, 4.4, 0.14);
    const houseRoofGeo = G.createBeveledRoofGeometry(5.2, 1.85, 0.28, 4.9, 0.09);
    const doorGeo = G.createRoundedBoxGeometry(1.05, 1.95, 0.18, 0.06, 3);
    const winGeo = G.createRoundedBoxGeometry(0.92, 0.92, 0.16, 0.05, 3);
    const stepGeo = G.createRoundedBoxGeometry(2.2, 0.24, 1.6, 0.06, 2);

    HOUSE_LAYOUTS.forEach(function (cfg) {
      const group = new THREE.Group();
      group.position.set(cfg.houseX, 0, cfg.z);
      // Face toward street centerline
      const faceYaw = cfg.side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      group.rotation.y = faceYaw;
      scene.add(group);

      const shadow = createContactShadow(contactMat, 3.2, 3.0);
      group.add(shadow);

      const body = new THREE.Mesh(houseBodyGeo, mats[cfg.wallMat]);
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const roof = new THREE.Mesh(houseRoofGeo, mats[cfg.roofMat]);
      roof.position.y = 3.32;
      roof.castShadow = true;
      group.add(roof);

      // Chimney
      const chimney = new THREE.Mesh(
        G.createRoundedBoxGeometry(0.62, 1.35, 0.62, 0.06, 2),
        mats.mat_wall_terracotta
      );
      chimney.position.set(1.1, 4.5, -0.8);
      chimney.castShadow = true;
      group.add(chimney);

      // Door & Windows facing street (+Z in local group space)
      const door = new THREE.Mesh(doorGeo, mats.mat_wood_warm);
      door.position.set(0, 1.1, 2.22);
      door.castShadow = true;
      group.add(door);

      const winL = new THREE.Mesh(winGeo, mats.mat_glass_window);
      winL.position.set(-1.35, 1.95, 2.22);
      const winR = new THREE.Mesh(winGeo, mats.mat_glass_window);
      winR.position.set(1.35, 1.95, 2.22);
      group.add(winL, winR);

      // Porch step where Accumulated Empty Boxes pile up!
      const porchStep = new THREE.Mesh(stepGeo, mats.mat_wall_cream_stone);
      porchStep.position.set(0, 0.12, 2.95);
      porchStep.receiveShadow = true;
      porchStep.castShadow = true;
      group.add(porchStep);

      const emptyBoxStackAnchor = new THREE.Group();
      emptyBoxStackAnchor.position.set(0.55, 0.24, 2.95);
      group.add(emptyBoxStackAnchor);

      // Bouncing Red Mailbox beside porch
      const mailboxPivot = new THREE.Group();
      mailboxPivot.position.set(-1.35, 0, 3.15);
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.07, 1.05, 24),
        mats.mat_wood_dark
      );
      post.position.y = 0.52;
      post.castShadow = true;
      mailboxPivot.add(post);

      const boxHead = new THREE.Mesh(
        G.createRoundedBoxGeometry(0.42, 0.34, 0.56, 0.12, 3),
        mats.mat_metal_crimson
      );
      boxHead.position.y = 1.12;
      boxHead.castShadow = true;
      mailboxPivot.add(boxHead);
      group.add(mailboxPivot);

      // Cheerful waving resident figure (pops out of doorway on delivery!)
      const resident = new THREE.Group();
      resident.position.set(-0.42, 0.24, 2.55);
      resident.scale.set(0.01, 0.01, 0.01);
      resident.visible = false;
      const resBody = new THREE.Mesh(
        G.createLatheFromPairs([[0.01, 0], [0.26, 0.05], [0.22, 0.72], [0.01, 0.76]], 24),
        mats.mat_fabric_cap
      );
      resBody.castShadow = true;
      const resHead = new THREE.Mesh(
        new THREE.SphereGeometry(0.21, 24, 24),
        mats.mat_skin_character
      );
      resHead.position.y = 0.94;
      resHead.castShadow = true;
      const resArm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.05, 0.42, 24),
        mats.mat_skin_character
      );
      resArm.position.set(0.26, 0.68, 0);
      resArm.rotation.z = -0.75;
      resident.add(resBody, resHead, resArm);
      group.add(resident);

      // Street-level glowing welcome delivery zone ring (pictorial target!)
      const zoneGroup = new THREE.Group();
      zoneGroup.position.set(cfg.porchX, 0.025, cfg.z);
      scene.add(zoneGroup);

      const matRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.55, 0.09, 16, 36),
        mats.mat_accent_gold
      );
      matRing.rotation.x = Math.PI * 0.5;
      zoneGroup.add(matRing);

      const matPad = new THREE.Mesh(
        new THREE.CylinderGeometry(1.38, 1.42, 0.04, 32),
        mats.mat_fabric_awning
      );
      zoneGroup.add(matPad);

      const houseObj = {
        id: cfg.id,
        cfg: cfg,
        group: group,
        porchX: cfg.porchX,
        z: cfg.z,
        zoneGroup: zoneGroup,
        matRing: matRing,
        mailboxPivot: mailboxPivot,
        resident: resident,
        emptyBoxStackAnchor: emptyBoxStackAnchor,
        deliveryCount: 0,
        deliveredThisLap: false,
        mailboxState: 'WAITING_BOUNCE',
        animPhase: cfg.id * 1.1,
        addAccumulatedEmptyBox: function (variantIdx) {
          const idx = houseObj.deliveryCount;
          const emptyBox = G.createOpenEmptyBoxMesh(mats, variantIdx + idx);
          const col = idx >= 6 ? (idx % 2) * 0.62 - 0.31 : 0;
          const stackLevel = idx >= 6 ? Math.floor((idx - 6) / 2) : idx;
          emptyBox.position.set(
            col + Math.sin(idx * 2.1) * 0.06,
            stackLevel * 0.40,
            Math.cos(idx * 1.7) * 0.05
          );
          emptyBox.rotation.y = (idx * 0.42) % (Math.PI * 2);
          emptyBoxStackAnchor.add(emptyBox);

          // Grounded AO shadow on first box
          if (idx === 0) {
            const boxAO = createContactShadow(contactMat, 0.55, 0.52);
            boxAO.position.y = 0.01;
            emptyBoxStackAnchor.add(boxAO);
          }
          houseObj.deliveryCount++;
          houseObj.mailboxState = 'HAPPY_BOUNCE';
          houseObj.resident.visible = true;
        }
      };

      houses.push(houseObj);
    });

    return houses;
  }

  // 3. Street Hazards, Stage 3 Closing Street Units & Town Plaza
  function createStreetWorldEntities(scene, mats, contactMat) {
    const G = global.SkateGeometries;

    // Main street asphalt ribbon + cobble borders
    const roadGroup = new THREE.Group();
    scene.add(roadGroup);

    const roadMesh = new THREE.Mesh(
      G.createRoundedBoxGeometry(16.4, 0.16, 330, 0.04, 2),
      mats.mat_road_asphalt
    );
    roadMesh.position.set(0, -0.06, 132);
    roadMesh.receiveShadow = true;
    roadGroup.add(roadMesh);

    // Boulevard branch divider islands (guiding visual choice of 3 corridors!)
    const islandGeo = G.createRoundedBoxGeometry(0.65, 0.24, 34, 0.10, 3);
    [-2.35, 2.35].forEach(function (ix) {
      const isl1 = new THREE.Mesh(islandGeo, mats.mat_wall_cream_stone);
      isl1.position.set(ix, 0.08, 86);
      isl1.castShadow = true;
      isl1.receiveShadow = true;
      const isl2 = new THREE.Mesh(islandGeo, mats.mat_wall_cream_stone);
      isl2.position.set(ix, 0.08, 136);
      isl2.castShadow = true;
      isl2.receiveShadow = true;
      roadGroup.add(isl1, isl2);
    });

    // Instanced Roadside Streetlamps (28 lamps) & Bushes (36 hedges)
    const lampPostGeo = G.createLampPostGeometry(3.8);
    const lampBulbGeo = new THREE.SphereGeometry(0.24, 24, 24);
    lampBulbGeo.translate(0, 3.92, 0);
    const lampCount = 28;
    const lampPostIM = new THREE.InstancedMesh(lampPostGeo, mats.mat_metal_drone, lampCount);
    const lampBulbIM = new THREE.InstancedMesh(lampBulbGeo, mats.mat_accent_gold, lampCount);
    lampPostIM.castShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < lampCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const lz = -8 + Math.floor(i / 2) * 20;
      dummy.position.set(side * 8.5, 0, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampPostIM.setMatrixAt(i, dummy.matrix);
      lampBulbIM.setMatrixAt(i, dummy.matrix);
      const ao = createContactShadow(contactMat, 0.55, 0.55);
      ao.position.set(side * 8.5, 0.018, lz);
      roadGroup.add(ao);
    }
    roadGroup.add(lampPostIM, lampBulbIM);

    const hedgeGeo = new THREE.SphereGeometry(0.85, 24, 24);
    hedgeGeo.scale(1.15, 0.78, 1.4);
    const hedgeCount = 32;
    const hedgeIM = new THREE.InstancedMesh(hedgeGeo, mats.mat_foliage_hedge, hedgeCount);
    hedgeIM.castShadow = true;
    hedgeIM.receiveShadow = true;
    for (let i = 0; i < hedgeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const hz = -4 + Math.floor(i / 2) * 17;
      dummy.position.set(side * 9.2, 0.48, hz);
      dummy.rotation.set(0, (i * 0.7) % 3.14, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hedgeIM.setMatrixAt(i, dummy.matrix);
    }
    roadGroup.add(hedgeIM);

    // Stage 1 Quiet Street decorative roadside mailboxes (4 units, non-punitive)
    const stage1Mailboxes = [14, 22, 36, 54].map(function (mz, idx) {
      const side = idx % 2 === 0 ? -1 : 1;
      const g = new THREE.Group();
      g.position.set(side * 6.6, 0, mz);
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.95, 24), mats.mat_wood_dark);
      p.position.y = 0.47;
      p.castShadow = true;
      const b = new THREE.Mesh(G.createRoundedBoxGeometry(0.38, 0.30, 0.48, 0.10, 3), mats.mat_metal_van_teal);
      b.position.y = 1.02;
      b.castShadow = true;
      g.add(p, b, createContactShadow(contactMat, 0.42, 0.42));
      scene.add(g);
      return g;
    });

    // 8 Water Puddles (3 in Stage 1, 5 in Stage 2/3)
    const PUDDLE_CONFIGS = [
      { x: -1.8, z: 18,  r: 1.05, stage: 1 },
      { x:  2.2, z: 34,  r: 1.10, stage: 1 },
      { x: -0.9, z: 53,  r: 1.05, stage: 1 },
      { x: -4.6, z: 72,  r: 1.35, stage: 2 },
      { x: -3.9, z: 104, r: 1.40, stage: 2 },
      { x:  0.4, z: 132, r: 1.30, stage: 2 },
      { x: -2.2, z: 172, r: 1.25, stage: 3 },
      { x:  1.8, z: 210, r: 1.30, stage: 3 }
    ];
    const puddles = PUDDLE_CONFIGS.map(function (cfg, idx) {
      const grp = new THREE.Group();
      grp.position.set(cfg.x, 0.024, cfg.z);
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(cfg.r, cfg.r * 1.04, 0.025, 32),
        mats.mat_water_puddle
      );
      disc.scale.set(1.18, 1, 0.88);
      grp.add(disc);

      const rippleRing = new THREE.Mesh(
        new THREE.TorusGeometry(cfg.r * 0.55, 0.03, 12, 28),
        mats.mat_glass_window
      );
      rippleRing.rotation.x = Math.PI * 0.5;
      rippleRing.position.y = 0.02;
      grp.add(rippleRing);
      scene.add(grp);

      return {
        id: idx,
        x: cfg.x,
        z: cfg.z,
        radius: cfg.r,
        stage: cfg.stage,
        group: grp,
        rippleRing: rippleRing,
        splashCooldown: 0
      };
    });

    // 6 Hinged Pop-Out Sandwich Signs (立て看板 6基)
    const SIGN_CONFIGS = [
      { hingeX: -2.3, swingDir:  1, z: 68,  lowBar: false },
      { hingeX:  2.3, swingDir: -1, z: 82,  lowBar: true  },
      { hingeX: -2.3, swingDir:  1, z: 98,  lowBar: false },
      { hingeX:  2.3, swingDir: -1, z: 114, lowBar: true  },
      { hingeX: -6.2, swingDir:  1, z: 138, lowBar: false },
      { hingeX:  2.4, swingDir: -1, z: 150, lowBar: true  }
    ];
    const popSigns = SIGN_CONFIGS.map(function (cfg, idx) {
      const hinge = new THREE.Group();
      hinge.position.set(cfg.hingeX, 0, cfg.z);
      scene.add(hinge);

      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.09, 1.55, 24),
        mats.mat_wood_dark
      );
      post.position.y = 0.77;
      post.castShadow = true;
      hinge.add(post);

      const arm = new THREE.Group();
      hinge.add(arm);

      const board = new THREE.Mesh(
        G.createRoundedBoxGeometry(1.45, cfg.lowBar ? 0.62 : 1.08, 0.14, 0.05, 3),
        mats.mat_wood_warm
      );
      board.position.set(cfg.swingDir * 0.82, cfg.lowBar ? 1.28 : 0.74, 0);
      board.castShadow = true;
      arm.add(board);

      // Pure pictorial circle emblem on sign (zero text!)
      const emblem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.17, 24),
        mats.mat_fabric_awning
      );
      emblem.rotation.x = Math.PI * 0.5;
      emblem.position.copy(board.position);
      arm.add(emblem);

      hinge.add(createContactShadow(contactMat, 0.6, 0.6));
      // Folded parallel to street initially
      arm.rotation.y = cfg.swingDir * (Math.PI * 0.48);

      return {
        id: idx,
        cfg: cfg,
        hinge: hinge,
        arm: arm,
        openAmount: 0,
        boingVel: 0,
        hitCooldown: 0
      };
    });

    // 4 Friendly Trotting Dogs (犬 4匹)
    const DOG_CONFIGS = [
      { homeX: -5.8, targetX: -3.6, z: 77  },
      { homeX: -6.2, targetX: -4.2, z: 109 },
      { homeX: -5.6, targetX: -2.8, z: 144 },
      { homeX: -3.2, targetX: -1.1, z: 196 }
    ];
    const dogs = DOG_CONFIGS.map(function (cfg, idx) {
      const grp = new THREE.Group();
      grp.position.set(cfg.homeX, 0, cfg.z);
      scene.add(grp);

      grp.add(createContactShadow(contactMat, 0.65, 0.48));

      const body = new THREE.Mesh(
        G.createLatheFromPairs([
          [0.01, -0.36], [0.22, -0.28], [0.25, 0.0], [0.24, 0.28], [0.01, 0.38]
        ], 24),
        mats.mat_fur_dog
      );
      body.rotation.x = Math.PI * 0.5;
      body.position.y = 0.44;
      body.castShadow = true;
      grp.add(body);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 24, 24), mats.mat_fur_dog);
      head.position.set(0, 0.66, 0.34);
      head.castShadow = true;
      grp.add(head);

      const snout = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 24), mats.mat_wall_cream_stone);
      snout.position.set(0, 0.61, 0.50);
      grp.add(snout);

      const earGeo = G.createRoundedBoxGeometry(0.10, 0.24, 0.14, 0.04, 2);
      const earL = new THREE.Mesh(earGeo, mats.mat_wood_dark);
      earL.position.set(-0.18, 0.64, 0.30);
      const earR = new THREE.Mesh(earGeo, mats.mat_wood_dark);
      earR.position.set(0.18, 0.64, 0.30);
      grp.add(earL, earR);

      // Red bandana collar
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.04, 14, 24), mats.mat_metal_crimson);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.set(0, 0.54, 0.24);
      grp.add(collar);

      // 4 legs + wagging tail
      const legGeo = new THREE.CylinderGeometry(0.055, 0.045, 0.32, 24);
      [[-0.13, 0.20], [0.13, 0.20], [-0.13, -0.20], [0.13, -0.20]].forEach(function (lp) {
        const leg = new THREE.Mesh(legGeo, mats.mat_fur_dog);
        leg.position.set(lp[0], 0.16, lp[1]);
        leg.castShadow = true;
        grp.add(leg);
      });

      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.34, 24), mats.mat_fur_dog);
      tail.position.set(0, 0.58, -0.36);
      tail.rotation.x = -0.6;
      grp.add(tail);

      grp.rotation.y = Math.PI * 0.5;

      return {
        id: idx,
        cfg: cfg,
        group: grp,
        tail: tail,
        x: cfg.homeX,
        z: cfg.z,
        hopY: 0,
        state: 'IDLE',
        hitCooldown: 0,
        phase: idx * 1.7
      };
    });

    // 4 Crossing / Cruising Delivery Vans (車・バン 4台)
    const VAN_CONFIGS = [
      { z: 86,  minX: -1.8, maxX: 1.9, speed: 2.3, dir:  1, matKey: 'mat_metal_van_teal'  },
      { z: 112, minX: -2.0, maxX: 2.0, speed: 2.7, dir: -1, matKey: 'mat_metal_van_amber' },
      { z: 146, minX: -3.2, maxX: 2.4, speed: 3.0, dir:  1, matKey: 'mat_metal_van_teal'  },
      { z: 204, minX: -1.8, maxX: 1.8, speed: 2.4, dir: -1, matKey: 'mat_metal_van_amber' }
    ];
    const vanBodyGeo = G.createVanBodyGeometry(3.5, 2.05, 1.75);
    const vanWheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 24);
    vanWheelGeo.rotateX(Math.PI * 0.5);

    const vans = VAN_CONFIGS.map(function (cfg, idx) {
      const grp = new THREE.Group();
      grp.position.set((cfg.minX + cfg.maxX) * 0.5, 0, cfg.z);
      scene.add(grp);

      grp.add(createContactShadow(contactMat, 2.0, 1.25));

      const body = new THREE.Mesh(vanBodyGeo, mats[cfg.matKey]);
      body.castShadow = true;
      body.receiveShadow = true;
      grp.add(body);

      const windshield = new THREE.Mesh(
        G.createRoundedBoxGeometry(0.45, 0.62, 1.46, 0.06, 2),
        mats.mat_glass_window
      );
      windshield.position.set(1.18, 1.42, 0);
      windshield.rotation.z = -0.36;
      grp.add(windshield);

      const wheels = [];
      [[-1.05, 0.84], [1.05, 0.84], [-1.05, -0.84], [1.05, -0.84]].forEach(function (wp) {
        const w = new THREE.Mesh(vanWheelGeo, mats.mat_rubber_wheel);
        w.position.set(wp[0], 0.32, wp[1]);
        w.castShadow = true;
        grp.add(w);
        wheels.push(w);
      });

      return {
        id: idx,
        cfg: cfg,
        group: grp,
        body: body,
        wheels: wheels,
        x: grp.position.x,
        z: cfg.z,
        dir: cfg.dir,
        swerveZOffset: 0,
        hitCooldown: 0
      };
    });

    // 5 Parcel-Snatching Patrol Drones (ドローン 5機: includes Right Outer Magnet Corridor trio)
    const DRONE_CONFIGS = [
      { id: 0, homeX: 5.9, z: 74,  patrolSpan: 1.0, outerCorridor: true  },
      { id: 1, homeX: 6.1, z: 112, patrolSpan: 0.9, outerCorridor: true  },
      { id: 2, homeX: 6.0, z: 152, patrolSpan: 0.9, outerCorridor: true  },
      { id: 3, homeX: 3.4, z: 96,  patrolSpan: 1.5, outerCorridor: false },
      { id: 4, homeX: 0.5, z: 168, patrolSpan: 2.0, outerCorridor: false }
    ];

    const drones = DRONE_CONFIGS.map(function (cfg) {
      const grp = new THREE.Group();
      grp.position.set(cfg.homeX, 2.55, cfg.z);
      scene.add(grp);

      const bell = new THREE.Mesh(
        G.createLatheFromPairs([
          [0.01, -0.14], [0.34, -0.10], [0.42, 0.04], [0.28, 0.22], [0.01, 0.26]
        ], 28),
        mats.mat_metal_drone
      );
      bell.castShadow = true;
      grp.add(bell);

      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 24), mats.mat_glass_window);
      lens.position.set(0, -0.02, -0.34);
      grp.add(lens);

      // Suction magnet ring underneath
      const hookRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.045, 14, 26),
        mats.mat_accent_gold
      );
      hookRing.rotation.x = Math.PI * 0.5;
      hookRing.position.y = -0.36;
      grp.add(hookRing);

      // 4 spinning rotors
      const rotors = [];
      const bladeGeo = G.createRoundedBoxGeometry(0.46, 0.025, 0.08, 0.01, 2);
      [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]].forEach(function (rp) {
        const strut = new THREE.Mesh(
          new THREE.CylinderGeometry(0.03, 0.03, 0.62, 24),
          mats.mat_metal_crimson
        );
        strut.rotation.z = Math.PI * 0.5;
        strut.rotation.y = Math.atan2(rp[1], rp[0]);
        strut.position.set(rp[0] * 0.5, 0.08, rp[1] * 0.5);
        grp.add(strut);

        const rotor = new THREE.Mesh(bladeGeo, mats.mat_accent_gold);
        rotor.position.set(rp[0], 0.16, rp[1]);
        grp.add(rotor);
        rotors.push(rotor);
      });

      // Outer corridor warning magnet ground ring (visual cue on right outer gutter)
      let groundZone = null;
      if (cfg.outerCorridor) {
        groundZone = new THREE.Mesh(
          new THREE.TorusGeometry(1.35, 0.06, 12, 28),
          mats.mat_metal_crimson
        );
        groundZone.rotation.x = Math.PI * 0.5;
        groundZone.position.set(cfg.homeX, 0.03, cfg.z);
        scene.add(groundZone);
      }

      return {
        id: cfg.id,
        cfg: cfg,
        group: grp,
        rotors: rotors,
        hookRing: hookRing,
        groundZone: groundZone,
        x: cfg.homeX,
        y: 2.55,
        z: cfg.z,
        aiState: 'PATROL', // 'PATROL' -> 'SWOOP_LATCH' -> 'LATCHED' -> 'RETREAT'
        latchSlot: -1,
        cooldown: 0
      };
    });

    // 16 Stage-3 Closing-Street Wall Units ("通り全体が寄ってきて道が狭くなる")
    const closingUnits = [];
    const shopBodyGeo = G.createBeveledHouseBodyGeometry(3.8, 3.6, 1.3, 5.2, 0.12);
    const shopAwningGeo = G.createAwningGeometry(4.6, 0.85, 1.65);

    for (let i = 0; i < 8; i++) {
      const uz = 160 + i * 12.5;
      [-1, 1].forEach(function (side, sIdx) {
        const unitIdx = i * 2 + sIdx;
        const grp = new THREE.Group();
        const openX = side * 8.6;
        // Alternate stagger so left/right weave creates a fun slalom corridor!
        const pinchBias = (i % 2 === 0 ? 0.55 : -0.55) * side;
        const closedX = side * 3.05 + pinchBias;
        grp.position.set(openX, 0, uz);
        scene.add(grp);

        grp.add(createContactShadow(contactMat, 2.5, 2.8));

        if (i % 2 === 0) {
          // Leaning Shopfront with striped awning & comical round window "eyes"
          const bldg = new THREE.Mesh(
            shopBodyGeo,
            sIdx === 0 ? mats.mat_wall_terracotta : mats.mat_wall_cream_stone
          );
          bldg.rotation.y = side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          bldg.position.x = side * 1.9;
          bldg.castShadow = true;
          bldg.receiveShadow = true;
          grp.add(bldg);

          const awning = new THREE.Mesh(shopAwningGeo, mats.mat_fabric_awning);
          awning.rotation.y = side < 0 ? 0 : Math.PI;
          // Orient awning projecting toward street center
          awning.rotation.y = side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          awning.position.set(-side * 0.15, 2.15, 0);
          awning.castShadow = true;
          grp.add(awning);

          // Expressive circular window pair (looks like the building is peeking!)
          const eyeWinGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.18, 24);
          eyeWinGeo.rotateZ(Math.PI * 0.5);
          [-0.85, 0.85].forEach(function (ez) {
            const ew = new THREE.Mesh(eyeWinGeo, mats.mat_glass_window);
            ew.position.set(-side * 0.05, 2.95, ez);
            grp.add(ew);
          });
        } else {
          // Leaning Lush Hedge + Parked Van + Curved Streetlamp moving inward together!
          const bigHedge = new THREE.Mesh(
            G.createRoundedBoxGeometry(1.8, 1.55, 4.6, 0.55, 4),
            mats.mat_foliage_hedge
          );
          bigHedge.position.set(side * 0.9, 0.78, 0);
          bigHedge.castShadow = true;
          bigHedge.receiveShadow = true;
          grp.add(bigHedge);

          const parkedVan = new THREE.Mesh(vanBodyGeo, mats.mat_metal_van_amber);
          parkedVan.rotation.y = side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          parkedVan.position.set(side * 2.4, 0, 0);
          parkedVan.castShadow = true;
          grp.add(parkedVan);
        }

        closingUnits.push({
          id: unitIdx,
          side: side,
          z: uz,
          openX: openX,
          closedX: closedX,
          currentX: openX,
          recoilOffset: 0,
          recoilVel: 0,
          state: 'OPEN',
          group: grp,
          hitCooldown: 0
        });
      });
    }

    // 2 Roadside Parcel Refill Stands (keeps forward delivery flowing after bumps!)
    const REFILL_CONFIGS = [
      { x: -3.5, z: 106 },
      { x:  1.4, z: 192 }
    ];
    const refillStands = REFILL_CONFIGS.map(function (cfg, idx) {
      const grp = new THREE.Group();
      grp.position.set(cfg.x, 0, cfg.z);
      scene.add(grp);
      grp.add(createContactShadow(contactMat, 0.9, 0.9));

      const cart = new THREE.Mesh(
        G.createRoundedBoxGeometry(1.2, 0.55, 1.1, 0.08, 3),
        mats.mat_wood_warm
      );
      cart.position.y = 0.45;
      cart.castShadow = true;
      grp.add(cart);

      const boxCluster = new THREE.Group();
      boxCluster.position.y = 0.74;
      boxCluster.add(G.createClosedParcelMesh('SQUARE_CARTON', mats));
      const b2 = G.createClosedParcelMesh('ROUND_HATBOX', mats);
      b2.position.set(0.16, 0.38, 0.05);
      b2.scale.set(0.85, 0.85, 0.85);
      boxCluster.add(b2);
      grp.add(boxCluster);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.15, 0.055, 12, 28),
        mats.mat_accent_gold
      );
      ring.rotation.x = Math.PI * 0.5;
      ring.position.y = 0.04;
      grp.add(ring);

      return {
        id: idx,
        x: cfg.x,
        z: cfg.z,
        group: grp,
        boxCluster: boxCluster,
        used: false
      };
    });

    // End-of-Route Town Plaza (z = 266m) — distinct structural visuals for all 3 terminal states!
    const plaza = new THREE.Group();
    plaza.position.set(0, 0, 266);
    scene.add(plaza);

    const plazaApron = new THREE.Mesh(
      new THREE.CylinderGeometry(11.5, 11.8, 0.14, 36),
      mats.mat_wall_cream_stone
    );
    plazaApron.position.set(0, 0.01, 10);
    plazaApron.receiveShadow = true;
    plaza.add(plazaApron);

    // Grand Arch Pillars & Beam
    const pillarGeo = G.createRoundedBoxGeometry(1.15, 5.4, 1.15, 0.16, 3);
    const pilL = new THREE.Mesh(pillarGeo, mats.mat_wall_terracotta);
    pilL.position.set(-5.2, 2.7, 0);
    pilL.castShadow = true;
    const pilR = new THREE.Mesh(pillarGeo, mats.mat_wall_terracotta);
    pilR.position.set(5.2, 2.7, 0);
    pilR.castShadow = true;
    const archTop = new THREE.Mesh(
      G.createRoundedBoxGeometry(12.2, 1.1, 1.35, 0.22, 3),
      mats.mat_roof_slate
    );
    archTop.position.set(0, 5.6, 0);
    archTop.castShadow = true;
    plaza.add(pilL, pilR, archTop);

    // State A Exclusive Element: Celebratory Festival Windmills & Bunting Banners
    const festivalGroup = new THREE.Group();
    festivalGroup.visible = false;
    plaza.add(festivalGroup);
    const windmills = [];
    [-3.6, 3.6].forEach(function (wx) {
      const wmHub = new THREE.Group();
      wmHub.position.set(wx, 5.6, 0.78);
      for (let b = 0; b < 4; b++) {
        const blade = new THREE.Mesh(
          G.createRoundedBoxGeometry(0.38, 1.45, 0.08, 0.03, 2),
          b % 2 === 0 ? mats.mat_accent_gold : mats.mat_fabric_awning
        );
        blade.rotation.z = (b * Math.PI) / 2;
        blade.position.set(Math.cos((b * Math.PI) / 2) * 0.65, Math.sin((b * Math.PI) / 2) * 0.65, 0);
        wmHub.add(blade);
      }
      festivalGroup.add(wmHub);
      windmills.push(wmHub);
    });

    // State B Exclusive Element: Lost-and-Found Recovery Handcart Wagon
    const recoveryWagon = new THREE.Group();
    recoveryWagon.position.set(2.8, 0, 5.5);
    recoveryWagon.visible = false;
    const wagonBed = new THREE.Mesh(
      G.createRoundedBoxGeometry(2.1, 0.65, 1.4, 0.09, 3),
      mats.mat_wood_warm
    );
    wagonBed.position.y = 0.58;
    wagonBed.castShadow = true;
    recoveryWagon.add(wagonBed, createContactShadow(contactMat, 1.3, 1.0));
    const wagonParcel = G.createClosedParcelMesh('SQUARE_CARTON', mats);
    wagonParcel.position.set(-0.35, 0.92, 0);
    const wagonParcel2 = G.createClosedParcelMesh('ROUND_HATBOX', mats);
    wagonParcel2.position.set(0.38, 0.92, 0.1);
    recoveryWagon.add(wagonParcel, wagonParcel2);
    plaza.add(recoveryWagon);

    // State C Exclusive Element: Lowered Wooden Gate Crossbar Barrier (Blocks Entry on Overload Failure!)
    const gateBarrierPivot = new THREE.Group();
    gateBarrierPivot.position.set(-4.8, 1.25, 0.2);
    gateBarrierPivot.rotation.z = Math.PI * 0.46; // Raised open by default
    const gateBar = new THREE.Mesh(
      G.createRoundedBoxGeometry(9.8, 0.34, 0.24, 0.06, 2),
      mats.mat_fabric_awning
    );
    gateBar.position.set(4.8, 0, 0);
    gateBar.castShadow = true;
    gateBarrierPivot.add(gateBar);
    plaza.add(gateBarrierPivot);

    return {
      roadGroup: roadGroup,
      stage1Mailboxes: stage1Mailboxes,
      puddles: puddles,
      popSigns: popSigns,
      dogs: dogs,
      vans: vans,
      drones: drones,
      closingUnits: closingUnits,
      refillStands: refillStands,
      plaza: {
        root: plaza,
        z: 266,
        festivalGroup: festivalGroup,
        windmills: windmills,
        recoveryWagon: recoveryWagon,
        gateBarrierPivot: gateBarrierPivot
      }
    };
  }

  global.SkateEntities = {
    HOUSE_LAYOUTS: HOUSE_LAYOUTS,
    createContactShadow: createContactShadow,
    createSkaterCourier: createSkaterCourier,
    createDeliveryHouses: createDeliveryHouses,
    createStreetWorldEntities: createStreetWorldEntities
  };
})(window);
