(function (global) {
  'use strict';

  // =========================================================================
  // 2D Finite-Difference Heat Conduction Simulation & Bead Fusion Solver
  // =========================================================================
  // Grid Resolution: 30 x 30 thermal cells over the physical pegboard square
  // Discrete PDE: dT/dt = ALPHA * Laplacian(T) - GAMMA * (T - T_AMB) + Q_iron
  // Substeps: 4 per 60Hz frame (dt_sub = 1/240 s => ALPHA * dt_sub = 0.125 < 0.25 CFL limit)
  var HEAT_CONSTANTS = {
    GRID_RES: 30,
    THERMAL_DIFFUSIVITY_ALPHA: 30.0, // cell^2 / s (CFL: 30 * (1/240) = 0.125 < 0.25)
    COOLING_GAMMA: 0.45,             // s^-1 ambient heat dissipation
    CONTACT_CONDUCTANCE: 7.4,        // s^-1 iron soleplate -> cell heat transfer rate
    SUBSTEPS: 4,
    T_AMB: 22.0,                     // deg C ambient room temperature
    T_IRON: 185.0,                   // deg C iron soleplate temperature
    T_MELT: 65.0,                    // deg C bead softening/melting onset threshold
    MELT_RATE_K: 0.86,               // s^-1 melt accumulation speed at full T_IRON
    MAX_MELT: 2.30,
    FUSE_THRESHOLD: 0.36,            // pairwise melt threshold to structurally bond adjacent beads
    MIN_SINGLE_FUSE: 0.24,           // minimum individual melt required on both neighbors to bond
    GLOSS_THRESHOLD: 0.82,           // central hole fully sealed & surface glossy
    OVERMELT_THRESHOLD: 1.48,        // comical candy-marble color mixing & wavy warp threshold
    PIGMENT_DIFFUSION_ONSET: 0.98    // melt level where adjacent OKLCH pigments begin blending
  };

  var STATE_IDS = {
    FAIL_UNFUSED_COLLAPSE: 'STATE_FAIL_UNFUSED_COLLAPSE',
    SUCCESS_CRISP_PIXEL:   'STATE_SUCCESS_CRISP_PIXEL',
    SUCCESS_GLOSSY_FUSED:  'STATE_SUCCESS_GLOSSY_FUSED',
    SUCCESS_MARBLE_WARP:   'STATE_SUCCESS_MARBLE_WARP'
  };

  function createHeatSimulator() {
    var R = HEAT_CONSTANTS.GRID_RES;
    var temp = new Float32Array(R * R);
    var nextTemp = new Float32Array(R * R);

    function resetThermalField() {
      for (var i = 0; i < R * R; i++) {
        temp[i] = HEAT_CONSTANTS.T_AMB;
        nextTemp[i] = HEAT_CONSTANTS.T_AMB;
      }
    }
    resetThermalField();

    // Iron teardrop soleplate footprint test in world offset from iron center (scaled to craft iron soleplate)
    function ironSoleplateWeight(dxLocal, dzLocal) {
      // Physical soleplate covers ~2.55 wide x 3.05 long so child-friendly sweeps heat generously
      var zNorm = (dzLocal + 0.06) / 1.54;
      if (zNorm < -1.06 || zNorm > 1.04) return 0.0;
      var taper = zNorm < 0
        ? Math.max(0.22, 1.0 + zNorm * 0.78)
        : 1.0 - Math.max(0, zNorm - 0.66) * 0.48;
      var halfWidth = 1.28 * taper;
      var ax = Math.abs(dxLocal);
      if (ax > halfWidth) return 0.0;
      var edgeSoft =
        Math.min(1.0, (halfWidth - ax) / 0.24) *
        Math.min(1.0, (1.06 - Math.abs(zNorm)) / 0.22);
      return Math.max(0.20, edgeSoft);
    }

    // Advance 2D heat conduction PDE + update every placed bead's melt & OKLCH pigment diffusion
    function stepSimulation(dt, boardSize, beadGrid, gridSize, ironState) {
      var clampedDt = Math.min(0.05, Math.max(0.001, dt));
      var subDt = clampedDt / HEAT_CONSTANTS.SUBSTEPS;
      var alpha = HEAT_CONSTANTS.THERMAL_DIFFUSIVITY_ALPHA;
      var gamma = HEAT_CONSTANTS.COOLING_GAMMA;
      var kappa = HEAT_CONSTANTS.CONTACT_CONDUCTANCE;
      var tAmb = HEAT_CONSTANTS.T_AMB;
      var tIron = HEAT_CONSTANTS.T_IRON;
      var halfBoard = boardSize * 0.5;
      var cellSpan = boardSize / R;

      for (var s = 0; s < HEAT_CONSTANTS.SUBSTEPS; s++) {
        // 1. Heat injection from 3D iron soleplate into covered grid cells
        if (ironState && ironState.isContact) {
          for (var gy = 0; gy < R; gy++) {
            var wz = -halfBoard + (gy + 0.5) * cellSpan;
            var dz = wz - ironState.z;
            for (var gx = 0; gx < R; gx++) {
              var wx = -halfBoard + (gx + 0.5) * cellSpan;
              var dx = wx - ironState.x;
              var w = ironSoleplateWeight(dx, dz);
              if (w > 0) {
                var idx = gy * R + gx;
                temp[idx] += kappa * w * subDt * (tIron - temp[idx]);
              }
            }
          }
        }

        // 2. Explicit 2D Laplacian conduction to 4-neighbors + ambient Newton cooling
        for (var y = 0; y < R; y++) {
          var ym = y > 0 ? y - 1 : 0;
          var yp = y < R - 1 ? y + 1 : R - 1;
          var rowOff = y * R;
          var ymOff = ym * R;
          var ypOff = yp * R;
          for (var x = 0; x < R; x++) {
            var xm = x > 0 ? x - 1 : 0;
            var xp = x < R - 1 ? x + 1 : R - 1;
            var cIdx = rowOff + x;
            var cTemp = temp[cIdx];
            var lap =
              temp[rowOff + xm] +
              temp[rowOff + xp] +
              temp[ymOff + x] +
              temp[ypOff + x] -
              4.0 * cTemp;
            var updated = cTemp + alpha * subDt * lap - gamma * subDt * (cTemp - tAmb);
            nextTemp[cIdx] = updated < tAmb ? tAmb : updated > tIron ? tIron : updated;
          }
        }

        var swap = temp;
        temp = nextTemp;
        nextTemp = swap;
      }

      // 3. Sample local temperature field under each placed bead & integrate irreversible melt
      var cellsPerBead = R / gridSize;
      var tMelt = HEAT_CONSTANTS.T_MELT;
      var invSpan = 1.0 / (tIron - tMelt);
      var kMelt = HEAT_CONSTANTS.MELT_RATE_K;
      var maxPeakTemp = tAmb;

      for (var r = 0; r < gridSize; r++) {
        var gy0 = Math.max(0, Math.floor(r * cellsPerBead));
        var gy1 = Math.min(R - 1, Math.ceil((r + 1) * cellsPerBead) - 1);
        for (var c = 0; c < gridSize; c++) {
          var bead = beadGrid[r] && beadGrid[r][c];
          if (!bead) continue;
          var gx0 = Math.max(0, Math.floor(c * cellsPerBead));
          var gx1 = Math.min(R - 1, Math.ceil((c + 1) * cellsPerBead) - 1);

          var sumT = 0;
          var cnt = 0;
          for (var ty = gy0; ty <= gy1; ty++) {
            for (var tx = gx0; tx <= gx1; tx++) {
              sumT += temp[ty * R + tx];
              cnt++;
            }
          }
          var localT = cnt > 0 ? sumT / cnt : tAmb;
          bead.temperature = localT;
          if (localT > maxPeakTemp) maxPeakTemp = localT;

          if (localT > tMelt) {
            var excess = (localT - tMelt) * invSpan;
            bead.melt = Math.min(
              HEAT_CONSTANTS.MAX_MELT,
              bead.melt + kMelt * excess * clampedDt
            );
          }
        }
      }

      // 4. Thermal OKLCH pigment diffusion between strongly melted neighboring beads
      var onset = HEAT_CONSTANTS.PIGMENT_DIFFUSION_ONSET;
      for (var r2 = 0; r2 < gridSize; r2++) {
        for (var c2 = 0; c2 < gridSize; c2++) {
          var bA = beadGrid[r2] && beadGrid[r2][c2];
          if (!bA) continue;
          var neighbors = [
            [r2, c2 + 1],
            [r2 + 1, c2]
          ];
          for (var n = 0; n < neighbors.length; n++) {
            var nr = neighbors[n][0];
            var nc = neighbors[n][1];
            if (nr >= gridSize || nc >= gridSize) continue;
            var bB = beadGrid[nr][nc];
            if (!bB) continue;
            var pairMelt = 0.5 * (bA.melt + bB.melt);
            if (pairMelt > onset && bA.temperature > tMelt && bB.temperature > tMelt) {
              var rate = Math.min(0.18, (pairMelt - onset) * 0.45 * clampedDt);
              var nextA = OKLCH.lerpOklch(bA.oklch, bB.oklch, rate);
              var nextB = OKLCH.lerpOklch(bB.oklch, bA.oklch, rate);
              bA.oklch = OKLCH.lerpOklch(bA.baseOklch, nextA, 0.88);
              bB.oklch = OKLCH.lerpOklch(bB.baseOklch, nextB, 0.88);
            }
          }
        }
      }

      return maxPeakTemp;
    }

    function isPairFused(bA, bB) {
      if (!bA || !bB) return false;
      var minM = Math.min(bA.melt, bB.melt);
      var avgM = 0.5 * (bA.melt + bB.melt);
      return (
        minM >= HEAT_CONSTANTS.MIN_SINGLE_FUSE &&
        avgM >= HEAT_CONSTANTS.FUSE_THRESHOLD
      );
    }

    // Evaluate structural fusion graph upon parchment sheet peel -> 4 mutually exclusive terminal states
    function evaluatePlateOutcome(beadGrid, gridSize) {
      var placedList = [];
      for (var r = 0; r < gridSize; r++) {
        for (var c = 0; c < gridSize; c++) {
          var b = beadGrid[r] && beadGrid[r][c];
          if (b) {
            placedList.push({ r: r, c: c, bead: b, key: r * gridSize + c });
          }
        }
      }

      var totalPlaced = placedList.length;
      if (totalPlaced < 3) {
        return {
          stateId: STATE_IDS.FAIL_UNFUSED_COLLAPSE,
          totalPlaced: totalPlaced,
          fusedRatio: 0,
          largestClusterRatio: 0,
          avgMelt: 0,
          overMeltRatio: 0,
          clusterCells: [],
          looseCells: placedList
        };
      }

      var visited = {};
      var bestCluster = [];
      var bondedCount = 0;

      for (var i = 0; i < placedList.length; i++) {
        var item = placedList[i];
        var hasBond = false;
        var dirs4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        for (var d = 0; d < 4; d++) {
          var nr = item.r + dirs4[d][0];
          var nc = item.c + dirs4[d][1];
          if (nr >= 0 && nr < gridSize && nc >= 0 && nc < gridSize) {
            if (isPairFused(item.bead, beadGrid[nr][nc])) {
              hasBond = true;
              break;
            }
          }
        }
        if (hasBond) bondedCount++;

        if (visited[item.key]) continue;
        var queue = [item];
        visited[item.key] = true;
        var comp = [];

        while (queue.length > 0) {
          var cur = queue.shift();
          comp.push(cur);
          var searchDirs = [
            [-1, 0, false], [1, 0, false], [0, -1, false], [0, 1, false],
            [-1, -1, true], [-1, 1, true], [1, -1, true], [1, 1, true]
          ];
          for (var sd = 0; sd < searchDirs.length; sd++) {
            var rr = cur.r + searchDirs[sd][0];
            var cc = cur.c + searchDirs[sd][1];
            var isDiag = searchDirs[sd][2];
            if (rr < 0 || rr >= gridSize || cc < 0 || cc >= gridSize) continue;
            var nb = beadGrid[rr][cc];
            if (!nb) continue;
            var nKey = rr * gridSize + cc;
            if (visited[nKey]) continue;
            var fused = isDiag
              ? Math.min(cur.bead.melt, nb.melt) >= 0.68 && 0.5 * (cur.bead.melt + nb.melt) >= 0.82
              : isPairFused(cur.bead, nb);
            if (fused) {
              visited[nKey] = true;
              queue.push({ r: rr, c: cc, bead: nb, key: nKey });
            }
          }
        }

        if (comp.length > bestCluster.length) {
          bestCluster = comp;
        }
      }

      var clusterKeys = {};
      var meltSum = 0;
      var overCount = 0;
      for (var k = 0; k < bestCluster.length; k++) {
        var m = bestCluster[k].bead.melt;
        clusterKeys[bestCluster[k].key] = true;
        meltSum += m;
        if (m >= HEAT_CONSTANTS.OVERMELT_THRESHOLD) overCount++;
      }

      var looseCells = placedList.filter(function (p) {
        return !clusterKeys[p.key];
      });

      var fusedRatio = bondedCount / totalPlaced;
      var largestClusterRatio = bestCluster.length / totalPlaced;
      var avgMelt = bestCluster.length > 0 ? meltSum / bestCluster.length : 0;
      var overMeltRatio = bestCluster.length > 0 ? overCount / bestCluster.length : 0;

      // Mutually exclusive terminal state evaluation:
      var stateId;
      if (fusedRatio < 0.62 || largestClusterRatio < 0.70 || avgMelt < HEAT_CONSTANTS.FUSE_THRESHOLD) {
        stateId = STATE_IDS.FAIL_UNFUSED_COLLAPSE;
      } else if (overMeltRatio >= 0.28 || avgMelt >= HEAT_CONSTANTS.OVERMELT_THRESHOLD) {
        stateId = STATE_IDS.SUCCESS_MARBLE_WARP;
      } else if (avgMelt >= HEAT_CONSTANTS.GLOSS_THRESHOLD && largestClusterRatio >= 0.80) {
        stateId = STATE_IDS.SUCCESS_GLOSSY_FUSED;
      } else {
        stateId = STATE_IDS.SUCCESS_CRISP_PIXEL;
      }

      return {
        stateId: stateId,
        totalPlaced: totalPlaced,
        fusedRatio: fusedRatio,
        largestClusterRatio: largestClusterRatio,
        avgMelt: avgMelt,
        overMeltRatio: overMeltRatio,
        clusterCells: bestCluster,
        looseCells: looseCells
      };
    }

    return {
      getTempBuffer: function () { return temp; },
      resetThermalField: resetThermalField,
      stepSimulation: stepSimulation,
      isPairFused: isPairFused,
      evaluatePlateOutcome: evaluatePlateOutcome
    };
  }

  global.HEAT_SIM = {
    HEAT_CONSTANTS: HEAT_CONSTANTS,
    STATE_IDS: STATE_IDS,
    createHeatSimulator: createHeatSimulator
  };
})(window);
