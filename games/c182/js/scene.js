/* ============================================================================
 * js/scene.js
 * True-3D Three.js Scene, RoomEnvironment PMREM, 2048 PCFSoftShadowMap,
 * Deformable Lathe Lid, Articulated Bear & Elephant, InstancedMesh Environment,
 * Radial AO Contact Shadows, and All Mapped PBR Materials.
 * ============================================================================ */
(function (global) {
  'use strict';

  const KT = global.KumaTextures;

  // Canonical Studio RoomEnvironment for THREE.PMREMGenerator (Three.js r128 compatible)
  class RoomEnvironment extends THREE.Scene {
    constructor() {
      super();
      const geometry = new THREE.BoxGeometry();
      geometry.deleteAttribute('uv');
      const roomMaterial = new THREE.MeshStandardMaterial({
        side: THREE.BackSide,
        color: KT.oklchHex(0.78, 0.03, 75),
        roughness: 0.85,
        metalness: 0.0
      });
      const boxMaterial = new THREE.MeshStandardMaterial({
        color: KT.oklchHex(0.72, 0.04, 65),
        roughness: 0.7,
        metalness: 0.05
      });

      const mainLight = new THREE.PointLight(0xfff4dc, 9.0, 28, 2);
      mainLight.position.set(0.4, 11.5, 1.2);
      this.add(mainLight);

      const room = new THREE.Mesh(geometry, roomMaterial);
      room.position.set(-0.75, 13.2, 0.75);
      room.scale.set(31.5, 28.5, 31.5);
      this.add(room);

      const boxes = [
        [[-10.9, 2.0, 1.8], [4.5, 4.5, 4.5], -0.2],
        [[-5.6, -0.7, -0.7], [5.5, 5.5, 5.5], 0.8],
        [[6.2, 0.8, 2.1], [3.5, 7.0, 3.5], 0.4],
        [[-2.0, 1.2, -6.5], [6.0, 4.0, 3.0], 1.1]
      ];
      boxes.forEach(([pos, sc, rotY]) => {
        const b = new THREE.Mesh(geometry, boxMaterial);
        b.position.set(pos[0], pos[1], pos[2]);
        b.scale.set(sc[0], sc[1], sc[2]);
        b.rotation.y = rotY;
        this.add(b);
      });

      const makePanel = (colorHex, intensity, pos, sc, rot) => {
        const mat = new THREE.MeshBasicMaterial({
          color: colorHex
        });
        mat.color.multiplyScalar(intensity);
        const m = new THREE.Mesh(geometry, mat);
        m.position.set(pos[0], pos[1], pos[2]);
        m.scale.set(sc[0], sc[1], sc[2]);
        if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
        this.add(m);
      };

      // Warm key, cool sky fill, and golden rim panels for rich glass/brass/jam reflections
      makePanel(0xfff1d6, 3.2, [-14.5, 14.0, 8.0], [0.15, 8.0, 8.0], [0, 0, 0]);
      makePanel(0xd9eeff, 2.6, [14.5, 13.5, -4.0], [0.15, 7.5, 7.5], [0, 0, 0]);
      makePanel(0xfff8eb, 3.6, [0.0, 26.5, 2.0], [10.0, 0.15, 10.0], [0, 0, 0]);
      makePanel(0xffd7a8, 2.0, [0.0, 8.0, -14.5], [9.0, 5.0, 0.15], [0, 0, 0]);
    }
  }

  // Smooth rounded-rectangle ExtrudeGeometry helper (zero raw BoxGeometry!)
  function makeRoundedBlockGeo(w, h, d, radius, bevelSegs) {
    const r = Math.min(radius, w * 0.42, h * 0.42);
    const hw = w * 0.5 - r;
    const hh = h * 0.5 - r;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, -hh - r);
    shape.lineTo(hw, -hh - r);
    shape.absarc(hw, -hh, r, -Math.PI / 2, 0, false);
    shape.lineTo(hw + r, hh);
    shape.absarc(hw, hh, r, 0, Math.PI / 2, false);
    shape.lineTo(-hw, hh + r);
    shape.absarc(-hw, hh, r, Math.PI / 2, Math.PI, false);
    shape.lineTo(-hw - r, -hh);
    shape.absarc(-hw, -hh, r, Math.PI, Math.PI * 1.5, false);

    const bev = Math.min(r * 0.65, d * 0.28);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.01, d - bev * 2),
      bevelEnabled: true,
      bevelSegments: bevelSegs || 5,
      steps: 1,
      bevelSize: bev,
      bevelThickness: bev,
      curveSegments: 24
    });
    geo.center();
    return geo;
  }

  // Physical scale constant: 1.0 mm -> 0.048 world units (5.0 mm max = 0.240u = Bear's finger width)
  const MM_TO_WORLD = 0.048;
  const TABLE_Y = 0.0;
  const GROUND_Y = -1.65;

  class KumaScene {
    constructor(canvas) {
      this.canvas = canvas;
      this.renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        powerPreference: 'high-performance'
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      this.scene = new THREE.Scene();
      const fogColor = KT.oklchHex(0.83, 0.045, 200);
      this.scene.fog = new THREE.FogExp2(fogColor, 0.0155);

      // PMREMGenerator + RoomEnvironment for physical metal/glass/jam reflections
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      pmrem.compileEquirectangularShader();
      const roomEnv = new RoomEnvironment();
      this.envRT = pmrem.fromScene(roomEnv, 0.04);
      this.scene.environment = this.envRT.texture;
      pmrem.dispose();

      // True-3D PerspectiveCamera with dynamic user orbit & stage framing
      this.camera = new THREE.PerspectiveCamera(
        42,
        window.innerWidth / Math.max(1, window.innerHeight),
        0.1,
        160
      );
      this.camState = {
        azimuth: 0.12,
        elevation: 0.34,
        distance: 6.35,
        targetAzimuth: 0.12,
        targetElevation: 0.34,
        targetDistance: 6.35,
        lookAt: new THREE.Vector3(0, 0.88, 0),
        targetLookAt: new THREE.Vector3(0, 0.88, 0),
        shakeAmp: 0
      };

      this.materials = {};
      this._initMaterials();
      this._initLightsAndSky();
      this._initEnvironmentAndTable();
      this._initHelperGallery();
      this._initJamJarAndLid();
      this._initBear();
      this._initElephant();
      this._initActiveToolsAndDecoys();
      this._initSteamSystem();

      this.raycaster = new THREE.Raycaster();
      this.time = 0;

      window.addEventListener('resize', () => this.onResize());
      this.onResize();
    }

    _makeStdMat(name, texSet, params) {
      const cfg = Object.assign(
        {
          map: texSet.map,
          bumpMap: texSet.bumpMap,
          roughnessMap: texSet.roughnessMap,
          bumpScale: 0.025
        },
        params || {}
      );
      const mat = params && params.physical
        ? new THREE.MeshPhysicalMaterial(cfg)
        : new THREE.MeshStandardMaterial(cfg);
      this.materials[name] = mat;
      return mat;
    }

    _initMaterials() {
      // 1. Wood Plank (1024x1024) - Table & Cabin
      const woodMain = KT.createWoodPlankTextures(1024, 2, 2, 56, 0.54);
      const woodDark = KT.createWoodPlankTextures(512, 1, 2, 48, 0.38);

      // 2. Meadow Grass & Soil Ground (1024x1024)
      const meadowTex = KT.createMeadowGrassTextures(1024, 7, 7);

      // 3. Stone & Brick Cottage Wall (512x512)
      const stoneTex = KT.createStoneBrickTextures(512, 2, 2);

      // 4. Woven Cloth (512x512) - Striped Towel, Helper Mat, Mitten, Pliers Grip
      const towelTex = KT.createWovenClothTextures(512, 28, 84, 2, 2);
      const matTex = KT.createWovenClothTextures(512, 152, 86, 2, 2);
      const gripTex = KT.createWovenClothTextures(512, 22, 30, 1, 2);
      const mittenTex = KT.createWovenClothTextures(512, 350, 88, 1, 1);

      // 5. Brushed Metals (512x512) - Brass Lid, Forged Steel Pliers, Metallic Fly Shell
      const brassTex = KT.createBrushedMetalTextures(512, 0.76, 0.14, 84, true);
      const steelTex = KT.createBrushedMetalTextures(512, 0.64, 0.03, 245, false);
      const flyShellTex = KT.createBrushedMetalTextures(512, 0.56, 0.14, 196, false);

      // 6. Liquid Surfaces (512x512) - Ruby Berry Jam & Garden Water Basin
      const jamTex = KT.createLiquidSurfaceTextures(512, 'jam');
      const waterTex = KT.createLiquidSurfaceTextures(512, 'water');

      // 7. Fur, Hide, Foliage, Ceramic, Glass, Prop Surfaces (512x512)
      const bearFurTex = KT.createOrganicSurfaceTextures(512, { L: 0.52, C: 0.125, h: 55, kind: 'fur' });
      const bearCreamTex = KT.createOrganicSurfaceTextures(512, { L: 0.84, C: 0.055, h: 78, kind: 'fur' });
      const obsidianTex = KT.createOrganicSurfaceTextures(512, { L: 0.20, C: 0.02, h: 250, kind: 'ceramic' });
      const elephantTex = KT.createOrganicSurfaceTextures(512, { L: 0.60, C: 0.055, h: 242, kind: 'hide' });
      const elephantPinkTex = KT.createOrganicSurfaceTextures(512, { L: 0.76, C: 0.085, h: 18, kind: 'hide' });
      const ivoryTex = KT.createOrganicSurfaceTextures(512, { L: 0.91, C: 0.03, h: 86, kind: 'ceramic' });
      const glassTex = KT.createOrganicSurfaceTextures(512, { L: 0.92, C: 0.02, h: 210, kind: 'glass' });
      const foliageTex = KT.createOrganicSurfaceTextures(512, { L: 0.48, C: 0.14, h: 142, kind: 'foliage' });
      const butterTex = KT.createOrganicSurfaceTextures(512, { L: 0.86, C: 0.14, h: 92, kind: 'ceramic' });
      const plungerTex = KT.createOrganicSurfaceTextures(512, { L: 0.52, C: 0.19, h: 25, kind: 'ceramic' });
      const chickTex = KT.createOrganicSurfaceTextures(512, { L: 0.85, C: 0.16, h: 88, kind: 'fur' });
      const frogTex = KT.createOrganicSurfaceTextures(512, { L: 0.62, C: 0.16, h: 138, kind: 'hide' });
      const steamTex = KT.createOrganicSurfaceTextures(512, { L: 0.95, C: 0.02, h: 35, kind: 'steam' });

      // 8. Wordless Strawberry Emblem Paper Label (512x512)
      const labelTex = KT.createStrawberryLabelTextures(512);

      // Register ALL PBR Materials with map + bumpMap + roughnessMap
      this._makeStdMat('tableWoodMat', woodMain, { roughness: 0.52, metalness: 0.02, bumpScale: 0.03 });
      this._makeStdMat('treeBarkMat', woodDark, { roughness: 0.84, metalness: 0.0, bumpScale: 0.045 });
      this._makeStdMat('meadowGroundMat', meadowTex, { roughness: 0.90, metalness: 0.0, bumpScale: 0.04 });
      this._makeStdMat('stoneWallMat', stoneTex, { roughness: 0.84, metalness: 0.02, bumpScale: 0.05 });
      this._makeStdMat('towelClothMat', towelTex, { roughness: 0.86, metalness: 0.0, bumpScale: 0.035, side: THREE.DoubleSide });
      this._makeStdMat('helperMatClothMat', matTex, { roughness: 0.88, metalness: 0.0, bumpScale: 0.03 });
      this._makeStdMat('pliersGripMat', gripTex, { roughness: 0.68, metalness: 0.05, bumpScale: 0.02 });
      this._makeStdMat('mittenClothMat', mittenTex, { roughness: 0.86, metalness: 0.0, bumpScale: 0.035 });

      this._makeStdMat('lidBrassMat', brassTex, {
        roughness: 0.24,
        metalness: 0.86,
        bumpScale: 0.022,
        envMapIntensity: 1.45
      });
      this._makeStdMat('pliersSteelMat', steelTex, {
        roughness: 0.28,
        metalness: 0.90,
        bumpScale: 0.018,
        envMapIntensity: 1.4
      });
      this._makeStdMat('flyBodyMat', flyShellTex, {
        roughness: 0.24,
        metalness: 0.72,
        bumpScale: 0.015,
        envMapIntensity: 1.5
      });

      this._makeStdMat('jarGlassMat', glassTex, {
        physical: true,
        roughness: 0.08,
        metalness: 0.04,
        bumpScale: 0.006,
        transparent: true,
        opacity: 0.38,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.65,
        depthWrite: false
      });
      this._makeStdMat('flyWingMat', glassTex, {
        roughness: 0.14,
        metalness: 0.10,
        bumpScale: 0.005,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide
      });

      this._makeStdMat('berryJamMat', jamTex, {
        physical: true,
        roughness: 0.14,
        metalness: 0.04,
        bumpScale: 0.018,
        clearcoat: 0.9,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.35
      });
      this._makeStdMat('gardenWaterMat', waterTex, {
        physical: true,
        roughness: 0.10,
        metalness: 0.08,
        bumpScale: 0.02,
        transparent: true,
        opacity: 0.86,
        clearcoat: 1.0,
        envMapIntensity: 1.55
      });

      this._makeStdMat('jarLabelMat', labelTex, { roughness: 0.68, metalness: 0.0, bumpScale: 0.015 });
      this._makeStdMat('bearFurMat', bearFurTex, { roughness: 0.78, metalness: 0.0, bumpScale: 0.032 });
      this._makeStdMat('bearMuzzleMat', bearCreamTex, { roughness: 0.76, metalness: 0.0, bumpScale: 0.022 });
      this._makeStdMat('darkFeatureMat', obsidianTex, { roughness: 0.16, metalness: 0.12, bumpScale: 0.008 });
      this._makeStdMat('elephantSkinMat', elephantTex, { roughness: 0.74, metalness: 0.02, bumpScale: 0.035 });
      this._makeStdMat('elephantInnerEarMat', elephantPinkTex, { roughness: 0.76, metalness: 0.0, bumpScale: 0.02 });
      this._makeStdMat('ivoryTuskMat', ivoryTex, { roughness: 0.28, metalness: 0.04, bumpScale: 0.012 });
      this._makeStdMat('foliageMat', foliageTex, { roughness: 0.76, metalness: 0.0, bumpScale: 0.035 });

      this._makeStdMat('butterPropMat', butterTex, { roughness: 0.24, metalness: 0.02, bumpScale: 0.015 });
      this._makeStdMat('plungerRubberMat', plungerTex, { roughness: 0.46, metalness: 0.04, bumpScale: 0.02 });
      this._makeStdMat('chickFeatherMat', chickTex, { roughness: 0.74, metalness: 0.0, bumpScale: 0.025 });
      this._makeStdMat('frogSkinMat', frogTex, { roughness: 0.42, metalness: 0.04, bumpScale: 0.022 });
      this._makeStdMat('steamPuffMat', steamTex, {
        roughness: 0.92,
        metalness: 0.0,
        bumpScale: 0.015,
        transparent: true,
        opacity: 0.50,
        depthWrite: false
      });

      // Utility sky dome & radial AO contact shadow materials
      this.materials.skyDomeMat = new THREE.MeshBasicMaterial({
        map: KT.createSkyGradientTexture(),
        side: THREE.BackSide,
        fog: false,
        depthWrite: false
      });
      this.materials.contactShadowMat = new THREE.MeshBasicMaterial({
        map: KT.createContactShadowTexture(),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      });
    }

    _makeContactShadow(radiusX, radiusZ, yLevel, parent) {
      const geo = new THREE.PlaneGeometry(radiusX * 2, (radiusZ || radiusX) * 2);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, this.materials.contactShadowMat.clone());
      mesh.position.y = yLevel + 0.004;
      mesh.renderOrder = 1;
      (parent || this.scene).add(mesh);
      return mesh;
    }

    _initLightsAndSky() {
      const sky = new THREE.Mesh(new THREE.SphereGeometry(96, 32, 24), this.materials.skyDomeMat);
      this.scene.add(sky);

      const hemi = new THREE.HemisphereLight(
        KT.oklchHex(0.88, 0.05, 220),
        KT.oklchHex(0.46, 0.08, 70),
        0.62
      );
      this.scene.add(hemi);

      // Main Sunlight with 2048x2048 PCFSoftShadowMap
      this.sunLight = new THREE.DirectionalLight(KT.oklchHex(0.96, 0.04, 82), 1.28);
      this.sunLight.position.set(6.5, 11.2, 6.8);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.camera.near = 1.0;
      this.sunLight.shadow.camera.far = 28.0;
      const d = 6.5;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.018;
      this.scene.add(this.sunLight);

      // Warm bounce rim light from cottage hearth side
      const rim = new THREE.DirectionalLight(KT.oklchHex(0.85, 0.09, 55), 0.42);
      rim.position.set(-6.0, 4.5, -5.0);
      this.scene.add(rim);
    }

    _initEnvironmentAndTable() {
      // Sunlit Meadow Ground (1024x1024 mapped)
      const groundGeo = new THREE.CircleGeometry(64, 48);
      groundGeo.rotateX(-Math.PI / 2);
      const ground = new THREE.Mesh(groundGeo, this.materials.meadowGroundMat);
      ground.position.y = GROUND_Y;
      ground.receiveShadow = true;
      this.scene.add(ground);

      // Rounded Thick Oak Picnic/Kitchen Table
      this.tableGroup = new THREE.Group();
      this.scene.add(this.tableGroup);

      const topGeo = makeRoundedBlockGeo(5.6, 3.3, 0.24, 0.34, 6);
      topGeo.rotateX(Math.PI / 2);
      const tableTop = new THREE.Mesh(topGeo, this.materials.tableWoodMat);
      tableTop.position.y = TABLE_Y - 0.12;
      tableTop.castShadow = true;
      tableTop.receiveShadow = true;
      this.tableGroup.add(tableTop);

      // Turned Lathe Table Legs + Ground AO Contact Shadows
      const legPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.14, 0.02),
        new THREE.Vector2(0.12, 0.45),
        new THREE.Vector2(0.18, 0.95),
        new THREE.Vector2(0.15, 1.42),
        new THREE.Vector2(0.20, 1.54),
        new THREE.Vector2(0.0, 1.54)
      ];
      const legGeo = new THREE.LatheGeometry(legPts, 28);
      const legCoords = [
        [-2.2, -1.15],
        [2.2, -1.15],
        [-2.2, 1.15],
        [2.2, 1.15]
      ];
      legCoords.forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(legGeo, this.materials.treeBarkMat);
        leg.position.set(lx, GROUND_Y, lz);
        leg.castShadow = true;
        leg.receiveShadow = true;
        this.tableGroup.add(leg);
        const ao = this._makeContactShadow(0.46, 0.46, GROUND_Y, this.tableGroup);
        ao.position.x = lx;
        ao.position.z = lz;
      });
      // Large under-table ambient AO shadow on meadow
      this._makeContactShadow(3.1, 2.0, GROUND_Y, this.tableGroup);

      // Cozy Stone Cottage Garden Wall Archway & Water Basin in Background
      const wallLeft = new THREE.Mesh(makeRoundedBlockGeo(3.2, 3.4, 0.55, 0.18, 4), this.materials.stoneWallMat);
      wallLeft.position.set(-4.6, 0.05, -4.4);
      wallLeft.rotation.y = 0.22;
      wallLeft.castShadow = true;
      wallLeft.receiveShadow = true;
      this.scene.add(wallLeft);
      const wallAO = this._makeContactShadow(1.9, 0.7, GROUND_Y);
      wallAO.position.set(-4.6, GROUND_Y + 0.005, -4.4);

      // Stone Garden Birdbath / Water Basin with reflective water surface
      const basinPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.48, 0.0),
        new THREE.Vector2(0.35, 0.28),
        new THREE.Vector2(0.26, 0.92),
        new THREE.Vector2(0.76, 1.12),
        new THREE.Vector2(0.82, 1.28),
        new THREE.Vector2(0.68, 1.30),
        new THREE.Vector2(0.62, 1.16),
        new THREE.Vector2(0.0, 1.14)
      ];
      const basin = new THREE.Mesh(new THREE.LatheGeometry(basinPts, 32), this.materials.stoneWallMat);
      basin.position.set(4.15, GROUND_Y, -3.45);
      basin.castShadow = true;
      basin.receiveShadow = true;
      this.scene.add(basin);
      const basinAO = this._makeContactShadow(0.72, 0.72, GROUND_Y);
      basinAO.position.set(4.15, GROUND_Y + 0.005, -3.45);

      this.waterDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.67, 0.65, 0.06, 32), this.materials.gardenWaterMat);
      this.waterDisc.position.set(4.15, GROUND_Y + 1.22, -3.45);
      this.scene.add(this.waterDisc);

      // Ceramic Breakfast Plate waiting on right side of table for jam!
      const platePts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.44, 0.0),
        new THREE.Vector2(0.62, 0.07),
        new THREE.Vector2(0.66, 0.11),
        new THREE.Vector2(0.58, 0.12),
        new THREE.Vector2(0.40, 0.04),
        new THREE.Vector2(0.0, 0.04)
      ];
      this.plateMesh = new THREE.Mesh(new THREE.LatheGeometry(platePts, 32), this.materials.ivoryTuskMat);
      this.plateMesh.position.set(1.52, TABLE_Y, 0.52);
      this.plateMesh.castShadow = true;
      this.plateMesh.receiveShadow = true;
      this.scene.add(this.plateMesh);
      const plateAO = this._makeContactShadow(0.72, 0.72, TABLE_Y);
      plateAO.position.set(1.52, TABLE_Y + 0.004, 0.52);

      // InstancedMesh #1: Woodland Trees (30 Trunks + 78 Stylized Round Canopies)
      const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.6, 24);
      const canopyGeo = new THREE.SphereGeometry(1.05, 24, 20);
      const treeCount = 26;
      const trunksIM = new THREE.InstancedMesh(trunkGeo, this.materials.treeBarkMat, treeCount);
      const canopyIM = new THREE.InstancedMesh(canopyGeo, this.materials.foliageMat, treeCount * 3);
      trunksIM.castShadow = true;
      canopyIM.castShadow = true;
      canopyIM.receiveShadow = true;

      const dummy = new THREE.Object3D();
      let cIdx = 0;
      for (let i = 0; i < treeCount; i++) {
        const ang = -Math.PI * 0.12 + (i / treeCount) * Math.PI * 1.24 + Math.PI * 0.88;
        const dist = 9.5 + (i % 4) * 3.8 + Math.sin(i * 2.3) * 1.8;
        const tx = Math.cos(ang) * dist;
        const tz = Math.sin(ang) * dist - 2.0;
        const sc = 0.85 + (i % 5) * 0.22;

        dummy.position.set(tx, GROUND_Y + 1.25 * sc, tz);
        dummy.scale.set(sc, sc, sc);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.updateMatrix();
        trunksIM.setMatrixAt(i, dummy.matrix);

        const ao = this._makeContactShadow(1.1 * sc, 1.1 * sc, GROUND_Y);
        ao.position.set(tx, GROUND_Y + 0.004, tz);

        const puffs = [
          [0, 2.65, 0, 1.15],
          [-0.55, 2.25, 0.35, 0.85],
          [0.58, 2.32, -0.3, 0.88]
        ];
        puffs.forEach(([ox, oy, oz, rSc]) => {
          dummy.position.set(tx + ox * sc, GROUND_Y + oy * sc, tz + oz * sc);
          dummy.scale.set(sc * rSc, sc * rSc * 0.92, sc * rSc);
          dummy.updateMatrix();
          canopyIM.setMatrixAt(cIdx++, dummy.matrix);
        });
      }
      this.scene.add(trunksIM);
      this.scene.add(canopyIM);

      // InstancedMesh #2: Garden Stone Border Cobbles & Wooden Fence Posts (28 instances)
      const cobbleGeo = new THREE.SphereGeometry(0.32, 24, 18);
      const cobbleIM = new THREE.InstancedMesh(cobbleGeo, this.materials.stoneWallMat, 28);
      cobbleIM.castShadow = true;
      cobbleIM.receiveShadow = true;
      for (let i = 0; i < 28; i++) {
        const ang = (i / 28) * Math.PI * 2;
        const rad = 6.2 + Math.sin(i * 3) * 0.35;
        dummy.position.set(Math.cos(ang) * rad, GROUND_Y + 0.08, Math.sin(ang) * rad - 0.8);
        dummy.scale.set(1.2, 0.52, 0.95);
        dummy.rotation.set(0, ang, 0);
        dummy.updateMatrix();
        cobbleIM.setMatrixAt(i, dummy.matrix);
      }
      this.scene.add(cobbleIM);

      // InstancedMesh #3: Fresh 3D Strawberries on Plate & Meadow Blossoms (36 instances)
      const berryPts = [
        new THREE.Vector2(0.0, -0.11),
        new THREE.Vector2(0.045, -0.09),
        new THREE.Vector2(0.085, -0.01),
        new THREE.Vector2(0.092, 0.06),
        new THREE.Vector2(0.055, 0.10),
        new THREE.Vector2(0.0, 0.105)
      ];
      const berryGeo = new THREE.LatheGeometry(berryPts, 24);
      const berryIM = new THREE.InstancedMesh(berryGeo, this.materials.berryJamMat, 36);
      berryIM.castShadow = true;
      for (let i = 0; i < 36; i++) {
        if (i < 6) {
          // 6 plump berries around the ceramic plate
          const a = (i / 6) * Math.PI * 2;
          dummy.position.set(1.52 + Math.cos(a) * 0.24, TABLE_Y + 0.13, 0.52 + Math.sin(a) * 0.24);
          dummy.scale.set(1.05, 1.05, 1.05);
          dummy.rotation.set(0.35, a, 0.2);
        } else {
          // Meadow red-berry wildflowers
          const a = ((i - 6) / 30) * Math.PI * 2 + 0.3;
          const r = 4.2 + ((i * 7) % 5) * 0.95;
          dummy.position.set(Math.cos(a) * r, GROUND_Y + 0.09, Math.sin(a) * r - 0.5);
          dummy.scale.set(0.9, 0.9, 0.9);
          dummy.rotation.set(0, a, 0);
        }
        dummy.updateMatrix();
        berryIM.setMatrixAt(i, dummy.matrix);
      }
      this.scene.add(berryIM);
    }

    // "がんばった物" (Hard-working Helpers & Tools) Collection Area on Left Side of Table
    _initHelperGallery() {
      this.helperGallery = new THREE.Group();
      this.helperGallery.position.set(-1.72, TABLE_Y, 0.38);
      this.scene.add(this.helperGallery);

      // Woven Cloth Helper Mat on left table corner
      const matGeo = makeRoundedBlockGeo(1.48, 1.16, 0.045, 0.18, 4);
      matGeo.rotateX(Math.PI / 2);
      const helperMatMesh = new THREE.Mesh(matGeo, this.materials.helperMatClothMat);
      helperMatMesh.position.y = 0.022;
      helperMatMesh.receiveShadow = true;
      helperMatMesh.castShadow = true;
      this.helperGallery.add(helperMatMesh);
      this._makeContactShadow(0.86, 0.70, 0, this.helperGallery);

      // 1. Folded Helper Towel (earned after Stage 1)
      this.earnedTowel = new THREE.Group();
      const rollGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.46, 28);
      rollGeo.rotateZ(Math.PI / 2);
      const rollMesh = new THREE.Mesh(rollGeo, this.materials.towelClothMat);
      rollMesh.position.y = 0.16;
      rollMesh.castShadow = true;
      this.earnedTowel.add(rollMesh);
      this.earnedTowel.position.set(-0.36, 0, 0.24);
      this.earnedTowel.visible = false;
      this.helperGallery.add(this.earnedTowel);

      // 2. Earned Pliers resting proudly on mat (earned after Stage 2/3)
      this.earnedPliers = this._buildPliersMesh();
      this.earnedPliers.scale.set(0.62, 0.62, 0.62);
      this.earnedPliers.rotation.set(Math.PI / 2, 0.35, 0);
      this.earnedPliers.position.set(0.28, 0.09, 0.24);
      this.earnedPliers.visible = false;
      this.helperGallery.add(this.earnedPliers);

      // 4. Coaster pedestal for Fly / Gentle Paw token on mat (earned on Stage 4)
      const coaster = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.05, 28), this.materials.ivoryTuskMat);
      coaster.position.set(0.0, 0.06, -0.26);
      coaster.receiveShadow = true;
      this.helperGallery.add(coaster);

      this.earnedJamHeart = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 20), this.materials.berryJamMat);
      this.earnedJamHeart.scale.set(1.2, 0.65, 1.2);
      this.earnedJamHeart.position.set(0.0, 0.11, -0.26);
      this.earnedJamHeart.visible = false;
      this.helperGallery.add(this.earnedJamHeart);
    }

    _buildPliersMesh() {
      const grp = new THREE.Group();
      const jawGeo = makeRoundedBlockGeo(0.14, 0.42, 0.11, 0.04, 4);
      const handleGeo = makeRoundedBlockGeo(0.13, 0.78, 0.12, 0.05, 4);

      const halfA = new THREE.Group();
      const jawA = new THREE.Mesh(jawGeo, this.materials.pliersSteelMat);
      jawA.position.set(-0.06, 0.20, 0);
      jawA.rotation.z = -0.18;
      jawA.castShadow = true;
      const hdlA = new THREE.Mesh(handleGeo, this.materials.pliersGripMat);
      hdlA.position.set(0.10, -0.42, 0);
      hdlA.rotation.z = -0.16;
      hdlA.castShadow = true;
      halfA.add(jawA, hdlA);

      const halfB = new THREE.Group();
      const jawB = new THREE.Mesh(jawGeo, this.materials.pliersSteelMat);
      jawB.position.set(0.06, 0.20, 0);
      jawB.rotation.z = 0.18;
      jawB.castShadow = true;
      const hdlB = new THREE.Mesh(handleGeo, this.materials.pliersGripMat);
      hdlB.position.set(-0.10, -0.42, 0);
      hdlB.rotation.z = 0.16;
      hdlB.castShadow = true;
      halfB.add(jawB, hdlB);

      const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 28), this.materials.lidBrassMat);
      pivot.rotation.x = Math.PI / 2;
      pivot.castShadow = true;

      grp.add(halfA, halfB, pivot);
      grp.userData = { halfA, halfB };
      return grp;
    }

    _initJamJarAndLid() {
      // Root group for Jar + Lid + Wrapped Towel (moves up when dangling or bouncing!)
      this.jarRoot = new THREE.Group();
      this.jarRoot.position.set(0.0, TABLE_Y, 0.22);
      this.scene.add(this.jarRoot);

      this.jarContactShadow = this._makeContactShadow(0.68, 0.68, TABLE_Y);
      this.jarContactShadow.position.set(0.0, TABLE_Y + 0.005, 0.22);

      this.jarBodyGroup = new THREE.Group();
      this.jarRoot.add(this.jarBodyGroup);

      // Inner Ruby Berry Jam Lathe Volume
      const jamPts = [
        new THREE.Vector2(0.0, 0.08),
        new THREE.Vector2(0.45, 0.08),
        new THREE.Vector2(0.50, 0.22),
        new THREE.Vector2(0.50, 0.80),
        new THREE.Vector2(0.42, 0.96),
        new THREE.Vector2(0.0, 0.95)
      ];
      this.jamMesh = new THREE.Mesh(new THREE.LatheGeometry(jamPts, 40), this.materials.berryJamMat);
      this.jamMesh.castShadow = true;
      this.jarBodyGroup.add(this.jamMesh);

      // Warm glowing point light inside jar top so the 1mm -> 2mm -> 5mm gap gleams!
      this.gapGlowLight = new THREE.PointLight(KT.oklchHex(0.84, 0.16, 48), 0.0, 2.5);
      this.gapGlowLight.position.set(0, 1.15, 0);
      this.jarBodyGroup.add(this.gapGlowLight);

      // Outer Chunky Curved Glass Jar Lathe (48 segments)
      const glassPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.47, 0.0),
        new THREE.Vector2(0.55, 0.12),
        new THREE.Vector2(0.56, 0.84),
        new THREE.Vector2(0.45, 1.02),
        new THREE.Vector2(0.43, 1.06),
        new THREE.Vector2(0.45, 1.10),
        new THREE.Vector2(0.43, 1.15),
        new THREE.Vector2(0.45, 1.19),
        new THREE.Vector2(0.40, 1.21)
      ];
      this.jarGlassMesh = new THREE.Mesh(new THREE.LatheGeometry(glassPts, 48), this.materials.jarGlassMat);
      this.jarGlassMesh.castShadow = true;
      this.jarGlassMesh.receiveShadow = true;
      this.jarGlassMesh.renderOrder = 3;
      this.jarBodyGroup.add(this.jarGlassMesh);

      // Curved Wordless Strawberry Emblem Label on front of jar
      const labelGeo = new THREE.CylinderGeometry(0.566, 0.566, 0.54, 36, 1, true, -0.68, 1.36);
      this.labelMesh = new THREE.Mesh(labelGeo, this.materials.jarLabelMat);
      this.labelMesh.position.y = 0.50;
      this.labelMesh.renderOrder = 4;
      this.jarBodyGroup.add(this.labelMesh);

      // Active Towel Wrap around Jar Waist (Stage 1+)
      this.activeTowelWrap = new THREE.Group();
      const wrapGeo = new THREE.CylinderGeometry(0.60, 0.61, 0.56, 40, 4, true);
      // Organic cloth folds along cylinder
      const wPos = wrapGeo.attributes.position;
      for (let i = 0; i < wPos.count; i++) {
        const vx = wPos.getX(i);
        const vy = wPos.getY(i);
        const vz = wPos.getZ(i);
        const ang = Math.atan2(vz, vx);
        const ripple = 1.0 + Math.sin(ang * 7 + vy * 6) * 0.035;
        wPos.setXYZ(i, vx * ripple, vy, vz * ripple);
      }
      wrapGeo.computeVertexNormals();
      const wrapBand = new THREE.Mesh(wrapGeo, this.materials.towelClothMat);
      wrapBand.castShadow = true;
      wrapBand.receiveShadow = true;
      const knotFlapA = new THREE.Mesh(makeRoundedBlockGeo(0.24, 0.34, 0.10, 0.06, 4), this.materials.towelClothMat);
      knotFlapA.position.set(-0.62, -0.05, 0.14);
      knotFlapA.rotation.set(0.2, 0.3, 0.45);
      knotFlapA.castShadow = true;
      const knotFlapB = new THREE.Mesh(makeRoundedBlockGeo(0.22, 0.30, 0.10, 0.06, 4), this.materials.towelClothMat);
      knotFlapB.position.set(-0.60, 0.08, -0.14);
      knotFlapB.rotation.set(-0.2, -0.3, -0.35);
      knotFlapB.castShadow = true;
      this.activeTowelWrap.add(wrapBand, knotFlapA, knotFlapB);
      this.activeTowelWrap.position.y = 0.50;
      this.activeTowelWrap.visible = false;
      this.jarBodyGroup.add(this.activeTowelWrap);

      // Deformable Brass Metal Lid (48 segments LatheGeometry with real vertex warp dent!)
      this.lidPivot = new THREE.Group();
      this.lidBaseY = 1.05;
      this.lidPivot.position.set(0, this.lidBaseY, 0);
      this.jarRoot.add(this.lidPivot);

      const lidPts = [
        new THREE.Vector2(0.475, -0.03),
        new THREE.Vector2(0.495, -0.01),
        new THREE.Vector2(0.490, 0.17),
        new THREE.Vector2(0.455, 0.21),
        new THREE.Vector2(0.0, 0.215)
      ];
      const lidGeo = new THREE.LatheGeometry(lidPts, 48);
      const posAttr = lidGeo.attributes.position;
      this._lidBaseCoords = new Float32Array(posAttr.array.length);
      this._lidBaseCoords.set(posAttr.array);
      this._currentDentAmount = 0;

      this.lidMesh = new THREE.Mesh(lidGeo, this.materials.lidBrassMat);
      this.lidMesh.castShadow = true;
      this.lidMesh.receiveShadow = true;
      this.lidPivot.add(this.lidMesh);

      // Tiny ruby jam drop on upside-down lid for Fly ending
      this.lidJamDrop = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 18), this.materials.berryJamMat);
      this.lidJamDrop.scale.set(1.15, 0.55, 1.15);
      this.lidJamDrop.position.set(0.08, 0.03, 0.04);
      this.lidJamDrop.visible = false;
      this.lidPivot.add(this.lidJamDrop);

      // Invisible generous Raycast Hit Sphere around Jar & Lid for child-friendly tapping/dragging
      this.jarHitProxy = new THREE.Mesh(
        new THREE.CylinderGeometry(0.88, 0.88, 1.85, 24),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      this.jarHitProxy.position.y = 0.78;
      this.jarRoot.add(this.jarHitProxy);
    }

    // Physically deform the 3D brass lid vertices to create the Stage-1 warped dent!
    setLidDent(dent01) {
      if (Math.abs(dent01 - this._currentDentAmount) < 0.002) return;
      this._currentDentAmount = dent01;
      const geo = this.lidMesh.geometry;
      const pos = geo.attributes.position;
      const base = this._lidBaseCoords;
      const dentCenterAngle = 0.45; // Right-front rim where Pliers hook on!

      for (let i = 0; i < pos.count; i++) {
        const idx = i * 3;
        let x = base[idx];
        let y = base[idx + 1];
        let z = base[idx + 2];
        const r = Math.hypot(x, z);
        if (r > 0.32 && dent01 > 0) {
          const ang = Math.atan2(z, x);
          let dAng = Math.abs(ang - dentCenterAngle);
          if (dAng > Math.PI) dAng = Math.PI * 2 - dAng;
          const falloff = Math.exp(-(dAng * dAng) / 0.16);
          const rimWeight = Math.max(0, 1 - Math.max(0, y) * 3.8);
          const flare = dent01 * falloff * (0.095 * rimWeight + 0.035);
          const lift = dent01 * falloff * 0.075 * rimWeight;
          x += Math.cos(ang) * flare;
          z += Math.sin(ang) * flare;
          y += lift;
        }
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    }

    _initBear() {
      this.bearRoot = new THREE.Group();
      this.bearBasePos = new THREE.Vector3(0.0, TABLE_Y - 0.15, -1.12);
      this.bearRoot.position.copy(this.bearBasePos);
      this.scene.add(this.bearRoot);

      // Bear's Wooden Stool & AO shadow
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.56, 0.16, 28), this.materials.tableWoodMat);
      stool.position.set(0.0, GROUND_Y + 0.85, -1.25);
      stool.castShadow = true;
      stool.receiveShadow = true;
      this.scene.add(stool);
      const stoolLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.85, 24), this.materials.treeBarkMat);
      stoolLeg.position.set(0.0, GROUND_Y + 0.42, -1.25);
      stoolLeg.castShadow = true;
      this.scene.add(stoolLeg);
      const bearFloorAO = this._makeContactShadow(0.85, 0.85, GROUND_Y);
      bearFloorAO.position.set(0.0, GROUND_Y + 0.005, -1.25);

      this.bearBody = new THREE.Group();
      this.bearRoot.add(this.bearBody);

      // Plump Lathe Torso
      const torsoPts = [
        new THREE.Vector2(0.0, -0.55),
        new THREE.Vector2(0.54, -0.48),
        new THREE.Vector2(0.66, -0.15),
        new THREE.Vector2(0.60, 0.35),
        new THREE.Vector2(0.45, 0.68),
        new THREE.Vector2(0.0, 0.74)
      ];
      const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 32), this.materials.bearFurMat);
      torso.position.y = 0.35;
      torso.castShadow = true;
      torso.receiveShadow = true;
      this.bearBody.add(torso);

      // Cream Belly Patch
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.46, 28, 22), this.materials.bearMuzzleMat);
      belly.scale.set(0.95, 1.08, 0.55);
      belly.position.set(0, 0.30, 0.38);
      this.bearBody.add(belly);

      // Head Group
      this.bearHead = new THREE.Group();
      this.bearHead.position.set(0, 1.32, 0.06);
      this.bearBody.add(this.bearHead);

      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.54, 32, 24), this.materials.bearFurMat);
      skull.scale.set(1.06, 0.98, 0.98);
      skull.castShadow = true;
      skull.receiveShadow = true;
      this.bearHead.add(skull);

      // Rounded Ears
      [-1, 1].forEach((side) => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.21, 24, 20), this.materials.bearFurMat);
        ear.position.set(side * 0.43, 0.41, -0.04);
        ear.scale.set(1.0, 1.0, 0.65);
        ear.castShadow = true;
        const inner = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 18), this.materials.bearMuzzleMat);
        inner.position.set(side * 0.43, 0.40, 0.03);
        inner.scale.set(1.0, 1.0, 0.5);
        this.bearHead.add(ear, inner);
      });

      // Snout & Glossy Nose
      const snout = new THREE.Mesh(new THREE.SphereGeometry(0.24, 28, 22), this.materials.bearMuzzleMat);
      snout.scale.set(1.12, 0.86, 0.95);
      snout.position.set(0, -0.10, 0.44);
      snout.castShadow = true;
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.095, 24, 18), this.materials.darkFeatureMat);
      nose.scale.set(1.25, 0.88, 0.9);
      nose.position.set(0, -0.03, 0.64);
      this.bearHead.add(snout, nose);

      // Expressive Eyes & Animated Brows
      this.bearEyes = [];
      this.bearBrows = [];
      const browGeo = makeRoundedBlockGeo(0.16, 0.045, 0.05, 0.018, 3);
      [-1, 1].forEach((side) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.072, 24, 18), this.materials.darkFeatureMat);
        eye.position.set(side * 0.21, 0.09, 0.48);
        const glint = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 12), this.materials.ivoryTuskMat);
        glint.position.set(side * 0.022 + 0.015, 0.024, 0.055);
        eye.add(glint);
        this.bearHead.add(eye);
        this.bearEyes.push(eye);

        const brow = new THREE.Mesh(browGeo, this.materials.treeBarkMat);
        brow.position.set(side * 0.21, 0.22, 0.49);
        this.bearHead.add(brow);
        this.bearBrows.push(brow);
      });

      // Expressive Mouth (scales vertically for surprise / sneeze awe / happy jam eating)
      this.bearMouth = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 18), this.materials.berryJamMat);
      this.bearMouth.position.set(0, -0.22, 0.54);
      this.bearMouth.scale.set(1.0, 0.35, 0.55);
      this.bearHead.add(this.bearMouth);

      // Articulated Arms & Soft Paw Pads (Left & Right)
      this.bearLeftArm = this._buildBearArm(-1);
      this.bearRightArm = this._buildBearArm(1);
      this.bearBody.add(this.bearLeftArm, this.bearRightArm);

      // Jam Spoon held in Bear's right paw on GENTLE_PAW win!
      this.bearSpoon = new THREE.Group();
      const spHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.52, 24), this.materials.tableWoodMat);
      spHandle.rotation.x = Math.PI / 2;
      const spBowl = new THREE.Mesh(new THREE.SphereGeometry(0.10, 24, 18), this.materials.tableWoodMat);
      spBowl.scale.set(1.0, 0.45, 1.35);
      spBowl.position.z = 0.28;
      const spJam = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 18), this.materials.berryJamMat);
      spJam.scale.set(0.95, 0.65, 1.15);
      spJam.position.set(0, 0.04, 0.28);
      this.bearSpoon.add(spHandle, spBowl, spJam);
      this.bearSpoon.position.set(0, -0.62, 0.12);
      this.bearSpoon.visible = false;
      this.bearRightArm.add(this.bearSpoon);

      // Dangling Cute Hind Legs (visible when Bear hangs off jar in Stage 2 or sits in Failure!)
      this.bearLeftLeg = this._buildBearLeg(-1);
      this.bearRightLeg = this._buildBearLeg(1);
      this.bearBody.add(this.bearLeftLeg, this.bearRightLeg);

      // Dizzy Star Crown (visible only on overload failure or spin mishap)
      this.dizzyHalo = new THREE.Group();
      this.dizzyHalo.position.set(0, 0.66, 0);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 1), this.materials.lidBrassMat);
        star.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42);
        this.dizzyHalo.add(star);
      }
      this.dizzyHalo.visible = false;
      this.bearHead.add(this.dizzyHalo);

      // Wordless Thought Bubble ("クマはジャムが食べたい": 3 cloud spheres + floating 3D strawberry)
      this.desireBubble = new THREE.Group();
      this.desireBubble.position.set(-0.78, 1.98, 0.1);
      const p1 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 24, 18), this.materials.ivoryTuskMat);
      p1.position.set(0.32, -0.34, 0);
      const p2 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 18), this.materials.ivoryTuskMat);
      p2.position.set(0.18, -0.18, 0);
      const cloudMain = new THREE.Mesh(new THREE.SphereGeometry(0.28, 28, 22), this.materials.ivoryTuskMat);
      cloudMain.scale.set(1.22, 0.95, 0.82);
      const miniBerry = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 18), this.materials.berryJamMat);
      miniBerry.scale.set(0.95, 1.18, 0.95);
      miniBerry.position.set(0, 0.01, 0.18);
      this.desireBubble.add(p1, p2, cloudMain, miniBerry);
      this.bearRoot.add(this.desireBubble);
    }

    _buildBearArm(side) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.50, 0.86, 0.10);
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.62, 24), this.materials.bearFurMat);
      limb.position.y = -0.28;
      limb.castShadow = true;
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 20), this.materials.bearFurMat);
      paw.position.y = -0.60;
      paw.scale.set(1.05, 0.85, 1.18);
      paw.castShadow = true;
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 18), this.materials.bearMuzzleMat);
      pad.position.set(0, -0.62, 0.09);
      shoulder.add(limb, paw, pad);
      return shoulder;
    }

    _buildBearLeg(side) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.30, -0.08, 0.12);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.15, 0.44, 24), this.materials.bearFurMat);
      leg.position.y = -0.20;
      leg.castShadow = true;
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.18, 24, 20), this.materials.bearFurMat);
      foot.position.set(0, -0.42, 0.10);
      foot.scale.set(1.0, 0.75, 1.3);
      foot.castShadow = true;
      const sole = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 18), this.materials.bearMuzzleMat);
      sole.position.set(0, -0.43, 0.22);
      hip.add(leg, foot, sole);
      return hip;
    }

    _initElephant() {
      this.elephantRoot = new THREE.Group();
      this.elephantRoot.position.set(2.55, GROUND_Y, -0.55);
      this.elephantRoot.rotation.y = -1.15;
      this.elephantRoot.visible = false;
      this.scene.add(this.elephantRoot);

      this.elephantShadow = this._makeContactShadow(1.35, 1.15, 0, this.elephantRoot);

      // Plump Sculpted Elephant Body
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.98, 32, 24), this.materials.elephantSkinMat);
      body.scale.set(1.05, 0.96, 1.24);
      body.position.set(0, 1.42, -0.35);
      body.castShadow = true;
      body.receiveShadow = true;
      this.elephantRoot.add(body);

      // 4 Columnar Legs
      const legPos = [
        [-0.50, 0.12],
        [0.50, 0.12],
        [-0.50, -0.82],
        [0.50, -0.82]
      ];
      legPos.forEach(([lx, lz]) => {
        const lMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 1.05, 24), this.materials.elephantSkinMat);
        lMesh.position.set(lx, 0.52, lz);
        lMesh.castShadow = true;
        this.elephantRoot.add(lMesh);
      });

      // Expressive Head
      this.elephantHead = new THREE.Group();
      this.elephantHead.position.set(0, 2.02, 0.52);
      this.elephantRoot.add(this.elephantHead);

      const headSphere = new THREE.Mesh(new THREE.SphereGeometry(0.66, 32, 24), this.materials.elephantSkinMat);
      headSphere.castShadow = true;
      this.elephantHead.add(headSphere);

      // Big Floppy Beveled Ears
      this.elephantEars = [];
      const earGeo = makeRoundedBlockGeo(0.76, 0.96, 0.10, 0.28, 5);
      const innerGeo = makeRoundedBlockGeo(0.54, 0.72, 0.04, 0.20, 4);
      [-1, 1].forEach((side) => {
        const earPivot = new THREE.Group();
        earPivot.position.set(side * 0.54, 0.05, -0.05);
        const earOuter = new THREE.Mesh(earGeo, this.materials.elephantSkinMat);
        earOuter.position.x = side * 0.34;
        earOuter.castShadow = true;
        const earInner = new THREE.Mesh(innerGeo, this.materials.elephantInnerEarMat);
        earInner.position.set(side * 0.34, -0.02, 0.045);
        earPivot.add(earOuter, earInner);
        earPivot.rotation.y = side * -0.28;
        this.elephantHead.add(earPivot);
        this.elephantEars.push(earPivot);
      });

      // Friendly Eyes & Rounded Ivory Tusks
      this.elephantEyes = [];
      [-1, 1].forEach((side) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.078, 24, 18), this.materials.darkFeatureMat);
        eye.position.set(side * 0.34, 0.12, 0.54);
        const glint = new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 12), this.materials.ivoryTuskMat);
        glint.position.set(0.02, 0.025, 0.06);
        eye.add(glint);
        this.elephantHead.add(eye);
        this.elephantEyes.push(eye);

        const tusk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.075, 0.42, 24), this.materials.ivoryTuskMat);
        tusk.position.set(side * 0.24, -0.32, 0.56);
        tusk.rotation.x = 0.78;
        tusk.rotation.z = side * -0.15;
        tusk.castShadow = true;
        this.elephantHead.add(tusk);
      });

      // 8-Segment Articulated Trunk Chain (reaches jar, senses steam, curls & sneezes!)
      this.trunkSegments = [];
      let parentJoint = this.elephantHead;
      for (let s = 0; s < 8; s++) {
        const joint = new THREE.Group();
        if (s === 0) {
          joint.position.set(0, -0.18, 0.56);
        } else {
          joint.position.set(0, -0.19, 0.08);
        }
        const rTop = 0.21 - s * 0.014;
        const rBot = 0.195 - s * 0.014;
        const segMat = s === 7 ? this.materials.elephantInnerEarMat : this.materials.elephantSkinMat;
        const segMesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 0.25, 24), segMat);
        segMesh.position.y = -0.10;
        segMesh.castShadow = true;
        joint.add(segMesh);
        parentJoint.add(joint);
        this.trunkSegments.push(joint);
        parentJoint = joint;
      }
      this.trunkTipNode = parentJoint;
    }

    getTrunkTipWorldPos(outVec) {
      const v = outVec || new THREE.Vector3();
      if (!this.elephantRoot.visible) {
        return v.set(999, 999, 999);
      }
      this.trunkTipNode.getWorldPosition(v);
      return v;
    }

    _initActiveToolsAndDecoys() {
      // Active Pliers clamped onto the 3D warped lid dent in Stages 2 & 3
      this.activePliers = this._buildPliersMesh();
      this.activePliers.rotation.set(Math.PI / 2, 0, -Math.PI / 2 + 0.45);
      this.activePliers.position.set(0.66, 0.05, 0.30);
      this.activePliers.visible = false;
      this.lidPivot.add(this.activePliers);

      // Cute Chubby Cartoon Fly (Stage 4 & Earned Helper #4)
      this.flyGroup = new THREE.Group();
      const flyBody = new THREE.Mesh(new THREE.SphereGeometry(0.11, 28, 22), this.materials.flyBodyMat);
      flyBody.scale.set(1.0, 0.92, 1.22);
      flyBody.castShadow = true;
      this.flyGroup.add(flyBody);

      [-1, 1].forEach((side) => {
        const eyeW = new THREE.Mesh(new THREE.SphereGeometry(0.052, 24, 18), this.materials.ivoryTuskMat);
        eyeW.position.set(side * 0.052, 0.035, 0.088);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.028, 18, 14), this.materials.darkFeatureMat);
        pupil.position.set(0, 0, 0.034);
        eyeW.add(pupil);
        this.flyGroup.add(eyeW);
      });

      const wingGeo = makeRoundedBlockGeo(0.15, 0.22, 0.016, 0.06, 3);
      wingGeo.rotateX(Math.PI / 2);
      this.flyWingL = new THREE.Mesh(wingGeo, this.materials.flyWingMat);
      this.flyWingL.position.set(-0.08, 0.10, -0.02);
      this.flyWingR = new THREE.Mesh(wingGeo, this.materials.flyWingMat);
      this.flyWingR.position.set(0.08, 0.10, -0.02);
      this.flyGroup.add(this.flyWingL, this.flyWingR);
      this.flyGroup.visible = false;
      this.scene.add(this.flyGroup);

      // Decoy Comical 3D Props Group (attached dynamically near jar during comical mishaps)
      this.decoyGroup = new THREE.Group();
      this.jarRoot.add(this.decoyGroup);

      // Butter Block
      this.propButter = new THREE.Mesh(makeRoundedBlockGeo(0.38, 0.22, 0.26, 0.05, 4), this.materials.butterPropMat);
      this.propButter.castShadow = true;
      this.propButter.visible = false;

      // Feather Duster
      this.propFeather = new THREE.Group();
      const fStick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.55, 24), this.materials.tableWoodMat);
      const fPlume = new THREE.Mesh(new THREE.SphereGeometry(0.20, 24, 20), this.materials.ivoryTuskMat);
      fPlume.scale.set(0.7, 1.6, 0.45);
      fPlume.position.y = 0.36;
      this.propFeather.add(fStick, fPlume);
      this.propFeather.visible = false;

      // Suction Plunger
      this.propPlunger = new THREE.Group();
      const pCup = new THREE.Mesh(
        new THREE.SphereGeometry(0.26, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.55),
        this.materials.plungerRubberMat
      );
      const pRod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.62, 24), this.materials.tableWoodMat);
      pRod.position.y = 0.52;
      this.propPlunger.add(pCup, pRod);
      this.propPlunger.visible = false;

      // Fluffy Oven Mitten
      this.propMitten = new THREE.Mesh(makeRoundedBlockGeo(0.36, 0.46, 0.22, 0.12, 4), this.materials.mittenClothMat);
      this.propMitten.castShadow = true;
      this.propMitten.visible = false;

      // Cute Chubby Yellow Chick
      this.propChick = new THREE.Group();
      const cBody = new THREE.Mesh(new THREE.SphereGeometry(0.22, 28, 22), this.materials.chickFeatherMat);
      cBody.castShadow = true;
      const cBeak = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 24), this.materials.butterPropMat);
      cBeak.rotation.x = Math.PI / 2;
      cBeak.position.set(0, 0.02, 0.22);
      const cEyeL = new THREE.Mesh(new THREE.SphereGeometry(0.03, 18, 14), this.materials.darkFeatureMat);
      cEyeL.position.set(-0.08, 0.07, 0.19);
      const cEyeR = cEyeL.clone();
      cEyeR.position.x = 0.08;
      this.propChick.add(cBody, cBeak, cEyeL, cEyeR);
      this.propChick.visible = false;

      // Bouncy Green Frog
      this.propFrog = new THREE.Group();
      const frBody = new THREE.Mesh(new THREE.SphereGeometry(0.24, 28, 22), this.materials.frogSkinMat);
      frBody.scale.set(1.15, 0.85, 1.05);
      frBody.castShadow = true;
      [-1, 1].forEach((s) => {
        const bump = new THREE.Mesh(new THREE.SphereGeometry(0.08, 24, 18), this.materials.frogSkinMat);
        bump.position.set(s * 0.12, 0.18, 0.10);
        const fEye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 18, 14), this.materials.darkFeatureMat);
        fEye.position.set(s * 0.12, 0.20, 0.16);
        this.propFrog.add(bump, fEye);
      });
      this.propFrog.add(frBody);
      this.propFrog.visible = false;

      // Heavy Wooden Mallet (Stage 4 decoy / slam option)
      this.propMallet = new THREE.Group();
      const mHead = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.48, 28), this.materials.tableWoodMat);
      mHead.rotation.z = Math.PI / 2;
      mHead.castShadow = true;
      const mStick = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.72, 24), this.materials.treeBarkMat);
      mStick.position.y = -0.38;
      mStick.castShadow = true;
      this.propMallet.add(mHead, mStick);
      this.propMallet.visible = false;

      this.decoyGroup.add(
        this.propButter,
        this.propFeather,
        this.propPlunger,
        this.propMitten,
        this.propChick,
        this.propFrog,
        this.propMallet
      );
    }

    // InstancedMesh #4: 64 Dynamic 3D Steam Puffs Driven by Physical Lid Gap & Drifting to Elephant Trunk
    _initSteamSystem() {
      const MAX_STEAM = 64;
      const puffGeo = new THREE.SphereGeometry(0.11, 24, 18);
      this.steamIM = new THREE.InstancedMesh(puffGeo, this.materials.steamPuffMat, MAX_STEAM);
      this.steamIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.steamIM.renderOrder = 6;
      this.scene.add(this.steamIM);

      this.steamParticles = [];
      const dummy = new THREE.Object3D();
      dummy.scale.set(0.0001, 0.0001, 0.0001);
      dummy.updateMatrix();
      for (let i = 0; i < MAX_STEAM; i++) {
        this.steamIM.setMatrixAt(i, dummy.matrix);
        this.steamParticles.push({
          active: false,
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
          age: 0,
          maxAge: 1.5,
          scale: 0.4
        });
      }
      this._steamSpawnAccum = 0;
      this._steamDummy = dummy;
    }

    // Updates 3D steam emission from exact gapMm AND returns count of puffs tickling Elephant's trunk!
    updateSteamAndMeasureTrunkHits(dt, gapMm, lidDetached, crossThreaded, attractToTrunk) {
      let emissionPerSec = 0;
      if (!crossThreaded && gapMm >= 0.85) {
        if (lidDetached) {
          emissionPerSec = 22;
        } else if (gapMm < 1.5) {
          emissionPerSec = 3.5; // 1mm gap: tiny occasional wisp
        } else if (gapMm < 3.8) {
          emissionPerSec = 18 + (gapMm - 2.0) * 12; // 2mm+ gap: steady fragrant steam leaking
        } else {
          emissionPerSec = 44; // Max finger-width gap: vigorous steam jetting!
        }
      }

      this._steamSpawnAccum += emissionPerSec * dt;
      const spawnWorld = new THREE.Vector3();
      this.jarRoot.getWorldPosition(spawnWorld);
      const lidGapWorldY = spawnWorld.y + this.lidBaseY + gapMm * MM_TO_WORLD * 0.55;

      const trunkTip = this.getTrunkTipWorldPos();

      while (this._steamSpawnAccum >= 1.0) {
        this._steamSpawnAccum -= 1.0;
        const slot = this.steamParticles.find((p) => !p.active);
        if (!slot) break;
        const ang = Math.random() * Math.PI * 2;
        const rad = 0.36 + Math.random() * 0.12;
        slot.active = true;
        slot.age = 0;
        slot.maxAge = 1.25 + Math.random() * 0.65;
        slot.pos.set(
          spawnWorld.x + Math.cos(ang) * rad,
          lidGapWorldY + 0.04,
          spawnWorld.z + Math.sin(ang) * rad
        );
        const jetSpeed = gapMm >= 4.2 ? 1.55 : 0.78 + gapMm * 0.18;
        slot.vel.set(
          Math.cos(ang) * (0.25 + gapMm * 0.05),
          jetSpeed + Math.random() * 0.35,
          Math.sin(ang) * (0.25 + gapMm * 0.05)
        );
        slot.scale = 0.42 + Math.min(1.1, gapMm * 0.14);
      }

      let trunkHitCount = 0;
      const d = this._steamDummy;
      for (let i = 0; i < this.steamParticles.length; i++) {
        const p = this.steamParticles[i];
        if (!p.active) {
          d.position.set(0, -50, 0);
          d.scale.set(0.0001, 0.0001, 0.0001);
          d.updateMatrix();
          this.steamIM.setMatrixAt(i, d.matrix);
          continue;
        }
        p.age += dt;
        if (p.age >= p.maxAge) {
          p.active = false;
          d.scale.set(0.0001, 0.0001, 0.0001);
          d.updateMatrix();
          this.steamIM.setMatrixAt(i, d.matrix);
          continue;
        }

        // Cross-entity physical coupling: rising steam drifts toward Elephant's trunk tip!
        if (attractToTrunk && trunkTip.x < 100) {
          const toTrunk = new THREE.Vector3().subVectors(trunkTip, p.pos);
          const dist = toTrunk.length();
          if (dist < 1.85 && dist > 0.02) {
            toTrunk.normalize().multiplyScalar(2.4 * dt);
            p.vel.add(toTrunk);
          }
          if (dist < 0.44) {
            trunkHitCount++;
          }
        }

        p.pos.addScaledVector(p.vel, dt);
        p.vel.x += Math.sin(this.time * 5 + i) * 0.35 * dt;
        p.vel.y *= 0.985;

        const life01 = p.age / p.maxAge;
        const env = Math.sin(life01 * Math.PI);
        const s = p.scale * (0.55 + life01 * 1.35) * Math.max(0.05, env);
        d.position.copy(p.pos);
        d.scale.set(s * 1.15, s * 0.88, s * 1.15);
        d.rotation.set(0, this.time + i, 0);
        d.updateMatrix();
        this.steamIM.setMatrixAt(i, d.matrix);
      }
      this.steamIM.instanceMatrix.needsUpdate = true;
      return trunkHitCount;
    }

    // Raycast helper for pointer interaction
    raycastJar(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObject(this.jarHitProxy, false);
      if (hits.length > 0) {
        return {
          hit: true,
          point: hits[0].point.clone(),
          localY: hits[0].point.y - this.jarRoot.position.y
        };
      }
      return { hit: false, point: null, localY: 0 };
    }

    orbitCamera(dxPx, dyPx) {
      this.camState.targetAzimuth = Math.max(
        -0.88,
        Math.min(0.88, this.camState.targetAzimuth - dxPx * 0.0052)
      );
      this.camState.targetElevation = Math.max(
        0.14,
        Math.min(0.68, this.camState.targetElevation + dyPx * 0.0042)
      );
    }

    zoomCamera(delta) {
      this.camState.targetDistance = Math.max(
        4.4,
        Math.min(8.4, this.camState.targetDistance + delta)
      );
    }

    // Renders full 3D visual state driven directly by GameState
    syncFromGameState(gs, dt) {
      this.time += dt;
      const t = this.time;

      // Water surface shimmer
      this.waterDisc.position.y = GROUND_Y + 1.22 + Math.sin(t * 2.2) * 0.008;
      this.waterDisc.rotation.y = t * 0.08;

      // 1. Jar & Lid Physical Position, Gap (0 -> 1mm -> 2mm -> 5mm), Dent, & Contact Shadow
      this.jarRoot.position.set(gs.jarOffsetX, TABLE_Y + gs.jarLiftY, 0.22 + gs.jarOffsetZ);
      this.jarRoot.rotation.set(gs.jarTiltX, gs.jarSpinAngle, gs.jarTiltZ);

      // Contact shadow scales & softens dynamically when jar lifts into mid-air!
      const liftRatio = Math.max(0.22, 1.0 - gs.jarLiftY * 0.55);
      this.jarContactShadow.position.x = gs.jarOffsetX;
      this.jarContactShadow.position.z = 0.22 + gs.jarOffsetZ;
      this.jarContactShadow.scale.set(liftRatio, 1, liftRatio);
      this.jarContactShadow.material.opacity = 0.85 * liftRatio;

      // Physical 3D Lid Dent from Stage 1
      this.setLidDent(gs.lidDent);

      // Warm gap glow scales with actual gapMm
      this.gapGlowLight.intensity = gs.lidCrossThreaded ? 0 : Math.min(1.45, gs.gapMm * 0.28);

      // Lid transform: attached with exact physical gapMm, quivering on Stage 4, or popped/flipped/jammed!
      this.lidJamDrop.visible = gs.terminalId === 'TERMINAL_OPEN_FLY_WEIGHT';
      if (!gs.lidDetached) {
        const gapWorld = gs.gapMm * MM_TO_WORLD;
        const quiver =
          gs.stage === 4 && !gs.lidCrossThreaded
            ? Math.sin(t * 17) * 0.022 + Math.cos(t * 11) * 0.015
            : 0;
        this.lidPivot.position.set(0, this.lidBaseY + gapWorld, 0);
        if (gs.lidCrossThreaded) {
          // Crooked cross-threaded jam failure!
          this.lidPivot.rotation.set(0.11, gs.lidSpinAngle, -0.21);
        } else {
          const baseTilt = gs.gapMm >= 4.2 ? 0.14 + gs.flyRimTorqueTilt : gs.gapMm * 0.012;
          this.lidPivot.rotation.set(quiver * 0.7, gs.lidSpinAngle, baseTilt + quiver);
        }
      } else {
        // Detached popped lid trajectory / resting state
        this.lidPivot.position.copy(gs.detachedLidPos);
        this.lidPivot.rotation.set(gs.detachedLidRot.x, gs.detachedLidRot.y, gs.detachedLidRot.z);
      }

      // 2. Towel & Pliers Visibility + Helper Gallery ("がんばった物") Accumulation
      this.activeTowelWrap.visible = gs.towelWrappedOnJar;
      this.earnedTowel.visible = gs.earnedHelpers.includes('towel');
      this.earnedPliers.visible = gs.earnedHelpers.includes('pliers');
      this.activePliers.visible = gs.pliersClampedOnLid && !gs.lidDetached;
      this.earnedJamHeart.visible = gs.earnedHelpers.includes('gentle_paw');

      // 3. Bear Pose & Expressions across all 4 stages + 3 terminal outcomes
      this.desireBubble.visible = gs.stage === 1 && gs.totalTouches === 0;
      if (this.desireBubble.visible) {
        this.desireBubble.position.y = 1.98 + Math.sin(t * 3.2) * 0.06;
      }

      this.dizzyHalo.visible = gs.bearMood === 'DIZZY' || gs.terminalId === 'TERMINAL_FAIL_RELOCKED_JAM';
      if (this.dizzyHalo.visible) {
        this.dizzyHalo.rotation.y = t * 4.5;
      }
      this.bearSpoon.visible = gs.terminalId === 'TERMINAL_OPEN_GENTLE_PAW';

      // Default seated base
      let bx = this.bearBasePos.x;
      let by = this.bearBasePos.y + Math.sin(t * 2.6) * 0.018;
      let bz = this.bearBasePos.z;
      let bodyRotY = gs.bearSpinAngle;
      let bodyRotX = 0.06;
      let armLX = -0.75, armLZ = 0.15;
      let armRX = -0.75, armRZ = -0.15;
      let legSwing = 0;

      if (gs.bearDangling) {
        // Stage 2 BUT: Pliers lift the jar AND Bear dangles off the handles swinging his legs!
        by = this.bearBasePos.y + gs.jarLiftY * 0.92 + 0.34;
        bz = -0.82;
        bodyRotX = -0.18 + Math.sin(t * 7.5) * 0.08;
        armLX = -1.35;
        armRX = -1.35;
        legSwing = Math.sin(t * 11.0) * 0.48;
      } else if (gs.terminalId === 'TERMINAL_FAIL_RELOCKED_JAM') {
        // Un-autocorrected failure: Bear slumps back pouting with dizzy stars
        by = this.bearBasePos.y - 0.18;
        bz = -1.28;
        bodyRotX = -0.28;
        armLX = -0.25;
        armLZ = 0.35;
        armRX = -0.25;
        armRZ = -0.35;
        legSwing = 0.55;
      } else if (gs.terminalId === 'TERMINAL_OPEN_GENTLE_PAW') {
        // Happy jam-scooping dance!
        by += Math.abs(Math.sin(t * 5.2)) * 0.10;
        bodyRotY = Math.sin(t * 3.4) * 0.16;
        armLX = -2.1 + Math.sin(t * 6.0) * 0.25;
        armRX = -1.15 + Math.sin(t * 4.2) * 0.32;
      } else if (gs.terminalId === 'TERMINAL_OPEN_FLY_WEIGHT') {
        // Bear claps paws in delight at the cute Fly helper!
        by += Math.abs(Math.sin(t * 4.8)) * 0.08;
        armLX = -1.05;
        armRX = -1.05;
        armLZ = -0.22 + Math.abs(Math.sin(t * 8.0)) * 0.28;
        armRZ = 0.22 - Math.abs(Math.sin(t * 8.0)) * 0.28;
      } else if (gs.stage === 4) {
        // Holding breath, extending one trembling gentle paw toward the teetering lid
        bodyRotX = 0.16;
        armRX = -1.22 + Math.sin(t * 12) * 0.025;
        armRZ = -0.18;
        armLX = -0.45;
      } else if (gs.twistPulse > 0.01) {
        // Active straining twist motion
        bodyRotX = 0.18;
        armLX = -1.15 - Math.sin(gs.twistPulse * Math.PI) * 0.25;
        armRX = -1.15 + Math.sin(gs.twistPulse * Math.PI) * 0.25;
      }

      this.bearRoot.position.set(bx, by, bz);
      this.bearBody.rotation.set(bodyRotX, bodyRotY, 0);
      this.bearLeftArm.rotation.set(armLX, 0, armLZ);
      this.bearRightArm.rotation.set(armRX, 0, armRZ);
      this.bearLeftLeg.rotation.x = -0.55 + legSwing;
      this.bearRightLeg.rotation.x = -0.55 - legSwing;

      // Facial brows & mouth expression
      const mouthOpen =
        gs.terminalId === 'TERMINAL_OPEN_GENTLE_PAW' || gs.terminalId === 'TERMINAL_OPEN_FLY_WEIGHT'
          ? 0.95
          : gs.bearDangling || gs.sneezeShockTimer > 0
          ? 1.15
          : gs.terminalId === 'TERMINAL_FAIL_RELOCKED_JAM'
          ? 0.22
          : 0.38;
      this.bearMouth.scale.set(1.0, mouthOpen, 0.55);
      this.bearBrows.forEach((b, idx) => {
        const s = idx === 0 ? -1 : 1;
        b.rotation.z =
          gs.terminalId === 'TERMINAL_FAIL_RELOCKED_JAM'
            ? s * 0.35
            : gs.twistPulse > 0.05
            ? s * -0.28
            : 0;
      });

      // 4. Elephant Pose, Trunk Holding Jar, Steam Irritation Twitch, Giant Sneeze, & Helper Gallery Spot #3
      this.elephantRoot.visible = gs.elephantPresent;
      if (gs.elephantPresent) {
        if (gs.elephantInGallery) {
          // Helper #3 settled proudly beside the left-side Helper Mat!
          this.elephantRoot.position.lerp(new THREE.Vector3(-2.65, GROUND_Y, -0.85), Math.min(1, dt * 4.5));
          this.elephantRoot.rotation.y += (0.88 - this.elephantRoot.rotation.y) * Math.min(1, dt * 4.5);
        } else {
          // Standing right beside table holding down the jar
          this.elephantRoot.position.lerp(new THREE.Vector3(2.12, GROUND_Y, -0.32), Math.min(1, dt * 6.0));
          this.elephantRoot.rotation.y = -1.28;
        }

        const irr = gs.elephantSneezeIrritation; // 0..1 driven by rising steam particles!
        const earFlap =
          gs.elephantPhase === 'SNEEZE_BLAST'
            ? 0.75
            : irr > 0.1
            ? Math.sin(t * 18) * 0.22 * irr
            : Math.sin(t * 2.2) * 0.06;
        this.elephantEars[0].rotation.y = -0.28 - earFlap;
        this.elephantEars[1].rotation.y = 0.28 + earFlap;

        // Articulated 8-segment trunk pose
        this.trunkSegments.forEach((seg, idx) => {
          if (gs.elephantPhase === 'HOLDING_JAR') {
            // Reaches smoothly onto the jar shoulder to hold it down while Bear turns pliers!
            const twitch = irr * Math.sin(t * 26 + idx) * 0.09;
            const inhaleCurl = irr > 0.65 ? (irr - 0.65) * -0.85 : 0;
            seg.rotation.x = -0.21 + idx * 0.035 + inhaleCurl + twitch;
            seg.rotation.z = Math.sin(t * 14 + idx) * 0.05 * irr;
          } else if (gs.elephantPhase === 'SNEEZE_BLAST') {
            // Blasts forward & upward on giant "ハックション！！"
            seg.rotation.x = -0.38 + Math.sin(t * 20 + idx) * 0.12;
            seg.rotation.z = 0;
          } else {
            // Happy gentle sway in Helper Gallery
            seg.rotation.x = 0.06 + Math.sin(t * 2.8 + idx * 0.4) * 0.06;
            seg.rotation.z = Math.cos(t * 2.0 + idx * 0.3) * 0.04;
          }
        });
      }

      // 5. Cute Round Fly Flight, Rim Landing, or Helper Perch
      this.flyGroup.visible = gs.flyVisible;
      if (gs.flyVisible) {
        const wingBeat = gs.flyLanded ? Math.sin(t * 9) * 0.12 : Math.sin(t * 48) * 0.58;
        this.flyWingL.rotation.z = 0.25 + wingBeat;
        this.flyWingR.rotation.z = -0.25 - wingBeat;
        this.flyGroup.position.copy(gs.flyPos);
        this.flyGroup.rotation.y = gs.flyYaw;
      }

      // 6. Comical Sub-Choice Decoy Props
      this.propButter.visible = gs.activeDecoy === 'butter';
      this.propFeather.visible = gs.activeDecoy === 'feather';
      this.propPlunger.visible = gs.activeDecoy === 'plunger';
      this.propMitten.visible = gs.activeDecoy === 'mittens';
      this.propChick.visible = gs.activeDecoy === 'chick';
      this.propFrog.visible = gs.activeDecoy === 'frog';
      this.propMallet.visible = gs.activeDecoy === 'heavy_hit';

      if (gs.activeDecoy === 'butter') {
        const a = t * 8.5;
        this.propButter.position.set(Math.cos(a) * 0.68, 0.45, Math.sin(a) * 0.68);
        this.propButter.rotation.y = -a;
      } else if (gs.activeDecoy === 'feather') {
        this.propFeather.position.set(0.62, 0.85 + Math.sin(t * 14) * 0.08, 0.25);
        this.propFeather.rotation.z = 0.5 + Math.sin(t * 18) * 0.28;
      } else if (gs.activeDecoy === 'plunger') {
        this.propPlunger.position.set(0, this.lidBaseY + 0.20 + gs.decoyAnimOffset, 0);
      } else if (gs.activeDecoy === 'mittens') {
        this.propMitten.position.set(0.54 + gs.decoyAnimOffset * 0.6, this.lidBaseY + 0.10, 0.24);
        this.propMitten.rotation.z = -0.4 - gs.decoyAnimOffset;
      } else if (gs.activeDecoy === 'chick') {
        this.propChick.position.set(0, this.lidBaseY + 0.41 + Math.abs(Math.sin(t * 10)) * 0.06, 0);
        this.propChick.rotation.y = Math.sin(t * 6) * 0.4;
      } else if (gs.activeDecoy === 'frog') {
        this.propFrog.position.set(0, this.lidBaseY + 0.42 + gs.decoyAnimOffset, 0);
      } else if (gs.activeDecoy === 'heavy_hit') {
        this.propMallet.position.set(0.58, this.lidBaseY + 0.58 - gs.decoyAnimOffset * 0.45, 0.22);
        this.propMallet.rotation.z = 0.45 + gs.decoyAnimOffset * 1.1;
      }

      // 7. Camera Smooth Orbit + True-3D Perspective Framing
      const cs = this.camState;
      cs.azimuth += (cs.targetAzimuth - cs.azimuth) * Math.min(1, dt * 7.5);
      cs.elevation += (cs.targetElevation - cs.elevation) * Math.min(1, dt * 7.5);
      cs.distance += (cs.targetDistance - cs.distance) * Math.min(1, dt * 6.5);
      cs.lookAt.lerp(cs.targetLookAt, Math.min(1, dt * 6.5));
      cs.shakeAmp = Math.max(0, cs.shakeAmp - dt * 2.4);

      const shakeX = cs.shakeAmp > 0 ? (Math.random() - 0.5) * cs.shakeAmp * 0.22 : 0;
      const shakeY = cs.shakeAmp > 0 ? (Math.random() - 0.5) * cs.shakeAmp * 0.22 : 0;

      const cosE = Math.cos(cs.elevation);
      const camX = cs.lookAt.x + Math.sin(cs.azimuth) * cosE * cs.distance + shakeX;
      const camY = cs.lookAt.y + Math.sin(cs.elevation) * cs.distance + shakeY;
      const camZ = cs.lookAt.z + Math.cos(cs.azimuth) * cosE * cs.distance;

      this.camera.position.set(camX, Math.max(TABLE_Y + 0.35, camY), camZ);
      this.camera.lookAt(cs.lookAt);

      this.renderer.render(this.scene, this.camera);
    }

    onResize() {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      this.camera.aspect = w / h;
      // Widen distance slightly on narrow portrait screens so Bear, Jar, Helpers, and Elephant all stay clear
      const aspectBoost = w / h < 1.0 ? (1.0 - w / h) * 2.2 : 0;
      this._portraitBoost = aspectBoost;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }
  }

  global.KumaScene = KumaScene;
})(window);
