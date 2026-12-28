/* ============================================================================
 * soft_particles.js
 * Mandatory Technique: Soft-Particle Splatting (ソフトパーティクル・スプラット法)
 * - Total Particles: 6,144 depth-dissolving camera-facing billboard splats
 *   * [0 .. 2559]    (2,560): Ambient 3D swirling winter snowfall (舞う雪)
 *   * [2560 .. 4607] (2,048): Dynamic snow-smoke plumes, shovel spray, chimney
 *                             white smoke & impact bursts (雪煙)
 *   * [4608 .. 6143] (1,536): Volumetric accumulated snow surface splats hugging
 *                             heightmap snow mountains & road banks (積もる雪)
 * - Single Draw Call Aggregation:
 *   All 6,144 splats share ONE THREE.InstancedBufferGeometry (4-vertex unit quad)
 *   and ONE THREE.ShaderMaterial mesh rendered in a single gl.drawElementsInstanced
 *   call, sampling the half-resolution RGBADepthPacking scene depth buffer (tDepth)
 *   to dissolve intersections smoothly without hard billboard clipping seams.
 * ============================================================================ */
(function (global) {
  'use strict';

  const FALL_COUNT = 2560;
  const SMOKE_COUNT = 2048;
  const ACCUM_COUNT = 1536;
  const TOTAL_PARTICLES = FALL_COUNT + SMOKE_COUNT + ACCUM_COUNT; // 6,144 particles

  const FALL_START = 0;
  const SMOKE_START = FALL_COUNT;
  const ACCUM_START = FALL_COUNT + SMOKE_COUNT;

  class SoftParticleSplatSystem {
    constructor(renderer, scene, oklchThreeColor) {
      this.renderer = renderer;
      this.scene = scene;
      this.totalCount = TOTAL_PARTICLES;
      this.fallCount = FALL_COUNT;
      this.smokeCount = SMOKE_COUNT;
      this.accumCount = ACCUM_COUNT;

      this.worldSpan = 24;
      this.smokeCursor = 0;
      this.accumCursor = 0;
      this._savedClearColor = new THREE.Color();

      // Half-resolution scene depth render target (RGBADepthPacking works identically on WebGL1 & WebGL2)
      const dSize = this._computeDepthSize();
      this.depthTarget = new THREE.WebGLRenderTarget(dSize.w, dSize.h, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        format: THREE.RGBAFormat,
        stencilBuffer: false,
        depthBuffer: true
      });
      this.depthMaterial = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking
      });

      // Base unit quad instanced 6,144 times -> 1 single draw call
      const baseQuad = new THREE.PlaneBufferGeometry(1, 1);
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = baseQuad.index;
      geo.attributes.position = baseQuad.attributes.position;
      geo.attributes.uv = baseQuad.attributes.uv;
      geo.instanceCount = TOTAL_PARTICLES;

      // Per-instance attributes
      // aPosScale: xyz = world center, w = billboard radius
      this.posScaleArray = new Float32Array(TOTAL_PARTICLES * 4);
      // aMeta: x = opacity, y = softDepthThickness (m), z = rotation (rad), w = kind (0=flake, 1=smoke, 2=accumSplat)
      this.metaArray = new Float32Array(TOTAL_PARTICLES * 4);
      // aTint: rgb linear snow/shadow tint
      this.tintArray = new Float32Array(TOTAL_PARTICLES * 3);

      // CPU simulation arrays for falling snow & smoke bursts
      this.fallVel = new Float32Array(FALL_COUNT * 4); // vx, vy, vz, phase
      this.smokeVel = new Float32Array(SMOKE_COUNT * 4); // vx, vy, vz, drag
      this.smokeLife = new Float32Array(SMOKE_COUNT * 3); // age, maxLife, baseAlpha

      this.attrPosScale = new THREE.InstancedBufferAttribute(this.posScaleArray, 4);
      this.attrMeta = new THREE.InstancedBufferAttribute(this.metaArray, 4);
      this.attrTint = new THREE.InstancedBufferAttribute(this.tintArray, 3);
      this.attrPosScale.setUsage(THREE.DynamicDrawUsage);
      this.attrMeta.setUsage(THREE.DynamicDrawUsage);
      this.attrTint.setUsage(THREE.DynamicDrawUsage);

      geo.setAttribute('aPosScale', this.attrPosScale);
      geo.setAttribute('aMeta', this.attrMeta);
      geo.setAttribute('aTint', this.attrTint);

      const fogCol = oklchThreeColor(0.83, 0.038, 236);

      this.material = new THREE.ShaderMaterial({
        uniforms: {
          tDepth: { value: this.depthTarget.texture },
          uResolution: { value: new THREE.Vector2(1024, 768) },
          uNear: { value: 0.5 },
          uFar: { value: 130.0 },
          uFogColor: { value: fogCol },
          uFogDensity: { value: 0.011 },
          uTime: { value: 0.0 }
        },
        vertexShader: [
          'attribute vec4 aPosScale;',
          'attribute vec4 aMeta;',
          'attribute vec3 aTint;',
          'varying vec2 vUv;',
          'varying float vViewZ;',
          'varying float vAlpha;',
          'varying float vSoftness;',
          'varying float vKind;',
          'varying vec3 vTint;',
          'void main() {',
          '  vUv = uv;',
          '  vAlpha = aMeta.x;',
          '  vSoftness = max(0.05, aMeta.y);',
          '  vKind = aMeta.w;',
          '  vTint = aTint;',
          '  if (vAlpha <= 0.002 || aPosScale.w <= 0.002) {',
          '    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
          '    vViewZ = -1.0;',
          '    return;',
          '  }',
          '  vec4 mvCenter = modelViewMatrix * vec4(aPosScale.xyz, 1.0);',
          '  float c = cos(aMeta.z);',
          '  float s = sin(aMeta.z);',
          '  vec2 rotated = vec2(position.x * c - position.y * s, position.x * s + position.y * c);',
          '  mvCenter.xy += rotated * (aPosScale.w * 2.0);',
          '  vViewZ = mvCenter.z;',
          '  gl_Position = projectionMatrix * mvCenter;',
          '}'
        ].join('\n'),
        fragmentShader: [
          '#include <packing>',
          'uniform sampler2D tDepth;',
          'uniform vec2 uResolution;',
          'uniform float uNear;',
          'uniform float uFar;',
          'uniform vec3 uFogColor;',
          'uniform float uFogDensity;',
          'uniform float uTime;',
          'varying vec2 vUv;',
          'varying float vViewZ;',
          'varying float vAlpha;',
          'varying float vSoftness;',
          'varying float vKind;',
          'varying vec3 vTint;',
          '',
          'float hash21(vec2 p) {',
          '  p = fract(p * vec2(123.34, 456.21));',
          '  p += dot(p, p + 45.32);',
          '  return fract(p.x * p.y);',
          '}',
          '',
          'void main() {',
          '  vec2 p = (vUv - 0.5) * 2.0;',
          '  float r2 = dot(p, p);',
          '  if (r2 > 1.0) discard;',
          '',
          '  // Soft radial splat kernel shaped by particle role',
          '  float radial;',
          '  if (vKind < 0.5) {',
          '    // Crisp-centered soft winter snowflake',
          '    radial = exp(-r2 * 4.2) * (1.0 - r2);',
          '  } else if (vKind < 1.5) {',
          '    // Billowing snow-smoke plume puff with organic edge',
          '    float angle = atan(p.y, p.x);',
          '    float puff = 0.88 + 0.12 * sin(angle * 5.0 + r2 * 4.0);',
          '    radial = pow(max(0.0, 1.0 - r2 * puff), 1.85);',
          '  } else {',
          '    // Pillowy accumulated snow surface splat with subtle dome shading',
          '    radial = pow(max(0.0, 1.0 - r2), 1.55);',
          '  }',
          '',
          '  // Depth-buffer soft particle intersection dissolve',
          '  vec2 screenUV = clamp(gl_FragCoord.xy / uResolution, 0.001, 0.999);',
          '  float sceneRawDepth = unpackRGBAToDepth(texture2D(tDepth, screenUV));',
          '  float sceneViewZ = perspectiveDepthToViewZ(sceneRawDepth, uNear, uFar);',
          '  float sceneDist = -sceneViewZ;',
          '  float partDist = -vViewZ;',
          '  float depthDelta = sceneDist - partDist;',
          '  if (depthDelta <= 0.0) discard;',
          '  float softFade = smoothstep(0.0, vSoftness, depthDelta);',
          '',
          '  float alpha = vAlpha * radial * softFade;',
          '  if (alpha <= 0.004) discard;',
          '',
          '  // Subtle top-lit volumetric rim shading inside each snow splat',
          '  float domeShade = 0.90 + 0.14 * clamp(p.y * 0.65 + (1.0 - r2) * 0.45, -0.4, 1.0);',
          '  vec3 col = vTint * domeShade;',
          '',
          '  // Exponential squared distance fog matching scene',
          '  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * partDist * partDist);',
          '  col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));',
          '',
          '  gl_FragColor = vec4(col, alpha);',
          '}'
        ].join('\n'),
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.NormalBlending
      });

      this.mesh = new THREE.Mesh(geo, this.material);
      this.mesh.frustumCulled = false;
      this.mesh.renderOrder = 15;
      this.scene.add(this.mesh);

      this._initFallingSnow();
      this._initSmokePool();
      this._initAccumPool();
    }

    _computeDepthSize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(256, Math.floor((window.innerWidth * dpr) * 0.5));
      const h = Math.max(256, Math.floor((window.innerHeight * dpr) * 0.5));
      return { w: w, h: h };
    }

    onResize() {
      const dSize = this._computeDepthSize();
      this.depthTarget.setSize(dSize.w, dSize.h);
    }

    _initFallingSnow() {
      const span = 23;
      for (let i = 0; i < FALL_COUNT; i++) {
        const i4 = (FALL_START + i) * 4;
        const i3 = (FALL_START + i) * 3;
        this.posScaleArray[i4] = (Math.random() * 2 - 1) * span;
        this.posScaleArray[i4 + 1] = Math.random() * 16.5 + 0.2;
        this.posScaleArray[i4 + 2] = (Math.random() * 2 - 1) * span;
        this.posScaleArray[i4 + 3] = 0.055 + Math.random() * 0.085;

        this.metaArray[i4] = 0.62 + Math.random() * 0.30;
        this.metaArray[i4 + 1] = 0.42; // soft depth fade distance (m)
        this.metaArray[i4 + 2] = Math.random() * Math.PI * 2;
        this.metaArray[i4 + 3] = 0.0; // kind 0 = falling flake

        this.tintArray[i3] = 0.96;
        this.tintArray[i3 + 1] = 0.98;
        this.tintArray[i3 + 2] = 1.0;

        const v4 = i * 4;
        this.fallVel[v4] = (Math.random() - 0.5) * 0.45;
        this.fallVel[v4 + 1] = -(0.85 + Math.random() * 1.15);
        this.fallVel[v4 + 2] = (Math.random() - 0.5) * 0.45;
        this.fallVel[v4 + 3] = Math.random() * Math.PI * 2;
      }
    }

    _initSmokePool() {
      for (let i = 0; i < SMOKE_COUNT; i++) {
        const idx = SMOKE_START + i;
        const i4 = idx * 4;
        const i3 = idx * 3;
        this.posScaleArray[i4 + 1] = -50;
        this.posScaleArray[i4 + 3] = 0.0;
        this.metaArray[i4] = 0.0;
        this.metaArray[i4 + 1] = 0.65;
        this.metaArray[i4 + 3] = 1.0; // kind 1 = billowing snow smoke
        this.tintArray[i3] = 0.95;
        this.tintArray[i3 + 1] = 0.97;
        this.tintArray[i3 + 2] = 1.0;
        this.smokeLife[i * 3] = 10;
        this.smokeLife[i * 3 + 1] = 1;
      }
    }

    _initAccumPool() {
      for (let i = 0; i < ACCUM_COUNT; i++) {
        const idx = ACCUM_START + i;
        const i4 = idx * 4;
        const i3 = idx * 3;
        this.posScaleArray[i4 + 1] = -50;
        this.posScaleArray[i4 + 3] = 0.0;
        this.metaArray[i4] = 0.0;
        this.metaArray[i4 + 1] = 0.78;
        this.metaArray[i4 + 3] = 2.0; // kind 2 = accumulated surface snow splat
        this.tintArray[i3] = 0.94;
        this.tintArray[i3 + 1] = 0.97;
        this.tintArray[i3 + 2] = 1.0;
      }
    }

    resetAccumSplats() {
      this.accumCursor = 0;
      this._initAccumPool();
      this.attrPosScale.needsUpdate = true;
      this.attrMeta.needsUpdate = true;
    }

    seedAmbientSurfaceSplats(heightSampler, boundsRadius, count) {
      const n = Math.min(count, 520);
      for (let i = 0; i < n; i++) {
        const x = (Math.random() * 2 - 1) * boundsRadius;
        const z = (Math.random() * 2 - 1) * boundsRadius;
        const h = heightSampler(x, z);
        if (h > 0.12) {
          this.addAccumulationSplat(
            x,
            h + 0.06,
            z,
            0.48 + Math.random() * 0.45,
            0.34 + Math.random() * 0.18
          );
        }
      }
    }

    // Emit billowing snow-smoke particles (shovel scrape, throw splash, snowman shake, chimney puff)
    emitSnowBurst(wx, wy, wz, count, opts) {
      const speed = (opts && opts.speed) !== undefined ? opts.speed : 2.6;
      const upBias = (opts && opts.upBias) !== undefined ? opts.upBias : 1.8;
      const radiusBase = (opts && opts.radius) !== undefined ? opts.radius : 0.34;
      const lifeBase = (opts && opts.life) !== undefined ? opts.life : 0.85;
      const alphaBase = (opts && opts.alpha) !== undefined ? opts.alpha : 0.68;
      const softness = (opts && opts.softness) !== undefined ? opts.softness : 0.68;
      const spread = (opts && opts.spread) !== undefined ? opts.spread : 0.35;
      const tintR = (opts && opts.tintR) !== undefined ? opts.tintR : 0.96;
      const tintG = (opts && opts.tintG) !== undefined ? opts.tintG : 0.98;
      const tintB = (opts && opts.tintB) !== undefined ? opts.tintB : 1.0;

      for (let n = 0; n < count; n++) {
        const slot = this.smokeCursor;
        this.smokeCursor = (this.smokeCursor + 1) % SMOKE_COUNT;

        const idx = SMOKE_START + slot;
        const i4 = idx * 4;
        const i3 = idx * 3;
        const s4 = slot * 4;
        const s3 = slot * 3;

        const ang = Math.random() * Math.PI * 2;
        const spd = speed * (0.35 + Math.random() * 0.85);

        this.posScaleArray[i4] = wx + (Math.random() - 0.5) * spread;
        this.posScaleArray[i4 + 1] = wy + Math.random() * 0.22;
        this.posScaleArray[i4 + 2] = wz + (Math.random() - 0.5) * spread;
        this.posScaleArray[i4 + 3] = radiusBase * (0.7 + Math.random() * 0.7);

        this.metaArray[i4] = alphaBase;
        this.metaArray[i4 + 1] = softness;
        this.metaArray[i4 + 2] = Math.random() * Math.PI * 2;
        this.metaArray[i4 + 3] = 1.0;

        this.tintArray[i3] = tintR;
        this.tintArray[i3 + 1] = tintG;
        this.tintArray[i3 + 2] = tintB;

        this.smokeVel[s4] = Math.cos(ang) * spd;
        this.smokeVel[s4 + 1] = upBias * (0.5 + Math.random() * 0.8);
        this.smokeVel[s4 + 2] = Math.sin(ang) * spd;
        this.smokeVel[s4 + 3] = (opts && opts.gravity !== undefined) ? opts.gravity : 4.2;

        this.smokeLife[s3] = 0.0;
        this.smokeLife[s3 + 1] = lifeBase * (0.75 + Math.random() * 0.55);
        this.smokeLife[s3 + 2] = alphaBase;
      }
    }

    // Place a persistent soft-particle snow splat over rising heightmap snow mountains
    addAccumulationSplat(wx, wy, wz, radius, alpha) {
      const slot = this.accumCursor;
      this.accumCursor = (this.accumCursor + 1) % ACCUM_COUNT;

      const idx = ACCUM_START + slot;
      const i4 = idx * 4;
      const i3 = idx * 3;

      this.posScaleArray[i4] = wx;
      this.posScaleArray[i4 + 1] = wy;
      this.posScaleArray[i4 + 2] = wz;
      this.posScaleArray[i4 + 3] = radius;

      this.metaArray[i4] = alpha !== undefined ? alpha : 0.46;
      this.metaArray[i4 + 1] = 0.82;
      this.metaArray[i4 + 2] = Math.random() * Math.PI * 2;
      this.metaArray[i4 + 3] = 2.0;

      this.tintArray[i3] = 0.95;
      this.tintArray[i3 + 1] = 0.975;
      this.tintArray[i3 + 2] = 1.0;
    }

    // Update accumulation splat heights in an edited world disc so splats ride on top of snow mountains
    syncAccumSplatsInRadius(cx, cz, radius, heightSampler) {
      const r2 = radius * radius;
      for (let i = 0; i < ACCUM_COUNT; i++) {
        const i4 = (ACCUM_START + i) * 4;
        if (this.metaArray[i4] <= 0.01) continue;
        const dx = this.posScaleArray[i4] - cx;
        const dz = this.posScaleArray[i4 + 2] - cz;
        if (dx * dx + dz * dz <= r2) {
          const h = heightSampler(this.posScaleArray[i4], this.posScaleArray[i4 + 2]);
          if (h < 0.08) {
            // Road was cleared here -> dissolve surface splat
            this.metaArray[i4] = 0.0;
            this.posScaleArray[i4 + 3] = 0.0;
          } else {
            this.posScaleArray[i4 + 1] = h + 0.08;
          }
        }
      }
    }

    update(dt, elapsed, activeSpan) {
      const span = Math.max(12, activeSpan + 4);

      // 1. Update 2,560 ambient falling snowflakes
      for (let i = 0; i < FALL_COUNT; i++) {
        const i4 = (FALL_START + i) * 4;
        const v4 = i * 4;
        const phase = this.fallVel[v4 + 3];

        this.posScaleArray[i4] += (this.fallVel[v4] + Math.sin(elapsed * 1.1 + phase) * 0.38) * dt;
        this.posScaleArray[i4 + 1] += this.fallVel[v4 + 1] * dt;
        this.posScaleArray[i4 + 2] += (this.fallVel[v4 + 2] + Math.cos(elapsed * 0.9 + phase) * 0.32) * dt;
        this.metaArray[i4 + 2] += 0.6 * dt;

        if (this.posScaleArray[i4 + 1] < -0.25) {
          this.posScaleArray[i4] = (Math.random() * 2 - 1) * span;
          this.posScaleArray[i4 + 1] = 13.5 + Math.random() * 4.5;
          this.posScaleArray[i4 + 2] = (Math.random() * 2 - 1) * span;
        }
      }

      // 2. Update 2,048 dynamic snow-smoke / spray / chimney particles
      const drag = Math.pow(0.18, dt);
      for (let i = 0; i < SMOKE_COUNT; i++) {
        const s3 = i * 3;
        const age = this.smokeLife[s3];
        const maxLife = this.smokeLife[s3 + 1];
        if (age >= maxLife) continue;

        const nextAge = age + dt;
        this.smokeLife[s3] = nextAge;
        const i4 = (SMOKE_START + i) * 4;

        if (nextAge >= maxLife) {
          this.metaArray[i4] = 0.0;
          this.posScaleArray[i4 + 3] = 0.0;
          continue;
        }

        const s4 = i * 4;
        const t = nextAge / maxLife;
        const grav = this.smokeVel[s4 + 3];

        this.smokeVel[s4] *= drag;
        this.smokeVel[s4 + 2] *= drag;
        this.smokeVel[s4 + 1] -= grav * dt;

        this.posScaleArray[i4] += this.smokeVel[s4] * dt;
        this.posScaleArray[i4 + 1] += this.smokeVel[s4 + 1] * dt;
        this.posScaleArray[i4 + 2] += this.smokeVel[s4 + 2] * dt;
        this.posScaleArray[i4 + 3] += 0.36 * dt;

        if (this.posScaleArray[i4 + 1] < 0.05 && grav > 0) {
          this.posScaleArray[i4 + 1] = 0.05;
          this.smokeVel[s4 + 1] = 0;
        }

        const fadeIn = Math.min(1.0, t * 6.0);
        const fadeOut = 1.0 - t * t;
        this.metaArray[i4] = this.smokeLife[s3 + 2] * fadeIn * fadeOut;
        this.metaArray[i4 + 2] += 0.8 * dt;
      }

      this.attrPosScale.needsUpdate = true;
      this.attrMeta.needsUpdate = true;
      this.attrTint.needsUpdate = true;
      this.material.uniforms.uTime.value = elapsed;
    }

    // Render opaque scene depth pre-pass so soft particles dissolve against real 3D geometry
    renderDepthPrepass(camera, excludeObjects) {
      this.mesh.visible = false;
      const prevVis = [];
      if (excludeObjects) {
        for (let i = 0; i < excludeObjects.length; i++) {
          const obj = excludeObjects[i];
          prevVis.push(obj ? obj.visible : false);
          if (obj) obj.visible = false;
        }
      }

      this.renderer.getClearColor(this._savedClearColor);
      const savedAlpha = this.renderer.getClearAlpha();
      const prevOverride = this.scene.overrideMaterial;

      this.scene.overrideMaterial = this.depthMaterial;
      // Clear to 1,1,1,1 so unpacked RGBADepth on background sky equals 1.0 (camera far plane)
      this.renderer.setClearColor(0xffffff, 1.0);
      this.renderer.setRenderTarget(this.depthTarget);
      this.renderer.clear(true, true, false);
      this.renderer.render(this.scene, camera);

      this.renderer.setRenderTarget(null);
      this.scene.overrideMaterial = prevOverride;
      this.renderer.setClearColor(this._savedClearColor, savedAlpha);

      if (excludeObjects) {
        for (let i = 0; i < excludeObjects.length; i++) {
          if (excludeObjects[i]) excludeObjects[i].visible = prevVis[i];
        }
      }
      this.mesh.visible = true;

      this.material.uniforms.uResolution.value.set(
        this.renderer.domElement.width,
        this.renderer.domElement.height
      );
      this.material.uniforms.uNear.value = camera.near;
      this.material.uniforms.uFar.value = camera.far;
    }
  }

  global.SoftParticleSplatSystem = SoftParticleSplatSystem;
})(window);
