(function (global) {
  'use strict';

  function createPRNG(seed) {
    let a = seed >>> 0;
    return function nextRandom() {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // Exact OKLCH -> linear sRGB -> gamma sRGB conversion
  function oklchToSRGB(L, C, hDeg) {
    const hRad = (hDeg * Math.PI) / 180;
    const a = C * Math.cos(hRad);
    const b = C * Math.sin(hRad);

    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    let rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    let gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    let bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    const toGamma = (c) => {
      const cl = clamp(c, 0, 1);
      return cl <= 0.0031308 ? 12.92 * cl : 1.055 * Math.pow(cl, 1 / 2.4) - 0.055;
    };

    return {
      r: Math.round(toGamma(rLin) * 255),
      g: Math.round(toGamma(gLin) * 255),
      b: Math.round(toGamma(bLin) * 255)
    };
  }

  function oklchToHex(L, C, hDeg) {
    const rgb = oklchToSRGB(L, C, hDeg);
    return (rgb.r << 16) | (rgb.g << 8) | rgb.b;
  }

  function oklchToCss(L, C, hDeg, alpha) {
    const rgb = oklchToSRGB(L, C, hDeg);
    if (alpha !== undefined && alpha < 1) {
      return 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + alpha + ')';
    }
    return 'rgb(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ')';
  }

  // Smooth RoundedBoxGeometry with analytical corner fillet normals and clean box UVs
  function createRoundedBoxGeometry(width, height, depth, radius, segments) {
    const THREE = global.THREE;
    const segs = Math.max(3, segments || 5);
    const r = Math.min(radius || 0.05, width * 0.48, height * 0.48, depth * 0.48);
    const geo = new THREE.BoxGeometry(width, height, depth, segs * 2, segs * 2, segs * 2);
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const uv = geo.attributes.uv;

    const hx = Math.max(0.0001, width * 0.5 - r);
    const hy = Math.max(0.0001, height * 0.5 - r);
    const hz = Math.max(0.0001, depth * 0.5 - r);

    const v = new THREE.Vector3();
    const c = new THREE.Vector3();
    const n = new THREE.Vector3();

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      c.set(
        clamp(v.x, -hx, hx),
        clamp(v.y, -hy, hy),
        clamp(v.z, -hz, hz)
      );
      n.subVectors(v, c);
      if (n.lengthSq() > 1e-10) {
        n.normalize();
      } else {
        n.fromBufferAttribute(norm, i).normalize();
      }
      v.copy(c).addScaledVector(n, r);
      pos.setXYZ(i, v.x, v.y, v.z);
      norm.setXYZ(i, n.x, n.y, n.z);

      // Tri-planar style clean UVs based on dominant normal axis
      const ax = Math.abs(n.x);
      const ay = Math.abs(n.y);
      const az = Math.abs(n.z);
      if (ay >= ax && ay >= az) {
        uv.setXY(i, (v.x / width) + 0.5, (v.z / depth) + 0.5);
      } else if (ax >= ay && ax >= az) {
        uv.setXY(i, (v.z / depth) + 0.5, (v.y / height) + 0.5);
      } else {
        uv.setXY(i, (v.x / width) + 0.5, (v.y / height) + 0.5);
      }
    }
    pos.needsUpdate = true;
    norm.needsUpdate = true;
    uv.needsUpdate = true;
    geo.computeBoundingSphere();
    return geo;
  }

  // Three.js RoomEnvironment studio lighting box for PMREMGenerator reflections
  function createRoomEnvironmentScene() {
    const THREE = global.THREE;
    if (THREE.RoomEnvironment) {
      return new THREE.RoomEnvironment();
    }
    const envScene = new THREE.Scene();
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    boxGeo.deleteAttribute('uv');

    const roomMat = new THREE.MeshStandardMaterial({
      side: THREE.BackSide,
      color: oklchToHex(0.82, 0.02, 235),
      metalness: 0.0,
      roughness: 0.85
    });
    const room = new THREE.Mesh(boxGeo, roomMat);
    room.scale.set(32, 26, 32);
    envScene.add(room);

    const makeLightPanel = (L, C, h, intensity, pos, scl) => {
      const mat = new THREE.MeshBasicMaterial({
        color: oklchToHex(L, C, h)
      });
      // Boost color channels for HDR PMREM bake
      mat.color.multiplyScalar(intensity);
      const mesh = new THREE.Mesh(boxGeo, mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.scale.set(scl[0], scl[1], scl[2]);
      envScene.add(mesh);
    };

    // Overhead warm skylight + cool window bounce panels + warm floor bounce
    makeLightPanel(0.95, 0.03, 85, 5.5, [0, 12.2, 0], [14, 0.4, 14]);
    makeLightPanel(0.88, 0.07, 230, 4.2, [-14.5, 4.5, -4.0], [0.5, 8.5, 16]);
    makeLightPanel(0.90, 0.05, 75, 3.6, [14.5, 5.0, 5.0], [0.5, 7.0, 12]);
    makeLightPanel(0.86, 0.06, 210, 3.2, [0, 4.0, -15.0], [16, 6.5, 0.5]);
    makeLightPanel(0.75, 0.04, 65, 1.8, [0, -12.0, 0], [18, 0.4, 18]);

    return envScene;
  }

  global.GameUtils = {
    createPRNG,
    clamp,
    lerp,
    oklchToSRGB,
    oklchToHex,
    oklchToCss,
    createRoundedBoxGeometry,
    createRoomEnvironmentScene
  };
})(typeof window !== 'undefined' ? window : globalThis);
