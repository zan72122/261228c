// ============================================================================
// js/physics.js
// True 3D/2.5D rigid-body riverside bowling lane solver, 3-stage / 9-set layout
// generator (6x3 + 10x3 + 15x3 = 93 pins), multi-step pin domino chain
// propagation, trajectory predictor, and deterministic anti-mock state evaluator.
// ============================================================================
(function (global) {
  'use strict';

  const LANE_HALF_WIDTH = 1.55;
  const LAUNCH_Z = 3.50;
  const LANE_END_Z = -10.8;
  const STONE_RADIUS = 0.43;
  const PIN_RADIUS = 0.21;
  // Physical toppling reach of a 0.96m tall wooden pin falling onto neighboring pins
  const PIN_DOMINO_REACH = 0.80;

  // Terminal State IDs (mutually exclusive)
  const STATE_STRIKE_CLEAR = 'STATE_STRIKE_CLEAR';
  const STATE_PARTIAL_SPARE_READY = 'STATE_PARTIAL_SPARE_READY';
  const STATE_GUTTER_MISS = 'STATE_GUTTER_MISS';

  function buildTrianglePins(rows, apexZ, rowDz, colDx, xOffset, skewPerRow) {
    const pins = [];
    let id = 0;
    for (let r = 0; r < rows; r++) {
      const count = r + 1;
      const z = apexZ - r * rowDz;
      const rowCenter = (xOffset || 0) + r * (skewPerRow || 0);
      for (let c = 0; c < count; c++) {
        const x = rowCenter + (c - (count - 1) * 0.5) * colDx;
        pins.push({ id: id++, x, z });
      }
    }
    return pins;
  }

  // Generate the 9 sets across 3 stages matching 核の指示文 verbatim:
  // Stage 1 (sets 0..2): 6 pins x 3 sets = 18 pins (front triangle formations)
  // Stage 2 (sets 3..5): 10 pins x 3 sets = 30 pins + 1..2 bumper river rocks
  // Stage 3 (sets 6..8): 15 pins x 3 sets = 45 pins (dense 15-pin formations)
  // Total = 93 pins; sets >= 9 continue endlessly with varied 15-pin & bumper setups!
  function getSetLayout(setIndex) {
    const idx = setIndex < 9 ? setIndex : 6 + ((setIndex - 9) % 3);
    let stage = 1;
    let pins = [];
    let bumpers = [];

    if (idx === 0) {
      stage = 1;
      pins = buildTrianglePins(3, -5.8, 0.66, 0.66, 0.0, 0.0); // 6 pins
    } else if (idx === 1) {
      stage = 1;
      pins = buildTrianglePins(3, -6.1, 0.64, 0.64, -0.18, 0.04); // 6 pins
    } else if (idx === 2) {
      stage = 1;
      pins = buildTrianglePins(3, -6.3, 0.66, 0.66, 0.18, -0.04); // 6 pins
    } else if (idx === 3) {
      stage = 2; // 10 pins shifted left behind a front-left bumper rock -> hook from right!
      pins = buildTrianglePins(4, -6.0, 0.64, 0.62, -0.22, -0.05); // 10 pins
      bumpers = [{ x: -0.35, z: -2.5, r: 0.44 }];
    } else if (idx === 4) {
      stage = 2; // 10 pins crescent behind central bumper rock -> curve around either side!
      pins = buildTrianglePins(4, -6.2, 0.63, 0.62, 0.22, 0.05); // 10 pins
      bumpers = [{ x: 0.12, z: -2.3, r: 0.46 }];
    } else if (idx === 5) {
      stage = 2; // 10 pins with 2 staggered river bumper rocks -> S/arc curve lane!
      pins = buildTrianglePins(4, -6.4, 0.64, 0.62, 0.0, 0.0); // 10 pins
      bumpers = [
        { x: -0.78, z: -1.9, r: 0.40 },
        { x: 0.72, z: -3.6, r: 0.40 }
      ];
    } else if (idx === 6) {
      stage = 3; // 15 pins classic deep 5-row triangle (1+2+3+4+5 = 15)
      pins = buildTrianglePins(5, -5.6, 0.63, 0.60, 0.0, 0.0);
    } else if (idx === 7) {
      stage = 3; // 15 pins twin-wing diamond cluster (2 + 3 + 4 + 3 + 3 = 15)
      const rowCounts = [2, 3, 4, 3, 3];
      let pid = 0;
      for (let r = 0; r < rowCounts.length; r++) {
        const cnt = rowCounts[r];
        const z = -5.7 - r * 0.62;
        for (let c = 0; c < cnt; c++) {
          pins.push({ id: pid++, x: (c - (cnt - 1) * 0.5) * 0.62, z });
        }
      }
      bumpers = [{ x: -0.98, z: -2.8, r: 0.36 }];
    } else {
      stage = 3; // 15 pins grand riverside fortress (1+2+3+4+5 = 15) with side guard stones
      pins = buildTrianglePins(5, -5.8, 0.62, 0.60, 0.0, 0.0);
      bumpers = [
        { x: -1.06, z: -3.0, r: 0.35 },
        { x: 1.06, z: -3.0, r: 0.35 }
      ];
    }

    return {
      stage,
      setIndex,
      pinCount: pins.length,
      pins,
      bumpers
    };
  }

  function classifyStoneStage(strokes) {
    if (strokes >= 15) return 'POLISH_SMOOTH';
    if (strokes >= 6) return 'POLISH_CURVE';
    return 'POLISH_ROUGH';
  }

  // Create initial kinetic state for a throw from concrete user inputs
  function createThrowState(params, standingPinsList, bumpersList) {
    const strokes = Math.max(0, Number(params.strokes) || 0);
    const stage = classifyStoneStage(strokes);
    const aimAngle = Math.max(-0.68, Math.min(0.68, Number(params.aimAngleRad) || 0));
    const launchX = Math.max(-0.95, Math.min(0.95, Number(params.launchX) || 0));
    const powerNorm = Math.max(0.55, Math.min(1.25, Number(params.powerNorm) || 1.0));
    let curveBias = Number(params.curveBias) || 0;

    let baseSpeed = 8.4;
    let effectiveMass = 1.75;
    let lateralCurveAccel = 0;
    let hopAmplitude = 0;

    if (stage === 'POLISH_ROUGH') {
      baseSpeed = (7.9 + strokes * 0.14) * powerNorm;
      effectiveMass = 1.70;
      hopAmplitude = 1.0 - strokes * 0.09;
      lateralCurveAccel = 0;
    } else if (stage === 'POLISH_CURVE') {
      baseSpeed = (9.8 + (strokes - 6) * 0.16) * powerNorm;
      effectiveMass = 2.45;
      hopAmplitude = 0.08;
      if (Math.abs(curveBias) < 0.25) {
        curveBias = (aimAngle <= 0 ? 0.62 : -0.62);
      }
      lateralCurveAccel = curveBias * 1.48;
    } else {
      // POLISH_SMOOTH (15+ strokes): fast, heavy, dead-straight momentum
      baseSpeed = Math.min(14.4, (12.8 + Math.min(10, strokes - 15) * 0.12) * powerNorm);
      effectiveMass = 4.20;
      hopAmplitude = 0.0;
      lateralCurveAccel = curveBias * 0.04;
    }

    const vx = Math.sin(aimAngle) * baseSpeed;
    const vz = -Math.cos(aimAngle) * baseSpeed;

    const pins = standingPinsList.map((p) => ({
      id: p.id,
      x: p.x,
      y: 0,
      z: p.z,
      vx: 0,
      vz: 0,
      tiltAxisX: 0,
      tiltAxisZ: 1,
      tiltAngle: 0,
      tiltSpeed: 0,
      state: 'STANDING',
      chainDepth: 0,
      hitById: null,
      fallTimer: 0
    }));

    return {
      strokes,
      stoneStage: stage,
      aimAngleRad: aimAngle,
      curveBias,
      stone: {
        x: launchX,
        y: 0,
        z: LAUNCH_Z,
        vx,
        vy: 0,
        vz,
        mass: effectiveMass,
        lateralCurveAccel,
        hopAmplitude,
        hopTimer: 0.06,
        hopIndex: 0,
        inGutter: false,
        gutterSide: 0,
        active: true
      },
      pins,
      bumpers: (bumpersList || []).map((b) => ({ x: b.x, z: b.z, r: b.r })),
      elapsed: 0,
      knockedCount: 0,
      maxChainDepth: 0,
      finished: false,
      terminalState: null
    };
  }

  // Advance physics by dt seconds (pure state evaluation & propagation)
  function stepThrowSimulation(sim, dt, callbacks) {
    if (sim.finished) return sim;
    const cb = callbacks || {};
    const st = sim.stone;
    sim.elapsed += dt;

    if (st.active) {
      if (!st.inGutter) {
        st.vx += st.lateralCurveAccel * dt;

        // Rough stone real-geometry ridge hop perturbation ("ごつごつの石")
        if (st.hopAmplitude > 0.2) {
          st.hopTimer -= dt;
          if (st.hopTimer <= 0 && st.y <= 0.02) {
            st.hopIndex++;
            st.hopTimer = 0.095 + (st.hopIndex % 3) * 0.022;
            st.vy = (1.15 + (st.hopIndex % 2) * 0.45) * st.hopAmplitude;
            const kickDir = ((st.hopIndex * 7 + sim.strokes * 3) % 2 === 0) ? 1 : -1;
            const kickMag = (0.55 + ((st.hopIndex * 13) % 5) * 0.12) * st.hopAmplitude;
            st.vx += kickDir * kickMag;
            if (cb.onRollBounce) cb.onRollBounce(st.hopAmplitude);
          }
        }

        if (st.y > 0 || st.vy > 0) {
          st.vy -= 18.0 * dt;
          st.y += st.vy * dt;
          if (st.y < 0) {
            st.y = 0;
            st.vy = 0;
          }
        }

        const drag = sim.stoneStage === 'POLISH_SMOOTH' ? 0.9985 : (sim.stoneStage === 'POLISH_CURVE' ? 0.995 : 0.991);
        const factor = Math.pow(drag, dt * 60);
        st.vx *= factor;
        st.vz *= factor;

        st.x += st.vx * dt;
        st.z += st.vz * dt;

        // Bumper rock elastic deflection (Stage 2 & 3)
        for (let b = 0; b < sim.bumpers.length; b++) {
          const bmp = sim.bumpers[b];
          const dx = st.x - bmp.x;
          const dz = st.z - bmp.z;
          const minDist = STONE_RADIUS + bmp.r;
          const dist = Math.hypot(dx, dz);
          if (dist < minDist && dist > 0.0001) {
            const nx = dx / dist;
            const nz = dz / dist;
            st.x = bmp.x + nx * (minDist + 0.01);
            st.z = bmp.z + nz * (minDist + 0.01);
            const vn = st.vx * nx + st.vz * nz;
            if (vn < 0) {
              const restitution = 0.82;
              st.vx -= (1 + restitution) * vn * nx;
              st.vz -= (1 + restitution) * vn * nz;
              if (st.vz > -3.2) st.vz = -3.8;
              if (cb.onBumperHit) cb.onBumperHit(bmp.x, bmp.z);
            }
          }
        }

        // Un-autocorrected stream gutter check: |x| > LANE_HALF_WIDTH -> drops into side stream!
        if (Math.abs(st.x) > LANE_HALF_WIDTH) {
          st.inGutter = true;
          st.gutterSide = st.x < 0 ? -1 : 1;
          st.y = -0.18;
          st.vx = st.gutterSide * 0.65;
          st.vz = Math.min(-4.5, st.vz * 0.65);
          if (cb.onGutterSplash) cb.onGutterSplash(st.gutterSide, st.x, st.z);
        }

        // Stone -> Pin primary collision (State Propagation Step 1: Stone A -> Pin B)
        if (!st.inGutter) {
          for (let i = 0; i < sim.pins.length; i++) {
            const p = sim.pins[i];
            if (p.state !== 'STANDING') continue;
            const dx = p.x - st.x;
            const dz = p.z - st.z;
            const hitR = STONE_RADIUS + PIN_RADIUS + 0.04;
            const dist = Math.hypot(dx, dz);
            if (dist < hitR) {
              const nx = dist > 0.001 ? dx / dist : 0;
              const nz = dist > 0.001 ? dz / dist : -1;
              const stoneSpeed = Math.hypot(st.vx, st.vz);

              let scatterAngle = 0;
              if (sim.stoneStage === 'POLISH_ROUGH') {
                scatterAngle = ((p.id % 2 === 0 ? 1 : -1) * 0.42);
              } else if (sim.stoneStage === 'POLISH_CURVE') {
                scatterAngle = Math.sign(st.vx || sim.curveBias || 1) * 0.22;
              } else {
                scatterAngle = Math.max(-0.48, Math.min(0.48, nx * 0.52));
              }

              const cosA = Math.cos(scatterAngle);
              const sinA = Math.sin(scatterAngle);
              const dirX = nx * cosA - nz * sinA;
              const dirZ = nx * sinA + nz * cosA;

              const launchPinSpeed = Math.max(4.6, stoneSpeed * (0.68 + st.mass * 0.08));
              p.state = 'TOPPLING';
              p.chainDepth = 1;
              p.hitById = 'STONE';
              p.vx = dirX * launchPinSpeed + st.vx * 0.28;
              p.vz = Math.min(-2.4, dirZ * launchPinSpeed + st.vz * 0.35);
              p.tiltAxisX = -p.vz;
              p.tiltAxisZ = p.vx;
              p.tiltSpeed = 5.4 + stoneSpeed * 0.25;
              sim.knockedCount++;
              if (sim.maxChainDepth < 1) sim.maxChainDepth = 1;

              const recoil = 1.0 / st.mass;
              st.vx -= nx * stoneSpeed * 0.26 * recoil;
              st.vz *= (1 - 0.18 * recoil);

              if (cb.onPinHit) cb.onPinHit(p, 1, stoneSpeed / 12);
            }
          }
        }
      } else {
        st.x += st.vx * dt * 0.35;
        st.z += st.vz * dt;
        st.vx *= 0.94;
      }

      if (st.z < LANE_END_Z || (Math.hypot(st.vx, st.vz) < 0.35 && sim.elapsed > 0.6)) {
        st.active = false;
      }
    }

    // Update TOPPLING pins & Pin -> Pin domino chain propagation
    let anyPinMoving = false;
    for (let i = 0; i < sim.pins.length; i++) {
      const p = sim.pins[i];
      if (p.state !== 'TOPPLING') continue;
      anyPinMoving = true;

      p.fallTimer += dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.vx *= Math.pow(0.92, dt * 60);
      p.vz *= Math.pow(0.92, dt * 60);
      p.tiltAngle = Math.min(Math.PI * 0.48, p.tiltAngle + p.tiltSpeed * dt);

      const pSpeed = Math.hypot(p.vx, p.vz);
      if (p.tiltAngle > 0.12 && pSpeed > 0.55) {
        const fLen = pSpeed || 1;
        const fx = p.vx / fLen;
        const fz = p.vz / fLen;

        const effectiveReach = sim.stoneStage === 'POLISH_SMOOTH'
          ? PIN_DOMINO_REACH + 0.16
          : (sim.stoneStage === 'POLISH_CURVE' ? PIN_DOMINO_REACH - 0.11 : PIN_DOMINO_REACH);

        for (let j = 0; j < sim.pins.length; j++) {
          if (i === j) continue;
          const target = sim.pins[j];
          if (target.state !== 'STANDING') continue;

          const dx = target.x - p.x;
          const dz = target.z - p.z;
          const dist = Math.hypot(dx, dz);
          if (dist < effectiveReach && dist > 0.001) {
            const align = (dx * fx + dz * fz) / dist;
            const minAlign = sim.stoneStage === 'POLISH_SMOOTH' ? -0.10 : 0.22;
            if (dist < PIN_RADIUS * 2.25 || align > minAlign) {
              const nx = dx / dist;
              const nz = dz / dist;
              const transferFactor = sim.stoneStage === 'POLISH_SMOOTH' ? 0.88 : 0.72;
              const nextSpeed = Math.max(3.6, pSpeed * transferFactor);
              target.state = 'TOPPLING';
              target.chainDepth = p.chainDepth + 1;
              target.hitById = p.id;
              target.vx = (nx * 0.72 + fx * 0.28) * nextSpeed;
              target.vz = Math.min(-1.8, (nz * 0.72 + fz * 0.28) * nextSpeed);
              target.tiltAxisX = -target.vz;
              target.tiltAxisZ = target.vx;
              target.tiltSpeed = 5.0 + nextSpeed * 0.2;

              sim.knockedCount++;
              if (target.chainDepth > sim.maxChainDepth) {
                sim.maxChainDepth = target.chainDepth;
              }
              if (cb.onPinHit) cb.onPinHit(target, target.chainDepth, nextSpeed / 10);
            }
          }
        }
      }

      if (p.tiltAngle >= Math.PI * 0.47 && pSpeed < 0.45 && p.fallTimer > 0.42) {
        p.state = 'FALLEN';
      } else if (p.fallTimer > 1.35) {
        p.state = 'FALLEN';
      }
    }

    if ((!st.active && !anyPinMoving) || sim.elapsed > 4.2) {
      for (let i = 0; i < sim.pins.length; i++) {
        if (sim.pins[i].state === 'TOPPLING') sim.pins[i].state = 'FALLEN';
      }
      const standingRemaining = sim.pins.filter((p) => p.state === 'STANDING').length;
      sim.standingRemaining = standingRemaining;
      sim.finished = true;

      if (standingRemaining === 0 && sim.pins.length > 0) {
        sim.terminalState = STATE_STRIKE_CLEAR;
      } else if (sim.knockedCount === 0 && (st.inGutter || standingRemaining === sim.pins.length)) {
        sim.terminalState = STATE_GUTTER_MISS;
      } else {
        sim.terminalState = STATE_PARTIAL_SPARE_READY;
      }
    }

    return sim;
  }

  function predictGuidePoints(params, bumpersList, count) {
    count = count || 18;
    const dummySim = createThrowState(params, [], bumpersList || []);
    const pts = [];
    const stepDt = 0.042;
    for (let i = 0; i < count; i++) {
      stepThrowSimulation(dummySim, stepDt);
      pts.push({
        x: dummySim.stone.x,
        y: Math.max(0.02, dummySim.stone.y),
        z: dummySim.stone.z,
        inGutter: dummySim.stone.inGutter
      });
    }
    return pts;
  }

  function runDeterministicThrow(inputParams, setIndex) {
    const layout = getSetLayout(setIndex || 0);
    const sim = createThrowState(inputParams, layout.pins, layout.bumpers);
    const dt = 1 / 120;
    let guard = 0;
    while (!sim.finished && guard < 900) {
      stepThrowSimulation(sim, dt);
      guard++;
    }
    return {
      input: inputParams,
      stoneStage: sim.stoneStage,
      terminalState: sim.terminalState,
      knockedCount: sim.knockedCount,
      standingRemaining: sim.standingRemaining,
      totalPins: layout.pinCount,
      inGutter: sim.stone.inGutter,
      gutterSide: sim.stone.gutterSide,
      maxChainDepth: sim.maxChainDepth
    };
  }

  global.SPBPhysics = {
    LANE_HALF_WIDTH,
    LAUNCH_Z,
    LANE_END_Z,
    STONE_RADIUS,
    PIN_RADIUS,
    PIN_DOMINO_REACH,
    STATE_STRIKE_CLEAR,
    STATE_PARTIAL_SPARE_READY,
    STATE_GUTTER_MISS,
    getSetLayout,
    classifyStoneStage,
    createThrowState,
    stepThrowSimulation,
    predictGuidePoints,
    runDeterministicThrow
  };
})(window);
