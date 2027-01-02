// ============================================================================
// js/game.js
// Main Three.js true-3D controller (v2 visual & spatial overhaul), interactive
// pointer/touch state machine, 3-layer gorge camera framing & throw dolly,
// slanted morning gorge lighting + rim light + linear atmospheric fog,
// multi-entity state propagation, and deterministic anti-mock verification suite.
// ============================================================================
(function (global) {
  'use strict';

  const P = global.SPBPhysics;
  const W = global.SPBWorld;
  const SC = global.SPBStoneCarving;
  const TX = global.SPBTextures;
  const AU = global.SPBAudio;

  const TRAY_STONE_SCALE = 0.84;
  const ACTIVE_STONE_SCALE = 1.22;

  class StonePolishBowlingGame {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.muteBtn = document.getElementById('mute-btn');
      this.audio = new AU.SoundEngine();

      // Core progression & accumulation state
      this.setIndex = 0;            // 0..8 (9 sets across 3 stages), then 9+ endless
      this.clearedSetsCount = 0;
      this.throwInSet = 0;
      this.gamePhase = 'READY_TO_POLISH'; // 'READY_TO_POLISH' | 'ROLLING' | 'SETTLING'
      this.lastTerminalState = null;

      this.currentLayout = null;
      this.standingPinRecords = []; // surviving pins for spare follow-up throws
      this.activeSim = null;

      // Stones
      this.stoneSeedCounter = 4100;
      this.activeStone = null;
      this.trayStones = [];         // Always 3 candidate stones (jasper, chert, amber)
      this.stoneSwapAnim = null;

      // Camera perspective orbit & throw-tracking dolly (v2 3-layer gorge composition)
      this.orbitYaw = 0.0;
      this.orbitPitch = 0.32;
      this.targetOrbitYaw = 0.0;
      this.targetOrbitPitch = 0.32;
      this.camDolly = 0.0;          // 0 at workbench -> 1 following down lane

      // Pointer interaction state
      this.raycaster = new THREE.Raycaster();
      this.pointerNdc = new THREE.Vector2();
      this.workPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.92);
      this.lanePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -W.LANE_Y);
      this.dragState = {
        mode: 'NONE', // 'NONE' | 'STONE' | 'CAMERA'
        pointerId: null,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastY: 0,
        lastWorld: new THREE.Vector3(),
        aimingOnLane: false,
        aimAngleRad: 0,
        launchX: 0,
        powerNorm: 1.0,
        scrubDistTotal: 0
      };

      this.hasInteracted = false;
      this.clock = new THREE.Clock();
      this.elapsedTime = 0;

      this._initThree();
      this._initWorldAndStones();
      this._bindEvents();
      this._loadSet(0, true);
      this._animate = this._animate.bind(this);
      this.rafId = requestAnimationFrame(this._animate);
    }

    _initThree() {
      const w = window.innerWidth || 1194;
      const h = window.innerHeight || 834;

      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance'
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(w, h);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.04;
      if (THREE.sRGBEncoding !== undefined) {
        this.renderer.outputEncoding = THREE.sRGBEncoding;
      }

      this.scene = new THREE.Scene();
      // Linear atmospheric fog: keeps foreground workbench & pin deck (0..22m) crystal clear,
      // softly layering distant gorge forest & 3 mountain ridges (22..78m)
      this.scene.fog = new THREE.Fog(TX.oklchHex(0.76, 0.052, 218), 22.0, 78.0);

      // PMREMGenerator + Gorge RoomEnvironment for sharp sky speculars & deep dark undersides
      if (THREE.PMREMGenerator) {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        if (pmrem.compileEquirectangularShader) pmrem.compileEquirectangularShader();
        const envScene = TX.buildRoomEnvironmentScene();
        const envRT = pmrem.fromScene(envScene, 0.04);
        this.scene.environment = envRT.texture;
        pmrem.dispose();
        this.renderer.setRenderTarget(null);
      }

      // True 3D PerspectiveCamera (fov 41 deg frames foreground bench + oversized pins + upstream waterfall/mountains/sky)
      this.camera = new THREE.PerspectiveCamera(41, w / h, 0.15, 260);

      // Slanted morning gorge sunlight from front-left mid-angle with crisp 2048x2048 PCFSoftShadowMap
      this.sunLight = new THREE.DirectionalLight(TX.oklchHex(0.97, 0.052, 82), 1.68);
      this.sunLight.position.set(-11.5, 10.8, 5.8);
      this.sunLight.target.position.set(0, 0.2, -3.2);
      this.scene.add(this.sunLight.target);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.camera.near = 1.5;
      this.sunLight.shadow.camera.far = 46.0;
      this.sunLight.shadow.camera.left = -11.5;
      this.sunLight.shadow.camera.right = 11.5;
      this.sunLight.shadow.camera.top = 13.5;
      this.sunLight.shadow.camera.bottom = -13.5;
      this.sunLight.shadow.bias = -0.00035;
      if (this.sunLight.shadow.normalBias !== undefined) {
        this.sunLight.shadow.normalBias = 0.018;
      }
      this.scene.add(this.sunLight);

      // Restrained hemisphere ambient with dark wet gorge earth ground-bounce so L=0.08..0.18 shadows hold
      this.hemiLight = new THREE.HemisphereLight(
        TX.oklchHex(0.82, 0.075, 228),
        TX.oklchHex(0.22, 0.045, 138),
        0.38
      );
      this.scene.add(this.hemiLight);

      // Cool river-surface bounce rim light separating pin & stone silhouettes from dark backgrounds
      this.rimLight = new THREE.DirectionalLight(TX.oklchHex(0.78, 0.085, 208), 0.34);
      this.rimLight.position.set(8.5, 4.2, -14.0);
      this.rimLight.castShadow = false;
      this.scene.add(this.rimLight);
    }

    _initWorldAndStones() {
      this.matLib = TX.createMaterialLibrary();
      this.world = new W.RiversideWorld(this.scene, this.matLib);

      // Invisible generous hit target around active stone on pedestal
      this.activeStoneCollider = new THREE.Mesh(
        new THREE.SphereGeometry(0.98, 16, 12),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      this.activeStoneCollider.position.set(W.PEDESTAL_POS.x, W.PEDESTAL_POS.y + 0.45, W.PEDESTAL_POS.z);
      this.scene.add(this.activeStoneCollider);

      // Polish stage sheen halo ring around active stone (dedicated regular-Mesh material!)
      const haloGeo = new THREE.TorusGeometry(0.62, 0.024, 16, 48);
      haloGeo.rotateX(Math.PI * 0.5);
      this.polishHaloMesh = new THREE.Mesh(haloGeo, this.matLib.materials.polishHalo);
      this.polishHaloMesh.position.set(W.PEDESTAL_POS.x, W.PEDESTAL_POS.y + 0.04, W.PEDESTAL_POS.z);
      this.polishHaloMesh.visible = false;
      this.scene.add(this.polishHaloMesh);

      // Subtle onboarding orbiting carvedjade pebble cue before first touch (zero text!)
      const cueGeo = new THREE.IcosahedronGeometry(0.088, 2);
      cueGeo.scale(1.12, 0.72, 0.95);
      this.affordancePebble = new THREE.Mesh(cueGeo, this.matLib.materials.progressWetJade);
      this.scene.add(this.affordancePebble);

      // Spawn the 3 candidate rough stones on the carved wooden tray (scale 0.84 for bold raw cragginess)
      this.trayColliderMeshes = [];
      this.world.traySlotOffsets.forEach((slot, idx) => {
        const stone = this._createFreshStone(slot.mineral);
        const wx = W.TRAY_POS.x + slot.x;
        const wy = 0.22 + slot.y;
        const wz = W.TRAY_POS.z + slot.z;
        stone.mesh.position.set(wx, wy, wz);
        stone.mesh.scale.setScalar(TRAY_STONE_SCALE);
        this.scene.add(stone.mesh);

        const col = new THREE.Mesh(
          new THREE.SphereGeometry(0.52, 14, 10),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        col.position.set(wx, wy, wz);
        col.userData.trayIndex = idx;
        this.scene.add(col);
        this.trayColliderMeshes.push(col);

        this.trayStones.push({ slot, stone, worldPos: new THREE.Vector3(wx, wy, wz) });
      });

      // Spawn initial active stone on polishing pedestal
      this._spawnNewActiveStone('jasper');
    }

    _createFreshStone(mineralType) {
      this.stoneSeedCounter += 37;
      return new SC.CarvableStone(mineralType, P.STONE_RADIUS, this.stoneSeedCounter, this.matLib);
    }

    _spawnNewActiveStone(mineralType) {
      if (this.activeStone) {
        this.scene.remove(this.activeStone.mesh);
        this.activeStone.dispose();
      }
      const types = ['jasper', 'chert', 'amber'];
      const chosen = mineralType || types[this.stoneSeedCounter % 3];
      this.activeStone = this._createFreshStone(chosen);
      this.activeStone.mesh.position.set(W.PEDESTAL_POS.x, W.PEDESTAL_POS.y + 0.46, W.PEDESTAL_POS.z);
      this.activeStone.mesh.scale.setScalar(ACTIVE_STONE_SCALE);
      this.scene.add(this.activeStone.mesh);
      this.world.activeStoneShadow.visible = true;
      this._updatePolishHaloVisual();
    }

    _selectTrayStone(trayIdx) {
      if (this.gamePhase !== 'READY_TO_POLISH') return;
      const entry = this.trayStones[trayIdx];
      if (!entry) return;

      this.audio.unlock();
      this.audio.playStoneSelect();
      this.hasInteracted = true;

      if (this.activeStone) {
        this.scene.remove(this.activeStone.mesh);
        this.activeStone.dispose();
      }
      this.activeStone = entry.stone;
      this.stoneSwapAnim = {
        from: entry.worldPos.clone(),
        to: new THREE.Vector3(W.PEDESTAL_POS.x, W.PEDESTAL_POS.y + 0.46, W.PEDESTAL_POS.z),
        t: 0
      };

      const replacement = this._createFreshStone(entry.slot.mineral);
      replacement.mesh.position.copy(entry.worldPos);
      replacement.mesh.scale.setScalar(0.01);
      this.scene.add(replacement.mesh);
      entry.stone = replacement;
      entry.growT = 0.01;

      this._updatePolishHaloVisual();
    }

    _updatePolishHaloVisual() {
      if (!this.activeStone) return;
      const stage = this.activeStone.getStage();
      if (stage === 'POLISH_ROUGH') {
        this.polishHaloMesh.visible = false;
      } else if (stage === 'POLISH_CURVE') {
        this.polishHaloMesh.visible = true;
        this.polishHaloMesh.material = this.matLib.materials.polishHalo;
        this.polishHaloMesh.scale.setScalar(1.0);
      } else {
        this.polishHaloMesh.visible = true;
        this.polishHaloMesh.material = this.matLib.materials.progressWetJade;
        this.polishHaloMesh.scale.setScalar(1.12);
      }
    }

    _loadSet(setIdx, resetStanding) {
      this.setIndex = setIdx;
      this.currentLayout = P.getSetLayout(setIdx);
      if (resetStanding) {
        this.throwInSet = 0;
        this.standingPinRecords = this.currentLayout.pins.map((p) => ({ id: p.id, x: p.x, z: p.z }));
      }
      this.world.setupLaneSet(this.standingPinRecords, this.currentLayout.bumpers);
      this.world.updateProgressStones(Math.min(W.PROGRESS_STONE_COUNT, this.clearedSetsCount));
      this.gamePhase = 'READY_TO_POLISH';
    }

    _bindEvents() {
      window.addEventListener('resize', () => this._onResize());

      this.muteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const muted = this.audio.toggleMute();
        this.muteBtn.classList.toggle('is-muted', muted);
      });

      this.canvas.addEventListener('pointerdown', (e) => this._onPointerDown(e));
      window.addEventListener('pointermove', (e) => this._onPointerMove(e));
      window.addEventListener('pointerup', (e) => this._onPointerUp(e));
      window.addEventListener('pointercancel', (e) => this._onPointerUp(e));
    }

    _onResize() {
      const w = window.innerWidth || 1194;
      const h = window.innerHeight || 834;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }

    _updateRayFromEvent(e) {
      const rect = this.canvas.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    }

    _onPointerDown(e) {
      if (this.dragState.mode !== 'NONE') return;
      this.audio.unlock();
      this._updateRayFromEvent(e);

      // 1. Check tap on accumulated Pin Pile pen -> rattle all accumulated pins!
      const penHits = this.raycaster.intersectObject(this.world.penHitCollider, false);
      if (penHits.length > 0 && this.world.triggerPileRattle()) {
        this.audio.playPileRattle();
        this.hasInteracted = true;
        return;
      }

      if (this.gamePhase === 'READY_TO_POLISH') {
        // 2. Check tap on one of the 3 candidate stones on the selection tray
        const trayHits = this.raycaster.intersectObjects(this.trayColliderMeshes, false);
        if (trayHits.length > 0) {
          const idx = trayHits[0].object.userData.trayIndex;
          this._selectTrayStone(idx);
          return;
        }

        // 3. Check touch/drag on active stone on polishing pedestal
        const stoneHits = this.raycaster.intersectObject(this.activeStoneCollider, false);
        if (stoneHits.length > 0) {
          this.hasInteracted = true;
          const hitWorld = new THREE.Vector3();
          this.raycaster.ray.intersectPlane(this.workPlane, hitWorld);
          this.dragState.mode = 'STONE';
          this.dragState.pointerId = e.pointerId;
          this.dragState.startX = e.clientX;
          this.dragState.startY = e.clientY;
          this.dragState.lastX = e.clientX;
          this.dragState.lastY = e.clientY;
          this.dragState.lastWorld.copy(hitWorld);
          this.dragState.aimingOnLane = false;
          this.dragState.scrubDistTotal = 0;
          return;
        }
      }

      // 4. Otherwise: drag anywhere on background orbits the 3D PerspectiveCamera!
      this.dragState.mode = 'CAMERA';
      this.dragState.pointerId = e.pointerId;
      this.dragState.startX = e.clientX;
      this.dragState.startY = e.clientY;
      this.dragState.lastX = e.clientX;
      this.dragState.lastY = e.clientY;
    }

    _onPointerMove(e) {
      if (this.dragState.mode === 'NONE' || e.pointerId !== this.dragState.pointerId) return;

      const dxPx = e.clientX - this.dragState.lastX;
      const dyPx = e.clientY - this.dragState.lastY;
      this.dragState.lastX = e.clientX;
      this.dragState.lastY = e.clientY;

      if (this.dragState.mode === 'CAMERA') {
        const w = window.innerWidth || 1194;
        const h = window.innerHeight || 834;
        this.targetOrbitYaw = Math.max(-0.64, Math.min(0.64, this.targetOrbitYaw - (dxPx / w) * 1.9));
        this.targetOrbitPitch = Math.max(0.20, Math.min(0.62, this.targetOrbitPitch + (dyPx / h) * 1.3));
        return;
      }

      if (this.dragState.mode === 'STONE' && this.activeStone && this.gamePhase === 'READY_TO_POLISH') {
        this._updateRayFromEvent(e);
        const lanePt = new THREE.Vector3();
        const hasLanePt = this.raycaster.ray.intersectPlane(this.lanePlane, lanePt);
        const workPt = new THREE.Vector3();
        this.raycaster.ray.intersectPlane(this.workPlane, workPt);

        const screenH = window.innerHeight || 834;
        const crossedOntoLane = (hasLanePt && lanePt.z <= 3.78) || (e.clientY < screenH * 0.56);

        if (crossedOntoLane) {
          this.dragState.aimingOnLane = true;
          const targetX = hasLanePt ? lanePt.x : this.pointerNdc.x * 2.2;
          const targetZ = hasLanePt ? Math.min(2.6, lanePt.z) : 0.0;

          const launchX = Math.max(-0.82, Math.min(0.82, targetX * 0.36));
          const aimAngle = Math.max(-0.56, Math.min(0.56, Math.atan2(targetX - launchX, P.LAUNCH_Z - targetZ)));
          const pullDepth = Math.min(1, Math.max(0, (P.LAUNCH_Z - targetZ) / 6.5));
          const powerNorm = 0.88 + pullDepth * 0.24;

          this.dragState.launchX = launchX;
          this.dragState.aimAngleRad = aimAngle;
          this.dragState.powerNorm = powerNorm;

          this.activeStone.mesh.position.set(launchX, W.LANE_Y + P.STONE_RADIUS, P.LAUNCH_Z);
          this.activeStone.mesh.scale.setScalar(1.0);
          this.world.activeStoneShadow.visible = false;
          this.polishHaloMesh.visible = false;

          const guidePts = P.predictGuidePoints({
            strokes: this.activeStone.strokes,
            curveBias: this.activeStone.curveBias,
            aimAngleRad: aimAngle,
            launchX,
            powerNorm
          }, this.currentLayout.bumpers, W.AIM_PEBBLE_COUNT);
          this.world.updateAimGuide(guidePts, this.elapsedTime);
        } else {
          if (this.dragState.aimingOnLane && workPt.z > 4.15) {
            this.dragState.aimingOnLane = false;
            this.world.hideAimGuide();
            this.activeStone.mesh.position.set(W.PEDESTAL_POS.x, W.PEDESTAL_POS.y + 0.46, W.PEDESTAL_POS.z);
            this.activeStone.mesh.scale.setScalar(ACTIVE_STONE_SCALE);
            this.world.activeStoneShadow.visible = true;
            this._updatePolishHaloVisual();
          }

          if (!this.dragState.aimingOnLane) {
            const stepDist = Math.hypot(dxPx, dyPx) / 68.0;
            if (stepDist > 0.004) {
              this.dragState.scrubDistTotal += stepDist;
              const sideXNorm = Math.max(-1, Math.min(1, (workPt.x - W.PEDESTAL_POS.x) / 0.56));
              const addedStrokes = this.activeStone.applyDragPolish(
                sideXNorm,
                stepDist,
                dxPx * 0.014,
                dyPx * 0.014
              );

              const polishNorm = Math.min(1, this.activeStone.strokes / 16);
              this.audio.playPolishScrape(polishNorm, this.activeStone.strokes);

              if (addedStrokes > 0) {
                this.world.emitStonePowderStroke(
                  this.activeStone.mineralDef,
                  this.activeStone.mesh.position,
                  addedStrokes
                );
                this._updatePolishHaloVisual();
              }
            }
          }
        }
        this.dragState.lastWorld.copy(workPt);
      }
    }

    _onPointerUp(e) {
      if (this.dragState.mode === 'NONE' || e.pointerId !== this.dragState.pointerId) return;

      if (this.dragState.mode === 'STONE' && this.activeStone && this.gamePhase === 'READY_TO_POLISH') {
        const totalDx = e.clientX - this.dragState.startX;
        const totalDy = e.clientY - this.dragState.startY;
        const isQuickForwardFlick = (!this.dragState.aimingOnLane && totalDy < -68 && Math.abs(totalDy) > Math.abs(totalDx) * 0.9 && this.dragState.scrubDistTotal < 1.6);

        if (this.dragState.aimingOnLane || isQuickForwardFlick) {
          let aimAngle = this.dragState.aimAngleRad;
          let launchX = this.dragState.launchX;
          if (isQuickForwardFlick) {
            aimAngle = Math.max(-0.52, Math.min(0.52, Math.atan2(totalDx, -totalDy) * 0.85));
            launchX = Math.max(-0.6, Math.min(0.6, aimAngle * 0.5));
          }
          this.world.hideAimGuide();
          this.launchThrow({
            strokes: this.activeStone.strokes,
            curveBias: this.activeStone.curveBias,
            aimAngleRad: aimAngle,
            launchX,
            powerNorm: this.dragState.powerNorm || 1.0
          });
        }
      }

      this.dragState.mode = 'NONE';
      this.dragState.pointerId = null;
    }

    launchThrow(throwParams) {
      if (this.gamePhase !== 'READY_TO_POLISH' || !this.activeStone) return;

      this.gamePhase = 'ROLLING';
      this.throwInSet++;
      this.world.activeStoneShadow.visible = false;
      this.polishHaloMesh.visible = false;
      this.activeStone.mesh.scale.setScalar(1.0);

      this.activeSim = P.createThrowState(
        throwParams,
        this.standingPinRecords,
        this.currentLayout.bumpers
      );
    }

    _resolveFinishedThrow(sim) {
      this.gamePhase = 'SETTLING';
      this.lastTerminalState = sim.terminalState;

      const fallenPins = sim.pins.filter((p) => p.state !== 'STANDING');
      const survivingPins = sim.pins.filter((p) => p.state === 'STANDING').map((p) => ({
        id: p.id,
        x: p.x,
        z: p.z
      }));

      if (fallenPins.length > 0) {
        this.world.collectFallenPinsToPile(fallenPins);
      }

      if (sim.terminalState === P.STATE_STRIKE_CLEAR) {
        this.clearedSetsCount++;
        this.audio.playStrikeFanfare();
        this.world.spawnSplashOrCelebration(0, 1.35, -6.2, false, 44);
        this.world.triggerCritterReaction(0);
        this.world.updateProgressStones(Math.min(W.PROGRESS_STONE_COUNT, this.clearedSetsCount));

        const nextSet = this.setIndex + 1;
        setTimeout(() => {
          const nextMinerals = ['jasper', 'chert', 'amber'];
          this._spawnNewActiveStone(nextMinerals[nextSet % 3]);
          this._loadSet(nextSet, true);
        }, 1050);

      } else if (sim.terminalState === P.STATE_PARTIAL_SPARE_READY) {
        this.standingPinRecords = survivingPins;
        setTimeout(() => {
          const nextMinerals = ['chert', 'amber', 'jasper'];
          this._spawnNewActiveStone(nextMinerals[(this.setIndex + this.throwInSet) % 3]);
          this.gamePhase = 'READY_TO_POLISH';
        }, 780);

      } else {
        setTimeout(() => {
          this._spawnNewActiveStone(this.activeStone ? this.activeStone.mineralType : 'jasper');
          this.gamePhase = 'READY_TO_POLISH';
        }, 780);
      }
    }

    _updateCamera(dt) {
      this.orbitYaw += (this.targetOrbitYaw - this.orbitYaw) * Math.min(1, dt * 8.0);
      this.orbitPitch += (this.targetOrbitPitch - this.orbitPitch) * Math.min(1, dt * 8.0);

      const wantDolly = (this.gamePhase === 'ROLLING' && this.activeSim)
        ? Math.min(1, Math.max(0, (P.LAUNCH_Z - this.activeSim.stone.z) / 10.5))
        : 0;
      this.camDolly += (wantDolly - this.camDolly) * Math.min(1, dt * 3.8);

      // Aspect-aware 3-layer spatial framing: keeps tray & right tools inside portrait viewports
      // while aligning foreground bench, mid-ground stone bridge & oversized pins, and far gorge waterfall/ridges/sky
      const aspect = this.camera.aspect || 1.43;
      const portraitPull = aspect < 1.0 ? Math.max((1.0 / Math.max(0.44, aspect) - 1.0) * 4.4, (10.2 / Math.max(0.44, aspect)) - 6.35) : 0;

      const lookX = (this.gamePhase === 'ROLLING' && this.activeSim) ? this.activeSim.stone.x * 0.28 : -0.08;
      const lookY = (1.04 + portraitPull * 0.085) - this.camDolly * 0.24;
      const lookZ = 0.32 - this.camDolly * 5.9;

      const radius = (11.35 + portraitPull) - this.camDolly * 3.1;
      const pitch = this.orbitPitch - this.camDolly * 0.06;
      const yaw = this.orbitYaw;

      const camX = lookX + Math.sin(yaw) * Math.cos(pitch) * radius;
      const camY = lookY + Math.sin(pitch) * radius;
      const camZ = lookZ + Math.cos(yaw) * Math.cos(pitch) * radius;

      this.camera.position.set(camX, Math.max(1.35, camY), camZ);
      this.camera.lookAt(lookX, lookY, lookZ);
    }

    _animate() {
      this.rafId = requestAnimationFrame(this._animate);
      const dt = Math.min(0.05, this.clock.getDelta());
      this.elapsedTime += dt;

      // Animate stone swap from tray (0.84) to pedestal (1.22)
      if (this.stoneSwapAnim && this.activeStone) {
        this.stoneSwapAnim.t = Math.min(1, this.stoneSwapAnim.t + dt * 4.2);
        const u = this.stoneSwapAnim.t;
        const ease = 1 - Math.pow(1 - u, 3);
        this.activeStone.mesh.position.lerpVectors(this.stoneSwapAnim.from, this.stoneSwapAnim.to, ease);
        this.activeStone.mesh.position.y += Math.sin(u * Math.PI) * 0.65;
        this.activeStone.mesh.scale.setScalar(TRAY_STONE_SCALE + (ACTIVE_STONE_SCALE - TRAY_STONE_SCALE) * ease);
        if (u >= 1) this.stoneSwapAnim = null;
      }

      // Animate newly replenished tray stones popping in to 0.84 scale
      for (let i = 0; i < this.trayStones.length; i++) {
        const ts = this.trayStones[i];
        if (ts.growT !== undefined && ts.growT < 1) {
          ts.growT = Math.min(1, ts.growT + dt * 3.5);
          ts.stone.mesh.scale.setScalar(TRAY_STONE_SCALE * ts.growT);
        }
      }

      // Onboarding orbiting cue before first user touch
      if (!this.hasInteracted && this.gamePhase === 'READY_TO_POLISH') {
        this.affordancePebble.visible = true;
        const a = this.elapsedTime * 2.8;
        this.affordancePebble.position.set(
          W.PEDESTAL_POS.x + Math.cos(a) * 0.68,
          W.PEDESTAL_POS.y + 0.56 + Math.sin(a * 2) * 0.06,
          W.PEDESTAL_POS.z + Math.sin(a) * 0.68
        );
        this.affordancePebble.rotation.y = -a;
      } else {
        this.affordancePebble.visible = false;
      }

      // Step rolling physics simulation (2 substeps for crisp collisions)
      if (this.gamePhase === 'ROLLING' && this.activeSim) {
        const subDt = dt * 0.5;
        for (let s = 0; s < 2; s++) {
          P.stepThrowSimulation(this.activeSim, subDt, {
            onRollBounce: (amp) => this.audio.playRollBounce(amp),
            onBumperHit: (bx, bz) => {
              this.audio.playStoneSelect();
              this.world.spawnSplashOrCelebration(bx, W.LANE_Y + 0.25, bz, true, 10);
            },
            onGutterSplash: (side, gx, gz) => {
              this.audio.playGutterSplash(side < 0);
              this.world.spawnSplashOrCelebration(gx, 0.0, gz, true, 26);
              this.world.triggerCritterReaction(side);
            },
            onPinHit: (pin, chainDepth, speedNorm) => {
              this.audio.playPinHit(chainDepth - 1, speedNorm);
            }
          });
          if (this.activeSim.finished) break;
        }

        const st = this.activeSim.stone;
        if (this.activeStone) {
          this.activeStone.mesh.position.set(st.x, W.LANE_Y + P.STONE_RADIUS + st.y, st.z);
          this.activeStone.mesh.rotation.x -= Math.abs(st.vz) * dt * 1.9;
          this.activeStone.mesh.rotation.z -= st.vx * dt * 1.6;
        }

        this.world.syncPinsFromSimulation(this.activeSim.pins);

        if (this.activeSim.finished) {
          const finishedSim = this.activeSim;
          this.activeSim = null;
          this._resolveFinishedThrow(finishedSim);
        }
      }

      if (this.polishHaloMesh.visible) {
        const pulse = 1 + Math.sin(this.elapsedTime * 4.5) * 0.04;
        const baseS = this.activeStone && this.activeStone.getStage() === 'POLISH_SMOOTH' ? 1.12 : 1.0;
        this.polishHaloMesh.scale.set(baseS * pulse, baseS * pulse, baseS * pulse);
      }

      this.world.update(dt, this.elapsedTime);
      this._updateCamera(dt);
      this.renderer.render(this.scene, this.camera);
    }
  }

  // ==========================================================================
  // Deterministic Anti-Mock Interactive Verification Function
  // Verifies:
  // (a) Real 72x64 vertex displacement attenuation & wet-gloss PBR roughness
  //     evolution (0.92 -> 0.05) across concrete polishing inputs
  // (b) 3 concrete input tuples -> 3 mutually exclusive terminal state IDs
  //     including goal state (STATE_STRIKE_CLEAR), partial follow-up state
  //     (STATE_PARTIAL_SPARE_READY), and un-autocorrected failure state
  //     (STATE_GUTTER_MISS)
  // (c) >= 2-step cross-entity state propagation (Stone -> Pin1 -> Pin2 -> Pin3)
  // ==========================================================================
  global.__verifyInteractiveStates = function () {
    const testMatLib = global.__stoneBowlingApp ? global.__stoneBowlingApp.matLib : TX.createMaterialLibrary();
    const probeStone = new SC.CarvableStone('jasper', P.STONE_RADIUS, 7777, testMatLib);

    probeStone.setPolishParameters(1, 0.0);
    const ampRough = probeStone.currentMeanAmplitude;
    const roughRoughness = probeStone.material.roughness;

    probeStone.setPolishParameters(9, 0.65);
    const ampCurve = probeStone.currentMeanAmplitude;
    const curveRoughness = probeStone.material.roughness;

    probeStone.setPolishParameters(17, 0.0);
    const ampSmooth = probeStone.currentMeanAmplitude;
    const smoothRoughness = probeStone.material.roughness;
    probeStone.dispose();

    const caseGutter = P.runDeterministicThrow(
      { strokes: 1, curveBias: 0.0, aimAngleRad: -0.46, launchX: 0.0 },
      0
    );
    const casePartial = P.runDeterministicThrow(
      { strokes: 9, curveBias: 0.65, aimAngleRad: 0.06, launchX: 0.0 },
      0
    );
    const caseStrike = P.runDeterministicThrow(
      { strokes: 17, curveBias: 0.0, aimAngleRad: 0.0, launchX: 0.0 },
      0
    );

    const geometryShrunk = (ampRough > ampCurve) && (ampCurve > ampSmooth);
    const roughnessLowered = (roughRoughness > curveRoughness) && (curveRoughness > smoothRoughness);
    const distinctStates =
      caseGutter.terminalState === 'STATE_GUTTER_MISS' &&
      casePartial.terminalState === 'STATE_PARTIAL_SPARE_READY' &&
      caseStrike.terminalState === 'STATE_STRIKE_CLEAR';
    const chainVerified = caseStrike.maxChainDepth >= 2 && casePartial.maxChainDepth >= 2;

    return {
      allPassed: geometryShrunk && roughnessLowered && distinctStates && chainVerified,
      geometryDisplacementAmplitudes: { ampRough, ampCurve, ampSmooth },
      materialRoughnessValues: { roughRoughness, curveRoughness, smoothRoughness },
      cases: [
        {
          input: { strokes: 1, curveBias: 0.0, aimAngleRad: -0.46, launchX: 0.0 },
          condition: 'Math.abs(stone.x) > 1.55 && knockedCount === 0',
          terminalStateId: caseGutter.terminalState,
          structuralChange: 'Un-autocorrected left stream fall; 0 pins removed; frog alert jump triggered; retry same 6 pins',
          result: caseGutter
        },
        {
          input: { strokes: 9, curveBias: 0.65, aimAngleRad: 0.06, launchX: 0.0 },
          condition: 'knockedCount > 0 && standingRemaining > 0',
          terminalStateId: casePartial.terminalState,
          structuralChange: '3 right-wing pins transferred to accumulated pile; 3 left pins stay standing; spare follow-up throw unlocked',
          result: casePartial
        },
        {
          input: { strokes: 17, curveBias: 0.0, aimAngleRad: 0.0, launchX: 0.0 },
          condition: 'standingRemaining === 0 && pins.length > 0',
          terminalStateId: caseStrike.terminalState,
          structuralChange: 'All 6 pins cleared via 3-step domino chain into pile; progress jade stone lit; next set constructed',
          result: caseStrike
        }
      ]
    };
  };

  window.addEventListener('load', () => {
    global.__stoneBowlingApp = new StonePolishBowlingGame();
  });
})(window);

/* ============================================================================
   【完了条件1：全マテリアルと使用マップ（map / bumpMap / roughnessMap）対応表 (v2 PBR)】
   ----------------------------------------------------------------------------
   Material Name               | Target Mesh / Surface                                   | map             | bumpMap         | roughnessMap    | roughness     | metalness
   ----------------------------|---------------------------------------------------------|-----------------|-----------------|-----------------|---------------|----------
   mat_cobble_ground           | 河床玉石・水際砂礫州一体地形 (1024x1024, 128x128頂点色) | cobbleGround    | cobbleGround    | cobbleGround    | 0.78          | 0.02
   mat_wet_mud_bank            | 水際浸食段差・濡れ川土カットバンク (512)                | wetMudBank      | wetMudBank      | wetMudBank      | 0.42          | 0.02
   mat_grass_bank              | 川岸の野草・深苔・腐植土段丘 (1024x1024)                | grassMoss       | grassMoss       | grassMoss       | 0.82          | 0.01
   mat_water_stream            | 深さ吸収グラデーション渓流水面 (1024x1024, 96x96頂点色) | waterRipple     | waterRipple     | waterRipple     | 0.06          | 0.10
   mat_slate_lane              | 大判切石18段の石橋ボウリングレーン (1024, 正規化UV)     | slateLane       | slateLane       | slateLane       | 0.44          | 0.04
   mat_basalt_masonry          | 石橋縁石12本・アーチ桁・石積み橋脚10本・台座岩脚 (512)  | basaltStone     | basaltStone     | basaltStone     | 0.66          | 0.03
   mat_main_stone_jasper       | 主役の自然石・赤碧玉 (72x64実頂点変位+濡れ色深化)       | jasperStone     | jasperStone     | jasperStone     | 0.92 -> 0.05  | 0.01->0.06
   mat_main_stone_chert        | 主役の自然石・青珪岩 (72x64実頂点変位+濡れ色深化)       | chertStone      | chertStone      | chertStone      | 0.92 -> 0.05  | 0.01->0.06
   mat_main_stone_amber        | 主役の自然石・琥珀瑪瑙 (72x64実頂点変位+内部透け発光)   | amberStone      | amberStone      | amberStone      | 0.92 -> 0.05  | 0.01->0.06
   mat_workbench_plank         | 樹皮耳付き古材一枚板の職人作業台 (1024x1024)            | weatheredPlank  | weatheredPlank  | weatheredPlank  | 0.58          | 0.02
   mat_whetstone_coarse        | 作業台右の青灰砂岩質・荒砥石 (512)                      | whetstoneCoarse | whetstoneCoarse | whetstoneCoarse | 0.88          | 0.01
   mat_whetstone_fine          | 赤研ぎ汁跡付きの黄土仕上砥石 (512)                      | whetstoneFine   | whetstoneFine   | whetstoneFine   | 0.30          | 0.02
   mat_ceramic_pot             | 藍緑釉薬の水入れ陶甕 (512)                              | ceramicPot      | ceramicPot      | ceramicPot      | 0.14          | 0.06
   mat_showcase_jasper         | 右側見本台の鏡面仕上げ赤碧玉見本石 (512)                | jasperStone     | jasperStone     | jasperStone     | 0.05          | 0.05
   mat_showcase_jade           | 右側見本台の鏡面仕上げ翡翠見本石 (512)                  | jadeStone       | jadeStone       | jadeStone       | 0.05          | 0.06
   mat_pin_body_(5 variants)   | 1.38m大型ピン胴体 5樹種蝋引き木肌 (白樺/楓/桜/欅/タモ)  | pinBirch..Ash   | pinBirch..Ash   | pinBirch..Ash   | 0.31..0.34    | 0.02
   mat_pin_collar_(3 variants) | 大型ピン首帯 3色漆 (茜朱/山吹金/藍緑)                   | crimson..indigo | crimson..indigo | crimson..indigo | 0.28..0.30    | 0.04..0.06
   mat_pin_cap_(3 variants)    | 大型ピンの菱形ウロコ殻斗どんぐり帽子 (512専用凹凸)      | acornCap        | acornCap        | acornCap        | 0.76..0.80    | 0.02
   mat_pin_*_inst (3 sets)     | 集積囲いピンの山 InstancedMesh専用分離マテリアル (140)  | pinNeutral/Cap  | pinNeutral/Cap  | pinNeutral/Cap  | 0.30..0.78    | 0.02..0.04
   mat_charred_backstop        | ピンデッキ背後1.55m暗色焼杉バックストップ・見本台 (512) | charredTimber   | charredTimber   | charredTimber   | 0.74          | 0.02
   mat_frog_skin / belly       | 左岸スイレン入り江カエルの湿潤両生類皮膚・鳴嚢 (512)    | frogSkin/cream  | frogSkin/cream  | frogSkin/cream  | 0.16 / 0.28   | 0.03
   mat_bird_plumage / breast   | 右岸流木止まり木小鳥のマット瑠璃羽毛・橙胸毛 (512)      | birdFeather     | birdFeather     | birdFeather     | 0.84 / 0.86   | 0.01
   mat_river_*_inst (3 tiers)  | 川原岩石群 InstancedMesh (大岩48 + 中礫320 + 細礫360)   | basalt/bumper   | basalt/bumper   | basalt/bumper   | 0.34..0.56    | 0.03
   mat_grass/reed/broadleaf    | 岸辺植生群 InstancedMesh (野草420+アシ140+広葉シダ90)   | grass/foliage   | grass/foliage   | grass/foliage   | 0.52..0.72    | 0.01
   mat_tree_bark / canopy      | 渓谷樹木20本・流木止まり木の樹皮と2トーン葉塊 (512)     | darkBark/leaf   | darkBark/leaf   | darkBark/leaf   | 0.84 / 0.58   | 0.01
   mat_mountain_near/mid/far   | 上流3層リッジ変位山並み (z=-30, -45, -62m 空気遠近)     | grassMoss       | grassMoss       | grassMoss       | 0.90..0.95    | 0.00
   mat_powder_mound/particles  | 初期堆積跡付き多層石粉砂山＆1,800粒色付き石粉粒子 (512) | powderStrata    | powderStrata    | powderStrata    | 0.92 / 0.86   | 0.01
   mat_foam_wake / waterfall   | 橋脚・岩周りのV字白泡ウェイク36個＆上流石堰の小滝水流   | foamWakeTex     | (alpha ribbon)  | (alpha ribbon)  | N/A (Basic)   | N/A
   mat_ao_contact_shadow       | 2段高濃度コア接地影デカール (中心alpha 0.86)            | aoShadowTex     | (decal)         | (decal)         | N/A (Basic)   | N/A
   mat_sky_dome                | 朝陽サン・グロー＆立体積雲・巻雲天球ドーム (1024x512)   | skyGradientTex  | (2D cloud sky)  | (2D cloud sky)  | N/A (Basic)   | N/A

   【完了条件2：紡ぎ彫り法ジオメトリ分割数・v2造形＆InstancedMesh指定本数記録】
   - 主役の自然石・候補石ジオメトリ：SphereGeometry(0.43, 72, 64) [幅72分割×高さ64分割、計4,745頂点の実頂点変位、候補石スケール0.84]
   - 河床・両岸一体地形：PlaneGeometry(120, 120, 128, 128) [深み水底 y=-0.68m、蛇行砂礫州、浸食カットバンク、草苔段丘]
   - 渓流水面：PlaneGeometry(38, 52, 96, 96) [深さ吸収頂点カラー＋1024x1024異方性流線波＋上流石堰 z=-18m 岩14個＆小滝]
   - 石橋レーン：正規化UV大判切石18段、2.4m目盛り玄武岩縁石12本、石積み橋脚10本（5対）、3ゾーン色変化、暗色バックストップ幕(高1.55m)
   - 大型どんぐりピン：基準高 1.38m (1.30〜1.46m)、最大胴半径 0.248m、Lathe 36分割×3体型×5木肌×3首帯色×帽子傾き個体差
   - 手前職人作業台：耳付き古材一枚板(厚0.22m)+岩脚4基、初期石粉45粒+3色堆積跡、鏡面見本石2個、荒砥・仕上砥、水甕・竹柄杓・刷毛・手拭い
   - InstancedMesh 本数一覧：
     1. powderParticlesMesh（磨き粉の落下・堆積粒子、初期45粒配置済）：1,800 粒
     2. riverBouldersMesh / riverCobblesMesh / riverGravelMesh（3階層変位岩石）：48 + 320 + 360 = 728 個
     3. grassTuftsMesh / reedClustersMesh / broadleafPlantsMesh（3種群生植生）：420 + 140 + 90 = 650 株
     4. accBodyMesh / accCollarMesh / accCapMesh（倒したピンの山 3層組・木肌個体差付）：140 本枠
     5. celebrationPetalsMesh（花びら・水滴演出粒）：120 枚
     6. foamWakeMesh（橋脚・岩周りのV字白泡ウェイク）：36 個
     7. aimGuidePebblesMesh（投球軌道ガイド小石）：18 個

   【完了条件3：有効入力範囲内の3つの具体的入力値・発火条件式・到達状態ID・構造変化の対応関係】
   (window.__verifyInteractiveStates() にて自動検証可能: allPassed === true)
   1. 入力値1（低磨き＋左端向き投球）：
      - 具体的入力値：{ strokes: 1, curveBias: 0.0, aimAngleRad: -0.46, launchX: 0.0 }
      - 発火条件式  ：Math.abs(stone.x) > 1.55 (LANE_HALF_WIDTH) && sim.knockedCount === 0
      - 到達状態ID  ：STATE_GUTTER_MISS（自動補正なしの目標不成立・脇それ小川落下状態）
      - 構造変化    ：ピンへの吸い寄せ補正を行わず左小川へ転落。レーン上の6本は1本も減らず無傷で維持され、ピンの山も増加しない。左小川に水しぶきが発生しスイレン入り江のカエルが驚きジャンプ状態へ遷移、同一6本配置への再挑戦投球が可能になる。
   2. 入力値2（中磨き非対称カーブ＋右翼狙い投球）：
      - 具体的入力値：{ strokes: 9, curveBias: 0.65, aimAngleRad: 0.06, launchX: 0.0 }
      - 発火条件式  ：sim.knockedCount > 0 && sim.standingRemaining > 0 (knockedCount === 3, standingRemaining === 3)
      - 到達状態ID  ：STATE_PARTIAL_SPARE_READY（一部ヒット・残りピン追投状態）
      - 構造変化    ：石が右へ弧を描いて右翼ピン群に衝突し3段階玉突き連鎖で右3本のみ転倒。倒れた3本だけが丸太囲いの「倒したピンの山」へ個別の木肌色を保ったまま移動して積み上がり、左側の残り3本はレーン上に立ったまま残存。セットはリセットされず残り3本を狙うスペア追投モードへ遷移する。
   3. 入力値3（高磨きつるつる球＋中央正面投球）：
      - 具体的入力値：{ strokes: 17, curveBias: 0.0, aimAngleRad: 0.0, launchX: 0.0 }
      - 発火条件式  ：sim.standingRemaining === 0 && sim.pins.length > 0 (knockedCount === 6, maxChainDepth === 3)
      - 到達状態ID  ：STATE_STRIKE_CLEAR（全ピン一掃・目標成立状態）
      - 構造変化    ：高質量直進鏡面石が正面から貫き、石→先頭ピン→中列ピン→後列ピンの3段階ドミノ衝突連鎖で全6本が一掃されて「倒したピンの山」へ合流。祝福の花びらが舞い、左岸石積みの進行石マーカーが乾いた石から濡れた翡翠石へ変化し、次セットの新規ピン配置が構築される。
============================================================================ */
