/* ============================================================================
 * True-3D Three.js Scene, Perspective Camera Parallax & Touch/Drag Controller
 * ============================================================================ */
(function (global) {
  'use strict';

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  class TapiocaGame3D {
    constructor() {
      this.canvas = document.getElementById('webgl-canvas');
      this.sound = new global.SoundEngine();
      this.timeSec = 0;
      this.lastFrameMs = performance.now();
      this.rafId = 0;
      this.popCombo = 0;
      this.popComboTimer = 0;
      this.hintDismissed = false;

      // Active 3D PerspectiveCamera spherical orbit + action parallax state
      this.camState = {
        azimuth: 0.06,
        targetAzimuth: 0.06,
        elevation: 0.36,
        targetElevation: 0.36,
        distance: 6.25,
        targetDistance: 6.25,
        lookAt: new THREE.Vector3(0.42, 1.32, 0.0),
        parallaxX: 0,
        parallaxY: 0
      };

      // Pointer / Gesture state (Tap & Drag only)
      this.pointer = {
        active: false,
        id: -1,
        mode: 'none', // 'straw_or_cup' | 'shake_cup' | 'orbit' | 'bowl'
        modeLocked: false,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastY: 0,
        lastMoveMs: 0,
        totalMovePx: 0,
        suctionSpeed: 0,
        tiltX: 0,
        tiltZ: 0,
        dipY: 0,
        shakeVelX: 0
      };

      this._initRendererAndScene();
      this._initPhysicsWorld();
      this._buildEnvironmentAndProps();
      this._buildCupStrawAndBowl();
      this._buildParticleEffects();
      this._bindEvents();
      this._onResize();

      // Expose deterministic anti-mock state verifier globally
      window.__verifyInteractiveStates = global.VerletPhysics.verifyInteractiveStates;
      window.__gameWorld = this.world;

      this._animate = this._animate.bind(this);
      this.rafId = requestAnimationFrame(this._animate);
    }

    _initRendererAndScene() {
      const OK = global.OKLCHTextures;
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance'
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.09;

      if ('outputColorSpace' in this.renderer) {
        this.renderer.outputColorSpace = 'srgb';
      } else if (THREE.sRGBEncoding) {
        this.renderer.outputEncoding = THREE.sRGBEncoding;
      }

      this.scene = new THREE.Scene();
      const horizonHex = OK.oklchHex(0.82, 0.062, 74);
      this.scene.background = new THREE.Color(horizonHex);
      this.scene.fog = new THREE.Fog(horizonHex, 9.5, 32.0);

      // True 3D PerspectiveCamera
      this.camera = new THREE.PerspectiveCamera(
        39,
        window.innerWidth / Math.max(1, window.innerHeight),
        0.1,
        75
      );

      // Studio reflection map via PMREMGenerator + RoomEnvironment
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = global.SceneGeometries.createRoomEnvironment();
      this.envMap = pmrem.fromScene(roomEnv, 0.04).texture;
      this.scene.environment = this.envMap;
      pmrem.dispose();

      // Build all OKLCH procedural Canvas2D material triplets
      const built = OK.buildAllMaterials(this.envMap);
      this.materials = built.materials;

      // Sunlit Key DirectionalLight with 2048 PCFSoftShadowMap
      this.sunLight = new THREE.DirectionalLight(OK.oklchHex(0.97, 0.035, 78), 1.85);
      this.sunLight.position.set(4.6, 7.8, 5.2);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.camera.near = 1.0;
      this.sunLight.shadow.camera.far = 22.0;
      this.sunLight.shadow.camera.left = -4.6;
      this.sunLight.shadow.camera.right = 4.6;
      this.sunLight.shadow.camera.top = 4.6;
      this.sunLight.shadow.camera.bottom = -4.6;
      this.sunLight.shadow.bias = -0.0006;
      this.scene.add(this.sunLight);

      // Sky-ground HemisphereLight + Warm translucent backlight for milk tea glow
      const hemi = new THREE.HemisphereLight(
        OK.oklchHex(0.86, 0.06, 232),
        OK.oklchHex(0.42, 0.07, 52),
        0.74
      );
      this.scene.add(hemi);

      const backRim = new THREE.PointLight(OK.oklchHex(0.89, 0.095, 68), 0.72, 11);
      backRim.position.set(-1.2, 2.2, -2.6);
      this.scene.add(backRim);
    }

    _initPhysicsWorld() {
      this.world = new global.VerletPhysics.VerletWorld({
        onPearlPop: (pearl, stageCnt, totalCnt) => {
          this.sound.playPop(this.popCombo);
          this.popCombo++;
          this.popComboTimer = 0.75;
          this._spawnSparkleBurst(
            this.world.strawState.spoutPos.x,
            this.world.strawState.spoutPos.y,
            this.world.strawState.spoutPos.z,
            8
          );
        },
        onBowlDrop: (totalCnt) => {
          this.sound.playBowlDrop(totalCnt);
        },
        onMidStrawCatch: () => {
          this.sound.playSquish(false);
        },
        onClusterJam: () => {
          this.sound.playSquish(true);
        },
        onClusterUnjam: () => {
          this.sound.playBubbleBlip(false);
        },
        onIceClink: (intensity) => {
          this.sound.playIceClink(intensity);
        },
        onStageGoalMet: (stageIdx, isFinale) => {
          this.sound.playStageChime(isFinale);
          this._spawnSparkleBurst(this.world.bowlCenter.x, 1.05, this.world.bowlCenter.z, isFinale ? 28 : 16);
        },
        onStageAdvance: () => {
          this._rebuildMilkTeaMesh();
          this._syncStagePips();
        }
      });
    }

    _addContactShadow(x, y, z, radiusX, radiusZ, opacity) {
      if (!this._aoTex) {
        this._aoTex = global.SceneGeometries.createContactShadowTexture();
      }
      const mat = new THREE.MeshBasicMaterial({
        map: this._aoTex,
        transparent: true,
        opacity: opacity !== undefined ? opacity : 0.78,
        depthWrite: false
      });
      const geo = new THREE.PlaneGeometry(radiusX * 2, radiusZ * 2);
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.renderOrder = 1;
      this.scene.add(m);
      return m;
    }

    _buildEnvironmentAndProps() {
      const OK = global.OKLCHTextures;
      const SG = global.SceneGeometries;
      const M = this.materials;

      // 1. OKLCH Vertex-Gradient Sky Dome (32x24 segments)
      const skyGeo = new THREE.SphereGeometry(42, 32, 24);
      const posAttr = skyGeo.attributes.position;
      const colors = new Float32Array(posAttr.count * 3);
      for (let i = 0; i < posAttr.count; i++) {
        const y = posAttr.getY(i);
        const t = clamp((y + 4) / 34, 0, 1);
        const L = 0.83 - t * 0.23;
        const C = 0.062 + t * 0.055;
        const H = 74 + t * 164;
        const [r, g, b] = OK.oklchToRgb(L, C, H);
        colors[i * 3] = r / 255;
        colors[i * 3 + 1] = g / 255;
        colors[i * 3 + 2] = b / 255;
      }
      skyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const skyMesh = new THREE.Mesh(
        skyGeo,
        new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })
      );
      this.scene.add(skyMesh);

      // 2. Distant Sunlit Cafe Terrace Floor (1024x1024 terracotta stone tile)
      const floorGeo = new THREE.CylinderGeometry(20, 20, 0.24, 48);
      const floorMesh = new THREE.Mesh(floorGeo, M.terracottaFloorMat);
      floorMesh.position.set(0, -1.72, -1.0);
      floorMesh.receiveShadow = true;
      this.scene.add(floorMesh);

      // 3. Walnut Cafe Tabletop (1024x1024 procedural walnut wood, RoundedBoxGeometry)
      const tableGeo = SG.createRoundedBoxGeometry(7.2, 0.30, 4.5, 0.095, 6);
      const tableMesh = new THREE.Mesh(tableGeo, M.walnutTableMat);
      tableMesh.position.set(0.35, -0.15, -0.05);
      tableMesh.receiveShadow = true;
      tableMesh.castShadow = true;
      this.scene.add(tableMesh);

      // Turned Cafe Pedestal Leg under table
      const legPts = [
        new THREE.Vector2(0.0, -1.60),
        new THREE.Vector2(0.85, -1.60),
        new THREE.Vector2(0.78, -1.48),
        new THREE.Vector2(0.28, -1.30),
        new THREE.Vector2(0.24, -0.30),
        new THREE.Vector2(0.55, -0.28)
      ];
      const legMesh = new THREE.Mesh(new THREE.LatheGeometry(legPts, 32), M.walnutTableMat);
      legMesh.position.set(0.35, 0, -0.05);
      legMesh.castShadow = true;
      this.scene.add(legMesh);

      // 4. Terrace Wooden Balustrade in Mid-Background (InstancedMesh for scene density & 3D parallax)
      const balPts = [
        new THREE.Vector2(0.07, 0.0),
        new THREE.Vector2(0.11, 0.15),
        new THREE.Vector2(0.06, 0.45),
        new THREE.Vector2(0.10, 0.85),
        new THREE.Vector2(0.065, 1.20),
        new THREE.Vector2(0.09, 1.40)
      ];
      const balGeo = new THREE.LatheGeometry(balPts, 24);
      const balCount = 15;
      const balIM = new THREE.InstancedMesh(balGeo, M.walnutTableMat, balCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < balCount; i++) {
        dummy.position.set(-7.0 + i * 1.05, -1.60, -5.4);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1.45, 1);
        dummy.updateMatrix();
        balIM.setMatrixAt(i, dummy.matrix);
      }
      balIM.instanceMatrix.needsUpdate = true;
      this.scene.add(balIM);

      const railGeo = SG.createRoundedBoxGeometry(16.2, 0.16, 0.28, 0.05, 4);
      const railMesh = new THREE.Mesh(railGeo, M.walnutTableMat);
      railMesh.position.set(0.35, 0.48, -5.4);
      this.scene.add(railMesh);

      // 5. Woven Linen Coaster under Boba Cup + Contact AO Shadow
      const coasterGeo = SG.createRoundedBoxGeometry(1.78, 0.06, 1.78, 0.28, 6);
      const coasterMesh = new THREE.Mesh(coasterGeo, M.linenCoasterMat);
      coasterMesh.position.set(this.world.cupCenter.x, 0.03, this.world.cupCenter.z);
      coasterMesh.receiveShadow = true;
      coasterMesh.castShadow = true;
      this.scene.add(coasterMesh);
      this._addContactShadow(this.world.cupCenter.x, 0.003, this.world.cupCenter.z, 1.15, 1.15, 0.72);

      // 6. Left Cafe Dessert Plate with 2 Macarons & Brushed Brass Spoon
      const platePos = { x: -2.18, z: -0.62 };
      const dessertPlate = new THREE.Mesh(SG.createSaucerGeometry(0.76), M.ceramicSaucerMat);
      dessertPlate.position.set(platePos.x, 0.002, platePos.z);
      dessertPlate.castShadow = true;
      dessertPlate.receiveShadow = true;
      this.scene.add(dessertPlate);
      this._addContactShadow(platePos.x, 0.003, platePos.z, 0.88, 0.88, 0.68);

      const macGeo = SG.createMacaronGeometry();
      const creamGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.06, 28);
      const buildMacaron = (mx, my, mz, mat, tiltZ) => {
        const g = new THREE.Group();
        const top = new THREE.Mesh(macGeo, mat);
        top.position.y = 0.055;
        top.castShadow = true;
        const fill = new THREE.Mesh(creamGeo, M.ceramicSaucerMat);
        const bot = new THREE.Mesh(macGeo, mat);
        bot.position.y = -0.055;
        bot.castShadow = true;
        g.add(top, fill, bot);
        g.position.set(mx, my, mz);
        g.rotation.z = tiltZ;
        this.scene.add(g);
      };
      buildMacaron(platePos.x - 0.18, 0.17, platePos.z - 0.08, M.macaronBerryMat, 0.06);
      buildMacaron(platePos.x + 0.20, 0.22, platePos.z + 0.10, M.macaronMatchaMat, -0.22);

      // Brushed Brass Cafe Spoon resting beside saucer
      const spoonGroup = new THREE.Group();
      const spoonBowlGeo = new THREE.SphereGeometry(0.14, 24, 24);
      spoonBowlGeo.scale(1.35, 0.28, 0.88);
      const spoonBowl = new THREE.Mesh(spoonBowlGeo, M.brushedBrassMat);
      spoonBowl.castShadow = true;
      const spoonHandleGeo = SG.createRoundedBoxGeometry(0.86, 0.035, 0.075, 0.016, 4);
      const spoonHandle = new THREE.Mesh(spoonHandleGeo, M.brushedBrassMat);
      spoonHandle.position.set(0.54, 0.02, 0);
      spoonHandle.rotation.z = 0.04;
      spoonHandle.castShadow = true;
      spoonGroup.add(spoonBowl, spoonHandle);
      spoonGroup.position.set(-1.72, 0.045, 0.42);
      spoonGroup.rotation.y = 0.92;
      this.scene.add(spoonGroup);
      this._addContactShadow(-1.55, 0.003, 0.24, 0.55, 0.22, 0.42);

      // 7. Right-Back Ceramic Planter with Botanical Leaves (InstancedMesh)
      const potPos = { x: 2.38, z: -1.18 };
      const potPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.36, 0.0),
        new THREE.Vector2(0.48, 0.62),
        new THREE.Vector2(0.52, 0.68),
        new THREE.Vector2(0.46, 0.70),
        new THREE.Vector2(0.42, 0.60),
        new THREE.Vector2(0.0, 0.58)
      ];
      const potMesh = new THREE.Mesh(new THREE.LatheGeometry(potPts, 36), M.ceramicPlanterMat);
      potMesh.position.set(potPos.x, 0.002, potPos.z);
      potMesh.castShadow = true;
      potMesh.receiveShadow = true;
      this.scene.add(potMesh);
      this._addContactShadow(potPos.x, 0.003, potPos.z, 0.62, 0.62, 0.72);

      const leafShape = new THREE.Shape();
      leafShape.moveTo(0, 0);
      leafShape.quadraticCurveTo(0.18, 0.26, 0.0, 0.68);
      leafShape.quadraticCurveTo(-0.18, 0.26, 0, 0);
      const leafGeo = new THREE.ExtrudeGeometry(leafShape, {
        depth: 0.015,
        bevelEnabled: true,
        bevelSegments: 3,
        steps: 1,
        bevelSize: 0.008,
        bevelThickness: 0.008
      });
      const leafCount = 16;
      this.leafIM = new THREE.InstancedMesh(leafGeo, M.plantLeafMat, leafCount);
      this.leafIM.castShadow = true;
      this._leafBase = [];
      for (let i = 0; i < leafCount; i++) {
        const a = (i / leafCount) * Math.PI * 2 + (i % 2) * 0.2;
        const tilt = 0.35 + (i % 3) * 0.22;
        const sc = 0.72 + (i % 4) * 0.16;
        this._leafBase.push({ a, tilt, sc });
      }
      this.scene.add(this.leafIM);

      // 8. Front Wordless 3-Stage Wooden Tray Bar (3 miniature 3D brass/amber cup emblems)
      const stageBarPos = { x: 0.52, z: 1.32 };
      const barGeo = SG.createRoundedBoxGeometry(1.38, 0.06, 0.42, 0.08, 4);
      const barMesh = new THREE.Mesh(barGeo, M.walnutTableMat);
      barMesh.position.set(stageBarPos.x, 0.03, stageBarPos.z);
      barMesh.castShadow = true;
      barMesh.receiveShadow = true;
      this.scene.add(barMesh);
      this._addContactShadow(stageBarPos.x, 0.003, stageBarPos.z, 0.80, 0.30, 0.55);

      const miniCupPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.075, 0.0),
        new THREE.Vector2(0.105, 0.22),
        new THREE.Vector2(0.118, 0.23),
        new THREE.Vector2(0.0, 0.23)
      ];
      const miniCupGeo = new THREE.LatheGeometry(miniCupPts, 28);
      this.stageTokens = [];
      for (let s = 0; s < 3; s++) {
        const m = new THREE.Mesh(miniCupGeo, s === 0 ? M.pipDoneMat : M.pipPendingMat);
        const sc = 0.86 + s * 0.14; // Small -> Medium -> Large cup silhouette!
        m.scale.set(sc, sc, sc);
        m.position.set(stageBarPos.x + (s - 1) * 0.42, 0.06, stageBarPos.z);
        m.castShadow = true;
        this.scene.add(m);
        this.stageTokens.push({ mesh: m, baseScale: sc, baseX: stageBarPos.x + (s - 1) * 0.42, baseZ: stageBarPos.z });
      }
    }

    _buildCupStrawAndBowl() {
      const SG = global.SceneGeometries;
      const M = this.materials;

      // 1. Boba Cup Assembly Group (moves & tilts with cupShake)
      this.cupGroup = new THREE.Group();
      this.cupGroup.position.set(this.world.cupCenter.x, this.world.cupCenter.y, this.world.cupCenter.z);
      this.scene.add(this.cupGroup);

      this.cupBodyMesh = new THREE.Mesh(SG.createBobaCupGeometry(), M.clearCupGlassMat);
      this.cupBodyMesh.renderOrder = 3;
      this.cupBodyMesh.castShadow = true;
      this.cupGroup.add(this.cupBodyMesh);

      this.cupLidMesh = new THREE.Mesh(SG.createDomedLidGeometry(), M.clearCupGlassMat);
      this.cupLidMesh.renderOrder = 3;
      this.cupGroup.add(this.cupLidMesh);

      // Milk Tea Volume + Top Meniscus
      this.milkTeaMesh = null;
      this.meniscusMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.81, 0.81, 0.032, 36),
        M.milkTeaMeniscusMat
      );
      this.meniscusMesh.renderOrder = 1;
      this.cupGroup.add(this.meniscusMesh);
      this._rebuildMilkTeaMesh();

      // Pictorial 3D Cup-Shake Wave Arcs (visible only during CLUSTER_JAM_BLOCKED!)
      this.shakeHintGroup = new THREE.Group();
      const arcGeo = new THREE.TorusGeometry(0.96, 0.026, 16, 32, Math.PI * 0.36);
      arcGeo.rotateX(Math.PI / 2);
      const arcL = new THREE.Mesh(arcGeo, M.pipDoneMat);
      arcL.rotation.y = Math.PI - Math.PI * 0.18;
      const arcR = new THREE.Mesh(arcGeo, M.pipDoneMat);
      arcR.rotation.y = -Math.PI * 0.18;
      this.shakeHintGroup.add(arcL, arcR);
      this.shakeHintGroup.position.y = 0.85;
      this.shakeHintGroup.visible = false;
      this.cupGroup.add(this.shakeHintGroup);

      // 2. Floating Rounded Ice Cubes Pool (max 6)
      const iceGeo = SG.createRoundedBoxGeometry(0.38, 0.34, 0.38, 0.085, 5);
      this.iceMeshes = [];
      for (let i = 0; i < 6; i++) {
        const im = new THREE.Mesh(iceGeo, M.iceCubeMat);
        im.renderOrder = 1;
        im.castShadow = true;
        this.scene.add(im);
        this.iceMeshes.push(im);
      }

      // 3. Dynamic Bulging Boba Straw (32x40 deformable tube)
      this.dynamicStraw = new SG.DynamicStrawMesh(M.bobaStrawMat);
      this.dynamicStraw.mesh.renderOrder = 4;
      this.scene.add(this.dynamicStraw.mesh);

      // 4. Tapioca Pearls InstancedMeshes (SphereGeometry 28x24 >= 24 segments!)
      const pearlGeo = new THREE.SphereGeometry(1.0, 28, 24);
      this.maxPearls = 64;
      this.brownPearlIM = new THREE.InstancedMesh(pearlGeo, M.brownSugarPearlMat, this.maxPearls);
      this.brownPearlIM.castShadow = true;
      this.brownPearlIM.receiveShadow = true;
      this.brownPearlIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(this.brownPearlIM);

      this.amberPearlIM = new THREE.InstancedMesh(pearlGeo, M.amberMochiPearlMat, 24);
      this.amberPearlIM.castShadow = true;
      this.amberPearlIM.receiveShadow = true;
      this.amberPearlIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(this.amberPearlIM);

      // 5. Glass Collection Bowl & Ceramic Saucer (Accumulation #1)
      const bx = this.world.bowlCenter.x;
      const bz = this.world.bowlCenter.z;
      this.bowlSaucer = new THREE.Mesh(SG.createSaucerGeometry(1.16), M.ceramicSaucerMat);
      this.bowlSaucer.position.set(bx, 0.002, bz);
      this.bowlSaucer.castShadow = true;
      this.bowlSaucer.receiveShadow = true;
      this.scene.add(this.bowlSaucer);
      this._addContactShadow(bx, 0.003, bz, 1.28, 1.28, 0.74);

      this.glassBowlMesh = new THREE.Mesh(SG.createGlassBowlGeometry(), M.glassBowlMat);
      this.glassBowlMesh.position.set(bx, 0.04, bz);
      this.glassBowlMesh.renderOrder = 3;
      this.glassBowlMesh.castShadow = true;
      this.scene.add(this.glassBowlMesh);

      // Wordless 3D Pearl-Pip Rim Beads around Collection Saucer (6 / 10 / 15 target progress)
      const pipGeo = new THREE.SphereGeometry(0.052, 24, 24);
      this.pipMeshes = [];
      for (let i = 0; i < 15; i++) {
        const pm = new THREE.Mesh(pipGeo, M.pipPendingMat);
        pm.castShadow = true;
        this.scene.add(pm);
        this.pipMeshes.push(pm);
      }
      this._syncStagePips();
    }

    _rebuildMilkTeaMesh() {
      if (this.milkTeaMesh) {
        this.cupGroup.remove(this.milkTeaMesh);
        this.milkTeaMesh.geometry.dispose();
      }
      const cfg = this.world.getStageConfig();
      this.cupGroup.scale.set(cfg.cupScale, 1.0, cfg.cupScale);
      const geo = global.SceneGeometries.createMilkTeaVolumeGeometry(1.80);
      this.milkTeaMesh = new THREE.Mesh(geo, this.materials.milkTeaVolumeMat);
      this.milkTeaMesh.renderOrder = 2;
      this.cupGroup.add(this.milkTeaMesh);
    }

    _syncStagePips() {
      const cfg = this.world.getStageConfig();
      const total = cfg.targetCount;
      const bx = this.world.bowlCenter.x;
      const bz = this.world.bowlCenter.z;

      for (let i = 0; i < this.pipMeshes.length; i++) {
        const pm = this.pipMeshes[i];
        if (i < total) {
          pm.visible = true;
          const ang = Math.PI * 0.85 - (i / Math.max(1, total - 1)) * Math.PI * 1.15;
          pm.position.set(bx + Math.cos(ang) * 1.03, 0.155, bz + Math.sin(ang) * 1.03);
        } else {
          pm.visible = false;
        }
      }
    }

    _buildParticleEffects() {
      // Rising Milk-Tea & Straw Suction Bubbles (48 high-segment spheres via InstancedMesh)
      const bubGeo = new THREE.SphereGeometry(0.032, 24, 24);
      this.bubbleCount = 48;
      this.bubbleIM = new THREE.InstancedMesh(bubGeo, this.materials.teaBubbleMat, this.bubbleCount);
      this.bubbleIM.renderOrder = 2;
      this.bubbles = [];
      for (let i = 0; i < this.bubbleCount; i++) {
        this.bubbles.push({
          phase: Math.random(),
          angle: Math.random() * Math.PI * 2,
          rad: 0.05 + Math.random() * 0.45,
          speed: 0.25 + Math.random() * 0.45,
          inStraw: i < 20
        });
      }
      this.scene.add(this.bubbleIM);

      // Celebration & Pop Golden Sparkle Droplets (32 spheres >=24 segs via InstancedMesh)
      const spkGeo = new THREE.SphereGeometry(0.042, 24, 24);
      this.sparkleMax = 32;
      this.sparkleIM = new THREE.InstancedMesh(spkGeo, this.materials.pipDoneMat, this.sparkleMax);
      this.sparkles = [];
      for (let i = 0; i < this.sparkleMax; i++) {
        this.sparkles.push({ life: 0, maxLife: 1, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0 });
      }
      this.scene.add(this.sparkleIM);
    }

    _spawnSparkleBurst(x, y, z, count) {
      let spawned = 0;
      for (let i = 0; i < this.sparkles.length && spawned < count; i++) {
        const s = this.sparkles[i];
        if (s.life <= 0) {
          const a = (spawned / count) * Math.PI * 2 + Math.random() * 0.3;
          const spd = 1.2 + Math.random() * 1.8;
          s.x = x; s.y = y; s.z = z;
          s.vx = Math.cos(a) * spd;
          s.vy = 1.6 + Math.random() * 2.0;
          s.vz = Math.sin(a) * spd;
          s.maxLife = 0.55 + Math.random() * 0.35;
          s.life = s.maxLife;
          spawned++;
        }
      }
    }

    _bindEvents() {
      window.addEventListener('resize', () => this._onResize());

      const btnMute = document.getElementById('btn-mute');
      const btnReset = document.getElementById('btn-reset');

      btnMute.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.unlock();
        const isMuted = this.sound.toggleMute();
        btnMute.classList.toggle('muted', isMuted);
      });

      btnReset.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.unlock();
        this.world.initStage(0, true);
        this._rebuildMilkTeaMesh();
        this._syncStagePips();
        this.sound.playStageChime(false);
      });

      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();

      const classifyHitZone = (clientX, clientY) => {
        const rect = this.canvas.getBoundingClientRect();
        ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(ndc, this.camera);

        // Check Bowl hit first
        const bowlHits = raycaster.intersectObjects([this.glassBowlMesh, this.bowlSaucer], false);
        if (bowlHits.length > 0) return 'bowl';

        // Check Straw or Cup hit (with generous screen-space fallback around cup & straw projection)
        const cupStrawHits = raycaster.intersectObjects([
          this.dynamicStraw.mesh,
          this.cupBodyMesh,
          this.cupLidMesh
        ], false);
        if (cupStrawHits.length > 0) {
          const hitObj = cupStrawHits[0].object;
          if (hitObj === this.dynamicStraw.mesh || hitObj === this.cupLidMesh) {
            return 'straw_top';
          }
          return 'cup_body';
        }

        // Forgiving 3D screen-projection proximity radius for young children's fingers
        const cupScreen = new THREE.Vector3(
          this.world.cupCenter.x + this.world.cupShake.offsetX,
          1.45,
          this.world.cupCenter.z
        ).project(this.camera);
        const dxCup = ndc.x - cupScreen.x;
        const dyCup = ndc.y - cupScreen.y;
        if (Math.abs(dxCup) < 0.34 && Math.abs(dyCup) < 0.62) {
          return dyCup > 0.12 ? 'straw_top' : 'cup_body';
        }

        return 'orbit';
      };

      this.canvas.addEventListener('pointerdown', (e) => {
        this.sound.unlock();
        if (!this.hintDismissed) {
          this.hintDismissed = true;
          const hintEl = document.getElementById('gesture-hint');
          if (hintEl) hintEl.classList.add('hidden');
        }

        if (this.pointer.active) return;
        this.canvas.setPointerCapture(e.pointerId);

        const zone = classifyHitZone(e.clientX, e.clientY);
        this.pointer.active = true;
        this.pointer.id = e.pointerId;
        this.pointer.zone = zone;
        this.pointer.mode = zone === 'orbit' ? 'orbit' : (zone === 'bowl' ? 'bowl' : 'pending_cup_straw');
        this.pointer.modeLocked = (zone === 'orbit' || zone === 'bowl');
        this.pointer.startX = e.clientX;
        this.pointer.startY = e.clientY;
        this.pointer.lastX = e.clientX;
        this.pointer.lastY = e.clientY;
        this.pointer.lastMoveMs = performance.now();
        this.pointer.totalMovePx = 0;
        this.pointer.suctionSpeed = 0;
        this.pointer.shakeVelX = 0;

        if (zone === 'bowl') {
          this.world.shakeBowlImpulse();
        }
      });

      this.canvas.addEventListener('pointermove', (e) => {
        if (!this.pointer.active || e.pointerId !== this.pointer.id) return;

        const now = performance.now();
        const dtMs = Math.max(8, now - this.pointer.lastMoveMs);
        const dx = e.clientX - this.pointer.lastX;
        const dy = e.clientY - this.pointer.lastY;
        const totalDx = e.clientX - this.pointer.startX;
        const totalDy = e.clientY - this.pointer.startY;

        this.pointer.lastX = e.clientX;
        this.pointer.lastY = e.clientY;
        this.pointer.lastMoveMs = now;
        this.pointer.totalMovePx += Math.hypot(dx, dy);

        // Lock gesture direction cleanly once finger moves >= 10px
        if (!this.pointer.modeLocked && Math.hypot(totalDx, totalDy) >= 10) {
          if (this.pointer.zone === 'cup_body' && Math.abs(totalDx) > Math.abs(totalDy) * 1.05) {
            this.pointer.mode = 'shake_cup';
          } else {
            this.pointer.mode = 'suck_straw';
          }
          this.pointer.modeLocked = true;
        }

        const vh = Math.max(320, window.innerHeight);
        const vw = Math.max(320, window.innerWidth);

        if (this.pointer.mode === 'orbit') {
          this.camState.targetAzimuth = clamp(this.camState.targetAzimuth - (dx / vw) * 2.4, -0.88, 0.88);
          this.camState.targetElevation = clamp(this.camState.targetElevation + (dy / vh) * 1.4, 0.16, 0.78);
        } else if (this.pointer.mode === 'shake_cup') {
          const velNorm = clamp((dx / (dtMs * 0.001)) / (vw * 0.9), -1.8, 1.8);
          this.pointer.shakeVelX = velNorm;
          this.pointer.suctionSpeed = 0;
        } else if (this.pointer.mode === 'suck_straw' || this.pointer.mode === 'pending_cup_straw') {
          // Upward drag (-dy > 0) drives suctionSpeed directly!
          // Holding/continuing an upward pull above startY also sustains gentle suction so little fingers don't stall
          const instUpSpeed = Math.max(0, -dy) / (dtMs * 0.001 * vh * 0.75);
          const holdUpLift = clamp(-totalDy / (vh * 0.34), 0, 0.58);
          this.pointer.suctionSpeed = clamp(Math.max(instUpSpeed, holdUpLift), 0, 1.0);

          // Horizontal drag offset directly controls straw tilt angle [-1..1]
          this.pointer.tiltX = clamp(totalDx / (vw * 0.20), -1.0, 1.0);
          this.pointer.tiltZ = clamp((totalDx / (vw * 0.35)) * 0.35, -0.6, 0.6);

          // Downward drag gently dips straw tip to poke pearls
          this.pointer.dipY = totalDy > 12 ? clamp(totalDy / (vh * 0.4), 0, 0.14) : 0;
        }
      });

      const endPointer = (e) => {
        if (!this.pointer.active || e.pointerId !== this.pointer.id) return;
        const wasTap = this.pointer.totalMovePx < 12;

        if (wasTap) {
          if (this.pointer.zone === 'straw_top') {
            this.world.applyInput({ tapStraw: true }, 1 / 60);
            this.sound.playBubbleBlip(this.world.flowBlocked);
          } else if (this.pointer.zone === 'cup_body') {
            if (this.world.flowBlocked) {
              this.world.applyInput({ tapCup: true }, 1 / 60);
            } else {
              this.world.applyInput({ tapStraw: true, tapCup: true }, 1 / 60);
            }
          }
        }

        this.pointer.active = false;
        this.pointer.id = -1;
        this.pointer.mode = 'none';
        this.pointer.suctionSpeed = 0;
        this.pointer.shakeVelX = 0;
        this.pointer.dipY = 0;
      };

      this.canvas.addEventListener('pointerup', endPointer);
      this.canvas.addEventListener('pointercancel', endPointer);
    }

    _onResize() {
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      this.camera.aspect = w / h;
      // Adapt camera distance smoothly for portrait vs landscape viewports
      this.camState.baseAspectScale = w < h ? clamp((h / w) * 0.78, 1.0, 1.48) : 1.0;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }

    _animate(nowMs) {
      this.rafId = requestAnimationFrame(this._animate);
      const dt = Math.min(0.033, Math.max(0.005, (nowMs - this.lastFrameMs) * 0.001));
      this.lastFrameMs = nowMs;
      this.timeSec += dt;

      if (this.popComboTimer > 0) {
        this.popComboTimer -= dt;
        if (this.popComboTimer <= 0) this.popCombo = 0;
      }

      // Decay instantaneous drag impulses cleanly between pointermove samples
      const idleSinceMove = (nowMs - this.pointer.lastMoveMs) * 0.001;
      if (this.pointer.active && idleSinceMove > 0.07) {
        this.pointer.shakeVelX *= Math.pow(0.02, dt);
        this.pointer.suctionSpeed *= Math.pow(0.25, dt);
      }

      // Feed live user input variables into Verlet physics & state transitions
      if (this.pointer.active && (this.pointer.mode === 'suck_straw' || this.pointer.mode === 'pending_cup_straw')) {
        this.world.applyInput({
          suctionSpeed: this.pointer.suctionSpeed,
          tiltX: this.pointer.tiltX,
          tiltZ: this.pointer.tiltZ,
          dipY: this.pointer.dipY
        }, dt);
      } else if (this.pointer.active && this.pointer.mode === 'shake_cup') {
        this.world.applyInput({
          suctionSpeed: 0,
          shakeVelX: this.pointer.shakeVelX
        }, dt);
        this.pointer.shakeVelX *= 0.65;
      } else {
        this.world.applyInput({
          suctionSpeed: 0,
          dipY: 0
        }, dt);
      }

      this.world.step(dt, this.timeSec);
      this.sound.updateSuction(this.world.strawState.suctionPower, this.world.flowBlocked);

      this._syncSceneMeshes(dt);
      this._updateCamera(dt);
      this.renderer.render(this.scene, this.camera);
    }

    _syncSceneMeshes(dt) {
      const w = this.world;
      const cs = w.cupShake;

      // 1. Boba Cup shake translation & slosh tilt
      this.cupGroup.position.x = w.cupCenter.x + cs.offsetX;
      this.cupGroup.rotation.z = cs.tiltAngle;

      // Milk Tea Meniscus height & slosh wave
      const lvlRatio = (cs.liquidLevel - 0.15) / (1.80 - 0.15);
      if (this.milkTeaMesh) {
        this.milkTeaMesh.scale.y = clamp(lvlRatio, 0.72, 1.04);
      }
      const menR = (w._cupRadiusAt(cs.liquidLevel) / w.getStageConfig().cupScale) * 0.97;
      this.meniscusMesh.position.y = cs.liquidLevel;
      this.meniscusMesh.scale.set(menR / 0.81, 1, menR / 0.81);
      const suckJitter = w.flowBlocked && w.strawState.suctionPower > 0.1
        ? Math.sin(this.timeSec * 32) * 0.035 * w.strawState.suctionPower
        : 0;
      this.meniscusMesh.rotation.z = -cs.tiltAngle * 1.45 + suckJitter;

      // Pictorial 3D Shake Wave Arcs when CLUSTER_JAM_BLOCKED
      this.shakeHintGroup.visible = w.flowBlocked;
      if (w.flowBlocked) {
        const pulse = 1.0 + Math.sin(this.timeSec * 11.0) * 0.08;
        this.shakeHintGroup.scale.set(pulse, 1, pulse);
        this.shakeHintGroup.position.x = Math.sin(this.timeSec * 14.0) * 0.09;
      }

      // 2. Dynamic Bulging 3D Boba Straw
      this.dynamicStraw.update(w.strawState, w.bulgeSamples, this.timeSec);

      // 3. Floating Rounded Ice Cubes
      for (let i = 0; i < this.iceMeshes.length; i++) {
        const m = this.iceMeshes[i];
        if (i < w.iceCubes.length) {
          const ice = w.iceCubes[i];
          m.visible = true;
          m.position.set(ice.x, ice.y, ice.z);
          m.rotation.set(ice.rotX, ice.rotY, ice.rotZ);
        } else {
          m.visible = false;
        }
      }

      // 4. Verlet Tapioca Pearls -> Soft-Body Squash & Stretch InstancedMeshes
      const dummy = this._dummy || (this._dummy = new THREE.Object3D());
      const upVec = this._upVec || (this._upVec = new THREE.Vector3(0, 1, 0));
      const dirVec = this._dirVec || (this._dirVec = new THREE.Vector3());
      const col = this._col || (this._col = new THREE.Color());

      let brownCount = 0;
      let amberCount = 0;

      for (let i = 0; i < w.pearls.length; i++) {
        const p = w.pearls[i];
        dummy.position.set(p.x, p.y, p.z);

        const r = p.radius;
        if (p.inStraw) {
          const proj = w._projectOntoStraw(p.x, p.y, p.z);
          dirVec.set(proj.tx, proj.ty, proj.tz).normalize();
          dummy.quaternion.setFromUnitVectors(upVec, dirVec);
          const stretch = p.axialStretch;
          const radScale = 1 / Math.sqrt(stretch);
          dummy.scale.set(r * radScale, r * stretch, r * radScale);
        } else if (p.smoothSquash > 0.015) {
          const cLen = Math.hypot(p.compX, p.compY, p.compZ);
          if (cLen > 1e-4) {
            dirVec.set(p.compX / cLen, p.compY / cLen, p.compZ / cLen);
          } else {
            dirVec.set(0, 1, 0);
          }
          dummy.quaternion.setFromUnitVectors(upVec, dirVec);
          const sq = p.smoothSquash;
          const bulge = 1 + sq * 0.55;
          dummy.scale.set(r * bulge, r * (1 - sq * 0.85), r * bulge);
        } else {
          dummy.quaternion.identity();
          // Gentle ambient mochi breathing
          const breathe = 1 + Math.sin(this.timeSec * 3.2 + p.id) * 0.018;
          dummy.scale.set(r * breathe, r / breathe, r * breathe);
        }

        dummy.updateMatrix();

        if (p.kind === 'xl') {
          this.amberPearlIM.setMatrixAt(amberCount++, dummy.matrix);
        } else {
          this.brownPearlIM.setMatrixAt(brownCount, dummy.matrix);
          // Rich caramel tint distinction between small & large brown-sugar pearls
          if (p.kind === 'large') {
            col.setRGB(0.88, 0.78, 0.72);
          } else {
            col.setRGB(1.06, 0.98, 0.92);
          }
          this.brownPearlIM.setColorAt(brownCount, col);
          brownCount++;
        }
      }

      this.brownPearlIM.count = brownCount;
      this.brownPearlIM.instanceMatrix.needsUpdate = true;
      if (this.brownPearlIM.instanceColor) this.brownPearlIM.instanceColor.needsUpdate = true;

      this.amberPearlIM.count = amberCount;
      this.amberPearlIM.instanceMatrix.needsUpdate = true;

      // 5. Stage Progress Tokens & Target Saucer Pearl-Pips
      for (let s = 0; s < this.stageTokens.length; s++) {
        const tk = this.stageTokens[s];
        const isCurrent = (s === w.stageIndex);
        const isDone = (s < w.stageIndex) || (s === w.stageIndex && w.stageClearedFlag);
        tk.mesh.material = (isDone || isCurrent) ? this.materials.pipDoneMat : this.materials.pipPendingMat;
        const bob = isCurrent ? Math.sin(this.timeSec * 4.2) * 0.025 : 0;
        const pulse = isCurrent ? tk.baseScale * (1.06 + Math.sin(this.timeSec * 4.2) * 0.04) : tk.baseScale;
        tk.mesh.position.y = 0.06 + bob;
        tk.mesh.scale.set(pulse, pulse, pulse);
      }

      const cfg = w.getStageConfig();
      for (let i = 0; i < cfg.targetCount && i < this.pipMeshes.length; i++) {
        const lit = i < w.stageCollected;
        this.pipMeshes[i].material = lit ? this.materials.pipDoneMat : this.materials.pipPendingMat;
        const sVal = lit ? 1.18 : 0.88;
        this.pipMeshes[i].scale.set(sVal, sVal, sVal);
      }

      // 6. Ambient Plant Breeze
      for (let i = 0; i < this._leafBase.length; i++) {
        const lb = this._leafBase[i];
        const sway = Math.sin(this.timeSec * 1.6 + i * 0.7) * 0.055;
        dummy.position.set(2.38, 0.56, -1.18);
        dummy.rotation.set(lb.tilt + sway, lb.a, sway * 0.5);
        dummy.scale.set(lb.sc, lb.sc, lb.sc);
        dummy.updateMatrix();
        this.leafIM.setMatrixAt(i, dummy.matrix);
      }
      this.leafIM.instanceMatrix.needsUpdate = true;

      // 7. Rising Suction & Milk-Tea Micro-Bubbles
      const suck = w.strawState.suctionPower;
      for (let i = 0; i < this.bubbleCount; i++) {
        const b = this.bubbles[i];
        const spd = b.inStraw
          ? (0.12 + suck * (w.flowBlocked ? 0.15 : 1.85)) * b.speed
          : (0.10 + suck * 0.45 + cs.agitation * 0.8) * b.speed;
        b.phase = (b.phase + spd * dt) % 1.0;

        if (b.inStraw) {
          const pt = w._strawPointAt(b.phase * w.strawLength * (w.flowBlocked ? 0.18 : 0.98));
          dummy.position.set(
            pt.x + Math.cos(b.angle + this.timeSec * 4) * 0.08,
            pt.y,
            pt.z + Math.sin(b.angle + this.timeSec * 4) * 0.08
          );
          const sc = suck > 0.04 ? (0.6 + suck * 0.8) : 0.25;
          dummy.scale.set(sc, sc, sc);
        } else {
          const y = w.cupCenter.y + 0.22 + b.phase * (cs.liquidLevel - 0.26);
          const ang = b.angle + this.timeSec * (0.4 + cs.agitation * 3.0);
          dummy.position.set(
            w.cupCenter.x + cs.offsetX + Math.cos(ang) * b.rad,
            y,
            w.cupCenter.z + Math.sin(ang) * b.rad
          );
          dummy.scale.set(0.75, 0.75, 0.75);
        }
        dummy.quaternion.identity();
        dummy.updateMatrix();
        this.bubbleIM.setMatrixAt(i, dummy.matrix);
      }
      this.bubbleIM.instanceMatrix.needsUpdate = true;

      // 8. Golden Pop & Stage-Clear Sparkles
      for (let i = 0; i < this.sparkles.length; i++) {
        const s = this.sparkles[i];
        if (s.life > 0) {
          s.life -= dt;
          s.vy -= 5.8 * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.z += s.vz * dt;
          const sc = Math.max(0.01, (s.life / s.maxLife) * 1.25);
          dummy.position.set(s.x, s.y, s.z);
          dummy.scale.set(sc, sc, sc);
        } else {
          dummy.position.set(0, -20, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
        }
        dummy.quaternion.identity();
        dummy.updateMatrix();
        this.sparkleIM.setMatrixAt(i, dummy.matrix);
      }
      this.sparkleIM.instanceMatrix.needsUpdate = true;
    }

    // Active True-3D PerspectiveCamera: user orbit + dynamic suction lean-in & tilt/shake parallax
    _updateCamera(dt) {
      const cs = this.camState;
      const st = this.world.strawState;
      const suck = st.suctionPower;

      // Action-driven 3D perspective shift so perspective genuinely changes during every interaction
      const targetParaX = st.tiltX * 0.24 + this.world.cupShake.offsetX * 0.35;
      const targetParaY = suck * 0.22;
      cs.parallaxX += (targetParaX - cs.parallaxX) * Math.min(1, dt * 6.5);
      cs.parallaxY += (targetParaY - cs.parallaxY) * Math.min(1, dt * 6.5);

      cs.azimuth += (cs.targetAzimuth - cs.azimuth) * Math.min(1, dt * 7.5);
      cs.elevation += (cs.targetElevation - cs.elevation) * Math.min(1, dt * 7.5);

      const zoomDolly = (6.15 - suck * 0.36 + this.world.stageIndex * 0.14) * (cs.baseAspectScale || 1.0);
      cs.distance += (zoomDolly - cs.distance) * Math.min(1, dt * 5.5);

      const az = cs.azimuth + cs.parallaxX * 0.45 + Math.sin(this.timeSec * 0.35) * 0.018;
      const el = clamp(cs.elevation + cs.parallaxY * 0.25, 0.14, 0.85);

      const horizR = cs.distance * Math.cos(el);
      this.camera.position.set(
        cs.lookAt.x + Math.sin(az) * horizR,
        cs.lookAt.y + cs.distance * Math.sin(el),
        cs.lookAt.z + Math.cos(az) * horizR
      );
      this.camera.lookAt(cs.lookAt.x + cs.parallaxX * 0.22, cs.lookAt.y + cs.parallaxY * 0.18, cs.lookAt.z);
    }
  }

  window.addEventListener('load', () => {
    window.__tapiocaGame = new TapiocaGame3D();
  });
})(window);
