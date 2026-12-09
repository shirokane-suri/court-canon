// SPDX-License-Identifier: Apache-2.0
/**
 * CourtCanon — HalfCourt17 Spatial Graph & Rim-Relative 8-Neighbor Geometry
 *
 * Coordinate System (FIBA meters, top-down Y-down):
 *   - x ∈ [-7.5, +7.5]: +x is court-RIGHT when facing the rim from TOP (RS, RW, RC)
 *   - y ∈ [ 0.0, 14.0]: y = 0 is the baseline, rim at (0.0, 1.575), +y extends toward half-court
 */

export const COURT_WIDTH_M = 15.0;
export const COURT_HEIGHT_M = 14.0;
export const RIM_POS = Object.freeze({ x: 0.0, y: 1.575 });
export const THREE_PT_RADIUS_M = 6.75;
export const THREE_PT_CORNER_X_M = 6.6;
export const PAINT_HALF_WIDTH_M = 2.45;
export const PAINT_DEPTH_M = 5.8;

export const NODES = Object.freeze({
  TOP:  { id: 'TOP',  nameJa: 'トップ',          nameEn: 'Top of Key',         zone: '3P',    x:  0.0, y: 8.4 },
  LS:   { id: 'LS',   nameJa: '左スロット',      nameEn: 'Left Slot',          zone: '3P',    x: -3.2, y: 7.6 },
  RS:   { id: 'RS',   nameJa: '右スロット',      nameEn: 'Right Slot',         zone: '3P',    x:  3.2, y: 7.6 },
  LW:   { id: 'LW',   nameJa: '左ウイング',      nameEn: 'Left Wing',          zone: '3P',    x: -6.2, y: 4.8 },
  RW:   { id: 'RW',   nameJa: '右ウイング',      nameEn: 'Right Wing',         zone: '3P',    x:  6.2, y: 4.8 },
  LC:   { id: 'LC',   nameJa: '左コーナー',      nameEn: 'Left Corner',        zone: '3P',    x: -6.8, y: 1.1 },
  RC:   { id: 'RC',   nameJa: '右コーナー',      nameEn: 'Right Corner',       zone: '3P',    x:  6.8, y: 1.1 },
  NAIL: { id: 'NAIL', nameJa: 'ネイル',          nameEn: 'Nail (FT Center)',   zone: 'MID',   x:  0.0, y: 5.8 },
  LE:   { id: 'LE',   nameJa: '左エルボー',      nameEn: 'Left Elbow',         zone: 'MID',   x: -2.45, y: 5.8 },
  RE:   { id: 'RE',   nameJa: '右エルボー',      nameEn: 'Right Elbow',        zone: 'MID',   x:  2.45, y: 5.8 },
  LSC:  { id: 'LSC',  nameJa: '左ショートコーナー', nameEn: 'Left Short Corner', zone: 'MID',   x: -4.5, y: 2.3 },
  RSC:  { id: 'RSC',  nameJa: '右ショートコーナー', nameEn: 'Right Short Corner', zone: 'MID',  x:  4.5, y: 2.3 },
  LB:   { id: 'LB',   nameJa: '左ローブロック',   nameEn: 'Left Low Block',     zone: 'PAINT', x: -2.45, y: 2.2 },
  RB:   { id: 'RB',   nameJa: '右ローブロック',   nameEn: 'Right Low Block',    zone: 'PAINT', x:  2.45, y: 2.2 },
  LD:   { id: 'LD',   nameJa: '左ダンカー',      nameEn: 'Left Dunker Spot',   zone: 'PAINT', x: -1.5, y: 1.25 },
  RD:   { id: 'RD',   nameJa: '右ダンカー',      nameEn: 'Right Dunker Spot',  zone: 'PAINT', x:  1.5, y: 1.25 },
  RIM:  { id: 'RIM',  nameJa: 'リム',            nameEn: 'Rim',                zone: 'RIM',   x:  0.0, y: 1.575 },
});

export const MOVE_EDGES = Object.freeze([
  ['LC', 'LW'], ['LW', 'LS'], ['LS', 'TOP'], ['TOP', 'RS'], ['RS', 'RW'], ['RW', 'RC'],
  ['LC', 'LSC'], ['LSC', 'LW'], ['LSC', 'LB'], ['LSC', 'LD'],
  ['RC', 'RSC'], ['RSC', 'RW'], ['RSC', 'RB'], ['RSC', 'RD'],
  ['LW', 'LE'], ['LS', 'LE'], ['TOP', 'NAIL'], ['RS', 'RE'], ['RW', 'RE'],
  ['LE', 'NAIL'], ['NAIL', 'RE'], ['LE', 'LB'], ['RE', 'RB'], ['NAIL', 'RIM'],
  ['LB', 'LD'], ['LD', 'RIM'], ['RIM', 'RD'], ['RD', 'RB'],
  ['LB', 'RIM'], ['RB', 'RIM'], ['LE', 'RIM'], ['RE', 'RIM'],
]);

/**
 * Rim-relative 8-neighbor ring angles in radians relative to `u_rim = normalize(RIM - node)`.
 * Looking from node toward RIM:
 *   0°   = RIM (directly between node and hoop)
 *  -45°  = SHADE_L (left of rim line -> forces drive right)
 *  +45°  = SHADE_R (right of rim line -> forces drive left)
 *  -90°  = SIDE_L
 *  +90°  = SIDE_R
 * -135°  = TRAIL_L
 *  180°  = TRAIL (directly behind node away from rim)
 * +135°  = TRAIL_R
 */
export const DIR8_ANGLES = Object.freeze({
  RIM:      0,
  SHADE_L: -Math.PI / 4,
  SHADE_R:  Math.PI / 4,
  SIDE_L:  -Math.PI / 2,
  SIDE_R:   Math.PI / 2,
  TRAIL_L: -3 * Math.PI / 4,
  TRAIL:    Math.PI,
  TRAIL_R:  3 * Math.PI / 4,
});

export const DIR8_LIST = Object.freeze([
  'RIM', 'SHADE_R', 'SIDE_R', 'TRAIL_R', 'TRAIL', 'TRAIL_L', 'SIDE_L', 'SHADE_L',
]);

export const DIST_METERS = Object.freeze({
  tight: 0.85,
  gap:   1.75,
  sag:   2.85,
  help:  2.85,
});

export const MIRROR_NODE = Object.freeze({
  TOP: 'TOP', NAIL: 'NAIL', RIM: 'RIM',
  LS: 'RS', RS: 'LS',
  LW: 'RW', RW: 'LW',
  LC: 'RC', RC: 'LC',
  LE: 'RE', RE: 'LE',
  LSC: 'RSC', RSC: 'LSC',
  LB: 'RB', RB: 'LB',
  LD: 'RD', RD: 'LD',
});

export const MIRROR_DIR8 = Object.freeze({
  RIM: 'RIM', TRAIL: 'TRAIL',
  SHADE_L: 'SHADE_R', SHADE_R: 'SHADE_L',
  SIDE_L: 'SIDE_R', SIDE_R: 'SIDE_L',
  TRAIL_L: 'TRAIL_R', TRAIL_R: 'TRAIL_L',
});

export function nodePos(nodeId) {
  const n = NODES[nodeId];
  if (!n) throw new Error(`Unknown HalfCourt17 node: ${nodeId}`);
  return { x: n.x, y: n.y };
}

/**
 * Unit vector pointing from `pt` toward the Rim (0° reference axis).
 * If `pt` is at the rim itself, defaults to (0, +1) facing out toward TOP.
 */
export function rimUnitVector(pt) {
  const dx = RIM_POS.x - pt.x;
  const dy = RIM_POS.y - pt.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return { x: 0, y: 1 };
  return { x: dx / len, y: dy / len };
}

/**
 * Resolves a Rim-Relative 8-Neighbor anchor `Node[Dir8, dist]` (or plain `Node`)
 * into continuous FIBA court meters `(x, y)`.
 */
export function resolveAnchor(anchor, defaultDist = 'tight') {
  if (!anchor) return { x: 0, y: 5.8 };
  if (typeof anchor === 'string') {
    return nodePos(anchor);
  }
  const base = nodePos(anchor.node);
  if (!anchor.dir) return base;
  const u = rimUnitVector(base);
  const theta = DIR8_ANGLES[anchor.dir] ?? 0;
  // Screen/court coordinates: y increases downward from baseline (y=0) toward TOP (y=8.4).
  // Looking from TOP (0, 8.4) toward RIM (0, 1.575), u = (0, -1).
  // Player's RIGHT when facing RIM is +x (court-right = RS/RW/RC)!
  // Let right-hand perpendicular to u=(ux, uy) be r = (-uy, ux):
  //   for u = (0, -1) => r = (+1, 0) (court right! matches SIDE_R = +90°!).
  const r = { x: -u.y, y: u.x };
  const dirVec = {
    x: u.x * Math.cos(theta) + r.x * Math.sin(theta),
    y: u.y * Math.cos(theta) + r.y * Math.sin(theta),
  };
  const distM = DIST_METERS[anchor.dist ?? defaultDist] ?? DIST_METERS.tight;
  return {
    x: clamp(base.x + dirVec.x * distM, -COURT_WIDTH_M / 2 + 0.35, COURT_WIDTH_M / 2 - 0.35),
    y: clamp(base.y + dirVec.y * distM, 0.35, COURT_HEIGHT_M - 0.35),
  };
}

/**
 * Returns all 8 Rim-Relative satellite points around a node (for visualization).
 */
export function ringPointsAround(nodeId, dist = 'tight') {
  return DIR8_LIST.map((dir) => ({
    dir,
    ...resolveAnchor({ node: nodeId, dir, dist }),
  }));
}

/**
 * Quantizes any continuous FIBA court coordinate `(x, y)` back into the closest idiomatic
 * HalfCourt17 `Node` or Rim-Relative 8-Neighbor `Node[Dir8, dist]` anchor.
 * Used when materializing auto-generated defense paths into clean, editable `.canon` DSL.
 */
export function quantizeToAnchor(pt) {
  let bestNode = 'NAIL';
  let bestNodeDist = Infinity;
  for (const n of Object.values(NODES)) {
    const d = Math.hypot(pt.x - n.x, pt.y - n.y);
    if (d < bestNodeDist) {
      bestNodeDist = d;
      bestNode = n.id;
    }
  }
  if (bestNodeDist <= 0.45) {
    return { node: bestNode, dir: null, dist: null };
  }

  let bestAnchor = { node: bestNode, dir: 'RIM', dist: 'tight' };
  let bestErr = bestNodeDist;
  for (const distBand of ['tight', 'gap', 'sag']) {
    for (const dir of DIR8_LIST) {
      const cand = { node: bestNode, dir, dist: distBand };
      const resolved = resolveAnchor(cand, distBand);
      const err = Math.hypot(pt.x - resolved.x, pt.y - resolved.y);
      if (err < bestErr) {
        bestErr = err;
        bestAnchor = cand;
      }
    }
  }
  return bestAnchor;
}

export function zoneAtPoint(pt) {
  if (Math.hypot(pt.x - RIM_POS.x, pt.y - RIM_POS.y) <= 1.25) return 'RIM';
  if (Math.abs(pt.x) <= PAINT_HALF_WIDTH_M && pt.y <= PAINT_DEPTH_M) return 'PAINT';
  const distRim = Math.hypot(pt.x - RIM_POS.x, pt.y - RIM_POS.y);
  if (Math.abs(pt.x) >= THREE_PT_CORNER_X_M && pt.y <= 3.0) return '3P';
  if (distRim >= THREE_PT_RADIUS_M) return '3P';
  return 'MID';
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
