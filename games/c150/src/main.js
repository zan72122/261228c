(function (global) {
  'use strict';

  const Utils = global.GameUtils;

  function bootGame() {
    const THREE = global.THREE;
    if (!THREE) return;

    const container = document.getElementById('canvas-host');
    if (!container) return;

    // 1. Execute Selective Breeding Engine on game load (32 genes, 16 individuals x 4 generations)
    const breedingResult = global.GorillaGenetics.runGorillaSelectiveBreeding();
    global.GORILLA_BREEDING_RESULT = breedingResult;

    // 2. Renderer with ACESFilmicToneMapping (exposure 1.08) & 2048 PCFSoftShadowMap
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || global.innerWidth, container.clientHeight || global.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    if (THREE.sRGBEncoding) {
      renderer.outputEncoding = THREE.sRGBEncoding;
    }
    container.appendChild(renderer.domElement);

    // 3. Scene, Distance Fog & PerspectiveCamera (true 3D perspective & user-driven parallax/orbit)
    const scene = new THREE.Scene();
    const fogColor = Utils.oklchToHex(0.81, 0.048, 224);
    scene.background = new THREE.Color(fogColor);
    scene.fog = new THREE.FogExp2(fogColor, 0.0115);

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || global.innerWidth) / Math.max(1, container.clientHeight || global.innerHeight),
      0.15,
      190
    );

    // 4. PMREMGenerator + RoomEnvironment for metallic, glass & water reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    if (pmremGenerator.compileEquirectangularShader) {
      pmremGenerator.compileEquirectangularShader();
    }
    const roomEnvScene = Utils.createRoomEnvironmentScene();
    const envRT = pmremGenerator.fromScene(roomEnvScene, 0.04);
    scene.environment = envRT.texture;

    // 5. Directional Sun Light (2048x2048 PCFSoftShadowMap) + Hemisphere Skylight + Cabin Warm Fill
    const hemiLight = new THREE.HemisphereLight(
      Utils.oklchToHex(0.88, 0.045, 230),
      Utils.oklchToHex(0.55, 0.05, 78),
      0.62
    );
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(Utils.oklchToHex(0.96, 0.035, 86), 1.28);
    dirLight.position.set(-4.5, 13.5, 9.2);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    dirLight.shadow.camera.near = 1.0;
    dirLight.shadow.camera.far = 36.0;
    dirLight.shadow.camera.left = -12.5;
    dirLight.shadow.camera.right = 11.5;
    dirLight.shadow.camera.top = 8.5;
    dirLight.shadow.camera.bottom = -8.5;
    dirLight.shadow.bias = -0.00045;
    dirLight.shadow.normalBias = 0.022;
    scene.add(dirLight);

    const cabinWarmLight = new THREE.PointLight(Utils.oklchToHex(0.92, 0.05, 82), 0.52, 12);
    cabinWarmLight.position.set(3.2, 2.25, 0.2);
    scene.add(cabinWarmLight);

    // 6. Build Procedural Material Library (10 procedural texture sets), World Scene & Bred Gorilla
    const matLib = global.TextureSystem.createMaterialLibrary();
    global.MATERIAL_REGISTRY = matLib.registry;

    const world = global.WorldSceneBuilder.buildWorldScene(scene, matLib.mats);
    const gorilla = global.GorillaBuilder.createGorillaActor(breedingResult.winner, matLib.mats);
    scene.add(gorilla.root);

    const audio = global.AudioSystem.createAudioEngine();

    // 7. Wordless Pictorial HUD Synchronizer (zero letters, zero numbers!)
    const stageDots = [
      document.getElementById('stage-badge-1'),
      document.getElementById('stage-badge-2'),
      document.getElementById('stage-badge-3')
    ];
    const bagPips = [];
    for (let i = 0; i < 6; i++) {
      bagPips.push(document.getElementById('bag-pip-' + i));
    }

    function syncWordlessHud(st) {
      for (let i = 0; i < stageDots.length; i++) {
        const el = stageDots[i];
        if (!el) continue;
        const idx = i + 1;
        el.classList.toggle('is-active', st.stage === idx && !st.terminalId);
        el.classList.toggle('is-done', st.stage > idx || (st.terminalId && st.goalAchieved));
        el.classList.toggle('is-alert', st.terminalId === 'TERMINAL_OVERLOAD_AISLE_STUCK' && idx === st.stage);
      }

      for (let i = 0; i < bagPips.length; i++) {
        const pip = bagPips[i];
        if (!pip) continue;
        const tag = st.luggagePlacementHistory[i] || null;
        pip.classList.toggle('pip-tidy', tag === 'TIDY');
        pip.classList.toggle('pip-seat', tag === 'SEAT');
        pip.classList.toggle('pip-aisle', tag === 'AISLE');
        pip.classList.toggle('pip-next', !tag && st.stage === 2 && i === st.placedLuggageCount && !st.terminalId);
      }
    }

    const gameplay = global.GameplaySystem.createGameplayController({
      world,
      gorilla,
      mats: matLib.mats,
      audio,
      onHudUpdate: syncWordlessHud
    });

    // Expose verification harness globally
    global.__verifyInteractiveStates = gameplay.verifyInteractiveStates;
    global.__gameDebug = { gameplay, breedingResult, materialRegistry: matLib.registry };

    // 8. Dynamic 3D Perspective Camera Rig (User Orbit/Parallax + Stage Dolly + View Presets)
    const camRig = {
      presetIdx: 0, // 0: Cutaway Diorama, 1: Close Gorilla Follow, 2: Panoramic Wide
      userYawOffset: 0.0,
      userPitchOffset: 0.0,
      userZoomDist: 0.0,
      hoverX: 0,
      hoverY: 0,
      lookAtCurrent: new THREE.Vector3(-5.2, 0.85, -0.35),
      posCurrent: new THREE.Vector3(-5.2, 4.4, 7.6)
    };

    const presets = [
      { baseDist: 9.8, basePitch: 0.43, baseYaw: 0.10 },
      { baseDist: 6.4, basePitch: 0.30, baseYaw: -0.18 },
      { baseDist: 13.0, basePitch: 0.50, baseYaw: 0.03 }
    ];

    function updateCamera(dt) {
      const st = gameplay.state;
      const gp = gameplay.gorillaPos;
      const pr = presets[camRig.presetIdx];

      let focusX = gp.x + 1.15;
      let focusY = 0.92;
      let focusZ = -0.42;

      if (st.stage === 1 && !st.gatePassed) {
        focusX = Utils.lerp(gp.x + 2.4, -4.1, 0.50);
        focusZ = -0.32;
      } else if (st.stage === 2) {
        focusX = Utils.clamp(gp.x + 1.25, 0.8, 4.0);
        focusY = 1.02;
        focusZ = -0.58;
      } else if (st.stage === 3 || st.terminalId) {
        focusX = Utils.clamp(gp.x + 0.45, 1.5, 4.6);
        focusY = st.terminalId === 'TERMINAL_WINDOW_BLISS' ? 1.12 : 0.95;
        focusZ = st.terminalId === 'TERMINAL_WINDOW_BLISS' ? -1.05 : -0.48;
      }

      const targetLook = new THREE.Vector3(focusX, focusY, focusZ);
      camRig.lookAtCurrent.lerp(targetLook, Math.min(1, dt * 5.2));

      const dist = Utils.clamp(pr.baseDist + camRig.userZoomDist, 5.0, 15.8);
      const pitch = Utils.clamp(pr.basePitch + camRig.userPitchOffset + camRig.hoverY * 0.05, 0.16, 0.98);
      const yaw = Utils.clamp(pr.baseYaw + camRig.userYawOffset + camRig.hoverX * 0.07, -0.88, 0.88);

      const horiz = Math.cos(pitch) * dist;
      const desiredPos = new THREE.Vector3(
        camRig.lookAtCurrent.x + Math.sin(yaw) * horiz,
        camRig.lookAtCurrent.y + Math.sin(pitch) * dist,
        camRig.lookAtCurrent.z + Math.cos(yaw) * horiz
      );

      camRig.posCurrent.lerp(desiredPos, Math.min(1, dt * 7.0));
      camera.position.copy(camRig.posCurrent);
      camera.lookAt(camRig.lookAtCurrent);
    }

    // 9. True 3D Raycast Tap & Drag Input Handling
    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    const dragPlaneStage1 = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const dragPlaneCabin = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.16);
    const planeHit = new THREE.Vector3();

    const inputState = {
      activePointerId: null,
      mode: null, // 'DRAG_GORILLA' | 'ORBIT_CAMERA'
      downX: 0,
      downY: 0,
      lastX: 0,
      lastY: 0,
      movedDist: 0,
      hitTargetOnDown: null
    };

    function updateNDC(clientX, clientY) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointerNDC.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      camRig.hoverX = pointerNDC.x;
      camRig.hoverY = pointerNDC.y;
    }

    function intersectGround(stage) {
      raycaster.setFromCamera(pointerNDC, camera);
      const pl = stage >= 2 ? dragPlaneCabin : dragPlaneStage1;
      return raycaster.ray.intersectPlane(pl, planeHit) ? planeHit.clone() : null;
    }

    function pickInteractiveTarget() {
      raycaster.setFromCamera(pointerNDC, camera);

      // Check Gorilla bounding proximity first (forgiving large 3D sphere around gorilla)
      const gCenter = gameplay.gorillaPos.clone().add(new THREE.Vector3(0, 0.72, 0));
      const distToRay = raycaster.ray.distanceToPoint(gCenter);

      // Collect clickable scene targets (drop slot proxies, seats, luggage, windows)
      const slotProxies = world.dropSlots.map((s) => s.hitProxy);
      const seatCushions = Object.values(world.seats).filter((s) => s.playable).map((s) => s.cushion);
      const luggageRoots = world.luggageItems.map((l) => l.mesh);
      const shadeTargets = world.windowShades;

      const slotHits = raycaster.intersectObjects(slotProxies, false);
      if (slotHits.length > 0 && gameplay.state.stage === 2 && !gameplay.state.terminalId) {
        return { kind: 'DROP_SLOT', slotId: slotHits[0].object.userData.dropSlotId };
      }

      const seatHits = raycaster.intersectObjects(seatCushions, false);
      if (seatHits.length > 0 && gameplay.state.stage === 3 && !gameplay.state.chosenSeatId) {
        return { kind: 'SEAT', seatId: seatHits[0].object.userData.seatId };
      }

      const shadeHits = raycaster.intersectObjects(shadeTargets, false);
      if (shadeHits.length > 0 && (gameplay.state.stage === 3 || gameplay.state.terminalId)) {
        return { kind: 'WINDOW', windowIndex: world.windowShades.indexOf(shadeHits[0].object) };
      }

      const lugHits = raycaster.intersectObjects(luggageRoots, true);
      if (lugHits.length > 0) {
        return { kind: 'LUGGAGE' };
      }

      if (distToRay < 0.92) {
        return { kind: 'GORILLA' };
      }

      return null;
    }

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', function (ev) {
      audio.unlock();
      if (inputState.activePointerId !== null) return;
      inputState.activePointerId = ev.pointerId;
      try { dom.setPointerCapture(ev.pointerId); } catch (e) {}

      updateNDC(ev.clientX, ev.clientY);
      inputState.downX = ev.clientX;
      inputState.downY = ev.clientY;
      inputState.lastX = ev.clientX;
      inputState.lastY = ev.clientY;
      inputState.movedDist = 0;

      const picked = pickInteractiveTarget();
      inputState.hitTargetOnDown = picked;

      const canDragGorilla = (
        !gameplay.state.terminalId &&
        !(gameplay.state.stage === 3 && gameplay.state.chosenSeatId) &&
        picked && (picked.kind === 'GORILLA' || picked.kind === 'LUGGAGE')
      );

      inputState.mode = canDragGorilla ? 'DRAG_GORILLA' : 'ORBIT_CAMERA';
    });

    dom.addEventListener('pointermove', function (ev) {
      updateNDC(ev.clientX, ev.clientY);
      if (inputState.activePointerId !== ev.pointerId) return;

      const dx = ev.clientX - inputState.lastX;
      const dy = ev.clientY - inputState.lastY;
      inputState.lastX = ev.clientX;
      inputState.lastY = ev.clientY;
      inputState.movedDist += Math.hypot(dx, dy);

      if (inputState.mode === 'DRAG_GORILLA') {
        const hit = intersectGround(gameplay.state.stage);
        if (!hit) return;
        if (gameplay.state.stage === 1) {
          gameplay.applyStage1DragOrStep(hit.x, hit.z);
        } else if (gameplay.state.stage === 2) {
          gameplay.applyStage2AisleDrag(hit.x, hit.z);
        } else if (gameplay.state.stage === 3) {
          gameplay.applyStage3DragOrTapCoords(hit.x, hit.z);
        }
      } else if (inputState.mode === 'ORBIT_CAMERA' && inputState.movedDist > 6) {
        camRig.userYawOffset = Utils.clamp(camRig.userYawOffset - dx * 0.0055, -0.78, 0.78);
        camRig.userPitchOffset = Utils.clamp(camRig.userPitchOffset + dy * 0.0045, -0.24, 0.42);
      }
    });

    function finishPointer(ev) {
      if (inputState.activePointerId !== ev.pointerId) return;
      try { dom.releasePointerCapture(ev.pointerId); } catch (e) {}
      const wasTap = inputState.movedDist < 14;
      const picked = pickInteractiveTarget() || inputState.hitTargetOnDown;
      inputState.activePointerId = null;
      inputState.mode = null;

      if (!wasTap) return;

      const st = gameplay.state;
      if (st.terminalId) {
        gameplay.triggerTerminalInteraction(picked ? picked.kind : 'GORILLA', picked ? picked.windowIndex : undefined);
        return;
      }

      if (st.stage === 1) {
        if (st.wedgedGateId || (picked && (picked.kind === 'GORILLA' || picked.kind === 'LUGGAGE'))) {
          gameplay.unjamGateOrHoistByTap();
        } else {
          const hit = intersectGround(1);
          if (hit) {
            gameplay.applyStage1DragOrStep(hit.x, hit.z);
          } else {
            gameplay.unjamGateOrHoistByTap();
          }
        }
      } else if (st.stage === 2) {
        if (picked && picked.kind === 'DROP_SLOT') {
          gameplay.placeNextLuggageAtSlot(picked.slotId);
        } else {
          // If user tapped near a drop slot on floor/rack/seat, snap to nearest visible drop slot within 0.85m;
          // otherwise if user tapped gorilla/luggage directly, place into nearest reachable rack/tidy slot in front!
          const hit = intersectGround(2);
          if (picked && (picked.kind === 'GORILLA' || picked.kind === 'LUGGAGE')) {
            const availTidy = world.dropSlots.find((s) => s.tidy && s.items.length < s.maxStable);
            if (availTidy) gameplay.placeNextLuggageAtSlot(availTidy.id);
          } else if (hit) {
            let bestSlot = null;
            let bestD = 1.05;
            for (let sl of world.dropSlots) {
              const d = Math.hypot(hit.x - sl.x, hit.z - sl.z);
              if (d < bestD) {
                bestD = d;
                bestSlot = sl;
              }
            }
            if (bestSlot) {
              gameplay.placeNextLuggageAtSlot(bestSlot.id);
            } else {
              gameplay.applyStage2AisleDrag(hit.x, hit.z);
            }
          }
        }
      } else if (st.stage === 3) {
        if (!st.chosenSeatId) {
          if (picked && picked.kind === 'SEAT') {
            gameplay.selectSeat(picked.seatId);
          } else {
            const hit = intersectGround(3);
            if (hit) gameplay.applyStage3DragOrTapCoords(hit.x, hit.z);
          }
        } else {
          gameplay.performSettleCareTap();
        }
      }
    }

    dom.addEventListener('pointerup', finishPointer);
    dom.addEventListener('pointercancel', finishPointer);

    dom.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      camRig.userZoomDist = Utils.clamp(camRig.userZoomDist + ev.deltaY * 0.006, -3.0, 5.5);
    }, { passive: false });

    // 10. SVG-Only Icon Controls (Mute, Camera Perspective Preset Cycle, Reset)
    const btnSound = document.getElementById('btn-sound');
    const iconSoundOn = document.getElementById('icon-sound-on');
    const iconSoundOff = document.getElementById('icon-sound-off');
    if (btnSound) {
      btnSound.addEventListener('click', function () {
        const isMuted = audio.toggleMute();
        if (iconSoundOn) iconSoundOn.style.display = isMuted ? 'none' : 'block';
        if (iconSoundOff) iconSoundOff.style.display = isMuted ? 'block' : 'none';
      });
    }

    const btnCamera = document.getElementById('btn-camera');
    if (btnCamera) {
      btnCamera.addEventListener('click', function () {
        audio.unlock();
        camRig.presetIdx = (camRig.presetIdx + 1) % presets.length;
        camRig.userYawOffset = 0;
        camRig.userPitchOffset = 0;
        camRig.userZoomDist = 0;
        audio.playPopRelease();
      });
    }

    const btnReset = document.getElementById('btn-reset');
    if (btnReset) {
      btnReset.addEventListener('click', function () {
        audio.unlock();
        camRig.userYawOffset = 0;
        camRig.userPitchOffset = 0;
        gameplay.resetGame();
        audio.playPopRelease();
      });
    }

    // Resize handler
    function onResize() {
      const w = container.clientWidth || global.innerWidth;
      const h = Math.max(1, container.clientHeight || global.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    global.addEventListener('resize', onResize);

    // 11. Main 60fps Render Loop
    let prevTime = performance.now() * 0.001;
    function animate(nowMs) {
      requestAnimationFrame(animate);
      const now = nowMs * 0.001;
      const dt = Math.min(0.05, Math.max(0.001, now - prevTime));
      prevTime = now;

      gameplay.update(dt, now);
      updateCamera(dt);
      renderer.render(scene, camera);
    }
    requestAnimationFrame(animate);
  }

  if (document.readyState === 'loading') {
    window.addEventListener('load', bootGame);
  } else {
    bootGame();
  }
})(typeof window !== 'undefined' ? window : globalThis);
