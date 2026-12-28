(function (global) {
  'use strict';

  // Stage definitions strictly following Turn 1 Core Design Spec:
  // Stage 1: 5x5 grid with full color template guide (heart / strawberry / chick)
  // Stage 2: 8x8 grid (7x7~8x8) with silhouette-only guide so player picks own colors freely from 8 dishes
  // Stage 3+: 10x10 shaped pegboards (9x9~10x10 star / cat / crown shaped pegboard) for free melting & color blending

  var STAGE_TEMPLATES = [
    // ==================== STAGE 1 (5x5 Color Guide) ====================
    {
      stageGroup: 0,
      gridSize: 5,
      boardPhysicalSize: 4.35,
      boardShape: 'SQUARE',
      guideMode: 'COLOR', // exact color inlaid rings + matching bowl glow
      // 5x5 Heart with glossy highlight
      // -1 = empty background peg (still playable!), 0..7 = recommended palette color index
      pattern: [
        [-1,  0, -1,  0, -1],
        [ 0,  7,  0,  0,  0],
        [ 0,  0,  0,  0,  0],
        [-1,  0,  0,  0, -1],
        [-1, -1,  0, -1, -1]
      ],
      activeMask: null // all 25 pegs active on square 5x5 board
    },
    {
      stageGroup: 0,
      gridSize: 5,
      boardPhysicalSize: 4.35,
      boardShape: 'SQUARE',
      guideMode: 'COLOR',
      // 5x5 Chick
      pattern: [
        [-1,  3,  3, -1, -1],
        [-1,  2,  2,  2, -1],
        [ 2,  5,  2,  1,  2],
        [ 2,  2,  2,  2, -1],
        [-1,  1, -1,  1, -1]
      ],
      activeMask: null
    },

    // ==================== STAGE 2 (8x8 Free-Color Silhouette) ====================
    {
      stageGroup: 1,
      gridSize: 8,
      boardPhysicalSize: 5.25,
      boardShape: 'ROUNDED_SQUARE',
      guideMode: 'SILHOUETTE', // neutral warm silhouette rings; user picks any colors!
      // 8x8 Cheerful Blossom Flower silhouette (1 = silhouette target peg, 0 = optional background peg)
      silhouette: [
        [0, 0, 1, 1, 1, 1, 0, 0],
        [0, 1, 1, 0, 0, 1, 1, 0],
        [1, 1, 0, 1, 1, 0, 1, 1],
        [1, 0, 1, 1, 1, 1, 0, 1],
        [1, 0, 1, 1, 1, 1, 0, 1],
        [1, 1, 0, 1, 1, 0, 1, 1],
        [0, 1, 1, 0, 0, 1, 1, 0],
        [0, 0, 1, 1, 1, 1, 0, 0]
      ],
      activeMask: null // all 64 pegs exist
    },
    {
      stageGroup: 1,
      gridSize: 8,
      boardPhysicalSize: 5.25,
      boardShape: 'ROUNDED_SQUARE',
      guideMode: 'SILHOUETTE',
      // 8x8 Butterfly silhouette
      silhouette: [
        [1, 1, 0, 0, 0, 0, 1, 1],
        [1, 1, 1, 0, 0, 1, 1, 1],
        [1, 1, 1, 1, 1, 1, 1, 1],
        [0, 1, 1, 1, 1, 1, 1, 0],
        [0, 0, 1, 1, 1, 1, 0, 0],
        [0, 1, 1, 1, 1, 1, 1, 0],
        [0, 1, 1, 0, 0, 1, 1, 0],
        [0, 1, 0, 0, 0, 0, 1, 0]
      ],
      activeMask: null
    },

    // ==================== STAGE 3 (10x10 Shaped Pegboards) ====================
    {
      stageGroup: 2,
      gridSize: 10,
      boardPhysicalSize: 5.85,
      boardShape: 'STAR',
      guideMode: 'SHAPED_FREE', // shaped board contour & subtle inner ring accent
      // 10x10 Star-shaped pegboard mask (only pegs with 1 exist physically on the star board!)
      activeMask: [
        [0, 0, 0, 0, 1, 1, 0, 0, 0, 0],
        [0, 0, 0, 1, 1, 1, 1, 0, 0, 0],
        [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
        [0, 1, 1, 1, 1, 1, 1, 1, 1, 0],
        [0, 0, 1, 1, 1, 1, 1, 1, 0, 0],
        [0, 0, 1, 1, 1, 1, 1, 1, 0, 0],
        [0, 1, 1, 1, 1, 1, 1, 1, 1, 0],
        [0, 1, 1, 1, 0, 0, 1, 1, 1, 0],
        [1, 1, 1, 0, 0, 0, 0, 1, 1, 1],
        [1, 1, 0, 0, 0, 0, 0, 0, 1, 1]
      ],
      accentRing: [
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 1, 1, 0, 0, 0, 0],
        [0, 0, 0, 0, 1, 1, 0, 0, 0, 0],
        [0, 0, 1, 1, 0, 0, 1, 1, 0, 0],
        [0, 0, 0, 1, 1, 1, 1, 0, 0, 0],
        [0, 0, 0, 1, 1, 1, 1, 0, 0, 0],
        [0, 0, 1, 1, 0, 0, 1, 1, 0, 0],
        [0, 0, 1, 0, 0, 0, 0, 1, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      ]
    },
    {
      stageGroup: 2,
      gridSize: 10,
      boardPhysicalSize: 5.85,
      boardShape: 'CAT',
      guideMode: 'SHAPED_FREE',
      // 10x10 Cat-face shaped pegboard mask
      activeMask: [
        [0, 1, 1, 0, 0, 0, 0, 1, 1, 0],
        [0, 1, 1, 1, 0, 0, 1, 1, 1, 0],
        [0, 1, 1, 1, 1, 1, 1, 1, 1, 0],
        [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
        [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
        [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
        [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
        [0, 1, 1, 1, 1, 1, 1, 1, 1, 0],
        [0, 0, 1, 1, 1, 1, 1, 1, 0, 0],
        [0, 0, 0, 1, 1, 1, 1, 0, 0, 0]
      ],
      accentRing: [
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 1, 0, 0, 0, 0, 1, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 1, 1, 0, 0, 1, 1, 0, 0],
        [0, 0, 0, 0, 1, 1, 0, 0, 0, 0],
        [0, 0, 0, 1, 0, 0, 1, 0, 0, 0],
        [0, 0, 0, 0, 1, 1, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      ]
    }
  ];

  function getTemplateForStageGroup(stageGroup, variantCounter) {
    var candidates = STAGE_TEMPLATES.filter(function (t) {
      return t.stageGroup === stageGroup;
    });
    return candidates[(variantCounter || 0) % candidates.length];
  }

  function isPegActive(template, r, c) {
    if (!template.activeMask) return true;
    return !!(template.activeMask[r] && template.activeMask[r][c]);
  }

  function countTargetPegs(template) {
    var N = template.gridSize;
    var count = 0;
    for (var r = 0; r < N; r++) {
      for (var c = 0; c < N; c++) {
        if (!isPegActive(template, r, c)) continue;
        if (template.guideMode === 'COLOR') {
          if (template.pattern[r][c] >= 0) count++;
        } else if (template.guideMode === 'SILHOUETTE') {
          if (template.silhouette[r][c] > 0) count++;
        } else {
          // Shaped board: count inner ring or half of active pegs for auto-sheet trigger (manual iron works anytime >=3 beads!)
          count++;
        }
      }
    }
    return count;
  }

  global.STAGES = {
    STAGE_TEMPLATES: STAGE_TEMPLATES,
    getTemplateForStageGroup: getTemplateForStageGroup,
    isPegActive: isPegActive,
    countTargetPegs: countTargetPegs
  };
})(window);
