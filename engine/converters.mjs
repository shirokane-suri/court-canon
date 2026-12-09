// SPDX-License-Identifier: Apache-2.0
/**
 * CourtCanon — Official OSS Interchange Converters
 *
 * Implements the 2-layer cross-platform interchange pipeline:
 *   Layer 1: CourtCanon IR    (`court-canon-ir/0.1`)    — Semantic & Normalized Interchange Model
 *   Layer 2: CourtCanon Trace (`court-canon-trace/0.1`) — Pre-resolved Playback & Telemetry Model
 *
 * Converters:
 *   1. canonToIr(source)             : .canon DSL -> CourtCanon IR JSON (+ diagnostics)
 *   2. irToCanon(ir)                 : CourtCanon IR JSON -> formatted .canon DSL (lossless round-trip!)
 *   3. irToTrace(ir, opts)           : CourtCanon IR JSON -> CourtCanon Trace JSON (for thin renderers)
 *   4. irToMermaid(ir, opts)         : CourtCanon IR JSON -> Mermaid Decision Tree diagram
 *   5. generateDefenseCoverage(ir)   : Auto-synthesizes editable `.canon` defense `coverage` scaffold
 *   6. sampleTrace(trace, t)         : Interpolates any timestamp `t` purely from Layer 2 Trace JSON
 */

import { COURT_HEIGHT_M, COURT_WIDTH_M, RIM_POS } from './court17.mjs';
import { compileSimulation, extractDecisionTree, sampleFrame } from './interpreter.mjs';
import { EMPTY_CANONICAL_HASH, canonicalizeCanon, lintCanon } from './linter.mjs';
import { parseCanon } from './parser.mjs';

export const IR_SCHEMA_VERSION = 'court-canon-ir/0.1';
export const TRACE_SCHEMA_VERSION = 'court-canon-trace/0.1';

// ============================================================================
// 1. canonToIr: `.canon` DSL -> Layer 1 CourtCanon IR (`court-canon-ir/0.1`)
// ============================================================================

function stripActionToIr(act) {
  const clean = { kind: act.kind };
  if (act.verb != null) clean.verb = act.verb;
  if (act.from != null) clean.from = stripAnchor(act.from);
  if (act.to != null) clean.to = typeof act.to === 'string' ? act.to : stripAnchor(act.to);
  if (act.path != null) clean.path = act.path.map((s) => ({ ...s }));
  if (act.on != null) clean.on = act.on;
  if (act.at != null) clean.at = stripAnchor(act.at);
  if (act.arc != null) clean.arc = act.arc;
  if (act.points != null) clean.points = act.points;
  if (act.vs != null) clean.vs = act.vs;
  if (act.target != null) clean.target = act.target;
  if (act.dir != null) clean.dir = act.dir;
  if (act.a != null) clean.a = act.a;
  if (act.b != null) clean.b = act.b;
  if (act.targetPlay != null) clean.target_play = act.targetPlay;
  if (act.args != null) clean.args = [...act.args];
  if (act.label != null) clean.label = act.label;
  return clean;
}

function stripAnchor(a) {
  if (!a) return null;
  return { node: a.node, dir: a.dir ?? null, dist: a.dist ?? null };
}

function stripTimeSpec(ts) {
  if (ts.kind === 'interval') {
    return { kind: 'interval', start_s: ts.start, end_s: ts.end };
  }
  return { kind: ts.kind, actor: ts.actor, event: ts.event, offset_s: ts.offset ?? 0 };
}

function stripTimelineToIr(tl) {
  return {
    start_s: tl.start,
    end_s: tl.end,
    tracks: tl.tracks.map((tr) => ({
      actor: tr.actor,
      actions: tr.actions.map((it) => ({
        time: stripTimeSpec(it.timeSpec),
        action: stripActionToIr(it.action),
      })),
    })),
    gates: tl.gates.map((g) => ({
      time: stripTimeSpec(g.timeSpec),
      targets: [...g.targets],
      branches: g.branches.map((br) => ({
        kind: br.kind,
        tag: br.tag,
        condition: br.cond,
        body:
          br.body.kind === 'timeline'
            ? { kind: 'timeline', timeline: stripTimelineToIr(br.body.timeline) }
            : {
                kind: 'sequence',
                stmts: br.body.stmts.map((s) => ({
                  actor: s.actor,
                  action: stripActionToIr(s.action),
                })),
              },
      })),
    })),
  };
}

export function astToIr(ast) {
  const canonical = canonicalizeCanon(ast);
  return {
    schema_version: IR_SCHEMA_VERSION,
    canon_version: ast.version ?? '0.1',
    court_profile: ast.court ?? 'HalfCourt17',
    canonical: {
      hash: canonical.hash,
      mirrored: canonical.mirrored,
      play_name: canonical.canonicalPlay?.name ?? null,
    },
    setups: ast.setups.map((s) => ({
      name: s.name,
      offense: s.offense.map((o) => ({
        role: o.role,
        anchor: stripAnchor(o.anchor),
        has_ball: Boolean(o.hasBall),
        attrs: [...o.attrs],
      })),
      defense: s.defense.map((d) => ({
        role: d.role,
        anchor: stripAnchor(d.anchor),
        posture: d.posture ?? 'set',
      })),
    })),
    plays: ast.plays.map((p) => ({
      name: p.name,
      params: [...p.params],
      using_setup: p.usingSetup ?? null,
      timeline: stripTimelineToIr(p.timeline),
    })),
    coverages: ast.coverages.map((c) => ({
      name: c.name,
      params: [...c.params],
      timeline: stripTimelineToIr(c.timeline),
    })),
  };
}

/**
 * Parses and lints `.canon` DSL source and emits Layer 1 `CourtCanon IR`.
 */
export function canonToIr(source) {
  const ast = parseCanon(source);
  const diagnostics = lintCanon(ast);
  const ir = astToIr(ast);
  return { ir, diagnostics };
}

/**
 * Reconstructs internal AST shape from Layer 1 `CourtCanon IR` (used by `irToTrace` & `irToMermaid`).
 */
export function irToAst(ir) {
  if (!ir || ir.schema_version !== IR_SCHEMA_VERSION) {
    throw new Error(`Unsupported IR schema_version: ${ir?.schema_version}`);
  }
  const restoreTime = (ts) =>
    ts.kind === 'interval'
      ? { kind: 'interval', start: ts.start_s, end: ts.end_s }
      : { kind: ts.kind, actor: ts.actor, event: ts.event, offset: ts.offset_s ?? 0 };

  const restoreAction = (a) => ({
    ...a,
    targetPlay: a.target_play,
  });

  const restoreCondition = (cond) => {
    if (!cond) return { kind: 'else', text: 'else' };
    return cond.text ? cond : { ...cond, text: fmtCondition(cond) };
  };

  const restoreTimeline = (tl) => ({
    type: 'Timeline',
    start: tl.start_s,
    end: tl.end_s,
    tracks: tl.tracks.map((tr) => ({
      type: 'Track',
      actor: tr.actor,
      actions: tr.actions.map((it) => ({
        timeSpec: restoreTime(it.time),
        action: restoreAction(it.action),
      })),
    })),
    gates: tl.gates.map((g) => ({
      type: 'Gate',
      timeSpec: restoreTime(g.time),
      targets: [...g.targets],
      branches: g.branches.map((br) => ({
        kind: br.kind,
        tag: br.tag,
        cond: restoreCondition(br.condition),
        body:
          br.body.kind === 'timeline'
            ? { kind: 'timeline', timeline: restoreTimeline(br.body.timeline) }
            : {
                kind: 'sequence',
                stmts: br.body.stmts.map((s) => ({
                  actor: s.actor,
                  action: restoreAction(s.action),
                })),
              },
      })),
    })),
  });

  return {
    type: 'Program',
    version: ir.canon_version ?? '0.1',
    court: ir.court_profile ?? 'HalfCourt17',
    setups: ir.setups.map((s) => ({
      type: 'Setup',
      name: s.name,
      offense: s.offense.map((o) => ({
        role: o.role,
        anchor: o.anchor,
        hasBall: Boolean(o.has_ball),
        attrs: [...o.attrs],
      })),
      defense: s.defense.map((d) => ({
        role: d.role,
        anchor: d.anchor,
        posture: d.posture ?? 'set',
      })),
    })),
    plays: ir.plays.map((p) => ({
      type: 'Play',
      name: p.name,
      params: [...p.params],
      usingSetup: p.using_setup ?? null,
      timeline: restoreTimeline(p.timeline),
    })),
    coverages: ir.coverages.map((c) => ({
      type: 'Coverage',
      name: c.name,
      params: [...c.params],
      timeline: restoreTimeline(c.timeline),
    })),
  };
}

// ============================================================================
// 2. irToCanon: Layer 1 CourtCanon IR -> formatted `.canon` DSL (Reverse Converter!)
// ============================================================================

function fmtTime(n) {
  const fixed = Number(n).toFixed(3).replace(/0+$/, '');
  const s = fixed.endsWith('.') ? `${fixed}0` : fixed;
  return `${s}s`;
}

function escapeCanonString(str) {
  return String(str ?? '').replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}

function fmtAnchor(a) {
  if (!a) return 'TOP';
  if (!a.dir) return a.node;
  return `${a.node}[${a.dir}${a.dist ? `, ${a.dist}` : ''}]`;
}

function fmtCondition(cond) {
  if (!cond) return 'else';
  if (cond.kind === 'else') return 'else';
  if (cond.kind === 'compound' && Array.isArray(cond.parts)) {
    return cond.parts
      .map((p, idx) => (idx === 0 ? fmtCondition(p) : `${cond.ops?.[idx - 1] ?? '&&'} ${fmtCondition(p)}`))
      .join(' ');
  }
  if (cond.kind === 'at' && cond.actor && cond.anchor) {
    return `${cond.actor} @ ${fmtAnchor(cond.anchor)}`;
  }
  if (cond.kind === 'in_nodes' && cond.actor && Array.isArray(cond.nodes)) {
    return `${cond.actor} in {${cond.nodes.join(', ')}}`;
  }
  if (cond.kind === 'prop_cmp' && cond.actor && cond.prop) {
    return `${cond.actor}.${cond.prop} ${cond.op ?? '=='} ${cond.val}`;
  }
  if (cond.kind === 'call_pred' && cond.actor && cond.method) {
    return `${cond.actor}.${cond.method}(${(cond.args ?? []).join(', ')})`;
  }
  if (cond.kind === 'fn_pred' && cond.fn) {
    return `${cond.fn}(${(cond.args ?? []).join(', ')})`;
  }
  if (cond.kind === 'flag' && cond.name) {
    return cond.name;
  }
  return cond.text ?? 'else';
}

function fmtTimeSpec(ts) {
  if (ts.kind === 'interval') {
    return ts.start_s === ts.end_s
      ? `@${fmtTime(ts.start_s)}`
      : `@${fmtTime(ts.start_s)}..${fmtTime(ts.end_s)}`;
  }
  const off = ts.offset_s ? `(${ts.offset_s > 0 ? '+' : ''}${fmtTime(ts.offset_s)})` : '';
  return `${ts.kind} ${ts.actor}.${ts.event}${off}`;
}

function fmtPath(segs) {
  if (!segs || segs.length === 0) return 'line';
  return segs
    .map((s) => {
      if (s.kind === 'line') return 'line';
      if (s.kind === 'arc') return `arc(bend: ${s.bend}, radius: ${s.radius ?? 'tight'})`;
      if (s.kind === 'past') return `past(${s.anchor}, side: ${s.side}, clearance: ${s.clearance ?? 'tight'})`;
      if (s.kind === 'curl') return `curl(around: ${s.around}, clearance: ${s.clearance ?? 'tight'})`;
      if (s.kind === 'fade') return `fade(away: ${s.away})`;
      if (s.kind === 'via') return `via(${(s.nodes ?? []).join(', ')})`;
      return 'line';
    })
    .join(' -> ');
}

function fmtAction(a) {
  if (a.kind === 'hold') return 'hold';
  if (a.kind === 'move' || a.kind === 'def_move') {
    const pathPart = a.path ? `, path: ${fmtPath(a.path)}` : '';
    const lblPart = a.label ? `, label: ${a.label}` : '';
    return `${a.verb}(${fmtAnchor(a.from)} -> ${fmtAnchor(a.to)}${pathPart}${lblPart})`;
  }
  if (a.kind === 'screen') {
    const lblPart = a.label ? `, label: ${a.label}` : '';
    return `screen(on: ${a.on}, at: ${fmtAnchor(a.at)}${lblPart})`;
  }
  if (a.kind === 'pass') {
    const lblPart = a.label ? `, label: ${a.label}` : '';
    return `pass(to: ${a.to}, arc: ${a.arc ?? 'flat'}${lblPart})`;
  }
  if (a.kind === 'shoot') {
    return `${a.verb}(${fmtAnchor(a.at)}, ${a.points ?? 2}P)`;
  }
  if (a.kind === 'post') {
    const vsPart = a.vs ? `, vs: ${a.vs}` : '';
    return `${a.verb}(${fmtAnchor(a.at)}${vsPart})`;
  }
  if (a.kind === 'funnel') return `funnel(${a.target}, dir: ${a.dir ?? 'sideline'})`;
  if (a.kind === 'switch') return `switch(${a.a} <-> ${a.b})`;
  if (a.kind === 'call') return `call ${a.target_play}(${(a.args ?? []).join(', ')})`;
  return 'hold';
}

function fmtTimeline(tl, indent = '  ') {
  const lines = [];
  lines.push(`${indent}timeline [${fmtTime(tl.start_s)} .. ${fmtTime(tl.end_s)}] {`);
  for (const tr of tl.tracks) {
    lines.push(`${indent}  track ${tr.actor}:`);
    for (const it of tr.actions) {
      lines.push(`${indent}    ${fmtTimeSpec(it.time).padEnd(13)} ${fmtAction(it.action)}`);
    }
  }
  for (const g of tl.gates) {
    lines.push('');
    lines.push(`${indent}  gate ${fmtTimeSpec(g.time)} read(${g.targets.join(', ')}) {`);
    for (const br of g.branches) {
      const safeTag = escapeCanonString(br.tag);
      const header =
        br.kind === 'else'
          ? `else ["${safeTag}"] =>`
          : `case ${fmtCondition(br.condition)} ["${safeTag}"] =>`;
      if (br.body.kind === 'timeline') {
        lines.push(`${indent}    ${header} {`);
        lines.push(fmtTimeline(br.body.timeline, `${indent}      `));
        lines.push(`${indent}    }`);
      } else {
        const seq = br.body.stmts.map((s) => `${s.actor}.${fmtAction(s.action)}`).join(' -> ');
        lines.push(`${indent}    ${header}`);
        lines.push(`${indent}      ${seq}`);
      }
    }
    lines.push(`${indent}  }`);
  }
  lines.push(`${indent}}`);
  return lines.join('\n');
}

/**
 * Pretty-prints a Layer 1 `CourtCanon IR` object back into clean, idiomatic `.canon` DSL source.
 */
export function irToCanon(ir) {
  if (!ir || ir.schema_version !== IR_SCHEMA_VERSION) {
    throw new Error(`Unsupported IR schema_version: ${ir?.schema_version}`);
  }
  const out = [];
  out.push(`canon_version "${escapeCanonString(ir.canon_version ?? '0.1')}"`);
  out.push(`court ${ir.court_profile ?? 'HalfCourt17'}`);
  out.push('');

  for (const s of ir.setups) {
    out.push(`setup ${s.name} {`);
    out.push('  offense:');
    for (const o of s.offense) {
      const ball = o.has_ball ? ' (ball)' : '';
      const attrs = o.attrs.length > 0 ? ` [${o.attrs.join(', ')}]` : '';
      out.push(`    ${o.role.padEnd(3)} @ ${fmtAnchor(o.anchor)}${ball}${attrs}`);
    }
    out.push('  defense:');
    for (const d of s.defense) {
      out.push(`    ${d.role.padEnd(4)} @ ${fmtAnchor(d.anchor).padEnd(20)} state: ${d.posture ?? 'set'}`);
    }
    out.push('}');
    out.push('');
  }

  for (const p of ir.plays) {
    const usingStr = p.using_setup ? ` using ${p.using_setup}` : '';
    out.push(`play ${p.name}(${p.params.join(', ')})${usingStr} {`);
    out.push(fmtTimeline(p.timeline, '  '));
    out.push('}');
    out.push('');
  }

  for (const c of ir.coverages) {
    out.push(`coverage ${c.name}(${c.params.join(', ')}) {`);
    out.push(fmtTimeline(c.timeline, '  '));
    out.push('}');
    out.push('');
  }

  return out.join('\n').trim() + '\n';
}

// ============================================================================
// 3. irToTrace: Layer 1 CourtCanon IR -> Layer 2 CourtCanon Trace (`court-canon-trace/0.1`)
// ============================================================================

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function roundPt(p) {
  return { x: round3(p.x), y: round3(p.y) };
}

/**
 * Compiles Layer 1 `CourtCanon IR` into Layer 2 `CourtCanon Trace` JSON containing
 * pre-resolved splines, Gantt tracks, and pre-baked playback frames at `fps` Hz.
 */
export function irToTrace(ir, options = {}) {
  const ast = irToAst(ir);
  const fps = Math.max(5, Math.min(60, Math.round(options.fps ?? 30)));
  const sim = compileSimulation(ast, {
    playName: options.playName,
    branchChoices: options.branchChoices,
    coverageName: options.coverageName,
    autoRubScreens: options.autoRubScreens,
  });

  const actors = Array.from(sim.initialActors.values()).map((a) => ({
    id: a.id,
    side: a.side,
    anchor: a.anchor,
    attrs: a.attrs,
    initial_pos: roundPt(a.pos),
  }));

  const trajectories = sim.compiledOps.map((op) => {
    const side = sim.initialActors.get(op.actor)?.side ?? 'offense';
    return {
      actor: op.actor,
      side,
      start_s: round3(op.start),
      end_s: round3(op.end),
      kind: op.action.kind,
      verb: op.action.verb ?? null,
      arc: op.action.arc ?? null,
      label: op.label,
      is_curved: Boolean(op.traj?.isCurved),
      length_m: op.traj ? round3(op.traj.lengthM) : null,
      speed_mps: op.speedMps != null ? round3(op.speedMps) : null,
      waypoints: op.traj ? op.traj.waypoints.map(roundPt) : [],
      samples: op.traj ? op.traj.samples.map(roundPt) : [],
    };
  });

  // Bake frames at uniform `fps` so thin clients can play directly without spline math!
  const stepS = 1 / fps;
  const totalSteps = Math.ceil(sim.duration * fps);
  const frames = [];
  for (let i = 0; i <= totalSteps; i++) {
    const t = Math.min(sim.duration, i * stepS);
    const f = sampleFrame(sim, t);
    frames.push({
      t: round3(f.t),
      actors: Array.from(f.actors.values()).map((a) => ({
        id: a.id,
        side: a.side,
        x: round3(a.x),
        y: round3(a.y),
        posture: a.posture,
        active_label: a.activeLabel,
        active_verb: a.activeVerb,
        is_screening: a.isScreening,
        screen_target: a.screenTarget,
      })),
      ball: {
        x: round3(f.ball.x),
        y: round3(f.ball.y),
        z: round3(f.ball.z),
        holder: f.ball.holder,
        in_flight: f.ball.inFlight,
        kind: f.ball.kind,
        arc: f.ball.arc,
        points: f.ball.points,
        from_pos: f.ball.fromPos ? roundPt(f.ball.fromPos) : null,
        to_pos: f.ball.toPos ? roundPt(f.ball.toPos) : null,
      },
      telemetry: {
        holder_id: f.telemetry.holderId,
        holder_zone: f.telemetry.holderZone,
        nearest_def_id: f.telemetry.nearestDefId,
        nearest_def_dist_m: f.telemetry.nearestDefDist != null ? round3(f.telemetry.nearestDefDist) : null,
        shot_window: f.telemetry.shotWindow,
        pass_risk: f.telemetry.passRisk
          ? { defender: f.telemetry.passRisk.defender, dist_m: round3(f.telemetry.passRisk.distM) }
          : null,
      },
    });
  }

  return {
    schema_version: TRACE_SCHEMA_VERSION,
    ir_hash: ir.canonical?.hash ?? EMPTY_CANONICAL_HASH,
    court: {
      profile: ir.court_profile ?? 'HalfCourt17',
      width_m: COURT_WIDTH_M,
      height_m: COURT_HEIGHT_M,
      rim: { ...RIM_POS },
    },
    play_name: sim.playName,
    setup_name: sim.setupName,
    coverage_name: sim.coverageName,
    branch_path: [...sim.chosenSummary],
    duration_s: round3(sim.duration),
    fps,
    actors,
    trajectories,
    gates: sim.activeGates.map((g) => ({
      id: g.id,
      time_s: round3(g.time),
      targets: g.targets,
      chosen_index: g.chosenIndex,
      chosen_tag: g.chosenTag,
      condition: g.condition,
    })),
    decision_tree: sim.decisionTree,
    frames,
  };
}

/**
 * Pure Layer 2 Trace frame sampler — lets thin frontends interpolate any timestamp `t`
 * directly from a `CourtCanon Trace` JSON without importing parser/geometry/interpreter!
 */
export function sampleTrace(trace, tRaw) {
  const frames = trace.frames;
  if (!frames || frames.length === 0) return null;
  const t = Math.max(0, Math.min(trace.duration_s, tRaw));
  const exactIdx = t * trace.fps;
  const i0 = Math.min(frames.length - 1, Math.floor(exactIdx));
  const i1 = Math.min(frames.length - 1, i0 + 1);
  const f0 = frames[i0];
  const f1 = frames[i1];
  const frac = i1 === i0 ? 0 : Math.max(0, Math.min(1, exactIdx - i0));

  const a1ById = new Map(f1.actors.map((a) => [a.id, a]));
  const actors = f0.actors.map((a0) => {
    const a1 = a1ById.get(a0.id) ?? a0;
    return {
      ...a0,
      x: a0.x + (a1.x - a0.x) * frac,
      y: a0.y + (a1.y - a0.y) * frac,
    };
  });

  const b0 = f0.ball;
  const b1 = f1.ball;
  const lerpBall = b0.kind === b1.kind && b0.holder === b1.holder;
  const ball = lerpBall
    ? {
        ...b0,
        x: b0.x + (b1.x - b0.x) * frac,
        y: b0.y + (b1.y - b0.y) * frac,
        z: b0.z + (b1.z - b0.z) * frac,
      }
    : b0;

  return {
    t,
    actors,
    ball,
    telemetry: f0.telemetry,
  };
}

// ============================================================================
// 4. irToMermaid: Layer 1 CourtCanon IR -> Mermaid Decision Tree (`flowchart TD`)
// ============================================================================

function mmdSafe(text) {
  return String(text).replaceAll('"', "'").replaceAll('[', '(').replaceAll(']', ')');
}

/**
 * Converts a play's branching Decision Tree in `CourtCanon IR` into a Mermaid `flowchart TD` diagram
 * ready to paste into GitHub, Notion, docs, or social posts.
 */
export function irToMermaid(ir, options = {}) {
  const ast = irToAst(ir);
  const play = options.playName
    ? ast.plays.find((p) => p.name === options.playName)
    : ast.plays[0];
  if (!play) return 'flowchart TD\n  empty["No play found"]';

  const tree = extractDecisionTree(play);
  const lines = ['flowchart TD'];
  let nid = 0;
  const nextId = (prefix) => `${prefix}${nid++}`;

  const rootId = nextId('play_');
  lines.push(`  ${rootId}["🏀 ${mmdSafe(play.name)} (${mmdSafe(ir.canonical?.hash ?? '')})"]`);

  const emitGates = (gates, parentId) => {
    for (const gate of gates) {
      const gId = nextId('gate_');
      lines.push(`  ${gId}{"gate @${gate.time.toFixed(1)}s read(${mmdSafe(gate.targets.join(', '))})"}`);
      lines.push(`  ${parentId} --> ${gId}`);

      for (const br of gate.branches) {
        const bId = nextId('act_');
        const edgeLbl = mmdSafe(br.tag);
        if (br.sub_gates.length > 0) {
          lines.push(`  ${bId}["${mmdSafe(br.tag)}: ${mmdSafe(br.outcome_text)}"]`);
          lines.push(`  ${gId} -->|"${edgeLbl}"| ${bId}`);
          emitGates(br.sub_gates, bId);
        } else {
          lines.push(`  ${bId}(["${mmdSafe(br.outcome_text)}"])`);
          lines.push(`  ${gId} -->|"${edgeLbl}"| ${bId}`);
        }
      }
    }
  };

  emitGates(tree, rootId);
  return lines.join('\n') + '\n';
}

// ============================================================================
// 5. generateDefenseCoverage: Auto-synthesizes an editable `.canon` `coverage`
//    DSL block (and Layer 1 IR coverage) from a play's reactive man-to-man defense.
// ============================================================================

function round20(n) {
  return Math.round(n * 20) / 20;
}

/**
 * Generates an explicit, human-editable `.canon` `coverage` DSL scaffold (plus Layer 1 IR node)
 * by deriving clean, monotonic man-to-man tracking tracks directly from the active offense tracks.
 * Nothing runs invisibly: once generated into `.canon`, coaches have 100% explicit DSL control.
 */
export function generateDefenseCoverage(ir, options = {}) {
  const ast = irToAst(ir);
  const sim = compileSimulation(ast, {
    playName: options.playName,
    branchChoices: options.branchChoices,
    coverageName: null, // Read pure offense tracks from the active play & branch
  });

  const rawBase = options.coverageName || `Defense_${sim.playName.replace(/[^A-Za-z0-9_]/g, '')}`;
  const existingNames = new Set((ir.coverages ?? []).map((c) => c.name));
  let coverageName = rawBase;
  let suffix = 2;
  while (existingNames.has(coverageName)) {
    coverageName = `${rawBase}_${suffix++}`;
  }

  // Group offense positional moves per offensive actor
  const offMovesByActor = new Map();
  for (const op of sim.compiledOps) {
    const init = sim.initialActors.get(op.actor);
    if (!init || init.side !== 'offense') continue;
    if (!['move', 'screen', 'post'].includes(op.action.kind)) continue;
    if (!offMovesByActor.has(op.actor)) offMovesByActor.set(op.actor, []);
    offMovesByActor.get(op.actor).push(op);
  }

  const tracks = [];
  const activeDefIds = [];

  for (const [offId, ops] of offMovesByActor) {
    const defId = `D_${offId}`;
    const defInit = sim.initialActors.get(defId);
    if (!defInit || defInit.side !== 'defense') continue;

    ops.sort((a, b) => a.start - b.start);
    const actions = [];
    let curAnchor = stripAnchor(defInit.anchor);
    let prevEnd = 0;

    for (const op of ops) {
      const a = op.action;
      const destNode = a.kind === 'move' ? a.to?.node : a.at?.node;
      if (!destNode) continue;

      const isScreen = a.kind === 'screen';
      const nextAnchor = {
        node: destNode,
        dir: 'RIM',
        dist: isScreen ? 'gap' : 'tight',
      };
      if (fmtAnchor(curAnchor) === fmtAnchor(nextAnchor)) continue;

      // Slight human reaction delay (+0.1s) after offense starts moving
      const start = Math.max(prevEnd, round20(op.start + 0.1));
      const end = Math.max(start + 0.25, round20(op.end + 0.15));
      const verb = isScreen ? 'show' : a.verb === 'pop' ? 'closeout' : 'chase';

      // If offense explicitly used a screen via `past(S)` / `curl(S)`, trail `over` that screen cleanly
      const pastSeg = a.path?.find((p) => p.kind === 'past' || p.kind === 'curl');
      const path = pastSeg
        ? [{ kind: 'past', anchor: pastSeg.anchor ?? pastSeg.around, side: 'over', clearance: 'tight' }]
        : [{ kind: 'line' }];

      actions.push({
        time: { kind: 'interval', start_s: start, end_s: end },
        action: {
          kind: 'def_move',
          verb,
          from: curAnchor,
          to: nextAnchor,
          path,
        },
      });
      curAnchor = nextAnchor;
      prevEnd = end;
    }

    if (actions.length > 0) {
      activeDefIds.push(defId);
      tracks.push({ actor: defId, actions });
    }
  }

  const coverageIr = {
    name: coverageName,
    params: activeDefIds,
    timeline: {
      start_s: 0,
      end_s: round20(sim.duration),
      tracks,
      gates: [],
    },
  };

  const branchNote = sim.chosenSummary.length > 0 ? ` (${sim.chosenSummary.join(' -> ')})` : '';
  const canonText = [
    `# Editable defense coverage scaffold${branchNote}`,
    `coverage ${coverageIr.name}(${coverageIr.params.join(', ')}) {`,
    fmtTimeline(coverageIr.timeline, '  '),
    '}',
  ].join('\n');

  return { coverageName, coverageIr, canonText };
}
