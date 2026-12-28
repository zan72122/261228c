/* ============================================================================
 * game.js
 * Main Three.js True-3D Game Engine for 『スケートで はいたつ』 (c142)
 * - PerspectiveCamera with active user-drag parallax, orbit yaw/pitch & FOV shift
 * - ACESFilmicToneMapping (exposure 1.08), 2048 PCFSoftShadowMap, PMREMGenerator
 *   + RoomEnvironment studio reflections, OKLCH sky shader + horizon fog
 * - 3 Stages, 2 Persistent Physical Accumulations, 2 Multi-Step Entity Chains,
 *   and 3 Mutually Exclusive Input-Driven Terminal States + Verifier.
 * ============================================================================ */
(function (global) {
  'use strict';

  // Exact numerical counts from the core instruction specification (核の指示文)
  const GAME_COUNTS = {
    STAGES_TOTAL: 3,               // 第1段階(静かな通り), 第2段階(邪魔もの出現), 第3段階(通り全体が寄ってくる)
    ACCUMULATION_TYPES: 2,         // 1: 玄関に1つずつ積まれる空箱, 2: 通りに残る落とした荷物
    INITIAL_CARRIED_PARCELS: 6,    // 背中のラックに積む初期荷物数
    DELIVERY_HOUSES_COUNT: 6,      // 配達先の家 6軒
    POP_SIGNS_COUNT: 6,            // パタッと開く立て看板 6基
    FRIENDLY_DOGS_COUNT: 4,        // 駆け寄る犬 4匹
    WATER_PUDDLES_COUNT: 8,        // 水たまり 8箇所 (第1段階3箇所 + 第2・3段階5箇所)
    STREET_VANS_COUNT: 4,          // 横切る車・バン 4台
    PATROL_DRONES_COUNT: 5,        // 荷物を狙うドローン 5機
    CLOSING_WALL_UNITS_COUNT: 16,  // 第3段階で内側へ寄ってくる通り設備 16ユニット (左右8対)
    OVERLOAD_DRONE_LIMIT: 3,       // ドローン3機同時吸着による過負荷転倒閾値
    FULL_FESTIVAL_MIN_BOXES: 4     // 満杯はいたつ達成(STATE_FULL_PORCH_FESTIVAL)の配達箱数閾値
  };

  // Built-in Studio RoomEnvironment (THREE.Scene subclass for PMREMGenerator)
  class StudioRoomEnvironment extends THREE.Scene {
    constructor() {
      super();
      const boxGeo = new THREE.BoxGeometry(1, 1, 1);

      // Neutral studio enclosure
      const roomMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0.24, 0.27, 0.34),
        side: THREE.BackSide,
        roughness: 0.85,
        metalness: 0.05
      });
      const room = new THREE.Mesh(boxGeo, roomMat);
      room.scale.set(32, 24, 32);
      room.position.set(0, 8, 0);
      this.add(room);

      function addPanel(x, y, z, sx, sy, sz, r, g, b) {
        const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
        const p = new THREE.Mesh(boxGeo, m);
        p.position.set(x, y, z);
        p.scale.set(sx, sy, sz);
        return p;
      }

      // High-intensity warm key, cool sky fill, and rim softboxes for crisp metal/water reflections
      this.add(addPanel(0, 19.5, 0, 14, 0.4, 14, 4.2, 4.1, 3.8));
      this.add(addPanel(-14.5, 9, 4, 0.4, 8, 10, 2.2, 2.8, 4.0));
      this.add(addPanel(14.5, 8, -3, 0.4, 7, 10, 4.0, 2.9, 1.9));
      this.add(addPanel(0, 7, 15.2, 12, 6, 0.4, 2.6, 3.1, 3.8));
      this.add(addPanel(0, -3.5, 0, 28, 0.4, 28, 0.35, 0.42, 0.32));
    }
  }

  // Sky Gradient Dome Shader (OKLCH zenith -> mid sky -> warm golden horizon)
  function createSkyDomeMesh() {
    const T = global.SkateTextures;
    const cZenith = T.oklchThreeColor(0.55, 0.135, 246);
    const cMid = T.oklchThreeColor(0.74, 0.095, 228);
    const cHorizon = T.oklchThreeColor(0.84, 0.075, 78);
    const cSun = T.oklchThreeColor(0.96, 0.08, 86);

    const skyMat = new THREE.ShaderMaterial({
      name: 'mat_sky_gradient',
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: cZenith },
        uMid: { value: cMid },
        uHorizon: { value: cHorizon },
        uSunColor: { value: cSun },
        uSunDir: { value: new THREE.Vector3(0.45, 0.62, 0.64).normalize() }
      },
      vertexShader: [
        'varying vec3 vLocalDir;',
        'void main() {',
        '  vLocalDir = normalize(position);',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uZenith;',
        'uniform vec3 uMid;',
        'uniform vec3 uHorizon;',
        'uniform vec3 uSunColor;',
        'uniform vec3 uSunDir;',
        'varying vec3 vLocalDir;',
        'void main() {',
        '  vec3 d = normalize(vLocalDir);',
        '  float h = clamp(d.y, 0.0, 1.0);',
        '  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.30, h));',
        '  col = mix(col, uZenith, smoothstep(0.26, 0.88, h));',
        '  float sunAmt = max(dot(d, uSunDir), 0.0);',
        '  col += uSunColor * (pow(sunAmt, 24.0) * 0.32 + pow(sunAmt, 160.0) * 0.55);',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });

    const dome = new THREE.Mesh(new THREE.SphereGeometry(860, 32, 24), skyMat);
    dome.name = 'SkyGradientDome';
    dome.frustumCulled = false;
    return { dome: dome, horizonColor: cHorizon };
  }

  // Main Game Instance
  function initSkateDeliveryGame() {
    const canvas = document.getElementById('webgl-canvas');
    const container = document.getElementById('game-container');
    if (!canvas || !container) return null;

    const renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();

    // PMREMGenerator + RoomEnvironment for physical metal/water/glass reflections
    const RoomEnv = THREE.RoomEnvironment || StudioRoomEnvironment;
    if (!THREE.RoomEnvironment) THREE.RoomEnvironment = StudioRoomEnvironment;
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const envTarget = pmremGenerator.fromScene(new RoomEnv(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Sky gradient & atmospheric horizon fog
    const sky = createSkyDomeMesh();
    scene.add(sky.dome);
    scene.fog = new THREE.Fog(sky.horizonColor, 90, 680);

    // True-3D PerspectiveCamera (never fixed: responds dynamically to drag & motion)
    const camera = new THREE.PerspectiveCamera(
      52,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.25,
      950
    );
    camera.position.set(0, 5.4, -10.5);

    // Lighting: 2048 PCFSoftShadowMap Directional Sun + Hemisphere bounce
    const hemiLight = new THREE.HemisphereLight(
      global.SkateTextures.oklchThreeColor(0.84, 0.08, 232),
      global.SkateTextures.oklchThreeColor(0.48, 0.09, 130),
      0.62
    );
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(
      global.SkateTextures.oklchThreeColor(0.97, 0.045, 84),
      1.32
    );
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 1.0;
    sunLight.shadow.camera.far = 95.0;
    sunLight.shadow.camera.left = -22;
    sunLight.shadow.camera.right = 22;
    sunLight.shadow.camera.top = 24;
    sunLight.shadow.camera.bottom = -20;
    sunLight.shadow.bias = -0.00045;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);
    scene.add(sunLight.target);

    // Build Procedural PBR Material Library (all 22 surface materials have map/bumpMap/roughnessMap)
    const matLib = global.SkateTextures.buildMaterialLibrary();
    const mats = matLib.mats;
    const contactMat = matLib.contactShadowMat;

    // Build 4-Level Clipmap Terrain + Distance-Switched Solid Impostor Townscape
    const clipmapSystem = global.SkateClipmap.createClipmapImpostorSystem(scene, mats);

    // Build Hero Skater, 6 Delivery Houses, Street Hazards & Stage-3 Closing Street
    const skaterMesh = global.SkateEntities.createSkaterCourier(mats, contactMat);
    scene.add(skaterMesh.root);

    const houses = global.SkateEntities.createDeliveryHouses(scene, mats, contactMat);
    const world = global.SkateEntities.createStreetWorldEntities(scene, mats, contactMat);
    const audio = global.SkateAudio.createAudioEngine();

    // Persistent Accumulation Containers
    const droppedParcelsGroup = new THREE.Group();
    droppedParcelsGroup.name = 'AccumulatedDroppedParcels';
    scene.add(droppedParcelsGroup);

    const flyingParcelsGroup = new THREE.Group();
    scene.add(flyingParcelsGroup);

    const droppedParcels = []; // Accumulation 2: stays permanently on the street across laps!
    const flyingParcels = [];

    // Live Input State (evaluated directly inside simulation branching conditions every frame)
    const input = {
      hasStarted: false,
      pointerDown: false,
      pointerId: null,
      startClientX: 0,
      startClientY: 0,
      lastClientX: 0,
      lastClientY: 0,
      dragNormX: 0,     // [-1, +1] lateral steering target & camera orbit yaw
      dragNormY: 0,     // [-1, +1] >0 downward drag = aerodynamic crouch-duck; <0 tall glide
      dragVelocityX: 0, // horizontal flick velocity
      plazaAngle: 0
    };

    // Game & Entity State Model
    const state = {
      lapNumber: 1,
      recoveryMode: false,
      currentStage: 1,              // 1, 2, or 3
      terminalState: null,          // null | 'STATE_FULL_PORCH_FESTIVAL' | 'STATE_SCRAPPY_PARTIAL_DELIVERY' | 'STATE_OVERLOAD_CART_TUMBLE'
      isGoalFulfilled: false,
      selectedBranch: 'CENTER_VAN_AVE', // 'LEFT_DOG_ALLEY' | 'CENTER_VAN_AVE' | 'RIGHT_DRONE_ARCADE'
      firstDeliveredBranch: null,   // Determines downstream hazard amplification & parcel theme!
      activeParcelTheme: 'SQUARE_CARTON',
      totalPorchEmptyBoxes: 0,      // Accumulation 1 total across town
      lapDeliveredBoxes: 0,         // Boxes delivered in current run
      totalDroppedRoadParcels: 0,   // Accumulation 2 total on street
      chainEventsLog: [],           // Records multi-step cross-entity causal propagations
      time: 0,
      skater: {
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        speed: 8.6,
        headingYaw: 0,
        crouchFactor: 0,            // 0 = upright, 1 = deep duck under signs/awnings/drone hooks
        autoDuckTimer: 0,
        balanceState: 'STEADY',     // 'STEADY' | 'STAGGERED' | 'MAGNET_EXPOSED' | 'CROUCH_TUCK'
        staggerTimer: 0,
        wobblePhase: 0,
        status: 'SKATING',          // 'SKATING' | 'FESTIVAL_SPIN' | 'CURB_REST' | 'OVERLOAD_TUMBLED'
        latchedDrones: 0,
        carriedParcels: []
      },
      cam: {
        x: 0,
        y: 5.4,
        z: -10.5,
        lookX: 0,
        lookY: 1.5,
        lookZ: 8.0,
        fov: 52
      }
    };

    function populateInitialRack(themeOverride) {
      const baseThemes = ['SQUARE_CARTON', 'ROUND_HATBOX', 'SQUARE_CARTON', 'LONG_TUBE', 'ROUND_HATBOX', 'SQUARE_CARTON'];
      state.skater.carriedParcels = [];
      for (let i = 0; i < GAME_COUNTS.INITIAL_CARRIED_PARCELS; i++) {
        state.skater.carriedParcels.push(themeOverride || baseThemes[i % baseThemes.length]);
      }
      skaterMesh.rebuildRackParcels(state.skater.carriedParcels);
    }

    function applyParcelThemeToRack(theme) {
      state.activeParcelTheme = theme;
      for (let i = 0; i < state.skater.carriedParcels.length; i++) {
        state.skater.carriedParcels[i] = theme;
      }
      skaterMesh.rebuildRackParcels(state.skater.carriedParcels);
    }

    // Spawns Accumulation 2: a dropped parcel that bounces & settles permanently on the street
    function ejectDroppedParcelToStreet(x, z, forceTheme, burstAngle) {
      if (state.skater.carriedParcels.length === 0) return null;
      const poppedType = forceTheme || state.skater.carriedParcels.pop();
      if (forceTheme && state.skater.carriedParcels.length > 0) {
        state.skater.carriedParcels.pop();
      }
      skaterMesh.rebuildRackParcels(state.skater.carriedParcels);

      const mesh = global.SkateGeometries.createClosedParcelMesh(poppedType, mats);
      const ao = global.SkateEntities.createContactShadow(contactMat, 0.42, 0.42);
      const wrap = new THREE.Group();
      wrap.position.set(x, 0, z);
      mesh.position.y = 1.15;
      wrap.add(ao, mesh);

      // Recovery beacon ring (shown during RECOVERY_RUN mode)
      const beacon = new THREE.Mesh(
        new THREE.TorusGeometry(0.68, 0.045, 12, 24),
        mats.mat_accent_gold
      );
      beacon.rotation.x = Math.PI * 0.5;
      beacon.position.y = 0.04;
      beacon.visible = state.recoveryMode;
      wrap.add(beacon);

      droppedParcelsGroup.add(wrap);

      const ang = burstAngle !== undefined ? burstAngle : ((droppedParcels.length * 1.9) % (Math.PI * 2));
      const spd = burstAngle !== undefined ? 2.6 : 1.7;
      const dp = {
        id: droppedParcels.length,
        parcelType: poppedType,
        group: wrap,
        mesh: mesh,
        beacon: beacon,
        x: x,
        z: z,
        y: 1.15,
        vx: Math.cos(ang) * spd,
        vy: 3.4,
        vz: Math.sin(ang) * spd - 0.8,
        state: 'SETTLING', // 'SETTLING' -> 'ROAD_OBSTACLE' -> 'RECOVERED'
        collected: false
      };
      droppedParcels.push(dp);
      state.totalDroppedRoadParcels = droppedParcels.filter(function (p) { return !p.collected; }).length;
      audio.playParcelDrop();
      updatePictorialHUD();
      return dp;
    }

    // Launches a parcel arc to a house porch -> stacks OpenEmptyBox (Accumulation 1)
    function launchDeliveryToHouse(house, boxCount) {
      const count = Math.min(boxCount, state.skater.carriedParcels.length);
      if (count <= 0) return;

      // First delivered house sets downstream street hazard amplification & parcel theme!
      if (!state.firstDeliveredBranch) {
        state.firstDeliveredBranch = house.cfg.branch;
        applyParcelThemeToRack(house.cfg.parcelTheme);
        state.chainEventsLog.push('FIRST_HOUSE_THEME->' + house.cfg.branch + ':' + house.cfg.parcelTheme);
      }

      house.deliveredThisLap = true;
      for (let k = 0; k < count; k++) {
        const pType = state.skater.carriedParcels.pop() || house.cfg.parcelTheme;
        const flyMesh = global.SkateGeometries.createClosedParcelMesh(pType, mats);
        flyMesh.position.set(state.skater.x, 1.35 + k * 0.25, state.skater.z);
        flyingParcelsGroup.add(flyMesh);
        flyingParcels.push({
          mesh: flyMesh,
          house: house,
          startX: state.skater.x,
          startY: 1.35 + k * 0.25,
          startZ: state.skater.z,
          targetX: house.cfg.houseX + (house.cfg.side < 0 ? 2.9 : -2.9),
          targetY: 0.55 + house.deliveryCount * 0.40,
          targetZ: house.z,
          t: -k * 0.14,
          variantIdx: k + house.id
        });
      }
      skaterMesh.rebuildRackParcels(state.skater.carriedParcels);
    }

    // Complete Arrival of Delivery Parcel -> Triggers Entity B (House) -> Entity C (Stage Controller)
    function onParcelArrivedAtPorch(fp) {
      const house = fp.house;
      house.addAccumulatedEmptyBox(fp.variantIdx);
      state.totalPorchEmptyBoxes++;
      state.lapDeliveredBoxes++;
      audio.playDeliveryPop(state.lapDeliveredBoxes);
      state.chainEventsLog.push('PORCH_STACK_ACCUMULATED->house_' + house.id + '_count_' + house.deliveryCount);
      updatePictorialHUD();
    }

    // Reset / Next-Lap / Recovery-Run Mode Transitions
    function startRun(mode) {
      // mode: 'FRESH_RESET' | 'NEXT_LAP_KEEP_ACCUMULATION' | 'RECOVERY_RUN'
      if (mode === 'FRESH_RESET') {
        // Clear accumulated porch boxes & street dropped parcels for a clean slate
        houses.forEach(function (h) {
          while (h.emptyBoxStackAnchor.children.length > 0) {
            h.emptyBoxStackAnchor.remove(h.emptyBoxStackAnchor.children[0]);
          }
          h.deliveryCount = 0;
          h.resident.visible = false;
          h.mailboxState = 'WAITING_BOUNCE';
        });
        while (droppedParcelsGroup.children.length > 0) {
          droppedParcelsGroup.remove(droppedParcelsGroup.children[0]);
        }
        droppedParcels.length = 0;
        state.totalPorchEmptyBoxes = 0;
        state.totalDroppedRoadParcels = 0;
        state.lapNumber = 1;
        state.recoveryMode = false;
      } else if (mode === 'NEXT_LAP_KEEP_ACCUMULATION') {
        state.lapNumber++;
        state.recoveryMode = false;
      } else if (mode === 'RECOVERY_RUN') {
        state.lapNumber++;
        state.recoveryMode = true;
      }

      // Update beacons on existing street parcels
      droppedParcels.forEach(function (dp) {
        if (!dp.collected) {
          dp.beacon.visible = state.recoveryMode;
        }
      });

      while (flyingParcelsGroup.children.length > 0) {
        flyingParcelsGroup.remove(flyingParcelsGroup.children[0]);
      }
      flyingParcels.length = 0;

      houses.forEach(function (h) {
        h.deliveredThisLap = false;
      });

      world.refillStands.forEach(function (rs) {
        rs.used = false;
        rs.boxCluster.visible = true;
      });

      world.popSigns.forEach(function (ps) {
        ps.openAmount = 0;
        ps.boingVel = 0;
        ps.hitCooldown = 0;
        ps.arm.rotation.y = ps.cfg.swingDir * (Math.PI * 0.48);
      });

      world.dogs.forEach(function (dg) {
        dg.x = dg.cfg.homeX;
        dg.z = dg.cfg.z;
        dg.hopY = 0;
        dg.state = 'IDLE';
        dg.hitCooldown = 0;
        dg.group.position.set(dg.x, 0, dg.z);
      });

      world.drones.forEach(function (dr) {
        dr.x = dr.cfg.homeX;
        dr.y = 2.55;
        dr.z = dr.cfg.z;
        dr.aiState = 'PATROL';
        dr.latchSlot = -1;
        dr.cooldown = 0;
        dr.group.position.set(dr.x, dr.y, dr.z);
      });

      world.closingUnits.forEach(function (cu) {
        cu.currentX = cu.openX;
        cu.recoilOffset = 0;
        cu.recoilVel = 0;
        cu.state = 'OPEN';
        cu.hitCooldown = 0;
        cu.group.position.x = cu.openX;
      });

      // Reset Plaza structural visuals
      world.plaza.festivalGroup.visible = false;
      world.plaza.recoveryWagon.visible = false;
      world.plaza.gateBarrierPivot.rotation.z = Math.PI * 0.46;

      state.currentStage = 1;
      state.terminalState = null;
      state.isGoalFulfilled = false;
      state.selectedBranch = 'CENTER_VAN_AVE';
      state.firstDeliveredBranch = null;
      state.activeParcelTheme = 'SQUARE_CARTON';
      state.lapDeliveredBoxes = 0;
      state.chainEventsLog = [];

      state.skater.x = 0;
      state.skater.y = 0;
      state.skater.z = 0;
      state.skater.vx = 0;
      state.skater.speed = 8.8;
      state.skater.headingYaw = 0;
      state.skater.crouchFactor = 0;
      state.skater.autoDuckTimer = 0;
      state.skater.balanceState = 'STEADY';
      state.skater.staggerTimer = 0;
      state.skater.status = 'SKATING';
      state.skater.latchedDrones = 0;
      skaterMesh.dizzyRing.visible = false;
      skaterMesh.root.position.set(0, 0, 0);
      skaterMesh.root.rotation.set(0, 0, 0);

      populateInitialRack();
      hideTerminalActionBar();
      updatePictorialHUD();
    }

    // Enter one of the 3 Mutually Exclusive Terminal States
    function enterTerminalState(terminalId) {
      if (state.terminalState) return;
      state.terminalState = terminalId;

      if (terminalId === 'STATE_FULL_PORCH_FESTIVAL') {
        state.isGoalFulfilled = true;
        state.skater.status = 'FESTIVAL_SPIN';
        state.skater.speed = 0;
        world.plaza.festivalGroup.visible = true;
        world.plaza.recoveryWagon.visible = false;
        world.plaza.gateBarrierPivot.rotation.z = Math.PI * 0.48;
        skaterMesh.dizzyRing.visible = false;
        audio.playVictoryFanfare();
      } else if (terminalId === 'STATE_SCRAPPY_PARTIAL_DELIVERY') {
        state.isGoalFulfilled = true;
        state.skater.status = 'CURB_REST';
        state.skater.speed = 0;
        world.plaza.festivalGroup.visible = false;
        world.plaza.recoveryWagon.visible = true;
        world.plaza.gateBarrierPivot.rotation.z = Math.PI * 0.25;
        skaterMesh.dizzyRing.visible = false;
        audio.playBoing();
      } else if (terminalId === 'STATE_OVERLOAD_CART_TUMBLE') {
        // Un-autocorrected target-unfulfilled failure / overload breakdown state!
        state.isGoalFulfilled = false;
        state.skater.status = 'OVERLOAD_TUMBLED';
        state.skater.speed = 0;
        world.plaza.festivalGroup.visible = false;
        world.plaza.recoveryWagon.visible = false;
        world.plaza.gateBarrierPivot.rotation.z = 0.0; // Wooden barrier slams horizontal closed!
        skaterMesh.dizzyRing.visible = true;

        // Burst all remaining carried parcels radially onto the street as dropped accumulation
        const count = state.skater.carriedParcels.length;
        for (let i = 0; i < count; i++) {
          const ang = (i / Math.max(1, count)) * Math.PI * 2;
          ejectDroppedParcelToStreet(state.skater.x, state.skater.z, null, ang);
        }
        audio.playOverloadTumble();
      }

      showTerminalActionBar(terminalId);
      updatePictorialHUD();
    }

    // Core Deterministic Simulation Step (evaluates user input variables directly in state transitions)
    function stepSimulation(dt) {
      state.time += dt;
      const sk = state.skater;

      // Update flying delivery parcels in flight
      for (let i = flyingParcels.length - 1; i >= 0; i--) {
        const fp = flyingParcels[i];
        fp.t += dt * 2.4;
        if (fp.t < 0) continue;
        const u = Math.min(1, fp.t);
        fp.mesh.position.x = fp.startX + (fp.targetX - fp.startX) * u;
        fp.mesh.position.z = fp.startZ + (fp.targetZ - fp.startZ) * u;
        fp.mesh.position.y = fp.startY + (fp.targetY - fp.startY) * u + Math.sin(u * Math.PI) * 1.9;
        fp.mesh.rotation.y += dt * 5.0;
        if (u >= 1) {
          flyingParcelsGroup.remove(fp.mesh);
          flyingParcels.splice(i, 1);
          onParcelArrivedAtPorch(fp);
        }
      }

      // Settle dropped street parcels (Accumulation 2 -> transitions SETTLING -> ROAD_OBSTACLE)
      for (let i = 0; i < droppedParcels.length; i++) {
        const dp = droppedParcels[i];
        if (dp.collected) continue;
        if (dp.state === 'SETTLING') {
          dp.vy -= 12.5 * dt;
          dp.x = Math.max(-7.2, Math.min(7.2, dp.x + dp.vx * dt));
          dp.z += dp.vz * dt;
          dp.y += dp.vy * dt;
          dp.mesh.rotation.x += dp.vz * dt * 1.5;
          dp.mesh.rotation.z -= dp.vx * dt * 1.5;
          if (dp.y <= 0.02) {
            dp.y = 0.02;
            if (Math.abs(dp.vy) > 1.2) {
              dp.vy = -dp.vy * 0.36;
              dp.vx *= 0.55;
              dp.vz *= 0.55;
            } else {
              dp.vy = 0;
              dp.vx = 0;
              dp.vz = 0;
              dp.mesh.rotation.x = 0;
              dp.mesh.rotation.z = 0;
              dp.state = 'ROAD_OBSTACLE';
              state.chainEventsLog.push('PARCEL_BECAME_ROAD_OBSTACLE->parcel_' + dp.id);
            }
          }
          dp.group.position.set(dp.x, 0, dp.z);
          dp.mesh.position.y = dp.y;
        } else if (state.recoveryMode && dp.beacon.visible) {
          dp.beacon.rotation.z += dt * 2.5;
        }
      }

      // Animate Houses (bouncing mailboxes & waving residents)
      for (let i = 0; i < houses.length; i++) {
        const h = houses[i];
        const ph = state.time * 4.2 + h.animPhase;
        if (!h.deliveredThisLap) {
          h.matRing.scale.setScalar(1.0 + Math.sin(ph) * 0.07);
          h.mailboxPivot.scale.y = 1.0 + Math.sin(ph * 1.3) * 0.08;
        } else {
          h.matRing.scale.setScalar(0.82);
          h.mailboxPivot.rotation.z = Math.sin(ph * 2.0) * 0.14;
        }
        if (h.resident.visible) {
          const curS = h.resident.scale.x;
          const nextS = curS + (1.0 - curS) * Math.min(1, dt * 8);
          h.resident.scale.set(nextS, nextS, nextS);
          h.resident.rotation.z = Math.sin(ph * 2.2) * 0.12;
        }
      }

      // Terminal State Post-Arrival Behaviors
      if (state.terminalState) {
        if (state.terminalState === 'STATE_FULL_PORCH_FESTIVAL') {
          // Spin plaza windmills & allow interactive 360 freestyle skating on plaza!
          world.plaza.windmills.forEach(function (wm, idx) {
            wm.rotation.z += dt * (idx === 0 ? 2.4 : -2.4);
          });
          input.plazaAngle += (0.9 + input.dragNormX * 2.2) * dt;
          const rad = 3.4 + input.dragNormY * 1.4;
          sk.x = Math.cos(input.plazaAngle) * rad;
          sk.z = world.plaza.z + 8.5 + Math.sin(input.plazaAngle) * rad;
          sk.headingYaw = -input.plazaAngle + Math.PI;
          skaterMesh.root.position.set(sk.x, Math.abs(Math.sin(state.time * 6)) * 0.18, sk.z);
          skaterMesh.root.rotation.y = sk.headingYaw;
        } else if (state.terminalState === 'STATE_SCRAPPY_PARTIAL_DELIVERY') {
          // Curb rest wobble beside recovery handcart
          skaterMesh.torsoGroup.rotation.z = Math.sin(state.time * 3.0) * 0.12;
          skaterMesh.torsoGroup.position.y = 0.72;
        } else if (state.terminalState === 'STATE_OVERLOAD_CART_TUMBLE') {
          // Un-autocorrected dizzy tumble state: spinning stars + hovering latched drones
          skaterMesh.dizzyRing.rotation.y += dt * 4.5;
          skaterMesh.torsoGroup.position.y = 0.54;
          skaterMesh.torsoGroup.rotation.x = 0.35;
          world.drones.forEach(function (dr) {
            dr.rotors.forEach(function (r) { r.rotation.y += dt * 28; });
            if (dr.aiState === 'LATCHED') {
              const orbit = state.time * 3.2 + dr.latchSlot * 2.09;
              dr.group.position.set(
                sk.x + Math.cos(orbit) * 1.05,
                2.15 + Math.sin(state.time * 5 + dr.id) * 0.14,
                sk.z + Math.sin(orbit) * 1.05
              );
            }
          });
        }
        updateDynamicPerspectiveCamera(dt);
        clipmapSystem.update(camera.position, false);
        audio.updateFrame(dt, 0.05, state.currentStage);
        return;
      }

      // Hold gentle idle bounce at start line until first tap/drag (unless running automated verification)
      if (!input.hasStarted) {
        skaterMesh.torsoGroup.position.y = 0.88 + Math.sin(state.time * 3.6) * 0.04;
        updateDynamicPerspectiveCamera(dt);
        clipmapSystem.update(camera.position, false);
        return;
      }

      // --- 1. Stage Progression Evaluation (Entity C: StreetStageController) ---
      const prevStage = state.currentStage;
      if (sk.z >= 156 || state.lapDeliveredBoxes >= 4) {
        state.currentStage = 3;
      } else if (sk.z >= 62 || state.lapDeliveredBoxes >= 2) {
        state.currentStage = 2;
      } else {
        state.currentStage = 1;
      }
      if (state.currentStage !== prevStage) {
        state.chainEventsLog.push('STAGE_ESCALATED->STAGE_' + state.currentStage);
        updatePictorialHUD();
      }

      // --- 2. Direct Evaluation of Input Variables (dragNormX, dragNormY) ---
      // Compute Stage-3 dynamic corridor bounds from closing wall units near skater.z
      let leftCorridorLimit = -6.8;
      let rightCorridorLimit = 6.8;
      let stage3PinchFactor = 0;

      for (let i = 0; i < world.closingUnits.length; i++) {
        const cu = world.closingUnits[i];
        const distZ = cu.z - sk.z;
        const shouldPinch = state.currentStage === 3 && distZ < 42 && distZ > -14;
        cu.state = shouldPinch ? 'PINCHING_IN' : 'OPEN';
        const targetBaseX = shouldPinch ? cu.closedX : cu.openX;

        // Elastic recoil spring when bumped by skater
        cu.recoilVel += (-cu.recoilOffset * 28 - cu.recoilVel * 7.5) * dt;
        cu.recoilOffset += cu.recoilVel * dt;

        const breathing = shouldPinch ? Math.sin(state.time * 3.8 + cu.id) * 0.22 * cu.side : 0;
        cu.currentX += (targetBaseX + cu.recoilOffset + breathing - cu.currentX) * Math.min(1, dt * 4.2);
        cu.group.position.x = cu.currentX;
        // Comical inward lean angle as walls squeeze inward!
        const pinchProgress = Math.abs(cu.currentX - cu.openX) / Math.max(0.1, Math.abs(cu.closedX - cu.openX));
        cu.group.rotation.z = -cu.side * pinchProgress * 0.09;

        if (Math.abs(distZ) < 2.9) {
          stage3PinchFactor = Math.max(stage3PinchFactor, pinchProgress);
          const innerFaceX = cu.currentX - cu.side * 0.85;
          if (cu.side < 0) leftCorridorLimit = Math.max(leftCorridorLimit, innerFaceX);
          else rightCorridorLimit = Math.min(rightCorridorLimit, innerFaceX);

          // Rubbery boing pushback if skater brushes a leaning Stage-3 street unit!
          if (cu.hitCooldown > 0) cu.hitCooldown -= dt;
          if (cu.hitCooldown <= 0) {
            if ((cu.side < 0 && sk.x < innerFaceX + 0.45) || (cu.side > 0 && sk.x > innerFaceX - 0.45)) {
              cu.recoilVel = cu.side * 9.5;
              cu.hitCooldown = 0.45;
              sk.vx = -cu.side * 4.2;
              audio.playBoing();
            }
          }
        }
      }

      // Direct input conditional branching for Street Branch Selection
      const desiredX = input.dragNormX * 6.75;
      const steerAccel = (desiredX - sk.x) * 8.5;
      sk.vx += (steerAccel - sk.vx * 5.2) * dt;
      sk.x += sk.vx * dt;

      if (sk.x < leftCorridorLimit) {
        sk.x = leftCorridorLimit;
        if (sk.vx < 0) sk.vx *= -0.35;
      } else if (sk.x > rightCorridorLimit) {
        sk.x = rightCorridorLimit;
        if (sk.vx > 0) sk.vx *= -0.35;
      }

      if (sk.x < -2.35) {
        state.selectedBranch = 'LEFT_DOG_ALLEY';
      } else if (sk.x > 2.35) {
        state.selectedBranch = 'RIGHT_DRONE_ARCADE';
      } else {
        state.selectedBranch = 'CENTER_VAN_AVE';
      }

      // Automatic + Drag-Y Crouch Evaluation ("屈む・避けるは自動かドラッグ方向で処理")
      let autoDuck = sk.autoDuckTimer > 0 ? 1.0 : 0.0;
      if (sk.autoDuckTimer > 0) sk.autoDuckTimer -= dt;

      // Auto-duck when approaching a low-bar sandwich sign with gentle horizontal sway
      for (let i = 0; i < world.popSigns.length; i++) {
        const ps = world.popSigns[i];
        if (ps.cfg.lowBar && ps.z > sk.z && ps.z - sk.z < 5.5 && Math.abs(sk.x - ps.cfg.hingeX) < 2.2) {
          autoDuck = 1.0;
        }
      }

      const manualDuck = input.dragNormY > 0.12 ? Math.min(1, (input.dragNormY - 0.12) / 0.40) : 0;
      const targetCrouch = Math.max(autoDuck, manualDuck);
      sk.crouchFactor += (targetCrouch - sk.crouchFactor) * Math.min(1, dt * 11);

      // Update Skater Balance State (Entity A state variable read by PatrolDrones!)
      if (sk.staggerTimer > 0) {
        sk.staggerTimer -= dt;
        sk.balanceState = 'STAGGERED';
      } else if (sk.crouchFactor >= 0.52) {
        sk.balanceState = 'CROUCH_TUCK';
      } else if (sk.x >= 4.75 && input.dragNormY < 0.15) {
        // Exposed upright inside Right Outer Magnet Gutter!
        sk.balanceState = 'MAGNET_EXPOSED';
      } else {
        sk.balanceState = 'STEADY';
      }

      // Forward roller-skate speed (guaranteed forward progress while status === 'SKATING')
      const baseSpeed = state.currentStage === 3 ? 9.6 : state.currentStage === 2 ? 9.1 : 8.6;
      const dragPenalty = sk.latchedDrones * 0.75 + (sk.balanceState === 'STAGGERED' ? 1.8 : 0);
      const tuckBoost = sk.crouchFactor * 1.1;
      const targetSpeed = Math.max(5.4, baseSpeed - dragPenalty + tuckBoost);
      sk.speed += (targetSpeed - sk.speed) * Math.min(1, dt * 5);
      sk.z += sk.speed * dt;

      // --- 3. Recovery Mode Street Parcel Scoop-Up ---
      if (state.recoveryMode) {
        for (let i = 0; i < droppedParcels.length; i++) {
          const dp = droppedParcels[i];
          if (!dp.collected && dp.state === 'ROAD_OBSTACLE') {
            if (Math.abs(sk.z - dp.z) < 1.9 && Math.abs(sk.x - dp.x) < 1.85) {
              dp.collected = true;
              dp.group.visible = false;
              state.skater.carriedParcels.push(dp.parcelType);
              skaterMesh.rebuildRackParcels(state.skater.carriedParcels);
              state.totalDroppedRoadParcels = droppedParcels.filter(function (p) { return !p.collected; }).length;
              audio.playRefillChime();
              updatePictorialHUD();
            }
          }
        }
      }

      // --- 4. Roadside Parcel Refill Stands (guarantees forward delivery progress!) ---
      for (let i = 0; i < world.refillStands.length; i++) {
        const rs = world.refillStands[i];
        rs.boxCluster.rotation.y += dt * 1.8;
        if (!rs.used && Math.abs(sk.z - rs.z) < 2.2 && Math.abs(sk.x - rs.x) < 2.2) {
          if (sk.carriedParcels.length < 4) {
            rs.used = true;
            rs.boxCluster.visible = false;
            sk.carriedParcels.push(state.activeParcelTheme, state.activeParcelTheme);
            skaterMesh.rebuildRackParcels(sk.carriedParcels);
            audio.playRefillChime();
            updatePictorialHUD();
          }
        }
      }

      // --- 5. Porch Delivery Check (Chain A: Skater -> House EmptyBox Stack -> Stage Controller) ---
      for (let i = 0; i < houses.length; i++) {
        const h = houses[i];
        if (!h.deliveredThisLap && sk.carriedParcels.length > 0) {
          if (Math.abs(sk.z - h.z) < 2.7 && Math.abs(sk.x - h.porchX) < 2.15) {
            // Houses 2 & 4 accept 2 parcels when available (eager family cottage!), others 1
            const wantBoxes = (h.id === 2 || h.id === 4) ? 2 : 1;
            launchDeliveryToHouse(h, wantBoxes);
          }
        }
      }

      // --- 6. Hazard Interactions & Multi-Step Chain B ---
      // 6a. Water Puddles
      for (let i = 0; i < world.puddles.length; i++) {
        const pd = world.puddles[i];
        pd.rippleRing.scale.setScalar(0.85 + ((state.time * 0.9 + pd.id * 0.3) % 1.0) * 0.75);
        if (pd.splashCooldown > 0) pd.splashCooldown -= dt;
        const dx = sk.x - pd.x;
        const dz = sk.z - pd.z;
        if (pd.splashCooldown <= 0 && (dx * dx + dz * dz) < pd.radius * pd.radius) {
          pd.splashCooldown = 1.2;
          audio.playSplash();
          // Stage 1 puddles are gentle splashy fun; Stage 2+ puddles cause comical stagger
          if (pd.stage >= 2 && sk.crouchFactor < 0.55) {
            sk.staggerTimer = 1.25;
            sk.balanceState = 'STAGGERED';
            state.chainEventsLog.push('PUDDLE_SLIP->SKATER_STAGGERED');
            if (sk.carriedParcels.length > 1) {
              ejectDroppedParcelToStreet(sk.x, sk.z);
            }
          }
        }
      }

      // 6b. Hinged Pop-Out Sandwich Signs (Stage >= 2)
      for (let i = 0; i < world.popSigns.length; i++) {
        const ps = world.popSigns[i];
        if (ps.hitCooldown > 0) ps.hitCooldown -= dt;
        const distZ = ps.cfg.z - sk.z;
        const shouldOpen = state.currentStage >= 2 && distZ < 22 && distZ > -8;
        const targetOpen = shouldOpen ? 1.0 : 0.0;
        ps.openAmount += (targetOpen - ps.openAmount) * Math.min(1, dt * 7.5);
        const closedAng = ps.cfg.swingDir * (Math.PI * 0.48);
        ps.arm.rotation.y = closedAng * (1.0 - ps.openAmount) + Math.sin(ps.boingVel) * 0.25;
        ps.boingVel *= Math.max(0, 1 - dt * 5);

        if (ps.openAmount > 0.6 && ps.hitCooldown <= 0 && Math.abs(distZ) < 1.05) {
          const signCenterX = ps.cfg.hingeX + ps.cfg.swingDir * 0.85;
          if (Math.abs(sk.x - signCenterX) < 0.98) {
            // Ducking passes cleanly underneath lowBar signs!
            if (ps.cfg.lowBar && sk.crouchFactor >= 0.5) {
              continue;
            }
            ps.hitCooldown = 1.2;
            ps.boingVel = 9.0;
            sk.staggerTimer = 1.2;
            sk.balanceState = 'STAGGERED';
            sk.vx -= ps.cfg.swingDir * 3.2;
            audio.playBoing();
            state.chainEventsLog.push('SIGN_BUMP->SKATER_STAGGERED');
            if (sk.carriedParcels.length > 1) {
              ejectDroppedParcelToStreet(sk.x, sk.z);
            }
          }
        }
      }

      // 6c. Friendly Dogs (trot into lane + hop over accumulated road parcels!)
      const dogExtraReach = state.firstDeliveredBranch === 'LEFT_DOG_ALLEY' ? 1.15 : 0.0;
      for (let i = 0; i < world.dogs.length; i++) {
        const dg = world.dogs[i];
        if (dg.hitCooldown > 0) dg.hitCooldown -= dt;
        dg.tail.rotation.z = Math.sin(state.time * 14 + dg.phase) * 0.55;

        const distZ = dg.z - sk.z;
        if (state.currentStage >= 2 && distZ < 24 && distZ > -6) {
          dg.state = 'TROTTING';
          const goalX = dg.cfg.targetX + dogExtraReach;
          dg.x += (goalX - dg.x) * Math.min(1, dt * 2.4);
        }

        // Cross-Entity Check: Dog hops playfully when near an accumulated DroppedParcel!
        let nearRoadParcel = false;
        for (let p = 0; p < droppedParcels.length; p++) {
          const dp = droppedParcels[p];
          if (!dp.collected && dp.state === 'ROAD_OBSTACLE') {
            if (Math.abs(dg.x - dp.x) < 1.3 && Math.abs(dg.z - dp.z) < 1.3) {
              nearRoadParcel = true;
              break;
            }
          }
        }
        const bounce = dg.state === 'TROTTING' ? Math.abs(Math.sin(state.time * 9 + dg.phase)) * 0.16 : 0;
        const targetHop = nearRoadParcel ? 0.55 : bounce;
        dg.hopY += (targetHop - dg.hopY) * Math.min(1, dt * 10);
        dg.group.position.set(dg.x, dg.hopY, dg.z);

        if (dg.hitCooldown <= 0 && Math.abs(distZ) < 1.1 && Math.abs(sk.x - dg.x) < 1.05) {
          dg.hitCooldown = 1.4;
          audio.playDogBark();
          sk.staggerTimer = 1.15;
          sk.balanceState = 'STAGGERED';
          sk.vx += (sk.x >= dg.x ? 1 : -1) * 3.4;
          state.chainEventsLog.push('DOG_NUZZLE->SKATER_STAGGERED');
          if (sk.carriedParcels.length > 1) {
            ejectDroppedParcelToStreet(sk.x, sk.z);
          }
        }
      }

      // 6d. Crossing Delivery Vans (swerve around accumulated DroppedParcels!)
      const vanSpeedMult = state.firstDeliveredBranch === 'CENTER_VAN_AVE' ? 1.28 : 1.0;
      for (let i = 0; i < world.vans.length; i++) {
        const vn = world.vans[i];
        if (vn.hitCooldown > 0) vn.hitCooldown -= dt;
        vn.x += vn.dir * vn.cfg.speed * vanSpeedMult * dt;
        if (vn.x > vn.cfg.maxX) { vn.x = vn.cfg.maxX; vn.dir = -1; }
        if (vn.x < vn.cfg.minX) { vn.x = vn.cfg.minX; vn.dir = 1; }

        // Cross-Entity Check: Van reads accumulated ROAD_OBSTACLE parcels & swerves!
        let desiredSwerve = 0;
        for (let p = 0; p < droppedParcels.length; p++) {
          const dp = droppedParcels[p];
          if (!dp.collected && dp.state === 'ROAD_OBSTACLE') {
            if (Math.abs(vn.x - dp.x) < 2.2 && Math.abs(vn.cfg.z - dp.z) < 2.4) {
              desiredSwerve = dp.z <= vn.cfg.z ? 1.35 : -1.35;
              break;
            }
          }
        }
        vn.swerveZOffset += (desiredSwerve - vn.swerveZOffset) * Math.min(1, dt * 6);
        vn.z = vn.cfg.z + vn.swerveZOffset;

        vn.group.position.set(vn.x, 0, vn.z);
        vn.group.rotation.y = vn.dir > 0 ? 0 : Math.PI;
        vn.body.rotation.x = (desiredSwerve !== 0 ? 0.08 : 0);
        vn.wheels.forEach(function (w) { w.rotation.z -= dt * 7.5; });

        if (vn.hitCooldown <= 0 && Math.abs(sk.z - vn.z) < 1.35 && Math.abs(sk.x - vn.x) < 1.95) {
          vn.hitCooldown = 1.4;
          audio.playBoing();
          sk.staggerTimer = 1.3;
          sk.balanceState = 'STAGGERED';
          sk.vx += (sk.x >= vn.x ? 1 : -1) * 4.5;
          state.chainEventsLog.push('VAN_BUMP->SKATER_STAGGERED');
          if (sk.carriedParcels.length > 1) {
            ejectDroppedParcelToStreet(sk.x, sk.z);
          }
        }
      }

      // 6e. Patrol Drones (Entity B in Chain B: polls Skater.balanceState -> latches onto Rack!)
      const droneExtraSpan = state.firstDeliveredBranch === 'RIGHT_DRONE_ARCADE' ? 1.2 : 0.0;
      for (let i = 0; i < world.drones.length; i++) {
        const dr = world.drones[i];
        dr.rotors.forEach(function (r) { r.rotation.y += dt * 26; });

        if (dr.aiState === 'PATROL') {
          const span = dr.cfg.patrolSpan + (dr.cfg.outerCorridor ? 0 : droneExtraSpan);
          dr.x = dr.cfg.homeX + Math.sin(state.time * 2.2 + dr.id * 1.4) * span;
          dr.y = 2.55 + Math.sin(state.time * 4.0 + dr.id) * 0.14;
          dr.group.position.set(dr.x, dr.y, dr.z);

          const distZ = dr.z - sk.z;
          const distX = Math.abs(dr.x - sk.x);
          // Step 2 of Chain B: Drone reads skater.balanceState ('STAGGERED' or 'MAGNET_EXPOSED')!
          const vulnerable = sk.balanceState === 'STAGGERED' || sk.balanceState === 'MAGNET_EXPOSED';
          if (vulnerable && Math.abs(distZ) < 5.2 && distX < 2.25) {
            dr.aiState = 'SWOOP_LATCH';
            audio.playDroneSwoop();
            state.chainEventsLog.push('DRONE_' + dr.id + '_DETECTED_' + sk.balanceState + '->SWOOP_LATCH');
          }
        } else if (dr.aiState === 'SWOOP_LATCH') {
          // If skater reacts quickly with deep crouch-duck before latch completes, drone misses!
          if (sk.balanceState === 'CROUCH_TUCK' && !dr.cfg.outerCorridor) {
            dr.aiState = 'RETREAT';
            continue;
          }
          dr.x += (sk.x - dr.x) * Math.min(1, dt * 11);
          dr.z += (sk.z - 0.35 - dr.z) * Math.min(1, dt * 11);
          dr.y += (1.95 - dr.y) * Math.min(1, dt * 11);
          dr.group.position.set(dr.x, dr.y, dr.z);

          if (Math.hypot(dr.x - sk.x, dr.z - (sk.z - 0.35)) < 0.75) {
            dr.aiState = 'LATCHED';
            dr.latchSlot = sk.latchedDrones;
            sk.latchedDrones++;
            state.chainEventsLog.push('DRONE_' + dr.id + '_LATCHED->COUNT_' + sk.latchedDrones);

            // Step 3 of Chain B: Rack ejects parcel; at 3 latched drones -> Overload Tumble Failure!
            ejectDroppedParcelToStreet(sk.x, sk.z, dr.cfg.outerCorridor ? 'LONG_TUBE' : null);
            if (sk.latchedDrones >= GAME_COUNTS.OVERLOAD_DRONE_LIMIT) {
              state.chainEventsLog.push('OVERLOAD_LIMIT_REACHED->STATE_OVERLOAD_CART_TUMBLE');
              enterTerminalState('STATE_OVERLOAD_CART_TUMBLE');
              return;
            }
          }
        } else if (dr.aiState === 'LATCHED') {
          const offsetAng = dr.latchSlot * 1.1 - 0.55;
          dr.x = sk.x + Math.sin(offsetAng) * 0.65;
          dr.z = sk.z - 0.42 - Math.cos(offsetAng) * 0.25;
          dr.y = 2.05 - sk.crouchFactor * 0.42 + Math.sin(state.time * 8 + dr.id) * 0.06;
          dr.group.position.set(dr.x, dr.y, dr.z);
        } else if (dr.aiState === 'RETREAT') {
          dr.y += (3.8 - dr.y) * Math.min(1, dt * 4);
          dr.group.position.set(dr.x, dr.y, dr.z);
        }
      }

      // --- 7. Animate Skater Mesh Posture, Rolling Wheels & Contact Shadow ---
      sk.wobblePhase += dt * sk.speed * 1.25;
      const stride = Math.sin(sk.wobblePhase);
      skaterMesh.leftLeg.rotation.x = stride * 0.42 * (1 - sk.crouchFactor * 0.5);
      skaterMesh.rightLeg.rotation.x = -stride * 0.42 * (1 - sk.crouchFactor * 0.5);
      skaterMesh.leftArm.rotation.x = -stride * 0.52;
      skaterMesh.rightArm.rotation.x = stride * 0.52;

      for (let w = 0; w < skaterMesh.wheels.length; w++) {
        skaterMesh.wheels[w].rotation.x += dt * sk.speed * 4.5;
      }

      const staggerTilt = sk.balanceState === 'STAGGERED' ? Math.sin(state.time * 24) * 0.26 : 0;
      skaterMesh.torsoGroup.position.y = 0.88 - sk.crouchFactor * 0.34;
      skaterMesh.torsoGroup.rotation.x = 0.12 + sk.crouchFactor * 0.52;
      skaterMesh.torsoGroup.rotation.z = -sk.vx * 0.055 + staggerTilt;

      sk.headingYaw = Math.atan2(sk.vx, sk.speed) * 0.65;
      skaterMesh.root.position.set(sk.x, 0, sk.z);
      skaterMesh.root.rotation.y = sk.headingYaw;
      const shadowScale = 1.0 + sk.crouchFactor * 0.16;
      skaterMesh.shadow.scale.set(shadowScale, 1, shadowScale);

      // Update DirectionalLight 2048 shadow frustum snapped around skater
      const snapZ = Math.round(sk.z * 0.5) * 2.0;
      sunLight.position.set(16, 26, snapZ - 14);
      sunLight.target.position.set(0, 0, snapZ + 8);
      sunLight.target.updateMatrixWorld();

      // --- 8. Check Plaza End-of-Route Terminal Branching (z >= 263m) ---
      if (sk.z >= world.plaza.z - 3.0) {
        // Flush any in-flight porch parcels immediately so final tally is exact
        for (let i = flyingParcels.length - 1; i >= 0; i--) {
          const fp = flyingParcels[i];
          flyingParcelsGroup.remove(fp.mesh);
          onParcelArrivedAtPorch(fp);
        }
        flyingParcels.length = 0;

        if (state.lapDeliveredBoxes >= GAME_COUNTS.FULL_FESTIVAL_MIN_BOXES && sk.latchedDrones < GAME_COUNTS.OVERLOAD_DRONE_LIMIT) {
          enterTerminalState('STATE_FULL_PORCH_FESTIVAL');
        } else if (state.lapDeliveredBoxes >= 1 && sk.latchedDrones < GAME_COUNTS.OVERLOAD_DRONE_LIMIT) {
          enterTerminalState('STATE_SCRAPPY_PARTIAL_DELIVERY');
        } else {
          enterTerminalState('STATE_OVERLOAD_CART_TUMBLE');
        }
      }

      // --- 9. Update True-3D PerspectiveCamera & Clipmap/Impostor World ---
      updateDynamicPerspectiveCamera(dt, stage3PinchFactor);
      clipmapSystem.update(camera.position, false);
      audio.updateFrame(dt, sk.speed / 10.5, state.currentStage);
    }

    // Active True-3D Perspective Camera (responds continuously to dragNormX, dragNormY, crouch, pinch)
    function updateDynamicPerspectiveCamera(dt, pinchAmt) {
      const sk = state.skater;
      const pinch = pinchAmt || 0;

      let targetCamX, targetCamY, targetCamZ, targetLookX, targetLookY, targetLookZ, targetFov;

      if (state.terminalState === 'STATE_FULL_PORCH_FESTIVAL') {
        const orbitYaw = input.dragNormX * 0.85;
        targetCamX = Math.sin(orbitYaw) * 11.5;
        targetCamY = 6.2 - input.dragNormY * 1.4;
        targetCamZ = world.plaza.z - 5.5 + (1 - Math.cos(orbitYaw)) * 4.0;
        targetLookX = sk.x * 0.5;
        targetLookY = 2.0;
        targetLookZ = world.plaza.z + 5.0;
        targetFov = 54;
      } else if (state.terminalState === 'STATE_OVERLOAD_CART_TUMBLE') {
        targetCamX = sk.x + input.dragNormX * 2.2;
        targetCamY = 4.3;
        targetCamZ = sk.z - 6.6;
        targetLookX = sk.x;
        targetLookY = 1.1;
        targetLookZ = sk.z + 1.2;
        targetFov = 48;
      } else {
        // Active perspective parallax & user-driven camera swing
        const orbitAngle = -input.dragNormX * 0.26 - sk.vx * 0.025;
        const followDist = 8.6 - sk.crouchFactor * 1.1 + pinch * 0.8;
        targetCamX = sk.x * 0.76 + Math.sin(orbitAngle) * followDist;
        targetCamY = 5.15 - sk.crouchFactor * 1.35 + pinch * 1.05 - input.dragNormY * 0.75;
        targetCamZ = sk.z - Math.cos(orbitAngle) * followDist;

        targetLookX = sk.x * 0.92 + input.dragNormX * 1.85;
        targetLookY = 1.45 - sk.crouchFactor * 0.38;
        targetLookZ = sk.z + 9.5;
        targetFov = 51 + (sk.speed - 8.0) * 1.8 + sk.crouchFactor * 4.5;
      }

      const k = Math.min(1, dt * 6.5);
      state.cam.x += (targetCamX - state.cam.x) * k;
      state.cam.y += (Math.max(1.8, targetCamY) - state.cam.y) * k;
      state.cam.z += (targetCamZ - state.cam.z) * k;
      state.cam.lookX += (targetLookX - state.cam.lookX) * k;
      state.cam.lookY += (targetLookY - state.cam.lookY) * k;
      state.cam.lookZ += (targetLookZ - state.cam.lookZ) * k;
      state.cam.fov += (targetFov - state.cam.fov) * k;

      camera.position.set(state.cam.x, state.cam.y, state.cam.z);
      camera.lookAt(state.cam.lookX, state.cam.lookY, state.cam.lookZ);
      if (Math.abs(camera.fov - state.cam.fov) > 0.05) {
        camera.fov = state.cam.fov;
        camera.updateProjectionMatrix();
      }
      sky.dome.position.copy(camera.position);
    }

    // --- Purely Pictorial HUD Updates (Zero Text, Zero Digits!) ---
    function makeParcelPipSVG(kind) {
      if (kind === 'CARRIED') {
        return '<svg viewBox="0 0 20 20" width="16" height="16"><rect x="3" y="4" width="14" height="12" rx="2.5" fill="#e6b05c" stroke="#5a3918" stroke-width="1.6"/><line x1="10" y1="4" x2="10" y2="16" stroke="#fff3d6" stroke-width="2.2"/></svg>';
      } else if (kind === 'EMPTY_STACK') {
        return '<svg viewBox="0 0 20 20" width="16" height="16"><polygon points="1,7 5,3 10,7" fill="#f0c87d"/><polygon points="19,7 15,3 10,7" fill="#f0c87d"/><rect x="4" y="7" width="12" height="10" rx="1.5" fill="#63d492" stroke="#1e5c3a" stroke-width="1.5"/></svg>';
      } else {
        return '<svg viewBox="0 0 20 20" width="16" height="16"><g transform="rotate(-18 10 10)"><rect x="4" y="6" width="12" height="10" rx="2" fill="#ee7564" stroke="#682118" stroke-width="1.5"/></g></svg>';
      }
    }

    function updatePictorialHUD() {
      for (let s = 1; s <= 3; s++) {
        const el = document.getElementById('stage-dot-' + s);
        if (!el) continue;
        el.classList.toggle('active', state.currentStage === s);
        el.classList.toggle('completed', state.currentStage > s);
      }

      const strip = document.getElementById('parcel-pictograms');
      if (!strip) return;
      const carriedHtml = state.skater.carriedParcels.slice(0, 8).map(function () {
        return '<span class="parcel-pip">' + makeParcelPipSVG('CARRIED') + '</span>';
      }).join('');
      const deliveredCount = Math.min(10, state.totalPorchEmptyBoxes);
      let deliveredHtml = '';
      for (let i = 0; i < deliveredCount; i++) {
        deliveredHtml += '<span class="parcel-pip">' + makeParcelPipSVG('EMPTY_STACK') + '</span>';
      }
      const droppedCount = Math.min(8, state.totalDroppedRoadParcels);
      let droppedHtml = '';
      for (let i = 0; i < droppedCount; i++) {
        droppedHtml += '<span class="parcel-pip">' + makeParcelPipSVG('DROPPED') + '</span>';
      }

      let html = '<div class="pip-group">' + carriedHtml + '</div>';
      if (deliveredCount > 0) {
        html += '<div class="pip-divider"></div><div class="pip-group">' + deliveredHtml + '</div>';
      }
      if (droppedCount > 0) {
        html += '<div class="pip-divider"></div><div class="pip-group">' + droppedHtml + '</div>';
      }
      strip.innerHTML = html;
    }

    function showTerminalActionBar(terminalId) {
      const bar = document.getElementById('terminal-actions');
      const btnNext = document.getElementById('btn-next-lap');
      const btnRec = document.getElementById('btn-recovery-run');
      const btnTum = document.getElementById('btn-tumble-reset');
      if (!bar || !btnNext || !btnRec || !btnTum) return;

      // Exclusively expose actions valid for this terminal state (Rule 2!)
      btnNext.classList.toggle('hidden-btn', terminalId !== 'STATE_FULL_PORCH_FESTIVAL');
      btnRec.classList.toggle('hidden-btn', terminalId !== 'STATE_SCRAPPY_PARTIAL_DELIVERY');
      btnTum.classList.toggle('hidden-btn', terminalId !== 'STATE_OVERLOAD_CART_TUMBLE');
      bar.classList.add('visible');
    }

    function hideTerminalActionBar() {
      const bar = document.getElementById('terminal-actions');
      if (bar) bar.classList.remove('visible');
    }

    // --- Tap & Drag Pointer Controller ---
    const reticle = document.getElementById('drag-reticle');
    const hint = document.getElementById('gesture-hint');

    function updateInputFromPointer(clientX, clientY) {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      // Map screen X directly + relative drag sensitivity for natural one-finger steering on iPad
      const screenNormX = ((clientX / w) - 0.5) * 2.15;
      const deltaNormX = ((clientX - input.startClientX) / (w * 0.36));
      input.dragNormX = Math.max(-1, Math.min(1, screenNormX * 0.62 + deltaNormX * 0.58));

      const deltaNormY = (clientY - input.startClientY) / (h * 0.26);
      input.dragNormY = Math.max(-1, Math.min(1, deltaNormY));

      if (reticle) {
        reticle.style.left = clientX + 'px';
        reticle.style.top = clientY + 'px';
      }
    }

    container.addEventListener('pointerdown', function (ev) {
      audio.unlock();
      if (!input.hasStarted) {
        input.hasStarted = true;
        if (hint) hint.classList.add('hidden');
      }
      input.pointerDown = true;
      input.pointerId = ev.pointerId;
      input.startClientX = ev.clientX;
      input.startClientY = ev.clientY;
      input.lastClientX = ev.clientX;
      input.lastClientY = ev.clientY;
      try { container.setPointerCapture(ev.pointerId); } catch (e) {}
      updateInputFromPointer(ev.clientX, ev.clientY);
      if (reticle) reticle.classList.add('visible');
    });

    container.addEventListener('pointermove', function (ev) {
      if (!input.pointerDown || ev.pointerId !== input.pointerId) return;
      input.dragVelocityX = ev.clientX - input.lastClientX;
      input.lastClientX = ev.clientX;
      input.lastClientY = ev.clientY;
      updateInputFromPointer(ev.clientX, ev.clientY);
    });

    function releasePointer(ev) {
      if (ev && input.pointerId !== null && ev.pointerId !== input.pointerId) return;
      input.pointerDown = false;
      input.pointerId = null;
      input.dragNormY = 0;
      if (reticle) reticle.classList.remove('visible');
    }

    container.addEventListener('pointerup', releasePointer);
    container.addEventListener('pointercancel', releasePointer);

    // Wire SVG Icon Buttons
    const btnSound = document.getElementById('btn-sound');
    const iconSoundOn = document.getElementById('icon-sound-on');
    const iconSoundOff = document.getElementById('icon-sound-off');
    if (btnSound) {
      btnSound.addEventListener('click', function (ev) {
        ev.stopPropagation();
        const isMuted = audio.toggleMute();
        if (iconSoundOn) iconSoundOn.style.display = isMuted ? 'none' : 'block';
        if (iconSoundOff) iconSoundOff.style.display = isMuted ? 'block' : 'none';
      });
    }

    const btnReset = document.getElementById('btn-reset');
    if (btnReset) {
      btnReset.addEventListener('click', function (ev) {
        ev.stopPropagation();
        audio.unlock();
        startRun('FRESH_RESET');
      });
    }

    const btnNextLap = document.getElementById('btn-next-lap');
    if (btnNextLap) {
      btnNextLap.addEventListener('click', function (ev) {
        ev.stopPropagation();
        audio.unlock();
        input.hasStarted = true;
        startRun('NEXT_LAP_KEEP_ACCUMULATION');
      });
    }

    const btnRecovery = document.getElementById('btn-recovery-run');
    if (btnRecovery) {
      btnRecovery.addEventListener('click', function (ev) {
        ev.stopPropagation();
        audio.unlock();
        input.hasStarted = true;
        startRun('RECOVERY_RUN');
      });
    }

    const btnTumbleReset = document.getElementById('btn-tumble-reset');
    if (btnTumbleReset) {
      btnTumbleReset.addEventListener('click', function (ev) {
        ev.stopPropagation();
        audio.unlock();
        input.hasStarted = true;
        startRun('FRESH_RESET');
      });
    }

    window.addEventListener('resize', function () {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });

    // Initialize Clean Start State
    startRun('FRESH_RESET');
    renderer.render(scene, camera);

    // Main RequestAnimationFrame Loop
    let lastTs = performance.now();
    let rafId = null;

    function animate(now) {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      if (!input.pointerDown && input.hasStarted && !state.terminalState) {
        // Gentle centering decay on vertical duck only; keep chosen lateral lane!
        input.dragNormY *= Math.max(0, 1 - dt * 5);
      }
      stepSimulation(dt);
      renderer.render(scene, camera);
    }

    rafId = requestAnimationFrame(animate);

    // =========================================================================
    // Automated Interactive Completion & 3D Material/Clipmap Audit Harness
    // Verifies 3 distinct concrete input vectors -> 3 mutually exclusive
    // terminal states (including >=1 goal success & >=1 un-autocorrected failure),
    // 2+ step cross-entity state propagation, and 100% PBR map coverage.
    // =========================================================================
    function verifyInteractiveStates() {
      const savedStarted = input.hasStarted;
      const savedX = input.dragNormX;
      const savedY = input.dragNormY;

      function simulateConcreteInput(dragX, dragY, maxSteps) {
        startRun('FRESH_RESET');
        input.hasStarted = true;
        input.dragNormX = dragX;
        input.dragNormY = dragY;
        const dt = 1 / 60;
        for (let step = 0; step < maxSteps; step++) {
          stepSimulation(dt);
          if (state.terminalState) break;
        }
        return {
          input: { dragNormX: dragX, dragNormY: dragY },
          terminalStateId: state.terminalState,
          isGoalFulfilled: state.isGoalFulfilled,
          skaterStatus: state.skater.status,
          lapDeliveredBoxes: state.lapDeliveredBoxes,
          porchEmptyBoxesAccumulated: state.totalPorchEmptyBoxes,
          roadDroppedParcelsAccumulated: state.totalDroppedRoadParcels,
          latchedDrones: state.skater.latchedDrones,
          festivalVisible: world.plaza.festivalGroup.visible,
          recoveryWagonVisible: world.plaza.recoveryWagon.visible,
          gateBarrierClosed: Math.abs(world.plaza.gateBarrierPivot.rotation.z) < 0.05,
          dizzyStarsVisible: skaterMesh.dizzyRing.visible,
          nextExecutableAction:
            state.terminalState === 'STATE_FULL_PORCH_FESTIVAL' ? 'NEXT_LAP_KEEP_ACCUMULATION + PLAZA_FREESTYLE_SKATE' :
            state.terminalState === 'STATE_SCRAPPY_PARTIAL_DELIVERY' ? 'RECOVERY_RUN_SCOOP_PARCELS' :
            state.terminalState === 'STATE_OVERLOAD_CART_TUMBLE' ? 'RESET_FROM_TUMBLE_ONLY' : 'NONE',
          chainEventsSample: state.chainEventsLog.slice(0, 12)
        };
      }

      // 3 concrete input vectors across valid UI range [-1, +1]
      const caseA = simulateConcreteInput(-0.62, 0.42, 2600);  // Left porch lane + ducking
      const caseB = simulateConcreteInput(0.00, 0.00, 2600);   // Center neutral avenue
      const caseC = simulateConcreteInput(0.92, -0.40, 2600);  // Right outer magnet drone gutter

      // Verify PBR materials in scene
      const unregisteredMeshes = [];
      scene.traverse(function (obj) {
        if (obj.isMesh && obj.material) {
          const mName = obj.material.name || '';
          if (mName !== 'mat_sky_gradient' && mName !== 'mat_contact_ao') {
            if (!obj.material.map || !obj.material.bumpMap || !obj.material.roughnessMap) {
              unregisteredMeshes.push(obj.name || mName || 'unnamed_mesh');
            }
          }
        }
      });

      // Restore clean interactive ready state at start line
      startRun('FRESH_RESET');
      input.hasStarted = savedStarted;
      input.dragNormX = savedX;
      input.dragNormY = savedY;
      if (!input.hasStarted && hint) hint.classList.remove('hidden');
      renderer.render(scene, camera);

      const distinctStates = new Set([caseA.terminalStateId, caseB.terminalStateId, caseC.terminalStateId]);
      const passed =
        distinctStates.size === 3 &&
        caseA.terminalStateId === 'STATE_FULL_PORCH_FESTIVAL' &&
        caseA.isGoalFulfilled === true &&
        caseB.terminalStateId === 'STATE_SCRAPPY_PARTIAL_DELIVERY' &&
        caseC.terminalStateId === 'STATE_OVERLOAD_CART_TUMBLE' &&
        caseC.isGoalFulfilled === false &&
        unregisteredMeshes.length === 0;

      return {
        passed: passed,
        distinctTerminalStatesCount: distinctStates.size,
        cases: [caseA, caseB, caseC],
        clipmapSpecs: clipmapSystem.specs,
        lodDistances: clipmapSystem.lodDistances,
        lodLiveStats: Object.assign({}, clipmapSystem.stats),
        materialTableCount: matLib.tableLog.length,
        unregisteredMeshes: unregisteredMeshes
      };
    }

    global.__verifyInteractiveStates = verifyInteractiveStates;
    global.__skateGameDebug = {
      state: state,
      counts: GAME_COUNTS,
      clipmapSystem: clipmapSystem,
      materialTable: matLib.tableLog,
      startRun: startRun,
      cancelLoop: function () { if (rafId) cancelAnimationFrame(rafId); }
    };

    return global.__skateGameDebug;
  }

  window.addEventListener('load', function () {
    initSkateDeliveryGame();
  });
})(window);
