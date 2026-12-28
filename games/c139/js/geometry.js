(function (global) {
  'use strict';

  // Studio RoomEnvironment for PMREMGenerator (authentic area-lit studio environment scene)
  function createRoomEnvironmentScene() {
    var envScene = new THREE.Scene();

    var roomGeo = new THREE.BoxGeometry(1, 1, 1);
    roomGeo.deleteAttribute('uv');
    var roomMat = new THREE.MeshStandardMaterial({
      side: THREE.BackSide,
      color: OKLCH.oklchToHexInt(0.42, 0.035, 65),
      metalness: 0.0,
      roughness: 0.85
    });
    var room = new THREE.Mesh(roomGeo, roomMat);
    room.scale.set(30, 24, 30);
    envScene.add(room);

    var mainLightMat = new THREE.MeshBasicMaterial({ color: 0xfff6e5 });
    var warmFillMat = new THREE.MeshBasicMaterial({ color: 0xffd59e });
    var coolSkyMat = new THREE.MeshBasicMaterial({ color: 0xcbe4ff });

    var panelGeo = new THREE.BoxGeometry(1, 1, 1);

    var topLight = new THREE.Mesh(panelGeo, mainLightMat);
    topLight.position.set(0, 11.2, 2.0);
    topLight.scale.set(12, 0.3, 10);
    envScene.add(topLight);

    var windowLight = new THREE.Mesh(panelGeo, coolSkyMat);
    windowLight.position.set(-11.5, 4.5, -5.0);
    windowLight.scale.set(0.3, 8.5, 11.0);
    envScene.add(windowLight);

    var rightWarm = new THREE.Mesh(panelGeo, warmFillMat);
    rightWarm.position.set(11.0, 3.5, 4.0);
    rightWarm.scale.set(0.3, 6.5, 8.0);
    envScene.add(rightWarm);

    var frontRim = new THREE.Mesh(panelGeo, mainLightMat);
    frontRim.position.set(2.0, 5.5, 13.5);
    frontRim.scale.set(9.0, 4.0, 0.3);
    envScene.add(frontRim);

    return envScene;
  }

  // Smooth RoundedBoxGeometry (true 3D filleted edges & spherical corners, smooth normals, clean planar UVs)
  function createRoundedBoxGeometry(width, height, depth, radius, smoothness) {
    var seg = Math.max(3, smoothness || 5);
    var r = Math.min(radius, width * 0.48, height * 0.48, depth * 0.48);
    var grid = seg * 2 + 3;
    var geo = new THREE.BoxGeometry(width, height, depth, grid, grid, grid);

    var pos = geo.attributes.position;
    var norm = geo.attributes.normal;
    var uv = geo.attributes.uv;

    var hx = Math.max(0.0001, width * 0.5 - r);
    var hy = Math.max(0.0001, height * 0.5 - r);
    var hz = Math.max(0.0001, depth * 0.5 - r);

    var v = new THREE.Vector3();
    var c = new THREE.Vector3();
    var n = new THREE.Vector3();

    for (var i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      c.set(
        Math.max(-hx, Math.min(hx, v.x)),
        Math.max(-hy, Math.min(hy, v.y)),
        Math.max(-hz, Math.min(hz, v.z))
      );
      n.subVectors(v, c);
      var len = n.length();
      if (len > 1e-6) {
        n.divideScalar(len);
      } else {
        n.fromBufferAttribute(norm, i).normalize();
      }
      v.copy(c).addScaledVector(n, r);
      pos.setXYZ(i, v.x, v.y, v.z);
      norm.setXYZ(i, n.x, n.y, n.z);

      // Clean box-triplanar dominant normal UV mapping
      var ax = Math.abs(n.x);
      var ay = Math.abs(n.y);
      var az = Math.abs(n.z);
      if (ay >= ax && ay >= az) {
        uv.setXY(i, v.x / width + 0.5, v.z / depth + 0.5);
      } else if (ax >= ay && ax >= az) {
        uv.setXY(i, v.z / depth + 0.5, v.y / height + 0.5);
      } else {
        uv.setXY(i, v.x / width + 0.5, v.y / height + 0.5);
      }
    }

    pos.needsUpdate = true;
    norm.needsUpdate = true;
    uv.needsUpdate = true;
    geo.computeBoundingSphere();
    return geo;
  }

  // Hollow Bead Ring Geometry via high-segment LatheGeometry (radialSegments >= 28)
  // Unit size normalized to outerR = 0.44, innerR = 0.19, height = 0.52 (scaled by cellPitch at runtime)
  function createHollowBeadGeometry(radialSegs) {
    var segs = radialSegs || 28;
    var rIn = 0.185;
    var rOut = 0.455;
    var h = 0.52;
    var lipR = (rOut - rIn) * 0.5;
    var midR = (rIn + rOut) * 0.5;
    var pts = [];

    // Bottom lip semicircle (inner -> outer)
    var lipSteps = 6;
    for (var i = 0; i <= lipSteps; i++) {
      var a = Math.PI + (Math.PI * i) / lipSteps; // PI -> 2PI
      var rx = midR - Math.cos(a - Math.PI) * lipR;
      var ry = lipR * 0.55 + Math.sin(a) * lipR * 0.55;
      pts.push(new THREE.Vector2(rx, Math.max(0, ry)));
    }

    // Outer cylinder wall going up
    pts.push(new THREE.Vector2(rOut, h * 0.35));
    pts.push(new THREE.Vector2(rOut, h - lipR * 0.72));

    // Top lip semicircle (outer -> inner)
    for (var j = 0; j <= lipSteps; j++) {
      var b = (Math.PI * j) / lipSteps; // 0 -> PI
      var trx = midR + Math.cos(b) * lipR;
      var tryY = (h - lipR * 0.72) + Math.sin(b) * lipR * 0.72;
      pts.push(new THREE.Vector2(trx, tryY));
    }

    // Inner hole wall going back down
    pts.push(new THREE.Vector2(rIn, h * 0.35));
    pts.push(new THREE.Vector2(pts[0].x, pts[0].y));

    var geo = new THREE.LatheGeometry(pts, segs);
    geo.computeVertexNormals();
    return geo;
  }

  // Smooth Rounded Core Cushion Geometry (scales up to seal the bead hole & form glossy pillow as melt increases)
  function createBeadCorePlugGeometry(radialSegs) {
    var segs = radialSegs || 26;
    var pts = [];
    var rMax = 0.48;
    var h = 0.505;
    pts.push(new THREE.Vector2(0.0, 0.02));
    pts.push(new THREE.Vector2(rMax * 0.85, 0.02));
    pts.push(new THREE.Vector2(rMax, 0.12));
    pts.push(new THREE.Vector2(rMax, h - 0.11));
    for (var i = 0; i <= 5; i++) {
      var t = i / 5;
      var ang = t * (Math.PI * 0.5);
      pts.push(
        new THREE.Vector2(
          rMax * Math.cos(ang) * 0.96,
          (h - 0.11) + Math.sin(ang) * 0.11
        )
      );
    }
    pts.push(new THREE.Vector2(0.0, h));
    var geo = new THREE.LatheGeometry(pts, segs);
    geo.computeVertexNormals();
    return geo;
  }

  // Smooth Fusion Bridge between neighboring melted beads (24-segment rounded capsule/pillow)
  function createFusionBridgeGeometry() {
    return createRoundedBoxGeometry(1.0, 0.46, 0.62, 0.19, 4);
  }

  // Dome-Tipped Peg Pin Geometry (LatheGeometry, 24 segments)
  function createPegPinGeometry() {
    var pts = [];
    var r = 0.145;
    var h = 0.54;
    pts.push(new THREE.Vector2(r * 1.18, 0.0));
    pts.push(new THREE.Vector2(r, 0.08));
    pts.push(new THREE.Vector2(r, h - r));
    for (var i = 1; i <= 6; i++) {
      var a = (i / 6) * (Math.PI * 0.5);
      pts.push(new THREE.Vector2(r * Math.cos(a), (h - r) + r * Math.sin(a)));
    }
    pts.push(new THREE.Vector2(0.0, h));
    var geo = new THREE.LatheGeometry(pts, 24);
    geo.computeVertexNormals();
    return geo;
  }

  // Ceramic Bead Palette Bowl Geometry (LatheGeometry, 36 segments)
  function createCeramicBowlGeometry(radius, height) {
    var R = radius || 0.72;
    var H = height || 0.38;
    var pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(R * 0.62, 0.0),
      new THREE.Vector2(R * 0.70, H * 0.12),
      new THREE.Vector2(R * 0.94, H * 0.52),
      new THREE.Vector2(R * 1.0, H * 0.88),
      new THREE.Vector2(R * 0.95, H * 1.0),
      new THREE.Vector2(R * 0.86, H * 0.97),
      new THREE.Vector2(R * 0.78, H * 0.56),
      new THREE.Vector2(R * 0.52, H * 0.18),
      new THREE.Vector2(0.0, H * 0.15)
    ];
    var geo = new THREE.LatheGeometry(pts, 36);
    geo.computeVertexNormals();
    return geo;
  }

  // Normalize ExtrudeGeometry UVs onto XZ plane
  function normalizeHorizontalExtrudeUVs(geo, span) {
    var pos = geo.attributes.position;
    var uv = geo.attributes.uv;
    if (!uv) return;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i);
      var z = pos.getZ(i);
      uv.setXY(i, x / span + 0.5, z / span + 0.5);
    }
    uv.needsUpdate = true;
  }

  // Shaped Pegboard Base Geometry ('SQUARE', 'ROUNDED_SQUARE', 'STAR', 'CAT')
  function createShapedPegboardGeometry(shapeType, boardSize, thickness) {
    var half = boardSize * 0.5 + 0.34;
    var h = thickness || 0.24;

    if (shapeType === 'SQUARE' || shapeType === 'ROUNDED_SQUARE') {
      var corner = shapeType === 'ROUNDED_SQUARE' ? 0.36 : 0.22;
      var shape = new THREE.Shape();
      shape.moveTo(-half + corner, -half);
      shape.lineTo(half - corner, -half);
      shape.quadraticCurveTo(half, -half, half, -half + corner);
      shape.lineTo(half, half - corner);
      shape.quadraticCurveTo(half, half, half - corner, half);
      shape.lineTo(-half + corner, half);
      shape.quadraticCurveTo(-half, half, -half, half - corner);
      shape.lineTo(-half, -half + corner);
      shape.quadraticCurveTo(-half, -half, -half + corner, -half);

      var ext = new THREE.ExtrudeGeometry(shape, {
        depth: h * 0.72,
        bevelEnabled: true,
        bevelThickness: h * 0.18,
        bevelSize: 0.06,
        bevelSegments: 5,
        curveSegments: 24
      });
      ext.rotateX(-Math.PI * 0.5);
      ext.translate(0, h * 0.18, 0);
      normalizeHorizontalExtrudeUVs(ext, boardSize + 0.8);
      ext.computeVertexNormals();
      return ext;
    }

    if (shapeType === 'STAR') {
      var starShape = new THREE.Shape();
      var outerR = half * 1.12;
      var innerR = half * 0.58;
      var pts = [];
      for (var i = 0; i < 10; i++) {
        // Orient top point along -Z in 3D (which corresponds to +Y in 2D before rotateX(-PI/2))
        var ang = Math.PI * 0.5 + (i * Math.PI) / 5;
        var rad = i % 2 === 0 ? outerR : innerR;
        pts.push(new THREE.Vector2(Math.cos(ang) * rad, Math.sin(ang) * rad));
      }
      // Smooth quadratic rounded tips around every vertex
      for (var k = 0; k < 10; k++) {
        var prev = pts[(k + 9) % 10];
        var curr = pts[k];
        var next = pts[(k + 1) % 10];
        var pA = prev.clone().lerp(curr, 0.76);
        var pB = curr.clone().lerp(next, 0.24);
        if (k === 0) starShape.moveTo(pA.x, pA.y);
        else starShape.lineTo(pA.x, pA.y);
        starShape.quadraticCurveTo(curr.x, curr.y, pB.x, pB.y);
      }
      starShape.closePath();

      var starGeo = new THREE.ExtrudeGeometry(starShape, {
        depth: h * 0.72,
        bevelEnabled: true,
        bevelThickness: h * 0.18,
        bevelSize: 0.06,
        bevelSegments: 5,
        curveSegments: 24
      });
      starGeo.rotateX(-Math.PI * 0.5);
      starGeo.translate(0, h * 0.18, 0);
      normalizeHorizontalExtrudeUVs(starGeo, boardSize + 1.0);
      starGeo.computeVertexNormals();
      return starGeo;
    }

    // 'CAT' rounded cat-head silhouette with cute ears
    var catShape = new THREE.Shape();
    var R = half * 0.98;
    catShape.moveTo(0, -R * 0.95);
    catShape.bezierCurveTo(R * 0.72, -R * 0.95, R * 1.04, -R * 0.42, R * 1.0, R * 0.22);
    // Right ear
    catShape.lineTo(R * 0.88, R * 1.02);
    catShape.quadraticCurveTo(R * 0.76, R * 1.14, R * 0.56, R * 0.96);
    catShape.lineTo(R * 0.30, R * 0.72);
    // Forehead
    catShape.quadraticCurveTo(0, R * 0.78, -R * 0.30, R * 0.72);
    // Left ear
    catShape.lineTo(-R * 0.56, R * 0.96);
    catShape.quadraticCurveTo(-R * 0.76, R * 1.14, -R * 0.88, R * 1.02);
    catShape.lineTo(-R * 1.0, R * 0.22);
    catShape.bezierCurveTo(-R * 1.04, -R * 0.42, -R * 0.72, -R * 0.95, 0, -R * 0.95);

    var catGeo = new THREE.ExtrudeGeometry(catShape, {
      depth: h * 0.72,
      bevelEnabled: true,
      bevelThickness: h * 0.18,
      bevelSize: 0.06,
      bevelSegments: 5,
      curveSegments: 24
    });
    catGeo.rotateX(-Math.PI * 0.5);
    catGeo.translate(0, h * 0.18, 0);
    normalizeHorizontalExtrudeUVs(catGeo, boardSize + 1.0);
    catGeo.computeVertexNormals();
    return catGeo;
  }

  // Sculpted 3D Clothes Iron Group (ExtrudeGeometry soleplate + beveled enamel shell + TubeGeometry walnut handle + brass dial)
  function createClothesIronGroup(mats) {
    var ironGroup = new THREE.Group();

    // Pointed teardrop soleplate shape (nose pointing toward -Z in 3D)
    var soleShape = new THREE.Shape();
    soleShape.moveTo(0, 1.12); // nose tip (+Y in 2D -> -Z after rotateX(-PI/2))
    soleShape.bezierCurveTo(0.55, 0.78, 0.78, 0.12, 0.72, -0.82);
    soleShape.quadraticCurveTo(0.68, -1.04, 0.44, -1.06);
    soleShape.lineTo(-0.44, -1.06);
    soleShape.quadraticCurveTo(-0.68, -1.04, -0.72, -0.82);
    soleShape.bezierCurveTo(-0.78, 0.12, -0.55, 0.78, 0, 1.12);

    var soleGeo = new THREE.ExtrudeGeometry(soleShape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.035,
      bevelSegments: 5,
      curveSegments: 28
    });
    soleGeo.rotateX(-Math.PI * 0.5);
    soleGeo.translate(0, 0.035, 0);
    normalizeHorizontalExtrudeUVs(soleGeo, 2.4);
    soleGeo.computeVertexNormals();

    var soleMesh = new THREE.Mesh(soleGeo, mats.matBrushedSteel);
    soleMesh.castShadow = true;
    soleMesh.receiveShadow = true;
    ironGroup.add(soleMesh);

    // Upper coral-enamel shell
    var shellGeo = new THREE.ExtrudeGeometry(soleShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.07,
      bevelSegments: 6,
      curveSegments: 28
    });
    shellGeo.rotateX(-Math.PI * 0.5);
    shellGeo.scale(0.88, 1.0, 0.88);
    shellGeo.translate(0, 0.21, 0.03);
    normalizeHorizontalExtrudeUVs(shellGeo, 2.2);
    shellGeo.computeVertexNormals();

    var shellMesh = new THREE.Mesh(shellGeo, mats.matIronShell);
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = true;
    ironGroup.add(shellMesh);

    // Brass temperature dial on top of shell
    var dialPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.24, 0.0),
      new THREE.Vector2(0.22, 0.10),
      new THREE.Vector2(0.14, 0.15),
      new THREE.Vector2(0.0, 0.16)
    ];
    var dialGeo = new THREE.LatheGeometry(dialPts, 28);
    var dialMesh = new THREE.Mesh(dialGeo, mats.matBrassHook);
    dialMesh.position.set(0, 0.63, -0.05);
    dialMesh.castShadow = true;
    ironGroup.add(dialMesh);

    // Ergonomic arched walnut handle via TubeGeometry
    var handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.55, -0.58),
      new THREE.Vector3(0, 1.04, -0.45),
      new THREE.Vector3(0, 1.14, 0.08),
      new THREE.Vector3(0, 1.02, 0.58),
      new THREE.Vector3(0, 0.54, 0.70)
    ]);
    var handleGeo = new THREE.TubeGeometry(handleCurve, 32, 0.135, 20, false);
    var handleMesh = new THREE.Mesh(handleGeo, mats.matWalnutTrim);
    handleMesh.castShadow = true;
    handleMesh.receiveShadow = true;
    ironGroup.add(handleMesh);

    // Braided linen fabric cord curving upward at heel so it never tangles
    var cordCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.45, 0.85),
      new THREE.Vector3(0.08, 0.78, 1.15),
      new THREE.Vector3(0.22, 1.32, 1.35),
      new THREE.Vector3(0.35, 1.95, 1.42)
    ]);
    var cordGeo = new THREE.TubeGeometry(cordCurve, 20, 0.052, 14, false);
    var cordMesh = new THREE.Mesh(cordGeo, mats.matLinenMat);
    cordMesh.castShadow = true;
    ironGroup.add(cordMesh);

    return ironGroup;
  }

  // Brass Wall Hook Geometry (Torus arc + Lathe wall flange)
  function createBrassHookGroup(mats) {
    var g = new THREE.Group();
    var flangePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.16, 0.0),
      new THREE.Vector2(0.14, 0.06),
      new THREE.Vector2(0.06, 0.09),
      new THREE.Vector2(0.0, 0.09)
    ];
    var flangeGeo = new THREE.LatheGeometry(flangePts, 24);
    flangeGeo.rotateX(Math.PI * 0.5);
    var flange = new THREE.Mesh(flangeGeo, mats.matBrassHook);
    flange.castShadow = true;
    g.add(flange);

    var hookCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0.06),
      new THREE.Vector3(0, -0.04, 0.24),
      new THREE.Vector3(0, 0.06, 0.34),
      new THREE.Vector3(0, 0.20, 0.30)
    ]);
    var hookGeo = new THREE.TubeGeometry(hookCurve, 18, 0.036, 14, false);
    var hook = new THREE.Mesh(hookGeo, mats.matBrassHook);
    hook.castShadow = true;
    g.add(hook);
    return g;
  }

  global.GEOMETRY = {
    createRoomEnvironmentScene: createRoomEnvironmentScene,
    createRoundedBoxGeometry: createRoundedBoxGeometry,
    createHollowBeadGeometry: createHollowBeadGeometry,
    createBeadCorePlugGeometry: createBeadCorePlugGeometry,
    createFusionBridgeGeometry: createFusionBridgeGeometry,
    createPegPinGeometry: createPegPinGeometry,
    createCeramicBowlGeometry: createCeramicBowlGeometry,
    createShapedPegboardGeometry: createShapedPegboardGeometry,
    createClothesIronGroup: createClothesIronGroup,
    createBrassHookGroup: createBrassHookGroup
  };
})(window);
