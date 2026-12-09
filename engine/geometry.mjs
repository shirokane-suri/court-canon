// SPDX-License-Identifier: Apache-2.0
/**
 * CourtCanon — Trajectory & Spline Geometry Engine
 * Converts discrete topological PathSeg chains (`line`, `arc`, `past(over|under|outside|inside)`,
 * `curl`, `fade`, `via`) into arc-length-parameterized smooth 2D curves in FIBA court meters.
 */

import { COURT_HEIGHT_M, COURT_WIDTH_M, RIM_POS, clamp, nodePos, rimUnitVector } from './court17.mjs';

function dist(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function clampCourt(pt) {
  return {
    x: clamp(pt.x, -COURT_WIDTH_M / 2 + 0.35, COURT_WIDTH_M / 2 - 0.35),
    y: clamp(pt.y, 0.35, COURT_HEIGHT_M - 0.35),
  };
}

/**
 * Evaluates a centripetal Catmull-Rom spline through `pts` into dense samples.
 */
function sampleCatmullRom(pts, samplesPerSpan = 20) {
  if (pts.length <= 1) return pts.slice();
  if (pts.length === 2) {
    const out = [];
    for (let i = 0; i <= samplesPerSpan; i++) {
      const u = i / samplesPerSpan;
      out.push({
        x: pts[0].x + (pts[1].x - pts[0].x) * u,
        y: pts[0].y + (pts[1].y - pts[0].y) * u,
      });
    }
    return out;
  }

  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const steps = i === pts.length - 2 ? samplesPerSpan : samplesPerSpan - 1;
    for (let s = 0; s <= steps; s++) {
      const t = s / samplesPerSpan;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        ((2 * p1.x) +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        ((2 * p1.y) +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.push(clampCourt({ x, y }));
    }
  }
  return out;
}

/**
 * Computes topological pass-by waypoint(s) around `anchorPt` for `past(...)` or `curl(...)`.
 * Tight clearance (0.62m) creates an authentic shoulder-to-shoulder rub off the screener.
 */
function computePassByPoints(start, end, anchorPt, side, clearance = 'tight', isCurl = false) {
  const offsetM = clearance === 'wide' ? 1.25 : 0.62;
  const uRim = rimUnitVector(anchorPt); // points toward RIM
  const rPerp = { x: -uRim.y, y: uRim.x }; // court right when facing rim

  if (side === 'under') {
    // Duck underneath (rim-side of) the screener
    const underM = clearance === 'wide' ? 1.35 : 0.95;
    return [clampCourt({
      x: anchorPt.x + uRim.x * underM,
      y: anchorPt.y + uRim.y * underM,
    })];
  }
  if (side === 'over') {
    // Fight tightly over the top (away from rim) of the screener
    const overM = clearance === 'wide' ? 1.15 : 0.65;
    return [clampCourt({
      x: anchorPt.x - uRim.x * overM,
      y: anchorPt.y - uRim.y * overM,
    })];
  }

  // `outside` / `inside`: perpendicular to start->end, picking away-from-rim (outside) vs rim/center-side (inside)
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const segLen = Math.hypot(dx, dy) || 1;
  const dirUnit = { x: dx / segLen, y: dy / segLen };
  const n1 = { x: -dy / segLen, y: dx / segLen };
  const n2 = { x: dy / segLen, y: -dx / segLen };

  const d1Rim = Math.hypot(anchorPt.x + n1.x - RIM_POS.x, anchorPt.y + n1.y - RIM_POS.y);
  const d2Rim = Math.hypot(anchorPt.x + n2.x - RIM_POS.x, anchorPt.y + n2.y - RIM_POS.y);

  let outVec;
  let inVec;
  if (Math.abs(d1Rim - d2Rim) < 0.05) {
    // Symmetric center screen: pick court-right (+x) as outside, court-left (-x) as inside
    outVec = n1.x >= n2.x ? n1 : n2;
    inVec = n1.x >= n2.x ? n2 : n1;
  } else {
    outVec = d1Rim >= d2Rim ? n1 : n2;
    inVec = d1Rim >= d2Rim ? n2 : n1;
  }
  const chosen = side === 'inside' ? inVec : outVec;

  if (Math.hypot(chosen.x, chosen.y) < 1e-3) {
    return [clampCourt({ x: anchorPt.x + rPerp.x * offsetM, y: anchorPt.y + rPerp.y * offsetM })];
  }

  const rubPt = clampCourt({
    x: anchorPt.x + chosen.x * offsetM,
    y: anchorPt.y + chosen.y * offsetM,
  });

  if (isCurl) {
    // Tight 2-point shoulder wrap: brush the outside shoulder, then curl sharply toward the rim/exit
    const entryPt = clampCourt({
      x: anchorPt.x + chosen.x * offsetM - dirUnit.x * 0.45,
      y: anchorPt.y + chosen.y * offsetM - dirUnit.y * 0.45,
    });
    const toEndDx = end.x - anchorPt.x;
    const toEndDy = end.y - anchorPt.y;
    const toEndLen = Math.hypot(toEndDx, toEndDy) || 1;
    const exitPt = clampCourt({
      x: anchorPt.x + (toEndDx / toEndLen) * 0.85 + chosen.x * (offsetM * 0.45),
      y: anchorPt.y + (toEndDy / toEndLen) * 0.85 + chosen.y * (offsetM * 0.45),
    });
    return [entryPt, rubPt, exitPt];
  }

  return [rubPt];
}

/**
 * Builds an arc-length-parameterized curve from `start` to `end` following `pathSegs`.
 * `resolveActorPos(actorId)` resolves dynamic anchor positions (like screener `S`).
 */
export function buildTrajectory(start, end, pathSegs, resolveActorPos) {
  const segs = Array.isArray(pathSegs) && pathSegs.length > 0 ? pathSegs : [{ kind: 'line' }];
  const waypoints = [start];

  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    const prev = waypoints[waypoints.length - 1];

    if (seg.kind === 'line') {
      continue;
    }

    if (seg.kind === 'via') {
      for (const nid of seg.nodes ?? []) {
        try {
          waypoints.push(nodePos(nid));
        } catch (_) {}
      }
      continue;
    }

    if (seg.kind === 'past' || seg.kind === 'curl') {
      const anchorId = seg.kind === 'past' ? seg.anchor : seg.around;
      const anchorPt = resolveActorPos?.(anchorId) ?? {
        x: (prev.x + end.x) * 0.5,
        y: (prev.y + end.y) * 0.5,
      };
      const side = seg.kind === 'past' ? (seg.side ?? 'outside') : 'outside';
      const wps = computePassByPoints(prev, end, anchorPt, side, seg.clearance ?? 'tight', seg.kind === 'curl');
      for (const wp of wps) waypoints.push(wp);
      continue;
    }

    if (seg.kind === 'arc') {
      const mid = { x: (prev.x + end.x) * 0.5, y: (prev.y + end.y) * 0.5 };
      const dx = end.x - prev.x;
      const dy = end.y - prev.y;
      const L = Math.hypot(dx, dy) || 1;
      const amp = (seg.radius === 'wide' ? 0.34 : 0.20) * Math.max(L, 2.2);

      // Candidate perpendiculars in CourtCanon Y-down coordinates (y=0 baseline, +x = right facing rim).
      // Travelling along (dx, dy): player's RIGHT (+90° CW in Y-down) is (-dy/L, dx/L), matching court17.mjs;
      // player's LEFT (-90° CCW in Y-down) is (dy/L, -dx/L).
      const rightN = { x: -dy / L, y: dx / L };
      const leftN = { x: dy / L, y: -dx / L };

      let bendVec;
      if (seg.bend === 'left') {
        bendVec = leftN;
      } else if (seg.bend === 'right') {
        bendVec = rightN;
      } else {
        // `out` = away from rim (stays outside 3P arc!), `in` = toward rim
        const dL = Math.hypot(mid.x + leftN.x - RIM_POS.x, mid.y + leftN.y - RIM_POS.y);
        const dR = Math.hypot(mid.x + rightN.x - RIM_POS.x, mid.y + rightN.y - RIM_POS.y);
        bendVec = seg.bend === 'in' ? (dL < dR ? leftN : rightN) : (dL >= dR ? leftN : rightN);
      }

      waypoints.push(clampCourt({
        x: mid.x + bendVec.x * amp,
        y: mid.y + bendVec.y * amp,
      }));
      continue;
    }

    if (seg.kind === 'fade') {
      const awayPt = resolveActorPos?.(seg.away) ?? RIM_POS;
      const mid = { x: (prev.x + end.x) * 0.5, y: (prev.y + end.y) * 0.5 };
      const vx = mid.x - awayPt.x;
      const vy = mid.y - awayPt.y;
      const vl = Math.hypot(vx, vy) || 1;
      waypoints.push(clampCourt({
        x: mid.x + (vx / vl) * 1.15,
        y: mid.y + (vy / vl) * 1.15,
      }));
    }
  }

  waypoints.push(end);

  // Deduplicate near-identical consecutive points
  const clean = [waypoints[0]];
  for (let i = 1; i < waypoints.length; i++) {
    if (dist(clean[clean.length - 1], waypoints[i]) > 0.08) {
      clean.push(waypoints[i]);
    }
  }
  if (clean.length === 1) clean.push(end);

  const isStraight = clean.length === 2;
  const samples = sampleCatmullRom(clean, isStraight ? 10 : 22);

  // Build cumulative arc-length table
  const cumLen = [0];
  let totalLen = 0;
  for (let i = 1; i < samples.length; i++) {
    totalLen += dist(samples[i - 1], samples[i]);
    cumLen.push(totalLen);
  }

  const sampleAt = (uRaw) => {
    const u = clamp(uRaw, 0, 1);
    if (totalLen < 1e-4) return { x: end.x, y: end.y };
    const target = u * totalLen;
    let lo = 0;
    let hi = cumLen.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cumLen[mid] <= target) lo = mid;
      else hi = mid;
    }
    const span = cumLen[hi] - cumLen[lo];
    const frac = span > 1e-6 ? (target - cumLen[lo]) / span : 0;
    return {
      x: samples[lo].x + (samples[hi].x - samples[lo].x) * frac,
      y: samples[lo].y + (samples[hi].y - samples[lo].y) * frac,
    };
  };

  return {
    waypoints: clean,
    samples,
    lengthM: totalLen,
    isCurved: !isStraight,
    sampleAt,
  };
}

/**
 * Checks whether a defender at `defPt` intercepts a flat pass segment `from -> to`.
 */
export function passInterceptionDistance(from, to, defPt) {
  const abx = to.x - from.x;
  const aby = to.y - from.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-4) return Infinity;
  const t = ((defPt.x - from.x) * abx + (defPt.y - from.y) * aby) / lenSq;
  if (t <= 0.14 || t >= 0.88) return Infinity;
  const px = from.x + abx * t;
  const py = from.y + aby * t;
  return Math.hypot(defPt.x - px, defPt.y - py);
}
