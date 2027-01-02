// ============================================================================
// Main 3D Application Controller, PerspectiveCamera Parallax Orbit,
// 3-Point Twilight Moonlight & Rim Lighting, Forgiving Tap & Drag-Sweep Raycaster,
// and Deterministic Interactive State & Propagation Verification
// ============================================================================
(function () {
  'use strict';

  const {
    SPEC_COUNTS,
    MECHANISM_CONFIG,
    PALETTE,
    ARRIVAL_STATES
  } = window.GameConfig;

  function initGame() {
    const container = document.getElementById('game-container');
    if (!container) return;

    // 1. WebGLRenderer with ACESFilmicToneMapping (calibrated exposure 0.94) & 2048 PCFSoftShadowMap
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // 2. Scene, Calibrated Atmospheric FogExp2 & Nighttime PMREM Environment
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(PALETTE.fogColor, 0.0135);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const envScene = new window.GameTextures.RoomEnvironment();
    const envRT = pmremGenerator.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();
    renderer.setRenderTarget(null);

    // 3. True 3D PerspectiveCamera (Dynamic Orbit + Parallax Shift on Interaction)
    const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 120);
    const camState = {
      azimuth: 0.0,
      targetAzimuth: 0.0,
      elevation: 0.40,
      targetElevation: 0.40,
      distance: 13.6,
      targetDistance: 13.6,
      lookX: 0.0,
      targetLookX: 0.0,
      lookY: 0.72
    };

    function updateCameraTransform(dt) {
      const k = Math.min(1, dt * 6.5);
      camState.azimuth += (camState.targetAzimuth - camState.azimuth) * k;
      camState.elevation += (camState.targetElevation - camState.elevation) * k;
      camState.distance += (camState.targetDistance - camState.distance) * k;
      camState.lookX += (camState.targetLookX - camState.lookX) * k;

      const cosE = Math.cos(camState.elevation);
      const sinE = Math.sin(camState.elevation);
      const cx = camState.lookX + Math.sin(camState.azimuth) * camState.distance * cosE;
      const cy = camState.lookY + sinE * camState.distance;
      const cz = Math.cos(camState.azimuth) * camState.distance * cosE;

      camera.position.set(cx, cy, cz);
      camera.lookAt(camState.lookX, camState.lookY, -0.1);
    }
    updateCameraTransform(1.0);

    // 4. 3-Point Waterside Night Lighting (Restrained Hemisphere + Oblique Moonlight Key + Back Rim)
    const hemiLight = new THREE.HemisphereLight(0x587bb4, 0x08110e, 0.26);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(PALETTE.moonLight, 1.18);
    dirLight.position.set(-8.2, 11.2, 3.6);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    dirLight.shadow.camera.near = 1.0;
    dirLight.shadow.camera.far = 34.0;
    dirLight.shadow.camera.left = -11.5;
    dirLight.shadow.camera.right = 11.5;
    dirLight.shadow.camera.top = 8.5;
    dirLight.shadow.camera.bottom = -8.5;
    dirLight.shadow.bias = -0.00035;
    dirLight.shadow.normalBias = 0.018;
    dirLight.shadow.radius = 2.0;
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0x7faeff, 0.40);
    rimLight.position.set(1.5, 4.8, -11.0);
    rimLight.castShadow = false;
    scene.add(rimLight);

    // 5. Build Procedural Textures, Pond Stage, 5 Choir Frogs, Audio & Mechanism Physics
    const textures = window.GameTextures.createAllTextures();
    const audio = new window.FrogChoirAudio();
    const pond = window.PondStage.buildPondEnvironment(scene, textures);
    const frogsApi = window.ChoirFrogs.createChoirFrogs(scene, textures, pond);
    const mechanism = window.MechanismPhysics.createMechanismEngine(frogsApi, pond, audio);

    // 6. Forgiving Tap & Drag-Sweep Input Controller (Evaluates real coordinates, drag vector & targets)
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const pointerSession = {
      active: false,
      pointerId: null,
      mode: 'NONE', // 'SWEEP_CLOSE' | 'SWEEP_OPEN' | 'RECOVER' | 'ORBIT_WATER'
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      startWorldX: 0,
      endWorldX: 0,
      touchedFrogs: {},
      releasedFrogIds: []
    };

    function clientToNdc(clientX, clientY) {
      const rect = renderer.domElement.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        y: -(((clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1)
      };
    }

    function pickFrogAtNdc(nx, ny) {
      ndc.set(nx, ny);
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(frogsApi.hitTargets, false);
      if (hits.length > 0 && hits[0].object.userData.frogId !== undefined) {
        return {
          frogId: hits[0].object.userData.frogId,
          point: hits[0].point.clone()
        };
      }
      return null;
    }

    function pickWaterAtNdc(nx, ny) {
      ndc.set(nx, ny);
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObject(pond.waterMesh, false);
      return hits.length > 0 ? hits[0].point.clone() : null;
    }

    function applyFrogGestureAction(frogId, worldPoint) {
      if (pointerSession.touchedFrogs[frogId]) return;
      pointerSession.touchedFrogs[frogId] = true;

      const f = frogsApi.frogs[frogId];
      if (!f) return;

      // Subtly shift 3D perspective camera focus toward interacted frog!
      camState.targetLookX = Math.max(-1.6, Math.min(1.6, f.posX * 0.22));

      if (pointerSession.mode === 'NONE') {
        // Decide gesture mode directly from the initial target's physical/logical state
        if (f.status === 'TUMBLED_DIZZY') {
          pointerSession.mode = 'RECOVER';
          mechanism.recoverTumbledFrog(frogId);
        } else if (f.mouthClosed) {
          pointerSession.mode = 'SWEEP_OPEN';
          if (mechanism.openFrogMouth(frogId)) {
            pointerSession.releasedFrogIds.push(frogId);
          }
        } else {
          pointerSession.mode = 'SWEEP_CLOSE';
          mechanism.closeFrogMouth(frogId);
        }
        pointerSession.startWorldX = worldPoint ? worldPoint.x : f.posX;
        pointerSession.endWorldX = pointerSession.startWorldX;
      } else if (pointerSession.mode === 'SWEEP_CLOSE') {
        if (f.status !== 'TUMBLED_DIZZY' && !f.mouthClosed) {
          mechanism.closeFrogMouth(frogId);
        }
      } else if (pointerSession.mode === 'SWEEP_OPEN') {
        if (f.status !== 'TUMBLED_DIZZY' && f.mouthClosed) {
          if (mechanism.openFrogMouth(frogId)) {
            pointerSession.releasedFrogIds.push(frogId);
          }
        }
      } else if (pointerSession.mode === 'RECOVER') {
        if (f.status === 'TUMBLED_DIZZY') {
          mechanism.recoverTumbledFrog(frogId);
        }
      }

      if (worldPoint) {
        pointerSession.endWorldX = worldPoint.x;
      } else {
        pointerSession.endWorldX = f.posX;
      }
    }

    // Programmatic & Live Pointer Handlers
    function handlePointerDownNdc(nx, ny, clientX, clientY) {
      audio.init();
      pointerSession.active = true;
      pointerSession.mode = 'NONE';
      pointerSession.startX = clientX || 0;
      pointerSession.startY = clientY || 0;
      pointerSession.lastX = clientX || 0;
      pointerSession.lastY = clientY || 0;
      pointerSession.touchedFrogs = {};
      pointerSession.releasedFrogIds = [];
      pointerSession.startWorldX = 0;
      pointerSession.endWorldX = 0;

      const hit = pickFrogAtNdc(nx, ny);
      if (hit) {
        applyFrogGestureAction(hit.frogId, hit.point);
      } else {
        pointerSession.mode = 'ORBIT_WATER';
        const wp = pickWaterAtNdc(nx, ny);
        if (wp) {
          pond.spawnRipple(wp.x, wp.z, 2.3);
          audio.playWaterSplash();
          mechanism.recordArrivalState(ARRIVAL_STATES.MISS_RIPPLE, {
            inputType: 'WATER_TAP_ORBIT',
            releasedFrogIds: []
          });
        }
      }
    }

    function handlePointerMoveNdc(nx, ny, clientX, clientY) {
      if (!pointerSession.active) return;

      const dxPx = (clientX || 0) - pointerSession.lastX;
      const dyPx = (clientY || 0) - pointerSession.lastY;
      pointerSession.lastX = clientX || 0;
      pointerSession.lastY = clientY || 0;

      const hit = pickFrogAtNdc(nx, ny);
      if (hit && pointerSession.mode !== 'ORBIT_WATER') {
        applyFrogGestureAction(hit.frogId, hit.point);
      } else if (hit && pointerSession.mode === 'ORBIT_WATER') {
        // Even if drag started slightly off-frog on water, sliding onto a frog engages forgiving sweep!
        pointerSession.mode = 'NONE';
        applyFrogGestureAction(hit.frogId, hit.point);
      } else if (pointerSession.mode === 'ORBIT_WATER') {
        // Dragging on sky or pond orbits the 3D PerspectiveCamera parallax smoothly!
        camState.targetAzimuth = Math.max(-0.56, Math.min(0.56, camState.targetAzimuth - dxPx * 0.0042));
        camState.targetElevation = Math.max(0.20, Math.min(0.72, camState.targetElevation + dyPx * 0.0034));
      } else {
        const wp = pickWaterAtNdc(nx, ny);
        if (wp) pointerSession.endWorldX = wp.x;
      }
    }

    function handlePointerUp() {
      if (!pointerSession.active) return;
      pointerSession.active = false;

      if (pointerSession.releasedFrogIds.length > 0) {
        const dragSpan = Math.abs(pointerSession.endWorldX - pointerSession.startWorldX);
        mechanism.evaluateReleaseTransition(pointerSession.releasedFrogIds, dragSpan);
      }
    }

    renderer.domElement.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch (err) {}
      pointerSession.pointerId = e.pointerId;
      const c = clientToNdc(e.clientX, e.clientY);
      handlePointerDownNdc(c.x, c.y, e.clientX, e.clientY);
    }, { passive: false });

    renderer.domElement.addEventListener('pointermove', function (e) {
      if (!pointerSession.active || (pointerSession.pointerId !== null && e.pointerId !== pointerSession.pointerId)) return;
      e.preventDefault();
      const c = clientToNdc(e.clientX, e.clientY);
      handlePointerMoveNdc(c.x, c.y, e.clientX, e.clientY);
    }, { passive: false });

    function onEndPointer(e) {
      if (pointerSession.pointerId !== null && e.pointerId !== pointerSession.pointerId) return;
      handlePointerUp();
      pointerSession.pointerId = null;
    }

    renderer.domElement.addEventListener('pointerup', onEndPointer);
    renderer.domElement.addEventListener('pointercancel', onEndPointer);

    // 7. HUD Icon-Only SVG Buttons (Audio Mute & Pond Reset — Zero Text / Zero Numbers)
    const btnMute = document.getElementById('btn-mute');
    const iconSoundOn = document.getElementById('icon-sound-on');
    const iconSoundOff = document.getElementById('icon-sound-off');
    if (btnMute) {
      btnMute.addEventListener('click', function (e) {
        e.stopPropagation();
        const isMuted = audio.toggleMute();
        btnMute.classList.toggle('muted', isMuted);
        if (iconSoundOn && iconSoundOff) {
          iconSoundOn.style.display = isMuted ? 'none' : 'block';
          iconSoundOff.style.display = isMuted ? 'block' : 'none';
        }
      });
    }

    const btnReset = document.getElementById('btn-reset');
    if (btnReset) {
      btnReset.addEventListener('click', function (e) {
        e.stopPropagation();
        audio.init();
        mechanism.resetAllFrogs();
        camState.targetAzimuth = 0.0;
        camState.targetElevation = 0.40;
        camState.targetDistance = 13.6;
        camState.targetLookX = 0.0;
        audio.playRecoveryBoing();
      });
    }

    // 8. Responsive Resize Handler
    function onResize() {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      camera.aspect = w / h;
      const baseDist = w < h ? 18.2 : (w / h < 1.35 ? 15.2 : 13.6);
      camState.targetDistance = baseDist;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    window.addEventListener('resize', onResize);
    onResize();
    updateCameraTransform(1.0);

    // 9. Main Animation Loop
    let prevTime = performance.now() * 0.001;

    function animate() {
      requestAnimationFrame(animate);
      const now = performance.now() * 0.001;
      const dt = Math.min(0.05, Math.max(0.001, now - prevTime));
      prevTime = now;

      // Dynamic camera subtle breathing & Stage 3/4 drama zoom
      let maxCheek = 0;
      for (let i = 0; i < frogsApi.frogs.length; i++) {
        if (frogsApi.frogs[i].cheekRadius > maxCheek) maxCheek = frogsApi.frogs[i].cheekRadius;
      }
      const baseDist = window.innerWidth < window.innerHeight ? 18.2 : (window.innerWidth / window.innerHeight < 1.35 ? 15.2 : 13.6);
      camState.targetDistance = baseDist - Math.min(1.1, Math.max(0, maxCheek - 0.6) * 0.65);

      mechanism.update(dt);
      pond.update(now, dt);
      frogsApi.updateFrogsVisuals(now, dt);
      updateCameraTransform(dt);

      renderer.render(scene, camera);
    }
    animate();

    // ==========================================================================
    // 10. Deterministic Interactive State & Propagation Verification Suite
    // Verifies 3 distinct valid UI inputs -> 3 mutually exclusive arrival states
    // + 2-step cross-entity physical/logical propagation (Frog A -> Frog B -> Frog C)
    // ==========================================================================
    function projectFrogToNdc(frogId) {
      scene.updateMatrixWorld(true);
      const f = frogsApi.frogs[frogId];
      const worldPos = new THREE.Vector3(f.posX, 0.78 * f.profile.scale, f.posZ);
      worldPos.project(camera);
      return { x: worldPos.x, y: worldPos.y };
    }

    function stepDeterministicSim(totalSeconds) {
      const fixedDt = 0.02;
      const steps = Math.round(totalSeconds / fixedDt);
      let t = 1.0;
      for (let s = 0; s < steps; s++) {
        t += fixedDt;
        mechanism.update(fixedDt);
        pond.update(t, fixedDt);
        frogsApi.updateFrogsVisuals(t, fixedDt);
      }
      scene.updateMatrixWorld(true);
    }

    window.__verifyInteractiveStates = function () {
      const prevMuted = audio.muted;
      audio.muted = true;

      // Normalize camera for reproducible 3D raycast verification
      camState.azimuth = camState.targetAzimuth = 0;
      camState.elevation = camState.targetElevation = 0.40;
      camState.distance = camState.targetDistance = 13.6;
      camState.lookX = camState.targetLookX = 0;
      updateCameraTransform(1.0);
      camera.updateMatrixWorld(true);

      const results = {};

      // Verify all 5 frogs are unobstructed and directly raycast-hittable from standard camera
      mechanism.resetAllFrogs();
      pond.update(0.1, 0.016);
      frogsApi.updateFrogsVisuals(0.1, 0.016);
      let allFiveFrogsRaycastOk = true;
      for (let fid = 0; fid < SPEC_COUNTS.FROG_COUNT; fid++) {
        const pNdc = projectFrogToNdc(fid);
        const picked = pickFrogAtNdc(pNdc.x, pNdc.y);
        if (!picked || picked.frogId !== fid) {
          allFiveFrogsRaycastOk = false;
        }
      }

      // ----------------------------------------------------------------------
      // Case 1 (Single Tap Close + Short Wait + Single Tap Open -> STATE_SOLO_SCAT_RELEASE)
      // ----------------------------------------------------------------------
      mechanism.resetAllFrogs();
      frogsApi.updateFrogsVisuals(0.1, 0.016);
      const ndcF2 = projectFrogToNdc(2);
      handlePointerDownNdc(ndcF2.x, ndcF2.y, 600, 420);
      handlePointerUp();
      stepDeterministicSim(1.2);
      const ndcF2Open = projectFrogToNdc(2);
      handlePointerDownNdc(ndcF2Open.x, ndcF2Open.y, 600, 420);
      handlePointerUp();

      results.case1_soloRelease = {
        input: { action: 'tapCloseOpenSingle', ndcX: Number(ndcF2.x.toFixed(3)), ndcY: Number(ndcF2.y.toFixed(3)), holdSec: 1.2 },
        condition: 'releasedFrogs.length === 1 && frog.cheekRadius < MAX_CHEEK_RADIUS',
        arrivalStateId: mechanism.state.currentArrivalState,
        structuralDiff: {
          frog2Status: frogsApi.frogs[2].status,
          lotusBloomVisible: pond.lotusBloomGroup.visible,
          dizzyCrownVisible: frogsApi.frogs[2].dizzyCrown.visible,
          canCloseMouth: frogsApi.frogs[2].canCloseMouth
        }
      };

      // ----------------------------------------------------------------------
      // Case 2 (Multi-Frog Drag Close -> Stage 3 Chain Shove A->B->C -> Drag Sweep Open -> STATE_ENSEMBLE_WAVE_SYMPHONY)
      // ----------------------------------------------------------------------
      mechanism.resetAllFrogs();
      frogsApi.updateFrogsVisuals(0.1, 0.016);
      const p1 = projectFrogToNdc(1);
      const p2 = projectFrogToNdc(2);
      handlePointerDownNdc(p1.x, p1.y, 440, 420);
      handlePointerMoveNdc(p2.x, p2.y, 600, 420);
      handlePointerUp();

      stepDeterministicSim(3.5);
      const chainDepthBeforeRelease = mechanism.state.maxChainShoveDepth;
      const frog3DisplacedX = Number((frogsApi.frogs[3].posX - frogsApi.frogs[3].profile.anchorX).toFixed(3));
      const frog4DisplacedX = Number((frogsApi.frogs[4].posX - frogsApi.frogs[4].profile.anchorX).toFixed(3));

      const r1 = projectFrogToNdc(1);
      const r2 = projectFrogToNdc(2);
      handlePointerDownNdc(r1.x, r1.y, 420, 420);
      handlePointerMoveNdc(r2.x, r2.y, 620, 420);
      handlePointerUp();

      results.case2_ensembleWaveSymphony = {
        input: { action: 'dragSweepMultiFrog', startNdcX: Number(r1.x.toFixed(3)), endNdcX: Number(r2.x.toFixed(3)), holdSec: 3.5 },
        condition: 'releasedFrogs.length >= 2 && (maxChainShoveDepth >= 2 || dragSpanWorldX >= 2.2)',
        arrivalStateId: mechanism.state.currentArrivalState,
        propagationChainDepth: chainDepthBeforeRelease,
        lateralChainDisplacements: { frog3DeltaX: frog3DisplacedX, frog4DeltaX: frog4DisplacedX },
        structuralDiff: {
          frog1Status: frogsApi.frogs[1].status,
          frog2Status: frogsApi.frogs[2].status,
          lotusBloomVisible: pond.lotusBloomGroup.visible,
          dizzyCrownVisible: frogsApi.frogs[2].dizzyCrown.visible
        }
      };

      // ----------------------------------------------------------------------
      // Case 3 (Sustained Closed Hold Past Capacity Limit -> Un-autocorrected STATE_OVERLOAD_TUMBLE)
      // ----------------------------------------------------------------------
      mechanism.resetAllFrogs();
      frogsApi.updateFrogsVisuals(0.1, 0.016);
      const ndcF3 = projectFrogToNdc(3);
      handlePointerDownNdc(ndcF3.x, ndcF3.y, 760, 420);
      handlePointerUp();
      stepDeterministicSim(6.8);
      stepDeterministicSim(4.0);

      results.case3_overloadTumble = {
        input: { action: 'sustainedClosedOverload', ndcX: Number(ndcF3.x.toFixed(3)), ndcY: Number(ndcF3.y.toFixed(3)), holdSec: 6.8, postWaitSec: 4.0 },
        condition: 'frog.mouthClosed && frog.cheekRadius >= MAX_CHEEK_RADIUS (1.68)',
        arrivalStateId: mechanism.state.currentArrivalState,
        structuralDiff: {
          frog3Status: frogsApi.frogs[3].status,
          lotusBloomVisible: pond.lotusBloomGroup.visible,
          dizzyCrownVisible: frogsApi.frogs[3].dizzyCrown.visible,
          canCloseMouth: frogsApi.frogs[3].canCloseMouth
        }
      };

      const passed =
        allFiveFrogsRaycastOk &&
        results.case1_soloRelease.arrivalStateId === ARRIVAL_STATES.SOLO_SCAT_RELEASE &&
        results.case2_ensembleWaveSymphony.arrivalStateId === ARRIVAL_STATES.ENSEMBLE_WAVE_SYMPHONY &&
        results.case2_ensembleWaveSymphony.structuralDiff.lotusBloomVisible === true &&
        results.case2_ensembleWaveSymphony.propagationChainDepth >= 2 &&
        results.case2_ensembleWaveSymphony.lateralChainDisplacements.frog3DeltaX > 0.15 &&
        results.case2_ensembleWaveSymphony.lateralChainDisplacements.frog4DeltaX > 0.05 &&
        results.case3_overloadTumble.arrivalStateId === ARRIVAL_STATES.OVERLOAD_TUMBLE &&
        results.case3_overloadTumble.structuralDiff.frog3Status === 'TUMBLED_DIZZY' &&
        results.case3_overloadTumble.structuralDiff.dizzyCrownVisible === true &&
        results.case3_overloadTumble.structuralDiff.canCloseMouth === false;

      // Restore clean initial state for live user play
      mechanism.resetAllFrogs();
      pond.update(0.2, 0.016);
      frogsApi.updateFrogsVisuals(0.2, 0.016);
      camState.lookX = camState.targetLookX = 0;
      onResize();
      updateCameraTransform(1.0);
      renderer.render(scene, camera);
      audio.muted = prevMuted;

      return {
        passed: passed,
        allFiveFrogsRaycastOk: allFiveFrogsRaycastOk,
        specCounts: SPEC_COUNTS,
        mechanismConfig: MECHANISM_CONFIG,
        results: results
      };
    };

    window.__gameDebug = {
      scene: scene,
      camera: camera,
      renderer: renderer,
      pond: pond,
      frogs: frogsApi.frogs,
      mechanism: mechanism
    };
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', initGame);
  } else {
    initGame();
  }
})();
