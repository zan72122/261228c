(function (global) {
  'use strict';

  const Utils = global.GameUtils;

  function createContactShadowMesh(mats, w, d, y) {
    const THREE = global.THREE;
    const geo = new THREE.PlaneGeometry(w, d);
    geo.rotateX(-Math.PI * 0.5);
    const m = new THREE.Mesh(geo, mats.contactShadow);
    m.position.y = y !== undefined ? y : 0.004;
    return m;
  }

  // Builds the 6 distinct 3D sculpted luggage items
  function createLuggageItemMeshes(mats) {
    const THREE = global.THREE;
    const items = [];

    // 1. Golden Banana Bunch (5 curved TubeGeometry bananas)
    const bananaGrp = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const ang = (i - 2) * 0.28;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.14, 0),
        new THREE.Vector3(Math.sin(ang) * 0.07, 0.06, Math.cos(ang) * 0.05 + 0.03),
        new THREE.Vector3(Math.sin(ang) * 0.13, -0.05, Math.cos(ang) * 0.09 + 0.05),
        new THREE.Vector3(Math.sin(ang) * 0.10, -0.14, Math.cos(ang) * 0.05)
      ]);
      const tube = new THREE.TubeGeometry(curve, 24, 0.034, 16, false);
      const bm = new THREE.Mesh(tube, mats.bananaGold);
      bm.castShadow = true;
      bananaGrp.add(bm);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.07, 24), mats.bambooTube);
    stem.position.y = 0.15;
    bananaGrp.add(stem);
    items.push({ id: 'lug_banana', kind: 'BANANA', radius: 0.22, height: 0.28, mesh: bananaGrp });

    // 2. Vintage Leather Travel Trunk (RoundedBoxGeometry + brass straps)
    const trunkGrp = new THREE.Group();
    const trunkBody = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.46, 0.28, 0.32, 0.04, 5), mats.leatherTrunk);
    trunkBody.position.y = 0.14;
    trunkBody.castShadow = true;
    trunkBody.receiveShadow = true;
    trunkGrp.add(trunkBody);
    for (let s = -1; s <= 1; s += 2) {
      const strap = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.045, 0.295, 0.335, 0.012, 3), mats.brassHardware);
      strap.position.set(s * 0.14, 0.14, 0);
      trunkGrp.add(strap);
    }
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 16, 24, Math.PI), mats.brassHardware);
    handle.position.set(0, 0.28, 0);
    trunkGrp.add(handle);
    items.push({ id: 'lug_trunk', kind: 'TRUNK', radius: 0.26, height: 0.30, mesh: trunkGrp });

    // 3. Vermilion Furoshiki Souvenir Bundle (28-seg sculpted knot bundle)
    const furoGrp = new THREE.Group();
    const bundleBall = new THREE.Mesh(new THREE.SphereGeometry(0.18, 28, 24), mats.furoshikiCloth);
    bundleBall.scale.set(1.12, 0.86, 1.05);
    bundleBall.position.y = 0.15;
    bundleBall.castShadow = true;
    furoGrp.add(bundleBall);
    for (let s = -1; s <= 1; s += 2) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.065, 24, 18), mats.furoshikiCloth);
      ear.scale.set(1.4, 0.55, 0.7);
      ear.position.set(s * 0.075, 0.30, 0);
      ear.rotation.z = -s * 0.42;
      ear.castShadow = true;
      furoGrp.add(ear);
    }
    items.push({ id: 'lug_furoshiki', kind: 'FUROSHIKI', radius: 0.21, height: 0.31, mesh: furoGrp });

    // 4. Wooden Ekiben Bento Box (RoundedBoxGeometry + festive sash)
    const bentoGrp = new THREE.Group();
    const bentoBox = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.32, 0.16, 0.24, 0.028, 4), mats.ekibenWood);
    bentoBox.position.y = 0.08;
    bentoBox.castShadow = true;
    bentoGrp.add(bentoBox);
    const sash = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.10, 0.168, 0.248, 0.015, 3), mats.furoshikiCloth);
    sash.position.y = 0.08;
    bentoGrp.add(sash);
    items.push({ id: 'lug_ekiben', kind: 'EKIBEN', radius: 0.19, height: 0.18, mesh: bentoGrp });

    // 5. Fluffy Mint Cushion (plump RoundedBoxGeometry)
    const cushGrp = new THREE.Group();
    const cushMesh = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.38, 0.15, 0.36, 0.065, 5), mats.cushionMint);
    cushMesh.position.y = 0.075;
    cushMesh.castShadow = true;
    cushGrp.add(cushMesh);
    items.push({ id: 'lug_cushion', kind: 'CUSHION', radius: 0.22, height: 0.16, mesh: cushGrp });

    // 6. Rolled Bamboo Souvenir Tube (28-segment CylinderGeometry + brass cord)
    const bambooGrp = new THREE.Group();
    const tubeCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.44, 28), mats.bambooTube);
    tubeCyl.rotation.z = Math.PI * 0.5;
    tubeCyl.position.y = 0.085;
    tubeCyl.castShadow = true;
    bambooGrp.add(tubeCyl);
    for (let s = -1; s <= 1; s += 2) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.084, 0.012, 16, 26), mats.brassHardware);
      ring.rotation.y = Math.PI * 0.5;
      ring.position.set(s * 0.13, 0.085, 0);
      bambooGrp.add(ring);
    }
    items.push({ id: 'lug_bamboo', kind: 'BAMBOO', radius: 0.23, height: 0.18, mesh: bambooGrp });

    return items;
  }

  function buildWorldScene(scene, mats) {
    const THREE = global.THREE;
    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // Sky Gradient Dome
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(115, 32, 24), mats.skyDome);
    scene.add(skyDome);

    // =========================================================================
    // ZONE 1: STATION CONCOURSE, 3 AUTOMATIC TICKET GATES & PLATFORM (x: -10.2 .. -2.0)
    // =========================================================================
    const stationGroup = new THREE.Group();
    worldGroup.add(stationGroup);

    const platformGeo = Utils.createRoundedBoxGeometry(8.6, 0.44, 6.2, 0.05, 4);
    const platformMesh = new THREE.Mesh(platformGeo, mats.stationFloor);
    platformMesh.position.set(-6.1, -0.22, -0.1);
    platformMesh.receiveShadow = true;
    stationGroup.add(platformMesh);

    // Boarding threshold bridge (-2.2 .. -1.45) rising smoothly from platform (0.0) to cabin floor (0.16)
    const rampGeo = Utils.createRoundedBoxGeometry(0.95, 0.18, 1.48, 0.03, 4);
    const rampMesh = new THREE.Mesh(rampGeo, mats.gateSteel);
    rampMesh.position.set(-1.82, 0.04, -0.25);
    rampMesh.rotation.z = 0.14;
    rampMesh.receiveShadow = true;
    stationGroup.add(rampMesh);

    // InstancedMesh #1: 96 Raised Yellow Tactile Paving Tiles & Domes along platform edge
    const tactileCount = 96;
    const tactileGeo = Utils.createRoundedBoxGeometry(0.24, 0.025, 0.24, 0.008, 3);
    const tactileInst = new THREE.InstancedMesh(tactileGeo, mats.tactileYellow, tactileCount);
    tactileInst.receiveShadow = true;
    tactileInst.castShadow = true;
    const dummy = new THREE.Object3D();
    let tIdx = 0;
    // Platform safety line along x = -2.45 and guide line from wide gate (-5.5 -> -2.45, z = -1.25)
    for (let i = 0; i < 22 && tIdx < tactileCount; i++) {
      dummy.position.set(-2.42, 0.012, -2.75 + i * 0.26);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      tactileInst.setMatrixAt(tIdx++, dummy.matrix);
    }
    for (let i = 0; i < 14 && tIdx < tactileCount; i++) {
      dummy.position.set(-8.6 + i * 0.44, 0.012, -1.25);
      dummy.updateMatrix();
      tactileInst.setMatrixAt(tIdx++, dummy.matrix);
    }
    while (tIdx < tactileCount) {
      const row = tIdx % 22;
      dummy.position.set(-2.68, 0.012, -2.75 + row * 0.26);
      dummy.updateMatrix();
      tactileInst.setMatrixAt(tIdx++, dummy.matrix);
    }
    tactileInst.instanceMatrix.needsUpdate = true;
    stationGroup.add(tactileInst);

    // 4 Automatic Ticket Gate Posts forming 3 Lanes at x = -5.45:
    // Lane 0 (Wide Accessible Lane): center z = -1.25, clearance = 1.24m (> Gorilla width ~0.91m)
    // Lane 1 (Center Narrow Lane):   center z = +0.12, clearance = 0.56m (< Gorilla width!)
    // Lane 2 (Near Narrow Lane):     center z = +1.12, clearance = 0.56m (< Gorilla width!)
    const postZCoords = [-2.05, -0.45, +0.48, +1.42];
    const gatePostGeo = Utils.createRoundedBoxGeometry(1.28, 0.92, 0.28, 0.06, 5);
    const postTopGeo = Utils.createRoundedBoxGeometry(1.22, 0.08, 0.24, 0.025, 3);

    for (let i = 0; i < postZCoords.length; i++) {
      const pz = postZCoords[i];
      const post = new THREE.Mesh(gatePostGeo, mats.gateSteel);
      post.position.set(-5.45, 0.46, pz);
      post.castShadow = true;
      post.receiveShadow = true;
      stationGroup.add(post);

      const topAccent = new THREE.Mesh(postTopGeo, i <= 1 ? mats.gateAccentWide : mats.shinkansenBlue);
      topAccent.position.set(-5.45, 0.93, pz);
      stationGroup.add(topAccent);

      const postShadow = createContactShadowMesh(mats, 1.55, 0.58, 0.004);
      postShadow.position.set(-5.45, 0.004, pz);
      stationGroup.add(postShadow);
    }

    const ticketGates = [
      { id: 'GATE_WIDE',   zCenter: -1.25, width: 1.24, isWide: true,  flaps: [], beacon: null, state: 'OPEN_READY' },
      { id: 'GATE_NARROW1', zCenter: +0.015, width: 0.56, isWide: false, flaps: [], beacon: null, state: 'CLOSED_AUTO' },
      { id: 'GATE_NARROW2', zCenter: +0.95,  width: 0.56, isWide: false, flaps: [], beacon: null, state: 'CLOSED_AUTO' }
    ];

    const flapGeo = Utils.createRoundedBoxGeometry(0.06, 0.56, 0.24, 0.02, 4);
    const chevronGeo = new THREE.ConeGeometry(0.18, 0.34, 24);
    chevronGeo.rotateZ(-Math.PI * 0.5);
    chevronGeo.rotateX(Math.PI * 0.5);

    for (let i = 0; i < ticketGates.length; i++) {
      const lane = ticketGates[i];
      const halfSpan = lane.width * 0.5 + 0.04;
      for (let side = -1; side <= 1; side += 2) {
        const flapPivot = new THREE.Group();
        flapPivot.position.set(-5.10, 0.45, lane.zCenter + side * halfSpan);
        const flapMesh = new THREE.Mesh(flapGeo, lane.isWide ? mats.gateAccentWide : mats.gateFlap);
        flapMesh.position.z = -side * 0.13;
        flapMesh.castShadow = true;
        flapPivot.add(flapMesh);
        // Wide gate starts welcomingly open; narrow gates have flaps angled inward
        flapPivot.rotation.y = lane.isWide ? side * 1.25 : 0;
        stationGroup.add(flapPivot);
        lane.flaps.push({ pivot: flapPivot, side });
      }

      // Wordless floor arrow signifier
      const chev = new THREE.Mesh(chevronGeo, lane.isWide ? mats.beaconTidy : mats.beaconClutter);
      chev.position.set(-6.35, 0.025, lane.zCenter);
      chev.scale.set(lane.isWide ? 1.25 : 0.82, 1.0, 0.25);
      stationGroup.add(chev);
      lane.beacon = chev;
    }

    // Platform Departure Signal Pillar & Caution Lamp (wordless visual departure indicator)
    const pillarGroup = new THREE.Group();
    pillarGroup.position.set(-2.45, 0, -2.15);
    const poleMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 2.35, 24), mats.gateSteel);
    poleMesh.position.y = 1.175;
    poleMesh.castShadow = true;
    pillarGroup.add(poleMesh);
    const bellDome = new THREE.Mesh(new THREE.SphereGeometry(0.18, 24, 20), mats.brassHardware);
    bellDome.position.y = 2.42;
    pillarGroup.add(bellDome);
    const signalLamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 20), mats.beaconTidy);
    signalLamp.position.set(0.18, 2.12, 0);
    pillarGroup.add(signalLamp);
    pillarGroup.add(createContactShadowMesh(mats, 0.65, 0.65, 0.004));
    stationGroup.add(pillarGroup);

    // Little Station Luggage Trolley beside Gorilla at start
    const trolleyGroup = new THREE.Group();
    trolleyGroup.position.set(-8.1, 0, -0.55);
    const trolleyBase = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.82, 0.09, 0.56, 0.025, 4), mats.gateSteel);
    trolleyBase.position.y = 0.15;
    trolleyBase.castShadow = true;
    trolleyGroup.add(trolleyBase);
    const trolleyBar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.68, 24), mats.rackMetal);
    trolleyBar.position.set(-0.36, 0.48, 0);
    trolleyGroup.add(trolleyBar);
    for (let wx = -1; wx <= 1; wx += 2) {
      for (let wz = -1; wz <= 1; wz += 2) {
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.04, 24), mats.gorillaDarkFur);
        wh.rotation.x = Math.PI * 0.5;
        wh.position.set(wx * 0.30, 0.065, wz * 0.22);
        trolleyGroup.add(wh);
      }
    }
    trolleyGroup.add(createContactShadowMesh(mats, 1.05, 0.78, 0.004));
    stationGroup.add(trolleyGroup);

    // =========================================================================
    // ZONE 2: SHINKANSEN CUTAWAY 3D COACH (x: -4.6 nose .. +7.4 rear)
    // =========================================================================
    const trainGroup = new THREE.Group();
    worldGroup.add(trainGroup);

    // Railway Ballast & Steel Rails beneath Shinkansen
    const ballastMesh = new THREE.Mesh(Utils.createRoundedBoxGeometry(16.5, 0.26, 3.9, 0.06, 4), mats.scenicRock);
    ballastMesh.position.set(2.2, -0.22, -0.35);
    ballastMesh.receiveShadow = true;
    worldGroup.add(ballastMesh);

    for (let rz of [-1.25, 0.55]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 16.5, 24), mats.rackMetal);
      rail.rotation.z = Math.PI * 0.5;
      rail.position.set(2.2, -0.05, rz);
      worldGroup.add(rail);
    }

    // Streamlined Aerodynamic N700 Nose Cone at Front (+X, x = +7.2 .. +10.1, pointing forward down the tracks!)
    const nosePts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24; // 0 = nose tip, 1 = full coach cross-section
      const r = Math.pow(t, 0.54) * 1.68;
      nosePts.push(new THREE.Vector2(Math.max(0.03, r), t * 2.95));
    }
    const noseGeo = new THREE.LatheGeometry(nosePts, 36);
    noseGeo.rotateZ(Math.PI * 0.5); // Tip at x = 0, widening toward -X to join coach bulkhead at x = +7.2
    const noseMesh = new THREE.Mesh(noseGeo, mats.shinkansenIvory);
    noseMesh.position.set(10.10, 1.06, -0.35);
    noseMesh.scale.set(1.0, 0.76, 1.06);
    noseMesh.castShadow = true;
    noseMesh.receiveShadow = true;
    trainGroup.add(noseMesh);

    // Cockpit Canopy Glass & Nose Blue Speed Accent at +X front
    const canopyMesh = new THREE.Mesh(new THREE.SphereGeometry(0.72, 28, 22), mats.windowGlass);
    canopyMesh.position.set(8.25, 1.74, -0.35);
    canopyMesh.scale.set(1.48, 0.52, 0.90);
    trainGroup.add(canopyMesh);

    const lowerHull = new THREE.Mesh(Utils.createRoundedBoxGeometry(9.6, 0.34, 3.55, 0.08, 4), mats.shinkansenIvory);
    lowerHull.position.set(2.55, 0.04, -0.35);
    lowerHull.receiveShadow = true;
    lowerHull.castShadow = true;
    trainGroup.add(lowerHull);

    const blueStripeFar = new THREE.Mesh(Utils.createRoundedBoxGeometry(9.5, 0.24, 0.14, 0.03, 3), mats.shinkansenBlue);
    blueStripeFar.position.set(2.55, 0.52, -2.06);
    trainGroup.add(blueStripeFar);

    const blueStripeNearSill = new THREE.Mesh(Utils.createRoundedBoxGeometry(8.2, 0.20, 0.16, 0.03, 3), mats.shinkansenBlue);
    blueStripeNearSill.position.set(3.2, 0.24, 1.38);
    trainGroup.add(blueStripeNearSill);

    // Cabin Woven Herringbone Carpet Deck (y = 0.16)
    const cabinFloor = new THREE.Mesh(Utils.createRoundedBoxGeometry(9.4, 0.08, 3.36, 0.02, 4), mats.cabinFloor);
    cabinFloor.position.set(2.55, 0.16, -0.35);
    cabinFloor.receiveShadow = true;
    trainGroup.add(cabinFloor);

    // Far Wall (z = -1.98) with 4 Large Panoramic Windows + Pull-Down Shades
    const wallLower = new THREE.Mesh(Utils.createRoundedBoxGeometry(9.4, 0.68, 0.16, 0.03, 4), mats.cabinInteriorWall);
    wallLower.position.set(2.55, 0.52, -1.98);
    wallLower.receiveShadow = true;
    wallLower.castShadow = true;
    trainGroup.add(wallLower);

    const wallUpper = new THREE.Mesh(Utils.createRoundedBoxGeometry(9.4, 0.42, 0.18, 0.04, 4), mats.shinkansenIvory);
    wallUpper.position.set(2.55, 2.04, -1.96);
    wallUpper.castShadow = true;
    trainGroup.add(wallUpper);

    // Window Pillars, Glass Panes & Interactive Roller Shades
    const windowCentersX = [-0.25, 1.65, 3.55, 5.45];
    const windowShades = [];
    for (let px of [-1.25, 0.70, 2.60, 4.50, 6.55]) {
      const wPillar = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.42, 1.12, 0.18, 0.04, 4), mats.cabinInteriorWall);
      wPillar.position.set(px, 1.34, -1.98);
      wPillar.castShadow = true;
      wPillar.receiveShadow = true;
      trainGroup.add(wPillar);
    }
    for (let i = 0; i < windowCentersX.length; i++) {
      const wx = windowCentersX[i];
      const pane = new THREE.Mesh(Utils.createRoundedBoxGeometry(1.52, 0.96, 0.04, 0.015, 3), mats.windowGlass);
      pane.position.set(wx, 1.34, -1.98);
      pane.userData.interactiveKind = 'WINDOW_PANE';
      pane.userData.windowIndex = i;
      trainGroup.add(pane);

      const shade = new THREE.Mesh(Utils.createRoundedBoxGeometry(1.46, 0.88, 0.03, 0.01, 3), mats.windowShade);
      shade.position.set(wx, 1.74, -1.92);
      shade.scale.y = 0.14; // Rolled up initially so scenic mountains show clearly!
      shade.userData.pulledDown = false;
      shade.userData.baseTopY = 1.80;
      shade.userData.interactiveKind = 'WINDOW_SHADE';
      trainGroup.add(shade);
      windowShades.push(shade);
    }

    // Rear Cabin Bulkhead (x = 7.15) with Connecting Automatic Gangway Door
    const rearWall = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.22, 2.15, 3.36, 0.04, 4), mats.cabinInteriorWall);
    rearWall.position.set(7.15, 1.24, -0.35);
    rearWall.receiveShadow = true;
    rearWall.castShadow = true;
    trainGroup.add(rearWall);

    // Vestibule Boarding Doorway Frame & Animated Sliding Shinkansen Door (x = -1.55)
    const doorArchTop = new THREE.Mesh(Utils.createRoundedBoxGeometry(1.35, 0.34, 0.22, 0.04, 4), mats.shinkansenIvory);
    doorArchTop.position.set(-1.55, 2.02, 1.32);
    trainGroup.add(doorArchTop);

    // Sliding Boarding Door at Platform Side (positioned along x = -2.05 entrance threshold so gorilla walks right through!)
    const boardingPartitionBack = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.18, 2.05, 1.10, 0.03, 4), mats.shinkansenIvory);
    boardingPartitionBack.position.set(-2.05, 1.18, -1.45);
    boardingPartitionBack.castShadow = true;
    trainGroup.add(boardingPartitionBack);

    const boardingPartitionFront = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.18, 2.05, 0.72, 0.03, 4), mats.shinkansenIvory);
    boardingPartitionFront.position.set(-2.05, 1.18, 1.02);
    boardingPartitionFront.castShadow = true;
    trainGroup.add(boardingPartitionFront);

    // Sliding Door Panel across entrance opening (z = -0.90 .. +0.65, open slides to z = -1.55, closed slides to z = -0.15)
    const slidingDoorMesh = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.11, 1.88, 1.48, 0.03, 4), mats.shinkansenIvory);
    slidingDoorMesh.position.set(-2.02, 1.12, -1.55); // Open at start!
    slidingDoorMesh.castShadow = true;
    const doorStripe = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.13, 0.22, 1.46, 0.02, 3), mats.shinkansenBlue);
    doorStripe.position.y = -0.45;
    slidingDoorMesh.add(doorStripe);
    const doorWindow = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.13, 0.58, 0.56, 0.02, 3), mats.windowGlass);
    doorWindow.position.y = 0.32;
    slidingDoorMesh.add(doorWindow);
    trainGroup.add(slidingDoorMesh);

    // Doorway Caution / Departure Lamp right above the boarding door
    const doorCautionLamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 18), mats.beaconTidy);
    doorCautionLamp.position.set(-2.08, 2.12, -0.15);
    trainGroup.add(doorCautionLamp);

    // Overhead Luggage Shelf along Far Wall (y = 1.70, z = -1.46, x = 0.4 .. 6.4)
    const rackShelf = new THREE.Mesh(Utils.createRoundedBoxGeometry(6.35, 0.06, 0.78, 0.02, 4), mats.cabinInteriorWall);
    rackShelf.position.set(3.40, 1.70, -1.48);
    rackShelf.castShadow = true;
    rackShelf.receiveShadow = true;
    trainGroup.add(rackShelf);

    // InstancedMesh #2: 64 Brushed Metal Rack Lip Rails, Brackets & Cabin Rivets
    const bracketCount = 64;
    const bracketGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.76, 24);
    const bracketInst = new THREE.InstancedMesh(bracketGeo, mats.rackMetal, bracketCount);
    let bIdx = 0;
    // Longitudinal front guard rails
    for (let i = 0; i < 8 && bIdx < bracketCount; i++) {
      dummy.position.set(0.65 + i * 0.78, 1.75, -1.10);
      dummy.rotation.set(0, 0, Math.PI * 0.5);
      dummy.scale.set(1, 1.05, 1);
      dummy.updateMatrix();
      bracketInst.setMatrixAt(bIdx++, dummy.matrix);
    }
    // Cross bars along overhead rack
    while (bIdx < bracketCount) {
      const k = bIdx - 8;
      dummy.position.set(0.45 + (k / 56) * 6.0, 1.72, -1.48);
      dummy.rotation.set(Math.PI * 0.5, 0, 0);
      dummy.scale.set(0.7, 0.98, 0.7);
      dummy.updateMatrix();
      bracketInst.setMatrixAt(bIdx++, dummy.matrix);
    }
    bracketInst.instanceMatrix.needsUpdate = true;
    trainGroup.add(bracketInst);

    // =========================================================================
    // SEATS & FELLOW PASSENGERS (3 Open Candidate Seats: 1A, 2A, 3W + Occupied Seats)
    // =========================================================================
    const seats = {};
    const seatSpecs = [
      // Row 1 (x = 1.45): 1W occupied by passenger, 1A OPEN AISLE SEAT
      { id: '1W', x: 1.45, z: -1.36, type: 'WINDOW', playable: false, vip: false },
      { id: '1A', x: 1.45, z: -0.60, type: 'AISLE',  playable: true,  vip: false },
      // Row 2 (x = 3.35): 2W occupied by passenger, 2A OPEN MID AISLE SEAT
      { id: '2W', x: 3.35, z: -1.36, type: 'WINDOW', playable: false, vip: false },
      { id: '2A', x: 3.35, z: -0.60, type: 'AISLE',  playable: true,  vip: false },
      // Row 3 (x = 5.45): 3W OPEN VIP WIDE PANORAMIC WINDOW SEAT! (Extra legroom, wide plush!)
      { id: '3W', x: 5.45, z: -1.28, type: 'WINDOW', playable: true,  vip: true  },
      // Foreground cutaway row (+Z side, x = 1.45, 3.35, 5.45 at z = +0.92) occupied by fellow passengers for cabin richness
      { id: 'FG1', x: 1.45, z: +0.92, type: 'NEAR', playable: false, vip: false },
      { id: 'FG2', x: 3.35, z: +0.92, type: 'NEAR', playable: false, vip: false },
      { id: 'FG3', x: 5.45, z: +0.92, type: 'NEAR', playable: false, vip: false }
    ];

    for (let i = 0; i < seatSpecs.length; i++) {
      const sp = seatSpecs[i];
      const sGrp = new THREE.Group();
      sGrp.position.set(sp.x, 0.20, sp.z);
      const seatW = sp.vip ? 0.86 : 0.64;
      const seatMat = sp.vip ? mats.seatWindowVip : mats.seatPlushTeal;

      const pedestal = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.42, 0.22, seatW * 0.78, 0.03, 3), mats.gateSteel);
      pedestal.position.y = 0.11;
      sGrp.add(pedestal);

      const cushion = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.58, 0.13, seatW, 0.04, 4), seatMat);
      cushion.position.y = 0.26;
      cushion.castShadow = true;
      cushion.receiveShadow = true;
      sGrp.add(cushion);

      const backrestPivot = new THREE.Group();
      backrestPivot.position.set(-0.22, 0.30, 0);
      backrestPivot.rotation.z = 0.14; // Backrest on -X side so seats face +X toward the aerodynamic Shinkansen nose!
      sGrp.add(backrestPivot);

      const backrest = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.14, 0.74, seatW * 0.96, 0.045, 4), seatMat);
      backrest.position.y = 0.36;
      backrest.castShadow = true;
      backrest.receiveShadow = true;
      backrestPivot.add(backrest);

      const headrest = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.155, 0.22, seatW * 0.76, 0.03, 3), mats.seatHeadrestCover);
      headrest.position.y = 0.64;
      backrestPivot.add(headrest);

      const tray = new THREE.Mesh(Utils.createRoundedBoxGeometry(0.30, 0.03, seatW * 0.76, 0.012, 3), mats.cabinInteriorWall);
      tray.position.set(0.36, 0.56, 0);
      sGrp.add(tray);

      sGrp.add(createContactShadowMesh(mats, 0.74, seatW + 0.16, 0.004));

      // Golden seat invitation ring (shown in Stage 3 when seat is free)
      let inviteRing = null;
      if (sp.playable) {
        inviteRing = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.032, 16, 32), mats.beaconSeatInvite);
        inviteRing.rotation.x = Math.PI * 0.5;
        inviteRing.position.set(-0.04, 0.36, 0);
        inviteRing.visible = false;
        sGrp.add(inviteRing);
      }

      cushion.userData.seatId = sp.id;
      trainGroup.add(sGrp);

      seats[sp.id] = {
        id: sp.id,
        x: sp.x,
        z: sp.z,
        type: sp.type,
        playable: sp.playable,
        vip: sp.vip,
        occupiedByLuggage: false,
        occupiedByPassenger: !sp.playable,
        group: sGrp,
        cushion,
        backrestPivot,
        inviteRing
      };
    }

    // InstancedMesh #3: Peaceful Rounded Fellow Passengers in the 5 non-playable seats (10 parts: 5 torsos + 5 heads)
    const nonPlayableSeats = seatSpecs.filter((s) => !s.playable);
    const passBodyInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.14, 0.17, 0.44, 24),
      mats.passengerCloth,
      nonPlayableSeats.length
    );
    const passHeadInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.135, 24, 18),
      mats.cabinInteriorWall,
      nonPlayableSeats.length
    );
    passBodyInst.castShadow = true;
    passHeadInst.castShadow = true;
    for (let i = 0; i < nonPlayableSeats.length; i++) {
      const ps = nonPlayableSeats[i];
      dummy.position.set(ps.x - 0.03, 0.72, ps.z);
      dummy.rotation.set(0, 0, -0.08);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      passBodyInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(ps.x, 1.06, ps.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      passHeadInst.setMatrixAt(i, dummy.matrix);
    }
    passBodyInst.instanceMatrix.needsUpdate = true;
    passHeadInst.instanceMatrix.needsUpdate = true;
    trainGroup.add(passBodyInst, passHeadInst);

    // =========================================================================
    // 13 INTERACTIVE 3D DROP SLOTS FOR THE 6 LUGGAGE ITEMS
    // =========================================================================
    const dropSlotSpecs = [
      // 4 Overhead Rack Tidy Slots
      { id: 'RACK_1', x: 1.15, y: 1.76, z: -1.46, zone: 'RACK',  tidy: true,  maxStable: 2, seatRef: null },
      { id: 'RACK_2', x: 2.55, y: 1.76, z: -1.46, zone: 'RACK',  tidy: true,  maxStable: 2, seatRef: null },
      { id: 'RACK_3', x: 3.95, y: 1.76, z: -1.46, zone: 'RACK',  tidy: true,  maxStable: 2, seatRef: null },
      { id: 'RACK_4', x: 5.35, y: 1.76, z: -1.46, zone: 'RACK',  tidy: true,  maxStable: 2, seatRef: null },
      // 2 Under-Seat / Side Cubby Tidy Slots
      { id: 'CUBBY_1', x: 2.35, y: 0.22, z: -1.42, zone: 'TIDY', tidy: true,  maxStable: 2, seatRef: null },
      { id: 'CUBBY_2', x: 4.45, y: 0.22, z: -1.42, zone: 'TIDY', tidy: true,  maxStable: 2, seatRef: null },
      // 2 Window Sill / Tray Tidy Slots
      { id: 'TRAY_2A', x: 3.00, y: 0.78, z: -0.60, zone: 'TIDY', tidy: true,  maxStable: 1, seatRef: null },
      { id: 'TRAY_3W', x: 5.05, y: 0.80, z: -1.62, zone: 'TIDY', tidy: true,  maxStable: 2, seatRef: null },
      // 3 Seat Cushion Slots (placing a bag here occupies & blocks that seat!)
      { id: 'SEAT_1A', x: 1.42, y: 0.54, z: -0.60, zone: 'SEAT', tidy: false, maxStable: 2, seatRef: '1A' },
      { id: 'SEAT_2A', x: 3.32, y: 0.54, z: -0.60, zone: 'SEAT', tidy: false, maxStable: 2, seatRef: '2A' },
      { id: 'SEAT_3W', x: 5.40, y: 0.54, z: -1.28, zone: 'SEAT', tidy: false, maxStable: 2, seatRef: '3W' },
      // 2 Cabin Aisle Floor Slots (placing >= 3 bags across aisle slots triggers overload blockage!)
      { id: 'AISLE_1', x: 1.85, y: 0.21, z: +0.16, zone: 'AISLE', tidy: false, maxStable: 2, seatRef: null },
      { id: 'AISLE_2', x: 3.75, y: 0.21, z: +0.16, zone: 'AISLE', tidy: false, maxStable: 2, seatRef: null }
    ];

    const dropSlots = [];
    const ringGeo = new THREE.TorusGeometry(0.22, 0.028, 16, 28);
    ringGeo.rotateX(Math.PI * 0.5);
    const hitSphereGeo = new THREE.SphereGeometry(0.36, 16, 12);
    const hitInvisibleMat = new THREE.MeshBasicMaterial({ visible: false });

    for (let i = 0; i < dropSlotSpecs.length; i++) {
      const sp = dropSlotSpecs[i];
      const ring = new THREE.Mesh(ringGeo, sp.tidy ? mats.beaconTidy : mats.beaconClutter);
      ring.position.set(sp.x, sp.y + 0.04, sp.z);
      ring.visible = false;
      trainGroup.add(ring);

      const hitProxy = new THREE.Mesh(hitSphereGeo, hitInvisibleMat);
      hitProxy.position.set(sp.x, sp.y + 0.12, sp.z);
      hitProxy.userData.dropSlotId = sp.id;
      trainGroup.add(hitProxy);

      dropSlots.push(Object.assign({}, sp, {
        items: [],
        ring,
        hitProxy
      }));
    }

    // 6 Luggage Meshes
    const luggageItems = createLuggageItemMeshes(mats);
    for (let i = 0; i < luggageItems.length; i++) {
      luggageItems[i].mesh.userData.luggageIndex = i;
      const sh = createContactShadowMesh(mats, 0.44, 0.44, 0.003);
      luggageItems[i].contactShadow = sh;
      worldGroup.add(sh);
      worldGroup.add(luggageItems[i].mesh);
    }

    // =========================================================================
    // EXTERIOR 3D SCENIC LANDSCAPE OUTSIDE WINDOWS (z: -3.2 .. -46.0)
    // =========================================================================
    const sceneryGroup = new THREE.Group();
    worldGroup.add(sceneryGroup);

    const meadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(140, 52), mats.scenicGrass);
    meadowMesh.rotation.x = -Math.PI * 0.5;
    meadowMesh.position.set(0, -0.34, -26);
    meadowMesh.receiveShadow = true;
    sceneryGroup.add(meadowMesh);

    // Sparkling Scenic River
    const riverMesh = new THREE.Mesh(new THREE.PlaneGeometry(140, 5.2, 48, 8), mats.scenicRiver);
    riverMesh.rotation.x = -Math.PI * 0.5;
    riverMesh.position.set(0, -0.28, -9.8);
    sceneryGroup.add(riverMesh);

    // Majestic 3D Mt. Fuji on Horizon (LatheGeometry volcanic slope + snow cap)
    const fujiPts = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const r = 1.6 + Math.pow(1 - t, 1.55) * 15.5;
      fujiPts.push(new THREE.Vector2(r, t * 9.8));
    }
    const fujiMount = new THREE.Mesh(new THREE.LatheGeometry(fujiPts, 36), mats.scenicRock);
    fujiMount.position.set(3.5, -0.5, -42.0);
    sceneryGroup.add(fujiMount);

    const snowPts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const r = 1.58 + Math.pow(1 - t, 1.45) * 4.6;
      snowPts.push(new THREE.Vector2(r, t * 3.4));
    }
    const fujiSnow = new THREE.Mesh(new THREE.LatheGeometry(snowPts, 36), mats.fujiSnow);
    fujiSnow.position.set(3.5, 5.95, -42.0);
    sceneryGroup.add(fujiSnow);

    // InstancedMesh #4: 72 Scrolling Cedar Trees (Foliage Cones + Trunks)
    const treeCount = 72;
    const treeSpanX = 72.0;
    const treeFoliageInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.68, 2.2, 24), mats.treeFoliage, treeCount);
    const treeTrunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.16, 0.85, 24), mats.bambooTube, treeCount);
    treeFoliageInst.castShadow = true;
    const rngScene = Utils.createPRNG(20261230);
    const treeRecords = [];
    for (let i = 0; i < treeCount; i++) {
      const tx = -36 + (i / treeCount) * treeSpanX + (rngScene() - 0.5) * 0.8;
      const tz = i % 2 === 0 ? (-5.2 - rngScene() * 3.2) : (-13.5 - rngScene() * 8.5);
      const sc = 0.78 + rngScene() * 0.68;
      treeRecords.push({ baseX: tx, z: tz, scale: sc });
    }
    sceneryGroup.add(treeFoliageInst, treeTrunkInst);

    // InstancedMesh #5: 48 Riverbank Boulders & Railway Catenary Poles
    const rockCount = 48;
    const rockInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 24, 18), mats.scenicRock, rockCount);
    const rockRecords = [];
    for (let i = 0; i < rockCount; i++) {
      const rx = -36 + (i / rockCount) * treeSpanX;
      const rz = i % 3 === 0 ? -7.0 : -12.6 - (rngScene() * 1.4);
      const sx = 0.8 + rngScene() * 1.1;
      const sy = 0.5 + rngScene() * 0.5;
      rockRecords.push({ baseX: rx, z: rz, sx, sy });
    }
    sceneryGroup.add(rockInst);

    let scrollOffset = 0;
    function updateSceneryScroll(dt, speed, time) {
      scrollOffset = (scrollOffset + speed * dt) % treeSpanX;

      // Animate river texture UVs
      if (mats.scenicRiver.map) {
        mats.scenicRiver.map.offset.x = (time * 0.06 + scrollOffset * 0.04) % 1;
        mats.scenicRiver.bumpMap.offset.x = mats.scenicRiver.map.offset.x;
      }

      for (let i = 0; i < treeCount; i++) {
        const rec = treeRecords[i];
        let x = rec.baseX - scrollOffset;
        if (x < -36) x += treeSpanX;
        dummy.position.set(x, 0.08 * rec.scale, rec.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(rec.scale, rec.scale, rec.scale);
        dummy.updateMatrix();
        treeTrunkInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, 1.25 * rec.scale, rec.z);
        dummy.updateMatrix();
        treeFoliageInst.setMatrixAt(i, dummy.matrix);
      }
      treeTrunkInst.instanceMatrix.needsUpdate = true;
      treeFoliageInst.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < rockCount; i++) {
        const rec = rockRecords[i];
        let x = rec.baseX - scrollOffset;
        if (x < -36) x += treeSpanX;
        dummy.position.set(x, -0.18, rec.z);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.set(rec.sx, rec.sy, rec.sx * 0.85);
        dummy.updateMatrix();
        rockInst.setMatrixAt(i, dummy.matrix);
      }
      rockInst.instanceMatrix.needsUpdate = true;
    }

    updateSceneryScroll(0, 0, 0);

    return {
      worldGroup,
      stationGroup,
      trainGroup,
      trolleyGroup,
      ticketGates,
      signalLamp,
      slidingDoorMesh,
      doorCautionLamp,
      windowShades,
      seats,
      dropSlots,
      luggageItems,
      updateSceneryScroll
    };
  }

  global.WorldSceneBuilder = {
    buildWorldScene
  };
})(typeof window !== 'undefined' ? window : globalThis);
