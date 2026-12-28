/* ============================================================================
 * geometries_entities.js
 * - Smooth Beveled RoundedBox, LatheGeometry, High-Segment Spheres & Cylinders
 *   (Zero raw BoxGeometry or low-poly spheres on main objects)
 * - 3D Character Builders (Townsfolk + Walking Snowman Coating, Shiba Dog,
 *   Tricycle Rider, Sled Kid)
 * - Architecture & Props (Cozy Cottages, Doorway Overload Snow-Plug Mound,
 *   Kamakura Snow Domes, 3D Snowmen, Wooden-Handled Steel Snow Shovel)
 * - InstancedMesh Scenery (Snow-Laden Pines, Cedar Fences, River Stones, AO Discs)
 * ============================================================================ */
(function (global) {
  'use strict';

  const geoCache = {};

  // Smooth beveled RoundedBoxGeometry centered at origin with normalized box-projected UVs
  function createRoundedBox(w, h, d, radius, segments) {
    const seg = segments || 4;
    const r = Math.min(radius || 0.08, w * 0.42, h * 0.42, d * 0.42);
    const key = [w.toFixed(3), h.toFixed(3), d.toFixed(3), r.toFixed(3), seg].join('_');
    if (geoCache[key]) return geoCache[key];

    const iw = Math.max(0.001, w - r * 2);
    const ih = Math.max(0.001, h - r * 2);
    const id = Math.max(0.001, d - r * 2);
    const hw = iw * 0.5;
    const hh = ih * 0.5;

    const shape = new THREE.Shape();
    shape.moveTo(-hw, -hh - r);
    shape.lineTo(hw, -hh - r);
    shape.absarc(hw, -hh, r, -Math.PI * 0.5, 0, false);
    shape.lineTo(hw + r, hh);
    shape.absarc(hw, hh, r, 0, Math.PI * 0.5, false);
    shape.lineTo(-hw, hh + r);
    shape.absarc(-hw, hh, r, Math.PI * 0.5, Math.PI, false);
    shape.lineTo(-hw - r, -hh);
    shape.absarc(-hw, -hh, r, Math.PI, Math.PI * 1.5, false);

    const geo = new THREE.ExtrudeBufferGeometry(shape, {
      depth: id,
      bevelEnabled: true,
      bevelSegments: seg,
      steps: 1,
      bevelSize: r,
      bevelThickness: r,
      curveSegments: seg * 2
    });

    geo.center();
    geo.computeVertexNormals();

    // Normalize UVs cleanly by tri-planar dominant normal so 512x512 procedural maps never stretch
    const pos = geo.attributes.position;
    const nrm = geo.attributes.normal;
    const uv = geo.attributes.uv;
    const scale = 0.45;
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(nrm.getX(i));
      const ny = Math.abs(nrm.getY(i));
      const nz = Math.abs(nrm.getZ(i));
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      if (ny >= nx && ny >= nz) {
        uv.setXY(i, px * scale + 0.5, pz * scale + 0.5);
      } else if (nx >= nz) {
        uv.setXY(i, pz * scale + 0.5, py * scale + 0.5);
      } else {
        uv.setXY(i, px * scale + 0.5, py * scale + 0.5);
      }
    }
    uv.needsUpdate = true;

    geoCache[key] = geo;
    return geo;
  }

  function enableShadow(obj, cast, receive) {
    obj.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = cast !== false;
        child.receiveShadow = receive !== false;
      }
    });
    return obj;
  }

  // Grounded radial-gradient Contact Shadow (AO) disc
  function createAODisc(materials, radiusX, radiusZ) {
    const geo = geoCache.aoPlane || (geoCache.aoPlane = new THREE.PlaneBufferGeometry(2, 2));
    const mesh = new THREE.Mesh(geo, materials.contactShadowAO);
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.scale.set(radiusX, radiusZ || radiusX, 1);
    mesh.position.y = 0.025;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 2;
    return mesh;
  }

  // Cozy 3D Winter House with pitched roof, snow cap, chimney, glowing windows, and Doorway Overload Blockade Mound
  function createHouseAssembly(materials, opts) {
    const w = opts.width || 4.2;
    const h = opts.height || 2.8;
    const d = opts.depth || 3.6;
    const wallMat = opts.wallMat || materials.wallOchre;
    const roofMat = opts.roofMat || materials.roofTerracotta;

    const group = new THREE.Group();

    // Radial AO base
    const ao = createAODisc(materials, w * 0.68, d * 0.68);
    group.add(ao);

    // Stone foundation plinth
    const foundGeo = createRoundedBox(w + 0.24, 0.42, d + 0.24, 0.08, 3);
    const found = new THREE.Mesh(foundGeo, materials.riverStone);
    found.position.y = 0.21;
    group.add(found);

    // Main beveled plaster walls
    const bodyGeo = createRoundedBox(w, h, d, 0.14, 4);
    const body = new THREE.Mesh(bodyGeo, wallMat);
    body.position.y = 0.36 + h * 0.5;
    group.add(body);

    // Corner cedar timber posts
    const postGeo = createRoundedBox(0.22, h + 0.06, 0.22, 0.05, 3);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach((s) => {
      const p = new THREE.Mesh(postGeo, materials.darkTimber);
      p.position.set(s[0] * (w * 0.5 - 0.04), 0.36 + h * 0.5, s[1] * (d * 0.5 - 0.04));
      group.add(p);
    });

    // Pitched Gable Roof (2 beveled roof slopes + snow blanket caps)
    const roofSpan = w * 0.66;
    const roofPitch = 0.58;
    const slopeGeo = createRoundedBox(roofSpan, 0.22, d + 0.65, 0.07, 3);
    const snowCapGeo = createRoundedBox(roofSpan * 0.96, 0.20, d + 0.58, 0.09, 4);
    const ridgeY = 0.36 + h + Math.sin(roofPitch) * roofSpan * 0.44;

    [-1, 1].forEach((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * Math.cos(roofPitch) * roofSpan * 0.43, ridgeY - Math.sin(roofPitch) * roofSpan * 0.42, 0);
      pivot.rotation.z = -side * roofPitch;

      const tileSlope = new THREE.Mesh(slopeGeo, roofMat);
      pivot.add(tileSlope);

      const snowSlope = new THREE.Mesh(snowCapGeo, materials.snowStructure);
      snowSlope.position.y = 0.16;
      pivot.add(snowSlope);

      group.add(pivot);
    });

    // Gable triangular filler block (rotated beveled prism)
    const gableSize = w * 0.48;
    const gableGeo = createRoundedBox(gableSize, gableSize, d - 0.08, 0.1, 3);
    const gable = new THREE.Mesh(gableGeo, wallMat);
    gable.position.set(0, 0.36 + h - 0.05, 0);
    gable.rotation.z = Math.PI * 0.25;
    gable.scale.set(0.95, 0.95, 1);
    group.add(gable);

    // Chimney + Lathe chimney pot
    const chimGeo = createRoundedBox(0.68, 1.65, 0.68, 0.08, 3);
    const chim = new THREE.Mesh(chimGeo, materials.riverStone);
    chim.position.set(w * 0.26, ridgeY + 0.35, -d * 0.18);
    group.add(chim);

    const potPts = [
      new THREE.Vector2(0.18, 0),
      new THREE.Vector2(0.22, 0.15),
      new THREE.Vector2(0.17, 0.38),
      new THREE.Vector2(0.24, 0.46),
      new THREE.Vector2(0.15, 0.48)
    ];
    const potGeo = new THREE.LatheBufferGeometry(potPts, 24);
    const pot = new THREE.Mesh(potGeo, materials.roofTerracotta);
    pot.position.set(w * 0.26, ridgeY + 1.15, -d * 0.18);
    group.add(pot);

    // Front Cedar Door (+Z face)
    const doorFrame = new THREE.Mesh(createRoundedBox(1.18, 1.88, 0.18, 0.05, 3), materials.darkTimber);
    doorFrame.position.set(0, 1.24, d * 0.5 + 0.03);
    group.add(doorFrame);

    const doorPanel = new THREE.Mesh(createRoundedBox(0.96, 1.72, 0.14, 0.04, 3), materials.cedarWood);
    doorPanel.position.set(0, 1.22, d * 0.5 + 0.08);
    group.add(doorPanel);

    const knob = new THREE.Mesh(new THREE.SphereBufferGeometry(0.065, 24, 18), materials.shovelSteel);
    knob.position.set(0.32, 1.15, d * 0.5 + 0.18);
    group.add(knob);

    // Porch Lantern
    const lanternPts = [
      new THREE.Vector2(0.02, 0),
      new THREE.Vector2(0.14, 0.08),
      new THREE.Vector2(0.16, 0.26),
      new THREE.Vector2(0.04, 0.34)
    ];
    const lanternGlass = new THREE.Mesh(new THREE.LatheBufferGeometry(lanternPts, 24), materials.windowDark);
    lanternGlass.position.set(0.82, 2.02, d * 0.5 + 0.20);
    group.add(lanternGlass);

    // Framed Windows (front + sides + upper gable attic window for popping friend!)
    const windowPanes = [lanternGlass];
    const winFrameGeo = createRoundedBox(0.92, 0.92, 0.16, 0.04, 3);
    const winGlassGeo = createRoundedBox(0.74, 0.74, 0.12, 0.03, 2);

    const addWindow = (wx, wy, wz, ry) => {
      const wGroup = new THREE.Group();
      wGroup.position.set(wx, wy, wz);
      wGroup.rotation.y = ry || 0;
      wGroup.add(new THREE.Mesh(winFrameGeo, materials.darkTimber));
      const pane = new THREE.Mesh(winGlassGeo, materials.windowDark);
      pane.position.z = 0.04;
      wGroup.add(pane);
      windowPanes.push(pane);
      group.add(wGroup);
    };

    if (w >= 3.8) {
      addWindow(-w * 0.31, 1.55, d * 0.5 + 0.03, 0);
      addWindow(w * 0.31, 1.55, d * 0.5 + 0.03, 0);
    }
    addWindow(-w * 0.5 - 0.03, 1.55, 0, -Math.PI * 0.5);
    addWindow(w * 0.5 + 0.03, 1.55, 0, Math.PI * 0.5);
    addWindow(0, 0.36 + h + 0.34, d * 0.5 - 0.02, 0); // Attic window

    // Pop-out angry friend figure in attic window (for Friend's Yard counter-snowball chain!)
    const windowFriend = createTownPerson(
      materials,
      opts.residentCoatMat || materials.woolCobalt,
      materials.woolMarigold,
      0.72
    );
    windowFriend.group.position.set(0, 0.36 + h + 0.10, d * 0.5 + 0.28);
    windowFriend.group.visible = false;
    group.add(windowFriend.group);

    // Doorway Overload Snow-Plug Mound (for un-autocorrected failure state when doorway gets buried!)
    const blockadeGroup = new THREE.Group();
    blockadeGroup.position.set(0, 0, d * 0.5 + 0.72);
    const plugMound = new THREE.Mesh(new THREE.SphereBufferGeometry(1.18, 28, 22), materials.snowStructure);
    plugMound.scale.set(1.25, 0.95, 0.95);
    plugMound.position.y = 0.55;
    blockadeGroup.add(plugMound);

    const plugTop = new THREE.Mesh(new THREE.SphereBufferGeometry(0.78, 26, 20), materials.snowStructure);
    plugTop.position.set(0.12, 1.22, -0.12);
    blockadeGroup.add(plugTop);

    // Comical stuck cedar broom handle & red boot poking out of the snow plug!
    const stuckStick = new THREE.Mesh(new THREE.CylinderBufferGeometry(0.045, 0.045, 1.45, 24), materials.cedarWood);
    stuckStick.position.set(-0.35, 1.45, 0.22);
    stuckStick.rotation.set(0.35, 0.2, -0.48);
    blockadeGroup.add(stuckStick);

    const stuckBoot = new THREE.Mesh(createRoundedBox(0.28, 0.42, 0.46, 0.08, 3), materials.paintedRedMetal);
    stuckBoot.position.set(0.42, 1.18, 0.32);
    stuckBoot.rotation.set(-0.6, 0.3, 0.55);
    blockadeGroup.add(stuckBoot);

    blockadeGroup.visible = false;
    group.add(blockadeGroup);

    enableShadow(group, true, true);
    ao.castShadow = false;

    const chimneyTopLocal = new THREE.Vector3(w * 0.26, ridgeY + 1.68, -d * 0.18);
    const atticThrowLocal = new THREE.Vector3(0, 0.36 + h + 0.65, d * 0.5 + 0.65);
    const doorFrontLocal = new THREE.Vector3(0, 0, d * 0.5 + 0.85);

    return {
      group: group,
      windowPanes: windowPanes,
      windowFriend: windowFriend,
      blockadeGroup: blockadeGroup,
      chimneyTopLocal: chimneyTopLocal,
      atticThrowLocal: atticThrowLocal,
      doorFrontLocal: doorFrontLocal,
      isLit: false,
      isDoorOverloadBlocked: false,
      setLit: function (lit) {
        this.isLit = lit;
        const m = lit ? materials.windowLit : materials.windowDark;
        for (let i = 0; i < windowPanes.length; i++) {
          windowPanes[i].material = m;
        }
      },
      setOverloadBlocked: function (blocked) {
        this.isDoorOverloadBlocked = blocked;
        this.blockadeGroup.visible = blocked;
        if (blocked) this.setLit(false);
      }
    };
  }

  // Cozy 3D Townsfolk with Lathe winter coat, pom-pom beanie, rosy cheeks, and Walking Snowman Shell!
  function createTownPerson(materials, coatMat, hatMat, scale) {
    const sc = scale || 1.0;
    const group = new THREE.Group();
    group.scale.setScalar(sc);

    const bodyRoot = new THREE.Group();
    group.add(bodyRoot);

    const ao = createAODisc(materials, 0.58, 0.58);
    group.add(ao);

    // Boots
    const bootGeo = createRoundedBox(0.22, 0.24, 0.32, 0.06, 3);
    const leftBoot = new THREE.Mesh(bootGeo, materials.darkTimber);
    leftBoot.position.set(-0.16, 0.12, 0.03);
    const rightBoot = new THREE.Mesh(bootGeo, materials.darkTimber);
    rightBoot.position.set(0.16, 0.12, 0.03);
    bodyRoot.add(leftBoot, rightBoot);

    // Flared winter coat torso (LatheBufferGeometry, 28 radial segments)
    const coatPts = [
      new THREE.Vector2(0.01, 0.20),
      new THREE.Vector2(0.42, 0.22),
      new THREE.Vector2(0.39, 0.55),
      new THREE.Vector2(0.33, 0.88),
      new THREE.Vector2(0.24, 1.06),
      new THREE.Vector2(0.01, 1.08)
    ];
    const coatMesh = new THREE.Mesh(new THREE.LatheBufferGeometry(coatPts, 28), coatMat || materials.woolCrimson);
    bodyRoot.add(coatMesh);

    // Cozy knitted scarf ring (LatheBufferGeometry)
    const scarfPts = [
      new THREE.Vector2(0.18, 0.98),
      new THREE.Vector2(0.31, 1.02),
      new THREE.Vector2(0.32, 1.13),
      new THREE.Vector2(0.20, 1.16)
    ];
    const scarf = new THREE.Mesh(new THREE.LatheBufferGeometry(scarfPts, 26), materials.woolCream);
    bodyRoot.add(scarf);

    // Arms with mittens
    const armGeo = new THREE.CylinderBufferGeometry(0.085, 0.095, 0.48, 24);
    const mittenGeo = new THREE.SphereBufferGeometry(0.11, 24, 18);

    const makeArm = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.34, 0.94, 0);
      const sleeve = new THREE.Mesh(armGeo, coatMat || materials.woolCrimson);
      sleeve.position.set(side * 0.08, -0.18, 0);
      sleeve.rotation.z = -side * 0.32;
      pivot.add(sleeve);

      const mit = new THREE.Mesh(mittenGeo, hatMat || materials.woolMarigold);
      mit.position.set(side * 0.16, -0.40, 0.04);
      pivot.add(mit);
      return pivot;
    };
    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);
    bodyRoot.add(leftArm, rightArm);

    // Head + Rosy Winter Cheeks + Glossy Eyes
    const headGroup = new THREE.Group();
    headGroup.position.y = 1.34;
    bodyRoot.add(headGroup);

    const head = new THREE.Mesh(new THREE.SphereBufferGeometry(0.27, 28, 24), materials.characterSkin);
    headGroup.add(head);

    const eyeGeo = new THREE.SphereBufferGeometry(0.036, 20, 16);
    const leftEye = new THREE.Mesh(eyeGeo, materials.darkIron);
    leftEye.position.set(-0.095, 0.04, 0.24);
    const rightEye = new THREE.Mesh(eyeGeo, materials.darkIron);
    rightEye.position.set(0.095, 0.04, 0.24);
    headGroup.add(leftEye, rightEye);

    const cheekGeo = new THREE.SphereBufferGeometry(0.055, 20, 16);
    const leftCheek = new THREE.Mesh(cheekGeo, materials.rosyCheek);
    leftCheek.position.set(-0.15, -0.04, 0.21);
    leftCheek.scale.set(1.1, 0.75, 0.6);
    const rightCheek = new THREE.Mesh(cheekGeo, materials.rosyCheek);
    rightCheek.position.set(0.15, -0.04, 0.21);
    rightCheek.scale.set(1.1, 0.75, 0.6);
    headGroup.add(leftCheek, rightCheek);

    // Knitted Beanie Hat + Pom-Pom
    const hatPts = [
      new THREE.Vector2(0.285, 0.04),
      new THREE.Vector2(0.295, 0.14),
      new THREE.Vector2(0.25, 0.28),
      new THREE.Vector2(0.14, 0.38),
      new THREE.Vector2(0.01, 0.41)
    ];
    const hat = new THREE.Mesh(new THREE.LatheBufferGeometry(hatPts, 28), hatMat || materials.woolMarigold);
    hat.rotation.x = -0.14;
    headGroup.add(hat);

    const pom = new THREE.Mesh(new THREE.SphereBufferGeometry(0.095, 24, 18), materials.woolCream);
    pom.position.set(0, 0.43, -0.06);
    headGroup.add(pom);

    // Attachable "Walking Snowman" Coating Shell (activated when player throws snow onto friend!)
    const snowmanShell = new THREE.Group();
    const smBase = new THREE.Mesh(new THREE.SphereBufferGeometry(0.56, 28, 22), materials.snowStructure);
    smBase.position.y = 0.56;
    smBase.scale.set(1.06, 0.96, 1.06);
    const smHead = new THREE.Mesh(new THREE.SphereBufferGeometry(0.41, 28, 22), materials.snowStructure);
    smHead.position.y = 1.34;
    // Cute snow-peeking eyes & carrot-red nose on snowman shell
    const smEyeL = new THREE.Mesh(eyeGeo, materials.darkIron);
    smEyeL.position.set(-0.12, 1.40, 0.38);
    const smEyeR = new THREE.Mesh(eyeGeo, materials.darkIron);
    smEyeR.position.set(0.12, 1.40, 0.38);
    const smNose = new THREE.Mesh(new THREE.CylinderBufferGeometry(0.015, 0.055, 0.22, 24), materials.paintedRedMetal);
    smNose.rotation.x = Math.PI * 0.5;
    smNose.position.set(0, 1.32, 0.44);
    snowmanShell.add(smBase, smHead, smEyeL, smEyeR, smNose);
    snowmanShell.visible = false;
    bodyRoot.add(snowmanShell);

    enableShadow(group, true, true);
    ao.castShadow = false;

    return {
      group: group,
      bodyRoot: bodyRoot,
      headGroup: headGroup,
      leftArm: leftArm,
      rightArm: rightArm,
      leftBoot: leftBoot,
      rightBoot: rightBoot,
      leftCheek: leftCheek,
      rightCheek: rightCheek,
      snowmanShell: snowmanShell
    };
  }

  // Kamakura Snow Dome (LatheBufferGeometry 32 radial segments + warm glowing lantern inside)
  function createKamakuraProp(materials, scale) {
    const sc = scale || 1.0;
    const group = new THREE.Group();
    group.scale.setScalar(sc);

    const ao = createAODisc(materials, 1.65, 1.65);
    group.add(ao);

    const domePts = [
      new THREE.Vector2(1.48, 0.0),
      new THREE.Vector2(1.50, 0.42),
      new THREE.Vector2(1.36, 0.96),
      new THREE.Vector2(1.02, 1.46),
      new THREE.Vector2(0.52, 1.78),
      new THREE.Vector2(0.01, 1.88)
    ];
    const dome = new THREE.Mesh(new THREE.LatheBufferGeometry(domePts, 32), materials.snowStructure);
    group.add(dome);

    // Arched snow tunnel entrance hood
    const hood = new THREE.Mesh(createRoundedBox(1.04, 0.98, 0.72, 0.34, 5), materials.snowStructure);
    hood.position.set(0, 0.48, 1.16);
    group.add(hood);

    // Warm glowing interior hearth alcove
    const alcove = new THREE.Mesh(createRoundedBox(0.68, 0.72, 0.30, 0.24, 4), materials.windowLit);
    alcove.position.set(0, 0.42, 1.40);
    group.add(alcove);

    // Small warm lantern light outside
    const light = new THREE.PointLight(0xffaa44, 1.25, 6.5, 2.0);
    light.position.set(0, 0.65, 1.75);
    group.add(light);

    enableShadow(group, true, true);
    ao.castShadow = false;
    return group;
  }

  // Roadside / Farm 3D Snowman Prop
  function createSnowmanProp(materials, scale) {
    const sc = scale || 1.0;
    const group = new THREE.Group();
    group.scale.setScalar(sc);

    const ao = createAODisc(materials, 0.62, 0.62);
    group.add(ao);

    const b1 = new THREE.Mesh(new THREE.SphereBufferGeometry(0.46, 28, 22), materials.snowStructure);
    b1.position.y = 0.42;
    b1.scale.set(1.08, 0.94, 1.08);

    const b2 = new THREE.Mesh(new THREE.SphereBufferGeometry(0.33, 28, 22), materials.snowStructure);
    b2.position.y = 1.04;

    // Bucket hat (LatheBufferGeometry)
    const bucketPts = [
      new THREE.Vector2(0.01, 0.28),
      new THREE.Vector2(0.20, 0.28),
      new THREE.Vector2(0.25, 0.0),
      new THREE.Vector2(0.23, 0.0)
    ];
    const bucket = new THREE.Mesh(new THREE.LatheBufferGeometry(bucketPts, 26), materials.paintedRedMetal);
    bucket.position.set(0.04, 1.28, 0);
    bucket.rotation.z = -0.16;

    const twigGeo = new THREE.CylinderBufferGeometry(0.022, 0.03, 0.45, 20);
    const armL = new THREE.Mesh(twigGeo, materials.cedarWood);
    armL.position.set(-0.42, 0.72, 0);
    armL.rotation.z = 0.95;
    const armR = new THREE.Mesh(twigGeo, materials.cedarWood);
    armR.position.set(0.42, 0.72, 0);
    armR.rotation.z = -0.95;

    const eyeGeo = new THREE.SphereBufferGeometry(0.035, 18, 14);
    const eL = new THREE.Mesh(eyeGeo, materials.darkIron);
    eL.position.set(-0.10, 1.10, 0.30);
    const eR = new THREE.Mesh(eyeGeo, materials.darkIron);
    eR.position.set(0.10, 1.10, 0.30);

    group.add(b1, b2, bucket, armL, armR, eL, eR);
    enableShadow(group, true, true);
    ao.castShadow = false;
    return group;
  }

  // Player's Interactive 3D Wooden-Handled Steel Snow Shovel with Growing Snow Load
  function createShovelAssembly(materials) {
    const root = new THREE.Group();
    const tiltPivot = new THREE.Group();
    root.add(tiltPivot);

    // Curved beveled steel scoop blade + raised side flanges
    const bladeGroup = new THREE.Group();
    const bladePlate = new THREE.Mesh(createRoundedBox(1.18, 0.08, 0.92, 0.035, 3), materials.shovelSteel);
    bladePlate.position.set(0, 0.08, 0.12);
    bladePlate.rotation.x = 0.16;
    bladeGroup.add(bladePlate);

    const backWall = new THREE.Mesh(createRoundedBox(1.18, 0.34, 0.09, 0.035, 3), materials.shovelSteel);
    backWall.position.set(0, 0.24, -0.32);
    backWall.rotation.x = -0.22;
    bladeGroup.add(backWall);

    const rimGeo = createRoundedBox(0.09, 0.24, 0.88, 0.03, 3);
    const rimL = new THREE.Mesh(rimGeo, materials.shovelSteel);
    rimL.position.set(-0.56, 0.17, 0.10);
    const rimR = new THREE.Mesh(rimGeo, materials.shovelSteel);
    rimR.position.set(0.56, 0.17, 0.10);
    bladeGroup.add(rimL, rimR);

    // Red forged socket collar
    const collar = new THREE.Mesh(new THREE.CylinderBufferGeometry(0.085, 0.11, 0.32, 24), materials.paintedRedMetal);
    collar.position.set(0, 0.34, -0.44);
    collar.rotation.x = -0.78;
    bladeGroup.add(collar);

    // Turned Cedar Wood Shaft (LatheBufferGeometry) + D-Handle Grip
    const shaftPts = [
      new THREE.Vector2(0.058, 0),
      new THREE.Vector2(0.052, 0.8),
      new THREE.Vector2(0.056, 1.55),
      new THREE.Vector2(0.068, 1.72)
    ];
    const shaft = new THREE.Mesh(new THREE.LatheBufferGeometry(shaftPts, 24), materials.cedarWood);
    shaft.position.set(0, 0.38, -0.48);
    shaft.rotation.x = -0.82;
    bladeGroup.add(shaft);

    const gripBar = new THREE.Mesh(new THREE.CylinderBufferGeometry(0.055, 0.055, 0.42, 24), materials.paintedRedMetal);
    gripBar.rotation.z = Math.PI * 0.5;
    gripBar.position.set(0, 1.56, -1.74);
    bladeGroup.add(gripBar);

    // Dynamic 3D Snow Mound carried on the shovel blade
    const snowLoad = new THREE.Mesh(new THREE.SphereBufferGeometry(0.54, 28, 22), materials.snowStructure);
    snowLoad.position.set(0, 0.34, 0.10);
    snowLoad.scale.set(0.001, 0.001, 0.001);
    snowLoad.visible = false;
    bladeGroup.add(snowLoad);

    tiltPivot.add(bladeGroup);
    enableShadow(root, true, true);

    return {
      root: root,
      tiltPivot: tiltPivot,
      snowLoad: snowLoad,
      setSnowVolume: function (vol) {
        if (vol <= 0.04) {
          snowLoad.visible = false;
          snowLoad.scale.setScalar(0.001);
        } else {
          snowLoad.visible = true;
          const s = Math.min(1.45, 0.38 + Math.pow(vol, 0.55) * 0.65);
          snowLoad.scale.set(s * 1.05, s * 0.82, s * 0.95);
          snowLoad.position.y = 0.18 + s * 0.24;
        }
      }
    };
  }

  // Cheerful Shiba Dog trotting along cleared roads
  function createWalkingDog(materials) {
    const group = new THREE.Group();
    group.add(createAODisc(materials, 0.45, 0.58));

    const body = new THREE.Mesh(createRoundedBox(0.36, 0.34, 0.66, 0.13, 4), materials.dogFur);
    body.position.y = 0.40;
    group.add(body);

    const head = new THREE.Mesh(new THREE.SphereBufferGeometry(0.21, 24, 20), materials.dogFur);
    head.position.set(0, 0.60, 0.34);
    group.add(head);

    const snout = new THREE.Mesh(new THREE.SphereBufferGeometry(0.11, 20, 16), materials.woolCream);
    snout.position.set(0, 0.55, 0.50);
    group.add(snout);

    const nose = new THREE.Mesh(new THREE.SphereBufferGeometry(0.04, 16, 14), materials.darkIron);
    nose.position.set(0, 0.58, 0.59);
    group.add(nose);

    const earGeo = new THREE.CylinderBufferGeometry(0.01, 0.075, 0.16, 20);
    [-1, 1].forEach((s) => {
      const ear = new THREE.Mesh(earGeo, materials.dogFur);
      ear.position.set(s * 0.11, 0.78, 0.30);
      ear.rotation.z = -s * 0.22;
      group.add(ear);
    });

    // Curled Shiba tail
    const tail = new THREE.Mesh(new THREE.SphereBufferGeometry(0.11, 20, 16), materials.woolCream);
    tail.position.set(0, 0.58, -0.34);
    group.add(tail);

    // 4 animated legs
    const legGeo = new THREE.CylinderBufferGeometry(0.048, 0.042, 0.28, 20);
    const legs = [];
    [[-0.11, 0.22], [0.11, 0.22], [-0.11, -0.22], [0.11, -0.22]].forEach((p) => {
      const leg = new THREE.Mesh(legGeo, materials.dogFur);
      leg.position.set(p[0], 0.15, p[1]);
      group.add(leg);
      legs.push(leg);
    });

    // Cozy tiny red scarf on the dog!
    const collar = new THREE.Mesh(new THREE.CylinderBufferGeometry(0.17, 0.18, 0.09, 24), materials.woolCrimson);
    collar.position.set(0, 0.50, 0.25);
    collar.rotation.x = 0.45;
    group.add(collar);

    enableShadow(group, true, true);
    return { group: group, legs: legs, tail: tail };
  }

  // Child on a Red Steel Tricycle pedaling along cleared roads
  function createTricycleRider(materials) {
    const group = new THREE.Group();
    group.add(createAODisc(materials, 0.65, 0.75));

    const wheelGeo = new THREE.CylinderBufferGeometry(0.24, 0.24, 0.09, 26);
    wheelGeo.rotateZ(Math.PI * 0.5);
    const rearWheelGeo = new THREE.CylinderBufferGeometry(0.18, 0.18, 0.08, 24);
    rearWheelGeo.rotateZ(Math.PI * 0.5);

    const frontWheel = new THREE.Mesh(wheelGeo, materials.darkIron);
    frontWheel.position.set(0, 0.24, 0.42);
    const rearL = new THREE.Mesh(rearWheelGeo, materials.darkIron);
    rearL.position.set(-0.28, 0.18, -0.32);
    const rearR = new THREE.Mesh(rearWheelGeo, materials.darkIron);
    rearR.position.set(0.28, 0.18, -0.32);
    group.add(frontWheel, rearL, rearR);

    const frame = new THREE.Mesh(new THREE.CylinderBufferGeometry(0.045, 0.045, 0.85, 24), materials.paintedRedMetal);
    frame.position.set(0, 0.36, 0.04);
    frame.rotation.x = 1.05;
    group.add(frame);

    const handleBar = new THREE.Mesh(new THREE.CylinderBufferGeometry(0.035, 0.035, 0.52, 24), materials.shovelSteel);
    handleBar.rotation.z = Math.PI * 0.5;
    handleBar.position.set(0, 0.68, 0.34);
    group.add(handleBar);

    const rider = createTownPerson(materials, materials.woolMarigold, materials.woolCrimson, 0.66);
    rider.group.position.set(0, 0.24, -0.08);
    group.add(rider.group);

    enableShadow(group, true, true);
    return {
      group: group,
      wheels: [frontWheel, rearL, rearR],
      rider: rider
    };
  }

  // Kid on Cedar Wooden Sled gliding along roads / snow-mountain slides
  function createSledRider(materials) {
    const group = new THREE.Group();
    group.add(createAODisc(materials, 0.60, 0.82));

    const deck = new THREE.Mesh(createRoundedBox(0.66, 0.09, 1.08, 0.035, 3), materials.cedarWood);
    deck.position.y = 0.18;
    group.add(deck);

    const runnerGeo = createRoundedBox(0.06, 0.14, 1.22, 0.025, 3);
    [-0.26, 0.26].forEach((x) => {
      const r = new THREE.Mesh(runnerGeo, materials.shovelSteel);
      r.position.set(x, 0.08, 0.04);
      group.add(r);
    });

    const rider = createTownPerson(materials, materials.woolPlum, materials.woolCream, 0.64);
    rider.group.position.set(0, 0.18, -0.05);
    group.add(rider.group);

    enableShadow(group, true, true);
    return { group: group, rider: rider };
  }

  // Warm Street Lantern Post (LatheBufferGeometry)
  function createStreetLamp(materials) {
    const group = new THREE.Group();
    group.add(createAODisc(materials, 0.45, 0.45));

    const postPts = [
      new THREE.Vector2(0.22, 0),
      new THREE.Vector2(0.18, 0.25),
      new THREE.Vector2(0.08, 0.45),
      new THREE.Vector2(0.065, 2.45),
      new THREE.Vector2(0.16, 2.55)
    ];
    const post = new THREE.Mesh(new THREE.LatheBufferGeometry(postPts, 24), materials.darkIron);
    group.add(post);

    const globe = new THREE.Mesh(new THREE.SphereBufferGeometry(0.22, 24, 20), materials.windowLit);
    globe.position.y = 2.74;
    group.add(globe);

    const capPts = [
      new THREE.Vector2(0.28, 0),
      new THREE.Vector2(0.12, 0.18),
      new THREE.Vector2(0.01, 0.24)
    ];
    const cap = new THREE.Mesh(new THREE.LatheBufferGeometry(capPts, 24), materials.darkIron);
    cap.position.y = 2.90;
    group.add(cap);

    enableShadow(group, true, true);
    return group;
  }

  // Build InstancedMesh clusters for dense winter trees, cedar fence posts/rails, river stones & AO discs
  function buildInstancedScenery(parentGroup, materials, treePositions, fenceSegments, stonePositions) {
    const dummy = new THREE.Object3D();

    // 1. Snow-laden Pine Trees (4 InstancedMeshes: AO, Trunk, Foliage Tiers, Snow Caps)
    if (treePositions.length > 0) {
      const nTrees = treePositions.length;
      const trunkGeo = new THREE.CylinderBufferGeometry(0.16, 0.24, 1.35, 24);
      const conePts = [
        new THREE.Vector2(0.01, 1.45),
        new THREE.Vector2(0.95, 0.18),
        new THREE.Vector2(0.86, 0.0),
        new THREE.Vector2(0.01, 0.05)
      ];
      const foliageGeo = new THREE.LatheBufferGeometry(conePts, 24);
      const capPts = [
        new THREE.Vector2(0.01, 1.49),
        new THREE.Vector2(0.72, 0.52),
        new THREE.Vector2(0.64, 0.44),
        new THREE.Vector2(0.01, 0.50)
      ];
      const snowConeGeo = new THREE.LatheBufferGeometry(capPts, 24);
      const aoGeo = new THREE.PlaneBufferGeometry(2.6, 2.6);
      aoGeo.rotateX(-Math.PI * 0.5);

      const imAO = new THREE.InstancedMesh(aoGeo, materials.contactShadowAO, nTrees);
      const imTrunk = new THREE.InstancedMesh(trunkGeo, materials.darkTimber, nTrees);
      const imFoliage = new THREE.InstancedMesh(foliageGeo, materials.pineFoliage, nTrees * 3);
      const imSnowCap = new THREE.InstancedMesh(snowConeGeo, materials.snowStructure, nTrees * 3);

      imTrunk.castShadow = imTrunk.receiveShadow = true;
      imFoliage.castShadow = imFoliage.receiveShadow = true;
      imSnowCap.castShadow = imSnowCap.receiveShadow = true;
      imAO.renderOrder = 2;

      for (let i = 0; i < nTrees; i++) {
        const tp = treePositions[i];
        const sc = tp.scale || 1.0;

        dummy.position.set(tp.x, 0.03, tp.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(sc, 1, sc);
        dummy.updateMatrix();
        imAO.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tp.x, 0.65 * sc, tp.z);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        imTrunk.setMatrixAt(i, dummy.matrix);

        for (let tier = 0; tier < 3; tier++) {
          const tsc = sc * (1.12 - tier * 0.24);
          const ty = sc * (0.92 + tier * 0.78);
          dummy.position.set(tp.x, ty, tp.z);
          dummy.rotation.set(0, i * 1.1 + tier * 0.7, 0);
          dummy.scale.setScalar(tsc);
          dummy.updateMatrix();
          imFoliage.setMatrixAt(i * 3 + tier, dummy.matrix);
          imSnowCap.setMatrixAt(i * 3 + tier, dummy.matrix);
        }
      }

      parentGroup.add(imAO, imTrunk, imFoliage, imSnowCap);
    }

    // 2. Cedar Fence Posts & Rails via InstancedMesh
    if (fenceSegments.length > 0) {
      const postGeo = createRoundedBox(0.18, 0.88, 0.18, 0.04, 3);
      const railGeo = createRoundedBox(1.0, 0.11, 0.09, 0.025, 2);

      const imPosts = new THREE.InstancedMesh(postGeo, materials.cedarWood, fenceSegments.length * 2);
      const imRails = new THREE.InstancedMesh(railGeo, materials.cedarWood, fenceSegments.length * 2);
      imPosts.castShadow = imPosts.receiveShadow = true;
      imRails.castShadow = imRails.receiveShadow = true;

      for (let i = 0; i < fenceSegments.length; i++) {
        const seg = fenceSegments[i];
        const dx = seg.x2 - seg.x1;
        const dz = seg.z2 - seg.z1;
        const len = Math.max(0.1, Math.hypot(dx, dz));
        const ang = Math.atan2(dx, dz);

        // Post 1 & Post 2
        dummy.rotation.set(0, ang, 0);
        dummy.scale.set(1, 1, 1);
        dummy.position.set(seg.x1, 0.44, seg.z1);
        dummy.updateMatrix();
        imPosts.setMatrixAt(i * 2, dummy.matrix);

        dummy.position.set(seg.x2, 0.44, seg.z2);
        dummy.updateMatrix();
        imPosts.setMatrixAt(i * 2 + 1, dummy.matrix);

        // Upper & lower horizontal rails
        const mx = (seg.x1 + seg.x2) * 0.5;
        const mz = (seg.z1 + seg.z2) * 0.5;
        dummy.rotation.set(0, ang + Math.PI * 0.5, 0);
        dummy.scale.set(len, 1, 1);

        dummy.position.set(mx, 0.68, mz);
        dummy.updateMatrix();
        imRails.setMatrixAt(i * 2, dummy.matrix);

        dummy.position.set(mx, 0.36, mz);
        dummy.updateMatrix();
        imRails.setMatrixAt(i * 2 + 1, dummy.matrix);
      }

      parentGroup.add(imPosts, imRails);
    }

    // 3. River-Stone Borders via InstancedMesh
    if (stonePositions.length > 0) {
      const stoneGeo = new THREE.SphereBufferGeometry(0.28, 24, 18);
      const imStones = new THREE.InstancedMesh(stoneGeo, materials.riverStone, stonePositions.length);
      imStones.castShadow = imStones.receiveShadow = true;

      for (let i = 0; i < stonePositions.length; i++) {
        const sp = stonePositions[i];
        dummy.position.set(sp.x, 0.11, sp.z);
        dummy.rotation.set(0, i * 1.9, 0);
        dummy.scale.set(sp.sx || 1.15, sp.sy || 0.55, sp.sz || 0.95);
        dummy.updateMatrix();
        imStones.setMatrixAt(i, dummy.matrix);
      }
      parentGroup.add(imStones);
    }
  }

  global.GeometriesEntities = {
    createRoundedBox: createRoundedBox,
    createAODisc: createAODisc,
    createHouseAssembly: createHouseAssembly,
    createTownPerson: createTownPerson,
    createKamakuraProp: createKamakuraProp,
    createSnowmanProp: createSnowmanProp,
    createShovelAssembly: createShovelAssembly,
    createWalkingDog: createWalkingDog,
    createTricycleRider: createTricycleRider,
    createSledRider: createSledRider,
    createStreetLamp: createStreetLamp,
    buildInstancedScenery: buildInstancedScenery
  };
})(window);
