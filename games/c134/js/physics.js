// ============================================================================
// Mechanism Simulation Engine (機構シミュレーション法) & 16-Step Choir Sequencer
// Solves expanding cheek sphere-to-sphere collisions, multi-frog lateral shoving
// (A -> B -> C propagation), 4-stage progression, and mutually exclusive arrival states
// ============================================================================
(function () {
  'use strict';

  const {
    MECHANISM_CONFIG,
    ARRIVAL_STATES,
    PALETTE
  } = window.GameConfig;

  function createMechanismEngine(frogsApi, pond, audio) {
    const frogs = frogsApi.frogs;

    const state = {
      choirStep: 0,
      stepTimer: 0,
      stepDuration: 0.27, // ~111 BPM 8th-note choir pulse
      RUSH_INTERVAL: 0.062,
      currentArrivalState: ARRIVAL_STATES.CHOIR_HARMONY,
      maxChainShoveDepth: 0,
      activeChainEdges: [],
      lastInteractionSummary: {
        inputType: 'NONE',
        arrivalState: ARRIVAL_STATES.CHOIR_HARMONY,
        releasedFrogIds: [],
        chainDepth: 0,
        dragSpanWorldX: 0
      }
    };

    function recordArrivalState(stateId, meta) {
      state.currentArrivalState = stateId;
      state.lastInteractionSummary = {
        inputType: (meta && meta.inputType) || 'INPUT',
        arrivalState: stateId,
        releasedFrogIds: (meta && meta.releasedFrogIds) || [],
        chainDepth: state.maxChainShoveDepth,
        dragSpanWorldX: (meta && meta.dragSpanWorldX) || 0
      };
    }

    // Close a frog's mouth (always succeeds and starts accumulating immediately unless tumbled!)
    function closeFrogMouth(frogId) {
      const f = frogs[frogId];
      if (!f || !f.canCloseMouth || f.status === 'TUMBLED_DIZZY') return false;
      if (f.mouthClosed) return false;

      f.mouthClosed = true;
      f.status = 'CLOSED_STORING';
      f.closedDuration = 0;
      // Immediately deposit 1 starter note on close so even a brief tap guarantees accumulation!
      const stepNote = f.profile.score[state.choirStep % 16] || f.profile.score[0];
      f.storedNotes.push(stepNote);
      f.cheekRadius = Math.min(
        MECHANISM_CONFIG.MAX_CHEEK_RADIUS,
        Math.max(f.cheekRadius, MECHANISM_CONFIG.STAGE_1_RADIUS * f.profile.scale) + MECHANISM_CONFIG.NOTE_PULSE_RADIUS
      );
      updateFrogStageFromRadius(f);
      audio.playMouthToggle(true, f.profile.scale);
      return true;
    }

    // Open a closed frog's mouth to unleash stored notes in rapid-fire scat!
    function openFrogMouth(frogId) {
      const f = frogs[frogId];
      if (!f || f.status === 'TUMBLED_DIZZY' || !f.mouthClosed) return false;

      f.mouthClosed = false;
      audio.playMouthToggle(false, f.profile.scale);

      if (f.storedNotes.length > 0) {
        f.status = 'RUSHING';
        f.stage = 4;
        f.rushTimer = 0;
        f.rushBurstCount = 0;
      } else {
        f.status = 'SINGING';
        f.stage = 0;
      }
      return true;
    }

    // Recover an overloaded belly-up dizzy frog (ONLY valid operation on a tumbled frog!)
    function recoverTumbledFrog(frogId) {
      const f = frogs[frogId];
      if (!f || f.status !== 'TUMBLED_DIZZY') return false;

      f.status = 'SINGING';
      f.stage = 0;
      f.mouthClosed = false;
      f.canCloseMouth = true;
      f.cheekRadius = f.baseCheekRadius;
      f.storedNotes.length = 0;
      f.shoveIntensity = 0;
      f.shovedByFrogId = -1;
      audio.playRecoveryBoing();
      pond.spawnRipple(f.posX, f.posZ, 2.2, PALETTE.lotusGold);
      return true;
    }

    // Un-autocorrected Overload / Constraint-Breach Tumble ("ぷはーっ！" comical cork-pop & belly-up flip)
    function triggerOverloadTumble(f) {
      if (f.status === 'TUMBLED_DIZZY') return;
      f.mouthClosed = false;
      f.canCloseMouth = false; // Next executable action changes: cannot close mouth until uprighted!
      f.status = 'TUMBLED_DIZZY';
      f.stage = 4;

      // Fountain burst of stored notes on uncork
      const burstVisuals = Math.min(14, Math.max(5, f.storedNotes.length));
      for (let k = 0; k < burstVisuals; k++) {
        frogsApi.emitNoteProjectile(f, true, true);
      }
      f.storedNotes.length = 0;
      f.cheekRadius = f.baseCheekRadius;
      pond.spawnRipple(f.posX, f.posZ, 3.6, PALETTE.orbLowAlt);
      audio.playOverloadUncork();

      recordArrivalState(ARRIVAL_STATES.OVERLOAD_TUMBLE, {
        inputType: 'OVERLOAD_HOLD',
        releasedFrogIds: [f.id]
      });
    }

    // Evaluate batch release outcome across 1 or more frogs opened in a tap or drag-sweep gesture
    function evaluateReleaseTransition(releasedFrogIds, dragSpanWorldX) {
      if (!releasedFrogIds || releasedFrogIds.length === 0) return null;

      // Condition Branch: Multi-frog wave release after chain-shoving (>= 2 frogs & chain depth >= 2 or drag span >= 2.2)
      if (releasedFrogIds.length >= 2 && (state.maxChainShoveDepth >= 2 || dragSpanWorldX >= 2.2)) {
        pond.triggerLotusSymphonyBloom(5.2);
        audio.playLotusSymphonyChord();
        for (let i = 0; i < releasedFrogIds.length; i++) {
          const rf = frogs[releasedFrogIds[i]];
          pond.spawnRipple(rf.posX, rf.posZ, 3.2, PALETTE.lotusGold);
        }
        recordArrivalState(ARRIVAL_STATES.ENSEMBLE_WAVE_SYMPHONY, {
          inputType: 'MULTI_SWEEP_RELEASE',
          releasedFrogIds: releasedFrogIds.slice(),
          dragSpanWorldX: dragSpanWorldX
        });
        return ARRIVAL_STATES.ENSEMBLE_WAVE_SYMPHONY;
      }

      // Condition Branch: Solo or non-chained frog rapid-fire scat release
      recordArrivalState(ARRIVAL_STATES.SOLO_SCAT_RELEASE, {
        inputType: 'SOLO_TAP_RELEASE',
        releasedFrogIds: releasedFrogIds.slice(),
        dragSpanWorldX: dragSpanWorldX
      });
      return ARRIVAL_STATES.SOLO_SCAT_RELEASE;
    }

    function updateFrogStageFromRadius(f) {
      const r = f.cheekRadius;
      if (r >= MECHANISM_CONFIG.STAGE_3_RADIUS) {
        f.stage = 3; // 段階3: 隣のカエルを押しのける
      } else if (r >= MECHANISM_CONFIG.STAGE_2_RADIUS) {
        f.stage = 2; // 段階2: からだ超え風船ほっぺ
      } else {
        f.stage = 1; // 段階1: ぷっくりほっぺ
      }
    }

    // Advance 16-step Choir Sequencer
    function stepChoirSequencer(dt) {
      state.stepTimer += dt;
      while (state.stepTimer >= state.stepDuration) {
        state.stepTimer -= state.stepDuration;
        const stepIdx = state.choirStep % 16;
        state.choirStep++;

        for (let i = 0; i < frogs.length; i++) {
          const f = frogs[i];
          if (f.status === 'TUMBLED_DIZZY') continue;

          const midi = f.profile.score[stepIdx];
          if (!midi) continue;

          if (f.mouthClosed) {
            // Mouth is closed: capture unsung note into translucent cheeks!
            f.storedNotes.push(midi);
            f.cheekRadius += MECHANISM_CONFIG.NOTE_PULSE_RADIUS;
            f.singPulse = 0.65;
            updateFrogStageFromRadius(f);

            const fullness = Math.min(1, f.cheekRadius / MECHANISM_CONFIG.MAX_CHEEK_RADIUS);
            audio.playMuffledStore(f.profile, midi, fullness);

            if (f.cheekRadius >= MECHANISM_CONFIG.MAX_CHEEK_RADIUS) {
              triggerOverloadTumble(f);
            }
          } else if (f.status === 'SINGING') {
            // Mouth is open: sing harmony note (with physical vibrato if neighbor's cheek is shoving this frog!)
            f.jawTarget = 0.56;
            f.singPulse = 1.0;
            audio.playChoirNote(f.profile, midi, state.stepDuration * 0.85, f.shoveIntensity);
            frogsApi.emitNoteProjectile(f, false, false);
          }
        }
      }
    }

    // Mechanism Simulation Step: Sphere Inflation + 12-Iteration Position & Radius Constraint Solver
    function stepMechanismSimulation(dt) {
      // 1. Continuous inflation, rush emission, & soft lily-pad stem buoyancy
      for (let i = 0; i < frogs.length; i++) {
        const f = frogs[i];

        if (f.mouthClosed && f.status !== 'TUMBLED_DIZZY') {
          f.closedDuration += dt;
          f.cheekRadius += MECHANISM_CONFIG.CONTINUOUS_INFLATE_SPEED * dt;
          updateFrogStageFromRadius(f);

          if (f.cheekRadius >= MECHANISM_CONFIG.MAX_CHEEK_RADIUS) {
            triggerOverloadTumble(f);
          }
        } else if (f.status === 'RUSHING') {
          f.stage = 4;
          f.rushTimer += dt;
          while (f.rushTimer >= state.RUSH_INTERVAL && f.storedNotes.length > 0) {
            f.rushTimer -= state.RUSH_INTERVAL;
            const note = f.storedNotes.shift();
            audio.playRapidScatNote(f.profile, note, f.rushBurstCount++);
            frogsApi.emitNoteProjectile(f, true, false);
            f.singPulse = 1.0;
          }
          f.cheekRadius = Math.max(
            f.baseCheekRadius,
            f.cheekRadius - MECHANISM_CONFIG.RUSH_DEFLATE_SPEED * dt
          );
          if (f.storedNotes.length === 0 && f.cheekRadius <= f.baseCheekRadius + 0.02) {
            f.cheekRadius = f.baseCheekRadius;
            f.status = 'SINGING';
            f.stage = 0;
          }
        } else {
          f.cheekRadius += (f.baseCheekRadius - f.cheekRadius) * Math.min(1, dt * 9);
        }

        // Gentle lily-pad anchor tether & water drag
        const dxAnchor = f.profile.anchorX - f.posX;
        const dzAnchor = f.profile.anchorZ - f.posZ;
        f.velX += dxAnchor * MECHANISM_CONFIG.STEM_SPRING_K * dt;
        f.velZ += dzAnchor * (MECHANISM_CONFIG.STEM_SPRING_K * 1.5) * dt;

        const damp = Math.pow(1 - MECHANISM_CONFIG.WATER_DRAG, dt * 4.2);
        f.velX *= damp;
        f.velZ *= damp;

        f.posX += f.velX * dt;
        f.posZ += f.velZ * dt;

        // Reset per-step contact accumulators
        f.cheekSquashL *= Math.pow(0.04, dt);
        f.cheekSquashR *= Math.pow(0.04, dt);
        f.shoveIntensity *= Math.pow(0.08, dt);
        if (f.shoveIntensity < 0.01) {
          f.shovedByFrogId = -1;
        }
      }

      // 2. Iterative Position & Radius Constraint Solver (CONSTRAINT_ITERATIONS = 12)
      const directedShoveAdj = [[], [], [], [], []];
      const ITERS = MECHANISM_CONFIG.CONSTRAINT_ITERATIONS;

      for (let iter = 0; iter < ITERS; iter++) {
        // Recompute exact world-space Left Cheek, Right Cheek, and Torso sphere centers
        for (let i = 0; i < frogs.length; i++) {
          const f = frogs[i];
          const sc = f.profile.scale;
          const latOffset = 0.34 * sc + 0.72 * f.cheekRadius;
          f.worldCheekL.set(f.posX - latOffset, 0, f.posZ + 0.08 * sc);
          f.worldCheekR.set(f.posX + latOffset, 0, f.posZ + 0.08 * sc);
        }

        // Solve pairwise colliding sphere constraints across all frogs
        for (let i = 0; i < frogs.length; i++) {
          for (let j = i + 1; j < frogs.length; j++) {
            const fi = frogs[i];
            const fj = frogs[j];

            const sci = fi.profile.scale;
            const scj = fj.profile.scale;

            // Candidate spheres for Frog i and Frog j: [LeftCheek, Torso, RightCheek]
            const spheresI = [
              { x: fi.worldCheekL.x, z: fi.worldCheekL.z, r: Math.max(fi.cheekRadius, 0.36 * sci), side: 'L' },
              { x: fi.posX, z: fi.posZ, r: 0.56 * sci, side: 'C' },
              { x: fi.worldCheekR.x, z: fi.worldCheekR.z, r: Math.max(fi.cheekRadius, 0.36 * sci), side: 'R' }
            ];
            const spheresJ = [
              { x: fj.worldCheekL.x, z: fj.worldCheekL.z, r: Math.max(fj.cheekRadius, 0.36 * scj), side: 'L' },
              { x: fj.posX, z: fj.posZ, r: 0.56 * scj, side: 'C' },
              { x: fj.worldCheekR.x, z: fj.worldCheekR.z, r: Math.max(fj.cheekRadius, 0.36 * scj), side: 'R' }
            ];

            // Find deepest sphere-to-sphere penetration between Frog i and Frog j
            let maxPen = 0;
            let bestNx = 1;
            let bestNz = 0;
            let bestSideI = 'R';
            let bestSideJ = 'L';

            for (let a = 0; a < 3; a++) {
              const sa = spheresI[a];
              for (let b = 0; b < 3; b++) {
                const sb = spheresJ[b];
                const dx = sb.x - sa.x;
                const dz = sb.z - sa.z;
                const distSq = dx * dx + dz * dz;
                const minDist = sa.r + sb.r;
                if (distSq < minDist * minDist) {
                  const dist = Math.sqrt(distSq);
                  const pen = minDist - dist;
                  if (pen > maxPen) {
                    maxPen = pen;
                    if (dist > 1e-5) {
                      bestNx = dx / dist;
                      bestNz = dz / dist;
                    } else {
                      bestNx = fj.posX >= fi.posX ? 1 : -1;
                      bestNz = 0;
                    }
                    bestSideI = sa.side;
                    bestSideJ = sb.side;
                  }
                }
              }
            }

            if (maxPen > 0) {
              // Inverse-mass weighted positional separation (inflated frogs carry accumulated note mass)
              const massI = fi.profile.baseMass + fi.storedNotes.length * 0.42;
              const massJ = fj.profile.baseMass + fj.storedNotes.length * 0.42;
              const invI = 1 / massI;
              const invJ = 1 / massJ;
              const wI = invI / (invI + invJ);
              const wJ = invJ / (invI + invJ);

              const corr = maxPen * MECHANISM_CONFIG.CONSTRAINT_RELAXATION;
              fi.posX -= bestNx * corr * wI;
              fi.posZ -= bestNz * corr * wI * 0.45;
              fj.posX += bestNx * corr * wJ;
              fj.posZ += bestNz * corr * wJ * 0.45;

              // Immediate world-cheek sync for chained solver propagation within the same step!
              const latI = 0.34 * sci + 0.72 * fi.cheekRadius;
              fi.worldCheekL.set(fi.posX - latI, 0, fi.posZ + 0.08 * sci);
              fi.worldCheekR.set(fi.posX + latI, 0, fi.posZ + 0.08 * sci);

              const latJ = 0.34 * scj + 0.72 * fj.cheekRadius;
              fj.worldCheekL.set(fj.posX - latJ, 0, fj.posZ + 0.08 * scj);
              fj.worldCheekR.set(fj.posX + latJ, 0, fj.posZ + 0.08 * scj);

              // Elastic cheek contact-squash & lily-pad tilt
              if (bestSideI === 'R') fi.cheekSquashR = Math.max(fi.cheekSquashR, maxPen * 0.48);
              if (bestSideI === 'L') fi.cheekSquashL = Math.max(fi.cheekSquashL, maxPen * 0.48);
              if (bestSideJ === 'L') fj.cheekSquashL = Math.max(fj.cheekSquashL, maxPen * 0.48);
              if (bestSideJ === 'R') fj.cheekSquashR = Math.max(fj.cheekSquashR, maxPen * 0.48);

              fi.padTiltZ = Math.max(-0.30, Math.min(0.30, fi.padTiltZ + bestNx * maxPen * 0.38));
              fj.padTiltZ = Math.max(-0.30, Math.min(0.30, fj.padTiltZ - bestNx * maxPen * 0.38));

              // Record directional shove propagation (A -> B -> C)
              if (fi.cheekRadius >= fj.cheekRadius - 0.04 || fi.shovedByFrogId !== -1) {
                if (directedShoveAdj[i].indexOf(j) === -1) directedShoveAdj[i].push(j);
                fj.shovedByFrogId = i;
                fj.shoveIntensity = Math.min(1.5, Math.max(fj.shoveIntensity, maxPen * 3.5));
              }
              if (fj.cheekRadius >= fi.cheekRadius - 0.04 || fj.shovedByFrogId !== -1) {
                if (directedShoveAdj[j].indexOf(i) === -1) directedShoveAdj[j].push(i);
                fi.shovedByFrogId = j;
                fi.shoveIntensity = Math.min(1.5, Math.max(fi.shoveIntensity, maxPen * 3.5));
              }
            }
          }
        }

        // Enforce pond outer boundary
        for (let i = 0; i < frogs.length; i++) {
          const f = frogs[i];
          if (f.posX < -MECHANISM_CONFIG.POND_STAGE_BOUND) f.posX = -MECHANISM_CONFIG.POND_STAGE_BOUND;
          if (f.posX > MECHANISM_CONFIG.POND_STAGE_BOUND) f.posX = MECHANISM_CONFIG.POND_STAGE_BOUND;
          if (f.posZ < -2.4) f.posZ = -2.4;
          if (f.posZ > 2.6) f.posZ = 2.6;
        }
      }

      // Compute longest multi-frog shove propagation chain depth (e.g. Frog A -> Frog B -> Frog C = depth 2)
      let longestChain = 0;
      const edges = [];
      for (let start = 0; start < frogs.length; start++) {
        if (frogs[start].cheekRadius < MECHANISM_CONFIG.STAGE_2_RADIUS) continue;
        // DFS along directedShoveAdj without cycles
        const stack = [{ node: start, depth: 0, visited: 1 << start }];
        while (stack.length > 0) {
          const cur = stack.pop();
          if (cur.depth > longestChain) longestChain = cur.depth;
          const neighbors = directedShoveAdj[cur.node];
          for (let k = 0; k < neighbors.length; k++) {
            const nxt = neighbors[k];
            if ((cur.visited & (1 << nxt)) === 0) {
              edges.push(cur.node + '->' + nxt);
              stack.push({ node: nxt, depth: cur.depth + 1, visited: cur.visited | (1 << nxt) });
            }
          }
        }
      }
      if (longestChain > 0) {
        state.maxChainShoveDepth = Math.max(state.maxChainShoveDepth, longestChain);
        state.activeChainEdges = edges;
      } else {
        // Decay remembered chain depth only when all frogs return to normal singing
        let anyActive = false;
        for (let i = 0; i < frogs.length; i++) {
          if (frogs[i].mouthClosed || frogs[i].status === 'RUSHING') {
            anyActive = true;
            break;
          }
        }
        if (!anyActive) {
          state.maxChainShoveDepth = 0;
          state.activeChainEdges = [];
        }
      }

      // Lateral stability check: if a frog is shoved past MAX_LATERAL_SLIDE, it tips belly-up!
      for (let i = 0; i < frogs.length; i++) {
        const f = frogs[i];
        if (f.status !== 'TUMBLED_DIZZY' && Math.abs(f.posX - f.profile.anchorX) > MECHANISM_CONFIG.MAX_LATERAL_SLIDE) {
          triggerOverloadTumble(f);
        }
      }
    }

    function resetAllFrogs() {
      for (let i = 0; i < frogs.length; i++) {
        const f = frogs[i];
        f.posX = f.profile.anchorX;
        f.posZ = f.profile.anchorZ;
        f.velX = 0;
        f.velZ = 0;
        f.cheekRadius = f.baseCheekRadius;
        f.cheekSquashL = 0;
        f.cheekSquashR = 0;
        f.status = 'SINGING';
        f.stage = 0;
        f.mouthClosed = false;
        f.canCloseMouth = true;
        f.storedNotes.length = 0;
        f.closedDuration = 0;
        f.rushTimer = 0;
        f.rushBurstCount = 0;
        f.shoveIntensity = 0;
        f.shovedByFrogId = -1;
        f.flipAngle = 0;
        f.flipTarget = 0;
      }
      pond.lotusBloomGroup.visible = false;
      state.maxChainShoveDepth = 0;
      state.activeChainEdges = [];
      recordArrivalState(ARRIVAL_STATES.CHOIR_HARMONY, { inputType: 'RESET' });
    }

    function update(dt) {
      const clampedDt = Math.min(0.05, Math.max(0.0001, dt));
      stepChoirSequencer(clampedDt);
      stepMechanismSimulation(clampedDt);
    }

    return {
      state: state,
      closeFrogMouth: closeFrogMouth,
      openFrogMouth: openFrogMouth,
      recoverTumbledFrog: recoverTumbledFrog,
      triggerOverloadTumble: triggerOverloadTumble,
      evaluateReleaseTransition: evaluateReleaseTransition,
      recordArrivalState: recordArrivalState,
      resetAllFrogs: resetAllFrogs,
      update: update
    };
  }

  window.MechanismPhysics = {
    createMechanismEngine: createMechanismEngine
  };
})();
