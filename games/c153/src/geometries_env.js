/* ============================================================================
 * Smooth 3D Geometries, Studio RoomEnvironment & Dynamic Bulging Straw Mesh
 * ============================================================================ */
(function (global) {
  'use strict';

  // Studio RoomEnvironment for PMREMGenerator reflections (compatible with Three.js r128)
  function createRoomEnvironment() {
    const scene = new THREE.Scene();
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    boxGeo.deleteAttribute('uv');

    const roomMat = new THREE.MeshStandardMaterial({
      side: THREE.BackSide,
      color: 0xd8cfc4,
      metalness: 0.0,
      roughness: 0.85
    });
    const room = new THREE.Mesh(boxGeo, roomMat);
    room.scale.set(30, 26, 30);
    room.position.set(0, 10, 0);
    scene.add(room);

    function addLightPanel(x, y, z, sx, sy, sz, hex, intensity) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(hex).multiplyScalar(intensity)
      });
      const m = new THREE.Mesh(boxGeo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      scene.add(m);
    }

    // Warm sunlit window panel + cool sky bounce + rim panels
    addLightPanel(-13.5, 11.0, 4.0, 0.2, 9.0, 10.0, 0xfff3de, 4.8);
    addLightPanel(13.5, 10.0, -3.0, 0.2, 7.0, 8.0, 0xd9ecff, 3.2);
    addLightPanel(0.0, 22.5, 2.0, 11.0, 0.2, 11.0, 0xfffaf0, 4.2);
    addLightPanel(3.5, 6.5, 14.2, 8.0, 5.0, 0.2, 0xffe9cc, 2.8);
    addLightPanel(-4.0, 5.0, -14.2, 9.0, 6.0, 0.2, 0xcce2ff, 2.2);

    // Subtle dark studio reflector blocks for crisp glass silhouette contrast
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a211b, roughness: 0.6 });
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(boxGeo, darkMat);
      b.scale.set(2.5, 4.0, 2.5);
      b.position.set((i - 1.5) * 6.0, -1.0, -9.0);
      scene.add(b);
    }
    return scene;
  }

  // True RoundedBoxGeometry (subdivided box projected onto corner spheres, smooth normals & UVs)
  function createRoundedBoxGeometry(width, height, depth, radius, segments) {
    const seg = Math.max(4, segments || 6);
    const totalSeg = seg * 3;
    const geo = new THREE.BoxGeometry(width, height, depth, totalSeg, totalSeg, totalSeg);
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;

    const r = Math.min(radius, width * 0.48, height * 0.48, depth * 0.48);
    const hx = width * 0.5 - r;
    const hy = height * 0.5 - r;
    const hz = depth * 0.5 - r;

    const v = new THREE.Vector3();
    const c = new THREE.Vector3();
    const n = new THREE.Vector3();

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      c.set(
        Math.max(-hx, Math.min(hx, v.x)),
        Math.max(-hy, Math.min(hy, v.y)),
        Math.max(-hz, Math.min(hz, v.z))
      );
      n.subVectors(v, c);
      const len = n.length();
      if (len > 1e-6) {
        n.divideScalar(len);
        pos.setXYZ(i, c.x + n.x * r, c.y + n.y * r, c.z + n.z * r);
        norm.setXYZ(i, n.x, n.y, n.z);
      }
    }
    pos.needsUpdate = true;
    norm.needsUpdate = true;
    return geo;
  }

  // Radial-gradient soft contact shadow (AO decal) texture
  function createContactShadowTexture() {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.49);
    g.addColorStop(0.0, 'rgba(20, 11, 6, 0.52)');
    g.addColorStop(0.45, 'rgba(24, 14, 8, 0.26)');
    g.addColorStop(0.78, 'rgba(24, 14, 8, 0.07)');
    g.addColorStop(1.0, 'rgba(24, 14, 8, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  // Boba Cup LatheGeometry (48 radial segments, smooth curved wall, rolled rim)
  function createBobaCupGeometry() {
    const pts = [];
    // Inner center bottom -> outer base curve -> tapered side wall -> rolled drinking rim -> inner wall
    pts.push(new THREE.Vector2(0.0, 0.08));
    pts.push(new THREE.Vector2(0.56, 0.08));
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * (Math.PI * 0.5);
      pts.push(new THREE.Vector2(0.56 + Math.sin(a) * 0.11, 0.19 - Math.cos(a) * 0.11));
    }
    for (let i = 1; i <= 14; i++) {
      const t = i / 14;
      const r = 0.67 + t * 0.23;
      const y = 0.19 + t * 1.90;
      pts.push(new THREE.Vector2(r, y));
    }
    // Rolled lip rim at y = 2.09
    const rimCx = 0.925;
    const rimCy = 2.11;
    const rimR = 0.042;
    for (let i = 0; i <= 8; i++) {
      const a = -Math.PI * 0.8 + (i / 8) * (Math.PI * 1.85);
      pts.push(new THREE.Vector2(rimCx + Math.cos(a) * rimR, rimCy + Math.sin(a) * rimR));
    }
    // Inner wall back down to inner floor at y = 0.14
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const r = 0.865 - t * 0.235;
      const y = 2.07 - t * 1.93;
      pts.push(new THREE.Vector2(r, y));
    }
    pts.push(new THREE.Vector2(0.0, 0.14));
    return new THREE.LatheGeometry(pts, 48);
  }

  // Domed Cafe Lid LatheGeometry with central straw grommet opening
  function createDomedLidGeometry() {
    const pts = [];
    // Grommet inner lip around r = 0.275 up over smooth dome to snap rim r = 0.94
    pts.push(new THREE.Vector2(0.285, 2.34));
    pts.push(new THREE.Vector2(0.295, 2.41));
    pts.push(new THREE.Vector2(0.325, 2.42));
    for (let i = 1; i <= 14; i++) {
      const t = i / 14;
      const angle = (1 - t) * (Math.PI * 0.44);
      const r = 0.325 + t * 0.595;
      const y = 2.11 + Math.sin(angle) * 0.305;
      pts.push(new THREE.Vector2(r, y));
    }
    pts.push(new THREE.Vector2(0.955, 2.11));
    pts.push(new THREE.Vector2(0.955, 2.05));
    pts.push(new THREE.Vector2(0.915, 2.05));
    return new THREE.LatheGeometry(pts, 48);
  }

  // Milk Tea Liquid Volume LatheGeometry
  function createMilkTeaVolumeGeometry(levelY) {
    const topY = levelY || 1.80;
    const frac = (topY - 0.15) / (2.07 - 0.15);
    const topR = 0.635 + frac * 0.22;
    const pts = [
      new THREE.Vector2(0.0, 0.15),
      new THREE.Vector2(0.61, 0.15),
      new THREE.Vector2(0.635, 0.20)
    ];
    for (let i = 1; i <= 10; i++) {
      const t = i / 10;
      pts.push(new THREE.Vector2(0.635 + (topR - 0.635) * t, 0.20 + (topY - 0.20) * t));
    }
    pts.push(new THREE.Vector2(0.0, topY));
    return new THREE.LatheGeometry(pts, 40);
  }

  // Glass Collection Bowl LatheGeometry (48 segments, rounded rim & thick foot)
  function createGlassBowlGeometry() {
    const pts = [];
    pts.push(new THREE.Vector2(0.0, 0.04));
    pts.push(new THREE.Vector2(0.46, 0.04));
    pts.push(new THREE.Vector2(0.50, 0.10));
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const a = t * (Math.PI * 0.46);
      const r = 0.48 + Math.sin(a) * 0.44;
      const y = 0.10 + (1 - Math.cos(a)) * 0.68;
      pts.push(new THREE.Vector2(r, y));
    }
    // Rounded bowl lip
    const lipR = 0.035;
    const lipCx = 0.885;
    const lipCy = 0.72;
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI;
      pts.push(new THREE.Vector2(lipCx + Math.cos(a) * lipR, lipCy + Math.sin(a) * lipR));
    }
    // Inner bowl hemisphere down to y = 0.12
    for (let i = 14; i >= 0; i--) {
      const t = i / 14;
      const a = t * (Math.PI * 0.46);
      const r = 0.43 + Math.sin(a) * 0.42;
      const y = 0.13 + (1 - Math.cos(a)) * 0.61;
      pts.push(new THREE.Vector2(r, y));
    }
    pts.push(new THREE.Vector2(0.0, 0.13));
    return new THREE.LatheGeometry(pts, 48);
  }

  // Ceramic Saucer LatheGeometry
  function createSaucerGeometry(outerR) {
    const R = outerR || 1.12;
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(R * 0.58, 0.0),
      new THREE.Vector2(R * 0.64, 0.03),
      new THREE.Vector2(R * 0.96, 0.095),
      new THREE.Vector2(R, 0.125),
      new THREE.Vector2(R * 0.98, 0.148),
      new THREE.Vector2(R * 0.90, 0.115),
      new THREE.Vector2(R * 0.56, 0.048),
      new THREE.Vector2(0.0, 0.045)
    ];
    return new THREE.LatheGeometry(pts, 48);
  }

  // Macaron Shell LatheGeometry
  function createMacaronGeometry() {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const a = (t - 0.5) * Math.PI;
      const r = Math.cos(a) * 0.24;
      const y = Math.sin(a) * 0.13;
      pts.push(new THREE.Vector2(Math.max(0.001, r), y));
    }
    return new THREE.LatheGeometry(pts, 32);
  }

  // Dynamic Deformable Wide Boba Straw (32 radial x 40 axial rings)
  // Bends smoothly around lid pivot, angles spout toward bowl, and BULGES radially around jammed pearls!
  class DynamicStrawMesh {
    constructor(material) {
      this.radialSegs = 32;
      this.axialSegs = 40;
      this.baseOuterR = 0.268;
      this.length = 3.15;

      const numVerts = (this.axialSegs + 1) * (this.radialSegs + 1);
      const positions = new Float32Array(numVerts * 3);
      const normals = new Float32Array(numVerts * 3);
      const uvs = new Float32Array(numVerts * 2);
      const indices = [];

      for (let j = 0; j <= this.axialSegs; j++) {
        for (let i = 0; i <= this.radialSegs; i++) {
          const idx2 = (j * (this.radialSegs + 1) + i) * 2;
          uvs[idx2] = i / this.radialSegs;
          uvs[idx2 + 1] = j / this.axialSegs;
        }
      }

      for (let j = 0; j < this.axialSegs; j++) {
        for (let i = 0; i < this.radialSegs; i++) {
          const a = j * (this.radialSegs + 1) + i;
          const b = a + 1;
          const c = a + (this.radialSegs + 1);
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }

      this.geometry = new THREE.BufferGeometry();
      this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      this.geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      this.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      this.geometry.setIndex(indices);

      this.mesh = new THREE.Mesh(this.geometry, material);
      this.mesh.castShadow = true;
      this.mesh.receiveShadow = false;
      this.maxBulge = 0;

      this._p = new THREE.Vector3();
      this._t = new THREE.Vector3();
      this._n = new THREE.Vector3();
      this._b = new THREE.Vector3();
    }

    // Evaluate centerline point & tangent along straw parameter s in [0, this.length]
    evaluateCenterline(s, strawState, outPos) {
      // strawState supplies pivot, bottomPos, topSpoutPos, bendPos
      const t = Math.max(0, Math.min(1, s / this.length));
      // Quadratic/cubic smooth curve from bottomPos -> pivot -> bendPos -> topSpoutPos
      if (t <= 0.72) {
        const u = t / 0.72;
        outPos.lerpVectors(strawState.bottomPos, strawState.bendPos, u);
        // Subtle flex bow when sucking hard
        outPos.x += Math.sin(u * Math.PI) * strawState.flexBowX;
      } else {
        const u = (t - 0.72) / 0.28;
        // Smooth accordion bend toward right collection bowl
        const uSmooth = u * u * (3 - 2 * u);
        const midX = strawState.bendPos.x + (strawState.spoutPos.x - strawState.bendPos.x) * uSmooth;
        const midY = strawState.bendPos.y + (strawState.spoutPos.y - strawState.bendPos.y) * Math.sin(u * Math.PI * 0.5);
        const midZ = strawState.bendPos.z + (strawState.spoutPos.z - strawState.bendPos.z) * uSmooth;
        outPos.set(midX, midY, midZ);
      }
      return outPos;
    }

    update(strawState, bulgeSamples, timeSec) {
      const posAttr = this.geometry.attributes.position;
      const posArr = posAttr.array;
      const p0 = new THREE.Vector3();
      const p1 = new THREE.Vector3();
      let peakBulge = 0;

      for (let j = 0; j <= this.axialSegs; j++) {
        const frac = j / this.axialSegs;
        const s = frac * this.length;
        this.evaluateCenterline(s, strawState, this._p);

        const ds = 0.03;
        this.evaluateCenterline(Math.max(0, s - ds), strawState, p0);
        this.evaluateCenterline(Math.min(this.length, s + ds), strawState, p1);
        this._t.subVectors(p1, p0).normalize();

        // Orthonormal ring frame
        this._b.set(0, 0, 1);
        if (Math.abs(this._t.dot(this._b)) > 0.92) this._b.set(1, 0, 0);
        this._n.crossVectors(this._b, this._t).normalize();
        this._b.crossVectors(this._t, this._n).normalize();

        // Accordion bellows pleats near s in [2.18, 2.48]
        let r = this.baseOuterR;
        if (frac > 0.68 && frac < 0.78) {
          const pleat = Math.sin(((frac - 0.68) / 0.10) * Math.PI * 8);
          r += pleat * 0.018;
        }
        // Subtle flared intake lip at bottom (frac < 0.06)
        if (frac < 0.06) {
          const flare = 1 - frac / 0.06;
          r += flare * flare * 0.055;
        }

        // Dynamic radial bulge from Verlet pearl compression at height s
        let bulge = 0;
        if (bulgeSamples) {
          for (let k = 0; k < bulgeSamples.length; k++) {
            const bs = bulgeSamples[k];
            const dist = Math.abs(s - bs.s);
            if (dist < 0.42) {
              const w = Math.cos((dist / 0.42) * Math.PI * 0.5);
              bulge += bs.amount * w * w;
            }
          }
        }
        bulge = Math.min(0.145, bulge);
        if (bulge > peakBulge) peakBulge = bulge;

        // Suction breathing pulse when jammed
        if (strawState.jamStrain > 0 && bulge > 0.02) {
          bulge += Math.sin(timeSec * 18.0) * 0.014 * strawState.jamStrain;
        }
        r += bulge;

        for (let i = 0; i <= this.radialSegs; i++) {
          const ang = (i / this.radialSegs) * Math.PI * 2;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const rx = (this._n.x * ca + this._b.x * sa) * r;
          const ry = (this._n.y * ca + this._b.y * sa) * r;
          const rz = (this._n.z * ca + this._b.z * sa) * r;

          const vIdx = (j * (this.radialSegs + 1) + i) * 3;
          posArr[vIdx] = this._p.x + rx;
          posArr[vIdx + 1] = this._p.y + ry;
          posArr[vIdx + 2] = this._p.z + rz;
        }
      }

      this.maxBulge = peakBulge;
      posAttr.needsUpdate = true;
      this.geometry.computeVertexNormals();
    }
  }

  global.SceneGeometries = {
    createRoomEnvironment,
    createRoundedBoxGeometry,
    createContactShadowTexture,
    createBobaCupGeometry,
    createDomedLidGeometry,
    createMilkTeaVolumeGeometry,
    createGlassBowlGeometry,
    createSaucerGeometry,
    createMacaronGeometry,
    DynamicStrawMesh
  };
})(window);
