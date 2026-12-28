// ============================================================================
// js/world.js
// True-3D riverside world construction: beveled flagstone lane, animated
// reflective river streams, LatheGeometry wooden powder bowl & pedestal,
// rising multi-strata stone powder mound + 1,800 InstancedMesh powder grains,
// LatheGeometry wooden acorn pins + 140-pin accumulated pile pen, 420 river
// pebbles, 260 swaying grass tufts, 120 celebration petals, 18 aim pebbles,
// 9 wet/dry jade progress stones, and comical riverside frog & bluebird!
// ============================================================================
(function (global) {
  'use strict';

  // Exact InstancedMesh counts (recorded in trailing specification comments):
  const POWDER_PARTICLE_CAPACITY = 1800;
  const RIVER_PEBBLE_COUNT = 420;
  const GRASS_TUFT_COUNT = 260;
  const ACCUMULATED_PIN_CAPACITY = 140; // 9 sets = 93 pins + endless capacity
  const CELEBRATION_PETAL_COUNT = 120;
  const AIM_PEBBLE_COUNT = 18;
  const PROGRESS_STONE_COUNT = 9;

  const LANE_Y = 0.28;
  const PEDESTAL_POS = { x: 0.0, y: 1.04, z: 5.35 };
  const TRAY_POS = { x: -2.36, y: 0.36, z: 5.38 };
  const PIN_PEN_POS = { x: 3.38, y: 0.16, z: -7.15 };

  // Helper: smooth beveled rounded slab via ExtrudeGeometry (no raw BoxGeometry!)
  function createBeveledSlabGeometry(width, depth, thickness, radius, bevel) {
    const hw = Math.max(0.05, width * 0.5 - bevel);
    const hd = Math.max(0.05, depth * 0.5 - bevel);
    const r = Math.min(radius, hw * 0.85, hd * 0.85);
    const shape = new THREE.Shape();
    shape.moveTo(-hw + r, -hd);
    shape.lineTo(hw - r, -hd);
    shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
    shape.lineTo(hw, hd - r);
    shape.quadraticCurveTo(hw, hd, hw - r, hd);
    shape.lineTo(-hw + r, hd);
    shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
    shape.lineTo(-hw, -hd + r);
    shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.02, thickness - bevel * 2),
      bevelEnabled: true,
      bevelSegments: 5,
      steps: 1,
      bevelSize: bevel,
      bevelThickness: bevel,
      curveSegments: 16
    });
    geo.rotateX(-Math.PI * 0.5);
    geo.computeVertexNormals();
    return geo;
  }

  // Helper: Turned wooden bowling pin geometries (body, collar, acorn cap) via LatheGeometry (32 segs)
  function createTurnedPinGeometries() {
    // 1. Maple pin body (y: 0.0 -> 0.76)
    const bodyPts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.145, 0.01),
      new THREE.Vector2(0.198, 0.14),
      new THREE.Vector2(0.210, 0.27),
      new THREE.Vector2(0.175, 0.41),
      new THREE.Vector2(0.102, 0.53),
      new THREE.Vector2(0.096, 0.60),
      new THREE.Vector2(0.132, 0.69),
      new THREE.Vector2(0.118, 0.75),
      new THREE.Vector2(0.001, 0.76)
    ];
    const bodyGeo = new THREE.LatheGeometry(bodyPts, 32);

    // 2. Crimson neck collar band (y: 0.51 -> 0.59)
    const collarPts = [
      new THREE.Vector2(0.095, 0.515),
      new THREE.Vector2(0.114, 0.535),
      new THREE.Vector2(0.110, 0.575),
      new THREE.Vector2(0.095, 0.592)
    ];
    const collarGeo = new THREE.LatheGeometry(collarPts, 32);

    // 3. Carved oak acorn beret cap + stem finial (y: 0.72 -> 0.96)
    const capPts = [
      new THREE.Vector2(0.001, 0.72),
      new THREE.Vector2(0.156, 0.735),
      new THREE.Vector2(0.162, 0.79),
      new THREE.Vector2(0.130, 0.855),
      new THREE.Vector2(0.068, 0.90),
      new THREE.Vector2(0.026, 0.915),
      new THREE.Vector2(0.022, 0.965),
      new THREE.Vector2(0.001, 0.97)
    ];
    const capGeo = new THREE.LatheGeometry(capPts, 32);

    return { bodyGeo, collarGeo, capGeo };
  }

  // Helper: Turned wooden powder-catching basin & central polishing pedestal (LatheGeometry 36 segs)
  function createPolishingStationGeometries() {
    const bowlPts = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(1.18, 0.0),
      new THREE.Vector2(1.36, 0.14),
      new THREE.Vector2(1.42, 0.34),
      new THREE.Vector2(1.34, 0.40),
      new THREE.Vector2(1.24, 0.33),
      new THREE.Vector2(1.06, 0.11),
      new THREE.Vector2(0.001, 0.09)
    ];
    const bowlGeo = new THREE.LatheGeometry(bowlPts, 36);

    const pedPts = [
      new THREE.Vector2(0.001, 0.08),
      new THREE.Vector2(0.52, 0.08),
      new THREE.Vector2(0.45, 0.32),
      new THREE.Vector2(0.48, 0.56),
      new THREE.Vector2(0.58, 0.68),
      new THREE.Vector2(0.55, 0.74),
      new THREE.Vector2(0.001, 0.74)
    ];
    const pedestalGeo = new THREE.LatheGeometry(pedPts, 36);

    return { bowlGeo, pedestalGeo };
  }

  // Helper: Polar heightfield mesh for the rising multi-strata stone powder mound inside the bowl
  function createPowderMoundGeometry(radialSegs, angularSegs, outerR) {
    const verts = [];
    const uvs = [];
    const indices = [];

    for (let r = 0; r <= radialSegs; r++) {
      const rn = r / radialSegs;
      // Start from r = 0.36 (around central pedestal trunk) out to outerR = 1.18
      const rad = 0.34 + rn * (outerR - 0.34);
      for (let a = 0; a <= angularSegs; a++) {
        const ang = (a / angularSegs) * Math.PI * 2;
        const x = Math.cos(ang) * rad;
        const z = Math.sin(ang) * rad;
        verts.push(x, 0.02, z);
        uvs.push(0.5 + (x / (outerR * 2)), 0.5 + (z / (outerR * 2)));
      }
    }

    const stride = angularSegs + 1;
    for (let r = 0; r < radialSegs; r++) {
      for (let a = 0; a < angularSegs; a++) {
        const i0 = r * stride + a;
        const i1 = i0 + 1;
        const i2 = i0 + stride;
        const i3 = i2 + 1;
        indices.push(i0, i2, i1);
        indices.push(i1, i2, i3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Helper: Curved grass blade tuft BufferGeometry (smooth multi-blade cluster)
  function createGrassTuftGeometry() {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    let vOffset = 0;

    for (let b = 0; b < 3; b++) {
      const yaw = (b / 3) * Math.PI * 2 + 0.3;
      const lean = 0.16 + b * 0.04;
      const h = 0.34 + (b % 2) * 0.09;
      const w = 0.045;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);

      const segs = 4;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const taper = 1 - t * 0.88;
        const bend = t * t * lean;
        const py = t * h;
        for (let side = -1; side <= 1; side += 2) {
          const lx = side * w * taper;
          const lz = bend;
          const wx = lx * cosY - lz * sinY;
          const wz = lx * sinY + lz * cosY;
          positions.push(wx, py, wz);
          normals.push(-sinY * 0.3, 0.9, cosY * 0.3);
          uvs.push(side < 0 ? 0 : 1, t);
        }
      }
      for (let s = 0; s < segs; s++) {
        const i0 = vOffset + s * 2;
        indices.push(i0, i0 + 1, i0 + 2);
        indices.push(i0 + 1, i0 + 3, i0 + 2);
      }
      vOffset += (segs + 1) * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  class RiversideWorld {
    constructor(scene, matLib) {
      this.scene = scene;
      this.matLib = matLib;
      this.mats = matLib.materials;
      this.rng = global.SPBTextures.makeRng(20261228);

      this.dummy = new THREE.Object3D();
      this.pinGeos = createTurnedPinGeometries();

      this.activePinGroups = [];
      this.bumperGroups = [];
      this.progressMarkers = [];

      // Powder accumulation state
      this.powderParticles = [];
      this.nextPowderSlot = 0;
      this.totalPowderGrainsSpawned = 0;
      this.moundRadialSegs = 14;
      this.moundAngularSegs = 48;
      this.moundHeights = new Float32Array((this.moundRadialSegs + 1) * (this.moundAngularSegs + 1));

      // Pin pile accumulation state
      this.accumulatedPins = [];
      this.flyingToPilePins = [];
      this.pileRattleTimer = 0;

      // Critter & celebration animation state
      this.frogAlertTimer = 0;
      this.birdAlertTimer = 0;
      this.celebrationParticles = [];
      this.nextPetalSlot = 0;

      this._buildSkyAndTerrain();
      this._buildStreamsAndWater();
      this._buildBowlingLane();
      this._buildPolishingStation();
      this._buildStoneSelectionTray();
      this._buildPinCollectionPen();
      this._buildProgressRail();
      this._buildCritters();
      this._buildInstancedScenery();
      this._buildAimGuidePebbles();
    }

    _addAOContactShadow(parent, radiusX, radiusZ, yOffset, opacity) {
      const geo = new THREE.PlaneGeometry(radiusX * 2, (radiusZ || radiusX) * 2);
      geo.rotateX(-Math.PI * 0.5);
      const mat = opacity !== undefined ? this.mats.aoShadow.clone() : this.mats.aoShadow;
      if (opacity !== undefined) mat.opacity = opacity;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = yOffset || 0.008;
      mesh.renderOrder = 1;
      parent.add(mesh);
      return mesh;
    }

    _buildSkyAndTerrain() {
      // Sky gradient dome
      const skyGeo = new THREE.SphereGeometry(145, 32, 24);
      const sky = new THREE.Mesh(skyGeo, this.mats.skyDome);
      this.scene.add(sky);

      // Riverbed gravel floor beneath water & lane
      const bedGeo = new THREE.PlaneGeometry(110, 110, 48, 48);
      bedGeo.rotateX(-Math.PI * 0.5);
      const pos = bedGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        let y = -0.32;
        // Raise outer grassy banks beyond the left & right gutter streams (|x| > 4.6)
        const absX = Math.abs(x);
        if (absX > 4.4 && z > -14) {
          y = -0.32 + Math.min(1.45, (absX - 4.4) * 0.36);
        }
        // Raise foreground riverside work terrace (z > 3.9)
        if (z > 3.85) {
          const blend = Math.min(1, (z - 3.85) / 1.1);
          y = Math.max(y, -0.32 + blend * 0.48);
        }
        // Raise right-side pin collection terrace around x = +3.38, z = -7.15
        const dPen = Math.hypot((x - PIN_PEN_POS.x) * 0.75, (z - PIN_PEN_POS.z) * 0.55);
        if (dPen < 2.4) {
          y = Math.max(y, 0.14 * Math.cos((dPen / 2.4) * Math.PI * 0.5));
        }
        pos.setY(i, y);
      }
      bedGeo.computeVertexNormals();
      const bed = new THREE.Mesh(bedGeo, this.mats.cobbleGround);
      bed.receiveShadow = true;
      this.scene.add(bed);

      // Lush grassy riverbanks flanking left/right & distant rolling hills
      const hillConfigs = [
        { x: -9.8, y: -0.1, z: -4.0, rx: 5.5, ry: 1.4, rz: 19.0 },
        { x: 10.2, y: -0.1, z: -4.0, rx: 5.6, ry: 1.45, rz: 19.0 },
        { x: -11.0, y: 0.4, z: -26.0, rx: 14.0, ry: 4.4, rz: 8.5 },
        { x: 9.5, y: 0.5, z: -28.0, rx: 15.5, ry: 5.2, rz: 9.5 },
        { x: 0.0, y: 0.2, z: -33.0, rx: 20.0, ry: 6.0, rz: 10.0 }
      ];
      hillConfigs.forEach((hc) => {
        const hGeo = new THREE.SphereGeometry(1, 32, 24);
        hGeo.scale(hc.rx, hc.ry, hc.rz);
        const hMesh = new THREE.Mesh(hGeo, this.mats.grassBank);
        hMesh.position.set(hc.x, hc.y, hc.z);
        hMesh.receiveShadow = true;
        this.scene.add(hMesh);
      });
    }

    _buildStreamsAndWater() {
      // Real subdivided 3D water mesh flowing down left & right gutters and across far river
      this.waterGeo = new THREE.PlaneGeometry(36, 42, 64, 64);
      this.waterGeo.rotateX(-Math.PI * 0.5);
      const pos = this.waterGeo.attributes.position;
      this.waterBaseY = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        this.waterBaseY[i] = pos.getY(i);
      }
      this.waterMesh = new THREE.Mesh(this.waterGeo, this.mats.waterStream);
      this.waterMesh.position.set(0, -0.06, -9.5);
      this.waterMesh.receiveShadow = true;
      this.scene.add(this.waterMesh);
    }

    _buildBowlingLane() {
      this.laneGroup = new THREE.Group();
      this.scene.add(this.laneGroup);

      // Main beveled flagstone bowling lane deck (z: +3.85 to -10.6, width: 3.10)
      const laneLen = 14.55;
      const laneGeo = createBeveledSlabGeometry(3.10, laneLen, 0.34, 0.24, 0.065);
      const laneMesh = new THREE.Mesh(laneGeo, this.mats.slateLane);
      laneMesh.position.set(0, -0.02, -3.42);
      laneMesh.receiveShadow = true;
      laneMesh.castShadow = true;
      this.laneGroup.add(laneMesh);

      // Foreground stone workbench terrace slab under bowl & tray
      const deckGeo = createBeveledSlabGeometry(7.6, 3.3, 0.26, 0.45, 0.06);
      const deckMesh = new THREE.Mesh(deckGeo, this.mats.slateLane);
      deckMesh.position.set(-0.3, -0.02, 5.45);
      deckMesh.receiveShadow = true;
      this.laneGroup.add(deckMesh);

      // Carved stone launch threshold sill (z = 3.68) with 3 inlaid jade chevron pebbles pointing down-lane
      const sillGeo = createBeveledSlabGeometry(3.16, 0.42, 0.07, 0.12, 0.025);
      const sillMesh = new THREE.Mesh(sillGeo, this.mats.bumperRock);
      sillMesh.position.set(0, LANE_Y - 0.02, 3.72);
      sillMesh.receiveShadow = true;
      this.laneGroup.add(sillMesh);

      [-0.75, 0.0, 0.75].forEach((cx) => {
        const chev = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 18), this.mats.progressWetJade);
        chev.scale.set(0.85, 0.35, 1.45);
        chev.position.set(cx, LANE_Y + 0.045, 3.70);
        this.laneGroup.add(chev);
      });
    }

    _buildPolishingStation() {
      this.stationGroup = new THREE.Group();
      this.stationGroup.position.set(PEDESTAL_POS.x, 0.22, PEDESTAL_POS.z);
      this.scene.add(this.stationGroup);

      const { bowlGeo, pedestalGeo } = createPolishingStationGeometries();

      // Grounded AO shadow under wooden powder bowl
      this._addAOContactShadow(this.stationGroup, 1.56, 1.56, 0.01, 0.92);

      this.powderBowlMesh = new THREE.Mesh(bowlGeo, this.mats.bowlOak);
      this.powderBowlMesh.castShadow = true;
      this.powderBowlMesh.receiveShadow = true;
      this.stationGroup.add(this.powderBowlMesh);

      this.pedestalMesh = new THREE.Mesh(pedestalGeo, this.mats.pedestalBark);
      this.pedestalMesh.castShadow = true;
      this.pedestalMesh.receiveShadow = true;
      this.stationGroup.add(this.pedestalMesh);

      // Woven linen polishing cushion atop pedestal
      const padGeo = new THREE.CylinderGeometry(0.53, 0.56, 0.08, 36);
      const padMesh = new THREE.Mesh(padGeo, this.mats.linenPad);
      padMesh.position.y = 0.75;
      padMesh.receiveShadow = true;
      this.stationGroup.add(padMesh);

      // Hammered bronze band around pedestal top
      const ringGeo = new THREE.TorusGeometry(0.555, 0.036, 20, 48);
      ringGeo.rotateX(Math.PI * 0.5);
      const ringMesh = new THREE.Mesh(ringGeo, this.mats.bronzeBand);
      ringMesh.position.y = 0.71;
      ringMesh.castShadow = true;
      this.stationGroup.add(ringMesh);

      // Contact shadow directly under the active stone on the linen cushion
      this.activeStoneShadow = this._addAOContactShadow(this.stationGroup, 0.54, 0.54, 0.795, 0.85);

      // Multi-strata rising 3D stone powder mound inside the bowl!
      this.powderMoundGeo = createPowderMoundGeometry(this.moundRadialSegs, this.moundAngularSegs, 1.20);
      this.powderMoundMesh = new THREE.Mesh(this.powderMoundGeo, this.mats.powderMound);
      this.powderMoundMesh.position.y = 0.095;
      this.powderMoundMesh.receiveShadow = true;
      this.powderMoundMesh.castShadow = true;
      this.stationGroup.add(this.powderMoundMesh);

      // InstancedMesh for 1,800 colorful falling & settled stone powder grains
      const grainGeo = new THREE.SphereGeometry(0.032, 12, 10);
      this.powderParticlesMesh = new THREE.InstancedMesh(
        grainGeo,
        this.mats.powderParticles,
        POWDER_PARTICLE_CAPACITY
      );
      this.powderParticlesMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.powderParticlesMesh.castShadow = false;
      this.powderParticlesMesh.receiveShadow = true;

      const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
      const initCol = new THREE.Color(0xd98468);
      for (let i = 0; i < POWDER_PARTICLE_CAPACITY; i++) {
        this.powderParticlesMesh.setMatrixAt(i, zeroMat);
        this.powderParticlesMesh.setColorAt(i, initCol);
        this.powderParticles.push({
          active: false,
          settled: false,
          x: 0, y: 0, z: 0,
          vx: 0, vy: 0, vz: 0,
          scale: 1
        });
      }
      this.powderParticlesMesh.instanceMatrix.needsUpdate = true;
      if (this.powderParticlesMesh.instanceColor) {
        this.powderParticlesMesh.instanceColor.needsUpdate = true;
      }
      this.scene.add(this.powderParticlesMesh);
    }

    _buildStoneSelectionTray() {
      this.trayGroup = new THREE.Group();
      this.trayGroup.position.set(TRAY_POS.x, 0.22, TRAY_POS.z);
      this.scene.add(this.trayGroup);

      this._addAOContactShadow(this.trayGroup, 1.32, 0.96, 0.01, 0.88);

      const trayGeo = createBeveledSlabGeometry(2.24, 1.48, 0.16, 0.26, 0.045);
      const trayMesh = new THREE.Mesh(trayGeo, this.mats.bowlOak);
      trayMesh.castShadow = true;
      trayMesh.receiveShadow = true;
      this.trayGroup.add(trayMesh);

      const clothGeo = createBeveledSlabGeometry(1.96, 1.20, 0.05, 0.18, 0.02);
      const clothMesh = new THREE.Mesh(clothGeo, this.mats.linenPad);
      clothMesh.position.y = 0.14;
      clothMesh.receiveShadow = true;
      this.trayGroup.add(clothMesh);

      // 3 candidate slots with grounded AO contact shadows
      this.traySlotOffsets = [
        { x: -0.62, y: 0.44, z: -0.10, mineral: 'jasper' },
        { x: 0.0,   y: 0.44, z: 0.14,  mineral: 'chert' },
        { x: 0.62,  y: 0.44, z: -0.10, mineral: 'amber' }
      ];
      this.traySlotOffsets.forEach((slot) => {
        const sh = this._addAOContactShadow(this.trayGroup, 0.36, 0.36, 0.195, 0.82);
        sh.position.x = slot.x;
        sh.position.z = slot.z;
      });
    }

    _buildPinCollectionPen() {
      // Log-fenced enclosure on right bank where knocked pins accumulate up to 140+ pins!
      this.penGroup = new THREE.Group();
      this.penGroup.position.set(PIN_PEN_POS.x, PIN_PEN_POS.y, PIN_PEN_POS.z);
      this.scene.add(this.penGroup);

      this._addAOContactShadow(this.penGroup, 1.95, 1.95, 0.02, 0.90);

      // Floor stone disc inside pen
      const floorGeo = new THREE.CylinderGeometry(1.56, 1.66, 0.14, 32);
      const floorMesh = new THREE.Mesh(floorGeo, this.mats.slateLane);
      floorMesh.position.y = 0.06;
      floorMesh.receiveShadow = true;
      this.penGroup.add(floorMesh);

      // 10 carved log posts + 2 bronze hoop rings forming a cozy wooden basket pen
      const postPts = [
        new THREE.Vector2(0.001, 0.0),
        new THREE.Vector2(0.11, 0.0),
        new THREE.Vector2(0.095, 0.52),
        new THREE.Vector2(0.07, 0.60),
        new THREE.Vector2(0.001, 0.62)
      ];
      const postGeo = new THREE.LatheGeometry(postPts, 24);
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        // Leave slightly lower opening facing the lane on the left side
        const hScale = (Math.cos(ang) < -0.55) ? 0.58 : 1.0;
        const post = new THREE.Mesh(postGeo, this.mats.pedestalBark);
        post.position.set(Math.cos(ang) * 1.48, 0.08, Math.sin(ang) * 1.48);
        post.scale.y = hScale;
        post.castShadow = true;
        post.receiveShadow = true;
        this.penGroup.add(post);
      }

      [0.24, 0.44].forEach((ry) => {
        const hoopGeo = new THREE.TorusGeometry(1.48, 0.032, 16, 48);
        hoopGeo.rotateX(Math.PI * 0.5);
        const hoop = new THREE.Mesh(hoopGeo, this.mats.bronzeBand);
        hoop.position.y = ry;
        hoop.castShadow = true;
        this.penGroup.add(hoop);
      });

      // Invisible generous tap collider sphere for rattling the accumulated pin mountain
      this.penHitCollider = new THREE.Mesh(
        new THREE.SphereGeometry(1.85, 16, 12),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      this.penHitCollider.position.set(PIN_PEN_POS.x, PIN_PEN_POS.y + 0.8, PIN_PEN_POS.z);
      this.scene.add(this.penHitCollider);

      // 3 synchronized InstancedMeshes for accumulated fallen pins (140 capacity)
      this.accBodyMesh = new THREE.InstancedMesh(this.pinGeos.bodyGeo, this.mats.pinBody, ACCUMULATED_PIN_CAPACITY);
      this.accCollarMesh = new THREE.InstancedMesh(this.pinGeos.collarGeo, this.mats.pinCollar, ACCUMULATED_PIN_CAPACITY);
      this.accCapMesh = new THREE.InstancedMesh(this.pinGeos.capGeo, this.mats.pinAcornCap, ACCUMULATED_PIN_CAPACITY);

      [this.accBodyMesh, this.accCollarMesh, this.accCapMesh].forEach((im) => {
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.castShadow = true;
        im.receiveShadow = true;
        const zero = new THREE.Matrix4().makeScale(0, 0, 0);
        for (let i = 0; i < ACCUMULATED_PIN_CAPACITY; i++) {
          im.setMatrixAt(i, zero);
        }
        im.instanceMatrix.needsUpdate = true;
        this.scene.add(im);
      });
    }

    _buildProgressRail() {
      // 9 river stone markers on left lane curb (3 groups of 3 = Stage 1, 2, 3)
      const railGroup = new THREE.Group();
      railGroup.position.set(-1.95, 0.10, -2.0);
      this.scene.add(railGroup);

      const logGeo = new THREE.CylinderGeometry(0.14, 0.16, 8.2, 24);
      logGeo.rotateX(Math.PI * 0.5);
      const logMesh = new THREE.Mesh(logGeo, this.mats.pedestalBark);
      logMesh.position.y = 0.12;
      logMesh.castShadow = true;
      logMesh.receiveShadow = true;
      railGroup.add(logMesh);

      const markerGeo = new THREE.SphereGeometry(0.15, 28, 24);
      markerGeo.scale(1.0, 0.68, 1.15);

      for (let i = 0; i < PROGRESS_STONE_COUNT; i++) {
        const stageGroup = Math.floor(i / 3);
        const inStage = i % 3;
        const zLocal = 3.3 - (stageGroup * 2.75 + inStage * 0.68);
        const m = new THREE.Mesh(markerGeo, this.mats.progressDry);
        m.position.set(0, 0.29, zLocal);
        m.castShadow = true;
        m.receiveShadow = true;
        railGroup.add(m);
        this.progressMarkers.push(m);
      }
    }

    _buildCritters() {
      // Left bank comical wooden frog on mossy boulder (reacts to left stream gutter & strikes)
      this.frogBasePos = { x: -3.25, y: 0.26, z: -3.4 };
      const frogRock = new THREE.Mesh(new THREE.SphereGeometry(0.62, 28, 24), this.mats.bumperRock);
      frogRock.scale.set(1.15, 0.55, 1.05);
      frogRock.position.set(this.frogBasePos.x, 0.02, this.frogBasePos.z);
      frogRock.receiveShadow = true;
      frogRock.castShadow = true;
      this.scene.add(frogRock);

      this.frogGroup = new THREE.Group();
      this.frogGroup.position.set(this.frogBasePos.x, this.frogBasePos.y, this.frogBasePos.z);
      this.frogGroup.rotation.y = 0.85;
      this.scene.add(this.frogGroup);
      this._addAOContactShadow(this.frogGroup, 0.34, 0.34, 0.01, 0.78);

      const fBody = new THREE.Mesh(new THREE.SphereGeometry(0.26, 28, 24), this.mats.frogBody);
      fBody.scale.set(1.12, 0.88, 1.05);
      fBody.position.y = 0.22;
      fBody.castShadow = true;
      this.frogGroup.add(fBody);

      const fBelly = new THREE.Mesh(new THREE.SphereGeometry(0.20, 24, 20), this.mats.critterEyeBelly);
      fBelly.position.set(0, 0.19, 0.09);
      this.frogGroup.add(fBelly);

      [-0.12, 0.12].forEach((ex) => {
        const eyeDome = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 20), this.mats.critterEyeBelly);
        eyeDome.position.set(ex, 0.43, 0.10);
        this.frogGroup.add(eyeDome);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.042, 18, 16), this.mats.pedestalBark);
        pupil.position.set(ex, 0.44, 0.165);
        this.frogGroup.add(pupil);
      });

      // Right bank comical bluebird on carved stump (reacts to right stream gutter & strikes)
      this.birdBasePos = { x: 3.15, y: 0.34, z: -2.6 };
      const birdStump = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.52, 28), this.mats.pedestalBark);
      birdStump.position.set(this.birdBasePos.x, 0.08, this.birdBasePos.z);
      birdStump.castShadow = true;
      birdStump.receiveShadow = true;
      this.scene.add(birdStump);

      this.birdGroup = new THREE.Group();
      this.birdGroup.position.set(this.birdBasePos.x, this.birdBasePos.y, this.birdBasePos.z);
      this.birdGroup.rotation.y = -0.95;
      this.scene.add(this.birdGroup);
      this._addAOContactShadow(this.birdGroup, 0.28, 0.28, 0.01, 0.78);

      const bBody = new THREE.Mesh(new THREE.SphereGeometry(0.23, 28, 24), this.mats.birdBody);
      bBody.scale.set(0.95, 1.05, 1.18);
      bBody.position.y = 0.23;
      bBody.castShadow = true;
      this.birdGroup.add(bBody);

      this.birdWings = [];
      [-1, 1].forEach((side) => {
        const wing = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 18), this.mats.birdBody);
        wing.scale.set(0.35, 0.75, 1.25);
        wing.position.set(side * 0.22, 0.25, -0.02);
        this.birdGroup.add(wing);
        this.birdWings.push({ mesh: wing, side });

        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 18, 16), this.mats.pedestalBark);
        eye.position.set(side * 0.14, 0.32, 0.18);
        this.birdGroup.add(eye);
      });

      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 24), this.mats.aimPebble);
      beak.rotation.x = Math.PI * 0.5;
      beak.position.set(0, 0.28, 0.30);
      this.birdGroup.add(beak);
    }

    _buildInstancedScenery() {
      // 1. 420 River pebbles across riverbed & shoreline
      const pebGeo = new THREE.SphereGeometry(0.16, 24, 20);
      this.riverPebblesMesh = new THREE.InstancedMesh(pebGeo, this.mats.riverPebbles, RIVER_PEBBLE_COUNT);
      this.riverPebblesMesh.receiveShadow = true;
      this.riverPebblesMesh.castShadow = true;

      const pebPalette = [
        new THREE.Color(0x8e9aa2),
        new THREE.Color(0xa68c74),
        new THREE.Color(0x6d828f),
        new THREE.Color(0xb8a58a),
        new THREE.Color(0x7c8778)
      ];

      for (let i = 0; i < RIVER_PEBBLE_COUNT; i++) {
        let px = (this.rng() - 0.5) * 22;
        let pz = 7.5 - this.rng() * 26;
        // Keep clear of the raised lane surface while lining its edges & streams
        if (Math.abs(px) < 1.65 && pz < 4.0 && pz > -10.8) {
          px = (px >= 0 ? 1 : -1) * (1.72 + this.rng() * 3.8);
        }
        if (pz > 3.7 && Math.abs(px + 0.3) < 4.0) {
          pz = 7.2 + this.rng() * 2.2;
        }
        let py = -0.26;
        if (Math.abs(px) > 4.5 && pz > -14) {
          py = -0.22 + Math.min(1.2, (Math.abs(px) - 4.5) * 0.34);
        }
        this.dummy.position.set(px, py, pz);
        this.dummy.rotation.set(this.rng() * 0.4, this.rng() * Math.PI * 2, this.rng() * 0.4);
        const s = 0.55 + this.rng() * 1.45;
        this.dummy.scale.set(s * (0.9 + this.rng() * 0.4), s * 0.52, s * (0.9 + this.rng() * 0.4));
        this.dummy.updateMatrix();
        this.riverPebblesMesh.setMatrixAt(i, this.dummy.matrix);
        this.riverPebblesMesh.setColorAt(i, pebPalette[i % pebPalette.length]);
      }
      this.riverPebblesMesh.instanceMatrix.needsUpdate = true;
      if (this.riverPebblesMesh.instanceColor) this.riverPebblesMesh.instanceColor.needsUpdate = true;
      this.scene.add(this.riverPebblesMesh);

      // 2. 260 Grass tufts swaying along both mossy riverbanks
      const grassGeo = createGrassTuftGeometry();
      this.grassTuftsMesh = new THREE.InstancedMesh(grassGeo, this.mats.grassTufts, GRASS_TUFT_COUNT);
      this.grassTuftsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.grassBaseTransforms = [];

      for (let i = 0; i < GRASS_TUFT_COUNT; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const gx = side * (4.55 + this.rng() * 6.5);
        const gz = 6.5 - this.rng() * 25.0;
        const gy = -0.24 + Math.min(1.38, (Math.abs(gx) - 4.4) * 0.35);
        const scale = 0.75 + this.rng() * 0.95;
        const yaw = this.rng() * Math.PI * 2;
        this.grassBaseTransforms.push({ x: gx, y: gy, z: gz, scale, yaw, phase: this.rng() * Math.PI * 2 });
      }
      this.scene.add(this.grassTuftsMesh);

      // 3. 120 Celebration petals & water splash droplets InstancedMesh
      const petalGeo = new THREE.SphereGeometry(0.075, 16, 14);
      petalGeo.scale(1.1, 0.45, 1.4);
      this.celebrationPetalsMesh = new THREE.InstancedMesh(
        petalGeo,
        this.mats.celebrationPetal,
        CELEBRATION_PETAL_COUNT
      );
      this.celebrationPetalsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      const defCol = new THREE.Color(0xffb49a);
      for (let i = 0; i < CELEBRATION_PETAL_COUNT; i++) {
        this.celebrationPetalsMesh.setMatrixAt(i, zero);
        this.celebrationPetalsMesh.setColorAt(i, defCol);
        this.celebrationParticles.push({
          active: false,
          x: 0, y: 0, z: 0,
          vx: 0, vy: 0, vz: 0,
          life: 0, maxLife: 1,
          rot: 0, scale: 1
        });
      }
      this.celebrationPetalsMesh.instanceMatrix.needsUpdate = true;
      this.scene.add(this.celebrationPetalsMesh);
    }

    _buildAimGuidePebbles() {
      const aimGeo = new THREE.SphereGeometry(0.085, 24, 18);
      aimGeo.scale(1.0, 0.55, 1.25);
      this.aimGuidePebblesMesh = new THREE.InstancedMesh(aimGeo, this.mats.aimPebble, AIM_PEBBLE_COUNT);
      this.aimGuidePebblesMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.hideAimGuide();
      this.scene.add(this.aimGuidePebblesMesh);
    }

    updateAimGuide(points, timeSec) {
      const warmCol = new THREE.Color(0xf6d36b);
      const splashCol = new THREE.Color(0x7cc8e8);
      for (let i = 0; i < AIM_PEBBLE_COUNT; i++) {
        const pt = points[i];
        if (!pt) {
          this.dummy.scale.set(0, 0, 0);
        } else {
          const fade = 1 - (i / AIM_PEBBLE_COUNT) * 0.55;
          const bob = Math.sin(timeSec * 5.5 - i * 0.45) * 0.03;
          this.dummy.position.set(pt.x, LANE_Y + 0.07 + pt.y * 0.6 + bob, pt.z);
          this.dummy.rotation.set(0, 0, 0);
          const s = fade * (pt.inGutter ? 0.65 : 1.0);
          this.dummy.scale.set(s, s, s);
          this.aimGuidePebblesMesh.setColorAt(i, pt.inGutter ? splashCol : warmCol);
        }
        this.dummy.updateMatrix();
        this.aimGuidePebblesMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.aimGuidePebblesMesh.instanceMatrix.needsUpdate = true;
      if (this.aimGuidePebblesMesh.instanceColor) {
        this.aimGuidePebblesMesh.instanceColor.needsUpdate = true;
      }
    }

    hideAimGuide() {
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < AIM_PEBBLE_COUNT; i++) {
        this.aimGuidePebblesMesh.setMatrixAt(i, zero);
      }
      this.aimGuidePebblesMesh.instanceMatrix.needsUpdate = true;
    }

    // Build active pins & river bumper rocks on the lane for a set
    setupLaneSet(pinsData, bumpersData) {
      // Clear previous active meshes
      this.activePinGroups.forEach((g) => this.scene.remove(g.root));
      this.activePinGroups = [];
      this.bumperGroups.forEach((b) => this.scene.remove(b));
      this.bumperGroups = [];

      // Spawn bumper river rocks (Stage 2 & 3)
      (bumpersData || []).forEach((bmp) => {
        const g = new THREE.Group();
        g.position.set(bmp.x, LANE_Y, bmp.z);
        this._addAOContactShadow(g, bmp.r * 1.28, bmp.r * 1.28, 0.01, 0.90);

        const rGeo = new THREE.SphereGeometry(bmp.r, 32, 24);
        const pos = rGeo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const vx = pos.getX(i);
          const vy = pos.getY(i);
          const vz = pos.getZ(i);
          const und = 1 + 0.08 * Math.sin(vx * 7 + vz * 5) * Math.cos(vy * 6);
          pos.setXYZ(i, vx * und, vy * 0.68 * und, vz * und);
        }
        rGeo.computeVertexNormals();
        const rMesh = new THREE.Mesh(rGeo, this.mats.bumperRock);
        rMesh.position.y = bmp.r * 0.44;
        rMesh.castShadow = true;
        rMesh.receiveShadow = true;
        g.add(rMesh);

        this.scene.add(g);
        this.bumperGroups.push(g);
      });

      // Spawn turned wooden acorn bowling pins
      pinsData.forEach((p) => {
        const root = new THREE.Group();
        root.position.set(p.x, LANE_Y, p.z);

        const shadow = this._addAOContactShadow(root, 0.27, 0.27, 0.008, 0.86);

        const pivot = new THREE.Group();
        const body = new THREE.Mesh(this.pinGeos.bodyGeo, this.mats.pinBody);
        const collar = new THREE.Mesh(this.pinGeos.collarGeo, this.mats.pinCollar);
        const cap = new THREE.Mesh(this.pinGeos.capGeo, this.mats.pinAcornCap);
        body.castShadow = cap.castShadow = true;
        body.receiveShadow = cap.receiveShadow = true;
        pivot.add(body, collar, cap);
        root.add(pivot);

        this.scene.add(root);
        this.activePinGroups.push({
          id: p.id,
          x: p.x,
          z: p.z,
          standing: true,
          root,
          pivot,
          shadow
        });
      });
    }

    syncPinsFromSimulation(simPins) {
      for (let i = 0; i < simPins.length; i++) {
        const sp = simPins[i];
        const pg = this.activePinGroups.find((g) => g.id === sp.id);
        if (!pg) continue;
        pg.root.position.set(sp.x, LANE_Y, sp.z);
        if (sp.tiltAngle > 0.001) {
          const axLen = Math.hypot(sp.tiltAxisX, sp.tiltAxisZ) || 1;
          const axis = new THREE.Vector3(sp.tiltAxisX / axLen, 0, sp.tiltAxisZ / axLen);
          pg.pivot.setRotationFromAxisAngle(axis, sp.tiltAngle);
          pg.pivot.position.y = Math.sin(sp.tiltAngle) * 0.16;
          pg.shadow.material.opacity = Math.max(0.22, 0.86 - sp.tiltAngle * 0.35);
        }
      }
    }

    // Transfer knocked pins from lane into the permanent Accumulated Pin Pile!
    collectFallenPinsToPile(fallenSimPins) {
      const fallenIds = new Set(fallenSimPins.map((p) => p.id));
      const remaining = [];

      this.activePinGroups.forEach((pg) => {
        if (fallenIds.has(pg.id)) {
          const sp = fallenSimPins.find((f) => f.id === pg.id);
          const slotIdx = this.accumulatedPins.length;
          // Target spot inside the log collection pen, stacking higher as pile grows!
          const layer = Math.floor(slotIdx / 16);
          const ringIdx = slotIdx % 16;
          const goldenAng = slotIdx * 2.39996;
          const rad = Math.min(1.18, 0.22 + Math.sqrt(ringIdx / 16) * 0.96) * (1 - layer * 0.06);
          const tx = PIN_PEN_POS.x + Math.cos(goldenAng) * Math.max(0.12, rad);
          const tz = PIN_PEN_POS.z + Math.sin(goldenAng) * Math.max(0.12, rad);
          const ty = PIN_PEN_POS.y + 0.22 + layer * 0.21 + (slotIdx % 3) * 0.04;

          const targetQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(
            (this.rng() - 0.5) * 1.85 + Math.PI * 0.42,
            this.rng() * Math.PI * 2,
            (this.rng() - 0.5) * 1.85
          ));

          this.flyingToPilePins.push({
            group: pg.root,
            startX: sp ? sp.x : pg.x,
            startY: LANE_Y + 0.15,
            startZ: sp ? sp.z : pg.z,
            targetX: tx,
            targetY: ty,
            targetZ: tz,
            targetQuat,
            t: 0,
            duration: 0.48 + (slotIdx % 5) * 0.05
          });
        } else {
          remaining.push(pg);
        }
      });

      this.activePinGroups = remaining;
    }

    _commitPinToInstancedPile(pInfo) {
      this.scene.remove(pInfo.group);
      const idx = this.accumulatedPins.length % ACCUMULATED_PIN_CAPACITY;
      const entry = {
        idx,
        x: pInfo.targetX,
        y: pInfo.targetY,
        z: pInfo.targetZ,
        quat: pInfo.targetQuat,
        seed: this.rng() * Math.PI * 2
      };
      if (this.accumulatedPins.length < ACCUMULATED_PIN_CAPACITY) {
        this.accumulatedPins.push(entry);
      } else {
        this.accumulatedPins[idx] = entry;
      }
      this._refreshAccumulatedPinMatrix(entry, 0);
      this.accBodyMesh.instanceMatrix.needsUpdate = true;
      this.accCollarMesh.instanceMatrix.needsUpdate = true;
      this.accCapMesh.instanceMatrix.needsUpdate = true;
    }

    _refreshAccumulatedPinMatrix(entry, rattleAmp) {
      const d = this.dummy;
      const hop = rattleAmp > 0 ? Math.abs(Math.sin(rattleAmp * 16 + entry.seed)) * 0.18 * rattleAmp : 0;
      d.position.set(entry.x, entry.y + hop, entry.z);
      d.quaternion.copy(entry.quat);
      if (rattleAmp > 0) {
        d.rotateZ(Math.sin(rattleAmp * 22 + entry.seed) * 0.24 * rattleAmp);
      }
      d.scale.set(0.92, 0.92, 0.92);
      d.updateMatrix();
      this.accBodyMesh.setMatrixAt(entry.idx, d.matrix);
      this.accCollarMesh.setMatrixAt(entry.idx, d.matrix);
      this.accCapMesh.setMatrixAt(entry.idx, d.matrix);
    }

    triggerPileRattle() {
      if (this.accumulatedPins.length === 0) return false;
      this.pileRattleTimer = 1.0;
      return true;
    }

    // Spawn 4..8 colorful mineral powder particles per stroke + raise heightfield strata mound!
    // (State Propagation Chain B: Stone A polish -> Falling Powder B -> Rising Strata Mound C)
    emitStonePowderStroke(mineralDef, worldOrigin, strokesAdded) {
      let grainsSpawned = 0;
      const color = new THREE.Color(mineralDef.powderHex);

      for (let s = 0; s < strokesAdded; s++) {
        // Exact 4..8 grains per stroke matching 核の指示文!
        const count = 4 + Math.floor(this.rng() * 5);
        grainsSpawned += count;

        for (let k = 0; k < count; k++) {
          const slot = this.nextPowderSlot % POWDER_PARTICLE_CAPACITY;
          this.nextPowderSlot++;
          this.totalPowderGrainsSpawned++;

          const ang = this.rng() * Math.PI * 2;
          const speedR = 0.65 + this.rng() * 1.15;
          const p = this.powderParticles[slot];
          p.active = true;
          p.settled = false;
          p.x = worldOrigin.x + Math.cos(ang) * 0.34;
          p.y = worldOrigin.y - 0.08 + (this.rng() - 0.5) * 0.16;
          p.z = worldOrigin.z + Math.sin(ang) * 0.34;
          p.vx = Math.cos(ang) * speedR;
          p.vy = 0.25 + this.rng() * 0.65;
          p.vz = Math.sin(ang) * speedR;
          p.scale = 0.72 + this.rng() * 0.75;
          p.hex = mineralDef.powderHex;

          this.powderParticlesMesh.setColorAt(slot, color);
        }
      }

      if (this.powderParticlesMesh.instanceColor) {
        this.powderParticlesMesh.instanceColor.needsUpdate = true;
      }
      return grainsSpawned;
    }

    _elevatePowderMoundAt(worldX, worldZ, mineralHex) {
      const lx = worldX - PEDESTAL_POS.x;
      const lz = worldZ - PEDESTAL_POS.z;
      const rad = Math.hypot(lx, lz);
      if (rad < 0.30 || rad > 1.22) return 0.35;

      const ang = (Math.atan2(lz, lx) + Math.PI * 2) % (Math.PI * 2);
      const rNorm = Math.max(0, Math.min(1, (rad - 0.34) / (1.20 - 0.34)));
      const aNorm = ang / (Math.PI * 2);

      const rCenter = Math.round(rNorm * this.moundRadialSegs);
      const aCenter = Math.round(aNorm * this.moundAngularSegs) % this.moundAngularSegs;
      const stride = this.moundAngularSegs + 1;

      const posAttr = this.powderMoundGeo.attributes.position;
      let peakLocal = 0.02;

      for (let dr = -2; dr <= 2; dr++) {
        const rr = rCenter + dr;
        if (rr < 1 || rr >= this.moundRadialSegs) continue;
        for (let da = -3; da <= 3; da++) {
          const aa = (aCenter + da + this.moundAngularSegs) % this.moundAngularSegs;
          const falloff = Math.exp(-(dr * dr * 0.45 + da * da * 0.22));
          const idx = rr * stride + aa;
          this.moundHeights[idx] = Math.min(0.42, this.moundHeights[idx] + 0.0052 * falloff);
          const newY = 0.02 + this.moundHeights[idx];
          posAttr.setY(idx, newY);
          if (aa === 0) {
            const seamIdx = rr * stride + this.moundAngularSegs;
            this.moundHeights[seamIdx] = this.moundHeights[idx];
            posAttr.setY(seamIdx, newY);
          }
          if (newY > peakLocal) peakLocal = newY;
        }
      }

      posAttr.needsUpdate = true;
      this.powderMoundGeo.computeVertexNormals();

      // Paint mineral stratum ring onto the mound texture periodically
      if (this.totalPowderGrainsSpawned % 6 === 0 && this.matLib.texSets.powderStrata.addPowderRing) {
        this.matLib.texSets.powderStrata.addPowderRing(mineralHex, 0.35 + rNorm * 0.65);
      }

      return 0.22 + 0.095 + peakLocal;
    }

    updateProgressStones(clearedSetsCount) {
      for (let i = 0; i < this.progressMarkers.length; i++) {
        const cleared = i < clearedSetsCount;
        this.progressMarkers[i].material = cleared ? this.mats.progressWetJade : this.mats.progressDry;
        const s = cleared ? 1.18 : 1.0;
        this.progressMarkers[i].scale.set(s, s, s);
      }
    }

    spawnSplashOrCelebration(worldX, worldY, worldZ, isWaterSplash, count) {
      const n = count || 28;
      const waterCols = [new THREE.Color(0x9be2ff), new THREE.Color(0xd8f6ff), new THREE.Color(0x6ec4e8)];
      const strikeCols = [new THREE.Color(0xff9e80), new THREE.Color(0xffdf72), new THREE.Color(0x88e6b6), new THREE.Color(0x9ad8ff)];
      const palette = isWaterSplash ? waterCols : strikeCols;

      for (let i = 0; i < n; i++) {
        const slot = this.nextPetalSlot % CELEBRATION_PETAL_COUNT;
        this.nextPetalSlot++;
        const p = this.celebrationParticles[slot];
        const ang = this.rng() * Math.PI * 2;
        const spd = (isWaterSplash ? 1.2 : 2.2) + this.rng() * 2.4;
        p.active = true;
        p.x = worldX + (this.rng() - 0.5) * 0.4;
        p.y = worldY + 0.15;
        p.z = worldZ + (this.rng() - 0.5) * 0.4;
        p.vx = Math.cos(ang) * spd;
        p.vy = (isWaterSplash ? 2.6 : 3.8) + this.rng() * 2.6;
        p.vz = Math.sin(ang) * spd;
        p.life = 0;
        p.maxLife = 0.85 + this.rng() * 0.55;
        p.rot = this.rng() * Math.PI * 2;
        p.scale = isWaterSplash ? (0.65 + this.rng() * 0.6) : (0.95 + this.rng() * 0.85);
        this.celebrationPetalsMesh.setColorAt(slot, palette[i % palette.length]);
      }
      if (this.celebrationPetalsMesh.instanceColor) {
        this.celebrationPetalsMesh.instanceColor.needsUpdate = true;
      }
    }

    triggerCritterReaction(side) {
      if (side < 0) {
        this.frogAlertTimer = 1.45;
      } else if (side > 0) {
        this.birdAlertTimer = 1.45;
      } else {
        this.frogAlertTimer = 1.6;
        this.birdAlertTimer = 1.6;
      }
    }

    update(dt, timeSec) {
      // 1. Animate river stream ripples & texture flow
      const wMap = this.mats.waterStream.map;
      const wBump = this.mats.waterStream.bumpMap;
      const wRough = this.mats.waterStream.roughnessMap;
      if (wMap) wMap.offset.y -= dt * 0.22;
      if (wBump) wBump.offset.y -= dt * 0.22;
      if (wRough) wRough.offset.y -= dt * 0.22;

      const wPos = this.waterGeo.attributes.position;
      for (let i = 0; i < wPos.count; i++) {
        const wx = wPos.getX(i);
        const wz = wPos.getZ(i);
        const wave = Math.sin(wx * 1.4 + timeSec * 2.4) * 0.025 + Math.cos(wz * 1.1 - timeSec * 2.9) * 0.022;
        wPos.setY(i, this.waterBaseY[i] + wave);
      }
      wPos.needsUpdate = true;

      // 2. Sway riverbank grass tufts continuously
      for (let i = 0; i < GRASS_TUFT_COUNT; i++) {
        const g = this.grassBaseTransforms[i];
        this.dummy.position.set(g.x, g.y, g.z);
        const sway = Math.sin(timeSec * 2.1 + g.phase + g.z * 0.3) * 0.14;
        this.dummy.rotation.set(sway, g.yaw, sway * 0.6);
        this.dummy.scale.set(g.scale, g.scale, g.scale);
        this.dummy.updateMatrix();
        this.grassTuftsMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.grassTuftsMesh.instanceMatrix.needsUpdate = true;

      // 3. Update falling stone powder grains -> settle onto rising powder mound!
      let powderDirty = false;
      for (let i = 0; i < POWDER_PARTICLE_CAPACITY; i++) {
        const p = this.powderParticles[i];
        if (!p.active || p.settled) continue;
        powderDirty = true;

        p.vy -= 9.8 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vx *= 0.94;
        p.vz *= 0.94;

        // Constrain inside wooden powder basin radius (~1.16 around pedestal)
        const dx = p.x - PEDESTAL_POS.x;
        const dz = p.z - PEDESTAL_POS.z;
        const r = Math.hypot(dx, dz);
        if (r < 0.44 && r > 0.001) {
          p.x = PEDESTAL_POS.x + (dx / r) * 0.45;
          p.z = PEDESTAL_POS.z + (dz / r) * 0.45;
        } else if (r > 1.15) {
          p.x = PEDESTAL_POS.x + (dx / r) * 1.14;
          p.z = PEDESTAL_POS.z + (dz / r) * 1.14;
        }

        if (p.y <= 0.42) {
          const surfaceY = this._elevatePowderMoundAt(p.x, p.z, p.hex || 0xc95f3c);
          p.y = surfaceY + 0.014;
          p.settled = true;
        }

        this.dummy.position.set(p.x, p.y, p.z);
        this.dummy.rotation.set(i * 0.7, i * 1.3, 0);
        this.dummy.scale.set(p.scale, p.scale * 0.65, p.scale);
        this.dummy.updateMatrix();
        this.powderParticlesMesh.setMatrixAt(i, this.dummy.matrix);
      }
      if (powderDirty) {
        this.powderParticlesMesh.instanceMatrix.needsUpdate = true;
      }

      // 4. Animate knocked pins flying into the Accumulated Pin Pile pen
      for (let i = this.flyingToPilePins.length - 1; i >= 0; i--) {
        const fp = this.flyingToPilePins[i];
        fp.t += dt / fp.duration;
        if (fp.t >= 1) {
          this._commitPinToInstancedPile(fp);
          this.flyingToPilePins.splice(i, 1);
        } else {
          const u = fp.t;
          const arc = Math.sin(u * Math.PI) * 1.65;
          fp.group.position.set(
            fp.startX + (fp.targetX - fp.startX) * u,
            fp.startY + (fp.targetY - fp.startY) * u + arc,
            fp.startZ + (fp.targetZ - fp.startZ) * u
          );
          fp.group.rotation.x += dt * 7.5;
          fp.group.rotation.z += dt * 5.2;
        }
      }

      // 5. Animate Pin Pile rattle when tapped
      if (this.pileRattleTimer > 0) {
        this.pileRattleTimer = Math.max(0, this.pileRattleTimer - dt * 1.8);
        for (let i = 0; i < this.accumulatedPins.length; i++) {
          this._refreshAccumulatedPinMatrix(this.accumulatedPins[i], this.pileRattleTimer);
        }
        this.accBodyMesh.instanceMatrix.needsUpdate = true;
        this.accCollarMesh.instanceMatrix.needsUpdate = true;
        this.accCapMesh.instanceMatrix.needsUpdate = true;
      }

      // 6. Animate comical frog & bluebird idle breathing + alert jumps
      if (this.frogAlertTimer > 0) {
        this.frogAlertTimer = Math.max(0, this.frogAlertTimer - dt);
        const hop = Math.abs(Math.sin(this.frogAlertTimer * 10.5)) * 0.48;
        this.frogGroup.position.y = this.frogBasePos.y + hop;
        this.frogGroup.rotation.y = 0.85 + Math.sin(this.frogAlertTimer * 14) * 0.55;
      } else {
        this.frogGroup.position.y = this.frogBasePos.y + Math.sin(timeSec * 2.2) * 0.015;
        this.frogGroup.rotation.y = 0.85 + Math.sin(timeSec * 1.1) * 0.08;
      }

      if (this.birdAlertTimer > 0) {
        this.birdAlertTimer = Math.max(0, this.birdAlertTimer - dt);
        const hop = Math.abs(Math.sin(this.birdAlertTimer * 12.0)) * 0.44;
        this.birdGroup.position.y = this.birdBasePos.y + hop;
        const flap = Math.sin(this.birdAlertTimer * 26) * 0.75;
        this.birdWings.forEach((w) => { w.mesh.rotation.z = w.side * (0.4 + flap); });
      } else {
        this.birdGroup.position.y = this.birdBasePos.y + Math.cos(timeSec * 2.6) * 0.015;
        this.birdGroup.rotation.y = -0.95 + Math.cos(timeSec * 1.4) * 0.10;
        this.birdWings.forEach((w) => { w.mesh.rotation.z = 0; });
      }

      // 7. Update celebration petals / water droplets
      let petalsDirty = false;
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < CELEBRATION_PETAL_COUNT; i++) {
        const cp = this.celebrationParticles[i];
        if (!cp.active) continue;
        petalsDirty = true;
        cp.life += dt;
        if (cp.life >= cp.maxLife) {
          cp.active = false;
          this.celebrationPetalsMesh.setMatrixAt(i, zero);
          continue;
        }
        cp.vy -= 8.2 * dt;
        cp.x += cp.vx * dt;
        cp.y += cp.vy * dt;
        cp.z += cp.vz * dt;
        cp.rot += dt * 6;
        const fade = 1 - cp.life / cp.maxLife;
        this.dummy.position.set(cp.x, Math.max(-0.05, cp.y), cp.z);
        this.dummy.rotation.set(cp.rot, cp.rot * 0.7, 0);
        const s = cp.scale * fade;
        this.dummy.scale.set(s, s, s);
        this.dummy.updateMatrix();
        this.celebrationPetalsMesh.setMatrixAt(i, this.dummy.matrix);
      }
      if (petalsDirty) {
        this.celebrationPetalsMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  global.SPBWorld = {
    POWDER_PARTICLE_CAPACITY,
    RIVER_PEBBLE_COUNT,
    GRASS_TUFT_COUNT,
    ACCUMULATED_PIN_CAPACITY,
    CELEBRATION_PETAL_COUNT,
    AIM_PEBBLE_COUNT,
    PROGRESS_STONE_COUNT,
    LANE_Y,
    PEDESTAL_POS,
    TRAY_POS,
    PIN_PEN_POS,
    RiversideWorld
  };
})(window);
