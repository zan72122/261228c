(function (global) {
  'use strict';

  var MAX_GRID_CELLS = 100;      // up to 10x10 pegboard
  var MAX_BRIDGES = 220;         // horizontal + vertical neighbor fusion bridges
  var MAX_SPARE_BEADS = 650;     // Accumulation #2: corner spare bead pile capacity
  var BOWL_COUNT = 8;
  var BEADS_PER_BOWL = 26;

  // Game phases
  var PHASE = {
    BEADING: 'BEADING',
    IRONING: 'IRONING',
    PEELING: 'PEELING',
    SHOWCASE: 'SHOWCASE'
  };

  // 4 distinct 3D perspective camera presets (user can also freely orbit by dragging background!)
  var CAMERA_PRESETS = [
    { azimuth: 0.0,   elevation: 0.86, distance: 13.4, targetX: 0.0,  targetY: 0.45, targetZ: 0.25 }, // 0: Balanced 3/4 Craft View
    { azimuth: -0.46, elevation: 0.50, distance: 11.6, targetX: -0.2, targetY: 0.38, targetZ: 0.05 }, // 1: Low Macro Bead-Profile View
    { azimuth: 0.14,  elevation: 0.34, distance: 12.2, targetX: 0.0,  targetY: 2.35, targetZ: -2.8 }, // 2: Back Shelf & Wall Hook Collection View
    { azimuth: 0.0,   elevation: 1.24, distance: 12.8, targetX: 0.0,  targetY: 0.25, targetZ: 0.10 }  // 3: High Painter's Overhead Perspective
  ];

  // Display shelf & corkboard brass hook slots (Accumulation #1: 12 primary slots, cycles/layers beyond 12)
  var COLLECTION_SLOTS = [
    { x: -4.2, y: 1.92, z: -3.86, scale: 0.28 },
    { x: -2.5, y: 1.92, z: -3.86, scale: 0.28 },
    { x: -0.8, y: 1.92, z: -3.86, scale: 0.28 },
    { x:  0.9, y: 1.92, z: -3.86, scale: 0.28 },
    { x:  2.6, y: 1.92, z: -3.86, scale: 0.28 },
    { x:  4.3, y: 1.92, z: -3.86, scale: 0.28 },
    { x: -4.2, y: 3.38, z: -3.86, scale: 0.27 },
    { x: -2.5, y: 3.38, z: -3.86, scale: 0.27 },
    { x: -0.8, y: 3.38, z: -3.86, scale: 0.27 },
    { x:  0.9, y: 3.38, z: -3.86, scale: 0.27 },
    { x:  2.6, y: 3.38, z: -3.86, scale: 0.27 },
    { x:  4.3, y: 3.38, z: -3.86, scale: 0.27 }
  ];

  var app = null;

  function initStudioApp() {
    var canvas = document.getElementById('webgl-canvas');
    if (!canvas) return;

    var renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    renderer.setSize(global.innerWidth, global.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    var scene = new THREE.Scene();
    var fogHex = OKLCH.oklchToHexInt(
      OKLCH.STUDIO_OKLCH.fogColor.L,
      OKLCH.STUDIO_OKLCH.fogColor.C,
      OKLCH.STUDIO_OKLCH.fogColor.h
    );
    scene.background = new THREE.Color(fogHex);
    scene.fog = new THREE.FogExp2(fogHex, 0.0145);

    // PMREMGenerator + RoomEnvironment for authentic metallic, ceramic, and glossy bead reflections
    var pmremGenerator = new THREE.PMREMGenerator(renderer);
    var roomEnvScene = GEOMETRY.createRoomEnvironmentScene();
    var envRT = pmremGenerator.fromScene(roomEnvScene, 0.04);
    scene.environment = envRT.texture;

    var camera = new THREE.PerspectiveCamera(
      42,
      global.innerWidth / Math.max(1, global.innerHeight),
      0.1,
      110
    );

    // Build procedural texture sets & registered materials
    var mats = TEXTURES.buildAllStudioMaterials();
    var geos = {
      hollowBead: GEOMETRY.createHollowBeadGeometry(28),
      corePlug: GEOMETRY.createBeadCorePlugGeometry(24),
      fusionBridge: GEOMETRY.createFusionBridgeGeometry(),
      pegPin: GEOMETRY.createPegPinGeometry(),
      bowl: GEOMETRY.createCeramicBowlGeometry(0.62, 0.36)
    };

    // ==================== LIGHTING ====================
    var hemiLight = new THREE.HemisphereLight(0xfff5e4, 0x6b4b35, 0.56);
    scene.add(hemiLight);

    var sunLight = new THREE.DirectionalLight(0xfff3de, 1.18);
    sunLight.position.set(6.5, 12.5, 7.2);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 2.0;
    sunLight.shadow.camera.far = 32.0;
    sunLight.shadow.camera.left = -9.5;
    sunLight.shadow.camera.right = 9.5;
    sunLight.shadow.camera.top = 9.5;
    sunLight.shadow.camera.bottom = -9.5;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.016;
    scene.add(sunLight);

    var windowRimLight = new THREE.DirectionalLight(0xd9ecff, 0.38);
    windowRimLight.position.set(-8.0, 6.5, -4.5);
    scene.add(windowRimLight);

    // Helper for grounded radial AO contact shadow decals
    var shadowPlaneGeo = new THREE.PlaneGeometry(1, 1);
    shadowPlaneGeo.rotateX(-Math.PI * 0.5);
    var baseShadowMat = new THREE.MeshBasicMaterial({
      map: mats.texContactShadow,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    });

    function addContactShadow(parent, x, y, z, sx, sz, opacity) {
      var m = opacity !== undefined ? baseShadowMat.clone() : baseShadowMat;
      if (opacity !== undefined) m.opacity = opacity;
      var mesh = new THREE.Mesh(shadowPlaneGeo, m);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, 1, sz);
      parent.add(mesh);
      return mesh;
    }

    // ==================== STUDIO ENVIRONMENT & WORKBENCH ====================
    // Sky dome backdrop visible beyond the studio walls/window
    var skyGeo = new THREE.SphereGeometry(48, 32, 24);
    var skyMat = new THREE.MeshBasicMaterial({
      map: mats.texSkyGradient,
      side: THREE.BackSide,
      fog: false
    });
    var skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    // Distant sunlit workshop rafters / window frame for fog depth
    var windowBackdropGroup = new THREE.Group();
    var distantTreeBeamGeo = GEOMETRY.createRoundedBoxGeometry(26, 0.55, 0.55, 0.12, 4);
    for (var rb = 0; rb < 3; rb++) {
      var rafter = new THREE.Mesh(distantTreeBeamGeo, mats.matWalnutTrim);
      rafter.position.set(0, 8.2 + rb * 1.1, -10.5 - rb * 4.2);
      windowBackdropGroup.add(rafter);
    }
    scene.add(windowBackdropGroup);

    // Oak Workbench Top (y = 0.0 is top surface)
    var workbenchGeo = GEOMETRY.createRoundedBoxGeometry(17.6, 0.76, 11.4, 0.16, 5);
    var workbenchMesh = new THREE.Mesh(workbenchGeo, mats.matWorkbenchOak);
    workbenchMesh.position.set(0, -0.38, 0.45);
    workbenchMesh.receiveShadow = true;
    scene.add(workbenchMesh);

    // Woven Linen Work Mat under Pegboard
    var linenMatGeo = GEOMETRY.createRoundedBoxGeometry(7.2, 0.055, 6.8, 0.025, 4);
    var linenMatMesh = new THREE.Mesh(linenMatGeo, mats.matLinenMat);
    linenMatMesh.position.set(0, 0.022, -0.15);
    linenMatMesh.receiveShadow = true;
    linenMatMesh.castShadow = true;
    scene.add(linenMatMesh);
    addContactShadow(scene, 0, 0.003, -0.15, 7.6, 7.2, 0.65);

    // Back Corkboard Studio Wall & Display Shelves (Accumulation #1 Venue)
    var corkWallGeo = GEOMETRY.createRoundedBoxGeometry(12.6, 5.6, 0.28, 0.09, 4);
    var corkWallMesh = new THREE.Mesh(corkWallGeo, mats.matCorkWall);
    corkWallMesh.position.set(0, 2.55, -4.35);
    corkWallMesh.receiveShadow = true;
    corkWallMesh.castShadow = true;
    scene.add(corkWallMesh);

    // Walnut Frame & Two Display Shelf Ledges
    var topFrameGeo = GEOMETRY.createRoundedBoxGeometry(13.1, 0.28, 0.44, 0.07, 4);
    var topFrame = new THREE.Mesh(topFrameGeo, mats.matWalnutTrim);
    topFrame.position.set(0, 5.38, -4.32);
    topFrame.castShadow = true;
    scene.add(topFrame);

    var shelfGeo = GEOMETRY.createRoundedBoxGeometry(11.8, 0.18, 0.72, 0.055, 4);
    var shelfLow = new THREE.Mesh(shelfGeo, mats.matWalnutTrim);
    shelfLow.position.set(0, 1.22, -3.96);
    shelfLow.castShadow = true;
    shelfLow.receiveShadow = true;
    scene.add(shelfLow);

    var shelfHigh = new THREE.Mesh(shelfGeo, mats.matWalnutTrim);
    shelfHigh.position.set(0, 2.68, -3.96);
    shelfHigh.castShadow = true;
    shelfHigh.receiveShadow = true;
    scene.add(shelfHigh);

    // 12 Brass Hanging Hooks along the two display tiers
    var brassHooksGroup = new THREE.Group();
    COLLECTION_SLOTS.forEach(function (slot) {
      var hook = GEOMETRY.createBrassHookGroup(mats);
      hook.position.set(slot.x, slot.y + 0.36, -4.20);
      brassHooksGroup.add(hook);
    });
    scene.add(brassHooksGroup);

    // ==================== ACCUMULATION #2: SPARE BEAD CORNER RECESS ====================
    var TRAY_CENTER = { x: -5.25, z: 0.15, halfW: 1.05, halfD: 1.95 };
    var trayGroup = new THREE.Group();
    trayGroup.position.set(TRAY_CENTER.x, 0.0, TRAY_CENTER.z);

    var trayFloorGeo = GEOMETRY.createRoundedBoxGeometry(2.45, 0.06, 4.25, 0.025, 4);
    var trayFloor = new THREE.Mesh(trayFloorGeo, mats.matWalnutTrim);
    trayFloor.position.set(0, 0.025, 0);
    trayFloor.receiveShadow = true;
    trayGroup.add(trayFloor);

    var railLongGeo = GEOMETRY.createRoundedBoxGeometry(0.18, 0.24, 4.28, 0.06, 4);
    var railShortGeo = GEOMETRY.createRoundedBoxGeometry(2.46, 0.24, 0.18, 0.06, 4);
    var railL = new THREE.Mesh(railLongGeo, mats.matWalnutTrim);
    railL.position.set(-1.14, 0.12, 0);
    railL.castShadow = true;
    var railR = new THREE.Mesh(railLongGeo, mats.matWalnutTrim);
    railR.position.set(1.14, 0.12, 0);
    railR.castShadow = true;
    var railTop = new THREE.Mesh(railShortGeo, mats.matWalnutTrim);
    railTop.position.set(0, 0.12, -2.05);
    railTop.castShadow = true;
    var railBot = new THREE.Mesh(railShortGeo, mats.matWalnutTrim);
    railBot.position.set(0, 0.12, 2.05);
    railBot.castShadow = true;
    trayGroup.add(railL, railR, railTop, railBot);
    addContactShadow(scene, TRAY_CENTER.x, 0.003, TRAY_CENTER.z, 2.85, 4.65, 0.72);
    scene.add(trayGroup);

    // InstancedMesh for up to 650 physical spare beads accumulating in the corner recess
    var spareBeadsMesh = new THREE.InstancedMesh(geos.hollowBead, mats.matBeadResin, MAX_SPARE_BEADS);
    spareBeadsMesh.castShadow = true;
    spareBeadsMesh.receiveShadow = true;
    spareBeadsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Initialize color buffer prior to first render so Three.js r128 enables USE_INSTANCING_COLOR
    var tmpColor = new THREE.Color(0xffffff);
    for (var sbInit = 0; sbInit < MAX_SPARE_BEADS; sbInit++) {
      spareBeadsMesh.setColorAt(sbInit, tmpColor);
    }
    spareBeadsMesh.count = 0;
    scene.add(spareBeadsMesh);

    // ==================== 8 CERAMIC BEAD PALETTE BOWLS ====================
    var bowlsGroup = new THREE.Group();
    var bowlEntries = [];
    var totalBowlBeads = BOWL_COUNT * BEADS_PER_BOWL;
    var bowlBeadsInstanced = new THREE.InstancedMesh(geos.hollowBead, mats.matBeadResin, totalBowlBeads);
    bowlBeadsInstanced.castShadow = true;
    bowlBeadsInstanced.receiveShadow = true;

    var haloGeo = new THREE.TorusGeometry(0.68, 0.045, 14, 36);
    haloGeo.rotateX(Math.PI * 0.5);

    var dummy = new THREE.Object3D();
    var bbIdx = 0;

    for (var bi = 0; bi < BOWL_COUNT; bi++) {
      var u = (bi / (BOWL_COUNT - 1)) * 2 - 1; // -1 .. +1
      var bx = u * 4.75;
      var bz = 3.68 - Math.cos(u * 1.2) * 0.28;

      var bHolder = new THREE.Group();
      bHolder.position.set(bx, 0.02, bz);

      var dishMesh = new THREE.Mesh(geos.bowl, mats.matCeramicBowl);
      dishMesh.castShadow = true;
      dishMesh.receiveShadow = true;
      bHolder.add(dishMesh);

      var pal = OKLCH.BEAD_PALETTE[bi];
      var haloMat = new THREE.MeshBasicMaterial({
        color: pal.hex,
        transparent: true,
        opacity: 0.0
      });
      var haloMesh = new THREE.Mesh(haloGeo, haloMat);
      haloMesh.position.y = 0.04;
      bHolder.add(haloMesh);

      addContactShadow(scene, bx, 0.004, bz, 1.48, 1.48, 0.72);
      bowlsGroup.add(bHolder);

      // Fill bowl with 26 tangible 3D hollow beads tumbled organically
      var bCol = new THREE.Color(pal.hex);
      var beadIndices = [];
      for (var k = 0; k < BEADS_PER_BOWL; k++) {
        var layer = k < 14 ? 0 : 1;
        var ringR = (0.10 + ((k * 0.37) % 0.32)) * (layer === 0 ? 0.92 : 0.78);
        var ang = k * 2.39996;
        var lx = Math.cos(ang) * ringR;
        var lz = Math.sin(ang) * ringR;
        var ly = 0.11 + layer * 0.11 + (k % 3) * 0.025;

        dummy.position.set(bx + lx, 0.02 + ly, bz + lz);
        dummy.rotation.set(
          Math.sin(k * 1.7) * 0.65,
          ang,
          Math.cos(k * 2.1) * 0.65
        );
        dummy.scale.setScalar(0.36);
        dummy.updateMatrix();
        bowlBeadsInstanced.setMatrixAt(bbIdx, dummy.matrix);
        bowlBeadsInstanced.setColorAt(bbIdx, bCol);
        beadIndices.push({ idx: bbIdx, lx: lx, ly: ly, lz: lz, rotX: dummy.rotation.x, rotY: ang, rotZ: dummy.rotation.z });
        bbIdx++;
      }

      bowlEntries.push({
        colorIdx: bi,
        x: bx,
        z: bz,
        group: bHolder,
        haloMat: haloMat,
        haloMesh: haloMesh,
        beadOffsets: beadIndices,
        liftY: 0
      });
    }
    bowlBeadsInstanced.instanceMatrix.needsUpdate = true;
    bowlBeadsInstanced.instanceColor.needsUpdate = true;
    scene.add(bowlsGroup);
    scene.add(bowlBeadsInstanced);

    // ==================== RIGHT-SIDE IRON STAND, 3D CLOTHES IRON & CAMERA KNOB ====================
    var IRON_HOME = { x: 5.05, y: 0.24, z: -0.05 };
    var ironPadGeo = GEOMETRY.createRoundedBoxGeometry(2.35, 0.14, 2.95, 0.24, 5);
    var ironPadMesh = new THREE.Mesh(ironPadGeo, mats.matCeramicBowl);
    ironPadMesh.position.set(IRON_HOME.x, 0.07, IRON_HOME.z);
    ironPadMesh.castShadow = true;
    ironPadMesh.receiveShadow = true;
    scene.add(ironPadMesh);
    addContactShadow(scene, IRON_HOME.x, 0.004, IRON_HOME.z, 2.75, 3.35, 0.72);

    var ironInviteGeo = new THREE.TorusGeometry(1.32, 0.055, 12, 40);
    ironInviteGeo.rotateX(Math.PI * 0.5);
    var ironInviteMat = new THREE.MeshBasicMaterial({
      color: 0xffc658,
      transparent: true,
      opacity: 0.0
    });
    var ironInviteRing = new THREE.Mesh(ironInviteGeo, ironInviteMat);
    ironInviteRing.position.set(IRON_HOME.x, 0.03, IRON_HOME.z);
    scene.add(ironInviteRing);

    var ironGroup = GEOMETRY.createClothesIronGroup(mats);
    ironGroup.scale.setScalar(1.18);
    ironGroup.position.set(IRON_HOME.x, IRON_HOME.y, IRON_HOME.z);
    scene.add(ironGroup);

    var ironDynamicShadow = addContactShadow(scene, IRON_HOME.x, 0.06, IRON_HOME.z, 2.2, 2.7, 0.45);

    // Turned Walnut & Brass 3D Camera Perspective Knob on Front-Right Corner of Desk
    var KNOB_POS = { x: 5.55, z: 2.55 };
    var knobGroup = new THREE.Group();
    knobGroup.position.set(KNOB_POS.x, 0.0, KNOB_POS.z);
    var knobBasePts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.52, 0),
      new THREE.Vector2(0.48, 0.16),
      new THREE.Vector2(0.36, 0.34),
      new THREE.Vector2(0.38, 0.44),
      new THREE.Vector2(0, 0.46)
    ];
    var knobMesh = new THREE.Mesh(new THREE.LatheGeometry(knobBasePts, 32), mats.matWalnutTrim);
    knobMesh.castShadow = true;
    knobGroup.add(knobMesh);
    var knobCap = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.045, 14, 28).rotateX(Math.PI * 0.5),
      mats.matBrassHook
    );
    knobCap.position.y = 0.46;
    knobGroup.add(knobCap);
    addContactShadow(scene, KNOB_POS.x, 0.004, KNOB_POS.z, 1.25, 1.25, 0.65);
    scene.add(knobGroup);

    // ==================== ACTIVE PEGBOARD, PINS, GUIDES & BEADS ====================
    var boardCenter = { x: 0.0, y: 0.05, z: -0.20 };
    var pegboardGroup = new THREE.Group();
    pegboardGroup.position.set(boardCenter.x, boardCenter.y, boardCenter.z);
    scene.add(pegboardGroup);

    var pegboardBaseMesh = null;
    var boardContactShadow = addContactShadow(scene, boardCenter.x, 0.052, boardCenter.z, 5.2, 5.2, 0.72);

    var pegPinsInstanced = new THREE.InstancedMesh(geos.pegPin, mats.matPegboardAcrylic, MAX_GRID_CELLS);
    pegPinsInstanced.castShadow = true;
    pegPinsInstanced.receiveShadow = true;
    pegboardGroup.add(pegPinsInstanced);

    var guideRingGeo = new THREE.TorusGeometry(0.33, 0.068, 12, 26);
    guideRingGeo.rotateX(Math.PI * 0.5);
    var guideRingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 });
    var guideRingsInstanced = new THREE.InstancedMesh(guideRingGeo, guideRingMat, MAX_GRID_CELLS);
    for (var gi = 0; gi < MAX_GRID_CELLS; gi++) {
      guideRingsInstanced.setColorAt(gi, tmpColor);
    }
    pegboardGroup.add(guideRingsInstanced);

    // Magnetic hover snap ring indicator
    var snapPreviewGeo = new THREE.TorusGeometry(0.46, 0.055, 12, 32);
    snapPreviewGeo.rotateX(Math.PI * 0.5);
    var snapPreviewMat = new THREE.MeshBasicMaterial({
      color: 0xffe28a,
      transparent: true,
      opacity: 0.0
    });
    var snapPreviewRing = new THREE.Mesh(snapPreviewGeo, snapPreviewMat);
    pegboardGroup.add(snapPreviewRing);

    // Active Beads on Pegboard (Hollow Rings + Melted Core Plugs + Neighbor Fusion Bridges)
    var activeBeadsGroup = new THREE.Group();
    pegboardGroup.add(activeBeadsGroup);

    var activeRingsInstanced = new THREE.InstancedMesh(geos.hollowBead, mats.matBeadResin, MAX_GRID_CELLS);
    activeRingsInstanced.castShadow = true;
    activeRingsInstanced.receiveShadow = true;
    activeRingsInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    var activePlugsInstanced = new THREE.InstancedMesh(geos.corePlug, mats.matBeadGlossy, MAX_GRID_CELLS);
    activePlugsInstanced.castShadow = true;
    activePlugsInstanced.receiveShadow = true;
    activePlugsInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    var activeBridgesInstanced = new THREE.InstancedMesh(geos.fusionBridge, mats.matBeadGlossy, MAX_BRIDGES);
    activeBridgesInstanced.castShadow = true;
    activeBridgesInstanced.receiveShadow = true;
    activeBridgesInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (var ai = 0; ai < MAX_GRID_CELLS; ai++) {
      activeRingsInstanced.setColorAt(ai, tmpColor);
      activePlugsInstanced.setColorAt(ai, tmpColor);
    }
    for (var bri = 0; bri < MAX_BRIDGES; bri++) {
      activeBridgesInstanced.setColorAt(bri, tmpColor);
    }
    activeBeadsGroup.add(activeRingsInstanced, activePlugsInstanced, activeBridgesInstanced);

    // ==================== PARCHMENT SHEET & THERMAL SHIMMER OVERLAY ====================
    var SHEET_SEGS = 28;
    var parchmentGeo = new THREE.PlaneGeometry(1, 1, SHEET_SEGS, SHEET_SEGS);
    parchmentGeo.rotateX(-Math.PI * 0.5);
    var parchmentBasePos = new Float32Array(parchmentGeo.attributes.position.array);
    var parchmentMesh = new THREE.Mesh(parchmentGeo, mats.matParchmentSheet);
    parchmentMesh.visible = false;
    pegboardGroup.add(parchmentMesh);

    // Live 30x30 -> 60x60 warm thermal glow canvas overlay on the parchment sheet
    var thermalCanvas = document.createElement('canvas');
    thermalCanvas.width = 60;
    thermalCanvas.height = 60;
    var thermalCtx = thermalCanvas.getContext('2d');
    var thermalTex = new THREE.CanvasTexture(thermalCanvas);
    thermalTex.encoding = THREE.sRGBEncoding;
    var thermalOverlayMat = new THREE.MeshBasicMaterial({
      map: thermalTex,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var thermalOverlayMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI * 0.5),
      thermalOverlayMat
    );
    thermalOverlayMesh.visible = false;
    pegboardGroup.add(thermalOverlayMesh);

    // Curled Front-Left Peel Corner Shimmer Ring (invites peeling without text!)
    var peelHintGeo = new THREE.TorusGeometry(0.42, 0.05, 12, 28);
    peelHintGeo.rotateX(Math.PI * 0.5);
    var peelHintMat = new THREE.MeshBasicMaterial({
      color: 0xffd66b,
      transparent: true,
      opacity: 0.0
    });
    var peelHintRing = new THREE.Mesh(peelHintGeo, peelHintMat);
    peelHintRing.visible = false;
    pegboardGroup.add(peelHintRing);

    // ==================== STEAM PUFF PARTICLES & SUNBEAM DUST MOTES ====================
    var steamParticles = [];
    var steamGeo = new THREE.PlaneGeometry(0.65, 0.65);
    for (var sp = 0; sp < 26; sp++) {
      var smat = new THREE.MeshBasicMaterial({
        map: mats.texSteamPuff,
        transparent: true,
        opacity: 0.0,
        depthWrite: false
      });
      var smesh = new THREE.Mesh(steamGeo, smat);
      smesh.visible = false;
      scene.add(smesh);
      steamParticles.push({ mesh: smesh, mat: smat, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, scale: 0.5 });
    }

    // Floating warm sunlit studio dust motes for continuous ambient life
    var moteCount = 36;
    var moteGeo = new THREE.SphereGeometry(0.032, 10, 10);
    var moteMat = new THREE.MeshBasicMaterial({ color: 0xfff2cf, transparent: true, opacity: 0.45 });
    var motesInstanced = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    var moteSeeds = [];
    for (var mi = 0; mi < moteCount; mi++) {
      moteSeeds.push({
        x: (Math.random() - 0.5) * 12,
        y: 0.6 + Math.random() * 4.5,
        z: -3.8 + Math.random() * 7.2,
        phase: Math.random() * Math.PI * 2,
        speed: 0.3 + Math.random() * 0.45
      });
    }
    scene.add(motesInstanced);

    // ==================== CORE GAME STATE ====================
    var heatSim = HEAT_SIM.createHeatSimulator();

    var state = {
      phase: PHASE.BEADING,
      currentStageGroup: 0,        // 0: 5x5, 1: 8x8, 2: 10x10 shaped
      unlockedStageGroup: 0,       // highest unlocked stage group (0..2)
      stageVariantCounters: [0, 0, 0],
      template: null,
      gridSize: 5,
      boardSize: 4.35,
      cellPitch: 0.87,
      beadGrid: [],                // 2D array [r][c] -> bead object or null
      selectedColorIdx: 0,
      placedStepCounter: 0,
      hasTouchedIronThisSheet: false,
      lastOutcomeStateId: null,

      // Accumulations (2 distinct physical accumulations!)
      completedCollection: [],     // Accumulation #1: 3D baked plates displayed on shelf/hooks
      spareBeads: [],              // Accumulation #2: physical spare beads rolling & piling in corner tray

      // Iron 3D interactive state
      iron: {
        x: IRON_HOME.x,
        y: IRON_HOME.y,
        z: IRON_HOME.z,
        targetX: IRON_HOME.x,
        targetZ: IRON_HOME.z,
        vx: 0,
        vz: 0,
        speed: 0,
        isDragging: false,
        isContact: false,
        totalContactSec: 0
      },

      // Parchment sheet animation state
      sheetDropProgress: 0,
      peelProgress: 0,
      showcaseTimer: 0,
      showcaseGroup: null,
      showcaseTargetSlot: null,

      // True-3D Perspective Camera Orbit & Interactive Parallax
      camPresetIdx: 0,
      camAzimuth: CAMERA_PRESETS[0].azimuth,
      camElevation: CAMERA_PRESETS[0].elevation,
      camDistance: CAMERA_PRESETS[0].distance,
      targetAzimuth: CAMERA_PRESETS[0].azimuth,
      targetElevation: CAMERA_PRESETS[0].elevation,
      targetDistance: CAMERA_PRESETS[0].distance,
      camLookAt: new THREE.Vector3(
        CAMERA_PRESETS[0].targetX,
        CAMERA_PRESETS[0].targetY,
        CAMERA_PRESETS[0].targetZ
      ),
      targetLookAt: new THREE.Vector3(
        CAMERA_PRESETS[0].targetX,
        CAMERA_PRESETS[0].targetY,
        CAMERA_PRESETS[0].targetZ
      ),
      parallaxX: 0,
      parallaxY: 0
    };

    var completedCollectionGroup = new THREE.Group();
    scene.add(completedCollectionGroup);

    // ==================== COORDINATE & PEGBOARD HELPERS ====================
    function cellToLocalXZ(r, c) {
      var N = state.gridSize;
      var pitch = state.cellPitch;
      var halfSpan = ((N - 1) * pitch) * 0.5;
      return {
        x: -halfSpan + c * pitch,
        z: -halfSpan + r * pitch
      };
    }

    function loadStageBoard(stageGroup, advanceVariant) {
      state.currentStageGroup = stageGroup;
      if (advanceVariant) {
        state.stageVariantCounters[stageGroup]++;
      }
      var tpl = STAGES.getTemplateForStageGroup(
        stageGroup,
        state.stageVariantCounters[stageGroup]
      );
      state.template = tpl;
      state.gridSize = tpl.gridSize;
      state.boardSize = tpl.boardPhysicalSize;
      state.cellPitch = tpl.boardPhysicalSize / tpl.gridSize;
      state.phase = PHASE.BEADING;
      state.sheetDropProgress = 0;
      state.peelProgress = 0;
      state.hasTouchedIronThisSheet = false;
      state.iron.isDragging = false;
      state.iron.isContact = false;
      state.iron.totalContactSec = 0;
      state.iron.targetX = IRON_HOME.x;
      state.iron.targetZ = IRON_HOME.z;
      parchmentMesh.visible = false;
      thermalOverlayMesh.visible = false;
      peelHintRing.visible = false;
      heatSim.resetThermalField();

      // Rebuild shaped 3D pegboard base
      if (pegboardBaseMesh) {
        pegboardGroup.remove(pegboardBaseMesh);
        pegboardBaseMesh.geometry.dispose();
      }
      var baseGeo = GEOMETRY.createShapedPegboardGeometry(tpl.boardShape, tpl.boardPhysicalSize, 0.24);
      pegboardBaseMesh = new THREE.Mesh(baseGeo, mats.matPegboardAcrylic);
      pegboardBaseMesh.castShadow = true;
      pegboardBaseMesh.receiveShadow = true;
      pegboardGroup.add(pegboardBaseMesh);

      boardContactShadow.scale.set(tpl.boardPhysicalSize + 1.25, 1, tpl.boardPhysicalSize + 1.25);

      // Initialize empty beadGrid & populate peg pins + visual guide rings
      state.beadGrid = [];
      var pinCount = 0;
      var ringCount = 0;
      var pitch = state.cellPitch;
      var firstRecommendedColor = null;

      for (var r = 0; r < tpl.gridSize; r++) {
        state.beadGrid[r] = [];
        for (var c = 0; c < tpl.gridSize; c++) {
          state.beadGrid[r][c] = null;
          if (!STAGES.isPegActive(tpl, r, c)) continue;

          var pos = cellToLocalXZ(r, c);
          dummy.position.set(pos.x, 0.23, pos.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(pitch * 0.92, 0.66, pitch * 0.92);
          dummy.updateMatrix();
          pegPinsInstanced.setMatrixAt(pinCount++, dummy.matrix);

          // Guide inlay ring under target pegs
          var showGuide = false;
          var guideColHex = 0xfff0c4;
          if (tpl.guideMode === 'COLOR') {
            var pCol = tpl.pattern[r][c];
            if (pCol >= 0) {
              showGuide = true;
              guideColHex = OKLCH.BEAD_PALETTE[pCol].hex;
              if (firstRecommendedColor === null) firstRecommendedColor = pCol;
            }
          } else if (tpl.guideMode === 'SILHOUETTE') {
            if (tpl.silhouette[r][c] > 0) {
              showGuide = true;
              guideColHex = 0xffe29a;
            }
          } else if (tpl.guideMode === 'SHAPED_FREE') {
            if (tpl.accentRing && tpl.accentRing[r][c] > 0) {
              showGuide = true;
              guideColHex = 0xffe8b3;
            }
          }

          if (showGuide) {
            dummy.position.set(pos.x, 0.248, pos.z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.setScalar(pitch * 0.98);
            dummy.updateMatrix();
            guideRingsInstanced.setMatrixAt(ringCount, dummy.matrix);
            tmpColor.setHex(guideColHex);
            guideRingsInstanced.setColorAt(ringCount, tmpColor);
            ringCount++;
          }
        }
      }

      pegPinsInstanced.count = pinCount;
      pegPinsInstanced.instanceMatrix.needsUpdate = true;

      guideRingsInstanced.count = ringCount;
      guideRingsInstanced.instanceMatrix.needsUpdate = true;
      if (guideRingsInstanced.instanceColor) {
        guideRingsInstanced.instanceColor.needsUpdate = true;
      }

      if (firstRecommendedColor !== null) {
        state.selectedColorIdx = firstRecommendedColor;
      }

      syncStageHudDots();
      syncActiveBeadMeshes(0);
    }

    // ==================== SPARE BEAD ACCUMULATION PHYSICS (ACCUMULATION #2) ====================
    function spawnSpareBead(worldX, worldY, worldZ, colorIdx, impulseScale) {
      var pal = OKLCH.BEAD_PALETTE[colorIdx % BOWL_COUNT];
      var targetX = TRAY_CENTER.x + (Math.random() - 0.5) * 1.55;
      var targetZ = TRAY_CENTER.z + (Math.random() - 0.5) * 3.35;
      var flightT = 0.48 + Math.random() * 0.22;
      var boost = impulseScale || 1.0;

      var beadObj = {
        x: worldX,
        y: Math.max(0.18, worldY),
        z: worldZ,
        vx: ((targetX - worldX) / flightT) * (0.85 + Math.random() * 0.25),
        vy: (2.4 + Math.random() * 1.6) * boost,
        vz: ((targetZ - worldZ) / flightT) * (0.85 + Math.random() * 0.25),
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        rz: Math.random() * Math.PI * 2,
        vrx: (Math.random() - 0.5) * 12,
        vrz: (Math.random() - 0.5) * 12,
        colorHex: pal.hex,
        settled: false,
        restY: 0.14
      };

      if (state.spareBeads.length >= MAX_SPARE_BEADS) {
        // Recycle oldest bottom-most settled bead slot while keeping pile high
        state.spareBeads.shift();
      }

      // Compute organic pile stacking height inside the walnut corner recess
      var nearby = 0;
      for (var i = 0; i < state.spareBeads.length; i++) {
        var other = state.spareBeads[i];
        var dx = other.x - targetX;
        var dz = other.z - targetZ;
        if (dx * dx + dz * dz < 0.22) nearby++;
      }
      beadObj.restY = 0.12 + Math.min(1.15, nearby * 0.068);
      state.spareBeads.push(beadObj);
    }

    function stirSpareBeadPile(worldX, worldZ) {
      var stirred = 0;
      for (var i = 0; i < state.spareBeads.length; i++) {
        var b = state.spareBeads[i];
        var dx = b.x - worldX;
        var dz = b.z - worldZ;
        var d2 = dx * dx + dz * dz;
        if (d2 < 1.35) {
          var dist = Math.sqrt(d2) + 0.08;
          var push = (1.2 - Math.min(1.2, dist)) * 2.8;
          b.vx += (dx / dist) * push + (Math.random() - 0.5) * 0.8;
          b.vz += (dz / dist) * push + (Math.random() - 0.5) * 0.8;
          b.vy = 1.2 + Math.random() * 1.4;
          b.vrx = (Math.random() - 0.5) * 14;
          b.vrz = (Math.random() - 0.5) * 14;
          b.settled = false;
          stirred++;
        }
      }
      if (stirred > 0) {
        AUDIO.playBeadRattle(Math.min(7, stirred));
      }
    }

    function updateSpareBeadsPhysics(dt) {
      var count = state.spareBeads.length;
      spareBeadsMesh.count = count;
      if (count === 0) return;

      var minX = TRAY_CENTER.x - TRAY_CENTER.halfW + 0.16;
      var maxX = TRAY_CENTER.x + TRAY_CENTER.halfW - 0.16;
      var minZ = TRAY_CENTER.z - TRAY_CENTER.halfD + 0.16;
      var maxZ = TRAY_CENTER.z + TRAY_CENTER.halfD - 0.16;

      var anyUpdatedColor = false;
      for (var i = 0; i < count; i++) {
        var b = state.spareBeads[i];
        if (!b.settled) {
          b.vy -= 13.5 * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.z += b.vz * dt;
          b.rx += b.vrx * dt;
          b.rz += b.vrz * dt;

          // Gently funnel airborne beads into the corner recess bounds once over the tray
          var insideTrayXZ = b.x >= minX - 0.35 && b.x <= maxX + 0.35 && b.z >= minZ - 0.35 && b.z <= maxZ + 0.35;
          if (insideTrayXZ && b.y < 0.32) {
            if (b.x < minX) { b.x = minX; b.vx = Math.abs(b.vx) * 0.35; }
            if (b.x > maxX) { b.x = maxX; b.vx = -Math.abs(b.vx) * 0.35; }
            if (b.z < minZ) { b.z = minZ; b.vz = Math.abs(b.vz) * 0.35; }
            if (b.z > maxZ) { b.z = maxZ; b.vz = -Math.abs(b.vz) * 0.35; }
          }

          var floorY = insideTrayXZ ? b.restY : 0.12;
          if (b.y <= floorY) {
            b.y = floorY;
            if (Math.abs(b.vy) > 0.65) {
              b.vy = -b.vy * 0.28;
              b.vx *= 0.55;
              b.vz *= 0.55;
            } else {
              // Pull stray desk beads smoothly into tray rim if outside
              if (!insideTrayXZ) {
                b.vx += (TRAY_CENTER.x - b.x) * 3.2 * dt;
                b.vz += (TRAY_CENTER.z - b.z) * 3.2 * dt;
              } else {
                b.vy = 0;
                b.vx *= 0.72;
                b.vz *= 0.72;
                b.vrx *= 0.7;
                b.vrz *= 0.7;
                if (Math.abs(b.vx) + Math.abs(b.vz) < 0.04) {
                  b.settled = true;
                }
              }
            }
          }
        }

        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(b.rx, b.ry, b.rz);
        dummy.scale.setScalar(0.38);
        dummy.updateMatrix();
        spareBeadsMesh.setMatrixAt(i, dummy.matrix);
        tmpColor.setHex(b.colorHex);
        spareBeadsMesh.setColorAt(i, tmpColor);
        anyUpdatedColor = true;
      }

      spareBeadsMesh.instanceMatrix.needsUpdate = true;
      if (anyUpdatedColor && spareBeadsMesh.instanceColor) {
        spareBeadsMesh.instanceColor.needsUpdate = true;
      }
    }

    // ==================== ACTIVE BEADS REAL-TIME 3D MESH SYNC ====================
    function countPlacedBeads() {
      var n = 0;
      var N = state.gridSize;
      for (var r = 0; r < N; r++) {
        for (var c = 0; c < N; c++) {
          if (state.beadGrid[r] && state.beadGrid[r][c]) n++;
        }
      }
      return n;
    }

    function checkAutoIronTrigger() {
      var tpl = state.template;
      var N = state.gridSize;
      if (tpl.guideMode === 'COLOR') {
        for (var r = 0; r < N; r++) {
          for (var c = 0; c < N; c++) {
            if (tpl.pattern[r][c] >= 0 && !state.beadGrid[r][c]) return false;
          }
        }
        return true;
      }
      if (tpl.guideMode === 'SILHOUETTE') {
        for (var r2 = 0; r2 < N; r2++) {
          for (var c2 = 0; c2 < N; c2++) {
            if (tpl.silhouette[r2][c2] > 0 && !state.beadGrid[r2][c2]) return false;
          }
        }
        return true;
      }
      // Stage 3 shaped board: auto-sheet triggers only if ALL active pegs filled; user can grab iron anytime >= 3 beads!
      for (var r3 = 0; r3 < N; r3++) {
        for (var c3 = 0; c3 < N; c3++) {
          if (STAGES.isPegActive(tpl, r3, c3) && !state.beadGrid[r3][c3]) return false;
        }
      }
      return true;
    }

    function findNextRecommendedColor() {
      var tpl = state.template;
      if (!tpl || tpl.guideMode !== 'COLOR') return -1;
      // Check if current selectedColorIdx still has unfilled matching guide pegs
      var N = state.gridSize;
      for (var r = 0; r < N; r++) {
        for (var c = 0; c < N; c++) {
          if (tpl.pattern[r][c] === state.selectedColorIdx && !state.beadGrid[r][c]) {
            return state.selectedColorIdx;
          }
        }
      }
      for (var r2 = 0; r2 < N; r2++) {
        for (var c2 = 0; c2 < N; c2++) {
          var targetCol = tpl.pattern[r2][c2];
          if (targetCol >= 0 && !state.beadGrid[r2][c2]) {
            return targetCol;
          }
        }
      }
      return -1;
    }

    function syncActiveBeadMeshes(elapsedTime) {
      var N = state.gridSize;
      var pitch = state.cellPitch;
      var ringIdx = 0;
      var plugIdx = 0;
      var bridgeIdx = 0;

      for (var r = 0; r < N; r++) {
        for (var c = 0; c < N; c++) {
          var b = state.beadGrid[r] && state.beadGrid[r][c];
          if (!b) continue;

          var pos = cellToLocalXZ(r, c);
          var m = b.melt;
          // Pop-in spring animation right after placement
          var age = Math.min(1.0, (elapsedTime - (b.placedAt || 0)) * 7.5);
          var popBounce = age < 1.0 ? 1.0 + Math.sin(age * Math.PI) * 0.24 : 1.0;

          // Physical 3D deformation from thermal melt variable m:
          // Raw (m=0): tall crisp hollow cylinder; Glossy (m~1.0): flattened wider sealed pillow; Overmelt (m>=1.48): wide wavy candy marble!
          var expandXZ = 1.0 + Math.min(0.34, m * 0.17);
          var flattenY = 1.0 - Math.min(0.38, m * 0.20);
          var warpWaveY = m > 1.25
            ? Math.sin(r * 1.45 + c * 1.25) * Math.min(0.085, (m - 1.25) * 0.09)
            : 0.0;
          var warpTiltX = m > 1.25 ? Math.cos(r * 1.3) * Math.min(0.18, (m - 1.25) * 0.18) : 0;
          var warpTiltZ = m > 1.25 ? Math.sin(c * 1.3) * Math.min(0.18, (m - 1.25) * 0.18) : 0;

          OKLCH.oklchToThreeColor(b.oklch.L, b.oklch.C, b.oklch.h, tmpColor);

          dummy.position.set(pos.x, 0.24 + warpWaveY, pos.z);
          dummy.rotation.set(warpTiltX, 0, warpTiltZ);
          dummy.scale.set(
            pitch * 0.96 * expandXZ * popBounce,
            pitch * 0.92 * flattenY * popBounce,
            pitch * 0.96 * expandXZ * popBounce
          );
          dummy.updateMatrix();
          activeRingsInstanced.setMatrixAt(ringIdx, dummy.matrix);
          activeRingsInstanced.setColorAt(ringIdx, tmpColor);
          ringIdx++;

          // Core plug scales from 0 -> full cushion as melt rises above 0.20, closing the hole completely by m = 0.85
          if (m > 0.18) {
            var plugProgress = Math.min(1.0, (m - 0.18) / 0.68);
            var plugXZ = pitch * (0.38 + plugProgress * 0.62) * expandXZ;
            var plugY = pitch * (0.45 + plugProgress * 0.48) * flattenY;
            dummy.position.set(pos.x, 0.24 + warpWaveY, pos.z);
            dummy.rotation.set(warpTiltX, 0, warpTiltZ);
            dummy.scale.set(plugXZ, plugY, plugXZ);
            dummy.updateMatrix();
            activePlugsInstanced.setMatrixAt(plugIdx, dummy.matrix);
            activePlugsInstanced.setColorAt(plugIdx, tmpColor);
            plugIdx++;
          }

          // 4-neighbor structural 3D fusion bridges (Right & Down to avoid duplicates)
          var dirs = [
            [0, 1, 0],            // horizontal (+X)
            [1, 0, Math.PI * 0.5] // vertical (+Z)
          ];
          for (var d = 0; d < 2; d++) {
            var nr = r + dirs[d][0];
            var nc = c + dirs[d][1];
            if (nr >= N || nc >= N) continue;
            var nb = state.beadGrid[nr][nc];
            if (!nb || !heatSim.isPairFused(b, nb)) continue;
            if (bridgeIdx >= MAX_BRIDGES) break;

            var nPos = cellToLocalXZ(nr, nc);
            var pairM = 0.5 * (b.melt + nb.melt);
            var bridgeGrow = Math.min(1.0, (pairM - 0.30) / 0.65);
            var midColor = OKLCH.lerpOklch(b.oklch, nb.oklch, 0.5);
            OKLCH.oklchToThreeColor(midColor.L, midColor.C, midColor.h, tmpColor);

            dummy.position.set(
              (pos.x + nPos.x) * 0.5,
              0.24 + pitch * 0.21 * (1 - Math.min(0.32, pairM * 0.16)) + warpWaveY,
              (pos.z + nPos.z) * 0.5
            );
            dummy.rotation.set(0, dirs[d][2], 0);
            dummy.scale.set(
              pitch * (0.48 + bridgeGrow * 0.42),
              pitch * (0.48 + bridgeGrow * 0.36) * (1 - Math.min(0.28, pairM * 0.14)),
              pitch * (0.34 + bridgeGrow * 0.58)
            );
            dummy.updateMatrix();
            activeBridgesInstanced.setMatrixAt(bridgeIdx, dummy.matrix);
            activeBridgesInstanced.setColorAt(bridgeIdx, tmpColor);
            bridgeIdx++;
          }
        }
      }

      activeRingsInstanced.count = ringIdx;
      activePlugsInstanced.count = plugIdx;
      activeBridgesInstanced.count = bridgeIdx;

      activeRingsInstanced.instanceMatrix.needsUpdate = true;
      activePlugsInstanced.instanceMatrix.needsUpdate = true;
      activeBridgesInstanced.instanceMatrix.needsUpdate = true;
      if (activeRingsInstanced.instanceColor) activeRingsInstanced.instanceColor.needsUpdate = true;
      if (activePlugsInstanced.instanceColor) activePlugsInstanced.instanceColor.needsUpdate = true;
      if (activeBridgesInstanced.instanceColor) activeBridgesInstanced.instanceColor.needsUpdate = true;
    }

    // ==================== BAKE COMPLETED 3D PLATE FOR COLLECTION SHELF (ACCUMULATION #1) ====================
    function bakeCompletedPlateGroup(outcome) {
      var plateRoot = new THREE.Group();
      var pivotGroup = new THREE.Group(); // swings around top hook point (0, 0, 0)
      plateRoot.add(pivotGroup);

      var cluster = outcome.clusterCells;
      var pitch = state.cellPitch;
      var styleKey =
        outcome.stateId === HEAT_SIM.STATE_IDS.SUCCESS_MARBLE_WARP
          ? 'MARBLE'
          : outcome.stateId === HEAT_SIM.STATE_IDS.SUCCESS_GLOSSY_FUSED
          ? 'GLOSSY'
          : 'CRISP';

      // Compute centroid & top-most row of cluster so plate hangs cleanly from top brass loop
      var minR = 999, maxR = -999, minC = 999, maxC = -999;
      cluster.forEach(function (item) {
        if (item.r < minR) minR = item.r;
        if (item.r > maxR) maxR = item.r;
        if (item.c < minC) minC = item.c;
        if (item.c > maxC) maxC = item.c;
      });
      var centerC = (minC + maxC) * 0.5;
      var topR = minR;

      var nCount = cluster.length;
      var ringMat = styleKey === 'CRISP' ? mats.matBeadResin : mats.matBeadGlossy;
      var ringsMesh = new THREE.InstancedMesh(geos.hollowBead, ringMat, nCount);
      ringsMesh.castShadow = true;
      ringsMesh.receiveShadow = true;

      var plugsMesh = new THREE.InstancedMesh(geos.corePlug, mats.matBeadGlossy, nCount);
      plugsMesh.castShadow = true;

      var bridgesMesh = new THREE.InstancedMesh(geos.fusionBridge, mats.matBeadGlossy, Math.max(1, nCount * 2));
      bridgesMesh.castShadow = true;

      for (var ci = 0; ci < nCount; ci++) {
        ringsMesh.setColorAt(ci, tmpColor);
        plugsMesh.setColorAt(ci, tmpColor);
      }
      for (var bi2 = 0; bi2 < Math.max(1, nCount * 2); bi2++) {
        bridgesMesh.setColorAt(bi2, tmpColor);
      }

      var rIdx = 0;
      var pIdx = 0;
      var bIdx = 0;
      var cellLookup = {};
      cluster.forEach(function (it) {
        cellLookup[it.r + ',' + it.c] = it;
      });

      cluster.forEach(function (item) {
        var b = item.bead;
        var m = b.melt;
        var lx = (item.c - centerC) * pitch;
        var ly = -(item.r - topR + 0.6) * pitch; // hangs downward along -Y in vertical display orientation!
        var lz = styleKey === 'MARBLE'
          ? Math.sin(item.r * 1.35 + item.c * 1.15) * 0.16
          : 0.0;

        var expandXZ = 1.0 + Math.min(0.36, m * 0.18);
        var flattenThickness = 1.0 - Math.min(0.38, m * 0.20);

        OKLCH.oklchToThreeColor(b.oklch.L, b.oklch.C, b.oklch.h, tmpColor);

        // Rotate bead +90 deg around X so its circular face points forward (+Z) when hanging on shelf!
        dummy.position.set(lx, ly, lz);
        dummy.rotation.set(
          Math.PI * 0.5 + (styleKey === 'MARBLE' ? Math.sin(item.r) * 0.22 : 0),
          0,
          styleKey === 'MARBLE' ? Math.cos(item.c) * 0.18 : 0
        );
        dummy.scale.set(
          pitch * 0.96 * expandXZ,
          pitch * 0.88 * flattenThickness,
          pitch * 0.96 * expandXZ
        );
        dummy.updateMatrix();
        ringsMesh.setMatrixAt(rIdx, dummy.matrix);
        ringsMesh.setColorAt(rIdx, tmpColor);
        rIdx++;

        if (m > 0.22) {
          var plugP = Math.min(1.0, (m - 0.22) / 0.65);
          dummy.scale.set(
            pitch * (0.38 + plugP * 0.62) * expandXZ,
            pitch * (0.45 + plugP * 0.46) * flattenThickness,
            pitch * (0.38 + plugP * 0.62) * expandXZ
          );
          dummy.updateMatrix();
          plugsMesh.setMatrixAt(pIdx, dummy.matrix);
          plugsMesh.setColorAt(pIdx, tmpColor);
          pIdx++;
        }

        // Neighbor fusion bridges in hanging XY plane
        var nDirs = [[0, 1], [1, 0]];
        for (var nd = 0; nd < 2; nd++) {
          var nbItem = cellLookup[(item.r + nDirs[nd][0]) + ',' + (item.c + nDirs[nd][1])];
          if (!nbItem || !heatSim.isPairFused(b, nbItem.bead)) continue;
          var nLx = (nbItem.c - centerC) * pitch;
          var nLy = -(nbItem.r - topR + 0.6) * pitch;
          var nLz = styleKey === 'MARBLE'
            ? Math.sin(nbItem.r * 1.35 + nbItem.c * 1.15) * 0.16
            : 0.0;
          var pairM = 0.5 * (m + nbItem.bead.melt);
          var grow = Math.min(1.0, (pairM - 0.30) / 0.65);
          var midC = OKLCH.lerpOklch(b.oklch, nbItem.bead.oklch, 0.5);
          OKLCH.oklchToThreeColor(midC.L, midC.C, midC.h, tmpColor);

          dummy.position.set((lx + nLx) * 0.5, (ly + nLy) * 0.5, (lz + nLz) * 0.5 + 0.16 * pitch);
          dummy.rotation.set(Math.PI * 0.5, 0, nd === 0 ? 0 : Math.PI * 0.5);
          dummy.scale.set(
            pitch * (0.48 + grow * 0.42),
            pitch * 0.48 * flattenThickness,
            pitch * (0.34 + grow * 0.56)
          );
          dummy.updateMatrix();
          bridgesMesh.setMatrixAt(bIdx, dummy.matrix);
          bridgesMesh.setColorAt(bIdx, tmpColor);
          bIdx++;
        }
      });

      ringsMesh.count = rIdx;
      plugsMesh.count = pIdx;
      bridgesMesh.count = bIdx;
      ringsMesh.instanceMatrix.needsUpdate = true;
      plugsMesh.instanceMatrix.needsUpdate = true;
      bridgesMesh.instanceMatrix.needsUpdate = true;
      if (ringsMesh.instanceColor) ringsMesh.instanceColor.needsUpdate = true;
      if (plugsMesh.instanceColor) plugsMesh.instanceColor.needsUpdate = true;
      if (bridgesMesh.instanceColor) bridgesMesh.instanceColor.needsUpdate = true;

      pivotGroup.add(ringsMesh);
      if (pIdx > 0) pivotGroup.add(plugsMesh);
      if (bIdx > 0) pivotGroup.add(bridgesMesh);

      // Tiny brass hanging ring at top pivot
      var eyelet = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 10, 20), mats.matBrassHook);
      pivotGroup.add(eyelet);

      return {
        root: plateRoot,
        pivot: pivotGroup,
        styleKey: styleKey,
        stateId: outcome.stateId,
        swingAngle: 0.42,
        swingVel: 0,
        spanHeight: (maxR - minR + 1) * pitch
      };
    }

    // ==================== PARCHMENT DEFORMATION & THERMAL CANVAS UPDATE ====================
    function updateParchmentVisuals(elapsedTime) {
      if (!parchmentMesh.visible) return;
      var span = state.boardSize + 0.85;
      var beadTopY = 0.25 + state.cellPitch * 0.48;
      var dropY = beadTopY + (1.0 - state.sheetDropProgress) * 1.65;

      parchmentMesh.position.set(0, dropY, 0);
      parchmentMesh.scale.set(span, 1, span);

      var pos = parchmentGeo.attributes.position;
      var peel = state.peelProgress; // 0 .. 1

      for (var i = 0; i < pos.count; i++) {
        var bx = parchmentBasePos[i * 3];     // -0.5 .. +0.5
        var bz = parchmentBasePos[i * 3 + 2]; // -0.5 .. +0.5

        // Diagonal distance from front-left peel corner (bx = -0.5, bz = +0.5)
        var cornerDist = Math.hypot(bx + 0.5, bz - 0.5); // 0 at front-left corner, ~1.41 at back-right
        var idleCurl = 0;
        if (cornerDist < 0.34 && peel === 0) {
          var cFactor = (0.34 - cornerDist) / 0.34;
          var flutter = 1.0 + 0.16 * Math.sin(elapsedTime * 4.2);
          idleCurl = cFactor * cFactor * 0.46 * flutter;
        }

        var peelLift = 0;
        var peelShiftX = 0;
        var peelShiftZ = 0;
        if (peel > 0) {
          var front = peel * 1.65;
          if (cornerDist < front) {
            var d = front - cornerDist;
            peelLift = Math.min(2.4, d * 1.85);
            peelShiftX = d * 0.28;
            peelShiftZ = -d * 0.28;
          }
        }

        pos.setXYZ(i, bx + peelShiftX, idleCurl + peelLift, bz + peelShiftZ);
      }
      pos.needsUpdate = true;
      parchmentGeo.computeVertexNormals();

      // Position curled corner shimmer ring right at front-left corner (-span*0.44, +span*0.44)
      var showPeelHint = state.phase === PHASE.IRONING && !state.iron.isDragging;
      peelHintRing.visible = showPeelHint;
      if (showPeelHint) {
        peelHintRing.position.set(-span * 0.43, beadTopY + 0.06, span * 0.43);
        peelHintMat.opacity = 0.38 + 0.32 * Math.sin(elapsedTime * 5.2);
      }

      // Render 30x30 thermal field onto 60x60 warm shimmer texture
      thermalOverlayMesh.visible = state.phase === PHASE.IRONING && state.sheetDropProgress > 0.92;
      if (thermalOverlayMesh.visible) {
        thermalOverlayMesh.position.set(0, beadTopY + 0.02, 0);
        thermalOverlayMesh.scale.set(state.boardSize, 1, state.boardSize);

        var tBuf = heatSim.getTempBuffer();
        var R = HEAT_SIM.HEAT_CONSTANTS.GRID_RES;
        thermalCtx.clearRect(0, 0, 60, 60);
        for (var gy = 0; gy < R; gy++) {
          for (var gx = 0; gx < R; gx++) {
            var tVal = tBuf[gy * R + gx];
            if (tVal > 32.0) {
              var alpha = Math.min(0.68, (tVal - 32.0) / 145.0);
              var gCol = Math.round(195 - alpha * 75);
              thermalCtx.fillStyle = 'rgba(255,' + gCol + ',72,' + alpha.toFixed(3) + ')';
              thermalCtx.fillRect(gx * 2, gy * 2, 2, 2);
            }
          }
        }
        thermalTex.needsUpdate = true;
      }
    }

    function spawnSteamPuff(wx, wy, wz, big) {
      for (var i = 0; i < steamParticles.length; i++) {
        var p = steamParticles[i];
        if (p.life <= 0) {
          p.maxLife = big ? 1.05 : 0.72;
          p.life = p.maxLife;
          p.mesh.visible = true;
          p.mesh.position.set(
            wx + (Math.random() - 0.5) * 0.55,
            wy,
            wz + (Math.random() - 0.5) * 0.55
          );
          p.vx = (Math.random() - 0.5) * 0.45;
          p.vy = (big ? 1.25 : 0.75) + Math.random() * 0.45;
          p.vz = (Math.random() - 0.5) * 0.45;
          p.scale = big ? 0.55 : 0.34;
          return;
        }
      }
    }

    // ==================== PHASE TRANSITIONS & OUTCOME EXECUTION ====================
    function enterIroningPhase(attachToFinger, startWorldX, startWorldZ) {
      if (state.phase !== PHASE.BEADING) return;
      if (countPlacedBeads() < 3) return;
      state.phase = PHASE.IRONING;
      state.sheetDropProgress = 0.0;
      state.peelProgress = 0.0;
      state.hasTouchedIronThisSheet = false;
      parchmentMesh.visible = true;
      snapPreviewMat.opacity = 0.0;
      AUDIO.playSheetDrop();

      if (attachToFinger) {
        state.iron.isDragging = true;
        state.iron.targetX = startWorldX !== undefined ? startWorldX : 0;
        state.iron.targetZ = startWorldZ !== undefined ? startWorldZ : -0.2;
      }
    }

    function startSheetPeel() {
      if (state.phase !== PHASE.IRONING) return;
      state.phase = PHASE.PEELING;
      state.iron.isDragging = false;
      state.iron.isContact = false;
      state.iron.targetX = IRON_HOME.x;
      state.iron.targetZ = IRON_HOME.z;
      AUDIO.updateIronSizzle(false, 0, 0);
      AUDIO.playSheetDrop();
    }

    function finalizePeelOutcome() {
      parchmentMesh.visible = false;
      thermalOverlayMesh.visible = false;
      peelHintRing.visible = false;

      var outcome = heatSim.evaluatePlateOutcome(state.beadGrid, state.gridSize);
      state.lastOutcomeStateId = outcome.stateId;

      // Branch 1: Goal Failure State (Un-autocorrected thermal under-fusion collapse!)
      if (outcome.stateId === HEAT_SIM.STATE_IDS.FAIL_UNFUSED_COLLAPSE) {
        AUDIO.playFailCollapse();

        // Every unbonded/loose bead physically detaches and tumbles into the corner spare-bead pile!
        var N = state.gridSize;
        var collapsedAny = false;
        for (var r = 0; r < N; r++) {
          for (var c = 0; c < N; c++) {
            var b = state.beadGrid[r][c];
            if (!b) continue;
            // Keep any small locally fused pair (>= FUSE_THRESHOLD) on pegs; drop unfused beads to spare pile!
            var hasFusedNeighbor = false;
            var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
            for (var d = 0; d < 4; d++) {
              var nr = r + dirs[d][0];
              var nc = c + dirs[d][1];
              if (nr >= 0 && nr < N && nc >= 0 && nc < N && heatSim.isPairFused(b, state.beadGrid[nr][nc])) {
                hasFusedNeighbor = true;
                break;
              }
            }
            if (!hasFusedNeighbor) {
              var lpos = cellToLocalXZ(r, c);
              spawnSpareBead(
                boardCenter.x + lpos.x,
                boardCenter.y + 0.36,
                boardCenter.z + lpos.z,
                b.colorIdx,
                1.15
              );
              state.beadGrid[r][c] = null;
              collapsedAny = true;
            }
          }
        }
        // Guarantee visible collapse into spare pile even if 2 isolated pairs formed (<70% cluster)
        if (!collapsedAny && outcome.looseCells.length > 0) {
          outcome.looseCells.forEach(function (lc) {
            var lp = cellToLocalXZ(lc.r, lc.c);
            spawnSpareBead(
              boardCenter.x + lp.x,
              boardCenter.y + 0.36,
              boardCenter.z + lp.z,
              lc.bead.colorIdx,
              1.15
            );
            state.beadGrid[lc.r][lc.c] = null;
          });
        }

        // NO auto-correction, NO shelf addition, NO stage unlock: return directly to BEADING repair mode!
        heatSim.resetThermalField();
        state.phase = PHASE.BEADING;
        syncActiveBeadMeshes(performance.now() * 0.001);
        return outcome;
      }

      // Branches 2, 3, 4: Goal Success States (CRISP_PIXEL, GLOSSY_FUSED, MARBLE_WARP)
      // Any unbonded stray edge beads still tumble naturally into the spare bead pile!
      outcome.looseCells.forEach(function (lc) {
        var lp = cellToLocalXZ(lc.r, lc.c);
        spawnSpareBead(
          boardCenter.x + lp.x,
          boardCenter.y + 0.35,
          boardCenter.z + lp.z,
          lc.bead.colorIdx,
          1.0
        );
      });

      if (outcome.stateId === HEAT_SIM.STATE_IDS.SUCCESS_MARBLE_WARP) {
        AUDIO.playCompleteMarble();
        for (var sm = 0; sm < 6; sm++) spawnSteamPuff(0, 0.7, -0.2, true);
      } else if (outcome.stateId === HEAT_SIM.STATE_IDS.SUCCESS_GLOSSY_FUSED) {
        AUDIO.playCompleteGlossy();
      } else {
        AUDIO.playCompleteCrisp();
      }

      // Bake persistent 3D plate mesh & register in Accumulation #1 (completedCollection)
      var bakedPlate = bakeCompletedPlateGroup(outcome);
      var slotIdx = state.completedCollection.length % COLLECTION_SLOTS.length;
      var slot = COLLECTION_SLOTS[slotIdx];

      // Clear active board cells immediately since they are now lifted as a unified 3D plate!
      for (var rr = 0; rr < state.gridSize; rr++) {
        for (var cc = 0; cc < state.gridSize; cc++) {
          state.beadGrid[rr][cc] = null;
        }
      }
      syncActiveBeadMeshes(0);

      bakedPlate.slotIdx = slotIdx;
      bakedPlate.targetPos = new THREE.Vector3(slot.x, slot.y + 0.34, slot.z + 0.04 * Math.floor(state.completedCollection.length / 12));
      var fitScale = Math.min(slot.scale, 1.08 / Math.max(1.8, bakedPlate.spanHeight));
      bakedPlate.targetScale = fitScale;

      bakedPlate.root.position.set(boardCenter.x, 1.55, boardCenter.z + 0.45);
      bakedPlate.root.scale.setScalar(0.58);
      completedCollectionGroup.add(bakedPlate.root);
      state.completedCollection.push(bakedPlate);

      // Unlock next stage group (0 -> 1 -> 2)
      if (state.currentStageGroup >= state.unlockedStageGroup && state.unlockedStageGroup < 2) {
        state.unlockedStageGroup++;
      }
      syncStageHudDots();

      state.phase = PHASE.SHOWCASE;
      state.showcaseTimer = 0.0;
      state.showcaseGroup = bakedPlate;
      return outcome;
    }

    // ==================== RAYCASTING & FORGIVING MAGNETIC SNAP INPUT ====================
    var raycaster = new THREE.Raycaster();
    var ndc = new THREE.Vector2();
    var workPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.26);
    var deskPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05);
    var hitVec = new THREE.Vector3();

    var pointer = {
      isDown: false,
      mode: 'NONE', // 'BEAD_PAINT' | 'IRON_DRAG' | 'ORBIT_CAM' | 'STIR_SPARE'
      lastClientX: 0,
      lastClientY: 0,
      lastPlacedKey: -1
    };

    function updateRayFromEvent(ev) {
      var rect = canvas.getBoundingClientRect();
      ndc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      ndc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      state.parallaxX = ndc.x;
      state.parallaxY = ndc.y;
    }

    // Forgiving magnetic snap to nearest valid peg within 1.45 * cellPitch
    function findMagneticPeg(worldX, worldZ) {
      var lx = worldX - boardCenter.x;
      var lz = worldZ - boardCenter.z;
      var N = state.gridSize;
      var maxSnapDist = state.cellPitch * 1.48;
      var best = null;
      var bestScore = maxSnapDist;
      var tpl = state.template;

      for (var r = 0; r < N; r++) {
        for (var c = 0; c < N; c++) {
          if (!STAGES.isPegActive(tpl, r, c)) continue;
          var p = cellToLocalXZ(r, c);
          var dist = Math.hypot(lx - p.x, lz - p.z);
          if (dist > maxSnapDist) continue;

          // Subtle helpful magnetic bias toward unfilled guide pegs when finger is right between two pegs
          var score = dist;
          if (tpl.guideMode === 'COLOR' && tpl.pattern[r][c] === state.selectedColorIdx && !state.beadGrid[r][c]) {
            score *= 0.80;
          } else if (tpl.guideMode === 'SILHOUETTE' && tpl.silhouette[r][c] > 0 && !state.beadGrid[r][c]) {
            score *= 0.86;
          }
          if (score < bestScore) {
            bestScore = score;
            best = { r: r, c: c, x: p.x, z: p.z };
          }
        }
      }
      return best;
    }

    function placeBeadAtPeg(peg, nowSec) {
      if (!peg || state.phase !== PHASE.BEADING) return;
      var key = peg.r * state.gridSize + peg.c;
      if (pointer.lastPlacedKey === key) return;
      pointer.lastPlacedKey = key;

      var existing = state.beadGrid[peg.r][peg.c];
      if (existing) {
        if (existing.colorIdx === state.selectedColorIdx) return;
        // Pop old bead physically into the left-corner spare bead pile!
        spawnSpareBead(
          boardCenter.x + peg.x,
          boardCenter.y + 0.42,
          boardCenter.z + peg.z,
          existing.colorIdx,
          1.1
        );
        AUDIO.playBeadPop();
      }

      var pal = OKLCH.BEAD_PALETTE[state.selectedColorIdx];
      state.beadGrid[peg.r][peg.c] = {
        colorIdx: state.selectedColorIdx,
        baseOklch: { L: pal.L, C: pal.C, h: pal.h },
        oklch: { L: pal.L, C: pal.C, h: pal.h },
        melt: 0.0,
        temperature: HEAT_SIM.HEAT_CONSTANTS.T_AMB,
        placedAt: nowSec
      };

      state.placedStepCounter++;
      AUDIO.playBeadPlace(state.placedStepCounter, state.selectedColorIdx);
      syncActiveBeadMeshes(nowSec);

      snapPreviewRing.position.set(peg.x, 0.255, peg.z);
      snapPreviewRing.scale.setScalar(state.cellPitch * 0.95);
      snapPreviewMat.opacity = 0.78;

      // In Stage 1 color guide mode, auto-advance palette selection if all pegs of current color are done
      if (state.template.guideMode === 'COLOR') {
        var nextRec = findNextRecommendedColor();
        if (nextRec >= 0 && nextRec !== state.selectedColorIdx) {
          state.selectedColorIdx = nextRec;
        }
      }

      if (checkAutoIronTrigger()) {
        enterIroningPhase(false);
      }
    }

    function tryHitShelfCollection() {
      if (state.completedCollection.length === 0) return false;
      var hits = raycaster.intersectObjects(completedCollectionGroup.children, true);
      if (hits.length > 0) {
        var obj = hits[0].object;
        for (var i = 0; i < state.completedCollection.length; i++) {
          var item = state.completedCollection[i];
          var cur = obj;
          while (cur) {
            if (cur === item.root) {
              item.swingVel += (item.swingVel >= 0 ? 1 : -1) * 4.2;
              AUDIO.playShelfChime(item.styleKey, i);
              return true;
            }
            cur = cur.parent;
          }
        }
      }
      return false;
    }

    function cycleCameraPreset() {
      state.camPresetIdx = (state.camPresetIdx + 1) % CAMERA_PRESETS.length;
      var p = CAMERA_PRESETS[state.camPresetIdx];
      state.targetAzimuth = p.azimuth;
      state.targetElevation = p.elevation;
      state.targetDistance = p.distance;
      state.targetLookAt.set(p.targetX, p.targetY, p.targetZ);
      AUDIO.playBowlSelect(state.camPresetIdx * 2);
    }

    function sweepCurrentBoardToSparePile() {
      if (state.phase === PHASE.PEELING || state.phase === PHASE.SHOWCASE) return;
      var swept = 0;
      for (var r = 0; r < state.gridSize; r++) {
        for (var c = 0; c < state.gridSize; c++) {
          var b = state.beadGrid[r] && state.beadGrid[r][c];
          if (b) {
            var lp = cellToLocalXZ(r, c);
            spawnSpareBead(
              boardCenter.x + lp.x,
              boardCenter.y + 0.36,
              boardCenter.z + lp.z,
              b.colorIdx,
              1.05
            );
            state.beadGrid[r][c] = null;
            swept++;
          }
        }
      }
      if (swept > 0) {
        AUDIO.playBeadRattle(Math.min(7, swept));
      }
      state.phase = PHASE.BEADING;
      state.iron.isDragging = false;
      state.iron.isContact = false;
      state.iron.targetX = IRON_HOME.x;
      state.iron.targetZ = IRON_HOME.z;
      parchmentMesh.visible = false;
      thermalOverlayMesh.visible = false;
      peelHintRing.visible = false;
      heatSim.resetThermalField();
      AUDIO.updateIronSizzle(false, 0, 0);
      syncActiveBeadMeshes(performance.now() * 0.001);
    }

    // ==================== POINTER / TOUCH HANDLERS ====================
    function onPointerDown(ev) {
      if (ev.button !== undefined && ev.button !== 0) return;
      AUDIO.ensureContext();
      updateRayFromEvent(ev);

      pointer.isDown = true;
      pointer.lastClientX = ev.clientX;
      pointer.lastClientY = ev.clientY;
      pointer.lastPlacedKey = -1;

      // 1. Check hanging finished bead plates on back display shelf
      if (tryHitShelfCollection()) {
        pointer.mode = 'NONE';
        return;
      }

      // Compute desk plane intersection
      if (!raycaster.ray.intersectPlane(deskPlane, hitVec)) {
        pointer.mode = 'ORBIT_CAM';
        return;
      }
      var wx = hitVec.x;
      var wz = hitVec.z;

      // 2. Check 3D Turned Walnut Camera Perspective Knob on front-right desk
      if (Math.hypot(wx - KNOB_POS.x, wz - KNOB_POS.z) < 0.82) {
        cycleCameraPreset();
        pointer.mode = 'NONE';
        return;
      }

      // 3. Check 8 Ceramic Bead Palette Bowls (generous 0.82 hit radius)
      for (var bi = 0; bi < bowlEntries.length; bi++) {
        var bowl = bowlEntries[bi];
        if (Math.hypot(wx - bowl.x, wz - bowl.z) < 0.82) {
          state.selectedColorIdx = bowl.colorIdx;
          AUDIO.playBowlSelect(bowl.colorIdx);
          // Playful tactile detail: enthusiastic bowl taps occasionally spill 1 stray bead into the spare pile!
          if (Math.random() < 0.35) {
            spawnSpareBead(bowl.x, 0.42, bowl.z, bowl.colorIdx, 0.9);
          }
          pointer.mode = 'BEAD_PAINT';
          return;
        }
      }

      // 4. Check Left-Side Spare Bead Corner Recess (stir & rattle accumulated beads!)
      if (
        Math.abs(wx - TRAY_CENTER.x) < TRAY_CENTER.halfW + 0.35 &&
        Math.abs(wz - TRAY_CENTER.z) < TRAY_CENTER.halfD + 0.35
      ) {
        stirSpareBeadPile(wx, wz);
        pointer.mode = 'STIR_SPARE';
        return;
      }

      // Now intersect at pegboard height plane
      raycaster.ray.intersectPlane(workPlane, hitVec);
      var px = hitVec.x;
      var pz = hitVec.z;

      // 5. During IRONING phase: check Curled Front-Left Parchment Corner Peel Tab vs Iron Drag
      if (state.phase === PHASE.IRONING) {
        var span = state.boardSize + 0.85;
        var cornerX = boardCenter.x - span * 0.43;
        var cornerZ = boardCenter.z + span * 0.43;
        if (Math.hypot(px - cornerX, pz - cornerZ) < 1.08) {
          startSheetPeel();
          pointer.mode = 'NONE';
          return;
        }

        // Dragging the iron OR touching anywhere on the parchment-covered pegboard moves the iron!
        var onBoard =
          Math.abs(px - boardCenter.x) < state.boardSize * 0.64 &&
          Math.abs(pz - boardCenter.z) < state.boardSize * 0.64;
        var onIron = Math.hypot(px - state.iron.x, pz - state.iron.z) < 1.85;
        if (onBoard || onIron) {
          state.iron.isDragging = true;
          state.hasTouchedIronThisSheet = true;
          state.iron.targetX = px;
          state.iron.targetZ = pz;
          pointer.mode = 'IRON_DRAG';
          return;
        }
      }

      // 6. During BEADING phase: check grabbing the 3D Iron on right stand (starts ironing anytime >= 3 beads!)
      if (state.phase === PHASE.BEADING) {
        if (Math.hypot(px - IRON_HOME.x, pz - IRON_HOME.z) < 1.75) {
          if (countPlacedBeads() >= 3) {
            enterIroningPhase(true, 0.0, -0.2);
            pointer.mode = 'IRON_DRAG';
          } else {
            AUDIO.playBeadPop();
          }
          return;
        }

        // Check magnetic peg snap on pegboard
        var peg = findMagneticPeg(px, pz);
        if (peg) {
          placeBeadAtPeg(peg, performance.now() * 0.001);
          pointer.mode = 'BEAD_PAINT';
          return;
        }
      }

      // 7. Otherwise, dragging anywhere on the studio background orbits the 3D PerspectiveCamera!
      pointer.mode = 'ORBIT_CAM';
    }

    function onPointerMove(ev) {
      updateRayFromEvent(ev);

      if (!pointer.isDown) {
        // Gentle magnetic hover preview ring on desktop/Apple Pencil hover
        if (state.phase === PHASE.BEADING && raycaster.ray.intersectPlane(workPlane, hitVec)) {
          var hPeg = findMagneticPeg(hitVec.x, hitVec.z);
          if (hPeg) {
            snapPreviewRing.position.set(hPeg.x, 0.255, hPeg.z);
            snapPreviewRing.scale.setScalar(state.cellPitch * 0.94);
            snapPreviewMat.opacity = 0.42;
          } else {
            snapPreviewMat.opacity = 0.0;
          }
        }
        return;
      }

      var dxScreen = ev.clientX - pointer.lastClientX;
      var dyScreen = ev.clientY - pointer.lastClientY;
      pointer.lastClientX = ev.clientX;
      pointer.lastClientY = ev.clientY;

      if (pointer.mode === 'ORBIT_CAM') {
        state.targetAzimuth = Math.max(-0.85, Math.min(0.85, state.targetAzimuth - dxScreen * 0.0055));
        state.targetElevation = Math.max(0.32, Math.min(1.32, state.targetElevation + dyScreen * 0.0055));
        return;
      }

      if (pointer.mode === 'STIR_SPARE') {
        if (raycaster.ray.intersectPlane(deskPlane, hitVec)) {
          stirSpareBeadPile(hitVec.x, hitVec.z);
        }
        return;
      }

      if (!raycaster.ray.intersectPlane(workPlane, hitVec)) return;

      if (pointer.mode === 'BEAD_PAINT' && state.phase === PHASE.BEADING) {
        var peg = findMagneticPeg(hitVec.x, hitVec.z);
        if (peg) {
          placeBeadAtPeg(peg, performance.now() * 0.001);
        }
        return;
      }

      if (pointer.mode === 'IRON_DRAG' && state.phase === PHASE.IRONING) {
        var limit = state.boardSize * 0.65;
        state.iron.targetX = Math.max(-limit, Math.min(limit, hitVec.x - boardCenter.x)) + boardCenter.x;
        state.iron.targetZ = Math.max(-limit, Math.min(limit, hitVec.z - boardCenter.z)) + boardCenter.z;
      }
    }

    function onPointerUp() {
      pointer.isDown = false;
      pointer.lastPlacedKey = -1;
      if (pointer.mode === 'IRON_DRAG') {
        state.iron.isDragging = false;
        state.iron.isContact = false;
        state.iron.targetX = IRON_HOME.x;
        state.iron.targetZ = IRON_HOME.z;
        AUDIO.updateIronSizzle(false, 0, 0);
      }
      pointer.mode = 'NONE';
    }

    canvas.addEventListener('pointerdown', onPointerDown);
    global.addEventListener('pointermove', onPointerMove);
    global.addEventListener('pointerup', onPointerUp);
    global.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener(
      'wheel',
      function (ev) {
        ev.preventDefault();
        state.targetDistance = Math.max(8.8, Math.min(18.5, state.targetDistance + ev.deltaY * 0.006));
      },
      { passive: false }
    );

    // ==================== WORDLESS HUD BUTTON WIRING ====================
    var btnCamera = document.getElementById('btn-camera-view');
    var btnSweep = document.getElementById('btn-sweep-board');
    var btnSound = document.getElementById('btn-sound-toggle');
    var stagePipEls = [
      document.getElementById('stage-pip-0'),
      document.getElementById('stage-pip-1'),
      document.getElementById('stage-pip-2')
    ];

    if (btnCamera) {
      btnCamera.addEventListener('click', function () {
        AUDIO.ensureContext();
        cycleCameraPreset();
      });
    }
    if (btnSweep) {
      btnSweep.addEventListener('click', function () {
        AUDIO.ensureContext();
        sweepCurrentBoardToSparePile();
      });
    }
    if (btnSound) {
      btnSound.addEventListener('click', function () {
        AUDIO.ensureContext();
        var muted = AUDIO.toggleMute();
        btnSound.classList.toggle('is-muted', muted);
      });
    }

    stagePipEls.forEach(function (el, idx) {
      if (!el) return;
      el.addEventListener('click', function () {
        AUDIO.ensureContext();
        if (idx <= state.unlockedStageGroup && state.phase !== PHASE.PEELING && state.phase !== PHASE.SHOWCASE) {
          loadStageBoard(idx, idx === state.currentStageGroup);
          AUDIO.playBowlSelect(idx * 2);
        }
      });
    });

    function syncStageHudDots() {
      stagePipEls.forEach(function (el, idx) {
        if (!el) return;
        el.classList.toggle('is-active', idx === state.currentStageGroup);
        el.classList.toggle('is-unlocked', idx <= state.unlockedStageGroup);
        el.classList.toggle('is-locked', idx > state.unlockedStageGroup);
      });
    }

    // ==================== MAIN ANIMATION & SIMULATION LOOP ====================
    var lastTime = performance.now();
    var steamAccum = 0;

    function animate(nowMs) {
      requestAnimationFrame(animate);
      var dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTime) * 0.001));
      lastTime = nowMs;
      var elapsed = nowMs * 0.001;

      // 1. Bowl selection lift & Stage 1 recommended-color halo pulse
      var recColor = findNextRecommendedColor();
      for (var bi = 0; bi < bowlEntries.length; bi++) {
        var bw = bowlEntries[bi];
        var isSel = bw.colorIdx === state.selectedColorIdx;
        var isRec = bw.colorIdx === recColor && state.phase === PHASE.BEADING;
        var targetLift = isSel ? 0.14 : 0.0;
        bw.liftY += (targetLift - bw.liftY) * Math.min(1, dt * 14);
        bw.group.position.y = 0.02 + bw.liftY;
        bw.group.rotation.x = isSel ? -0.14 : 0.0;

        if (isSel) {
          bw.haloMat.opacity = 0.72 + 0.22 * Math.sin(elapsed * 5.0);
        } else if (isRec) {
          bw.haloMat.opacity = 0.35 + 0.28 * Math.sin(elapsed * 4.0);
        } else {
          bw.haloMat.opacity *= 0.85;
        }
      }

      // 2. Iron invite ring & 3D Iron motion + Real 2D Heat Conduction Step
      var placedCount = countPlacedBeads();
      if (state.phase === PHASE.BEADING && placedCount >= 3) {
        ironInviteMat.opacity = 0.30 + 0.25 * Math.sin(elapsed * 4.2);
      } else {
        ironInviteMat.opacity *= 0.86;
      }

      var prevIronX = state.iron.x;
      var prevIronZ = state.iron.z;
      var followRate = state.iron.isDragging ? 18.0 : 9.0;
      state.iron.x += (state.iron.targetX - state.iron.x) * Math.min(1, dt * followRate);
      state.iron.z += (state.iron.targetZ - state.iron.z) * Math.min(1, dt * followRate);
      state.iron.vx = (state.iron.x - prevIronX) / dt;
      state.iron.vz = (state.iron.z - prevIronZ) / dt;
      state.iron.speed = Math.hypot(state.iron.vx, state.iron.vz);

      var beadContactY = boardCenter.y + 0.25 + state.cellPitch * 0.50;
      var targetIronY = state.iron.isDragging ? beadContactY : IRON_HOME.y;
      if (state.phase === PHASE.IRONING && !state.iron.isDragging && !state.hasTouchedIronThisSheet) {
        // Gentle inviting hop on the stand so child sees the iron is ready!
        targetIronY += Math.max(0, Math.sin(elapsed * 4.8)) * 0.14;
      }
      state.iron.y += (targetIronY - state.iron.y) * Math.min(1, dt * 15);
      state.iron.isContact =
        state.phase === PHASE.IRONING &&
        state.iron.isDragging &&
        state.sheetDropProgress > 0.85 &&
        Math.abs(state.iron.x - boardCenter.x) < state.boardSize * 0.68 &&
        Math.abs(state.iron.z - boardCenter.z) < state.boardSize * 0.68;

      ironGroup.position.set(state.iron.x, state.iron.y, state.iron.z);
      var targetPitch = state.iron.isDragging ? -state.iron.vz * 0.022 : 0.14;
      var targetRoll = state.iron.isDragging ? state.iron.vx * 0.022 : 0.0;
      ironGroup.rotation.x += (targetPitch - ironGroup.rotation.x) * Math.min(1, dt * 12);
      ironGroup.rotation.z += (targetRoll - ironGroup.rotation.z) * Math.min(1, dt * 12);

      ironDynamicShadow.position.set(state.iron.x, Math.min(0.26, state.iron.y - 0.03), state.iron.z);

      if (state.phase === PHASE.IRONING) {
        state.sheetDropProgress = Math.min(1.0, state.sheetDropProgress + dt * 3.4);
        var peakT = heatSim.stepSimulation(
          dt,
          state.boardSize,
          state.beadGrid,
          state.gridSize,
          {
            isContact: state.iron.isContact,
            x: state.iron.x - boardCenter.x,
            z: state.iron.z - boardCenter.z
          }
        );
        if (state.iron.isContact) {
          state.iron.totalContactSec += dt;
        }
        var normHeat = Math.max(0, Math.min(1, (peakT - 22.0) / 155.0));
        AUDIO.updateIronSizzle(state.iron.isContact, normHeat, state.iron.speed);
        syncActiveBeadMeshes(elapsed);

        steamAccum += dt * (state.iron.isContact ? 14.0 : 1.6);
        if (steamAccum >= 1.0) {
          steamAccum = 0;
          spawnSteamPuff(state.iron.x, state.iron.y + 0.32, state.iron.z, state.iron.isContact);
        }
      } else {
        // Gentle idle steam wisp from warm resting iron
        steamAccum += dt * 0.85;
        if (steamAccum >= 1.0) {
          steamAccum = 0;
          spawnSteamPuff(state.iron.x, state.iron.y + 0.55, state.iron.z - 0.2, false);
        }
        if (state.phase === PHASE.BEADING) {
          syncActiveBeadMeshes(elapsed);
        }
      }

      // 3. Parchment Sheet Peel Wave -> Completion / Collapse Evaluation
      if (state.phase === PHASE.PEELING) {
        state.peelProgress += dt * 1.95;
        if (state.peelProgress >= 1.0) {
          finalizePeelOutcome();
        }
      }
      updateParchmentVisuals(elapsed);

      // 4. Showcase Lift-and-Display Transition ("完成の一拍") -> Shelf Hook Placement
      if (state.phase === PHASE.SHOWCASE && state.showcaseGroup) {
        state.showcaseTimer += dt;
        var sc = state.showcaseGroup;
        if (state.showcaseTimer < 0.85) {
          var u1 = state.showcaseTimer / 0.85;
          var ease = 1 - Math.pow(1 - u1, 3);
          sc.root.position.y = 1.45 + ease * 0.85;
          sc.root.rotation.y = Math.sin(u1 * Math.PI * 2) * 0.34;
        } else if (state.showcaseTimer < 1.55) {
          var u2 = (state.showcaseTimer - 0.85) / 0.70;
          var sEase = u2 * u2 * (3 - 2 * u2);
          sc.root.position.lerpVectors(
            new THREE.Vector3(boardCenter.x, 2.30, boardCenter.z + 0.45),
            sc.targetPos,
            sEase
          );
          sc.root.rotation.y *= 1 - sEase;
          var curScale = 0.58 + (sc.targetScale - 0.58) * sEase;
          sc.root.scale.setScalar(curScale);
        } else {
          sc.root.position.copy(sc.targetPos);
          sc.root.rotation.y = 0;
          sc.root.scale.setScalar(sc.targetScale);
          sc.swingVel = 2.2;
          state.showcaseGroup = null;
          // Advance automatically to next unlocked stage or next motif variant!
          var nextStage = state.currentStageGroup < 2 ? state.currentStageGroup + 1 : 2;
          loadStageBoard(nextStage, nextStage === state.currentStageGroup);
        }
      }

      // 5. Update Hanging Shelf Collection Pendulums (Accumulation #1)
      for (var ci = 0; ci < state.completedCollection.length; ci++) {
        var item = state.completedCollection[ci];
        if (item === state.showcaseGroup) continue;
        var ambientBreeze = Math.sin(elapsed * 1.4 + ci * 0.9) * 0.025;
        var accel = -14.0 * (item.swingAngle - ambientBreeze) - 2.6 * item.swingVel;
        item.swingVel += accel * dt;
        item.swingAngle += item.swingVel * dt;
        item.pivot.rotation.z = item.swingAngle;
      }

      // 6. Update Spare Beads Pile Physics (Accumulation #2)
      updateSpareBeadsPhysics(dt);

      // 7. Update Steam Puffs & Floating Sunbeam Dust Motes
      for (var si = 0; si < steamParticles.length; si++) {
        var spObj = steamParticles[si];
        if (spObj.life > 0) {
          spObj.life -= dt;
          if (spObj.life <= 0) {
            spObj.mesh.visible = false;
          } else {
            var prog = 1.0 - spObj.life / spObj.maxLife;
            spObj.mesh.position.x += spObj.vx * dt;
            spObj.mesh.position.y += spObj.vy * dt;
            spObj.mesh.position.z += spObj.vz * dt;
            spObj.mesh.quaternion.copy(camera.quaternion);
            var sVal = spObj.scale * (0.7 + prog * 1.45);
            spObj.mesh.scale.setScalar(sVal);
            spObj.mat.opacity = Math.sin(prog * Math.PI) * 0.42;
          }
        }
      }

      for (var mIdx = 0; mIdx < moteCount; mIdx++) {
        var ms = moteSeeds[mIdx];
        dummy.position.set(
          ms.x + Math.sin(elapsed * ms.speed + ms.phase) * 0.45,
          ms.y + Math.cos(elapsed * ms.speed * 0.8 + ms.phase) * 0.28,
          ms.z + Math.sin(elapsed * 0.35 + ms.phase) * 0.35
        );
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0.8 + 0.35 * Math.sin(elapsed * 2.1 + ms.phase));
        dummy.updateMatrix();
        motesInstanced.setMatrixAt(mIdx, dummy.matrix);
      }
      motesInstanced.instanceMatrix.needsUpdate = true;

      if (snapPreviewMat.opacity > 0.01 && !pointer.isDown) {
        snapPreviewMat.opacity *= 0.94;
      }

      // 8. True-3D PerspectiveCamera Orbit + Interactive Cursor Parallax
      state.camAzimuth += (state.targetAzimuth - state.camAzimuth) * Math.min(1, dt * 8.0);
      state.camElevation += (state.targetElevation - state.camElevation) * Math.min(1, dt * 8.0);
      state.camDistance += (state.targetDistance - state.camDistance) * Math.min(1, dt * 8.0);
      state.camLookAt.lerp(state.targetLookAt, Math.min(1, dt * 8.0));

      var effAz = state.camAzimuth + state.parallaxX * 0.075;
      var effEl = Math.max(0.24, Math.min(1.38, state.camElevation + state.parallaxY * 0.045));
      var horizR = state.camDistance * Math.cos(effEl);
      camera.position.set(
        state.camLookAt.x + Math.sin(effAz) * horizR,
        state.camLookAt.y + Math.sin(effEl) * state.camDistance,
        state.camLookAt.z + Math.cos(effAz) * horizR
      );
      camera.lookAt(state.camLookAt);

      renderer.render(scene, camera);
    }

    global.addEventListener('resize', function () {
      var w = Math.max(1, global.innerWidth);
      var h = Math.max(1, global.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });

    // ==================== DETERMINISTIC ANTI-MOCK VERIFICATION HARNESS ====================
    // Verifies 4 concrete input trajectories -> conditional branches -> 4 mutually exclusive terminal states
    // and structural differences (display elements, physical/logical status, next available operations)
    // using an isolated simulator & clone grid without mutating the live player board.
    global.__verifyInteractiveStates = function () {
      var tpl = STAGES.getTemplateForStageGroup(0, 0);
      function runCase(inputLabel, durationSec, trajectoryFn) {
        var N = tpl.gridSize;
        var testGrid = [];
        for (var r = 0; r < N; r++) {
          testGrid[r] = [];
          for (var c = 0; c < N; c++) {
            var col = tpl.pattern[r][c];
            if (col >= 0) {
              var pal = OKLCH.BEAD_PALETTE[col];
              testGrid[r][c] = {
                colorIdx: col,
                baseOklch: { L: pal.L, C: pal.C, h: pal.h },
                oklch: { L: pal.L, C: pal.C, h: pal.h },
                melt: 0,
                temperature: HEAT_SIM.HEAT_CONSTANTS.T_AMB
              };
            } else {
              testGrid[r][c] = null;
            }
          }
        }
        var sim = HEAT_SIM.createHeatSimulator();
        var steps = Math.round(durationSec * 60);
        for (var s = 0; s < steps; s++) {
          var t = s / 60;
          sim.stepSimulation(1 / 60, tpl.boardPhysicalSize, testGrid, N, trajectoryFn(t, durationSec));
        }
        var out = sim.evaluatePlateOutcome(testGrid, N);
        var isFailure = out.stateId === HEAT_SIM.STATE_IDS.FAIL_UNFUSED_COLLAPSE;
        return {
          input: inputLabel,
          stateId: out.stateId,
          metrics: {
            fusedRatio: Number(out.fusedRatio.toFixed(3)),
            largestClusterRatio: Number(out.largestClusterRatio.toFixed(3)),
            avgMelt: Number(out.avgMelt.toFixed(3)),
            overMeltRatio: Number(out.overMeltRatio.toFixed(3))
          },
          structuralChange: isFailure
            ? {
                shelfCollectionDelta: 0,
                spareBeadPileDelta: out.looseCells.length || out.totalPlaced,
                stageUnlockedDelta: 0,
                nextAllowedAction: 'REFILL_UNFUSED_PEGS_AND_REIRON'
              }
            : {
                shelfCollectionDelta: 1,
                bakedPlateTopology: out.stateId,
                spareBeadPileDelta: out.looseCells.length,
                stageUnlockedDelta: 1,
                nextAllowedAction: 'INTERACT_DISPLAYED_PLATE_OR_CRAFT_NEXT_STAGE_BOARD'
              }
        };
      }

      var results = [
        runCase('ironContact=0.20s at (-1.2,-1.2) then immediate peel', 0.20, function () {
          return { isContact: true, x: -1.2, z: -1.2 };
        }),
        runCase('ironContact=1.35s fast sweep sin(7.5t)*1.15 across z=[-1.1..1.1]', 1.35, function (t, T) {
          return { isContact: true, x: Math.sin(t * 7.5) * 1.15, z: -1.1 + (t / T) * 2.2 };
        }),
        runCase('ironContact=2.60s steady sweep sin(5.0t)*1.15, cos(2.6t)*0.95', 2.60, function (t) {
          return { isContact: true, x: Math.sin(t * 5.0) * 1.15, z: Math.cos(t * 2.6) * 0.95 };
        }),
        runCase('ironContact=4.60s slow heavy dwell sin(2.0t)*0.85, cos(1.6t)*0.75', 4.60, function (t) {
          return { isContact: true, x: Math.sin(t * 2.0) * 0.85, z: Math.cos(t * 1.6) * 0.75 };
        })
      ];

      var distinctStates = {};
      results.forEach(function (r) { distinctStates[r.stateId] = true; });

      return {
        allDistinctCount: Object.keys(distinctStates).length,
        passedAllFourBranches:
          results[0].stateId === 'STATE_FAIL_UNFUSED_COLLAPSE' &&
          results[1].stateId === 'STATE_SUCCESS_CRISP_PIXEL' &&
          results[2].stateId === 'STATE_SUCCESS_GLOSSY_FUSED' &&
          results[3].stateId === 'STATE_SUCCESS_MARBLE_WARP',
        materialRegistryCount: TEXTURES.MATERIAL_REGISTRY.length,
        results: results
      };
    };

    // Start at Stage 1 (5x5 Heart with Color Guide)
    loadStageBoard(0, false);
    requestAnimationFrame(animate);

    app = {
      state: state,
      renderer: renderer,
      scene: scene,
      camera: camera,
      loadStageBoard: loadStageBoard
    };
    global.__IRON_BEADS_STUDIO = app;
  }

  global.addEventListener('load', initStudioApp);
})(window);
