// SPDX-License-Identifier: Apache-2.0
/**
 * CourtCanon — Pure Deterministic Timeline & Branching Decision-Tree Interpreter
 *
 * Strictly executes ONLY what is explicitly authored in `.canon` DSL:
 *   - Offense tracks from the active `play` and chosen `gate` branch(es)
 *   - Defense tracks from the selected explicit `coverage` block (if any)
 *
 * ZERO hidden reactive AI or unscripted movements: if a player has no track in `.canon`,
 * they remain strictly at their `setup` anchor. What you write in DSL is 100% what runs.
 */

import { COURT_HEIGHT_M, COURT_WIDTH_M, RIM_POS, clamp, resolveAnchor, zoneAtPoint } from './court17.mjs';
import { buildTrajectory, passInterceptionDistance } from './geometry.mjs';

function defaultActionDuration(action) {
  if (!action) return 0.8;
  if (action.kind === 'pass') return action.arc === 'lob' ? 0.65 : 0.42;
  if (action.kind === 'shoot') return 0.72;
  if (action.kind === 'hold') return 0.5;
  return 0.8;
}

function registerEventTimes(eventMap, actor, action, start, end) {
  if (action.label) {
    eventMap.set(`${actor}.${action.label}`, { start, end });
  }
  const verbKey = action.verb ?? action.kind;
  if (verbKey && !eventMap.has(`${actor}.${verbKey}`)) {
    eventMap.set(`${actor}.${verbKey}`, { start, end });
  }
  if (action.kind === 'screen') {
    eventMap.set(`${actor}.screen_set`, { start, end });
  } else if (action.kind === 'pass') {
    eventMap.set(`${actor}.pass_release`, { start, end });
  } else if (action.kind === 'shoot') {
    eventMap.set(`${actor}.shot_release`, { start, end });
  }
}

function resolveTimeSpecWindow(ts, fallbackStart, eventMap, action) {
  if (ts.kind === 'interval') {
    const start = ts.start;
    const end = Math.max(ts.end, start + 0.05);
    return { start, end, resolved: true };
  }
  const ref = eventMap.get(`${ts.actor}.${ts.event}`);
  if (!ref) {
    return { start: fallbackStart, end: fallbackStart + defaultActionDuration(action), resolved: false };
  }
  const anchorTime = ts.kind === 'on' ? ref.start : ref.end;
  const start = Math.max(0, anchorTime + (ts.offset ?? 0));
  return { start, end: start + defaultActionDuration(action), resolved: true };
}

function resolveTimelineEventMap(tl, baseEventMap = new Map()) {
  const eventMap = new Map(baseEventMap);
  const pending = [];

  for (const tr of tl.tracks) {
    for (const item of tr.actions) {
      if (item.timeSpec.kind === 'interval') {
        const start = item.timeSpec.start;
        const end = Math.max(item.timeSpec.end, start + 0.05);
        registerEventTimes(eventMap, tr.actor, item.action, start, end);
      } else {
        pending.push({ actor: tr.actor, item });
      }
    }
  }

  // Multi-pass resolution for chained `after` / `on` causal triggers
  for (let pass = 0; pass < 4 && pending.length > 0; pass++) {
    let progressed = false;
    for (let i = pending.length - 1; i >= 0; i--) {
      const { actor, item } = pending[i];
      const w = resolveTimeSpecWindow(item.timeSpec, tl.start, eventMap, item.action);
      if (w.resolved) {
        registerEventTimes(eventMap, actor, item.action, w.start, w.end);
        pending.splice(i, 1);
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  for (const { actor, item } of pending) {
    const w = resolveTimeSpecWindow(item.timeSpec, tl.start, eventMap, item.action);
    registerEventTimes(eventMap, actor, item.action, w.start, w.end);
  }

  return eventMap;
}

/**
 * Extracts a clean, navigable Decision Tree (snake_case) from a Play's nested Gates.
 */
export function extractDecisionTree(play) {
  let gateCounter = 0;

  function walkTimeline(tl, parentPath = '', parentEvents = new Map()) {
    const eventMap = resolveTimelineEventMap(tl, parentEvents);
    const nodes = [];
    for (let gi = 0; gi < tl.gates.length; gi++) {
      const gate = tl.gates[gi];
      const gateId = `${parentPath}g${gi}_${gateCounter++}`;
      const w = resolveTimeSpecWindow(gate.timeSpec, tl.end, eventMap, null);
      const time = Math.round(w.start * 1000) / 1000;
      const branches = gate.branches.map((br, bi) => {
        const sub_gates =
          br.body.kind === 'timeline'
            ? walkTimeline(br.body.timeline, `${gateId}_b${bi}_`, eventMap)
            : [];
        const outcome_text =
          br.body.kind === 'sequence'
            ? br.body.stmts.map((s) => formatStmt(s)).join(' → ')
            : `timeline [${br.body.timeline.start}s..${br.body.timeline.end}s]`;
        return {
          index: bi,
          tag: br.tag,
          condition: br.cond.text,
          outcome_text,
          sub_gates,
        };
      });
      nodes.push({
        id: gateId,
        time,
        targets: gate.targets,
        branches,
      });
    }
    return nodes;
  }

  return walkTimeline(play.timeline);
}

function formatStmt(stmt) {
  const a = stmt.action;
  if (a.kind === 'pass') return `${stmt.actor}.pass(${a.to}, ${a.arc})`;
  if (a.kind === 'shoot') return `${stmt.actor}.${a.verb}(${a.at.node}, ${a.points}P)`;
  if (a.kind === 'move' || a.kind === 'def_move') return `${stmt.actor}.${a.verb}(${a.from.node}→${a.to.node})`;
  if (a.kind === 'post') return `${stmt.actor}.${a.verb}(${a.at.node})`;
  if (a.kind === 'switch') return `switch(${a.a}↔${a.b})`;
  if (a.kind === 'funnel') return `${stmt.actor}.funnel(${a.target}, ${a.dir})`;
  if (a.kind === 'call') return `call ${a.targetPlay}(${(a.args ?? []).join(', ')})`;
  return `${stmt.actor}.${a.kind}`;
}

function clampIdx(i, len) {
  if (len <= 0) return 0;
  return Math.max(0, Math.min(len - 1, i));
}

function easeOpProgress(op, actorMoves, u) {
  const idx = actorMoves.indexOf(op);
  const hasContPrev =
    idx > 0 &&
    actorMoves[idx - 1].action.kind === op.action.kind &&
    Math.abs(op.start - actorMoves[idx - 1].end) <= 0.12;
  const hasContNext =
    idx >= 0 &&
    idx < actorMoves.length - 1 &&
    actorMoves[idx + 1].action.kind === op.action.kind &&
    Math.abs(actorMoves[idx + 1].start - op.end) <= 0.12;

  if (hasContPrev && hasContNext) return u;
  if (hasContPrev) return 1 - Math.pow(1 - u, 2);
  if (hasContNext) return u * u;
  return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
}

function remapActionActors(action, subMap) {
  if (!subMap || subMap.size === 0) return action;
  const map = (id) => (id ? (subMap.get(id) ?? id) : id);
  const copy = { ...action };
  if (typeof copy.to === 'string') copy.to = map(copy.to);
  if (copy.on) copy.on = map(copy.on);
  if (copy.vs) copy.vs = map(copy.vs);
  if (copy.target) copy.target = map(copy.target);
  if (copy.a) copy.a = map(copy.a);
  if (copy.b) copy.b = map(copy.b);
  if (copy.path) {
    copy.path = copy.path.map((seg) => {
      if (seg.kind === 'past') return { ...seg, anchor: map(seg.anchor) };
      if (seg.kind === 'curl') return { ...seg, around: map(seg.around) };
      if (seg.kind === 'fade') return { ...seg, away: map(seg.away) };
      return seg;
    });
  }
  return copy;
}

/**
 * Compiles a deterministic Simulation Plan strictly from:
 *   1) the selected `play` + chosen `branchChoices`
 *   2) the selected explicit `coverage` (or static setup defense when `coverageName` is null/empty)
 */
export function compileSimulation(ast, options = {}) {
  const play = options.playName
    ? ast.plays.find((p) => p.name === options.playName)
    : ast.plays[0];
  if (!play) throw new Error('No play found in .canon source');

  const setup =
    ast.setups.find((s) => s.name === play.usingSetup) ??
    ast.setups[0] ?? { name: 'Default', offense: [], defense: [] };

  const coverage = options.coverageName
    ? ast.coverages.find((c) => c.name === options.coverageName) ?? null
    : null;

  const autoRubScreens = options.autoRubScreens !== false;
  const branchChoices = options.branchChoices ?? {};
  const decisionTree = extractDecisionTree(play);
  const playsByName = new Map(ast.plays.map((p) => [p.name, p]));

  // Initial actor registry
  const initialActors = new Map();
  let initialBallHolder = null;
  for (const o of setup.offense) {
    const pos = resolveAnchor(o.anchor, 'tight');
    initialActors.set(o.role, {
      id: o.role,
      side: 'offense',
      pos,
      anchor: o.anchor,
      attrs: o.attrs,
      posture: 'set',
    });
    if (o.hasBall) initialBallHolder = o.role;
  }
  for (const d of setup.defense) {
    const pos = resolveAnchor(d.anchor, d.anchor.dist ?? 'tight');
    initialActors.set(d.role, {
      id: d.role,
      side: 'defense',
      pos,
      anchor: d.anchor,
      attrs: [],
      posture: d.posture ?? 'set',
    });
  }

  // Flatten strictly authored timed operations along the chosen branch path
  const rawOps = []; // { actor, start, end, action, source: 'play'|'coverage' }
  const activeGates = [];
  const chosenSummary = [];
  let maxTime = play.timeline.end;
  let gateCounter = 0;

  function collectTimeline(tl, parentPath = '', source = 'play', parentEvents = new Map(), timeShift = 0, actorSub = null, callDepth = 0) {
    const eventMap = resolveTimelineEventMap(tl, parentEvents);
    const mapActor = (id) => (actorSub && id ? (actorSub.get(id) ?? id) : id);

    maxTime = Math.max(maxTime, tl.end + timeShift);
    for (const tr of tl.tracks) {
      const actor = mapActor(tr.actor);
      for (const item of tr.actions) {
        const w = resolveTimeSpecWindow(item.timeSpec, tl.start, eventMap, item.action);
        const start = w.start + timeShift;
        const end = w.end + timeShift;
        const action = remapActionActors(item.action, actorSub);

        if (action.kind === 'call' && callDepth < 4) {
          const targetPlay = playsByName.get(action.targetPlay);
          if (targetPlay) {
            const subMap = new Map();
            (targetPlay.params ?? []).forEach((param, idx) => {
              if (action.args?.[idx]) subMap.set(param, mapActor(action.args[idx]));
            });
            const subShift = start - targetPlay.timeline.start;
            collectTimeline(targetPlay.timeline, `${parentPath}call_${targetPlay.name}_`, source, eventMap, subShift, subMap, callDepth + 1);
            continue;
          }
        }

        rawOps.push({ actor, start, end, action, source });
        maxTime = Math.max(maxTime, end);
      }
    }

    for (let gi = 0; gi < tl.gates.length; gi++) {
      const gate = tl.gates[gi];
      const gateId = `${parentPath}g${gi}_${gateCounter++}`;
      const gw = resolveTimeSpecWindow(gate.timeSpec, tl.end, eventMap, null);
      const gateTime = gw.start + timeShift;
      const chosenIdx = clampIdx(branchChoices[gateId] ?? 0, gate.branches.length);
      const chosen = gate.branches[chosenIdx];

      activeGates.push({
        id: gateId,
        time: gateTime,
        targets: gate.targets.map(mapActor),
        chosenIndex: chosenIdx,
        chosenTag: chosen.tag,
        condition: chosen.cond.text,
      });
      chosenSummary.push(`${chosen.tag}`);

      if (chosen.body.kind === 'timeline') {
        collectTimeline(chosen.body.timeline, `${gateId}_b${chosenIdx}_`, source, eventMap, timeShift, actorSub, callDepth);
      } else if (chosen.body.kind === 'sequence') {
        let cursor = gateTime;
        for (const stmt of chosen.body.stmts) {
          const mappedActor = mapActor(stmt.actor);
          const mappedAction = remapActionActors(stmt.action, actorSub);
          if (mappedAction.kind === 'call' && callDepth < 4) {
            const targetPlay = playsByName.get(mappedAction.targetPlay);
            if (targetPlay) {
              const subMap = new Map();
              (targetPlay.params ?? []).forEach((param, idx) => {
                if (mappedAction.args?.[idx]) subMap.set(param, mapActor(mappedAction.args[idx]));
              });
              const subShift = cursor - targetPlay.timeline.start;
              collectTimeline(targetPlay.timeline, `${gateId}_call_${targetPlay.name}_`, source, eventMap, subShift, subMap, callDepth + 1);
              cursor += Math.max(0.5, targetPlay.timeline.end - targetPlay.timeline.start);
              maxTime = Math.max(maxTime, cursor);
              continue;
            }
          }
          const dur = defaultActionDuration(mappedAction);
          rawOps.push({
            actor: mappedActor,
            start: cursor,
            end: cursor + dur,
            action: mappedAction,
            source,
          });
          cursor += dur;
          maxTime = Math.max(maxTime, cursor);
        }
      }
    }
  }

  const playEvents = resolveTimelineEventMap(play.timeline);
  collectTimeline(play.timeline, '', 'play', new Map(), 0, null, 0);

  // Merge explicit Defense `coverage` tracks if selected (can reference play events via `after`/`on`)
  if (coverage) {
    const covEvents = resolveTimelineEventMap(coverage.timeline, playEvents);
    maxTime = Math.max(maxTime, coverage.timeline.end);
    for (const tr of coverage.timeline.tracks) {
      for (const item of tr.actions) {
        const w = resolveTimeSpecWindow(item.timeSpec, coverage.timeline.start, covEvents, item.action);
        rawOps.push({ actor: tr.actor, start: w.start, end: w.end, action: item.action, source: 'coverage' });
        maxTime = Math.max(maxTime, w.end);
      }
    }
  }

  rawOps.sort((a, b) => a.start - b.start);

  // Collect timed screen windows so `past(S)` and optional screen-rub resolve S's exact position at time `t`
  const timedScreens = [];
  for (const op of rawOps) {
    if (op.action.kind === 'screen' && op.action.at) {
      timedScreens.push({
        actor: op.actor,
        target: op.action.on,
        start: op.start,
        end: op.end,
        pos: resolveAnchor(op.action.at, 'tight'),
      });
    }
  }

  // Track latest known positions per actor so chained moves resolve accurately
  const latestPos = new Map();
  for (const [id, actor] of initialActors) {
    latestPos.set(id, { ...actor.pos });
  }
  const resolveActorPos = (id) => latestPos.get(id) ?? { x: 0, y: 5.8 };

  const resolveActorPosAt = (aid, tRef) => {
    let best = null;
    let bestDelta = Infinity;
    for (const sc of timedScreens) {
      if (sc.actor !== aid) continue;
      const inside = tRef >= sc.start - 0.15 && tRef <= sc.end + 0.65;
      const delta = inside ? 0 : Math.abs(tRef - (sc.start + sc.end) * 0.5);
      if (delta < bestDelta) {
        bestDelta = delta;
        best = sc.pos;
      }
    }
    return best ?? latestPos.get(aid) ?? initialActors.get(aid)?.pos ?? { x: 0, y: 5.8 };
  };

  const segPointInfo = (a, b, p) => {
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const lenSq = abx * abx + aby * aby;
    if (lenSq < 0.04) return { u: -1, dist: Infinity };
    const u = ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq;
    const px = a.x + abx * Math.max(0, Math.min(1, u));
    const py = a.y + aby * Math.max(0, Math.min(1, u));
    return { u, dist: Math.hypot(p.x - px, p.y - py) };
  };

  const clampCourt = (pt) => ({
    x: clamp(pt.x, -COURT_WIDTH_M / 2 + 0.35, COURT_WIDTH_M / 2 - 0.35),
    y: clamp(pt.y, 0.35, COURT_HEIGHT_M - 0.35),
  });

  const compiledOps = [];
  const screenOps = [];
  const passOps = [];
  const shotOps = [];

  for (const op of rawOps) {
    const a = op.action;

    if (a.kind === 'hold') {
      const pos = { ...(latestPos.get(op.actor) ?? { x: 0, y: 5.8 }) };
      const traj = buildTrajectory(pos, pos, [{ kind: 'line' }], resolveActorPos);
      compiledOps.push({
        ...op,
        traj,
        speedMps: 0,
        label: 'hold',
      });
      continue;
    }

    if (a.kind === 'screen') {
      const fromPos = { ...(latestPos.get(op.actor) ?? { x: 0, y: 5.8 }) };
      const toPos = a.at ? resolveAnchor(a.at, 'tight') : fromPos;
      const traj = buildTrajectory(fromPos, toPos, [{ kind: 'line' }], resolveActorPos);
      latestPos.set(op.actor, toPos);
      const entry = {
        ...op,
        traj,
        speedMps: traj.lengthM / Math.max(0.1, op.end - op.start),
        label: `screen → ${a.on ?? ''}`,
      };
      compiledOps.push(entry);
      screenOps.push(entry);
      continue;
    }

    if (a.kind === 'move' || a.kind === 'def_move') {
      const fromPos = a.from
        ? resolveAnchor(a.from, a.from.dist ?? 'tight')
        : { ...(latestPos.get(op.actor) ?? { x: 0, y: 5.8 }) };
      const toPos = a.to ? resolveAnchor(a.to, a.to.dist ?? 'tight') : fromPos;
      const tRef = (op.start + op.end) * 0.5;
      let effectivePath = a.path;

      // Optional screen-rub refinement (enabled by default; disable with `autoRubScreens: false`):
      // routes a plain `line` cut tightly around an active teammate screen instead of overlapping bodies.
      const isOffenseMove = a.kind === 'move' && initialActors.get(op.actor)?.side === 'offense';
      const isPlainLine = !effectivePath || (effectivePath.length === 1 && effectivePath[0].kind === 'line');
      if (autoRubScreens && isOffenseMove && isPlainLine) {
        const expectedDef = `D_${op.actor}`;
        let matchedScreen = null;
        for (const sc of timedScreens) {
          if (sc.actor === op.actor) continue;
          const overlapsTime = sc.start <= op.end && sc.end + 0.45 >= op.start;
          if (!overlapsTime) continue;
          const info = segPointInfo(fromPos, toPos, sc.pos);
          const guardsMe = sc.target === expectedDef;
          if (info.u > 0.12 && info.u < 0.88 && (info.dist < 1.35 || (guardsMe && info.dist < 2.1))) {
            matchedScreen = sc;
            break;
          }
        }
        if (matchedScreen) {
          effectivePath = [{ kind: 'past', anchor: matchedScreen.actor, side: 'outside', clearance: 'tight' }];
        }
      }

      const traj = buildTrajectory(fromPos, toPos, effectivePath, (aid) => resolveActorPosAt(aid, tRef));
      latestPos.set(op.actor, toPos);
      const pathTag = (effectivePath ?? [{ kind: 'line' }])
        .map((p) => (p.kind === 'past' ? `past(${p.anchor}:${p.side})` : p.kind))
        .join('→');
      compiledOps.push({
        ...op,
        traj,
        speedMps: traj.lengthM / Math.max(0.1, op.end - op.start),
        label: `${a.verb} ${a.from.node}→${a.to.node} [${pathTag}]`,
      });
      continue;
    }

    if (a.kind === 'post') {
      const fromPos = { ...(latestPos.get(op.actor) ?? { x: 0, y: 5.8 }) };
      const toPos = a.at ? resolveAnchor(a.at, 'tight') : fromPos;
      const traj = buildTrajectory(fromPos, toPos, [{ kind: 'line' }], resolveActorPos);
      latestPos.set(op.actor, toPos);
      compiledOps.push({
        ...op,
        traj,
        speedMps: traj.lengthM / Math.max(0.1, op.end - op.start),
        label: `${a.verb} @${a.at?.node ?? ''}`,
      });
      continue;
    }

    if (a.kind === 'funnel') {
      const fromPos = { ...(latestPos.get(op.actor) ?? { x: 0, y: 5.8 }) };
      const targetPos = latestPos.get(a.target) ?? fromPos;
      const sideSign = targetPos.x >= 0 ? 1 : -1;
      let toPos;
      if (a.dir === 'baseline') {
        toPos = clampCourt({ x: fromPos.x + sideSign * 0.4, y: Math.max(0.85, fromPos.y - 2.0) });
      } else if (a.dir === 'middle') {
        toPos = clampCourt({ x: fromPos.x * 0.35, y: Math.max(1.8, fromPos.y - 1.2) });
      } else if (a.dir === 'weak_hand') {
        // Guide right-handed ball-handler toward court-left (-x)
        toPos = clampCourt({ x: fromPos.x - 1.4, y: Math.max(1.4, fromPos.y - 1.2) });
      } else {
        // Default: `sideline` — shade high side to force handler toward nearest sideline
        toPos = clampCourt({ x: fromPos.x + sideSign * 1.15, y: Math.max(1.2, fromPos.y - 1.5) });
      }
      const traj = buildTrajectory(fromPos, toPos, [{ kind: 'line' }], resolveActorPos);
      latestPos.set(op.actor, toPos);
      compiledOps.push({
        ...op,
        traj,
        speedMps: traj.lengthM / Math.max(0.1, op.end - op.start),
        label: `funnel(${a.target}, ${a.dir})`,
      });
      continue;
    }

    if (a.kind === 'switch') {
      const posA = { ...(latestPos.get(a.a) ?? { x: 0, y: 5.8 }) };
      const posB = { ...(latestPos.get(a.b) ?? { x: 0, y: 5.8 }) };
      const trajA = buildTrajectory(posA, posB, [{ kind: 'line' }], resolveActorPos);
      const trajB = buildTrajectory(posB, posA, [{ kind: 'line' }], resolveActorPos);
      latestPos.set(a.a, posB);
      latestPos.set(a.b, posA);
      const dur = Math.max(0.1, op.end - op.start);
      compiledOps.push({
        ...op,
        actor: a.a,
        traj: trajA,
        speedMps: trajA.lengthM / dur,
        label: `switch(${a.a}↔${a.b})`,
      });
      compiledOps.push({
        ...op,
        actor: a.b,
        traj: trajB,
        speedMps: trajB.lengthM / dur,
        label: `switch(${a.b}↔${a.a})`,
      });
      continue;
    }

    if (a.kind === 'pass') {
      const entry = {
        ...op,
        label: `pass → ${a.to} (${a.arc})`,
      };
      compiledOps.push(entry);
      passOps.push(entry);
      continue;
    }

    if (a.kind === 'shoot') {
      const entry = {
        ...op,
        label: `${a.verb} ${a.points}P @${a.at?.node ?? ''}`,
      };
      compiledOps.push(entry);
      shotOps.push(entry);
    }
  }

  const tracksByActor = new Map();
  for (const op of compiledOps) {
    if (!tracksByActor.has(op.actor)) tracksByActor.set(op.actor, []);
    tracksByActor.get(op.actor).push(op);
  }

  return {
    playName: play.name,
    setupName: setup.name,
    coverageName: coverage?.name ?? null,
    duration: Math.max(1.5, Math.ceil(maxTime * 10) / 10),
    initialActors,
    initialBallHolder,
    compiledOps,
    screenOps,
    passOps,
    shotOps,
    tracksByActor,
    activeGates,
    decisionTree,
    chosenSummary,
  };
}

/**
 * Samples the exact deterministic world state at any timestamp `t ∈ [0, sim.duration]`.
 * Only executes explicitly authored `.canon` tracks (zero hidden reactive defense!).
 */
export function sampleFrame(sim, tRaw) {
  const t = Math.max(0, Math.min(sim.duration, tRaw));
  const actors = new Map();

  for (const [id, init] of sim.initialActors) {
    actors.set(id, {
      id,
      side: init.side,
      x: init.pos.x,
      y: init.pos.y,
      posture: init.posture,
      anchor: init.anchor,
      activeLabel: null,
      activeVerb: null,
      isScreening: false,
      screenTarget: null,
      speedMps: 0,
    });
  }

  const moveOpsByActor = new Map();
  for (const op of sim.compiledOps) {
    if (!op.traj) continue;
    if (!moveOpsByActor.has(op.actor)) moveOpsByActor.set(op.actor, []);
    moveOpsByActor.get(op.actor).push(op);
  }

  for (const op of sim.compiledOps) {
    if (!op.traj) continue;
    const actor = actors.get(op.actor);
    if (!actor) continue;

    if (t >= op.end) {
      const endPt = op.traj.sampleAt(1);
      actor.x = endPt.x;
      actor.y = endPt.y;
      if (op.action.kind === 'screen') {
        actor.isScreening = true;
        actor.screenTarget = op.action.on;
      } else {
        actor.isScreening = false;
        actor.screenTarget = null;
      }
    } else if (t >= op.start) {
      const u = (t - op.start) / Math.max(0.001, op.end - op.start);
      const eased = easeOpProgress(op, moveOpsByActor.get(op.actor) ?? [], u);
      const pt = op.traj.sampleAt(eased);
      actor.x = pt.x;
      actor.y = pt.y;
      actor.activeLabel = op.label;
      actor.activeVerb = op.action.verb ?? op.action.kind;
      actor.speedMps = op.speedMps ?? 0;
      if (op.action.kind === 'screen' && u > 0.55) {
        actor.isScreening = true;
        actor.screenTarget = op.action.on;
      } else if (op.action.kind !== 'screen') {
        actor.isScreening = false;
        actor.screenTarget = null;
      }
    }
  }

  // Passive visual posture badge when a defender's DSL path contacts an active screen targeting them
  for (const [, sc] of actors) {
    if (!sc.isScreening || !sc.screenTarget) continue;
    const def = actors.get(sc.screenTarget);
    if (def && Math.hypot(def.x - sc.x, def.y - sc.y) < 1.35) {
      def.posture = 'screened';
    }
  }

  // Resolve ball position (holder, pass, or shot)
  let holderId = sim.initialBallHolder;
  let activePass = null;
  for (const p of sim.passOps) {
    if (t >= p.end) {
      holderId = p.action.to;
    } else if (t >= p.start && t < p.end) {
      activePass = p;
      break;
    }
  }

  let activeShot = null;
  for (const s of sim.shotOps) {
    if (t >= s.start) activeShot = s;
  }

  let ball = { x: 0, y: 8.4, z: 0, holder: holderId, inFlight: false, kind: 'hold', arc: 'flat', points: 0 };
  if (activePass) {
    const fromA = actors.get(activePass.actor);
    const toA = actors.get(activePass.action.to);
    const u = (t - activePass.start) / Math.max(0.001, activePass.end - activePass.start);
    if (fromA && toA) {
      const z =
        activePass.action.arc === 'lob'
          ? 1.4 + 2.4 * 4 * u * (1 - u)
          : activePass.action.arc === 'bounce'
            ? Math.abs(1 - 2 * u) * 1.0
            : 1.3;
      ball = {
        x: fromA.x + (toA.x - fromA.x) * u,
        y: fromA.y + (toA.y - fromA.y) * u,
        z,
        holder: null,
        inFlight: true,
        kind: 'pass',
        arc: activePass.action.arc,
        fromPos: { x: fromA.x, y: fromA.y },
        toPos: { x: toA.x, y: toA.y },
        points: 0,
      };
    }
  } else if (activeShot) {
    const shooter = actors.get(activeShot.actor);
    const u = Math.min(1, (t - activeShot.start) / Math.max(0.001, activeShot.end - activeShot.start));
    if (shooter) {
      const releaseZ = 2.2;
      const rimZ = 3.05;
      const arcBoost = activeShot.action.points === 3 ? 2.1 : 1.3;
      const z = releaseZ + (rimZ - releaseZ) * u + arcBoost * 4 * u * (1 - u);
      ball = {
        x: shooter.x + (RIM_POS.x - shooter.x) * u,
        y: shooter.y + (RIM_POS.y - shooter.y) * u,
        z,
        holder: null,
        inFlight: u < 1,
        kind: u >= 1 ? 'shot_made' : 'shot',
        arc: 'flat',
        fromPos: { x: shooter.x, y: shooter.y },
        toPos: RIM_POS,
        points: activeShot.action.points,
      };
    }
  } else if (holderId && actors.has(holderId)) {
    const h = actors.get(holderId);
    ball = { x: h.x, y: h.y, z: 0, holder: holderId, inFlight: false, kind: 'hold', arc: 'flat', points: 0 };
  }

  // Live tactical telemetry (separation & shot window for ball-handler)
  let nearestDefDist = Infinity;
  let nearestDefId = null;
  let holderZone = '3P';
  if (holderId && actors.has(holderId)) {
    const h = actors.get(holderId);
    holderZone = zoneAtPoint(h);
    for (const [, a] of actors) {
      if (a.side !== 'defense') continue;
      const d = Math.hypot(a.x - h.x, a.y - h.y);
      if (d < nearestDefDist) {
        nearestDefDist = d;
        nearestDefId = a.id;
      }
    }
  }

  const shotWindow =
    nearestDefDist >= 2.2
      ? 'WIDE_OPEN'
      : nearestDefDist >= 1.35
        ? 'OPEN'
        : nearestDefDist >= 0.9
          ? 'TIGHT'
          : 'CONTESTED';

  let passRisk = null;
  if (activePass && activePass.action.arc === 'flat' && ball.fromPos && ball.toPos) {
    for (const [, a] of actors) {
      if (a.side !== 'defense') continue;
      const d = passInterceptionDistance(ball.fromPos, ball.toPos, a);
      if (d < 0.75) {
        passRisk = { defender: a.id, distM: d };
        break;
      }
    }
  }

  return {
    t,
    actors,
    ball,
    telemetry: {
      holderId,
      holderZone,
      nearestDefId,
      nearestDefDist: Number.isFinite(nearestDefDist) ? nearestDefDist : null,
      shotWindow,
      passRisk,
    },
  };
}
