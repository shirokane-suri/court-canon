// SPDX-License-Identifier: Apache-2.0
/**
 * CourtCanon — Static Linter & Right-Canonicalizer
 * 1) Validates `.canon` ASTs: court profile, node IDs, 8-neighbor directions, physical speed
 *    feasibility across plays, sequence branches, and coverages, screen timing sync,
 *    and PnR Decision-Tree coverage completeness.
 * 2) Canonicalizes plays to Right-Canonical form (`L* <-> R*`, `*_L <-> *_R`), alpha-renames
 *    roles (`O1..O5`, `D_O1..D_O5`), normalizes start time to `0.0s`, sorts tracks & object
 *    keys deterministically, and computes a 64-bit SHA-256 fingerprint (`cc_<16hex>`).
 */

import { DIR8_ANGLES, MIRROR_DIR8, MIRROR_NODE, NODES, resolveAnchor } from './court17.mjs';
import { buildTrajectory } from './geometry.mjs';
import { sha256Hex } from './sha256.mjs';

export const MAX_REALISTIC_SPEED_MPS = 7.8;
export const EMPTY_CANONICAL_HASH = 'cc_0000000000000000';

const LEFT_DIRS = new Set(['SIDE_L', 'SHADE_L', 'TRAIL_L']);
const RIGHT_DIRS = new Set(['SIDE_R', 'SHADE_R', 'TRAIL_R']);

function validateAnchor(anchor, line, label, diagnostics) {
  if (!anchor) return false;
  let ok = true;
  if (!NODES[anchor.node]) {
    diagnostics.push({
      severity: 'error',
      code: 'E001',
      line,
      message: `Unknown node '${anchor.node}' for ${label}`,
    });
    ok = false;
  }
  if (anchor.dir && DIR8_ANGLES[anchor.dir] === undefined) {
    diagnostics.push({
      severity: 'error',
      code: 'E002',
      line,
      message: `Unknown 8-neighbor direction '${anchor.dir}' for ${label}`,
    });
    ok = false;
  }
  return ok;
}

export function lintCanon(ast) {
  const diagnostics = [];
  const setupsByName = new Map(ast.setups.map((s) => [s.name, s]));

  if (ast.court && ast.court !== 'HalfCourt17') {
    diagnostics.push({
      severity: 'warning',
      code: 'W004',
      line: 1,
      message: `Court profile '${ast.court}' is not implemented in v0.1 runtime; falling back to HalfCourt17`,
    });
  }

  // 1. Validate setups
  for (const setup of ast.setups) {
    const usedNodes = new Set();
    for (const o of setup.offense) {
      if (validateAnchor(o.anchor, o.line, `offense '${o.role}'`, diagnostics)) {
        if (usedNodes.has(o.anchor.node)) {
          diagnostics.push({
            severity: 'warning',
            code: 'W001',
            line: o.line,
            message: `Node collision in setup '${setup.name}': multiple offense players at ${o.anchor.node}`,
          });
        } else {
          usedNodes.add(o.anchor.node);
        }
      }
    }
    for (const d of setup.defense) {
      validateAnchor(d.anchor, d.line, `defense '${d.role}'`, diagnostics);
    }
  }

  function buildSetupResolver(setup) {
    const posByActor = new Map();
    if (!setup) return () => null;
    for (const o of setup.offense) {
      if (NODES[o.anchor.node]) posByActor.set(o.role, resolveAnchor(o.anchor, 'tight'));
    }
    for (const d of setup.defense) {
      if (NODES[d.anchor.node]) posByActor.set(d.role, resolveAnchor(d.anchor, d.anchor.dist ?? 'tight'));
    }
    return (id) => posByActor.get(id) ?? null;
  }

  function validateAction(actor, act, timeSpec, screenTimes, resolvePos, recordScreen) {
    const dur =
      timeSpec && timeSpec.kind === 'interval'
        ? Math.max(0.05, timeSpec.end - timeSpec.start)
        : 0.8;

    if (act.kind === 'screen') {
      if (recordScreen) recordScreen(actor, timeSpec);
      validateAnchor(act.at, act.line, `screen by '${actor}'`, diagnostics);
      return;
    }

    if (act.kind === 'shoot' || act.kind === 'post') {
      validateAnchor(act.at, act.line, `${act.verb} by '${actor}'`, diagnostics);
      return;
    }

    if (act.kind === 'move' || act.kind === 'def_move') {
      const fromOk = validateAnchor(act.from, act.line, `${actor}.${act.verb} origin`, diagnostics);
      const toOk = validateAnchor(act.to, act.line, `${actor}.${act.verb} destination`, diagnostics);
      if (!fromOk || !toOk) return;

      for (const seg of act.path ?? []) {
        if (seg.kind === 'via') {
          for (const nid of seg.nodes ?? []) {
            if (!NODES[nid]) {
              diagnostics.push({
                severity: 'error',
                code: 'E001',
                line: act.line,
                message: `Unknown node '${nid}' in via(...) for ${actor}.${act.verb}`,
              });
            }
          }
        }
      }

      const p0 = resolveAnchor(act.from);
      const p1 = resolveAnchor(act.to);
      const traj = buildTrajectory(p0, p1, act.path, resolvePos);
      const reqSpeed = traj.lengthM / dur;
      if (reqSpeed > MAX_REALISTIC_SPEED_MPS) {
        diagnostics.push({
          severity: 'warning',
          code: 'W002',
          line: act.line,
          message: `${actor}.${act.verb} requires ${reqSpeed.toFixed(1)} m/s (${traj.lengthM.toFixed(1)}m in ${dur.toFixed(2)}s) — exceeds realistic speed (${MAX_REALISTIC_SPEED_MPS} m/s)`,
        });
      }

      if (screenTimes && timeSpec && timeSpec.kind === 'interval') {
        for (const seg of act.path ?? []) {
          if (seg.kind === 'past' || seg.kind === 'curl') {
            const anchorId = seg.kind === 'past' ? seg.anchor : seg.around;
            const scTime = screenTimes.get(anchorId);
            if (scTime && scTime.kind === 'interval' && timeSpec.start < scTime.start + 0.25) {
              diagnostics.push({
                severity: 'warning',
                code: 'W003',
                line: act.line,
                message: `Timing overlap warning: ${actor} uses screen '${anchorId}' at ${timeSpec.start}s before screen finishes setting (${scTime.start}s..${scTime.end}s)`,
              });
            }
          }
        }
      }
    }
  }

  // 2. Validate plays & timelines (including sequence branches)
  for (const play of ast.plays) {
    if (play.usingSetup && !setupsByName.has(play.usingSetup)) {
      diagnostics.push({
        severity: 'error',
        code: 'E003',
        line: play.line,
        message: `Play '${play.name}' references undefined setup '${play.usingSetup}'`,
      });
    }

    const setup = setupsByName.get(play.usingSetup) ?? ast.setups[0] ?? null;
    const screenTimes = new Map();
    const screenPositions = new Map();
    const coverageTags = new Set();
    let hasScreen = false;

    const baseResolvePos = buildSetupResolver(setup);
    const resolvePos = (id) => screenPositions.get(id) ?? baseResolvePos(id);

    const inspectTimeline = (tl) => {
      for (const tr of tl.tracks) {
        for (const item of tr.actions) {
          validateAction(tr.actor, item.action, item.timeSpec, screenTimes, resolvePos, (actor, ts) => {
            hasScreen = true;
            screenTimes.set(actor, ts);
            if (item.action.at && NODES[item.action.at.node]) {
              screenPositions.set(actor, resolveAnchor(item.action.at, 'tight'));
            }
          });
        }
      }

      for (const gate of tl.gates) {
        for (const br of gate.branches) {
          const lower = (br.tag || '').toLowerCase();
          if (lower.includes('drop') || lower.includes('under')) coverageTags.add('Drop/Under');
          if (lower.includes('hedge') || lower.includes('blitz') || lower.includes('show')) coverageTags.add('Hedge/Blitz');
          if (lower.includes('ice') || lower.includes('reject') || lower.includes('down')) coverageTags.add('Ice');
          if (lower.includes('switch')) coverageTags.add('Switch');
          if (br.body.kind === 'timeline') {
            inspectTimeline(br.body.timeline);
          } else if (br.body.kind === 'sequence') {
            for (const stmt of br.body.stmts) {
              validateAction(stmt.actor, stmt.action, null, screenTimes, resolvePos, null);
            }
          }
        }
      }
    };

    inspectTimeline(play.timeline);

    if (hasScreen && play.timeline.gates.length > 0) {
      const standard4 = ['Drop/Under', 'Hedge/Blitz', 'Ice', 'Switch'];
      const missing = standard4.filter((c) => !coverageTags.has(c));
      if (missing.length > 0 && missing.length < 4) {
        diagnostics.push({
          severity: 'info',
          code: 'I001',
          line: play.line,
          message: `Decision Tree coverage check for '${play.name}': uncovered PnR reactions → ${missing.join(', ')}`,
        });
      }
    }
  }

  // 3. Validate explicit defense coverages
  const defaultResolvePos = buildSetupResolver(ast.setups[0] ?? null);
  for (const cov of ast.coverages ?? []) {
    const inspectCovTimeline = (tl) => {
      for (const tr of tl.tracks) {
        for (const item of tr.actions) {
          validateAction(tr.actor, item.action, item.timeSpec, null, defaultResolvePos, null);
        }
      }
      for (const gate of tl.gates ?? []) {
        for (const br of gate.branches) {
          if (br.body.kind === 'timeline') {
            inspectCovTimeline(br.body.timeline);
          } else if (br.body.kind === 'sequence') {
            for (const stmt of br.body.stmts) {
              validateAction(stmt.actor, stmt.action, null, null, defaultResolvePos, null);
            }
          }
        }
      }
    };
    inspectCovTimeline(cov.timeline);
  }

  return diagnostics;
}

function mirrorAnchor(anchor) {
  if (!anchor) return anchor;
  return {
    node: MIRROR_NODE[anchor.node] ?? anchor.node,
    dir: anchor.dir ? (MIRROR_DIR8[anchor.dir] ?? anchor.dir) : null,
    dist: anchor.dist ?? null,
  };
}

function mirrorPath(pathSegs) {
  return (pathSegs ?? []).map((seg) => {
    if (seg.kind === 'arc') {
      const bend = seg.bend === 'left' ? 'right' : seg.bend === 'right' ? 'left' : seg.bend;
      return { ...seg, bend };
    }
    if (seg.kind === 'via') {
      return { ...seg, nodes: seg.nodes.map((n) => MIRROR_NODE[n] ?? n) };
    }
    return { ...seg };
  });
}

function mirrorAction(a) {
  if (!a) return a;
  if (a.kind === 'move' || a.kind === 'def_move') {
    return { ...a, from: mirrorAnchor(a.from), to: mirrorAnchor(a.to), path: mirrorPath(a.path) };
  }
  if (a.kind === 'screen' || a.kind === 'shoot' || a.kind === 'post') {
    return { ...a, at: mirrorAnchor(a.at) };
  }
  return a;
}

function mirrorCondition(cond) {
  if (!cond) return cond;
  if (cond.kind === 'compound') {
    const parts = cond.parts.map(mirrorCondition);
    return {
      ...cond,
      parts,
      text: parts.map((p, idx) => (idx === 0 ? p.text : `${cond.ops[idx - 1]} ${p.text}`)).join(' '),
    };
  }
  if (cond.kind === 'at') {
    const anchor = mirrorAnchor(cond.anchor);
    const aText = anchor.dir
      ? `${anchor.node}[${anchor.dir}${anchor.dist ? `, ${anchor.dist}` : ''}]`
      : anchor.node;
    return { ...cond, anchor, text: `${cond.actor} @ ${aText}` };
  }
  if (cond.kind === 'in_nodes') {
    const nodes = cond.nodes.map((n) => MIRROR_NODE[n] ?? n);
    return { ...cond, nodes, text: `${cond.actor} in {${nodes.join(', ')}}` };
  }
  if (cond.kind === 'call_pred') {
    const args = cond.args.map((arg) => (MIRROR_NODE[arg] ? MIRROR_NODE[arg] : arg));
    return { ...cond, args, text: `${cond.actor}.${cond.method}(${args.join(', ')})` };
  }
  return cond;
}

function mirrorTimeline(tl) {
  return {
    ...tl,
    tracks: tl.tracks.map((tr) => ({
      ...tr,
      actions: tr.actions.map((it) => ({
        ...it,
        action: mirrorAction(it.action),
      })),
    })),
    gates: tl.gates.map((g) => ({
      ...g,
      branches: g.branches.map((br) => ({
        ...br,
        cond: mirrorCondition(br.cond),
        body:
          br.body.kind === 'timeline'
            ? { kind: 'timeline', timeline: mirrorTimeline(br.body.timeline) }
            : {
                kind: 'sequence',
                stmts: br.body.stmts.map((s) => ({
                  ...s,
                  action: mirrorAction(s.action),
                })),
              },
      })),
    })),
  };
}

function mirrorSetup(setup) {
  if (!setup) return null;
  return {
    ...setup,
    offense: setup.offense.map((o) => ({ ...o, anchor: mirrorAnchor(o.anchor) })),
    defense: setup.defense.map((d) => ({ ...d, anchor: mirrorAnchor(d.anchor) })),
  };
}

function round3(n) {
  return Math.round(Number(n) * 1000) / 1000;
}

function canonicalJsonStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalJsonStringify).join(',') + ']';
  }
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return '{' + keys.map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(value[k])}`).join(',') + '}';
}

function buildAlphaRoleMap(setup, play) {
  const map = new Map();
  let offCount = 0;
  let defCount = 0;

  const assignOff = (role) => {
    if (!role || map.has(role)) return;
    offCount += 1;
    map.set(role, `O${offCount}`);
  };

  const assignDef = (role) => {
    if (!role || map.has(role)) return;
    if (role.startsWith('D_')) {
      const off = role.slice(2);
      if (map.has(off)) {
        map.set(role, `D_${map.get(off)}`);
        return;
      }
    }
    defCount += 1;
    map.set(role, `D${defCount}`);
  };

  if (setup) {
    // Ball-holder first for alpha-renaming determinism, then remaining offense in setup order
    const ballOwner = setup.offense.find((o) => o.hasBall);
    if (ballOwner) assignOff(ballOwner.role);
    for (const o of setup.offense) assignOff(o.role);
    for (const d of setup.defense) assignDef(d.role);
  }

  for (const p of play.params ?? []) {
    if (p.startsWith('D_')) assignDef(p);
    else assignOff(p);
  }

  const scanTimeline = (tl) => {
    for (const tr of tl.tracks) {
      if (tr.actor.startsWith('D_')) assignDef(tr.actor);
      else assignOff(tr.actor);
    }
    for (const g of tl.gates) {
      for (const tgt of g.targets) {
        if (tgt.startsWith('D_')) assignDef(tgt);
        else assignOff(tgt);
      }
      for (const br of g.branches) {
        if (br.body.kind === 'timeline') scanTimeline(br.body.timeline);
        else if (br.body.kind === 'sequence') {
          for (const s of br.body.stmts) {
            if (s.actor.startsWith('D_')) assignDef(s.actor);
            else assignOff(s.actor);
          }
        }
      }
    }
  };
  scanTimeline(play.timeline);

  return (role) => (role ? (map.get(role) ?? role) : role);
}

function normalizeAnchorForHash(a) {
  if (!a) return null;
  return { node: a.node, dir: a.dir ?? null, dist: a.dist ?? null };
}

function normalizeTimeForHash(ts, baseStart) {
  if (ts.kind === 'interval') {
    return { kind: 'interval', start_s: round3(ts.start - baseStart), end_s: round3(ts.end - baseStart) };
  }
  return { kind: ts.kind, actor: ts.actor, event: ts.event, offset_s: round3(ts.offset ?? 0) };
}

function normalizePathForHash(pathSegs, mapRole) {
  return (pathSegs ?? [{ kind: 'line' }]).map((seg) => {
    if (seg.kind === 'past') return { kind: 'past', anchor: mapRole(seg.anchor), side: seg.side, clearance: seg.clearance ?? 'tight' };
    if (seg.kind === 'curl') return { kind: 'curl', around: mapRole(seg.around), clearance: seg.clearance ?? 'tight' };
    if (seg.kind === 'fade') return { kind: 'fade', away: mapRole(seg.away) };
    if (seg.kind === 'arc') return { kind: 'arc', bend: seg.bend, radius: seg.radius ?? 'tight' };
    if (seg.kind === 'via') return { kind: 'via', nodes: [...(seg.nodes ?? [])] };
    return { kind: 'line' };
  });
}

function normalizeActionForHash(act, mapRole) {
  const out = { kind: act.kind };
  if (act.verb != null) out.verb = act.verb;
  if (act.from != null) out.from = normalizeAnchorForHash(act.from);
  if (act.to != null) out.to = typeof act.to === 'string' ? mapRole(act.to) : normalizeAnchorForHash(act.to);
  if (act.path != null) out.path = normalizePathForHash(act.path, mapRole);
  if (act.on != null) out.on = mapRole(act.on);
  if (act.at != null) out.at = normalizeAnchorForHash(act.at);
  if (act.arc != null) out.arc = act.arc;
  if (act.points != null) out.points = act.points;
  if (act.vs != null) out.vs = mapRole(act.vs);
  if (act.target != null) out.target = mapRole(act.target);
  if (act.dir != null) out.dir = act.dir;
  if (act.a != null) out.a = mapRole(act.a);
  if (act.b != null) out.b = mapRole(act.b);
  if (act.targetPlay != null) out.target_play = act.targetPlay;
  if (act.args != null) out.args = act.args.map(mapRole);
  return out;
}

function normalizeCondForHash(cond, mapRole) {
  if (!cond) return null;
  if (cond.kind === 'else') return { kind: 'else' };
  if (cond.kind === 'compound') {
    return { kind: 'compound', ops: [...cond.ops], parts: cond.parts.map((p) => normalizeCondForHash(p, mapRole)) };
  }
  if (cond.kind === 'at') return { kind: 'at', actor: mapRole(cond.actor), anchor: normalizeAnchorForHash(cond.anchor) };
  if (cond.kind === 'in_nodes') return { kind: 'in_nodes', actor: mapRole(cond.actor), nodes: [...cond.nodes].sort() };
  if (cond.kind === 'prop_cmp') return { kind: 'prop_cmp', actor: mapRole(cond.actor), prop: cond.prop, op: cond.op, val: cond.val };
  if (cond.kind === 'call_pred') {
    return {
      kind: 'call_pred',
      actor: mapRole(cond.actor),
      method: cond.method,
      args: cond.args.map((arg) => {
        const m = arg.match(/^([^:]+):\s*(.+)$/);
        return m ? `${m[1].trim()}: ${mapRole(m[2].trim())}` : mapRole(arg);
      }),
    };
  }
  if (cond.kind === 'fn_pred') return { kind: 'fn_pred', fn: cond.fn, args: cond.args.map(mapRole) };
  return { kind: cond.kind, name: cond.name ?? null };
}

function normalizeTimelineForHash(tl, baseStart, mapRole) {
  const tracks = tl.tracks
    .map((tr) => ({
      actor: mapRole(tr.actor),
      actions: tr.actions.map((it) => {
        const ts = normalizeTimeForHash(it.timeSpec, baseStart);
        if (ts.actor) ts.actor = mapRole(ts.actor);
        return { time: ts, action: normalizeActionForHash(it.action, mapRole) };
      }),
    }))
    .sort((a, b) => a.actor.localeCompare(b.actor));

  const gates = tl.gates.map((g) => {
    const ts = normalizeTimeForHash(g.timeSpec, baseStart);
    if (ts.actor) ts.actor = mapRole(ts.actor);
    return {
      time: ts,
      targets: g.targets.map(mapRole).sort(),
      branches: g.branches.map((br) => ({
        kind: br.kind,
        condition: normalizeCondForHash(br.cond, mapRole),
        body:
          br.body.kind === 'timeline'
            ? { kind: 'timeline', timeline: normalizeTimelineForHash(br.body.timeline, baseStart, mapRole) }
            : {
                kind: 'sequence',
                stmts: br.body.stmts.map((s) => ({
                  actor: mapRole(s.actor),
                  action: normalizeActionForHash(s.action, mapRole),
                })),
              },
      })),
    };
  });

  return {
    start_s: round3(tl.start - baseStart),
    end_s: round3(tl.end - baseStart),
    tracks,
    gates,
  };
}

/**
 * Produces the Right-Canonical form of the selected play (mirroring if strong-side starts left)
 * along with its deterministic 64-bit SHA-256 structural fingerprint (`cc_<16hex>`).
 */
export function canonicalizeCanon(ast, playName = null) {
  const play = playName ? ast.plays.find((p) => p.name === playName) : ast.plays[0];
  if (!play) return { mirrored: false, hash: EMPTY_CANONICAL_HASH, canonicalPlay: null };

  const setup = ast.setups.find((s) => s.name === play.usingSetup) ?? ast.setups[0] ?? null;
  let strongX = 0;
  if (setup) {
    const ball = setup.offense.find((o) => o.hasBall);
    if (ball && NODES[ball.anchor.node]) {
      strongX = NODES[ball.anchor.node].x;
    }
  }
  // If ball is centered (TOP/NAIL), inspect first screen direction or first lateral move
  if (Math.abs(strongX) < 0.1) {
    outer: for (const tr of play.timeline.tracks) {
      for (const it of tr.actions) {
        if (it.action.kind === 'screen' && it.action.at?.dir) {
          if (LEFT_DIRS.has(it.action.at.dir)) {
            strongX = -1;
            break outer;
          }
          if (RIGHT_DIRS.has(it.action.at.dir)) {
            strongX = 1;
            break outer;
          }
        }
      }
    }
  }
  if (Math.abs(strongX) < 0.1) {
    outer2: for (const tr of play.timeline.tracks) {
      for (const it of tr.actions) {
        if (it.action.kind === 'move' && it.action.to && NODES[it.action.to.node]) {
          const x = NODES[it.action.to.node].x;
          if (Math.abs(x) >= 0.1) {
            strongX = x;
            break outer2;
          }
        }
      }
    }
  }

  const shouldMirror = strongX < -0.1;
  const canonicalPlay = shouldMirror
    ? { ...play, timeline: mirrorTimeline(play.timeline) }
    : play;
  const canonicalSetup = shouldMirror ? mirrorSetup(setup) : setup;

  const mapRole = buildAlphaRoleMap(canonicalSetup, canonicalPlay);
  const baseStart = canonicalPlay.timeline.start;

  const normalizedSetup = canonicalSetup
    ? {
        offense: canonicalSetup.offense
          .map((o) => ({
            role: mapRole(o.role),
            anchor: normalizeAnchorForHash(o.anchor),
            has_ball: Boolean(o.hasBall),
          }))
          .sort((a, b) => a.role.localeCompare(b.role)),
        defense: canonicalSetup.defense
          .map((d) => ({
            role: mapRole(d.role),
            anchor: normalizeAnchorForHash(d.anchor),
            posture: d.posture ?? 'set',
          }))
          .sort((a, b) => a.role.localeCompare(b.role)),
      }
    : null;

  const canonicalPayload = {
    canon_hash_v: 1,
    court: ast.court ?? 'HalfCourt17',
    setup: normalizedSetup,
    timeline: normalizeTimelineForHash(canonicalPlay.timeline, baseStart, mapRole),
  };

  const digest = sha256Hex(canonicalJsonStringify(canonicalPayload));

  return {
    mirrored: shouldMirror,
    hash: `cc_${digest.slice(0, 16)}`,
    canonicalPlay,
  };
}
