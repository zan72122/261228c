(function (global) {
  'use strict';

  const Utils = global.GameUtils;

  // Explicit Numerical Constants (matching core design specification)
  const GAME_CONSTANTS = Object.freeze({
    STAGE_COUNT: 3,                 // 段階1:改札を通る / 段階2:席まで荷物を運ぶ / 段階3:発車前に窓際へ落ち着く
    ACCUMULATION_TYPE_COUNT: 2,     // 蓄積1:車内に置けた荷物 / 蓄積2:頭上の機嫌オーラ(ハート・雲)
    ENDING_BRANCH_COUNT: 3,         // 結末分岐3種 (窓際大満足 / 手前ぎゅうぎゅう相席 / 過負荷通路座り込み破綻)
    TICKET_GATE_COUNT: 3,           // 自動改札3レーン (幅広1 + 通常2)
    LUGGAGE_TOTAL_COUNT: 6,         // 荷物全6個 (バナナ・トランク・風呂敷・駅弁・クッション・竹筒)
    DROP_SLOT_COUNT: 13,            // 車内配置スロット13箇所 (網棚4・足元2・テーブル2・座席3・通路2)
    BOARDING_HOIST_STEPS: 2,        // 乗車ドアでの荷物押し込み回数
    SETTLE_CARE_STEPS: 3,           // 着席後の発車前落ち着き世話回数
    AISLE_OVERLOAD_THRESHOLD: 3,    // 通路床への荷物過負荷崩落閾値 (3個以上で通路閉塞破綻)
    TIDY_BLISS_MIN_COUNT: 4         // 窓際すっきり大満足に必要な整頓荷物数 (4個以上)
  });

  function createGameplayController(deps) {
    const THREE = global.THREE;
    const { world, gorilla, mats, audio, onHudUpdate } = deps;

    const state = {
      stage: 1,                     // 1 | 2 | 3
      gatePassed: false,
      wedgedGateId: null,
      gateLuggageTucked: false,
      boardingHoists: 0,
      placedLuggageCount: 0,
      tidyLuggageCount: 0,
      seatLuggageCount: 0,
      aisleLuggageCount: 0,
      earlyCrowdBumpLogged: false,
      smoothAisleWalkLogged: false,
      overloadCollapsed: false,
      passableMaxX: 5.85,
      chosenSeatId: null,
      settleSteps: 0,
      heartCount: 0,
      cloudCount: 0,
      terminalId: null,             // null | 'TERMINAL_WINDOW_BLISS' | 'TERMINAL_AISLE_COZY' | 'TERMINAL_OVERLOAD_AISLE_STUCK'
      goalAchieved: null,           // null | true | false
      doorClosed: false,
      trainSpeed: 0,
      targetTrainSpeed: 0,
      allowedActions: [],
      luggagePlacementHistory: []   // records 'TIDY' | 'SEAT' | 'AISLE' per bag for pictorial HUD pips
    };

    const gorillaPos = new THREE.Vector3(-7.85, 0.0, -0.15);
    const gorillaTargetPos = new THREE.Vector3(-7.85, 0.0, -0.15);
    let gorillaFacingYaw = Math.PI * 0.5; // +X
    let bagWobbleTimer = 0;

    // Flight arcs for newly placed luggage
    const activeFlights = [];

    function syncAllowedActions() {
      if (state.terminalId === 'TERMINAL_WINDOW_BLISS') {
        state.allowedActions = ['TAP_WINDOW_SHADE', 'TAP_BANANA_TREAT', 'TAP_GORILLA_DRUM', 'ORBIT_CAMERA', 'RESET_GAME'];
      } else if (state.terminalId === 'TERMINAL_AISLE_COZY') {
        state.allowedActions = ['TAP_WOBBLE_BAGS', 'TAP_GORILLA_WAVE', 'ORBIT_CAMERA', 'RESET_GAME'];
      } else if (state.terminalId === 'TERMINAL_OVERLOAD_AISLE_STUCK') {
        state.allowedActions = ['TAP_GORILLA_SHRUG', 'ORBIT_CAMERA', 'RESET_GAME'];
      } else if (state.stage === 1) {
        state.allowedActions = ['DRAG_GORILLA_GATE', 'TAP_UNJAM_OR_HOIST', 'ORBIT_CAMERA', 'RESET_GAME'];
      } else if (state.stage === 2) {
        state.allowedActions = ['TAP_DROP_SLOT', 'DRAG_GORILLA_AISLE', 'ORBIT_CAMERA', 'RESET_GAME'];
      } else {
        state.allowedActions = ['DRAG_OR_TAP_SEAT', 'TAP_SETTLE_CARE', 'ORBIT_CAMERA', 'RESET_GAME'];
      }
    }

    function addHeart(count) {
      const n = count || 1;
      for (let i = 0; i < n; i++) {
        state.heartCount = gorilla.addHeartAura();
      }
      audio.playHeart();
    }

    function addCloud(count) {
      const n = count || 1;
      for (let i = 0; i < n; i++) {
        state.cloudCount = gorilla.addCloudAura();
      }
      audio.playCloud();
    }

    function resetGame() {
      state.stage = 1;
      state.gatePassed = false;
      state.wedgedGateId = null;
      state.gateLuggageTucked = false;
      state.boardingHoists = 0;
      state.placedLuggageCount = 0;
      state.tidyLuggageCount = 0;
      state.seatLuggageCount = 0;
      state.aisleLuggageCount = 0;
      state.earlyCrowdBumpLogged = false;
      state.smoothAisleWalkLogged = false;
      state.overloadCollapsed = false;
      state.passableMaxX = 5.85;
      state.chosenSeatId = null;
      state.settleSteps = 0;
      state.heartCount = 0;
      state.cloudCount = 0;
      state.terminalId = null;
      state.goalAchieved = null;
      state.doorClosed = false;
      state.trainSpeed = 0;
      state.targetTrainSpeed = 0;
      state.luggagePlacementHistory = [];
      activeFlights.length = 0;
      bagWobbleTimer = 0;

      gorilla.clearAuras();
      gorilla.animState.posture = 'STANDING';
      gorilla.animState.drumTimer = 0;
      gorilla.animState.munchTimer = 0;
      gorilla.animState.shrugTimer = 0;

      gorillaPos.set(-7.85, 0.0, -0.15);
      gorillaTargetPos.copy(gorillaPos);
      gorillaFacingYaw = Math.PI * 0.5;
      gorilla.root.position.copy(gorillaPos);
      gorilla.root.rotation.y = gorillaFacingYaw;

      world.trolleyGroup.visible = true;
      world.trolleyGroup.position.set(-8.15, 0, -0.78);
      world.slidingDoorMesh.position.z = -1.55; // Open

      // Reset gates
      for (let i = 0; i < world.ticketGates.length; i++) {
        const g = world.ticketGates[i];
        g.state = g.isWide ? 'OPEN_READY' : 'CLOSED_AUTO';
        for (let f of g.flaps) {
          f.pivot.rotation.y = g.isWide ? f.side * 1.25 : 0;
        }
        if (g.beacon) g.beacon.visible = true;
      }

      // Reset window shades
      for (let sh of world.windowShades) {
        sh.userData.pulledDown = false;
        sh.scale.y = 0.14;
        sh.position.y = 1.74;
      }

      // Reset seats
      for (let k in world.seats) {
        const s = world.seats[k];
        s.occupiedByLuggage = false;
        s.backrestPivot.rotation.z = 0.14;
        if (s.inviteRing) s.inviteRing.visible = false;
      }

      // Reset drop slots
      for (let sl of world.dropSlots) {
        sl.items = [];
        sl.ring.visible = false;
      }

      // Reset 6 luggage items
      for (let i = 0; i < world.luggageItems.length; i++) {
        const item = world.luggageItems[i];
        item.placedSlotId = null;
        item.collapsed = false;
        item.mesh.rotation.set(0, 0, 0);
        item.contactShadow.visible = true;
      }

      audio.setCruiseHum(0);
      syncAllowedActions();
      positionCarriedLuggage(0);
      notifyHud();
    }

    function notifyHud() {
      if (typeof onHudUpdate === 'function') {
        onHudUpdate(Object.assign({}, state));
      }
    }

    function positionCarriedLuggage(time) {
      // Unplaced bags follow the gorilla & trolley visually!
      const trolleyOffsets = [
        [-0.18, 0.20, -0.10],
        [+0.16, 0.20, +0.08],
        [0.0,   0.46, -0.02]
      ];
      const carriedOffsets = [
        [0.36, 0.68, +0.24],
        [0.36, 0.68, -0.24],
        [-0.28, 0.92, 0.0]
      ];

      let unplacedIdx = 0;
      for (let i = 0; i < world.luggageItems.length; i++) {
        const item = world.luggageItems[i];
        if (item.placedSlotId !== null) continue;

        const isActiveNext = (state.stage === 2 && i === state.placedLuggageCount);
        if (state.stage === 1 && !state.gatePassed && unplacedIdx >= 3) {
          // On platform trolley right behind gorilla
          const off = trolleyOffsets[unplacedIdx - 3];
          world.trolleyGroup.position.set(gorillaPos.x - 0.68, gorillaPos.y, gorillaPos.z - 0.55);
          item.mesh.position.set(
            world.trolleyGroup.position.x + off[0],
            world.trolleyGroup.position.y + off[1],
            world.trolleyGroup.position.z + off[2]
          );
          item.contactShadow.visible = false;
        } else if (isActiveNext) {
          // Highlighted active bag held prominently above/in front of gorilla for placement!
          const bob = Math.sin(time * 5.0) * 0.05;
          item.mesh.position.set(
            gorillaPos.x + 0.42,
            gorillaPos.y + 0.98 + bob,
            gorillaPos.z
          );
          item.mesh.rotation.y = time * 1.4;
          item.contactShadow.position.set(item.mesh.position.x, gorillaPos.y + 0.006, item.mesh.position.z);
          item.contactShadow.visible = true;
        } else {
          // Stacked on gorilla's arms/back
          const cOff = carriedOffsets[unplacedIdx % carriedOffsets.length];
          const stackTier = Math.floor(unplacedIdx / 3) * 0.24;
          const tuckLift = state.gateLuggageTucked ? 0.36 : 0;
          item.mesh.position.set(
            gorillaPos.x + cOff[0] * (state.gateLuggageTucked ? 0.5 : 1.0),
            gorillaPos.y + cOff[1] + stackTier + tuckLift,
            gorillaPos.z + cOff[2] * (state.gateLuggageTucked ? 0.4 : 1.0)
          );
          item.mesh.rotation.set(0, 0, 0);
          item.contactShadow.visible = false;
        }
        unplacedIdx++;
      }
      if (state.stage >= 2) {
        world.trolleyGroup.visible = false;
      }
    }

    // =========================================================================
    // STAGE 1: TICKET GATE WIDTH EVALUATION & BOARDING DOOR PROPAGATION
    // =========================================================================
    function findNearestGateLane(z) {
      let best = world.ticketGates[0];
      let bestDist = Infinity;
      for (let i = 0; i < world.ticketGates.length; i++) {
        const d = Math.abs(z - world.ticketGates[i].zCenter);
        if (d < bestDist) {
          bestDist = d;
          best = world.ticketGates[i];
        }
      }
      return best;
    }

    function applyStage1DragOrStep(inputX, inputZ) {
      if (state.stage !== 1 || state.terminalId) return state;

      const clampedZ = Utils.clamp(inputZ, -1.75, 1.25);

      if (!state.gatePassed) {
        // Approaching or attempting to cross Ticket Gate line at x = -5.45
        if (state.wedgedGateId) {
          const wedgedLane = world.ticketGates.find((l) => l.id === state.wedgedGateId);
          // Dragging sideways out of the narrow lane toward the wide lane pops him free!
          if (wedgedLane && Math.abs(clampedZ - wedgedLane.zCenter) > 0.48) {
            state.wedgedGateId = null;
            gorilla.animState.posture = 'STANDING';
            gorillaTargetPos.set(-6.15, 0.0, clampedZ);
            audio.playPopRelease();
            return state;
          }
        }

        if (inputX >= -5.85) {
          const lane = findNearestGateLane(clampedZ);
          const effectiveWidth = state.gateLuggageTucked
            ? gorilla.effectiveShoulderWidth * 0.56
            : gorilla.effectiveShoulderWidth;

          // Direct evaluation of input lane coordinate vs Gorilla bred shoulder width!
          if (lane.width >= effectiveWidth) {
            // Smooth passage through wide gate (or after luggage overhead tuck)!
            state.gatePassed = true;
            state.wedgedGateId = null;
            gorilla.animState.posture = 'STANDING';
            lane.state = 'PASSED_CLEAN';
            for (let f of lane.flaps) {
              f.pivot.rotation.y = f.side * 1.30;
            }
            for (let g of world.ticketGates) {
              if (g.beacon) g.beacon.visible = false;
            }
            gorillaTargetPos.set(Utils.clamp(inputX, -4.45, -2.35), 0.0, -0.28);
            audio.playGateChime(true);
            if (lane.isWide) {
              addHeart(1);
            }
            notifyHud();
          } else {
            // Propagation Chain 1: Narrow gate wedges Gorilla -> Gate Flaps jam -> Cloud spawns!
            if (state.wedgedGateId !== lane.id) {
              state.wedgedGateId = lane.id;
              gorilla.animState.posture = 'WEDGED';
              lane.state = 'JAMMED_NARROW';
              for (let f of lane.flaps) {
                f.pivot.rotation.y = -f.side * 0.28;
              }
              gorillaTargetPos.set(-5.52, 0.0, lane.zCenter);
              audio.playSquish();
              audio.playGateChime(false);
              addCloud(1);
              notifyHud();
            }
          }
        } else {
          gorillaTargetPos.set(Utils.clamp(inputX, -8.4, -5.90), 0.0, clampedZ);
        }
      } else {
        // Gate passed -> moving across platform (-4.5 .. -2.1) into Shinkansen doorway (-2.05)
        const targetZ = Utils.clamp(clampedZ, -0.85, 0.42);
        if (inputX >= -2.10 && state.boardingHoists < GAME_CONSTANTS.BOARDING_HOIST_STEPS) {
          // Bulky 6-bag doorway squeeze: dragging directly nudges 1 hoist step at a time
          performBoardingHoistStep();
        } else {
          gorillaTargetPos.set(Utils.clamp(inputX, -4.6, -2.15), 0.04, targetZ);
        }
      }
      return state;
    }

    function unjamGateOrHoistByTap() {
      if (state.stage !== 1 || state.terminalId) return state;

      if (!state.gatePassed) {
        if (state.wedgedGateId) {
          // Entity B -> Entity C propagation: Tucking held luggage slims effective width -> releases gate -> advances onto platform!
          const lane = world.ticketGates.find((l) => l.id === state.wedgedGateId);
          state.gateLuggageTucked = true;
          state.wedgedGateId = null;
          state.gatePassed = true;
          gorilla.animState.posture = 'STANDING';
          if (lane) {
            lane.state = 'UNJAMMED_OPEN';
            for (let f of lane.flaps) {
              f.pivot.rotation.y = f.side * 1.25;
            }
          }
          for (let g of world.ticketGates) {
            if (g.beacon) g.beacon.visible = false;
          }
          gorillaTargetPos.set(-3.65, 0.0, -0.28);
          audio.playPopRelease();
          notifyHud();
        } else {
          // Tapping ahead before gate always steps him forward toward the wide gate!
          const nextX = gorillaTargetPos.x + 1.15;
          const nextZ = Utils.lerp(gorillaTargetPos.z, -1.25, 0.55);
          applyStage1DragOrStep(nextX, nextZ);
        }
      } else {
        performBoardingHoistStep();
      }
      return state;
    }

    function performBoardingHoistStep() {
      if (state.stage !== 1 || !state.gatePassed) return state;
      state.boardingHoists++;
      audio.playPopRelease();
      if (state.boardingHoists < GAME_CONSTANTS.BOARDING_HOIST_STEPS) {
        gorillaTargetPos.set(-1.95, 0.10, -0.20);
      } else {
        // Enters Cabin -> Stage 2!
        enterStage2Cabin();
      }
      notifyHud();
      return state;
    }

    function enterStage2Cabin() {
      state.stage = 2;
      state.gateLuggageTucked = false;
      gorilla.animState.posture = 'STANDING';
      gorillaTargetPos.set(-0.55, 0.16, +0.10);
      world.trolleyGroup.visible = false;
      updateDropSlotIndicators();
      syncAllowedActions();
      addHeart(1);
      notifyHud();
    }

    // =========================================================================
    // STAGE 2: CABIN LUGGAGE PLACEMENT & CROSS-ENTITY CLEARANCE PROPAGATION
    // =========================================================================
    function updateDropSlotIndicators() {
      const showSlots = (state.stage === 2 && !state.terminalId && state.placedLuggageCount < GAME_CONSTANTS.LUGGAGE_TOTAL_COUNT);
      for (let sl of world.dropSlots) {
        sl.ring.visible = showSlots && (sl.items.length < sl.maxStable + 1);
      }
    }

    function evaluateCabinPropagation() {
      // Step 2 of Propagation Chain 2: Re-evaluate every Seat's occupancy & Aisle physical clearance from placed luggage!
      for (let k in world.seats) {
        world.seats[k].occupiedByLuggage = false;
      }
      let aisle1Load = 0;
      let aisle2Load = 0;
      for (let sl of world.dropSlots) {
        if (sl.zone === 'SEAT' && sl.seatRef && sl.items.length > 0) {
          world.seats[sl.seatRef].occupiedByLuggage = true;
        }
        if (sl.id === 'AISLE_1') aisle1Load = sl.items.length;
        if (sl.id === 'AISLE_2') aisle2Load = sl.items.length;
      }

      // Compute passableMaxX along cabin aisle
      let maxReachX = 5.85;
      if (aisle1Load >= 2) {
        maxReachX = Math.min(maxReachX, 1.65);
      } else if (aisle2Load >= 2) {
        maxReachX = Math.min(maxReachX, 3.50);
      }
      state.passableMaxX = maxReachX;

      // Overload Condition A: >= 3 bags dropped on the narrow cabin aisle floor!
      const aisleOverloaded = (state.aisleLuggageCount >= GAME_CONSTANTS.AISLE_OVERLOAD_THRESHOLD);

      // Overload Condition B: All 6 bags placed, and EVERY reachable playable seat (seat.x <= passableMaxX + 0.4) is buried under luggage!
      const playableSeats = Object.values(world.seats).filter((s) => s.playable);
      const reachableFreeSeats = playableSeats.filter((s) => !s.occupiedByLuggage && s.x <= state.passableMaxX + 0.45);
      const allSeatsBuried = (state.placedLuggageCount >= GAME_CONSTANTS.LUGGAGE_TOTAL_COUNT && reachableFreeSeats.length === 0);

      if ((aisleOverloaded || allSeatsBuried) && !state.overloadCollapsed) {
        triggerUnAutocorrectedOverloadBreakdown();
        return;
      }

      // Normal advancement to Stage 3 once all 6 bags are placed and >= 1 reachable seat is free
      if (state.placedLuggageCount >= GAME_CONSTANTS.LUGGAGE_TOTAL_COUNT && !state.overloadCollapsed && state.stage === 2) {
        state.stage = 3;
        updateDropSlotIndicators();
        for (let s of reachableFreeSeats) {
          if (s.inviteRing) s.inviteRing.visible = true;
        }
        syncAllowedActions();
        notifyHud();
      }
    }

    // Terminal State 3 (Non-Goal / Un-autocorrected Overload & Constraint Violation Breakdown)
    function triggerUnAutocorrectedOverloadBreakdown() {
      state.overloadCollapsed = true;
      state.terminalId = 'TERMINAL_OVERLOAD_AISLE_STUCK';
      state.goalAchieved = false;
      state.doorClosed = false;
      state.targetTrainSpeed = 0;
      state.trainSpeed = 0;
      updateDropSlotIndicators();

      for (let k in world.seats) {
        if (world.seats[k].inviteRing) world.seats[k].inviteRing.visible = false;
      }

      // Physically scatter/topple aisle & overflowing bags on the carpet WITHOUT auto-clearing them!
      activeFlights.length = 0;
      let scatterIdx = 0;
      for (let sl of world.dropSlots) {
        if (sl.zone === 'AISLE' || sl.zone === 'SEAT') {
          for (let item of sl.items) {
            item.collapsed = true;
            const ang = scatterIdx * 1.35 + 0.4;
            item.mesh.position.set(
              sl.x + Math.cos(ang) * 0.28,
              0.20,
              Utils.clamp(sl.z + Math.sin(ang) * 0.26, -0.75, 0.45)
            );
            item.mesh.rotation.set(0.45 * Math.sin(ang), ang, 0.55 * Math.cos(ang));
            item.contactShadow.position.set(item.mesh.position.x, 0.165, item.mesh.position.z);
            item.contactShadow.visible = true;
            scatterIdx++;
          }
        }
      }

      // Gorilla plops cross-legged right onto the deck/aisle floor amidst the bags
      const plopX = Utils.clamp(gorillaTargetPos.x, 0.35, Math.max(0.65, state.passableMaxX - 0.35));
      gorillaTargetPos.set(plopX, 0.16, +0.12);
      gorillaPos.copy(gorillaTargetPos);
      gorilla.root.position.copy(gorillaPos);
      gorillaFacingYaw = 0.25; // Facing slightly toward cutaway camera sheepishly
      gorilla.animState.posture = 'FLOOR_PLOP';

      audio.playOverloadCollapse();
      addCloud(3);
      syncAllowedActions();
      notifyHud();
    }

    function applyStage2AisleDrag(inputX, inputZ) {
      if (state.stage !== 2 || state.terminalId) return state;

      const unplaced = GAME_CONSTANTS.LUGGAGE_TOTAL_COUNT - state.placedLuggageCount;
      const desiredX = Utils.clamp(inputX, -0.65, state.passableMaxX);
      const desiredZ = Utils.clamp(inputZ, -0.15, +0.32);

      // Care-Order Consequence: Dragging deep down the narrow aisle BEFORE putting away bulky bags bumps passenger rows!
      if (desiredX > 2.45 && unplaced >= 5 && !state.earlyCrowdBumpLogged) {
        state.earlyCrowdBumpLogged = true;
        audio.playSquish();
        addCloud(1);
      } else if (desiredX > 3.6 && unplaced <= 3 && state.aisleLuggageCount === 0 && !state.smoothAisleWalkLogged) {
        state.smoothAisleWalkLogged = true;
        addHeart(1);
      }

      gorillaTargetPos.set(desiredX, 0.16, desiredZ);
      notifyHud();
      return state;
    }

    function placeNextLuggageAtSlot(slotId) {
      if (state.stage !== 2 || state.terminalId) return state;
      if (state.placedLuggageCount >= GAME_CONSTANTS.LUGGAGE_TOTAL_COUNT) return state;

      const slot = world.dropSlots.find((s) => s.id === slotId);
      if (!slot) return state;

      const item = world.luggageItems[state.placedLuggageCount];
      item.placedSlotId = slot.id;
      const stackIdx = slot.items.length;
      slot.items.push(item);
      state.placedLuggageCount++;

      const destPos = new THREE.Vector3(
        slot.x + (stackIdx % 2 === 1 ? 0.12 : 0),
        slot.y + stackIdx * (item.height * 0.82),
        slot.z + (stackIdx >= 2 ? 0.08 : 0)
      );

      activeFlights.push({
        item,
        start: item.mesh.position.clone(),
        end: destPos,
        t: 0,
        floorY: slot.y
      });

      if (slot.tidy) {
        state.tidyLuggageCount++;
        state.luggagePlacementHistory.push('TIDY');
        audio.playPlaceLuggage(true);
        addHeart(1);
      } else if (slot.zone === 'SEAT') {
        state.seatLuggageCount++;
        state.luggagePlacementHistory.push('SEAT');
        audio.playPlaceLuggage(false);
      } else {
        state.aisleLuggageCount++;
        state.luggagePlacementHistory.push('AISLE');
        audio.playPlaceLuggage(false);
        addCloud(1);
      }

      // Evaluate cross-entity propagation before stepping forward
      evaluateCabinPropagation();

      // Every placed bag nudges the lighter gorilla a step deeper into the cabin (up to passableMaxX)
      if (!state.terminalId) {
        const nextStepX = Utils.clamp(Math.max(gorillaTargetPos.x + 0.68, slot.x - 0.35), -0.4, state.passableMaxX);
        gorillaTargetPos.set(nextStepX, 0.16, +0.10);
        updateDropSlotIndicators();
      }

      notifyHud();
      return state;
    }

    // =========================================================================
    // STAGE 3: SEAT SELECTION, 3 SETTLING CARE STEPS & DEPARTURE BRANCHING
    // =========================================================================
    function selectSeat(seatId) {
      if (state.stage !== 3 || state.terminalId || state.chosenSeatId) return state;
      const seat = world.seats[seatId];
      if (!seat || !seat.playable || seat.occupiedByLuggage) return state;
      if (seat.x > state.passableMaxX + 0.45) return state;

      state.chosenSeatId = seat.id;
      state.settleSteps = 0;

      for (let k in world.seats) {
        if (world.seats[k].inviteRing) world.seats[k].inviteRing.visible = false;
      }

      gorillaTargetPos.set(seat.x + 0.06, 0.18, seat.z);
      gorillaPos.copy(gorillaTargetPos);
      gorillaFacingYaw = Math.PI * 0.5; // Facing forward (+X direction of Shinkansen nose!)
      if (seat.id === '3W' && state.tidyLuggageCount >= GAME_CONSTANTS.TIDY_BLISS_MIN_COUNT) {
        gorilla.animState.posture = 'SEATED_RELAXED';
        addHeart(1);
      } else {
        gorilla.animState.posture = 'SEATED_TIGHT';
      }
      audio.playPopRelease();
      notifyHud();
      return state;
    }

    function applyStage3DragOrTapCoords(worldX, worldZ) {
      if (state.stage !== 3 || state.terminalId) return state;
      if (!state.chosenSeatId) {
        // Pick closest reachable free playable seat near (worldX, worldZ)
        let bestSeat = null;
        let bestDist = Infinity;
        for (let k in world.seats) {
          const s = world.seats[k];
          if (!s.playable || s.occupiedByLuggage || s.x > state.passableMaxX + 0.45) continue;
          const dist = Math.hypot(worldX - s.x, worldZ - s.z);
          if (dist < bestDist) {
            bestDist = dist;
            bestSeat = s;
          }
        }
        if (bestSeat && bestDist < 1.35) {
          return selectSeat(bestSeat.id);
        }
        gorillaTargetPos.set(Utils.clamp(worldX, 0.2, state.passableMaxX), 0.16, Utils.clamp(worldZ, -0.5, 0.25));
        return state;
      } else {
        return performSettleCareTap();
      }
    }

    function performSettleCareTap() {
      if (state.stage !== 3 || !state.chosenSeatId || state.terminalId) return state;

      state.settleSteps++;
      const seat = world.seats[state.chosenSeatId];

      if (state.settleSteps === 1) {
        // Care 1: Recline backrest & tuck feet
        if (seat) seat.backrestPivot.rotation.z = 0.26;
        audio.playPopRelease();
      } else if (state.settleSteps === 2) {
        // Care 2: Happy banana snack munch
        gorilla.animState.munchTimer = 1.3;
        addHeart(1);
      } else if (state.settleSteps >= GAME_CONSTANTS.SETTLE_CARE_STEPS) {
        // Care 3: Settle by window -> Trigger Terminal Departure Branch!
        finalizeDepartureBranch();
      }
      notifyHud();
      return state;
    }

    function finalizeDepartureBranch() {
      state.doorClosed = true;
      state.goalAchieved = true;

      // Branch evaluation driven strictly by user's luggage placement locations, care order, and chosen seat!
      const isWindowBliss = (
        state.chosenSeatId === '3W' &&
        state.tidyLuggageCount >= GAME_CONSTANTS.TIDY_BLISS_MIN_COUNT &&
        state.aisleLuggageCount <= 1 &&
        !state.overloadCollapsed
      );

      if (isWindowBliss) {
        state.terminalId = 'TERMINAL_WINDOW_BLISS';
        gorilla.animState.posture = 'SEATED_RELAXED';
        gorilla.animState.drumTimer = 1.4;
        state.targetTrainSpeed = 22.0;
        addHeart(2);
        audio.playChestDrum();
      } else {
        state.terminalId = 'TERMINAL_AISLE_COZY';
        gorilla.animState.posture = 'SEATED_TIGHT';
        state.targetTrainSpeed = 13.5;
        bagWobbleTimer = 1.6;
      }

      audio.playDepartureMelody();
      syncAllowedActions();
      notifyHud();
    }

    // Post-terminal interactive actions (differing strictly per terminal state!)
    function triggerTerminalInteraction(actionKind, windowIndex) {
      if (!state.terminalId) return false;

      if (state.terminalId === 'TERMINAL_WINDOW_BLISS') {
        if (actionKind === 'WINDOW') {
          const idx = windowIndex !== undefined ? windowIndex : 3;
          const sh = world.windowShades[idx] || world.windowShades[3];
          sh.userData.pulledDown = !sh.userData.pulledDown;
          audio.playPopRelease();
          return true;
        }
        gorilla.animState.drumTimer = 1.1;
        gorilla.animState.munchTimer = 0.9;
        audio.playChestDrum();
        addHeart(1);
        notifyHud();
        return true;
      }

      if (state.terminalId === 'TERMINAL_AISLE_COZY') {
        bagWobbleTimer = 1.4;
        gorilla.animState.drumTimer = 0.7;
        audio.playPlaceLuggage(true);
        return true;
      }

      if (state.terminalId === 'TERMINAL_OVERLOAD_AISLE_STUCK') {
        // Cruise actions are disabled; gorilla does a comical sheepish shrug amidst tumbled bags
        gorilla.animState.shrugTimer = 1.1;
        audio.playSquish();
        return true;
      }

      return false;
    }

    // =========================================================================
    // FRAME UPDATE
    // =========================================================================
    let stepSoundAccum = 0;
    function update(dt, time) {
      // Move gorilla smoothly toward target
      const dx = gorillaTargetPos.x - gorillaPos.x;
      const dy = gorillaTargetPos.y - gorillaPos.y;
      const dz = gorillaTargetPos.z - gorillaPos.z;
      const dist = Math.hypot(dx, dz);
      const speed = dist > 0.015 ? Math.min(4.2, dist * 7.5) : 0;

      if (dist > 0.005 && !state.chosenSeatId && state.terminalId !== 'TERMINAL_OVERLOAD_AISLE_STUCK') {
        const step = Math.min(1, dt * 8.5);
        gorillaPos.x += dx * step;
        gorillaPos.y += dy * step;
        gorillaPos.z += dz * step;
        if (dist > 0.04) {
          gorillaFacingYaw = Math.atan2(dx, dz);
        }
        stepSoundAccum += dist * step;
        if (stepSoundAccum > 0.55) {
          stepSoundAccum = 0;
          audio.playStep(Math.sin(time * 4));
        }
      } else {
        gorillaPos.lerp(gorillaTargetPos, Math.min(1, dt * 10));
      }

      gorilla.root.position.copy(gorillaPos);
      // Smooth yaw interpolation
      let yawDiff = gorillaFacingYaw - gorilla.root.rotation.y;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      gorilla.root.rotation.y += yawDiff * Math.min(1, dt * 10);

      const moodBalance = state.heartCount - state.cloudCount;
      gorilla.updateAnimation(dt, time, speed, moodBalance);

      // Update unplaced carried bags
      positionCarriedLuggage(time);

      // Update parabolic bag placement flights
      for (let i = activeFlights.length - 1; i >= 0; i--) {
        const fl = activeFlights[i];
        fl.t = Math.min(1, fl.t + dt * 3.4);
        const u = fl.t;
        fl.item.mesh.position.lerpVectors(fl.start, fl.end, u);
        fl.item.mesh.position.y += Math.sin(u * Math.PI) * 0.55;
        fl.item.mesh.rotation.y = (1 - u) * 2.2;
        fl.item.contactShadow.position.set(fl.item.mesh.position.x, fl.floorY + 0.005, fl.item.mesh.position.z);
        fl.item.contactShadow.visible = true;
        if (fl.t >= 1) {
          fl.item.mesh.rotation.set(0, 0, 0);
          activeFlights.splice(i, 1);
        }
      }

      // Wobble placed bags in cozy aisle ending or during train ride
      if (bagWobbleTimer > 0) {
        bagWobbleTimer = Math.max(0, bagWobbleTimer - dt);
      }
      if (bagWobbleTimer > 0 || state.trainSpeed > 1) {
        const amp = bagWobbleTimer > 0 ? 0.14 : 0.02;
        for (let item of world.luggageItems) {
          if (item.placedSlotId && !item.collapsed) {
            item.mesh.rotation.z = Math.sin(time * 14 + item.radius * 20) * amp;
          }
        }
      }

      // Pulse visible drop slot & seat invitation rings
      const pulse = 1.0 + Math.sin(time * 5.2) * 0.13;
      for (let sl of world.dropSlots) {
        if (sl.ring.visible) {
          sl.ring.scale.setScalar(pulse);
        }
      }
      for (let k in world.seats) {
        const ir = world.seats[k].inviteRing;
        if (ir && ir.visible) {
          ir.scale.setScalar(1.0 + Math.sin(time * 6.0) * 0.16);
        }
      }

      // Animate Stage 1 gate chevrons
      for (let g of world.ticketGates) {
        if (g.beacon && g.beacon.visible) {
          g.beacon.position.x = -6.35 + Math.sin(time * 4.2) * 0.14;
        }
      }

      // Animate window shades smoothly
      for (let sh of world.windowShades) {
        const targetScaleY = sh.userData.pulledDown ? 0.96 : 0.14;
        sh.scale.y = Utils.lerp(sh.scale.y, targetScaleY, Math.min(1, dt * 9));
        sh.position.y = sh.userData.baseTopY - (0.88 * sh.scale.y) * 0.5;
      }

      // Animate sliding Shinkansen boarding door
      const targetDoorZ = state.doorClosed ? -0.15 : -1.55;
      world.slidingDoorMesh.position.z = Utils.lerp(world.slidingDoorMesh.position.z, targetDoorZ, Math.min(1, dt * 5.5));

      // Departure / Caution lamp feedback
      if (state.terminalId === 'TERMINAL_OVERLOAD_AISLE_STUCK') {
        const blink = Math.sin(time * 9.0) > 0 ? 1.35 : 0.55;
        world.doorCautionLamp.material = mats.beaconClutter;
        world.signalLamp.material = mats.beaconClutter;
        world.doorCautionLamp.scale.setScalar(blink);
        world.signalLamp.scale.setScalar(blink);
      } else {
        world.doorCautionLamp.material = mats.beaconTidy;
        world.signalLamp.material = mats.beaconTidy;
        const gentle = 1.0 + Math.sin(time * 3.0) * 0.08;
        world.doorCautionLamp.scale.setScalar(gentle);
        world.signalLamp.scale.setScalar(gentle);
      }

      // Train acceleration & exterior landscape scroll + subtle rail micro-vibration
      state.trainSpeed = Utils.lerp(state.trainSpeed, state.targetTrainSpeed, Math.min(1, dt * 1.6));
      world.updateSceneryScroll(dt, state.trainSpeed, time);
      if (state.trainSpeed > 0.4) {
        world.trainGroup.position.y = Math.sin(time * 24) * 0.0045 * (state.trainSpeed / 22.0);
        audio.setCruiseHum(state.trainSpeed / 22.0);
      } else {
        world.trainGroup.position.y = 0;
      }
    }

    // =========================================================================
    // DETERMINISTIC 3-PATH VERIFICATION HARNESS (Clause 4 Compliance)
    // Substitutes 3 concrete valid UI input vectors into the real state evaluator
    // and asserts transition to 3 mutually exclusive terminal state IDs.
    // =========================================================================
    function verifyInteractiveStates() {
      const results = [];

      // Case 1: Upper Rack / Tidy Placement + Wide Gate + Deep Window Seat '3W'
      resetGame();
      applyStage1DragOrStep(-5.0, -1.25); // Wide gate z = -1.25
      performBoardingHoistStep();
      performBoardingHoistStep();         // Enters cabin -> Stage 2
      applyStage2AisleDrag(4.2, 0.10);
      const case1Slots = ['RACK_1', 'RACK_2', 'RACK_3', 'RACK_4', 'CUBBY_2', 'TRAY_3W'];
      for (let sId of case1Slots) placeNextLuggageAtSlot(sId);
      selectSeat('3W');
      for (let c = 0; c < GAME_CONSTANTS.SETTLE_CARE_STEPS; c++) performSettleCareTap();
      results.push({
        caseId: 'CASE_1_TIDY_WINDOW_VIP',
        concreteInput: { gateDragZ: -1.25, dropSlots: case1Slots, seatTarget: '3W', settleTaps: 3 },
        terminalId: state.terminalId,
        goalAchieved: state.goalAchieved,
        gorillaPosture: gorilla.animState.posture,
        doorClosed: state.doorClosed,
        targetTrainSpeed: state.targetTrainSpeed,
        heartCount: state.heartCount,
        cloudCount: state.cloudCount,
        allowedActions: state.allowedActions.slice()
      });

      // Case 2: Mid-Range / Narrow Gate Squish + Mixed Seat-Blocking Placement + Mid Aisle Seat '2A'
      resetGame();
      applyStage1DragOrStep(-5.3, +0.015); // Center narrow gate -> wedges!
      unjamGateOrHoistByTap();             // Tucks luggage overhead -> passes gate
      performBoardingHoistStep();
      performBoardingHoistStep();
      // Place 2 bags onto deep window seat '3W' (blocking 3W!), 2 on racks, 2 on aisle/cubby (< 3 aisle overload)
      const case2Slots = ['SEAT_3W', 'SEAT_3W', 'RACK_1', 'CUBBY_1', 'AISLE_2', 'SEAT_1A'];
      for (let sId of case2Slots) placeNextLuggageAtSlot(sId);
      selectSeat('2A'); // Only mid-aisle seat 2A is unblocked!
      for (let c = 0; c < GAME_CONSTANTS.SETTLE_CARE_STEPS; c++) performSettleCareTap();
      results.push({
        caseId: 'CASE_2_MIXED_AISLE_COZY',
        concreteInput: { gateDragZ: 0.015, dropSlots: case2Slots, seatTarget: '2A', settleTaps: 3 },
        terminalId: state.terminalId,
        goalAchieved: state.goalAchieved,
        gorillaPosture: gorilla.animState.posture,
        doorClosed: state.doorClosed,
        targetTrainSpeed: state.targetTrainSpeed,
        seat3WBlockedByLuggage: world.seats['3W'].occupiedByLuggage,
        heartCount: state.heartCount,
        cloudCount: state.cloudCount,
        allowedActions: state.allowedActions.slice()
      });

      // Case 3: Low-Elevation Floor Clutter Overload -> Un-autocorrected Aisle Blockage Breakdown
      resetGame();
      applyStage1DragOrStep(-5.3, +0.95);  // Near narrow gate -> wedges!
      unjamGateOrHoistByTap();
      performBoardingHoistStep();
      performBoardingHoistStep();
      applyStage2AisleDrag(3.0, 0.12);     // Dragging with 6 bulky bags -> crowd bump!
      const case3Slots = ['AISLE_1', 'AISLE_1', 'AISLE_2']; // 3 bags on narrow cabin aisle -> immediate overload collapse!
      for (let sId of case3Slots) placeNextLuggageAtSlot(sId);
      results.push({
        caseId: 'CASE_3_OVERLOAD_AISLE_COLLAPSE',
        concreteInput: { gateDragZ: 0.95, earlyAisleDragX: 3.0, dropSlots: case3Slots },
        terminalId: state.terminalId,
        goalAchieved: state.goalAchieved,
        overloadCollapsed: state.overloadCollapsed,
        gorillaPosture: gorilla.animState.posture,
        doorClosed: state.doorClosed,
        targetTrainSpeed: state.targetTrainSpeed,
        heartCount: state.heartCount,
        cloudCount: state.cloudCount,
        allowedActions: state.allowedActions.slice()
      });

      // Restore clean initial playable state after verification
      resetGame();

      const uniqueTerminals = new Set(results.map((r) => r.terminalId));
      const hasSuccess = results.some((r) => r.goalAchieved === true);
      const hasFailure = results.some((r) => r.goalAchieved === false);
      const passed = (
        uniqueTerminals.size === 3 &&
        results[0].terminalId === 'TERMINAL_WINDOW_BLISS' &&
        results[1].terminalId === 'TERMINAL_AISLE_COZY' &&
        results[2].terminalId === 'TERMINAL_OVERLOAD_AISLE_STUCK' &&
        hasSuccess &&
        hasFailure
      );

      return {
        passed,
        distinctTerminalCount: uniqueTerminals.size,
        hasGoalSuccessState: hasSuccess,
        hasUnAutocorrectedNonGoalState: hasFailure,
        cases: results
      };
    }

    resetGame();

    return {
      constants: GAME_CONSTANTS,
      state,
      gorillaPos,
      gorillaTargetPos,
      resetGame,
      applyStage1DragOrStep,
      unjamGateOrHoistByTap,
      performBoardingHoistStep,
      applyStage2AisleDrag,
      placeNextLuggageAtSlot,
      selectSeat,
      applyStage3DragOrTapCoords,
      performSettleCareTap,
      triggerTerminalInteraction,
      update,
      verifyInteractiveStates
    };
  }

  global.GameplaySystem = {
    GAME_CONSTANTS,
    createGameplayController
  };
})(typeof window !== 'undefined' ? window : globalThis);
