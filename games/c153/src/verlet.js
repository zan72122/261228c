/* ============================================================================
 * 3D Verlet Particle Physics Solver & Cross-Entity State Machine
 * - Every tapioca pearl is an authentic 3D Verlet particle (pos, prevPos, radius).
 * - Constraints: pearl-pearl soft-body distance constraints + conical throat &
 *   cylindrical straw wall constraints + cup/bowl boundary + ice-cube collisions.
 * - Substeps: 3 per frame, Constraint Iterations: 10 per substep (30 passes/frame).
 * - Exact Stage Counts from Core Spec:
 *   Stage 1: 12 small (r=0.168, 0.70x straw R=0.240), 2 ice, target 6
 *   Stage 2: 10 small + 8 large (r=0.252, 1.05x straw R=0.240) = 18 pearls, 4 ice, target 10
 *   Stage 3: 12 small + 10 large + 4 XL mochi (r=0.276, 1.15x straw R=0.240) = 26 pearls, 6 ice, target 15
 *   Cumulative max pearls across 3 stages: 56 Verlet pearls.
 * ============================================================================ */
(function (global) {
  'use strict';

  const STRAW_INNER_RADIUS = 0.240;
  const PEARL_RADII = {
    small: 0.168, // 0.70 * STRAW_INNER_RADIUS
    large: 0.252, // 1.05 * STRAW_INNER_RADIUS
    xl: 0.276     // 1.15 * STRAW_INNER_RADIUS
  };

  const STAGE_CONFIGS = [
    { id: 1, small: 12, large: 0, xl: 0, iceCount: 2, targetCount: 6, cupScale: 0.96 },
    { id: 2, small: 10, large: 8, xl: 0, iceCount: 4, targetCount: 10, cupScale: 1.00 },
    { id: 3, small: 12, large: 10, xl: 4, iceCount: 6, targetCount: 15, cupScale: 1.06 }
  ];

  const SUBSTEPS = 3;
  const CONSTRAINT_ITERS = 10;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function seededRand(seedObj) {
    seedObj.s = (seedObj.s * 1664525 + 1013904223) >>> 0;
    return seedObj.s / 4294967296;
  }

  class VerletWorld {
    constructor(callbacks) {
      this.callbacks = callbacks || {};
      this.cupCenter = { x: -0.45, y: 0.06, z: 0.0 };
      this.bowlCenter = { x: 1.52, y: 0.12, z: 0.05 };
      this.strawLength = 3.15;

      this.pearls = [];
      this.iceCubes = [];
      this.bulgeSamples = [];

      this.stageIndex = 0; // 0, 1, 2
      this.stageCollected = 0;
      this.totalCollected = 0;
      this.stageClearedFlag = false;
      this.finaleReached = false;
      this.transitionCooldown = 0;

      // Entity A: StrawController state
      this.strawState = {
        tiltX: 0.0,
        tiltZ: 0.0,
        dipY: 0.0,
        suctionPower: 0.0,
        flexBowX: 0.0,
        jamStrain: 0.0,
        lowerSegLen: 2.34,
        pivotPos: { x: -0.45, y: 2.38, z: 0.0 },
        bottomPos: { x: -0.45, y: 0.56, z: 0.0 },
        bendPos: { x: -0.45, y: 2.66, z: 0.0 },
        spoutPos: { x: 0.46, y: 3.12, z: 0.02 },
        axisDir: { x: 0.0, y: 1.0, z: 0.0 }
      };

      // Entity B & C: CupShaker & FlowSystem
      this.cupShake = {
        offsetX: 0.0,
        velX: 0.0,
        tiltAngle: 0.0,
        agitation: 0.0,
        unjamProgress: 0.0,
        loosenedGrace: 0.0,
        liquidLevel: 1.82
      };

      this.flowBlocked = false;
      this.flowConductance = 1.0;
      this.midStrawStuckId = -1;
      this.jammedPearlIds = [];
      this.throatCompressionSum = 0.0;
      this.currentTerminalState = 'IDLE_READY';
      this.propagationLog = [];

      this._rng = { s: 20261228 };
      this._nextId = 1;
      this.initStage(0, true);
    }

    getStageConfig() {
      return STAGE_CONFIGS[this.stageIndex];
    }

    initStage(stageIdx, resetBowl) {
      this.stageIndex = clamp(stageIdx, 0, STAGE_CONFIGS.length - 1);
      this.stageCollected = 0;
      this.stageClearedFlag = false;
      this.flowBlocked = false;
      this.flowConductance = 1.0;
      this.midStrawStuckId = -1;
      this.jammedPearlIds = [];
      this.throatCompressionSum = 0;
      this.cupShake.liquidLevel = 1.82;
      this.cupShake.agitation = 0;
      this.cupShake.unjamProgress = 0;
      this.cupShake.loosenedGrace = 0;
      this.cupShake.offsetX = 0;
      this.cupShake.velX = 0;
      this.strawState.tiltX = 0;
      this.strawState.tiltZ = 0;
      this.strawState.suctionPower = 0;
      this.currentTerminalState = 'IDLE_READY';

      if (resetBowl) {
        this.pearls = [];
        this.totalCollected = 0;
        this.finaleReached = false;
        this._rng.s = 20261228;
        this._nextId = 1;
      } else {
        this.pearls = this.pearls.filter((p) => p.domain === 'bowl');
      }

      const cfg = STAGE_CONFIGS[this.stageIndex];
      const types = [];
      let remS = cfg.small, remL = cfg.large, remX = cfg.xl;
      while (remS + remL + remX > 0) {
        if (remL > 0) { types.push('large'); remL--; }
        if (remS > 0) { types.push('small'); remS--; }
        if (remX > 0) { types.push('xl'); remX--; }
      }

      for (let i = 0; i < types.length; i++) {
        const kind = types[i];
        const r = PEARL_RADII[kind];
        const layer = Math.floor(i / 8);
        const angle = (i % 8) * (Math.PI * 2 / 8) + layer * 0.45 + seededRand(this._rng) * 0.25;
        const rad = (i === 0 ? 0.02 : (0.14 + (i % 3) * 0.13)) * cfg.cupScale;
        const px = this.cupCenter.x + Math.cos(angle) * rad;
        const pz = this.cupCenter.z + Math.sin(angle) * rad;
        const py = this.cupCenter.y + 0.16 + r + layer * 0.34;

        this.pearls.push({
          id: this._nextId++,
          kind: kind,
          radius: r,
          mass: r * r * r * 100,
          domain: 'cup',
          inStraw: false,
          strawS: -1,
          x: px, y: py, z: pz,
          px: px, py: py, pz: pz,
          compX: 0, compY: 1, compZ: 0,
          compMag: 0,
          smoothSquash: 0,
          axialStretch: 1.0,
          popT: 0,
          popStart: { x: 0, y: 0, z: 0 },
          popCtrl: { x: 0, y: 0, z: 0 },
          popEnd: { x: 0, y: 0, z: 0 },
          stuckFrames: 0
        });
      }

      this.iceCubes = [];
      for (let i = 0; i < cfg.iceCount; i++) {
        const ang = (i / Math.max(1, cfg.iceCount)) * Math.PI * 2 + 0.4;
        const rad = 0.26 + (i % 2) * 0.18;
        const ix = this.cupCenter.x + Math.cos(ang) * rad;
        const iz = this.cupCenter.z + Math.sin(ang) * rad;
        const iy = this.cupCenter.y + 1.38 + (i % 2) * 0.22;
        this.iceCubes.push({
          id: i,
          halfSize: 0.20,
          radius: 0.24,
          x: ix, y: iy, z: iz,
          px: ix, py: iy, pz: iz,
          rotX: seededRand(this._rng) * 0.5,
          rotY: ang,
          rotZ: seededRand(this._rng) * 0.5
        });
      }

      this._updateStrawKinematics();
    }

    _updateStrawKinematics() {
      const cfg = this.getStageConfig();
      const st = this.strawState;
      const cx = this.cupCenter.x + this.cupShake.offsetX;
      const cz = this.cupCenter.z;
      const pivotY = this.cupCenter.y + 2.32;

      st.pivotPos.x = cx;
      st.pivotPos.y = pivotY;
      st.pivotPos.z = cz;

      const angX = clamp(st.tiltX, -1, 1) * 0.44;
      const angZ = clamp(st.tiltZ, -1, 1) * 0.24;

      const lowerLen = 1.76 + st.dipY;
      const dx = Math.sin(angX);
      const dz = Math.sin(angZ) * 0.7;
      const dy = Math.sqrt(Math.max(0.25, 1 - dx * dx - dz * dz));

      st.bottomPos.x = cx - dx * lowerLen * 0.62 * cfg.cupScale;
      st.bottomPos.y = Math.max(this.cupCenter.y + 0.24 - st.dipY * 0.4, pivotY - dy * lowerLen);
      st.bottomPos.z = cz - dz * lowerLen * 0.62 * cfg.cupScale;

      st.bendPos.x = cx + dx * 0.32;
      st.bendPos.y = pivotY + 0.34;
      st.bendPos.z = cz + dz * 0.32;

      st.spoutPos.x = st.bendPos.x + 0.88;
      st.spoutPos.y = st.bendPos.y + 0.44;
      st.spoutPos.z = st.bendPos.z + 0.04;

      const ax = st.bendPos.x - st.bottomPos.x;
      const ay = st.bendPos.y - st.bottomPos.y;
      const az = st.bendPos.z - st.bottomPos.z;
      const len = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
      st.axisDir.x = ax / len;
      st.axisDir.y = ay / len;
      st.axisDir.z = az / len;
      st.lowerSegLen = len;
      st.flexBowX = st.suctionPower * 0.032 * (this.flowBlocked ? 1.6 : 1.0);
      st.jamStrain = this.flowBlocked ? st.suctionPower : 0;
    }

    _cupRadiusAt(localY) {
      const cfg = this.getStageConfig();
      const t = clamp((localY - 0.14) / 1.93, 0, 1);
      return (0.63 + t * 0.23) * cfg.cupScale;
    }

    _strawInnerRadiusAt(s) {
      if (s < 0.24) {
        const t = smoothstep(-0.26, 0.24, s);
        return STRAW_INNER_RADIUS + 0.32 * (1 - t);
      }
      if (s > 1.70 && s < 2.22) {
        const g = Math.sin(((s - 1.70) / 0.52) * Math.PI);
        return STRAW_INNER_RADIUS - 0.011 * g;
      }
      return STRAW_INNER_RADIUS;
    }

    _strawPointAt(s) {
      const st = this.strawState;
      if (s < 0) {
        return {
          x: st.bottomPos.x + st.axisDir.x * s,
          y: st.bottomPos.y + st.axisDir.y * s,
          z: st.bottomPos.z + st.axisDir.z * s
        };
      }
      const t = clamp(s / this.strawLength, 0, 1);
      if (t <= 0.72) {
        const u = t / 0.72;
        return {
          x: st.bottomPos.x + (st.bendPos.x - st.bottomPos.x) * u + Math.sin(u * Math.PI) * st.flexBowX,
          y: st.bottomPos.y + (st.bendPos.y - st.bottomPos.y) * u,
          z: st.bottomPos.z + (st.bendPos.z - st.bottomPos.z) * u
        };
      }
      const u = (t - 0.72) / 0.28;
      const uSmooth = u * u * (3 - 2 * u);
      return {
        x: st.bendPos.x + (st.spoutPos.x - st.bendPos.x) * uSmooth,
        y: st.bendPos.y + (st.spoutPos.y - st.bendPos.y) * Math.sin(u * Math.PI * 0.5),
        z: st.bendPos.z + (st.spoutPos.z - st.bendPos.z) * uSmooth
      };
    }

    _projectOntoStraw(x, y, z) {
      // Unified continuous polyline projection from s = -0.32 to s = strawLength (zero bend discontinuity)
      const knots = [-0.32, 0.0, 0.45, 1.15, 1.85, 2.268, 2.48, 2.70, 2.92, 3.15];
      let bestS = 0;
      let bestD2 = Infinity;
      let bestCx = 0, bestCy = 0, bestCz = 0;
      let bestTx = 0, bestTy = 1, bestTz = 0;

      let prevS = knots[0];
      let prevPt = this._strawPointAt(prevS);
      for (let k = 1; k < knots.length; k++) {
        const nextS = knots[k];
        const nextPt = this._strawPointAt(nextS);
        const sx = nextPt.x - prevPt.x;
        const sy = nextPt.y - prevPt.y;
        const sz = nextPt.z - prevPt.z;
        const sLen2 = sx * sx + sy * sy + sz * sz || 1e-6;
        const u = clamp(((x - prevPt.x) * sx + (y - prevPt.y) * sy + (z - prevPt.z) * sz) / sLen2, 0, 1);
        const cx = prevPt.x + sx * u;
        const cy = prevPt.y + sy * u;
        const cz = prevPt.z + sz * u;
        const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy) + (z - cz) * (z - cz);
        if (d2 < bestD2) {
          bestD2 = d2;
          bestS = prevS + (nextS - prevS) * u;
          bestCx = cx; bestCy = cy; bestCz = cz;
          const sLen = Math.sqrt(sLen2);
          bestTx = sx / sLen; bestTy = sy / sLen; bestTz = sz / sLen;
        }
        prevS = nextS;
        prevPt = nextPt;
      }
      const rx = x - bestCx, ry = y - bestCy, rz = z - bestCz;
      const dist = Math.sqrt(rx * rx + ry * ry + rz * rz);
      return { s: bestS, cx: bestCx, cy: bestCy, cz: bestCz, rx, ry, rz, dist, tx: bestTx, ty: bestTy, tz: bestTz };
    }

    applyInput(input, dt) {
      const st = this.strawState;
      if (input.tiltX !== undefined) {
        st.tiltX += (clamp(input.tiltX, -1, 1) - st.tiltX) * Math.min(1, dt * 14);
      }
      if (input.tiltZ !== undefined) {
        st.tiltZ += (clamp(input.tiltZ, -1, 1) - st.tiltZ) * Math.min(1, dt * 14);
      }
      if (input.dipY !== undefined) {
        st.dipY += (clamp(input.dipY, 0, 0.14) - st.dipY) * Math.min(1, dt * 12);
      } else {
        st.dipY *= Math.pow(0.05, dt);
      }

      const targetSuck = clamp(input.suctionSpeed || 0, 0, 1);
      st.suctionPower += (targetSuck - st.suctionPower) * Math.min(1, dt * 18);

      if (input.shakeVelX) {
        this.cupShake.velX += input.shakeVelX * 1.65;
        this.cupShake.agitation = clamp(this.cupShake.agitation + Math.abs(input.shakeVelX) * 0.65, 0, 1.6);
        if (this.flowBlocked) {
          this.cupShake.unjamProgress += Math.abs(input.shakeVelX) * dt * 4.5;
        }
        if (this.callbacks.onIceClink) this.callbacks.onIceClink(Math.abs(input.shakeVelX));
      }

      if (input.tapCup) {
        this.cupShake.velX += (this.cupShake.offsetX >= 0 ? -1 : 1) * 2.2;
        this.cupShake.agitation = clamp(this.cupShake.agitation + 0.85, 0, 1.6);
        if (this.flowBlocked) {
          this.cupShake.unjamProgress += 0.55;
        }
        if (this.callbacks.onIceClink) this.callbacks.onIceClink(0.8);
      }

      if (input.tapStraw) {
        st.suctionPower = Math.max(st.suctionPower, 0.62);
        for (let i = 0; i < this.pearls.length; i++) {
          const p = this.pearls[i];
          if (p.domain !== 'cup') continue;
          if (p.inStraw && !this.flowBlocked) {
            p.py -= st.axisDir.y * 0.025;
            p.px -= st.axisDir.x * 0.025;
          } else if (!this.flowBlocked) {
            const dx = st.bottomPos.x - p.x;
            const dy = st.bottomPos.y - p.y;
            const dz = st.bottomPos.z - p.z;
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.05;
            if (d < 0.88) {
              const imp = 0.016 / d;
              p.px -= dx * imp;
              p.py -= (dy * imp + 0.007);
              p.pz -= dz * imp;
            }
          }
        }
      }
    }

    shakeBowlImpulse() {
      for (let i = 0; i < this.pearls.length; i++) {
        const p = this.pearls[i];
        if (p.domain === 'bowl') {
          p.py -= 0.014 + (i % 3) * 0.004;
          p.px -= ((i % 2) * 2 - 1) * 0.008;
        }
      }
      if (this.callbacks.onBowlDrop) this.callbacks.onBowlDrop(this.totalCollected);
    }

    step(frameDt, timeSec) {
      const dt = Math.min(0.025, Math.max(0.004, frameDt));

      const cs = this.cupShake;
      const springF = -cs.offsetX * 58.0 - cs.velX * 8.5;
      cs.velX += springF * dt;
      cs.offsetX = clamp(cs.offsetX + cs.velX * dt, -0.26, 0.26);
      cs.tiltAngle = -cs.velX * 0.055;
      cs.agitation = Math.max(0, cs.agitation - dt * 1.15);
      cs.loosenedGrace = Math.max(0, cs.loosenedGrace - dt);

      if (this.strawState.suctionPower > 0.05 && !this.flowBlocked) {
        cs.liquidLevel = Math.max(1.38, cs.liquidLevel - this.strawState.suctionPower * 0.020 * dt);
      }

      this._updateStrawKinematics();

      const subDt = dt / SUBSTEPS;
      for (let sub = 0; sub < SUBSTEPS; sub++) {
        this._stepIceCubes(subDt, timeSec);
        this._integrateVerletPearls(subDt, timeSec);
        for (let iter = 0; iter < CONSTRAINT_ITERS; iter++) {
          this._solveConstraints(iter === CONSTRAINT_ITERS - 1);
        }
      }

      this._evaluateCrossEntityStates(dt);

      if (this.transitionCooldown > 0) {
        this.transitionCooldown -= dt;
        if (this.transitionCooldown <= 0 && this.stageClearedFlag && this.stageIndex < STAGE_CONFIGS.length - 1) {
          const nextIdx = this.stageIndex + 1;
          this.initStage(nextIdx, false);
          if (this.callbacks.onStageAdvance) this.callbacks.onStageAdvance(nextIdx);
        }
      }
    }

    _stepIceCubes(dt, timeSec) {
      const cx = this.cupCenter.x + this.cupShake.offsetX;
      const cz = this.cupCenter.z;
      const surfY = this.cupCenter.y + this.cupShake.liquidLevel - 0.14;
      const cupR = this._cupRadiusAt(this.cupShake.liquidLevel - 0.14);

      for (let i = 0; i < this.iceCubes.length; i++) {
        const ice = this.iceCubes[i];
        const vx = (ice.x - ice.px) * 0.94;
        const vy = (ice.y - ice.py) * 0.90;
        const vz = (ice.z - ice.pz) * 0.94;
        ice.px = ice.x; ice.py = ice.y; ice.pz = ice.z;

        const bob = Math.sin(timeSec * 2.4 + i * 1.7) * 0.45;
        const buoy = (surfY - ice.y) * 18.0 + bob;
        const relX = ice.x - cx;
        const relZ = ice.z - cz;
        const swirl = (0.35 + this.cupShake.agitation * 7.5);
        const ax = -relZ * swirl + this.cupShake.velX * 5.2;
        const az = relX * swirl;

        ice.x += vx + ax * dt * dt;
        ice.y += vy + buoy * dt * dt;
        ice.z += vz + az * dt * dt;
        ice.rotY += (0.4 + this.cupShake.agitation * 4.5) * dt;
        ice.rotX = Math.sin(timeSec * 2.1 + i) * (0.14 + this.cupShake.agitation * 0.35);

        const dx = ice.x - cx;
        const dz = ice.z - cz;
        const d = Math.sqrt(dx * dx + dz * dz) || 1e-5;
        const maxR = Math.max(0.1, cupR - ice.radius);
        if (d > maxR) {
          ice.x = cx + (dx / d) * maxR;
          ice.z = cz + (dz / d) * maxR;
        }
        ice.y = clamp(ice.y, this.cupCenter.y + 0.42, surfY + 0.12);
      }

      for (let i = 0; i < this.iceCubes.length; i++) {
        for (let j = i + 1; j < this.iceCubes.length; j++) {
          const a = this.iceCubes[i];
          const b = this.iceCubes[j];
          const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5;
          const minD = a.radius + b.radius;
          if (dist < minD) {
            const corr = (minD - dist) * 0.5 / dist;
            a.x -= dx * corr; a.y -= dy * corr; a.z -= dz * corr;
            b.x += dx * corr; b.y += dy * corr; b.z += dz * corr;
          }
        }
      }
    }

    _integrateVerletPearls(dt, timeSec) {
      const st = this.strawState;
      const suck = st.suctionPower;
      const tiltMag = Math.sqrt(st.tiltX * st.tiltX + st.tiltZ * st.tiltZ);
      const cx = this.cupCenter.x + this.cupShake.offsetX;
      const cz = this.cupCenter.z;
      const dt2 = dt * dt;

      this.flowConductance = this.flowBlocked ? 0.04 : 1.0;

      // Count how many pearls are currently climbing inside the lower tube so intake queues cleanly
      let lowerTubeBusy = 0;
      for (let i = 0; i < this.pearls.length; i++) {
        const q = this.pearls[i];
        if (q.domain === 'cup' && q.inStraw && q.strawS < 0.55) lowerTubeBusy++;
      }

      for (let i = 0; i < this.pearls.length; i++) {
        const p = this.pearls[i];
        p.compMag = 0;
        p.compX = 0; p.compY = 0; p.compZ = 0;

        if (p.domain === 'popping') {
          p.popT += dt * 2.55;
          if (p.popT >= 1.0) {
            p.domain = 'bowl';
            p.inStraw = false;
            p.x = p.popEnd.x;
            p.y = p.popEnd.y;
            p.z = p.popEnd.z;
            p.px = p.x - 0.006;
            p.py = p.y + 0.016;
            p.pz = p.z;
            if (this.callbacks.onBowlDrop) this.callbacks.onBowlDrop(this.totalCollected);
          } else {
            const t = p.popT;
            const omt = 1 - t;
            p.px = p.x; p.py = p.y; p.pz = p.z;
            p.x = omt * omt * p.popStart.x + 2 * omt * t * p.popCtrl.x + t * t * p.popEnd.x;
            p.y = omt * omt * p.popStart.y + 2 * omt * t * p.popCtrl.y + t * t * p.popEnd.y;
            p.z = omt * omt * p.popStart.z + 2 * omt * t * p.popCtrl.z + t * t * p.popEnd.z;
          }
          continue;
        }

        const damp = p.domain === 'bowl' ? 0.90 : (p.inStraw ? 0.925 : 0.935);
        let vx = (p.x - p.px) * damp;
        let vy = (p.y - p.py) * damp;
        let vz = (p.z - p.pz) * damp;

        p.px = p.x; p.py = p.y; p.pz = p.z;

        if (p.domain === 'bowl') {
          p.x += vx;
          p.y += vy - 12.5 * dt2;
          p.z += vz;
          continue;
        }

        let ax = 0;
        let ay = -4.2;
        let az = 0;

        const proj = this._projectOntoStraw(p.x, p.y, p.z);
        p.strawS = proj.s;

        if (!p.inStraw) {
          const relX = p.x - cx;
          const relZ = p.z - cz;
          const ambSwirl = 0.24 + this.cupShake.agitation * 9.5;
          // Gentle concave cup-bottom centering drift so pearls naturally feed toward center/straw
          ax += -relZ * ambSwirl - relX * 1.45 + Math.sin(timeSec * 1.9 + p.id) * 0.14;
          az += relX * ambSwirl - relZ * 1.45 + Math.cos(timeSec * 1.7 + p.id) * 0.14;
        }

        if (this.cupShake.agitation > 0.02 || Math.abs(this.cupShake.velX) > 0.05) {
          if (!p.inStraw) {
            ax += this.cupShake.velX * 8.5 + Math.sin(p.id * 2.7 + timeSec * 28) * this.cupShake.agitation * 10.5;
            az += Math.cos(p.id * 3.1 + timeSec * 25) * this.cupShake.agitation * 10.5;
            ay += this.cupShake.agitation * 4.8 * (0.4 + 0.6 * Math.sin(p.id * 1.9 + timeSec * 20));
          }
        }

        // Inside-straw physics
        if (p.inStraw || (suck > 0.02 && proj.s >= -0.02 && proj.dist < STRAW_INNER_RADIUS * 1.15 && !this.flowBlocked)) {
          const tubeDrive = suck * 33.0 * this.flowConductance;
          const localR = this._strawInnerRadiusAt(proj.s);
          const wallSqueeze = Math.max(0, p.radius - localR);

          ax += -proj.rx * 30.0;
          ay += -proj.ry * 30.0;
          az += -proj.rz * 30.0;

          if (wallSqueeze > 0 && proj.s > 0.55 && proj.s < 2.25) {
            const staticFriction = wallSqueeze * (440.0 + 1850.0 * tiltMag);
            const netAxialForce = tubeDrive + (ay * proj.ty);
            if (Math.abs(netAxialForce) < staticFriction) {
              const vAxial = vx * proj.tx + vy * proj.ty + vz * proj.tz;
              vx -= proj.tx * vAxial * 0.92;
              vy -= proj.ty * vAxial * 0.92;
              vz -= proj.tz * vAxial * 0.92;
              const quiver = suck > 0.05 ? Math.sin(timeSec * 26.0 + p.id) * 0.35 : 0;
              ax += proj.tx * quiver;
              ay = proj.ty * quiver;
              az += proj.tz * quiver;
            } else {
              const excess = netAxialForce - Math.sign(netAxialForce) * staticFriction * 0.62;
              ay = 0;
              ax += proj.tx * excess;
              ay += proj.ty * excess;
              az += proj.tz * excess;
            }
          } else {
            ax += proj.tx * tubeDrive;
            ay += proj.ty * tubeDrive;
            az += proj.tz * tubeDrive;
          }
        } else if (suck > 0.01) {
          // 3D Intake Sink Field around bottom of straw
          const captureRange = 0.88 + suck * 0.65 + tiltMag * 0.44;
          const targetX = st.bottomPos.x + st.axisDir.x * 0.22;
          const targetY = st.bottomPos.y + st.axisDir.y * 0.22;
          const targetZ = st.bottomPos.z + st.axisDir.z * 0.22;
          const dx = targetX - p.x;
          const dy = targetY - p.y;
          const dz = targetZ - p.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          const d = Math.sqrt(d2) + 1e-4;

          if (d < captureRange) {
            const overloadMode = tiltMag >= 0.52 && suck >= 0.70 && this.cupShake.loosenedGrace <= 0;
            // When upright/normal suction, queue smoothly when lower tube already holds a pearl
            const queueFactor = (!overloadMode && lowerTubeBusy > 0 && d > 0.25) ? 0.35 : 1.0;
            const coneWeight = overloadMode ? 1.55 : 1.05;
            const pull = (suck * 34.0 * coneWeight * queueFactor * this.flowConductance) / (0.10 + d2 * 1.15);
            ax += (dx / d) * pull;
            ay += (dy / d) * pull + suck * 4.5 * this.flowConductance;
            az += (dz / d) * pull;
          } else {
            ay += suck * 2.0 * this.flowConductance;
          }
        }

        p.x += vx + ax * dt2;
        p.y += vy + ay * dt2;
        p.z += vz + az * dt2;
      }
    }

    _solveConstraints(isFinalIter) {
      const cx = this.cupCenter.x + this.cupShake.offsetX;
      const cz = this.cupCenter.z;
      const bx = this.bowlCenter.x;
      const bz = this.bowlCenter.z;
      const bowlInnerR = 0.74;

      // 1. Pearl-Pearl Soft-Body Distance Constraints
      const n = this.pearls.length;
      for (let i = 0; i < n; i++) {
        const a = this.pearls[i];
        if (a.domain === 'popping') continue;
        for (let j = i + 1; j < n; j++) {
          const b = this.pearls[j];
          if (b.domain !== a.domain) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dz = b.z - a.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          const restD = a.radius + b.radius;
          if (d2 < restD * restD) {
            const d = Math.sqrt(d2) || 1e-4;
            const overlap = restD - d;
            const minCore = restD * 0.83;
            const stiffness = d < minCore ? 0.86 : 0.46;
            const corr = (overlap * stiffness) / d;
            const wA = b.mass / (a.mass + b.mass);
            const wB = a.mass / (a.mass + b.mass);

            a.x -= dx * corr * wA;
            a.y -= dy * corr * wA;
            a.z -= dz * corr * wA;
            b.x += dx * corr * wB;
            b.y += dy * corr * wB;
            b.z += dz * corr * wB;

            if (isFinalIter) {
              const nx = dx / d, ny = dy / d, nz = dz / d;
              a.compMag += overlap;
              a.compX += nx * overlap; a.compY += ny * overlap; a.compZ += nz * overlap;
              b.compMag += overlap;
              b.compX += nx * overlap; b.compY += ny * overlap; b.compZ += nz * overlap;
            }
          }
        }
      }

      // 2. Pearl-Ice Collisions
      for (let i = 0; i < n; i++) {
        const p = this.pearls[i];
        if (p.domain !== 'cup' || p.inStraw) continue;
        for (let k = 0; k < this.iceCubes.length; k++) {
          const ice = this.iceCubes[k];
          const dx = p.x - ice.x;
          const dy = p.y - ice.y;
          const dz = p.z - ice.z;
          const minD = p.radius + ice.radius;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < minD * minD) {
            const d = Math.sqrt(d2) || 1e-4;
            const push = (minD - d) * 0.65 / d;
            p.x += dx * push;
            p.y += dy * push;
            p.z += dz * push;
          }
        }
      }

      // 3. Container, Conical Throat & Straw Tube Wall Constraints
      for (let i = 0; i < n; i++) {
        const p = this.pearls[i];
        if (p.domain === 'popping') continue;

        if (p.domain === 'bowl') {
          const floorY = this.bowlCenter.y + 0.04 + p.radius * 0.92;
          if (p.y < floorY) p.y = floorY;
          const dx = p.x - bx;
          const dy = Math.min(0, p.y - (this.bowlCenter.y + 0.56));
          const dz = p.z - bz;
          const rad2D = Math.sqrt(dx * dx + dz * dz) || 1e-5;
          const maxRad = bowlInnerR - p.radius * 0.92;
          const d3 = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5;
          if (d3 > maxRad && p.y < this.bowlCenter.y + 0.58) {
            const s = maxRad / d3;
            p.x = bx + dx * s;
            p.y = (this.bowlCenter.y + 0.56) + dy * s;
            p.z = bz + dz * s;
          } else if (rad2D > maxRad) {
            p.x = bx + (dx / rad2D) * maxRad;
            p.z = bz + (dz / rad2D) * maxRad;
          }
          if (p.y < floorY) p.y = floorY;
          continue;
        }

        const proj = this._projectOntoStraw(p.x, p.y, p.z);
        p.strawS = proj.s;

        if (p.inStraw && proj.s >= this.strawLength - 0.08) {
          this._triggerPearlPopOut(p);
          continue;
        }

        if (p.inStraw) {
          if (proj.s < -0.14) {
            p.inStraw = false;
          } else {
            const tubeR = this._strawInnerRadiusAt(proj.s);
            const effPearlR = Math.min(p.radius, tubeR * 0.98);
            const allowDist = Math.max(0.003, tubeR - effPearlR);
            if (proj.dist > allowDist && proj.dist > 1e-5) {
              const scale = allowDist / proj.dist;
              p.x = proj.cx + proj.rx * scale;
              p.y = proj.cy + proj.ry * scale;
              p.z = proj.cz + proj.rz * scale;
            }
            if (isFinalIter && p.radius > tubeR) {
              p.compMag += (p.radius - tubeR) * 1.8;
            }
            continue;
          }
        }

        if (proj.s >= -0.26 && proj.s <= 0.28) {
          const throatR = this._strawInnerRadiusAt(proj.s);
          if (proj.dist < throatR + p.radius * 0.45) {
            const softR = p.radius * 0.85;
            const maxOff = Math.max(0.0, throatR - softR);
            if (proj.dist > maxOff && proj.dist > 1e-5) {
              const pen = proj.dist - maxOff;
              const nrX = proj.rx / proj.dist;
              const nrY = proj.ry / proj.dist;
              const nrZ = proj.rz / proj.dist;
              p.x -= (nrX * 0.82 + proj.tx * 0.52) * pen;
              p.y -= (nrY * 0.82 + proj.ty * 0.52) * pen;
              p.z -= (nrZ * 0.82 + proj.tz * 0.52) * pen;
              if (isFinalIter) {
                p.compMag += pen * 1.5;
                p.compX += nrX * pen; p.compY += nrY * pen; p.compZ += nrZ * pen;
              }
            }
            const reProj = this._projectOntoStraw(p.x, p.y, p.z);
            if (reProj.s >= 0.12 && reProj.dist <= STRAW_INNER_RADIUS * 0.72 && !this.flowBlocked) {
              p.inStraw = true;
            }
          }
        } else if (proj.s > 0.28 && proj.s < 2.15) {
          const outerExclude = 0.275 + p.radius;
          if (proj.dist < outerExclude && proj.dist > 1e-5) {
            const push = (outerExclude - proj.dist) / proj.dist;
            p.x += proj.rx * push;
            p.y += proj.ry * push;
            p.z += proj.rz * push;
          }
        }

        const dx = p.x - cx;
        const dz = p.z - cz;
        const radSq = dx * dx + dz * dz;
        const dishLift = radSq * 0.09; // Gentle concave cup base
        const floorY = this.cupCenter.y + 0.14 + dishLift + p.radius * 0.94;
        if (p.y < floorY) p.y = floorY;
        const maxTopY = this.cupCenter.y + 2.02 - p.radius;
        if (p.y > maxTopY) p.y = maxTopY;

        const localY = p.y - this.cupCenter.y;
        const cupR = this._cupRadiusAt(localY) - p.radius * 0.95;
        const rad = Math.sqrt(radSq) || 1e-5;
        if (rad > cupR) {
          p.x = cx + (dx / rad) * cupR;
          p.z = cz + (dz / rad) * cupR;
        }
      }
    }

    _triggerPearlPopOut(p) {
      p.domain = 'popping';
      p.inStraw = false;
      p.popT = 0;
      p.popStart = { x: this.strawState.spoutPos.x, y: this.strawState.spoutPos.y, z: this.strawState.spoutPos.z };

      const jitterAng = (this.totalCollected * 2.39996);
      const jitterR = Math.min(0.36, 0.06 + (this.totalCollected % 7) * 0.045);
      const endX = this.bowlCenter.x + Math.cos(jitterAng) * jitterR;
      const endZ = this.bowlCenter.z + Math.sin(jitterAng) * jitterR;
      const endY = this.bowlCenter.y + 0.42 + Math.min(0.35, this.totalCollected * 0.008);

      p.popEnd = { x: endX, y: endY, z: endZ };
      p.popCtrl = {
        x: (p.popStart.x + endX) * 0.5 + 0.15,
        y: Math.max(p.popStart.y, endY) + 0.58,
        z: (p.popStart.z + endZ) * 0.5
      };

      this.stageCollected++;
      this.totalCollected++;

      if (this.callbacks.onPearlPop) {
        this.callbacks.onPearlPop(p, this.stageCollected, this.totalCollected);
      }

      const cfg = this.getStageConfig();
      if (!this.stageClearedFlag && this.stageCollected >= cfg.targetCount) {
        this.stageClearedFlag = true;
        if (this.stageIndex < STAGE_CONFIGS.length - 1) {
          this.transitionCooldown = 1.65;
          if (this.callbacks.onStageGoalMet) this.callbacks.onStageGoalMet(this.stageIndex, false);
        } else if (!this.finaleReached) {
          this.finaleReached = true;
          if (this.callbacks.onStageGoalMet) this.callbacks.onStageGoalMet(this.stageIndex, true);
        }
      }
    }

    _evaluateCrossEntityStates(dt) {
      this.bulgeSamples.length = 0;
      const throatCluster = [];
      let compressionSum = 0;
      let foundMidStuck = -1;

      const st = this.strawState;
      const tiltMag = Math.sqrt(st.tiltX * st.tiltX + st.tiltZ * st.tiltZ);

      for (let i = 0; i < this.pearls.length; i++) {
        const p = this.pearls[i];
        if (p.domain !== 'cup') {
          p.smoothSquash += (0 - p.smoothSquash) * Math.min(1, dt * 10);
          p.axialStretch += (1 - p.axialStretch) * Math.min(1, dt * 10);
          continue;
        }

        const targetSquash = clamp(p.compMag * 2.6, 0, 0.24);
        p.smoothSquash += (targetSquash - p.smoothSquash) * Math.min(1, dt * 16);

        if (p.inStraw) {
          const tubeR = this._strawInnerRadiusAt(p.strawS);
          const ratio = p.radius / tubeR;
          const targetStretch = ratio > 1.0 ? clamp(ratio * ratio * 1.03, 1.0, 1.24) : 1.0;
          p.axialStretch += (targetStretch - p.axialStretch) * Math.min(1, dt * 16);

          const bAmt = Math.max(0.012, (p.radius - tubeR) * 1.75 + p.smoothSquash * 0.18);
          this.bulgeSamples.push({ s: p.strawS, amount: bAmt });

          const speed = Math.sqrt(
            (p.x - p.px) * (p.x - p.px) +
            (p.y - p.py) * (p.y - p.py) +
            (p.z - p.pz) * (p.z - p.pz)
          );
          if (p.radius > STRAW_INNER_RADIUS && p.strawS > 0.55 && p.strawS < 2.25 && speed < 0.0085) {
            p.stuckFrames++;
            if (p.stuckFrames >= 4) {
              foundMidStuck = p.id;
            }
          } else {
            p.stuckFrames = Math.max(0, p.stuckFrames - 1);
          }
        } else {
          p.axialStretch += (1.0 - p.axialStretch) * Math.min(1, dt * 14);
          p.stuckFrames = 0;
        }

        if (p.strawS >= -0.26 && p.strawS <= 0.42) {
          const proj = this._projectOntoStraw(p.x, p.y, p.z);
          if (proj.dist < 0.54) {
            throatCluster.push(p);
            compressionSum += p.compMag;
          }
        }
      }

      this.throatCompressionSum = compressionSum;

      if (!this.flowBlocked) {
        if (
          this.cupShake.loosenedGrace <= 0 &&
          throatCluster.length >= 3 &&
          compressionSum >= 0.045 &&
          st.suctionPower >= 0.68 &&
          tiltMag >= 0.52
        ) {
          this.flowBlocked = true;
          this.cupShake.unjamProgress = 0;
          this.jammedPearlIds = throatCluster.map((p) => p.id);
          for (let k = 0; k < throatCluster.length; k++) {
            if (throatCluster[k].strawS < 0.42) throatCluster[k].inStraw = false;
          }
          this.currentTerminalState = 'CLUSTER_JAM_BLOCKED';
          this.propagationLog.push('StrawController(HIGH_SLANT) -> VerletThroatCluster(>=3) -> FlowSystem(CLUSTER_JAM_BLOCKED)');
          if (this.callbacks.onClusterJam) this.callbacks.onClusterJam(this.jammedPearlIds.length);
        }
      } else {
        this.bulgeSamples.push({ s: 0.16, amount: 0.105 });
        this.bulgeSamples.push({ s: 0.34, amount: 0.075 });

        // Unjam ONLY via user cup-shake / cup-tap agitation breaking the arch (never auto-cleared by time!)
        if (this.cupShake.unjamProgress >= 0.95) {
          // Radially scatter the wedged throat cluster apart via vortex impulse
          for (let k = 0; k < throatCluster.length; k++) {
            const p = throatCluster[k];
            const ang = (k / Math.max(1, throatCluster.length)) * Math.PI * 2 + 0.3;
            p.px -= Math.cos(ang) * 0.028;
            p.pz -= Math.sin(ang) * 0.028;
            p.py += 0.012;
          }
          this.flowBlocked = false;
          this.cupShake.unjamProgress = 0;
          this.cupShake.loosenedGrace = 0.85;
          this.jammedPearlIds = [];
          this.currentTerminalState = 'SHAKE_UNJAMMED_READY';
          this.propagationLog.push('CupShaker(AGITATE) -> IceVortexShear -> FlowSystem(FLOW_OPEN)');
          if (this.callbacks.onClusterUnjam) this.callbacks.onClusterUnjam();
        }
      }

      if (!this.flowBlocked) {
        if (foundMidStuck !== -1 && this.midStrawStuckId !== foundMidStuck) {
          if (this.callbacks.onMidStrawCatch) this.callbacks.onMidStrawCatch(foundMidStuck);
        }
        this.midStrawStuckId = foundMidStuck;

        if (this.midStrawStuckId !== -1) {
          this.currentTerminalState = 'MID_STRAW_STUCK';
        } else if (this.stageCollected > 0) {
          this.currentTerminalState = 'GOAL_SMOOTH_POP';
        }
      }
    }
  }

  function verifyInteractiveStates() {
    const results = [];

    // Runs from the EXACT SAME initial Stage 2 cup state with ZERO position overrides:
    // ONLY the user input vector { suctionSpeed, tiltX, tiltZ } differs across the 3 runs!
    function runPureInputScenario(label, inputVec, steps) {
      const w = new VerletWorld({});
      w.initStage(1, true); // Stage 2: 10 small + 8 large pearls, 4 ice cubes
      for (let f = 0; f < 25; f++) {
        w.step(1 / 60, f / 60);
      }
      for (let f = 25; f < 25 + steps; f++) {
        w.applyInput(inputVec, 1 / 60);
        w.step(1 / 60, f / 60);
      }
      return {
        scenario: label,
        input: inputVec,
        terminalStateId: w.currentTerminalState,
        flowBlocked: w.flowBlocked,
        collectedInBowl: w.stageCollected,
        midStrawStuckId: w.midStrawStuckId,
        jammedClusterSize: w.jammedPearlIds.length,
        maxBulgeSample: +w.bulgeSamples.reduce((m, b) => Math.max(m, b.amount), 0).toFixed(4),
        nextAvailableAction: w.flowBlocked
          ? 'SHAKE_OR_TAP_CUP_REQUIRED'
          : (w.midStrawStuckId !== -1 ? 'STRAIGHTEN_STRAW_OR_PULSE_TAP' : 'CONTINUOUS_SUCTION_OPEN')
      };
    }

    // Input 1 (Upright steady drag): GOAL_SMOOTH_POP
    const case1 = runPureInputScenario(
      'Moderate Upright Suction',
      { suctionSpeed: 0.54, tiltX: 0.02, tiltZ: 0.0 },
      160
    );
    results.push(case1);

    // Input 2 (Medium slanted drag): MID_STRAW_STUCK
    const case2 = runPureInputScenario(
      'Medium Slanted Suction on Large Pearl',
      { suctionSpeed: 0.42, tiltX: 0.36, tiltZ: 0.04 },
      160
    );
    results.push(case2);

    // Input 3 (Fast steep slanted drag): CLUSTER_JAM_BLOCKED (un-autocorrected failure/overload state)
    const case3 = runPureInputScenario(
      'Fast Steeply-Slanted Suction (Overload Dango Jam)',
      { suctionSpeed: 0.94, tiltX: 0.82, tiltZ: 0.14 },
      160
    );
    results.push(case3);

    const distinctStates = new Set(results.map((r) => r.terminalStateId));
    const passed =
      distinctStates.size === 3 &&
      case1.terminalStateId === 'GOAL_SMOOTH_POP' &&
      case1.collectedInBowl >= 1 &&
      case2.terminalStateId === 'MID_STRAW_STUCK' &&
      case2.midStrawStuckId !== -1 &&
      case3.terminalStateId === 'CLUSTER_JAM_BLOCKED' &&
      case3.flowBlocked === true;

    return { passed, distinctStateCount: distinctStates.size, results };
  }

  global.VerletPhysics = {
    STRAW_INNER_RADIUS,
    PEARL_RADII,
    STAGE_CONFIGS,
    SUBSTEPS,
    CONSTRAINT_ITERS,
    VerletWorld,
    verifyInteractiveStates
  };
})(window);
