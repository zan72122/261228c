(function (global) {
  'use strict';

  const Utils = global.GameUtils;

  // 32 Morphological Genes for Gorilla Face & Body
  const GORILLA_GENE_DEFS = [
    // Torso & Silhouette (10)
    { id: 'G01_torsoHeight',         min: 0.58, max: 0.92, ideal: 0.76, tol: 0.07, label: '胴体高さ' },
    { id: 'G02_torsoWidth',          min: 0.52, max: 0.88, ideal: 0.68, tol: 0.06, label: '胸郭横幅' },
    { id: 'G03_chestDepth',          min: 0.42, max: 0.74, ideal: 0.56, tol: 0.06, label: '胸板厚み' },
    { id: 'G04_bellyRoundness',      min: 0.08, max: 0.36, ideal: 0.22, tol: 0.05, label: 'お腹の丸み' },
    { id: 'G05_shoulderSpanL',       min: 0.32, max: 0.58, ideal: 0.44, tol: 0.04, pairGroup: 'shoulder', label: '左肩張り出し幅' },
    { id: 'G06_shoulderSpanR',       min: 0.32, max: 0.58, ideal: 0.44, tol: 0.04, pairGroup: 'shoulder', label: '右肩張り出し幅' },
    { id: 'G07_shoulderHeightRatio', min: 0.72, max: 0.94, ideal: 0.85, tol: 0.05, label: '肩の高さ比率' },
    { id: 'G08_silverbackHump',      min: 0.06, max: 0.28, ideal: 0.16, tol: 0.04, label: '背中シルバーバック隆起' },
    { id: 'G09_pelvisWidth',         min: 0.40, max: 0.68, ideal: 0.53, tol: 0.05, label: '腰幅' },
    { id: 'G10_torsoForwardLean',    min: 0.10, max: 0.38, ideal: 0.21, tol: 0.05, label: '前傾姿勢角度' },

    // Head & Facial Features (14)
    { id: 'G11_headRadius',          min: 0.22, max: 0.42, ideal: 0.31, tol: 0.03, label: '頭部基本半径' },
    { id: 'G12_cranialCrestHeight',  min: 0.04, max: 0.22, ideal: 0.12, tol: 0.03, label: '頭頂矢状隆起高さ' },
    { id: 'G13_browRidgeProtrusion', min: 0.05, max: 0.21, ideal: 0.11, tol: 0.03, label: '眉弓張り出し量' },
    { id: 'G14_browArchTilt',        min: -0.18, max: 0.20, ideal: 0.04, tol: 0.05, label: '眉アーチ傾斜角' },
    { id: 'G15_muzzleWidth',         min: 0.16, max: 0.38, ideal: 0.25, tol: 0.03, label: '口吻横幅' },
    { id: 'G16_muzzleProtrusion',    min: 0.10, max: 0.34, ideal: 0.20, tol: 0.03, label: '口吻前方突出量' },
    { id: 'G17_jawDropHeight',       min: 0.08, max: 0.22, ideal: 0.14, tol: 0.03, label: '下顎厚み' },
    { id: 'G18_nostrilSpread',       min: 0.05, max: 0.17, ideal: 0.095, tol: 0.02, label: '鼻孔間隔' },
    { id: 'G19_eyeSpacing',          min: 0.07, max: 0.25, ideal: 0.145, tol: 0.02, label: '両目中心間隔' },
    { id: 'G20_eyeRadiusL',          min: 0.024, max: 0.058, ideal: 0.038, tol: 0.006, pairGroup: 'eye', label: '左目半径' },
    { id: 'G21_eyeRadiusR',          min: 0.024, max: 0.058, ideal: 0.038, tol: 0.006, pairGroup: 'eye', label: '右目半径' },
    { id: 'G22_earRadiusL',          min: 0.040, max: 0.090, ideal: 0.062, tol: 0.010, pairGroup: 'ear', label: '左耳半径' },
    { id: 'G23_earRadiusR',          min: 0.040, max: 0.090, ideal: 0.062, tol: 0.010, pairGroup: 'ear', label: '右耳半径' },
    { id: 'G24_cheekPuff',           min: 0.03, max: 0.15, ideal: 0.085, tol: 0.025, label: '頬のふくらみ' },

    // Limbs & Extremities (8)
    { id: 'G25_upperArmLenL',        min: 0.34, max: 0.58, ideal: 0.45, tol: 0.04, pairGroup: 'upperArm', label: '左上腕長' },
    { id: 'G26_upperArmLenR',        min: 0.34, max: 0.58, ideal: 0.45, tol: 0.04, pairGroup: 'upperArm', label: '右上腕長' },
    { id: 'G27_forearmLenL',         min: 0.32, max: 0.56, ideal: 0.43, tol: 0.04, pairGroup: 'forearm', label: '左前腕長' },
    { id: 'G28_forearmLenR',         min: 0.32, max: 0.56, ideal: 0.43, tol: 0.04, pairGroup: 'forearm', label: '右前腕長' },
    { id: 'G29_knuckleHandScale',    min: 0.10, max: 0.20, ideal: 0.145, tol: 0.02, label: '拳・手サイズ' },
    { id: 'G30_thighLenL',           min: 0.24, max: 0.48, ideal: 0.33, tol: 0.035, pairGroup: 'leg', label: '左脚長' },
    { id: 'G31_thighLenR',           min: 0.24, max: 0.48, ideal: 0.33, tol: 0.035, pairGroup: 'leg', label: '右脚長' },
    { id: 'G32_footLength',          min: 0.15, max: 0.28, ideal: 0.21, tol: 0.025, label: '足サイズ' }
  ];

  const BREEDING_CONFIG = Object.freeze({
    seed: 20261228,
    geneCount: GORILLA_GENE_DEFS.length, // 32 (>= 30)
    populationSize: 16,                  // 16 individuals per generation (>= 12)
    generations: 4,                      // 4 generations (64 individuals evaluated)
    eliteCount: 4,
    mutationRate: 0.20,
    mutationStrength: 0.09
  });

  // Fixed, immutable evaluation function across all generations.
  // Any structural defect or symmetry collapse results in immediate disqualification (score = -Infinity),
  // NEVER masked by averaging across other high-scoring traits.
  function evaluateGorillaGenome(g) {
    const reasons = [];

    // 1. Bilateral Symmetry Disqualification Gate (strict per-pair check, no averaging)
    const symmetryPairs = [
      ['G05_shoulderSpanL', 'G06_shoulderSpanR', 0.11, 'ASYM_SHOULDER'],
      ['G20_eyeRadiusL',    'G21_eyeRadiusR',    0.13, 'ASYM_EYE'],
      ['G22_earRadiusL',    'G23_earRadiusR',    0.14, 'ASYM_EAR'],
      ['G25_upperArmLenL',  'G26_upperArmLenR',  0.10, 'ASYM_UPPER_ARM'],
      ['G27_forearmLenL',   'G28_forearmLenR',   0.10, 'ASYM_FOREARM'],
      ['G30_thighLenL',     'G31_thighLenR',     0.10, 'ASYM_LEG']
    ];

    let maxPairRelDiff = 0;
    let sumPairRelDiff = 0;
    for (let i = 0; i < symmetryPairs.length; i++) {
      const [kL, kR, maxRel, code] = symmetryPairs[i];
      const vL = g[kL];
      const vR = g[kR];
      const mean = (vL + vR) * 0.5;
      const relDiff = Math.abs(vL - vR) / Math.max(1e-5, mean);
      if (relDiff > maxPairRelDiff) maxPairRelDiff = relDiff;
      sumPairRelDiff += relDiff;
      if (relDiff > maxRel) {
        reasons.push(code);
      }
    }

    // 2. Eye & Brow Anatomical Clipping Disqualification Gate
    const minEyeCenterGap = (g.G20_eyeRadiusL + g.G21_eyeRadiusR) * 1.48;
    const outerEyeEdge = g.G19_eyeSpacing * 0.5 + Math.max(g.G20_eyeRadiusL, g.G21_eyeRadiusR);
    if (g.G19_eyeSpacing < minEyeCenterGap) {
      reasons.push('EYE_BRIDGE_INTERSECTION');
    }
    if (outerEyeEdge > g.G11_headRadius * 0.84) {
      reasons.push('EYE_OUTSIDE_CRANIUM');
    }
    if (g.G13_browRidgeProtrusion > g.G11_headRadius * 0.58) {
      reasons.push('BROW_OCCLUDES_EYES');
    }

    // 3. Muzzle & Nostril Clipping / Detachment Disqualification Gate
    if (g.G15_muzzleWidth > g.G11_headRadius * 1.36 || g.G15_muzzleWidth < g.G11_headRadius * 0.52) {
      reasons.push('MUZZLE_WIDTH_BREAK');
    }
    if (g.G16_muzzleProtrusion < g.G11_headRadius * 0.40 || g.G16_muzzleProtrusion > g.G11_headRadius * 0.98) {
      reasons.push('MUZZLE_DEPTH_DETACH_OR_SINK');
    }
    if (g.G18_nostrilSpread > g.G15_muzzleWidth * 0.58) {
      reasons.push('NOSTRIL_OVERFLOW');
    }

    // 4. Arm-to-Torso Intersection & Floor Penetration Disqualification Gate
    const avgShoulder = (g.G05_shoulderSpanL + g.G06_shoulderSpanR) * 0.5;
    if (avgShoulder < g.G02_torsoWidth * 0.53) {
      reasons.push('ARM_TORSO_CLIP');
    }
    const avgLeg = (g.G30_thighLenL + g.G31_thighLenR) * 0.5;
    const armTotalL = g.G25_upperArmLenL + g.G27_forearmLenL + g.G29_knuckleHandScale * 0.55;
    const armTotalR = g.G26_upperArmLenR + g.G28_forearmLenR + g.G29_knuckleHandScale * 0.55;
    const maxArmReach = Math.max(armTotalL, armTotalR);
    const shoulderElevation = avgLeg + g.G01_torsoHeight * g.G07_shoulderHeightRatio;
    if (maxArmReach > shoulderElevation + 0.12) {
      reasons.push('ARM_FLOOR_PENETRATION');
    }

    // 5. Gorilla Silhouette Ratio Collapse Disqualification Gate
    const avgArm = ((g.G25_upperArmLenL + g.G27_forearmLenL) + (g.G26_upperArmLenR + g.G28_forearmLenR)) * 0.5;
    if (avgLeg >= avgArm * 0.76) {
      reasons.push('NON_APE_LIMB_RATIO');
    }
    if (g.G09_pelvisWidth > g.G02_torsoWidth * 1.03) {
      reasons.push('INVERTED_TORSO_TAPER');
    }

    // 6. Head-to-Body Proportion Collapse Disqualification Gate
    const headToChest = g.G11_headRadius / g.G02_torsoWidth;
    if (headToChest < 0.35 || headToChest > 0.58) {
      reasons.push('HEAD_BODY_RATIO_COLLAPSE');
    }

    if (reasons.length > 0) {
      return {
        disqualified: true,
        reasons,
        totalScore: -Infinity,
        symmetryScore: 0,
        proportionScore: 0,
        clearanceScore: 0
      };
    }

    // Qualified individual scoring (100.0 max, fixed immutable weights)
    // A. Bilateral Symmetry (0..35)
    const symmetryScore = 35.0 * Math.exp(-sumPairRelDiff * 5.2) * (1 - maxPairRelDiff * 0.8);

    // B. Natural Charismatic Gorilla Proportions (0..40)
    const chestAspect = g.G02_torsoWidth / g.G01_torsoHeight;       // target ~0.895
    const apeArmLegRatio = avgArm / avgLeg;                        // target ~2.66
    const headChestRatio = headToChest;                            // target ~0.455
    const muzzleHeadRatio = g.G15_muzzleWidth / g.G11_headRadius;  // target ~0.806
    const bellyRatio = g.G04_bellyRoundness / g.G03_chestDepth;    // target ~0.39

    const gauss = (val, target, sigma) => Math.exp(-0.5 * Math.pow((val - target) / sigma, 2));
    const proportionScore = 40.0 * (
      0.24 * gauss(chestAspect, 0.895, 0.085) +
      0.24 * gauss(apeArmLegRatio, 2.66, 0.28) +
      0.22 * gauss(headChestRatio, 0.455, 0.045) +
      0.15 * gauss(muzzleHeadRatio, 0.806, 0.08) +
      0.15 * gauss(bellyRatio, 0.39, 0.075)
    );

    // C. Part Clearance & Comical Appeal (0..25)
    let geneHarmony = 0;
    for (let i = 0; i < GORILLA_GENE_DEFS.length; i++) {
      const def = GORILLA_GENE_DEFS[i];
      geneHarmony += gauss(g[def.id], def.ideal, def.tol * 1.45);
    }
    geneHarmony /= GORILLA_GENE_DEFS.length;

    const eyeMargin = Utils.clamp((g.G11_headRadius * 0.80 - outerEyeEdge) / 0.08, 0, 1);
    const armMargin = Utils.clamp((avgShoulder - g.G02_torsoWidth * 0.55) / 0.08, 0, 1);
    const clearanceScore = 25.0 * (0.60 * geneHarmony + 0.20 * eyeMargin + 0.20 * armMargin);

    const totalScore = Number((symmetryScore + proportionScore + clearanceScore).toFixed(3));

    return {
      disqualified: false,
      reasons: [],
      totalScore,
      symmetryScore: Number(symmetryScore.toFixed(3)),
      proportionScore: Number(proportionScore.toFixed(3)),
      clearanceScore: Number(clearanceScore.toFixed(3))
    };
  }

  function sampleInitialIndividual(rng, idx) {
    const genes = {};
    const pairBases = {};
    // Mix wild broad zygotes (which frequently trigger symmetry/clipping disqualifications)
    // with viable developmental zygotes so natural selection has both broken mutants to cull and viable stock to breed.
    const spreadScale = (idx % 2 === 0) ? 0.52 : 0.26;
    const asymJitterScale = (idx % 3 === 1) ? 0.24 : 0.055;

    for (let i = 0; i < GORILLA_GENE_DEFS.length; i++) {
      const def = GORILLA_GENE_DEFS[i];
      const span = def.max - def.min;
      let val;
      if (def.pairGroup) {
        if (pairBases[def.pairGroup] === undefined) {
          pairBases[def.pairGroup] = Utils.clamp(
            def.ideal + (rng() + rng() - 1.0) * span * spreadScale,
            def.min,
            def.max
          );
        }
        const asymOffset = (rng() - 0.5) * span * asymJitterScale;
        val = Utils.clamp(pairBases[def.pairGroup] + asymOffset, def.min, def.max);
      } else {
        val = Utils.clamp(
          def.ideal + (rng() + rng() - 1.0) * span * spreadScale,
          def.min,
          def.max
        );
      }
      genes[def.id] = Number(val.toFixed(4));
    }
    return genes;
  }

  function breedChild(parentA, parentB, rng) {
    const child = {};
    for (let i = 0; i < GORILLA_GENE_DEFS.length; i++) {
      const def = GORILLA_GENE_DEFS[i];
      const blend = rng() < 0.45
        ? (rng() < 0.5 ? parentA[def.id] : parentB[def.id])
        : Utils.lerp(parentA[def.id], parentB[def.id], 0.25 + 0.5 * rng());
      let val = blend;
      if (rng() < BREEDING_CONFIG.mutationRate) {
        const span = def.max - def.min;
        const delta = (rng() + rng() - 1.0) * span * BREEDING_CONFIG.mutationStrength;
        val = Utils.clamp(val + delta, def.min, def.max);
      }
      child[def.id] = Number(val.toFixed(4));
    }
    return child;
  }

  function runGorillaSelectiveBreeding() {
    const rng = Utils.createPRNG(BREEDING_CONFIG.seed);
    const generationSummaries = [];
    const allIndividuals = [];
    let currentPop = [];

    for (let i = 0; i < BREEDING_CONFIG.populationSize; i++) {
      currentPop.push(sampleInitialIndividual(rng, i));
    }

    let globalBest = null;

    for (let gen = 1; gen <= BREEDING_CONFIG.generations; gen++) {
      const evaluated = [];
      for (let i = 0; i < currentPop.length; i++) {
        const serialNo = (gen - 1) * BREEDING_CONFIG.populationSize + (i + 1);
        const id = 'G' + gen + '-' + String(i + 1).padStart(2, '0');
        const genes = currentPop[i];
        const evaluation = evaluateGorillaGenome(genes);
        const record = {
          id,
          serialNo,
          generation: gen,
          indexInGen: i + 1,
          genes,
          evaluation
        };
        evaluated.push(record);
        allIndividuals.push(record);
      }

      const qualified = evaluated
        .filter((ind) => !ind.evaluation.disqualified)
        .sort((a, b) => b.evaluation.totalScore - a.evaluation.totalScore);
      const disqualified = evaluated.filter((ind) => ind.evaluation.disqualified);

      if (qualified.length > 0) {
        if (!globalBest || qualified[0].evaluation.totalScore > globalBest.evaluation.totalScore) {
          globalBest = qualified[0];
        }
      }

      generationSummaries.push({
        generation: gen,
        total: evaluated.length,
        qualifiedCount: qualified.length,
        disqualifiedCount: disqualified.length,
        bestId: qualified.length > 0 ? qualified[0].id : 'NONE',
        bestScore: qualified.length > 0 ? qualified[0].evaluation.totalScore : null,
        disqualifiedSamples: disqualified.slice(0, 4).map((d) => ({
          id: d.id,
          reasons: d.evaluation.reasons
        }))
      });

      if (gen < BREEDING_CONFIG.generations) {
        const elites = qualified.slice(0, Math.min(BREEDING_CONFIG.eliteCount, qualified.length));
        const nextPop = [];
        for (let e = 0; e < Math.min(2, elites.length); e++) {
          nextPop.push(Object.assign({}, elites[e].genes));
        }
        while (nextPop.length < BREEDING_CONFIG.populationSize) {
          if (elites.length >= 2) {
            const pA = elites[Math.floor(rng() * elites.length)].genes;
            const pB = elites[Math.floor(rng() * elites.length)].genes;
            nextPop.push(breedChild(pA, pB, rng));
          } else {
            nextPop.push(sampleInitialIndividual(rng, nextPop.length));
          }
        }
        currentPop = nextPop;
      }
    }

    return {
      config: BREEDING_CONFIG,
      geneDefs: GORILLA_GENE_DEFS,
      generationSummaries,
      allIndividuals,
      winner: globalBest
    };
  }

  global.GorillaGenetics = {
    GORILLA_GENE_DEFS,
    BREEDING_CONFIG,
    evaluateGorillaGenome,
    runGorillaSelectiveBreeding
  };
})(typeof window !== 'undefined' ? window : globalThis);
