// ============================================================================
// js/game.js
// c148「はいいろ としょかんを あらう」(Gray Library Wash 3D)
// True Three.js 3D Interactive Game using Texture-Space Weathering Dirt Masks
// ============================================================================
(function (global) {
  'use strict';

  const CM = global.ColorMath;
  const GK = global.GeometryKit;
  const TK = global.TextureKit;
  const WK = global.WeatheringKit;

  // Exact numerical object quantities matching Turn 1 Core Spec:
  // - 3 Playable Stages:
  //   Stage 1: Nook Bookshelf (1 unit, 24 books in 4 spine hues: 6 red, 6 blue, 6 yellow, 6 green,
  //            1 circular reading mat, 1 turned oak stool)
  //   Stage 2: Full Library Hall (+3 arched bookshelves, +72 books = 96 total instanced books,
  //            1 grand woven carpet, 1 turned-leg reading table, 1 brass world globe, 2 brass lamps)
  //   Stage 3: Courtyard & Stained Glass Wings (1 grand 3-sector circular mosaic [1024x1024],
  //            4 stone planter urns, 4 topiary shrubs, 24 instanced courtyard blossoms,
  //            1 central brass drain valve, 12 beveled stained-glass wing feathers)
  // - Physical Accumulations (>= 2):
  //   1. Restored Color Area (UV texture-space dirt mask subtraction across 13 weathered surfaces + 96 books)
  //   2. 3 Growing 3D Fluffy Dust Mounds (indoors, LatheGeometry + 15 puff spheres)
  //   3. 6 Growing 3D Reflective Water Puddles (courtyard hollows)

  const STAGE_1_NOOK = 1;
  const STAGE_2_HALL = 2;
  const STAGE_3_COURTYARD = 3;

  const TERM_NONE = 'STATE_PLAYING';
  const TERM_SOLAR = 'STATE_FINALE_SOLAR_WINGS';
  const TERM_STARLIGHT = 'STATE_FINALE_STARLIGHT_WINGS';
  const TERM_FLORA = 'STATE_FINALE_FLORA_WINGS';
  const TERM_OVERLOAD = 'STATE_OVERLOAD_BURST';

  const STAGE_CLEAN_THRESHOLD = 0.62;

  let renderer, scene, camera;
  let sound;
  let animFrameId = null;
  let clock;

  // Material registry for 100% map/bumpMap/roughnessMap verification
  const materialRegistry = [];
  function registerMaterial(name, mat, texDesc) {
    mat.name = name;
    materialRegistry.push({
      name: name,
      hasMap: !!mat.map,
      hasBump: !!mat.bumpMap,
      hasRoughness: !!mat.roughnessMap,
      desc: texDesc
    });
    return mat;
  }

  const texSets = {};
  const weatheringSurfaces = [];
  const meshToWeathering = new Map();

  // Instanced Books (96 total: 0..23 in Stage 1, 24..95 in Stage 2)
  const BOOK_COUNT = 96;
  let bookInstancedMesh;
  const bookItems = [];

  // Instanced Courtyard Blossoms (24 base + 16 Flora finale bonus = 40 capacity)
  const BLOSSOM_TOTAL = 40;
  let blossomInstancedMesh;
  const blossomItems = [];

  // Dynamic 3D Sweep Dust Puffs / Hose Water Droplets (InstancedMesh, 42 spheres)
  const PARTICLE_COUNT = 42;
  let particleInstancedMesh;
  const particles = [];

  // Accumulations
  const dustMounds = [];
  const waterPuddles = [];

  // Key interactive architectural groups
  // Spatial layout along -Z:
  //   Library Hall: Z = +3.6 (viewer side) to Z = -4.65 (Arched Courtyard Wall & Double Doors)
  //   Courtyard:    Z = -4.65 to Z = -13.6 (Mosaic center at Z = -8.8, Stained Glass Wings at Z = -13.2)
  const COURTYARD_Z = -8.8;
  const WINGS_Z = -13.2;

  let doorLeftPivot, doorRightPivot;
  let stainedGlassGroup, wingFeatherMeshes = [], stainedGlassTexCache = {};
  let shutterLeftPivot, shutterRightPivot;
  let solarCrestGroup, starlightPrismGroup, floraBlossomGroup, overloadCloudGroup;
  let overloadValveGroup, overloadValveDome;
  let globeSphereMesh, lampGlowLights = [];
  let sparkleHintMesh;

  // 3D Cursor-following tools
  let brushToolGroup, brushBristleMesh;
  let hoseToolGroup;

  // Camera spherical orbit + dynamic perspective parallax state
  const camState = {
    presetIndex: 0,
    azimuthOffset: 0,
    elevationOffset: 0,
    zoomOffset: 0,
    parallaxX: 0,
    parallaxY: 0,
    currentPos: new THREE.Vector3(-2.15, 1.85, -0.55),
    currentLook: new THREE.Vector3(-2.55, 1.22, -3.65),
    targetPos: new THREE.Vector3(-2.15, 1.85, -0.55),
    targetLook: new THREE.Vector3(-2.55, 1.22, -3.65)
  };

  const gameState = {
    stage: STAGE_1_NOOK,
    terminalState: TERM_NONE,
    goalAchieved: false,
    toolsLocked: false,
    shuttersClosed: false,
    activeTool: 'BRUSH',
    restoredColorArea: 0,
    totalDustCollected: 0,
    totalWaterPuddled: 0,
    domainCleanedMass: { WARM: 0, COOL: 0, VERDANT: 0 },
    domainUnlockOrder: [],
    leadColorDomain: null,
    overloadPressure: 0,
    doorOpenProgress: 0,
    wingGlowIntensity: 0,
    finaleSpinAngle: 0,
    idleSeconds: 0
  };

  const pointer = {
    isDown: false,
    mode: 'NONE',
    ndc: new THREE.Vector2(),
    prevClientX: 0,
    prevClientY: 0,
    downClientX: 0,
    downClientY: 0,
    dragDistance: 0,
    lastWorldHit: new THREE.Vector3(-2.5, 1.2, -3.5)
  };

  const raycaster = new THREE.Raycaster();
  const dummyObj = new THREE.Object3D();
  const tempVec3 = new THREE.Vector3();
  const tempColor = new THREE.Color();

  // --------------------------------------------------------------------------
  // Initialization
  // --------------------------------------------------------------------------
  function init() {
    const canvas = document.getElementById('game-canvas');
    const container = document.getElementById('game-container');

    renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(CM.oklchHexInt(0.69, 0.024, 82), 0.018);

    camera = new THREE.PerspectiveCamera(
      48,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.15,
      120
    );

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const envTex = pmremGenerator.fromScene(new GK.RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    sound = new global.SoundEngine();
    clock = new THREE.Clock();

    buildSharedTextures();
    buildLightingAndSky();
    buildLibraryAndCourtyard();
    build3DToolsAndParticles();
    wireInputAndControls();

    resetGame();
    onResize();
    window.addEventListener('resize', onResize);

    if (animFrameId) cancelAnimationFrame(animFrameId);
    animate();
  }

  function buildSharedTextures() {
    texSets.oakWood = TK.createWoodTextureSet(512, { baseL: 0.58, baseC: 0.135, baseH: 64, planks: 4 });
    texSets.walnutWood = TK.createWoodTextureSet(512, { baseL: 0.45, baseC: 0.115, baseH: 52, planks: 3 });
    texSets.warmWood = TK.createWoodTextureSet(512, { baseL: 0.55, baseC: 0.155, baseH: 38, planks: 4 });
    texSets.coolWood = TK.createWoodTextureSet(512, { baseL: 0.52, baseC: 0.130, baseH: 238, planks: 4 });
    texSets.verdantWood = TK.createWoodTextureSet(512, { baseL: 0.56, baseC: 0.138, baseH: 145, planks: 4 });

    texSets.hallFloorStone = TK.createStoneBrickTextureSet(1024, { rows: 10, cols: 5, baseL: 0.73, baseC: 0.048, baseH: 78 });
    texSets.courtyardStone = TK.createStoneBrickTextureSet(1024, { rows: 12, cols: 6, baseL: 0.77, baseC: 0.045, baseH: 85 });
    texSets.wallStone = TK.createStoneBrickTextureSet(512, { rows: 8, cols: 4, baseL: 0.68, baseC: 0.036, baseH: 76, repeatX: 3, repeatY: 2 });
    texSets.planterStone = TK.createStoneBrickTextureSet(512, { rows: 6, cols: 3, baseL: 0.79, baseC: 0.045, baseH: 82 });

    texSets.courtyardMosaic = TK.createMosaicTileTextureSet(1024);
    texSets.nookRug = TK.createFabricRugTextureSet(512, { circular: true, primaryH: 28, accentH: 245 });
    texSets.grandCarpet = TK.createFabricRugTextureSet(1024, { circular: false, primaryH: 22, accentH: 252 });

    texSets.brassMetal = TK.createMetalBrassTextureSet(512, { baseL: 0.77, baseC: 0.14, baseH: 80 });
    texSets.foliage = TK.createFoliageSoilTextureSet(512, { isSoil: false });
    texSets.soil = TK.createFoliageSoilTextureSet(512, { isSoil: true });
    texSets.water = TK.createWaterSurfaceTextureSet(512);

    texSets.bookCloth = TK.createBookAndDustTextureSet(512, 'BOOKCLOTH');
    texSets.globeMap = TK.createBookAndDustTextureSet(512, 'GLOBE');
    texSets.dustPuff = TK.createBookAndDustTextureSet(512, 'DUST');

    stainedGlassTexCache.DORMANT = TK.createStainedGlassTextureSet(512, 'DORMANT');
    stainedGlassTexCache.SOLAR = TK.createStainedGlassTextureSet(512, 'SOLAR');
    stainedGlassTexCache.STARLIGHT = TK.createStainedGlassTextureSet(512, 'STARLIGHT');
    stainedGlassTexCache.FLORA = TK.createStainedGlassTextureSet(512, 'FLORA');

    texSets.skyGrad = TK.createSkyGradientTexture(512);
    texSets.contactAO = TK.createContactShadowTexture(512);
  }

  let sunLight, hemiLight, contactShadowMat;

  function buildLightingAndSky() {
    const skyMat = registerMaterial(
      'MAT_SKY_DOME',
      new THREE.MeshBasicMaterial({ map: texSets.skyGrad, side: THREE.BackSide, fog: false }),
      'SkyGradient 512x512 (map; unlit sky dome)'
    );
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(72, 32, 24), skyMat);
    scene.add(skyDome);

    contactShadowMat = registerMaterial(
      'MAT_CONTACT_SHADOW_AO',
      new THREE.MeshBasicMaterial({
        map: texSets.contactAO,
        transparent: true,
        opacity: 0.85,
        depthWrite: false
      }),
      'ContactShadowAO 512x512 (radial alpha map; grounded AO shadow)'
    );

    hemiLight = new THREE.HemisphereLight(
      CM.oklchHexInt(0.89, 0.05, 230),
      CM.oklchHexInt(0.52, 0.05, 68),
      0.68
    );
    scene.add(hemiLight);

    sunLight = new THREE.DirectionalLight(CM.oklchHexInt(0.95, 0.055, 84), 1.32);
    sunLight.position.set(8.5, 14.5, 6.0);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 1.0;
    sunLight.shadow.camera.far = 48.0;
    sunLight.shadow.camera.left = -13.0;
    sunLight.shadow.camera.right = 13.0;
    sunLight.shadow.camera.top = 14.0;
    sunLight.shadow.camera.bottom = -14.0;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);
  }

  function addContactShadow(parent, x, y, z, rx, rz, opacity) {
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2), contactShadowMat);
    disc.rotation.x = -Math.PI * 0.5;
    disc.position.set(x, y + 0.006, z);
    if (opacity !== undefined && opacity !== 0.85) {
      disc.material = contactShadowMat.clone();
      disc.material.opacity = opacity;
    }
    parent.add(disc);
    return disc;
  }

  function makeWeatheringSurface(opts) {
    const ws = new WK.WeatheringSurface(opts);
    registerMaterial(
      opts.matName,
      ws.material,
      opts.desc + ' (' + ws.texSize + 'x' + ws.texSize + ' map/bumpMap/roughnessMap + ' + ws.maskRes + 'x' + ws.maskRes + ' UV dirtMask)'
    );
    weatheringSurfaces.push(ws);
    return ws;
  }

  function bindWashMesh(mesh, ws, domainOverride) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.weathering = ws;
    mesh.userData.colorDomain = domainOverride || ws.colorDomain;
    meshToWeathering.set(mesh, ws);
    return mesh;
  }

  // --------------------------------------------------------------------------
  // Scene Construction: Library Hall (Z: +3.6 to -4.65) -> Courtyard (Z: -4.65 to -13.5)
  // --------------------------------------------------------------------------
  function buildLibraryAndCourtyard() {
    const wallStoneMat = registerMaterial(
      'MAT_LIBRARY_WALL_STONE',
      new THREE.MeshStandardMaterial({
        map: texSets.wallStone.map,
        bumpMap: texSets.wallStone.bumpMap,
        bumpScale: 0.03,
        roughnessMap: texSets.wallStone.roughnessMap,
        roughness: 0.88,
        metalness: 0.04
      }),
      'StoneBrick 512x512 (map / bumpMap / roughnessMap)'
    );

    const brassMat = registerMaterial(
      'MAT_ANTIQUE_BRASS',
      new THREE.MeshStandardMaterial({
        map: texSets.brassMetal.map,
        bumpMap: texSets.brassMetal.bumpMap,
        bumpScale: 0.015,
        roughnessMap: texSets.brassMetal.roughnessMap,
        roughness: 0.24,
        metalness: 0.88
      }),
      'MetalBrass 512x512 (map / bumpMap / roughnessMap)'
    );

    const doorWoodMat = registerMaterial(
      'MAT_ARCH_DOOR_WOOD',
      new THREE.MeshStandardMaterial({
        map: texSets.walnutWood.map,
        bumpMap: texSets.walnutWood.bumpMap,
        bumpScale: 0.025,
        roughnessMap: texSets.walnutWood.roughnessMap,
        roughness: 0.46,
        metalness: 0.06
      }),
      'WoodGrain Walnut 512x512 (map / bumpMap / roughnessMap)'
    );

    const foliageMat = registerMaterial(
      'MAT_TOPIARY_FOLIAGE',
      new THREE.MeshStandardMaterial({
        map: texSets.foliage.map,
        bumpMap: texSets.foliage.bumpMap,
        bumpScale: 0.035,
        roughnessMap: texSets.foliage.roughnessMap,
        roughness: 0.72,
        metalness: 0.02
      }),
      'FoliageLeaf 512x512 (map / bumpMap / roughnessMap)'
    );

    const soilMat = registerMaterial(
      'MAT_PLANTER_SOIL',
      new THREE.MeshStandardMaterial({
        map: texSets.soil.map,
        bumpMap: texSets.soil.bumpMap,
        bumpScale: 0.04,
        roughnessMap: texSets.soil.roughnessMap,
        roughness: 0.94,
        metalness: 0.0
      }),
      'GardenSoil 512x512 (map / bumpMap / roughnessMap)'
    );

    const waterMat = registerMaterial(
      'MAT_WATER_SURFACE',
      new THREE.MeshStandardMaterial({
        map: texSets.water.map,
        bumpMap: texSets.water.bumpMap,
        bumpScale: 0.02,
        roughnessMap: texSets.water.roughnessMap,
        roughness: 0.09,
        metalness: 0.16,
        transparent: true,
        opacity: 0.88
      }),
      'WaterSurface 512x512 (map / bumpMap / roughnessMap)'
    );

    const dustMat = registerMaterial(
      'MAT_DUST_MOUND',
      new THREE.MeshStandardMaterial({
        map: texSets.dustPuff.map,
        bumpMap: texSets.dustPuff.bumpMap,
        bumpScale: 0.03,
        roughnessMap: texSets.dustPuff.roughnessMap,
        roughness: 0.96,
        metalness: 0.0
      }),
      'FluffyDust 512x512 (map / bumpMap / roughnessMap)'
    );

    // 1. Library Stone Floor (1024x1024, Z: -4.65 to +3.6, X: -5.6 to +5.6)
    const wsHallFloor = makeWeatheringSurface({
      id: 'hall_floor',
      isBoxAtlas: true,
      matName: 'MAT_WEATHER_HALL_FLOOR',
      desc: 'StoneBrick HallFloor',
      stage: STAGE_2_HALL,
      colorDomain: 'NEUTRAL',
      maskRes: 256,
      seed: 12,
      texSet: texSets.hallFloorStone,
      roughness: 0.82,
      metalness: 0.04
    });
    const hallFloorMesh = bindWashMesh(
      new THREE.Mesh(GK.createRoundedBoxGeometry(11.4, 0.24, 8.2, 0.04, 2, 6), wsHallFloor.material),
      wsHallFloor
    );
    hallFloorMesh.position.set(0, -0.12, -0.6);
    scene.add(hallFloorMesh);

    // Library Left & Right Stone Walls
    const leftWall = new THREE.Mesh(GK.createRoundedBoxGeometry(0.45, 5.2, 8.2, 0.06, 3, 4), wallStoneMat);
    leftWall.position.set(-5.55, 2.5, -0.6);
    leftWall.receiveShadow = true;
    leftWall.castShadow = true;
    scene.add(leftWall);

    const rightWall = new THREE.Mesh(GK.createRoundedBoxGeometry(0.45, 5.2, 8.2, 0.06, 3, 4), wallStoneMat);
    rightWall.position.set(5.55, 2.5, -0.6);
    rightWall.receiveShadow = true;
    rightWall.castShadow = true;
    scene.add(rightWall);

    // Far Focal Partition Wall at Z = -4.65 with Central Courtyard Archway!
    const partLeft = new THREE.Mesh(GK.createRoundedBoxGeometry(3.85, 5.2, 0.45, 0.06, 3, 4), wallStoneMat);
    partLeft.position.set(-3.75, 2.5, -4.65);
    partLeft.castShadow = true;
    partLeft.receiveShadow = true;
    scene.add(partLeft);

    const partRight = new THREE.Mesh(GK.createRoundedBoxGeometry(3.85, 5.2, 0.45, 0.06, 3, 4), wallStoneMat);
    partRight.position.set(3.75, 2.5, -4.65);
    partRight.castShadow = true;
    partRight.receiveShadow = true;
    scene.add(partRight);

    const archHeader = new THREE.Mesh(
      GK.createArchFrameGeometry(3.9, 5.1, 2.84, 4.0, 0.54, 0.06),
      wallStoneMat
    );
    archHeader.position.set(0, 2.55, -4.65);
    archHeader.castShadow = true;
    archHeader.receiveShadow = true;
    scene.add(archHeader);

    // Double Arched Courtyard Doors at Z = -4.65 (swing outward into -Z courtyard!)
    doorLeftPivot = new THREE.Group();
    doorLeftPivot.position.set(-1.40, 0, -4.65);
    const doorLeafGeo = GK.createRoundedBoxGeometry(1.38, 3.72, 0.12, 0.03, 3, 4);
    const doorLeafL = new THREE.Mesh(doorLeafGeo, doorWoodMat);
    doorLeafL.position.set(0.69, 1.86, 0);
    doorLeafL.castShadow = true;
    doorLeafL.receiveShadow = true;
    const handleL = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 16, 28), brassMat);
    handleL.position.set(1.16, 1.65, 0.09);
    doorLeftPivot.add(doorLeafL, handleL);
    scene.add(doorLeftPivot);

    doorRightPivot = new THREE.Group();
    doorRightPivot.position.set(1.40, 0, -4.65);
    const doorLeafR = new THREE.Mesh(doorLeafGeo, doorWoodMat);
    doorLeafR.position.set(-0.69, 1.86, 0);
    doorLeafR.castShadow = true;
    doorLeafR.receiveShadow = true;
    const handleR = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 16, 28), brassMat);
    handleR.position.set(-1.16, 1.65, 0.09);
    doorRightPivot.add(doorLeafR, handleR);
    scene.add(doorRightPivot);

    // Helper: Build an Arched Bookshelf + Register 24 Books (4 spine colors)
    function buildBookshelfUnit(opts) {
      const group = new THREE.Group();
      group.position.set(opts.x, 0, opts.z);
      group.rotation.y = opts.rotY || 0;
      scene.add(group);

      addContactShadow(scene, opts.x, 0, opts.z, 1.35, 0.65, 0.88);

      const frameGeo = GK.createRoundedBoxGeometry(2.15, 2.65, 0.56, 0.045, 3, 4);
      const frameMesh = bindWashMesh(new THREE.Mesh(frameGeo, opts.ws.material), opts.ws);
      frameMesh.position.set(0, 1.325, 0);
      group.add(frameMesh);

      const crownGeo = GK.createArchFrameGeometry(2.26, 0.75, 1.65, 0.42, 0.62, 0.035);
      const crownMesh = bindWashMesh(new THREE.Mesh(crownGeo, opts.ws.material), opts.ws);
      crownMesh.position.set(0, 2.82, 0);
      group.add(crownMesh);

      for (let s = 0; s < 3; s++) {
        const shelfY = 0.42 + s * 0.76;
        const boardGeo = GK.createRoundedBoxGeometry(1.96, 0.08, 0.58, 0.02, 2, 3);
        const boardMesh = bindWashMesh(new THREE.Mesh(boardGeo, opts.ws.material), opts.ws);
        boardMesh.position.set(0, shelfY, 0.04);
        group.add(boardMesh);

        for (let b = 0; b < 8; b++) {
          const localX = -0.77 + b * 0.22;
          const h = 0.44 + (CM.hash2(b, s, opts.seed) * 0.15);
          const localY = shelfY + 0.04 + h * 0.5;
          const localZ = 0.08 + (CM.hash2(s, b, opts.seed + 5) - 0.5) * 0.06;

          let hueGroup, domain;
          if (opts.stage === STAGE_1_NOOK) {
            if (b <= 2) { hueGroup = b % 2 === 0 ? 'RED' : 'YELLOW'; domain = 'WARM'; }
            else if (b <= 4) { hueGroup = 'GREEN'; domain = 'VERDANT'; }
            else { hueGroup = b === 6 ? 'YELLOW' : 'BLUE'; domain = 'COOL'; }
          } else {
            domain = opts.ws.colorDomain;
            const cycle = ['RED', 'BLUE', 'YELLOW', 'GREEN'];
            if (domain === 'WARM') hueGroup = b % 3 === 0 ? 'YELLOW' : 'RED';
            else if (domain === 'COOL') hueGroup = b % 4 === 0 ? 'GREEN' : 'BLUE';
            else hueGroup = b % 3 === 0 ? 'YELLOW' : 'GREEN';
            if (b === 7) hueGroup = cycle[(s + opts.seed) % 4];
          }

          let cleanCol;
          if (hueGroup === 'RED') cleanCol = CM.oklchThreeColor(0.56, 0.215, 25);
          else if (hueGroup === 'BLUE') cleanCol = CM.oklchThreeColor(0.53, 0.195, 252);
          else if (hueGroup === 'YELLOW') cleanCol = CM.oklchThreeColor(0.79, 0.175, 82);
          else cleanCol = CM.oklchThreeColor(0.60, 0.185, 148);

          const worldPos = new THREE.Vector3(localX, localY, localZ);
          worldPos.applyAxisAngle(new THREE.Vector3(0, 1, 0), opts.rotY || 0);
          worldPos.add(group.position);

          const edgeBias = Math.abs(b - 3.5) / 3.5;
          const initDirt = CM.clamp(0.74 + 0.22 * edgeBias + (s === 0 ? 0.08 : 0), 0.65, 1.0);

          bookItems.push({
            stage: opts.stage,
            domain: domain,
            basePos: worldPos,
            rotY: opts.rotY || 0,
            tiltZ: (CM.hash2(b, s, opts.seed + 19) - 0.5) * 0.10,
            scale: new THREE.Vector3(0.16, h, 0.34),
            cleanColor: cleanCol,
            dustColor: CM.oklchThreeColor(0.60 - 0.08 * edgeBias, 0.015, 82),
            dirt: initDirt,
            initialDirt: initDirt,
            hopVel: 0,
            hopOffset: 0,
            awakened: false
          });
        }
      }
      return group;
    }

    // ------------------------------------------------------------------------
    // Stage 1 Objects: Nook Bookshelf (24 books), Circular Reading Mat, Turned Stool
    // ------------------------------------------------------------------------
    const wsNookShelf = makeWeatheringSurface({
      id: 'nook_shelf',
      isBoxAtlas: true,
      matName: 'MAT_WEATHER_NOOK_SHELF',
      desc: 'WoodGrain Oak NookShelf',
      stage: STAGE_1_NOOK,
      colorDomain: 'NEUTRAL',
      maskRes: 128,
      seed: 21,
      texSet: texSets.oakWood,
      roughness: 0.44,
      metalness: 0.04
    });
    buildBookshelfUnit({
      x: -3.25,
      z: -4.05,
      rotY: 0.08,
      stage: STAGE_1_NOOK,
      ws: wsNookShelf,
      seed: 1
    });

    const wsNookRug = makeWeatheringSurface({
      id: 'nook_rug',
      matName: 'MAT_WEATHER_NOOK_RUG',
      desc: 'FabricRug Circular NookMat',
      stage: STAGE_1_NOOK,
      colorDomain: 'WARM',
      maskRes: 128,
      seed: 25,
      texSet: texSets.nookRug,
      roughness: 0.85,
      metalness: 0.0
    });
    const nookRugMesh = bindWashMesh(
      new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.22, 0.045, 36), wsNookRug.material),
      wsNookRug
    );
    nookRugMesh.position.set(-3.05, 0.024, -2.65);
    scene.add(nookRugMesh);
    addContactShadow(scene, -3.05, 0, -2.65, 1.28, 1.28, 0.55);

    const wsNookStool = makeWeatheringSurface({
      id: 'nook_stool',
      matName: 'MAT_WEATHER_NOOK_STOOL',
      desc: 'WoodGrain Turned NookStool',
      stage: STAGE_1_NOOK,
      colorDomain: 'COOL',
      maskRes: 128,
      seed: 29,
      texSet: texSets.warmWood,
      roughness: 0.42,
      metalness: 0.04
    });
    const stoolSeat = bindWashMesh(
      new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.32, 0.08, 28), wsNookStool.material),
      wsNookStool
    );
    stoolSeat.position.set(-2.05, 0.48, -2.45);
    scene.add(stoolSeat);
    const legGeoStool = GK.createBalusterLegGeometry(0.45, 0.055);
    for (let l = 0; l < 3; l++) {
      const a = (l / 3) * Math.PI * 2 + 0.3;
      const leg = bindWashMesh(new THREE.Mesh(legGeoStool, wsNookStool.material), wsNookStool);
      leg.position.set(-2.05 + Math.cos(a) * 0.20, 0.0, -2.45 + Math.sin(a) * 0.20);
      scene.add(leg);
    }
    addContactShadow(scene, -2.05, 0, -2.45, 0.44, 0.44, 0.78);

    // ------------------------------------------------------------------------
    // Stage 2 Objects: 3 Grand Bookshelves (+72 books = 96), Grand Carpet,
    // Turned-Baluster Reading Table, Brass World Globe, 2 Brass Reading Lamps
    // ------------------------------------------------------------------------
    const wsShelfWarm = makeWeatheringSurface({
      id: 'hall_shelf_warm',
      isBoxAtlas: true,
      matName: 'MAT_WEATHER_HALL_SHELF_WARM',
      desc: 'WoodGrain Warm HallShelf',
      stage: STAGE_2_HALL,
      colorDomain: 'WARM',
      maskRes: 128,
      seed: 33,
      texSet: texSets.warmWood,
      roughness: 0.42,
      metalness: 0.04
    });
    buildBookshelfUnit({
      x: -4.65,
      z: -1.15,
      rotY: Math.PI * 0.5,
      stage: STAGE_2_HALL,
      ws: wsShelfWarm,
      seed: 2
    });

    const wsShelfVerdant = makeWeatheringSurface({
      id: 'hall_shelf_verdant',
      isBoxAtlas: true,
      matName: 'MAT_WEATHER_HALL_SHELF_VERDANT',
      desc: 'WoodGrain Verdant HallShelf',
      stage: STAGE_2_HALL,
      colorDomain: 'VERDANT',
      maskRes: 128,
      seed: 37,
      texSet: texSets.verdantWood,
      roughness: 0.42,
      metalness: 0.04
    });
    buildBookshelfUnit({
      x: 3.25,
      z: -4.05,
      rotY: -0.08,
      stage: STAGE_2_HALL,
      ws: wsShelfVerdant,
      seed: 3
    });

    const wsShelfCool = makeWeatheringSurface({
      id: 'hall_shelf_cool',
      isBoxAtlas: true,
      matName: 'MAT_WEATHER_HALL_SHELF_COOL',
      desc: 'WoodGrain Cool HallShelf',
      stage: STAGE_2_HALL,
      colorDomain: 'COOL',
      maskRes: 128,
      seed: 41,
      texSet: texSets.coolWood,
      roughness: 0.42,
      metalness: 0.04
    });
    buildBookshelfUnit({
      x: 4.65,
      z: -1.15,
      rotY: -Math.PI * 0.5,
      stage: STAGE_2_HALL,
      ws: wsShelfCool,
      seed: 4
    });

    // 96-Book InstancedMesh
    const bookGeo = GK.createRoundedBoxGeometry(1, 1, 1, 0.12, 3, 2);
    const bookMat = registerMaterial(
      'MAT_BOOK_INSTANCES',
      new THREE.MeshStandardMaterial({
        map: texSets.bookCloth.map,
        bumpMap: texSets.bookCloth.bumpMap,
        bumpScale: 0.018,
        roughnessMap: texSets.bookCloth.roughnessMap,
        roughness: 0.66,
        metalness: 0.05
      }),
      'BookCloth 512x512 + per-instance color (map / bumpMap / roughnessMap)'
    );
    bookInstancedMesh = new THREE.InstancedMesh(bookGeo, bookMat, BOOK_COUNT);
    bookInstancedMesh.castShadow = true;
    bookInstancedMesh.receiveShadow = true;
    scene.add(bookInstancedMesh);

    // Grand Library Carpet (1024x1024)
    const wsGrandCarpet = makeWeatheringSurface({
      id: 'hall_carpet',
      isBoxAtlas: true,
      matName: 'MAT_WEATHER_HALL_CARPET',
      desc: 'FabricRug GrandCarpet',
      stage: STAGE_2_HALL,
      colorDomain: 'WARM',
      maskRes: 256,
      seed: 45,
      texSet: texSets.grandCarpet,
      roughness: 0.86,
      metalness: 0.0
    });
    const carpetMesh = bindWashMesh(
      new THREE.Mesh(GK.createRoundedBoxGeometry(4.6, 0.04, 3.2, 0.018, 2, 5), wsGrandCarpet.material),
      wsGrandCarpet
    );
    carpetMesh.position.set(0.25, 0.022, -1.25);
    scene.add(carpetMesh);

    // Turned-Baluster Reading Table
    const wsTable = makeWeatheringSurface({
      id: 'hall_table',
      isBoxAtlas: true,
      matName: 'MAT_WEATHER_HALL_TABLE',
      desc: 'WoodGrain Walnut ReadingTable',
      stage: STAGE_2_HALL,
      colorDomain: 'VERDANT',
      maskRes: 128,
      seed: 49,
      texSet: texSets.walnutWood,
      roughness: 0.38,
      metalness: 0.05
    });
    const tableTop = bindWashMesh(
      new THREE.Mesh(GK.createRoundedBoxGeometry(2.15, 0.12, 1.22, 0.045, 3, 4), wsTable.material),
      wsTable
    );
    tableTop.position.set(0.25, 0.82, -1.25);
    scene.add(tableTop);
    const tableLegGeo = GK.createBalusterLegGeometry(0.78, 0.085);
    [[-0.88, -0.45], [0.88, -0.45], [-0.88, 0.45], [0.88, 0.45]].forEach((o) => {
      const leg = bindWashMesh(new THREE.Mesh(tableLegGeo, wsTable.material), wsTable);
      leg.position.set(0.25 + o[0], 0.02, -1.25 + o[1]);
      scene.add(leg);
    });
    addContactShadow(scene, 0.25, 0.025, -1.25, 1.25, 0.80, 0.82);

    // World Cartography Globe on Brass Meridian Stand
    const wsGlobe = makeWeatheringSurface({
      id: 'hall_globe',
      matName: 'MAT_WEATHER_HALL_GLOBE',
      desc: 'GlobeCartography Sphere',
      stage: STAGE_2_HALL,
      colorDomain: 'COOL',
      maskRes: 128,
      seed: 53,
      texSet: texSets.globeMap,
      roughness: 0.34,
      metalness: 0.08
    });
    const globeStand = new THREE.Mesh(GK.createBalusterLegGeometry(0.36, 0.14), brassMat);
    globeStand.position.set(2.35, 0.02, -1.55);
    globeStand.castShadow = true;
    scene.add(globeStand);
    const meridian = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.026, 20, 36), brassMat);
    meridian.position.set(2.35, 0.78, -1.55);
    meridian.rotation.z = 0.38;
    meridian.castShadow = true;
    scene.add(meridian);
    globeSphereMesh = bindWashMesh(
      new THREE.Mesh(new THREE.SphereGeometry(0.36, 32, 24), wsGlobe.material),
      wsGlobe
    );
    globeSphereMesh.position.set(2.35, 0.78, -1.55);
    globeSphereMesh.rotation.z = 0.38;
    scene.add(globeSphereMesh);
    addContactShadow(scene, 2.35, 0.025, -1.55, 0.50, 0.50, 0.82);

    // 2 Brass Standing Lamps
    [-0.55, 1.05].forEach((lx) => {
      const base = new THREE.Mesh(GK.createBalusterLegGeometry(0.28, 0.07), brassMat);
      base.position.set(lx, 0.88, -1.25);
      base.castShadow = true;
      scene.add(base);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.20, 0.16, 28), brassMat);
      shade.position.set(lx, 1.20, -1.25);
      shade.castShadow = true;
      scene.add(shade);

      const pLight = new THREE.PointLight(CM.oklchHexInt(0.86, 0.14, 78), 0.0, 4.5);
      pLight.position.set(lx, 1.12, -1.25);
      scene.add(pLight);
      lampGlowLights.push(pLight);
    });

    // Accumulation #2: 3 Growing 3D Fluffy Dust Mounds + Brass Dustpan
    const moundSpots = [
      { x: -1.45, z: -1.65, maxScale: 1.45, hasDustpan: true },
      { x: -3.85, z: -3.15, maxScale: 1.15, hasDustpan: false },
      { x: 3.65, z: -2.95, maxScale: 1.15, hasDustpan: false }
    ];
    const moundCoreGeo = GK.createDustMoundGeometry(0.42, 0.36);
    const puffGeo = new THREE.SphereGeometry(0.14, 24, 20);

    moundSpots.forEach((spot, idx) => {
      if (spot.hasDustpan) {
        const panShape = new THREE.Shape();
        panShape.moveTo(-0.36, -0.28);
        panShape.lineTo(0.36, -0.28);
        panShape.lineTo(0.28, 0.26);
        panShape.lineTo(-0.28, 0.26);
        panShape.closePath();
        const panGeo = GK.normalizeExtrudeUVs(new THREE.ExtrudeGeometry(panShape, {
          depth: 0.03,
          bevelEnabled: true,
          bevelThickness: 0.015,
          bevelSize: 0.015,
          bevelSegments: 3
        }));
        const panMesh = new THREE.Mesh(panGeo, brassMat);
        panMesh.rotation.x = -Math.PI * 0.5;
        panMesh.position.set(spot.x, 0.025, spot.z);
        panMesh.receiveShadow = true;
        scene.add(panMesh);
      }

      const group = new THREE.Group();
      group.position.set(spot.x, 0.02, spot.z);
      const core = new THREE.Mesh(moundCoreGeo, dustMat);
      core.castShadow = true;
      core.receiveShadow = true;
      core.userData.isDustMound = true;
      core.userData.moundIndex = idx;
      group.add(core);

      const puffs = [];
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2 + idx;
        const puff = new THREE.Mesh(puffGeo, dustMat);
        puff.position.set(Math.cos(a) * 0.24, 0.09 + (p % 2) * 0.06, Math.sin(a) * 0.24);
        puff.castShadow = true;
        puff.userData.isDustMound = true;
        puff.userData.moundIndex = idx;
        group.add(puff);
        puffs.push(puff);
      }

      addContactShadow(scene, spot.x, 0.02, spot.z, 0.52, 0.52, 0.65);
      group.scale.setScalar(0.06);
      scene.add(group);
      dustMounds.push({
        group: group,
        core: core,
        puffs: puffs,
        spot: spot,
        mass: 0,
        boingPhase: 0,
        maxScale: spot.maxScale
      });
    });

    // ------------------------------------------------------------------------
    // Stage 3 Courtyard (Z: -4.65 to -13.6, Mosaic at Z = -8.8, Wings at Z = -13.2)
    // ------------------------------------------------------------------------
    const wsCourtyardFloor = makeWeatheringSurface({
      id: 'courtyard_floor',
      isBoxAtlas: true,
      matName: 'MAT_WEATHER_COURTYARD_FLOOR',
      desc: 'StoneBrick CourtyardPaving',
      stage: STAGE_3_COURTYARD,
      colorDomain: 'NEUTRAL',
      maskRes: 256,
      seed: 61,
      texSet: texSets.courtyardStone,
      roughness: 0.78,
      metalness: 0.04
    });
    const cyFloorMesh = bindWashMesh(
      new THREE.Mesh(GK.createRoundedBoxGeometry(12.8, 0.24, 9.4, 0.04, 2, 6), wsCourtyardFloor.material),
      wsCourtyardFloor
    );
    cyFloorMesh.position.set(0, -0.12, -9.2);
    scene.add(cyFloorMesh);

    // Grand Circular 3-Sector Mosaic Disc (1024x1024, radius 2.95m at (0, 0.03, -8.8))
    const wsMosaic = makeWeatheringSurface({
      id: 'courtyard_mosaic',
      matName: 'MAT_WEATHER_COURTYARD_MOSAIC',
      desc: 'MosaicTile 3-Sector CourtyardMosaic',
      stage: STAGE_3_COURTYARD,
      colorDomain: 'MOSAIC_SECTORS',
      maskRes: 256,
      seed: 67,
      texSet: texSets.courtyardMosaic,
      trackMosaicSectors: true,
      roughness: 0.24,
      metalness: 0.06
    });
    const mosaicMesh = bindWashMesh(
      new THREE.Mesh(new THREE.CylinderGeometry(2.92, 2.96, 0.06, 64), wsMosaic.material),
      wsMosaic
    );
    mosaicMesh.position.set(0, 0.03, COURTYARD_Z);
    scene.add(mosaicMesh);

    const wsPlanters = makeWeatheringSurface({
      id: 'courtyard_planters',
      matName: 'MAT_WEATHER_COURTYARD_PLANTERS',
      desc: 'StoneBrick CourtyardPlanters',
      stage: STAGE_3_COURTYARD,
      colorDomain: 'VERDANT',
      maskRes: 128,
      seed: 73,
      texSet: texSets.planterStone,
      roughness: 0.68,
      metalness: 0.04
    });
    const mosaicRim = bindWashMesh(
      new THREE.Mesh(new THREE.TorusGeometry(2.96, 0.11, 20, 64), wsPlanters.material),
      wsPlanters
    );
    mosaicRim.rotation.x = Math.PI * 0.5;
    mosaicRim.position.set(0, 0.06, COURTYARD_Z);
    scene.add(mosaicRim);

    // Central Brass Drain & Fountain Overload Valve at (0, 0.06, -8.8)
    overloadValveGroup = new THREE.Group();
    overloadValveGroup.position.set(0, 0.06, COURTYARD_Z);
    const valveRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 20, 36), brassMat);
    valveRing.rotation.x = Math.PI * 0.5;
    valveRing.castShadow = true;
    const basinWater = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.03, 32), waterMat);
    basinWater.position.y = 0.01;
    overloadValveDome = new THREE.Mesh(new THREE.SphereGeometry(0.20, 28, 24), brassMat);
    overloadValveDome.position.y = 0.12;
    overloadValveDome.castShadow = true;
    overloadValveDome.userData.isOverloadValve = true;
    overloadValveGroup.add(valveRing, basinWater, overloadValveDome);
    scene.add(overloadValveGroup);

    // 4 Courtyard Planter Urns + 4 Rounded Topiary Trees + 24 Courtyard Blossoms
    const planterCoords = [
      [-3.65, -6.45],
      [3.65, -6.45],
      [-3.75, -11.05],
      [3.75, -11.05]
    ];
    const urnGeo = GK.createPlanterUrnGeometry(0.52, 0.72);
    const topiaryGeo = new THREE.SphereGeometry(0.54, 28, 24);

    planterCoords.forEach((pc, idx) => {
      const urn = bindWashMesh(new THREE.Mesh(urnGeo, wsPlanters.material), wsPlanters);
      urn.position.set(pc[0], 0, pc[1]);
      scene.add(urn);
      addContactShadow(scene, pc[0], 0, pc[1], 0.65, 0.65, 0.82);

      const soilDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.05, 28), soilMat);
      soilDisc.position.set(pc[0], 0.66, pc[1]);
      scene.add(soilDisc);

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.45, 24), doorWoodMat);
      trunk.position.set(pc[0], 0.86, pc[1]);
      trunk.castShadow = true;
      scene.add(trunk);

      const bush = new THREE.Mesh(topiaryGeo, foliageMat);
      bush.position.set(pc[0], 1.38, pc[1]);
      bush.castShadow = true;
      bush.receiveShadow = true;
      bush.userData.isTopiary = true;
      bush.userData.planterIdx = idx;
      scene.add(bush);

      for (let f = 0; f < 10; f++) {
        const theta = (f / 10) * Math.PI * 2 + idx * 0.7;
        const phi = 0.35 + (f % 3) * 0.32;
        const r = 0.55;
        const bx = pc[0] + Math.sin(phi) * Math.cos(theta) * r;
        const by = 1.38 + Math.cos(phi) * r;
        const bz = pc[1] + Math.sin(phi) * Math.sin(theta) * r;
        const blossomHues = [348, 78, 25, 295];
        blossomItems.push({
          pos: new THREE.Vector3(bx, by, bz),
          isFinaleBonus: f >= 6,
          color: CM.oklchThreeColor(0.76, 0.19, blossomHues[(f + idx) % 4]),
          popScale: f < 6 ? 0.35 : 0.0
        });
      }
    });

    const blossomMat = registerMaterial(
      'MAT_COURTYARD_BLOSSOMS',
      new THREE.MeshStandardMaterial({
        map: texSets.foliage.map,
        bumpMap: texSets.foliage.bumpMap,
        bumpScale: 0.02,
        roughnessMap: texSets.foliage.roughnessMap,
        roughness: 0.45,
        metalness: 0.04
      }),
      'FoliageBlossom 512x512 + instanceColor (map / bumpMap / roughnessMap)'
    );
    blossomInstancedMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.085, 24, 20), blossomMat, BLOSSOM_TOTAL);
    blossomInstancedMesh.castShadow = true;
    scene.add(blossomInstancedMesh);

    // Accumulation #3: 6 Growing 3D Reflective Water Puddles around Courtyard Mosaic
    const puddleSpots = [
      [-2.35, -7.15], [2.40, -7.20], [-3.20, -8.85],
      [3.20, -8.95], [-2.15, -10.85], [2.20, -10.90]
    ];
    const puddleGeo = new THREE.CylinderGeometry(0.55, 0.58, 0.016, 32);
    puddleSpots.forEach((ps, idx) => {
      const mesh = new THREE.Mesh(puddleGeo, waterMat);
      mesh.position.set(ps[0], 0.012, ps[1]);
      mesh.scale.set(0.01, 1, 0.01);
      mesh.userData.isWaterPuddle = true;
      scene.add(mesh);
      waterPuddles.push({ mesh: mesh, fill: 0, phase: idx * 1.1 });
    });

    // ------------------------------------------------------------------------
    // Courtyard Sanctuary Wall & Stained Glass Wings (Z = -13.2, facing +Z camera!)
    // ------------------------------------------------------------------------
    const sanctuaryFacade = new THREE.Mesh(
      GK.createArchFrameGeometry(6.4, 5.6, 4.4, 4.3, 0.62, 0.07),
      wallStoneMat
    );
    sanctuaryFacade.position.set(0, 2.8, WINGS_Z);
    sanctuaryFacade.castShadow = true;
    sanctuaryFacade.receiveShadow = true;
    scene.add(sanctuaryFacade);

    stainedGlassGroup = new THREE.Group();
    stainedGlassGroup.position.set(0, 2.55, WINGS_Z + 0.08);
    scene.add(stainedGlassGroup);

    const wingMat = registerMaterial(
      'MAT_STAINED_GLASS_WINGS',
      new THREE.MeshStandardMaterial({
        map: stainedGlassTexCache.DORMANT.map,
        bumpMap: stainedGlassTexCache.DORMANT.bumpMap,
        bumpScale: 0.025,
        roughnessMap: stainedGlassTexCache.DORMANT.roughnessMap,
        roughness: 0.14,
        metalness: 0.12,
        emissive: new THREE.Color(0x000000),
        emissiveMap: stainedGlassTexCache.DORMANT.map,
        emissiveIntensity: 0.08
      }),
      'StainedGlass 512x512 (map / bumpMap / roughnessMap / emissiveMap)'
    );

    const roseCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 32), wingMat);
    roseCenter.rotation.x = Math.PI * 0.5;
    roseCenter.userData.isWingInteractive = true;
    stainedGlassGroup.add(roseCenter);

    const featherGeo = GK.createWingFeatherGeometry(1.75, 0.44, 0.06);
    wingFeatherMeshes = [];
    for (let side = -1; side <= 1; side += 2) {
      for (let f = 0; f < 6; f++) {
        const pivot = new THREE.Group();
        const baseAngle = side === 1
          ? (-0.38 + f * 0.24)
          : (Math.PI + 0.38 - f * 0.24);
        pivot.rotation.z = baseAngle;
        const feather = new THREE.Mesh(featherGeo, wingMat);
        const lenScale = 0.78 + Math.sin((f / 5) * Math.PI) * 0.34;
        feather.scale.set(lenScale, side === -1 ? -0.92 : 0.92, 1);
        feather.position.set(0.32, 0, 0.02 * f);
        feather.castShadow = true;
        feather.userData.isWingInteractive = true;
        pivot.add(feather);
        stainedGlassGroup.add(pivot);
        wingFeatherMeshes.push({ pivot: pivot, mesh: feather, side: side, index: f, baseAngle: baseAngle });
      }
    }

    // Storm Shutters in front of Stained Glass Wings (slam closed ONLY in STATE_OVERLOAD_BURST)
    shutterLeftPivot = new THREE.Group();
    shutterLeftPivot.position.set(-2.25, 2.55, WINGS_Z + 0.35);
    const shutterGeo = GK.createRoundedBoxGeometry(2.25, 4.1, 0.14, 0.03, 2, 4);
    const shutterL = new THREE.Mesh(shutterGeo, doorWoodMat);
    shutterL.position.set(1.12, 0, 0);
    shutterL.castShadow = true;
    shutterLeftPivot.add(shutterL);
    shutterLeftPivot.rotation.y = Math.PI * 0.58;
    scene.add(shutterLeftPivot);

    shutterRightPivot = new THREE.Group();
    shutterRightPivot.position.set(2.25, 2.55, WINGS_Z + 0.35);
    const shutterR = new THREE.Mesh(shutterGeo, doorWoodMat);
    shutterR.position.set(-1.12, 0, 0);
    shutterR.castShadow = true;
    shutterRightPivot.add(shutterR);
    shutterRightPivot.rotation.y = -Math.PI * 0.58;
    scene.add(shutterRightPivot);

    // ------------------------------------------------------------------------
    // Exclusive 3D Structural Assemblies for the 4 Mutually Exclusive Terminal States
    // ------------------------------------------------------------------------
    const sunbeamMat = registerMaterial(
      'MAT_SUNBEAM_SHAFT',
      new THREE.MeshStandardMaterial({
        map: stainedGlassTexCache.SOLAR.map,
        bumpMap: stainedGlassTexCache.SOLAR.bumpMap,
        bumpScale: 0.01,
        roughnessMap: stainedGlassTexCache.SOLAR.roughnessMap,
        roughness: 0.15,
        metalness: 0.1,
        emissive: CM.oklchThreeColor(0.84, 0.16, 80),
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.30,
        depthWrite: false
      }),
      'StainedGlass Solar 512x512 translucent volumetric shaft (map / bumpMap / roughnessMap)'
    );

    // Terminal 1: STATE_FINALE_SOLAR_WINGS
    solarCrestGroup = new THREE.Group();
    solarCrestGroup.position.set(0, 4.75, WINGS_Z + 0.25);
    const sunCore = new THREE.Mesh(new THREE.SphereGeometry(0.42, 28, 24), brassMat);
    sunCore.userData.isSolarInteractive = true;
    solarCrestGroup.add(sunCore);
    for (let r = 0; r < 8; r++) {
      const ray = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.58, 24), brassMat);
      const ang = (r / 8) * Math.PI * 2;
      ray.position.set(Math.cos(ang) * 0.62, Math.sin(ang) * 0.62, 0);
      ray.rotation.z = ang - Math.PI * 0.5;
      ray.userData.isSolarInteractive = true;
      solarCrestGroup.add(ray);
    }
    for (let b = 0; b < 6; b++) {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.55, 6.2, 24), sunbeamMat);
      shaft.position.set((b - 2.5) * 0.85, -2.4, 2.2);
      shaft.rotation.x = 0.62;
      shaft.rotation.z = (b - 2.5) * 0.12;
      solarCrestGroup.add(shaft);
    }
    solarCrestGroup.visible = false;
    scene.add(solarCrestGroup);

    // Terminal 2: STATE_FINALE_STARLIGHT_WINGS
    starlightPrismGroup = new THREE.Group();
    starlightPrismGroup.position.set(0, 1.85, COURTYARD_Z);
    for (let s = 0; s < 8; s++) {
      const ang = (s / 8) * Math.PI * 2;
      const prism = new THREE.Mesh(new THREE.SphereGeometry(0.20, 24, 20), wingMat);
      prism.scale.set(0.75, 1.45, 0.75);
      prism.position.set(Math.cos(ang) * 1.85, Math.sin(s * 1.5) * 0.25, Math.sin(ang) * 1.85);
      prism.castShadow = true;
      prism.userData.isStarlightInteractive = true;
      starlightPrismGroup.add(prism);
    }
    const moonRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.08, 24, 36, Math.PI * 1.45), brassMat);
    moonRing.position.set(0, 2.85, -4.1);
    moonRing.userData.isStarlightInteractive = true;
    starlightPrismGroup.add(moonRing);
    starlightPrismGroup.visible = false;
    scene.add(starlightPrismGroup);

    // Terminal 3: STATE_FINALE_FLORA_WINGS
    floraBlossomGroup = new THREE.Group();
    floraBlossomGroup.position.set(0, 2.55, WINGS_Z + 0.45);
    const vineArch = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.12, 24, 48, Math.PI), foliageMat);
    vineArch.userData.isFloraInteractive = true;
    floraBlossomGroup.add(vineArch);
    for (let p = 0; p < 9; p++) {
      const a = (p / 8) * Math.PI;
      const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 20), wingMat);
      bloom.position.set(Math.cos(a) * 2.15, Math.sin(a) * 2.15, 0.12);
      bloom.userData.isFloraInteractive = true;
      floraBlossomGroup.add(bloom);
    }
    floraBlossomGroup.visible = false;
    scene.add(floraBlossomGroup);

    // Terminal 4 (Un-autocorrected Failure): STATE_OVERLOAD_BURST
    overloadCloudGroup = new THREE.Group();
    const bigPuffGeo = new THREE.SphereGeometry(0.38, 24, 20);
    for (let c = 0; c < 12; c++) {
      const puffBall = new THREE.Mesh(bigPuffGeo, dustMat);
      const ang = (c / 12) * Math.PI * 2;
      const rad = 0.8 + (c % 3) * 0.95;
      puffBall.position.set(Math.cos(ang) * rad, 0.38, Math.sin(ang) * rad);
      puffBall.castShadow = true;
      puffBall.userData.isOverloadPuff = true;
      puffBall.userData.velY = 0;
      puffBall.userData.baseY = 0.36;
      overloadCloudGroup.add(puffBall);
    }
    overloadCloudGroup.visible = false;
    scene.add(overloadCloudGroup);

    sparkleHintMesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 20), sunbeamMat);
    sparkleHintMesh.visible = false;
    scene.add(sparkleHintMesh);
  }

  function build3DToolsAndParticles() {
    const brushWoodMat = registerMaterial(
      'MAT_BRUSH_WOOD',
      new THREE.MeshStandardMaterial({
        map: texSets.oakWood.map,
        bumpMap: texSets.oakWood.bumpMap,
        bumpScale: 0.02,
        roughnessMap: texSets.oakWood.roughnessMap,
        roughness: 0.36,
        metalness: 0.05
      }),
      'WoodGrain BrushHandle 512x512 (map / bumpMap / roughnessMap)'
    );

    const bristleMat = registerMaterial(
      'MAT_BRUSH_BRISTLE',
      new THREE.MeshStandardMaterial({
        map: texSets.nookRug.map,
        bumpMap: texSets.nookRug.bumpMap,
        bumpScale: 0.03,
        roughnessMap: texSets.nookRug.roughnessMap,
        roughness: 0.84,
        metalness: 0.0
      }),
      'FiberWeave Bristle 512x512 (map / bumpMap / roughnessMap)'
    );

    const sharedBrass = registerMaterial(
      'MAT_HOSE_NOZZLE_BRASS',
      new THREE.MeshStandardMaterial({
        map: texSets.brassMetal.map,
        bumpMap: texSets.brassMetal.bumpMap,
        bumpScale: 0.015,
        roughnessMap: texSets.brassMetal.roughnessMap,
        roughness: 0.22,
        metalness: 0.88
      }),
      'MetalBrass Nozzle 512x512 (map / bumpMap / roughnessMap)'
    );

    const hoseRubberMat = registerMaterial(
      'MAT_HOSE_RUBBER',
      new THREE.MeshStandardMaterial({
        color: CM.oklchHexInt(0.62, 0.14, 175),
        map: texSets.bookCloth.map,
        bumpMap: texSets.bookCloth.bumpMap,
        bumpScale: 0.015,
        roughnessMap: texSets.bookCloth.roughnessMap,
        roughness: 0.58,
        metalness: 0.04
      }),
      'TexturedRubber Hose 512x512 (map / bumpMap / roughnessMap)'
    );

    // 1. Hand Brush 3D Tool
    brushToolGroup = new THREE.Group();
    const brushBack = new THREE.Mesh(
      GK.createRoundedBoxGeometry(0.46, 0.10, 0.20, 0.035, 3, 3),
      brushWoodMat
    );
    brushBack.position.y = 0.18;
    brushBack.castShadow = true;

    const handlePts = [
      new THREE.Vector2(0.035, 0),
      new THREE.Vector2(0.052, 0.12),
      new THREE.Vector2(0.040, 0.32),
      new THREE.Vector2(0.058, 0.48),
      new THREE.Vector2(0.001, 0.54)
    ];
    const brushHandle = new THREE.Mesh(new THREE.LatheGeometry(handlePts, 24), brushWoodMat);
    brushHandle.position.set(0, 0.22, 0.06);
    brushHandle.rotation.x = 0.45;
    brushHandle.castShadow = true;

    brushBristleMesh = new THREE.Mesh(
      GK.createRoundedBoxGeometry(0.42, 0.16, 0.16, 0.03, 2, 3),
      bristleMat
    );
    brushBristleMesh.position.y = 0.08;
    brushBristleMesh.castShadow = true;

    brushToolGroup.add(brushBack, brushHandle, brushBristleMesh);
    brushToolGroup.visible = false;
    scene.add(brushToolGroup);

    // 2. Brass Hose Nozzle 3D Tool
    hoseToolGroup = new THREE.Group();
    const nozzle = new THREE.Mesh(GK.createBrassNozzleGeometry(), sharedBrass);
    nozzle.rotation.x = Math.PI * 0.5;
    nozzle.castShadow = true;

    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.22, -0.18, 0.48),
      new THREE.Vector3(0.52, -0.45, 1.05)
    ]);
    const hoseTube = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 24, 0.048, 24, false), hoseRubberMat);
    hoseTube.castShadow = true;
    hoseToolGroup.add(nozzle, hoseTube);
    hoseToolGroup.visible = false;
    scene.add(hoseToolGroup);

    // 3. Dynamic Dust Puff / Water Splash InstancedMesh
    const partGeo = new THREE.SphereGeometry(0.07, 24, 18);
    const partMat = registerMaterial(
      'MAT_SWEEP_PARTICLES',
      new THREE.MeshStandardMaterial({
        map: texSets.water.map,
        bumpMap: texSets.water.bumpMap,
        bumpScale: 0.01,
        roughnessMap: texSets.water.roughnessMap,
        roughness: 0.35,
        metalness: 0.08
      }),
      'WaterAndPuff Particle 512x512 + instanceColor (map / bumpMap / roughnessMap)'
    );
    particleInstancedMesh = new THREE.InstancedMesh(partGeo, partMat, PARTICLE_COUNT);
    scene.add(particleInstancedMesh);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      particles.push({
        active: false,
        pos: new THREE.Vector3(0, -10, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.6,
        scale: 0.01,
        color: new THREE.Color(0xffffff)
      });
      dummyObj.position.set(0, -10, 0);
      dummyObj.scale.setScalar(0.001);
      dummyObj.updateMatrix();
      particleInstancedMesh.setMatrixAt(i, dummyObj.matrix);
      particleInstancedMesh.setColorAt(i, tempColor.setHex(0xffffff));
    }
    particleInstancedMesh.instanceMatrix.needsUpdate = true;
  }

  function spawnParticles(origin, count, isWater) {
    let spawned = 0;
    for (let i = 0; i < PARTICLE_COUNT && spawned < count; i++) {
      const p = particles[i];
      if (!p.active) {
        p.active = true;
        p.pos.copy(origin);
        p.vel.set(
          (Math.random() - 0.5) * (isWater ? 2.4 : 1.5),
          (isWater ? 1.4 : 0.9) + Math.random() * 1.1,
          (Math.random() - 0.5) * (isWater ? 2.4 : 1.5)
        );
        p.life = 0;
        p.maxLife = isWater ? 0.48 : 0.62;
        p.scale = isWater ? 0.65 + Math.random() * 0.5 : 0.85 + Math.random() * 0.7;
        p.color = isWater
          ? CM.oklchThreeColor(0.86, 0.10, 220)
          : CM.oklchThreeColor(0.76, 0.02, 82);
        spawned++;
      }
    }
  }

  // --------------------------------------------------------------------------
  // Reset & HUD Pictorial Sync
  // --------------------------------------------------------------------------
  function resetGame() {
    gameState.stage = STAGE_1_NOOK;
    gameState.terminalState = TERM_NONE;
    gameState.goalAchieved = false;
    gameState.toolsLocked = false;
    gameState.shuttersClosed = false;
    gameState.activeTool = 'BRUSH';
    gameState.restoredColorArea = 0;
    gameState.totalDustCollected = 0;
    gameState.totalWaterPuddled = 0;
    gameState.domainCleanedMass = { WARM: 0, COOL: 0, VERDANT: 0 };
    gameState.domainUnlockOrder = [];
    gameState.leadColorDomain = null;
    gameState.overloadPressure = 0;
    gameState.doorOpenProgress = 0;
    gameState.wingGlowIntensity = 0;
    gameState.finaleSpinAngle = 0;
    gameState.idleSeconds = 0;

    weatheringSurfaces.forEach((ws) => ws.resetWeathering());

    bookItems.forEach((b) => {
      b.dirt = b.initialDirt;
      b.hopVel = 0;
      b.hopOffset = 0;
      b.awakened = false;
    });
    syncBookInstances();

    blossomItems.forEach((bl) => {
      bl.popScale = bl.isFinaleBonus ? 0.0 : 0.35;
    });
    syncBlossomInstances();

    dustMounds.forEach((m) => {
      m.mass = 0;
      m.boingPhase = 0;
      m.group.scale.setScalar(0.06);
    });

    waterPuddles.forEach((wp) => {
      wp.fill = 0;
      wp.mesh.scale.set(0.01, 1, 0.01);
    });

    doorLeftPivot.rotation.y = 0;
    doorRightPivot.rotation.y = 0;
    shutterLeftPivot.rotation.y = Math.PI * 0.58;
    shutterRightPivot.rotation.y = -Math.PI * 0.58;
    overloadValveDome.scale.setScalar(1.0);

    solarCrestGroup.visible = false;
    starlightPrismGroup.visible = false;
    floraBlossomGroup.visible = false;
    overloadCloudGroup.visible = false;
    brushToolGroup.visible = false;
    hoseToolGroup.visible = false;

    applyStainedGlassMode('DORMANT', 0.08);
    lampGlowLights.forEach((l) => { l.intensity = 0; });

    camState.azimuthOffset = 0;
    camState.elevationOffset = 0;
    camState.zoomOffset = 0;
    camState.parallaxX = 0;
    camState.parallaxY = 0;
    updateCameraStageAnchor(true);
    syncPictorialHUD();
  }

  function applyStainedGlassMode(mode, emissivePower) {
    const tSet = stainedGlassTexCache[mode] || stainedGlassTexCache.DORMANT;
    const mat = wingFeatherMeshes[0] && wingFeatherMeshes[0].mesh.material;
    if (!mat) return;
    mat.map = tSet.map;
    mat.bumpMap = tSet.bumpMap;
    mat.roughnessMap = tSet.roughnessMap;
    mat.emissiveMap = tSet.map;
    mat.emissive.setHex(mode === 'DORMANT' ? 0x111111 : 0xffffff);
    mat.emissiveIntensity = emissivePower;
    mat.needsUpdate = true;
  }

  function syncBookInstances() {
    for (let i = 0; i < BOOK_COUNT; i++) {
      const b = bookItems[i];
      dummyObj.position.set(b.basePos.x, b.basePos.y + b.hopOffset, b.basePos.z);
      dummyObj.rotation.set(0, b.rotY, b.tiltZ);
      dummyObj.scale.copy(b.scale);
      dummyObj.updateMatrix();
      bookInstancedMesh.setMatrixAt(i, dummyObj.matrix);

      tempColor.copy(b.cleanColor).lerp(b.dustColor, CM.clamp(b.dirt, 0, 1));
      bookInstancedMesh.setColorAt(i, tempColor);
    }
    bookInstancedMesh.instanceMatrix.needsUpdate = true;
    if (bookInstancedMesh.instanceColor) bookInstancedMesh.instanceColor.needsUpdate = true;
  }

  function syncBlossomInstances() {
    for (let i = 0; i < BLOSSOM_TOTAL; i++) {
      const bl = blossomItems[i];
      dummyObj.position.copy(bl.pos);
      dummyObj.rotation.set(0, 0, 0);
      dummyObj.scale.setScalar(Math.max(0.001, bl.popScale));
      dummyObj.updateMatrix();
      blossomInstancedMesh.setMatrixAt(i, dummyObj.matrix);
      blossomInstancedMesh.setColorAt(i, bl.color);
    }
    blossomInstancedMesh.instanceMatrix.needsUpdate = true;
    if (blossomInstancedMesh.instanceColor) blossomInstancedMesh.instanceColor.needsUpdate = true;
  }

  function syncPictorialHUD() {
    const s1 = document.getElementById('stage-ind-1');
    const s2 = document.getElementById('stage-ind-2');
    const s3 = document.getElementById('stage-ind-3');
    const btnReset = document.getElementById('btn-reset');
    if (!s1 || !s2 || !s3) return;

    s1.className = 'stage-icon' + (gameState.stage === 1 ? ' active' : ' done');
    s2.className = 'stage-icon' + (gameState.stage === 2 ? ' active' : gameState.stage > 2 ? ' done' : '');
    s3.className = 'stage-icon' + (
      gameState.goalAchieved ? ' done' : gameState.stage === 3 ? ' active' : ''
    );

    const gemPalette = {
      WARM: 'radial-gradient(circle at 32% 32%, #ffe08a, #e84b2c)',
      COOL: 'radial-gradient(circle at 32% 32%, #a6e3ff, #2864e6)',
      VERDANT: 'radial-gradient(circle at 32% 32%, #b8f79e, #24a85b)'
    };
    const gemGlow = {
      WARM: '0 0 12px rgba(240, 108, 52, 0.85)',
      COOL: '0 0 12px rgba(56, 128, 245, 0.85)',
      VERDANT: '0 0 12px rgba(48, 192, 104, 0.85)'
    };

    for (let i = 0; i < 3; i++) {
      const el = document.getElementById('gem-slot-' + i);
      if (!el) continue;
      const dom = gameState.domainUnlockOrder[i];
      if (dom) {
        el.className = 'gem-dot filled';
        el.style.background = gemPalette[dom];
        el.style.boxShadow = gemGlow[dom];
      } else {
        el.className = 'gem-dot';
        el.style.background = '';
        el.style.boxShadow = '';
      }
    }

    if (btnReset) {
      if (gameState.terminalState === TERM_OVERLOAD) {
        btnReset.classList.add('pulse-reset');
      } else {
        btnReset.classList.remove('pulse-reset');
      }
    }
  }

  // --------------------------------------------------------------------------
  // Unobstructed True 3D PerspectiveCamera Flight & Dynamic Orbit / Parallax
  // --------------------------------------------------------------------------
  function updateCameraStageAnchor(snap) {
    let basePos, baseLook;
    if (gameState.terminalState === TERM_SOLAR ||
        gameState.terminalState === TERM_STARLIGHT ||
        gameState.terminalState === TERM_FLORA) {
      // Inside courtyard (Z = -5.15 < -4.65 archway), clear panoramic view of Mosaic + Wings!
      basePos = new THREE.Vector3(0.0, 2.95, -5.15);
      baseLook = new THREE.Vector3(0.0, 2.25, -11.4);
    } else if (gameState.stage === STAGE_1_NOOK) {
      // Close-up on Left Nook Bookshelf, Reading Mat, and Stool
      basePos = new THREE.Vector3(-2.35, 1.82, -0.35);
      baseLook = new THREE.Vector3(-2.85, 1.15, -3.45);
    } else if (gameState.stage === STAGE_2_HALL) {
      // Wide unobstructed view across the entire Library Hall toward Arched Courtyard Doors
      basePos = new THREE.Vector3(0.0, 3.45, 2.85);
      baseLook = new THREE.Vector3(0.0, 1.18, -2.25);
    } else {
      // Flown through open Arched Doors into sunlit Courtyard overlooking Mosaic & Wings
      basePos = new THREE.Vector3(0.0, 3.75, -5.05);
      baseLook = new THREE.Vector3(0.0, 1.35, -9.65);
    }

    const offset = basePos.clone().sub(baseLook);
    const radius = Math.max(2.2, offset.length() + camState.zoomOffset);
    let theta = Math.atan2(offset.x, offset.z) + camState.azimuthOffset + camState.parallaxX * 0.26;
    let phi = Math.acos(CM.clamp(offset.y / offset.length(), -0.95, 0.95)) + camState.elevationOffset - camState.parallaxY * 0.16;
    phi = CM.clamp(phi, 0.28, 1.40);

    camState.targetLook.copy(baseLook);
    camState.targetLook.x += camState.parallaxX * 0.42;
    camState.targetLook.y += camState.parallaxY * 0.22;

    camState.targetPos.set(
      camState.targetLook.x + radius * Math.sin(phi) * Math.sin(theta),
      Math.max(0.55, camState.targetLook.y + radius * Math.cos(phi)),
      camState.targetLook.z + radius * Math.sin(phi) * Math.cos(theta)
    );

    // Keep courtyard camera past the partition wall (Z < -4.95) so orbit never clips the lintel
    if (gameState.stage === STAGE_3_COURTYARD) {
      camState.targetPos.z = Math.min(-4.98, camState.targetPos.z);
    }

    if (snap) {
      camState.currentPos.copy(camState.targetPos);
      camState.currentLook.copy(camState.targetLook);
      camera.position.copy(camState.currentPos);
      camera.lookAt(camState.currentLook);
    }
  }

  // --------------------------------------------------------------------------
  // Multi-Step Cross-Entity State Propagation
  // --------------------------------------------------------------------------
  function recordDomainCleaning(domain, massDelta) {
    if (!domain || domain === 'NEUTRAL' || domain === 'MOSAIC_SECTORS' || massDelta <= 0) return;
    gameState.domainCleanedMass[domain] = (gameState.domainCleanedMass[domain] || 0) + massDelta;

    if (gameState.domainCleanedMass[domain] >= 0.08 &&
        gameState.domainUnlockOrder.indexOf(domain) === -1) {
      gameState.domainUnlockOrder.push(domain);
      if (!gameState.leadColorDomain) {
        gameState.leadColorDomain = domain;
      }
      syncPictorialHUD();
    }
  }

  function evaluateCrossEntityPropagation() {
    if (gameState.terminalState !== TERM_NONE) return;

    if (gameState.overloadPressure >= 1.0) {
      triggerOverloadBurstFailure();
      return;
    }

    let totalSurfaceClean = 0;
    weatheringSurfaces.forEach((ws) => { totalSurfaceClean += ws.cleanRatio; });
    gameState.restoredColorArea = totalSurfaceClean;

    if (gameState.stage === STAGE_1_NOOK) {
      const s1Surfaces = weatheringSurfaces.filter((w) => w.stage === STAGE_1_NOOK);
      const s1SurfAvg = s1Surfaces.reduce((acc, w) => acc + w.cleanRatio, 0) / s1Surfaces.length;
      const s1Books = bookItems.slice(0, 24);
      const s1BookAvg = s1Books.reduce((acc, b) => acc + (1 - b.dirt / b.initialDirt), 0) / s1Books.length;
      const stage1Score = s1SurfAvg * 0.62 + s1BookAvg * 0.38;

      if (stage1Score >= STAGE_CLEAN_THRESHOLD) {
        gameState.stage = STAGE_2_HALL;
        gameState.activeTool = 'BRUSH';
        camState.azimuthOffset = 0;
        camState.elevationOffset = 0;
        sound.playStageUnlock();
        syncPictorialHUD();
      }
    } else if (gameState.stage === STAGE_2_HALL) {
      const s2Surfaces = weatheringSurfaces.filter((w) => w.stage === STAGE_2_HALL);
      const s2SurfAvg = s2Surfaces.reduce((acc, w) => acc + w.cleanRatio, 0) / s2Surfaces.length;
      const s2Books = bookItems.slice(24);
      const s2BookAvg = s2Books.reduce((acc, b) => acc + (1 - b.dirt / b.initialDirt), 0) / s2Books.length;
      const stage2Score = s2SurfAvg * 0.64 + s2BookAvg * 0.36;

      lampGlowLights.forEach((l) => { l.intensity = stage2Score * 1.45; });

      if (stage2Score >= STAGE_CLEAN_THRESHOLD) {
        gameState.stage = STAGE_3_COURTYARD;
        gameState.activeTool = 'HOSE';
        brushToolGroup.visible = false;
        camState.azimuthOffset = 0;
        camState.elevationOffset = 0;
        sound.playStageUnlock();
        syncPictorialHUD();
      }
    } else if (gameState.stage === STAGE_3_COURTYARD) {
      const wsMosaic = weatheringSurfaces.find((w) => w.id === 'courtyard_mosaic');
      const wsPlanters = weatheringSurfaces.find((w) => w.id === 'courtyard_planters');
      const mosaicScore = wsMosaic ? wsMosaic.cleanRatio : 0;
      const planterScore = wsPlanters ? wsPlanters.cleanRatio : 0;
      const stage3Score = mosaicScore * 0.78 + planterScore * 0.22;

      gameState.wingGlowIntensity = 0.08 + stage3Score * 0.55;
      if (gameState.leadColorDomain) {
        const previewMode =
          gameState.leadColorDomain === 'WARM' ? 'SOLAR' :
          gameState.leadColorDomain === 'COOL' ? 'STARLIGHT' : 'FLORA';
        applyStainedGlassMode(previewMode, gameState.wingGlowIntensity);
      }

      blossomItems.forEach((bl) => {
        if (!bl.isFinaleBonus) {
          bl.popScale = 0.35 + stage3Score * 0.75;
        }
      });
      syncBlossomInstances();

      if (stage3Score >= STAGE_CLEAN_THRESHOLD) {
        let lead = gameState.leadColorDomain;
        if (!lead) {
          const m = gameState.domainCleanedMass;
          if (m.WARM >= m.COOL && m.WARM >= m.VERDANT) lead = 'WARM';
          else if (m.COOL >= m.WARM && m.COOL >= m.VERDANT) lead = 'COOL';
          else lead = 'VERDANT';
          gameState.leadColorDomain = lead;
        }
        triggerWingSuccessFinale(lead);
      }
    }
  }

  function triggerWingSuccessFinale(leadDomain) {
    gameState.goalAchieved = true;
    brushToolGroup.visible = false;
    hoseToolGroup.visible = false;

    if (leadDomain === 'WARM') {
      gameState.terminalState = TERM_SOLAR;
      applyStainedGlassMode('SOLAR', 1.25);
      solarCrestGroup.visible = true;
      starlightPrismGroup.visible = false;
      floraBlossomGroup.visible = false;
      sound.playWingFinale('SOLAR');
    } else if (leadDomain === 'COOL') {
      gameState.terminalState = TERM_STARLIGHT;
      applyStainedGlassMode('STARLIGHT', 1.25);
      solarCrestGroup.visible = false;
      starlightPrismGroup.visible = true;
      floraBlossomGroup.visible = false;
      sound.playWingFinale('STARLIGHT');
    } else {
      gameState.terminalState = TERM_FLORA;
      applyStainedGlassMode('FLORA', 1.25);
      solarCrestGroup.visible = false;
      starlightPrismGroup.visible = false;
      floraBlossomGroup.visible = true;
      blossomItems.forEach((bl) => { bl.popScale = 1.25; });
      syncBlossomInstances();
      sound.playWingFinale('FLORA');
    }

    ['WARM', 'COOL', 'VERDANT'].forEach((d) => {
      if (gameState.domainUnlockOrder.indexOf(d) === -1) {
        gameState.domainUnlockOrder.push(d);
      }
    });

    camState.azimuthOffset = 0;
    camState.elevationOffset = 0;
    updateCameraStageAnchor(false);
    syncPictorialHUD();
  }

  function triggerOverloadBurstFailure() {
    gameState.terminalState = TERM_OVERLOAD;
    gameState.goalAchieved = false;
    gameState.toolsLocked = true;
    gameState.shuttersClosed = true;
    brushToolGroup.visible = false;
    hoseToolGroup.visible = false;

    const centerZ = gameState.stage === STAGE_3_COURTYARD ? COURTYARD_Z : -1.65;
    overloadCloudGroup.position.set(0, 0, centerZ);
    overloadCloudGroup.visible = true;
    overloadCloudGroup.children.forEach((puff, i) => {
      const ang = (i / 12) * Math.PI * 2;
      const rad = 0.75 + (i % 3) * 0.85;
      puff.position.set(Math.cos(ang) * rad, 0.38, Math.sin(ang) * rad);
      puff.userData.velY = 2.8 + (i % 4) * 0.65;
    });

    weatheringSurfaces.forEach((ws) => {
      if (ws.stage <= gameState.stage) {
        ws.splatterOverloadDirt(0.52);
      }
    });

    applyStainedGlassMode('DORMANT', 0.02);
    sound.playOverloadBurst();
    syncPictorialHUD();
  }

  // --------------------------------------------------------------------------
  // Forgiving 3D Brush & Hose Scrub Pipeline
  // --------------------------------------------------------------------------
  function applyScrubAtWorldAndIntersection(hitPoint, primaryHit, speedNorm, isTap) {
    if (gameState.toolsLocked || gameState.terminalState !== TERM_NONE) return;

    const isHose = gameState.activeTool === 'HOSE';
    const uvRadius = isHose ? 0.165 : 0.155;
    const strength = (isTap ? 0.62 : 0.46) * (isHose ? 1.15 : 1.0);
    let totalRemovedMass = 0;

    // 1. Check Overload Valve / Swollen Dustpan Pile disturbance input
    if (gameState.stage === STAGE_3_COURTYARD) {
      const distToValve = Math.hypot(hitPoint.x - 0, hitPoint.z - COURTYARD_Z);
      if (distToValve < 0.62 && !isTap) {
        gameState.overloadPressure += 0.055;
        sound.playOverloadWobble(gameState.overloadPressure);
        spawnParticles(new THREE.Vector3(0, 0.25, COURTYARD_Z), 4, true);
        evaluateCrossEntityPropagation();
        return;
      }
    } else {
      const mainMound = dustMounds[0];
      const distToMound = Math.hypot(hitPoint.x - mainMound.spot.x, hitPoint.z - mainMound.spot.z);
      if (distToMound < 0.58 && mainMound.mass >= 0.35 && !isTap) {
        gameState.overloadPressure += 0.055;
        mainMound.boingPhase = 1.0;
        sound.playOverloadWobble(gameState.overloadPressure);
        spawnParticles(new THREE.Vector3(mainMound.spot.x, 0.35, mainMound.spot.z), 4, false);
        evaluateCrossEntityPropagation();
        return;
      }
    }

    gameState.overloadPressure = Math.max(0, gameState.overloadPressure - 0.015);

    // 2. Direct UV hit on intersected WeatheringSurface
    if (primaryHit && primaryHit.uv && primaryHit.object.userData.weathering) {
      const ws = primaryHit.object.userData.weathering;
      if (ws.stage <= gameState.stage) {
        const res = ws.scrubAtUV(primaryHit.uv.x, primaryHit.uv.y, uvRadius, strength, gameState.activeTool);
        totalRemovedMass += res.removedNormalized;

        if (ws.trackMosaicSectors) {
          recordDomainCleaning('WARM', res.sectorRemoved.WARM / 1800);
          recordDomainCleaning('COOL', res.sectorRemoved.COOL / 1800);
          recordDomainCleaning('VERDANT', res.sectorRemoved.VERDANT / 1800);
        } else {
          let dom = ws.colorDomain;
          if (dom === 'NEUTRAL' && gameState.stage === STAGE_1_NOOK) {
            dom = hitPoint.x < -3.50 ? 'WARM' : hitPoint.x > -2.95 ? 'COOL' : 'VERDANT';
          }
          recordDomainCleaning(dom, res.removedNormalized * 1.6);
        }

        if (res.removedRaw > 0.15) {
          sound.playColorSparkle(ws.colorDomain === 'MOSAIC_SECTORS' ? (gameState.leadColorDomain || 'WARM') : ws.colorDomain, ws.cleanRatio);
        }
      }
    }

    // 3. Forgiving 3D Neighborhood Splash on Books & Nearby Stage Surfaces
    const bookSplashRadius = gameState.stage === STAGE_1_NOOK ? 0.72 : 1.05;
    let anyBookChanged = false;
    for (let i = 0; i < BOOK_COUNT; i++) {
      const b = bookItems[i];
      if (b.stage > gameState.stage || b.dirt <= 0.001) continue;
      const dist = b.basePos.distanceTo(hitPoint);
      if (dist < bookSplashRadius) {
        const falloff = 1.0 - dist / bookSplashRadius;
        const delta = Math.min(b.dirt, strength * 0.75 * falloff);
        b.dirt -= delta;
        totalRemovedMass += delta * 0.04;
        recordDomainCleaning(b.domain, delta * 0.09);
        anyBookChanged = true;

        if (!b.awakened && b.dirt < 0.25) {
          b.awakened = true;
          b.hopVel = 1.65;
          sound.playColorSparkle(b.domain, 0.85);
        }
      }
    }
    if (anyBookChanged) syncBookInstances();

    weatheringSurfaces.forEach((ws) => {
      if (ws.stage !== gameState.stage) return;
      if (primaryHit && primaryHit.object.userData.weathering === ws) return;
      meshToWeathering.forEach((mappedWs, mesh) => {
        if (mappedWs !== ws) return;
        mesh.getWorldPosition(tempVec3);
        const d = tempVec3.distanceTo(hitPoint);
        if (d < 1.15 && ws.cleanRatio < 0.98) {
          const uGuess = CM.clamp(0.5 + (hitPoint.x - tempVec3.x) * 0.35, 0.1, 0.9);
          const vGuess = CM.clamp(0.5 + (hitPoint.y - tempVec3.y) * 0.35, 0.1, 0.9);
          const r2 = ws.scrubAtUV(uGuess, vGuess, uvRadius * 0.72, strength * 0.48, gameState.activeTool);
          totalRemovedMass += r2.removedNormalized;
          recordDomainCleaning(ws.colorDomain, r2.removedNormalized * 1.6);
        }
      });
    });

    // 4. Physical Accumulations Update
    if (totalRemovedMass > 0) {
      if (!isHose) {
        gameState.totalDustCollected += totalRemovedMass;
        const activeMounds = gameState.stage === STAGE_1_NOOK ? [dustMounds[0]] : dustMounds;
        activeMounds.forEach((m, idx) => {
          const share = idx === 0 ? 1.55 : 0.95;
          m.mass = CM.clamp(m.mass + totalRemovedMass * share, 0, 1.0);
          const targetS = 0.10 + m.mass * (m.maxScale - 0.10);
          m.group.scale.setScalar(targetS);
        });
        sound.playBrushSwish(speedNorm);
        spawnParticles(hitPoint, 3, false);
      } else {
        gameState.totalWaterPuddled += totalRemovedMass * 1.4;
        waterPuddles.forEach((wp) => {
          const distP = Math.hypot(hitPoint.x - wp.mesh.position.x, hitPoint.z - wp.mesh.position.z);
          const boost = distP < 2.8 ? 1.6 : 0.7;
          wp.fill = CM.clamp(wp.fill + totalRemovedMass * boost * 1.35, 0, 1.0);
          const s = 0.04 + wp.fill * 1.18;
          wp.mesh.scale.set(s, 1, s * 0.86);
        });
        sound.playWaterSplash(speedNorm);
        spawnParticles(hitPoint, 4, true);
      }
    } else {
      if (isHose) {
        sound.playWaterSplash(speedNorm);
        spawnParticles(hitPoint, 2, true);
      } else {
        sound.playBrushSwish(speedNorm);
      }
    }

    evaluateCrossEntityPropagation();
  }

  function updateTool3DPose(worldPoint, normalVec, vx, vy) {
    if (gameState.toolsLocked || gameState.terminalState !== TERM_NONE) return;
    if (gameState.activeTool === 'BRUSH') {
      brushToolGroup.visible = true;
      hoseToolGroup.visible = false;
      brushToolGroup.position.copy(worldPoint);
      if (normalVec) {
        const up = new THREE.Vector3(0, 1, 0);
        const q = new THREE.Quaternion().setFromUnitVectors(up, normalVec.clone().normalize());
        brushToolGroup.quaternion.slerp(q, 0.45);
      }
      brushBristleMesh.rotation.z = CM.clamp(-vx * 0.025, -0.35, 0.35);
      brushBristleMesh.rotation.x = CM.clamp(vy * 0.025, -0.35, 0.35);
    } else {
      brushToolGroup.visible = false;
      hoseToolGroup.visible = true;
      const nozzlePos = worldPoint.clone().add(new THREE.Vector3(0.45, 0.95, 1.05));
      hoseToolGroup.position.lerp(nozzlePos, 0.45);
      hoseToolGroup.lookAt(worldPoint);
    }
  }

  function getInteractiveMeshes() {
    const list = [];
    meshToWeathering.forEach((ws, mesh) => {
      if (ws.stage <= gameState.stage) list.push(mesh);
    });
    dustMounds.forEach((m) => {
      list.push(m.core);
      m.puffs.forEach((p) => list.push(p));
    });
    if (overloadValveDome) list.push(overloadValveDome);
    if (solarCrestGroup.visible) solarCrestGroup.traverse((c) => { if (c.isMesh) list.push(c); });
    if (starlightPrismGroup.visible) starlightPrismGroup.traverse((c) => { if (c.isMesh) list.push(c); });
    if (floraBlossomGroup.visible) floraBlossomGroup.traverse((c) => { if (c.isMesh) list.push(c); });
    if (overloadCloudGroup.visible) overloadCloudGroup.traverse((c) => { if (c.isMesh) list.push(c); });
    stainedGlassGroup.traverse((c) => { if (c.isMesh) list.push(c); });
    return list;
  }

  function wireInputAndControls() {
    const canvas = document.getElementById('game-canvas');

    function setNdcFromEvent(e) {
      const rect = canvas.getBoundingClientRect();
      pointer.ndc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointer.ndc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    }

    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sound.unlock();
      gameState.idleSeconds = 0;
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);

      pointer.isDown = true;
      pointer.downClientX = pointer.prevClientX = e.clientX;
      pointer.downClientY = pointer.prevClientY = e.clientY;
      pointer.dragDistance = 0;
      setNdcFromEvent(e);

      raycaster.setFromCamera(pointer.ndc, camera);
      const hits = raycaster.intersectObjects(getInteractiveMeshes(), false);

      if (hits.length > 0) {
        const top = hits[0];
        if (handleSpecialObjectTapOrStart(top.object, top.point)) {
          pointer.mode = 'SPECIAL';
          return;
        }
        if (!gameState.toolsLocked && gameState.terminalState === TERM_NONE) {
          pointer.mode = 'WASH';
          pointer.lastWorldHit.copy(top.point);
          const worldNormal = top.face
            ? top.face.normal.clone().transformDirection(top.object.matrixWorld)
            : new THREE.Vector3(0, 1, 0);
          updateTool3DPose(top.point, worldNormal, 0, 0);
          applyScrubAtWorldAndIntersection(top.point, top, 0.4, true);
          return;
        }
      }

      pointer.mode = 'ORBIT';
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!pointer.isDown) return;
      e.preventDefault();
      gameState.idleSeconds = 0;

      const dx = e.clientX - pointer.prevClientX;
      const dy = e.clientY - pointer.prevClientY;
      pointer.prevClientX = e.clientX;
      pointer.prevClientY = e.clientY;
      pointer.dragDistance += Math.hypot(dx, dy);
      setNdcFromEvent(e);

      camState.parallaxX = pointer.ndc.x * 0.55;
      camState.parallaxY = pointer.ndc.y * 0.42;

      if (pointer.mode === 'ORBIT') {
        camState.azimuthOffset = CM.clamp(camState.azimuthOffset - dx * 0.0065, -0.95, 0.95);
        camState.elevationOffset = CM.clamp(camState.elevationOffset - dy * 0.0055, -0.45, 0.45);
        return;
      }

      if (pointer.mode === 'SPECIAL') {
        if (gameState.terminalState === TERM_STARLIGHT) {
          gameState.finaleSpinAngle += dx * 0.025;
        } else if (gameState.terminalState === TERM_SOLAR) {
          gameState.finaleSpinAngle += dx * 0.018;
        }
        return;
      }

      if (pointer.mode === 'WASH' && !gameState.toolsLocked && gameState.terminalState === TERM_NONE) {
        raycaster.setFromCamera(pointer.ndc, camera);
        const washTargets = [];
        meshToWeathering.forEach((ws, m) => { if (ws.stage <= gameState.stage) washTargets.push(m); });
        if (overloadValveDome && gameState.stage === STAGE_3_COURTYARD) washTargets.push(overloadValveDome);
        dustMounds.forEach((m) => washTargets.push(m.core));

        const hits = raycaster.intersectObjects(washTargets, false);
        const speedNorm = CM.clamp(Math.hypot(dx, dy) / 28, 0.1, 1.0);

        if (hits.length > 0) {
          const h = hits[0];
          pointer.lastWorldHit.copy(h.point);
          const worldNormal = h.face
            ? h.face.normal.clone().transformDirection(h.object.matrixWorld)
            : new THREE.Vector3(0, 1, 0);
          updateTool3DPose(h.point, worldNormal, dx, dy);
          applyScrubAtWorldAndIntersection(h.point, h, speedNorm, false);
        } else {
          const fallbackPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -pointer.lastWorldHit.z);
          const projPt = new THREE.Vector3();
          if (raycaster.ray.intersectPlane(fallbackPlane, projPt)) {
            updateTool3DPose(projPt, new THREE.Vector3(0, 1, 0), dx, dy);
            applyScrubAtWorldAndIntersection(projPt, null, speedNorm, false);
          }
        }
      }
    });

    const endPointer = () => {
      pointer.isDown = false;
      pointer.mode = 'NONE';
      brushToolGroup.visible = false;
      hoseToolGroup.visible = false;
      camState.parallaxX *= 0.35;
      camState.parallaxY *= 0.35;
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);

    const btnCamera = document.getElementById('btn-camera');
    if (btnCamera) {
      btnCamera.addEventListener('click', () => {
        sound.unlock();
        const presets = [
          { az: 0.0, el: 0.0, zm: 0.0 },
          { az: -0.46, el: -0.14, zm: -0.45 },
          { az: 0.46, el: -0.12, zm: -0.35 },
          { az: 0.0, el: -0.26, zm: 0.65 }
        ];
        camState.presetIndex = (camState.presetIndex + 1) % presets.length;
        const p = presets[camState.presetIndex];
        camState.azimuthOffset = p.az;
        camState.elevationOffset = p.el;
        camState.zoomOffset = p.zm;
        sound.playColorSparkle('COOL', 0.6);
      });
    }

    const btnSound = document.getElementById('btn-sound');
    if (btnSound) {
      btnSound.addEventListener('click', () => {
        sound.unlock();
        const muted = sound.toggleMute();
        btnSound.classList.toggle('muted', muted);
        const onIcon = document.getElementById('icon-sound-on');
        const offIcon = document.getElementById('icon-sound-off');
        if (onIcon && offIcon) {
          onIcon.style.display = muted ? 'none' : 'block';
          offIcon.style.display = muted ? 'block' : 'none';
        }
      });
    }

    const btnReset = document.getElementById('btn-reset');
    if (btnReset) {
      btnReset.addEventListener('click', () => {
        sound.unlock();
        resetGame();
        sound.playStageUnlock();
      });
    }
  }

  function handleSpecialObjectTapOrStart(obj, hitPt) {
    if (obj.userData.isDustMound) {
      const m = dustMounds[obj.userData.moundIndex || 0];
      if (m && m.mass > 0.02) {
        m.boingPhase = 1.0;
        gameState.overloadPressure = Math.max(0, gameState.overloadPressure - 0.30);
        sound.playComicalBoing(1.0);
        spawnParticles(hitPt, 5, false);
        return true;
      }
    }

    if (gameState.terminalState === TERM_OVERLOAD && obj.userData.isOverloadPuff) {
      obj.userData.velY = 3.4;
      sound.playComicalBoing(1.25);
      spawnParticles(hitPt, 4, false);
      return true;
    }
    if (gameState.terminalState === TERM_SOLAR &&
        (obj.userData.isSolarInteractive || obj.userData.isWingInteractive)) {
      gameState.finaleSpinAngle += 0.55;
      sound.playWingFinale('SOLAR');
      spawnParticles(hitPt, 6, false);
      return true;
    }
    if (gameState.terminalState === TERM_STARLIGHT &&
        (obj.userData.isStarlightInteractive || obj.userData.isWingInteractive)) {
      gameState.finaleSpinAngle += 0.75;
      sound.playWingFinale('STARLIGHT');
      spawnParticles(hitPt, 6, true);
      return true;
    }
    if (gameState.terminalState === TERM_FLORA &&
        (obj.userData.isFloraInteractive || obj.userData.isWingInteractive || obj.userData.isTopiary)) {
      gameState.finaleSpinAngle += 0.65;
      sound.playWingFinale('FLORA');
      spawnParticles(hitPt, 8, false);
      return true;
    }
    return false;
  }

  // --------------------------------------------------------------------------
  // Continuous Animation Loop
  // --------------------------------------------------------------------------
  function animate() {
    animFrameId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, clock.getDelta());
    const elapsed = clock.getElapsedTime();

    updateCameraStageAnchor(false);
    camState.currentPos.lerp(camState.targetPos, 1 - Math.exp(-5.2 * dt));
    camState.currentLook.lerp(camState.targetLook, 1 - Math.exp(-6.0 * dt));
    camera.position.copy(camState.currentPos);
    camera.lookAt(camState.currentLook);

    // Doors swing outward (-Z courtyard side) when Stage 3 opens
    const targetDoorOpen = gameState.stage >= STAGE_3_COURTYARD ? 1.0 : 0.0;
    gameState.doorOpenProgress += (targetDoorOpen - gameState.doorOpenProgress) * Math.min(1, dt * 3.8);
    doorLeftPivot.rotation.y = gameState.doorOpenProgress * Math.PI * 0.56;
    doorRightPivot.rotation.y = -gameState.doorOpenProgress * Math.PI * 0.56;

    // Storm shutters slam closed ONLY in un-autocorrected STATE_OVERLOAD_BURST
    const targetShutterL = gameState.shuttersClosed ? 0.0 : Math.PI * 0.58;
    const targetShutterR = gameState.shuttersClosed ? 0.0 : -Math.PI * 0.58;
    shutterLeftPivot.rotation.y += (targetShutterL - shutterLeftPivot.rotation.y) * Math.min(1, dt * 7.5);
    shutterRightPivot.rotation.y += (targetShutterR - shutterRightPivot.rotation.y) * Math.min(1, dt * 7.5);

    if (gameState.overloadPressure > 0.05 && gameState.terminalState === TERM_NONE) {
      const wob = Math.sin(elapsed * 26.0) * gameState.overloadPressure * 0.14;
      const swell = 1.0 + gameState.overloadPressure * 0.55;
      overloadValveDome.scale.set(swell + wob, swell - wob * 0.7, swell + wob);
      if (dustMounds[0]) dustMounds[0].group.rotation.z = wob;
    } else {
      overloadValveDome.scale.lerp(new THREE.Vector3(1, 1, 1), 0.2);
      if (dustMounds[0]) dustMounds[0].group.rotation.z *= 0.85;
    }

    dustMounds.forEach((m) => {
      if (m.boingPhase > 0.005) {
        m.boingPhase = Math.max(0, m.boingPhase - dt * 2.4);
        const s = 0.06 + m.mass * (m.maxScale - 0.06);
        const osc = Math.sin(m.boingPhase * Math.PI * 5.0) * m.boingPhase * 0.28;
        m.group.scale.set(s * (1 - osc * 0.5), s * (1 + osc), s * (1 - osc * 0.5));
      }
    });

    let booksMoved = false;
    for (let i = 0; i < BOOK_COUNT; i++) {
      const b = bookItems[i];
      if (b.hopOffset > 0.0005 || Math.abs(b.hopVel) > 0.001) {
        b.hopOffset += b.hopVel * dt;
        b.hopVel -= 9.5 * dt;
        if (b.hopOffset <= 0) {
          b.hopOffset = 0;
          b.hopVel = 0;
        }
        booksMoved = true;
      }
    }
    if (booksMoved) syncBookInstances();

    if (globeSphereMesh) {
      const wsGlobe = globeSphereMesh.userData.weathering;
      const spinRate = 0.15 + (wsGlobe ? wsGlobe.cleanRatio * 0.85 : 0);
      globeSphereMesh.rotation.y += dt * spinRate;
    }

    wingFeatherMeshes.forEach((wf) => {
      const breathe = Math.sin(elapsed * 1.8 + wf.index * 0.4) * (gameState.goalAchieved ? 0.055 : 0.012);
      wf.pivot.rotation.z = wf.baseAngle + wf.side * breathe;
    });

    if (texSets.water && texSets.water.map) {
      texSets.water.map.offset.x = (elapsed * 0.04) % 1;
      texSets.water.map.offset.y = (elapsed * 0.03) % 1;
    }

    if (gameState.terminalState === TERM_SOLAR) {
      gameState.finaleSpinAngle += dt * 0.35;
      solarCrestGroup.children[0].rotation.z = gameState.finaleSpinAngle;
      for (let i = 1; i <= 8; i++) {
        const ang = ((i - 1) / 8) * Math.PI * 2 + gameState.finaleSpinAngle;
        solarCrestGroup.children[i].position.set(Math.cos(ang) * 0.65, Math.sin(ang) * 0.65, 0);
        solarCrestGroup.children[i].rotation.z = ang - Math.PI * 0.5;
      }
    } else if (gameState.terminalState === TERM_STARLIGHT) {
      gameState.finaleSpinAngle += dt * 0.65;
      starlightPrismGroup.rotation.y = gameState.finaleSpinAngle;
    } else if (gameState.terminalState === TERM_FLORA) {
      gameState.finaleSpinAngle += dt * 0.50;
      floraBlossomGroup.scale.setScalar(1.0 + Math.sin(elapsed * 2.5) * 0.04);
    } else if (gameState.terminalState === TERM_OVERLOAD) {
      overloadCloudGroup.children.forEach((puff, idx) => {
        puff.position.y += puff.userData.velY * dt;
        puff.userData.velY -= 7.8 * dt;
        if (puff.position.y <= puff.userData.baseY) {
          puff.position.y = puff.userData.baseY;
          puff.userData.velY = 1.6 + (idx % 3) * 0.45;
        }
      });
    }

    if (!pointer.isDown && gameState.terminalState === TERM_NONE) {
      gameState.idleSeconds += dt;
      if (gameState.idleSeconds > 2.0) {
        const targetWs = weatheringSurfaces.find((w) => w.stage === gameState.stage && w.cleanRatio < 0.72);
        if (targetWs) {
          let targetMesh = null;
          meshToWeathering.forEach((ws, m) => { if (ws === targetWs && !targetMesh) targetMesh = m; });
          if (targetMesh) {
            targetMesh.getWorldPosition(tempVec3);
            sparkleHintMesh.visible = true;
            sparkleHintMesh.position.set(
              tempVec3.x + Math.cos(elapsed * 3.0) * 0.45,
              tempVec3.y + 0.55 + Math.sin(elapsed * 4.0) * 0.15,
              tempVec3.z + Math.sin(elapsed * 3.0) * 0.45
            );
            sparkleHintMesh.scale.setScalar(0.85 + Math.sin(elapsed * 7.0) * 0.35);
          }
        }
      } else {
        sparkleHintMesh.visible = false;
      }
    } else {
      sparkleHintMesh.visible = false;
    }

    let partDirty = false;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = particles[i];
      if (!p.active) continue;
      partDirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        dummyObj.position.set(0, -10, 0);
        dummyObj.scale.setScalar(0.001);
      } else {
        p.pos.addScaledVector(p.vel, dt);
        p.vel.y -= 4.2 * dt;
        const fade = 1.0 - p.life / p.maxLife;
        dummyObj.position.copy(p.pos);
        dummyObj.scale.setScalar(p.scale * fade);
        particleInstancedMesh.setColorAt(i, p.color);
      }
      dummyObj.updateMatrix();
      particleInstancedMesh.setMatrixAt(i, dummyObj.matrix);
    }
    if (partDirty) {
      particleInstancedMesh.instanceMatrix.needsUpdate = true;
      if (particleInstancedMesh.instanceColor) particleInstancedMesh.instanceColor.needsUpdate = true;
    }

    renderer.render(scene, camera);
  }

  function onResize() {
    const container = document.getElementById('game-container');
    if (!container || !renderer || !camera) return;
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  // --------------------------------------------------------------------------
  // Deterministic Interactive State Verification Function
  // --------------------------------------------------------------------------
  function simulateConcreteInputRun(inputSpec) {
    resetGame();

    if (inputSpec.mode === 'CONCENTRATED_OVERLOAD') {
      dustMounds[0].mass = 0.55;
      const overloadPt = new THREE.Vector3(inputSpec.worldX, 0.2, inputSpec.worldZ);
      for (let t = 0; t < inputSpec.holdTicks; t++) {
        applyScrubAtWorldAndIntersection(overloadPt, null, 0.85, false);
        if (gameState.terminalState !== TERM_NONE) break;
      }
    } else {
      const startPt = new THREE.Vector3(inputSpec.firstWorldX, inputSpec.firstWorldY, inputSpec.firstWorldZ);
      for (let k = 0; k < 12; k++) {
        applyScrubAtWorldAndIntersection(startPt, null, 0.75, false);
      }

      const stages = [STAGE_1_NOOK, STAGE_2_HALL, STAGE_3_COURTYARD];
      stages.forEach((st) => {
        weatheringSurfaces.filter((w) => w.stage === st).forEach((ws) => {
          for (let v = 0.08; v <= 0.92; v += 0.16) {
            for (let u = 0.08; u <= 0.92; u += 0.16) {
              const r = ws.scrubAtUV(u, v, 0.21, 0.96, st === STAGE_3_COURTYARD ? 'HOSE' : 'BRUSH');
              if (ws.trackMosaicSectors) {
                recordDomainCleaning('WARM', r.sectorRemoved.WARM / 1800);
                recordDomainCleaning('COOL', r.sectorRemoved.COOL / 1800);
                recordDomainCleaning('VERDANT', r.sectorRemoved.VERDANT / 1800);
              } else {
                recordDomainCleaning(ws.colorDomain, r.removedNormalized * 1.6);
              }
            }
          }
        });
        bookItems.filter((b) => b.stage === st).forEach((b) => { b.dirt = 0.05; });
        evaluateCrossEntityPropagation();
      });
    }

    return {
      terminalState: gameState.terminalState,
      goalAchieved: gameState.goalAchieved,
      leadColorDomain: gameState.leadColorDomain,
      toolsLocked: gameState.toolsLocked,
      shuttersClosed: gameState.shuttersClosed,
      visibleFinaleStructures: {
        solarCrest: solarCrestGroup.visible,
        starlightPrisms: starlightPrismGroup.visible,
        floraBlossoms: floraBlossomGroup.visible,
        overloadClouds: overloadCloudGroup.visible
      }
    };
  }

  global.__verifyInteractiveStates = function () {
    // Concrete Input 1: Left-Warm Bookshelf Nook (-3.75, 1.25, -3.95) -> STATE_FINALE_SOLAR_WINGS
    const runWarm = simulateConcreteInputRun({
      mode: 'ORDERED_CLEAN',
      firstWorldX: -3.75,
      firstWorldY: 1.25,
      firstWorldZ: -3.95
    });

    // Concrete Input 2: Right-Cool Bookshelf Nook (-2.58, 1.45, -3.95) -> STATE_FINALE_STARLIGHT_WINGS
    const runCool = simulateConcreteInputRun({
      mode: 'ORDERED_CLEAN',
      firstWorldX: -2.58,
      firstWorldY: 1.45,
      firstWorldZ: -3.95
    });

    // Concrete Input 3: Center-Verdant Bookshelf Nook (-3.22, 1.35, -3.98) -> STATE_FINALE_FLORA_WINGS
    const runVerdant = simulateConcreteInputRun({
      mode: 'ORDERED_CLEAN',
      firstWorldX: -3.22,
      firstWorldY: 1.35,
      firstWorldZ: -3.98
    });

    // Concrete Input 4: Concentrated Scrub on Swollen Dustpan Mound (-1.45, 0.20, -1.65) x 24 ticks -> STATE_OVERLOAD_BURST
    const runOverload = simulateConcreteInputRun({
      mode: 'CONCENTRATED_OVERLOAD',
      worldX: -1.45,
      worldZ: -1.65,
      holdTicks: 24
    });

    resetGame();

    const assertionsPassed =
      runWarm.terminalState === TERM_SOLAR &&
      runWarm.goalAchieved === true &&
      runWarm.visibleFinaleStructures.solarCrest === true &&
      runCool.terminalState === TERM_STARLIGHT &&
      runCool.goalAchieved === true &&
      runCool.visibleFinaleStructures.starlightPrisms === true &&
      runVerdant.terminalState === TERM_FLORA &&
      runVerdant.goalAchieved === true &&
      runVerdant.visibleFinaleStructures.floraBlossoms === true &&
      runOverload.terminalState === TERM_OVERLOAD &&
      runOverload.goalAchieved === false &&
      runOverload.shuttersClosed === true &&
      runOverload.toolsLocked === true &&
      runOverload.visibleFinaleStructures.overloadClouds === true;

    return {
      passed: assertionsPassed,
      materialCount: materialRegistry.length,
      materials: materialRegistry,
      cases: [
        { input: 'Left-Warm Start (-3.75, 1.25, -3.95)', result: runWarm },
        { input: 'Right-Cool Start (-2.58, 1.45, -3.95)', result: runCool },
        { input: 'Center-Verdant Start (-3.22, 1.35, -3.98)', result: runVerdant },
        { input: 'Concentrated Dustpan/Valve Overload (-1.45, 0.20, -1.65) x 24 ticks', result: runOverload }
      ]
    };
  };

  window.addEventListener('load', init);
})(window);

/* ============================================================================
   【完了条件1：ウェザリング法（汚れマスク解像度と汚れ量減少計算式）】
   - 汚れマスク解像度：
     * 大面積の床・絨毯・中庭モザイク画（1024×1024 テクスチャ）：UV空間 256×256 (Float32Array 65,536 セル)
     * 家具・本棚・地球儀・石鉢（512×512 テクスチャ）：UV空間 128×128 (Float32Array 16,384 セル)
   - 初期汚れ分布のムラ D_0(u,v)：
     角・端の溜まり E(u,v) = clamp(|2u-1|^2.3 * 0.55 + |2v-1|^2.3 * 0.55, 0, 1)、素材溝・目地 C(u,v)、
     雨だれ状の縦筋 S(u,v) = (0.5 + 0.5*sin(18πu + φ1)*sin(42πu - φ2))^1.6 * (0.42 + 0.58*(1-v))、
     4オクターブFBMノイズ N(u,v) を合成し、
     D_0(u,v) = clamp(0.58 + 0.26*C(u,v) + 0.20*E(u,v) + 0.24*S(u,v) + 0.22*(N(u,v)-0.42), 0.46, 1.0) として非均一生成。
   - 汚れ量の減り方の計算方法：
     接触UV座標 (u0, v0) からの正規化距離 d2 = ((u-u0)/r)^2 + ((v-v0)/r)^2 < 1 のセルに対し、
     ブラシ毛先／水しぶき角度プロファイル P(θ) と減衰カーネル K = (1 - d2)^2 * P(θ)、
     および角・目地の残留抵抗 R_crev = 1.0 - 0.42 * C(u,v) を掛け合わせ、
     ΔD(u,v) = min(D_old(u,v), strength * K * R_crev)、D_new(u,v) = D_old(u,v) - ΔD(u,v) で減算。
     変更矩形のみ双一次補間で liveColorCanvas (map) と liveRoughCanvas (roughnessMap: ほこり部246→洗浄後本来の光沢) を即時再合成。

   ============================================================================
   【完了条件2：全マテリアル 素材名とマップ（map / bumpMap / roughnessMap）対応表】
   1.  MAT_WEATHER_HALL_FLOOR          | map: StoneBrick 1024 + DirtMask256 | bumpMap: StoneBrick 1024 | roughnessMap: StoneBrick 1024 + DirtMask256
   2.  MAT_WEATHER_NOOK_SHELF          | map: WoodGrain Oak 512 + DirtMask128 | bumpMap: WoodGrain Oak 512 | roughnessMap: WoodGrain Oak 512 + DirtMask128
   3.  MAT_WEATHER_NOOK_RUG            | map: FabricRug 512 + DirtMask128 | bumpMap: FabricRug 512 | roughnessMap: FabricRug 512 + DirtMask128
   4.  MAT_WEATHER_NOOK_STOOL          | map: WoodGrain Warm 512 + DirtMask128 | bumpMap: WoodGrain Warm 512 | roughnessMap: WoodGrain Warm 512 + DirtMask128
   5.  MAT_WEATHER_HALL_SHELF_WARM     | map: WoodGrain Warm 512 + DirtMask128 | bumpMap: WoodGrain Warm 512 | roughnessMap: WoodGrain Warm 512 + DirtMask128
   6.  MAT_WEATHER_HALL_SHELF_VERDANT  | map: WoodGrain Verdant 512 + DirtMask128 | bumpMap: WoodGrain Verdant 512 | roughnessMap: WoodGrain Verdant 512 + DirtMask128
   7.  MAT_WEATHER_HALL_SHELF_COOL     | map: WoodGrain Cool 512 + DirtMask128 | bumpMap: WoodGrain Cool 512 | roughnessMap: WoodGrain Cool 512 + DirtMask128
   8.  MAT_WEATHER_HALL_CARPET         | map: FabricRug Grand 1024 + DirtMask256 | bumpMap: FabricRug Grand 1024 | roughnessMap: FabricRug Grand 1024 + DirtMask256
   9.  MAT_WEATHER_HALL_TABLE          | map: WoodGrain Walnut 512 + DirtMask128 | bumpMap: WoodGrain Walnut 512 | roughnessMap: WoodGrain Walnut 512 + DirtMask128
   10. MAT_WEATHER_HALL_GLOBE          | map: GlobeCartography 512 + DirtMask128 | bumpMap: GlobeCartography 512 | roughnessMap: GlobeCartography 512 + DirtMask128
   11. MAT_WEATHER_COURTYARD_FLOOR     | map: StoneBrick Paving 1024 + DirtMask256 | bumpMap: StoneBrick Paving 1024 | roughnessMap: StoneBrick Paving 1024 + DirtMask256
   12. MAT_WEATHER_COURTYARD_MOSAIC    | map: MosaicTile 3-Sector 1024 + DirtMask256 | bumpMap: MosaicTile 1024 | roughnessMap: MosaicTile 1024 + DirtMask256
   13. MAT_WEATHER_COURTYARD_PLANTERS  | map: StoneBrick Urn 512 + DirtMask128 | bumpMap: StoneBrick Urn 512 | roughnessMap: StoneBrick Urn 512 + DirtMask128
   14. MAT_LIBRARY_WALL_STONE          | map: StoneBrick Wall 512 | bumpMap: StoneBrick Wall 512 | roughnessMap: StoneBrick Wall 512
   15. MAT_ANTIQUE_BRASS               | map: MetalBrass 512 | bumpMap: MetalBrass 512 | roughnessMap: MetalBrass 512
   16. MAT_ARCH_DOOR_WOOD              | map: WoodGrain Walnut 512 | bumpMap: WoodGrain Walnut 512 | roughnessMap: WoodGrain Walnut 512
   17. MAT_TOPIARY_FOLIAGE             | map: FoliageLeaf 512 | bumpMap: FoliageLeaf 512 | roughnessMap: FoliageLeaf 512
   18. MAT_PLANTER_SOIL                | map: GardenSoil 512 | bumpMap: GardenSoil 512 | roughnessMap: GardenSoil 512
   19. MAT_WATER_SURFACE               | map: WaterSurface 512 | bumpMap: WaterSurface 512 | roughnessMap: WaterSurface 512
   20. MAT_DUST_MOUND                  | map: FluffyDust 512 | bumpMap: FluffyDust 512 | roughnessMap: FluffyDust 512
   21. MAT_BOOK_INSTANCES              | map: BookCloth 512 (+instanceColor) | bumpMap: BookCloth 512 | roughnessMap: BookCloth 512
   22. MAT_COURTYARD_BLOSSOMS          | map: FoliageLeaf 512 (+instanceColor) | bumpMap: FoliageLeaf 512 | roughnessMap: FoliageLeaf 512
   23. MAT_STAINED_GLASS_WINGS         | map: StainedGlass 512 | bumpMap: StainedGlass 512 | roughnessMap: StainedGlass 512
   24. MAT_SUNBEAM_SHAFT               | map: StainedGlass Solar 512 | bumpMap: StainedGlass Solar 512 | roughnessMap: StainedGlass Solar 512
   25. MAT_BRUSH_WOOD                  | map: WoodGrain Oak 512 | bumpMap: WoodGrain Oak 512 | roughnessMap: WoodGrain Oak 512
   26. MAT_BRUSH_BRISTLE               | map: FiberWeave 512 | bumpMap: FiberWeave 512 | roughnessMap: FiberWeave 512
   27. MAT_HOSE_NOZZLE_BRASS           | map: MetalBrass 512 | bumpMap: MetalBrass 512 | roughnessMap: MetalBrass 512
   28. MAT_HOSE_RUBBER                 | map: TexturedRubber 512 | bumpMap: TexturedRubber 512 | roughnessMap: TexturedRubber 512
   29. MAT_SWEEP_PARTICLES             | map: WaterSurface 512 (+instanceColor) | bumpMap: WaterSurface 512 | roughnessMap: WaterSurface 512
   30. MAT_SKY_DOME                    | map: SkyGradient 512 (MeshBasicMaterial 背景天球)
   31. MAT_CONTACT_SHADOW_AO           | map: ContactShadowAO 512 (MeshBasicMaterial 接地放射AO影)

   ============================================================================
   【完了条件3：インタラクティブ状態遷移検証（3件以上の具体的入力値と排他的到達状態）】
   (window.__verifyInteractiveStates() で実機アサーション検証可能)
   - ケース1（暖色優先入力）
     * 具体的入力値：左側暖色書架エリア world=(-3.75, 1.25, -3.95) からドラッグ掃き開始 → 全3段階洗浄
     * 発火条件式：overloadPressure < 1.0 && stage3Score >= 0.62 && domainUnlockOrder[0] === 'WARM'
     * 到達状態ID：STATE_FINALE_SOLAR_WINGS（目標成立状態1）
     * 発生する構造変化：太陽冠クレストと6本の黄金サンビーム柱メッシュが出現、12枚の翼がSOLAR配色で発光、羽タップで太陽チャイム＆光柱回転操作が解放。
   - ケース2（寒色優先入力）
     * 具体的入力値：右側寒色スツール・書架エリア world=(-2.58, 1.45, -3.95) からドラッグ掃き開始 → 全3段階洗浄
     * 発火条件式：overloadPressure < 1.0 && stage3Score >= 0.62 && domainUnlockOrder[0] === 'COOL'
     * 到達状態ID：STATE_FINALE_STARLIGHT_WINGS（目標成立状態2）
     * 発生する構造変化：中庭水盤上空に三日月冠と8個の周回スタープリズム結晶メッシュが出現、翼がSTARLIGHT配色で発光、プリズムのドラッグ回転操作が解放。
   - ケース3（緑・多色優先入力）
     * 具体的入力値：中央緑書架エリア world=(-3.22, 1.35, -3.98) からドラッグ掃き開始 → 全3段階洗浄
     * 発火条件式：overloadPressure < 1.0 && stage3Score >= 0.62 && domainUnlockOrder[0] === 'VERDANT'
     * 到達状態ID：STATE_FINALE_FLORA_WINGS（目標成立状態3）
     * 発生する構造変化：ステンドグラス上部に蔓と花のアーチ冠が出現し中庭トピアリーに追加16輪の立体花が満開化、タップで花びら舞い演出操作が解放。
   - ケース4（過負荷破綻入力：自動補正なし）
     * 具体的入力値：膨らんだちりとりほこり山 (-1.45, 0.20, -1.65) または中庭中央排水バルブ (0, 0.12, -8.8) 上を24フレーム連続集中ドラッグこすり
     * 発火条件式：overloadPressure >= 1.0
     * 到達状態ID：STATE_OVERLOAD_BURST（自動補正を行わない目標不成立状態）
     * 発生する構造変化：大窓の木製雨戸シャッターが閉鎖固定、12個の巨大ほこり玉メッシュが噴出して跳ね回り、表面汚れマスクに泥ほこりが再付着し、ブラシ・ホース洗浄操作がロック（ほこり玉タップ弾みとリセット操作のみ実行可能）。
   ============================================================================ */
