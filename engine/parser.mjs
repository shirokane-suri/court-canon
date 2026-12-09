// SPDX-License-Identifier: Apache-2.0
/**
 * CourtCanon DSL (.canon v0.1) Recursive-Descent Parser
 * Compiles `.canon` source text into a structured AST covering:
 *   Header, SetupDecl, PlayDecl, CoverageDecl, TimelineBlock,
 *   TrackDecl, PathSeg -> PathSeg chains, GateDecl / CaseBranch / Conditions.
 */

import { DIR8_ANGLES } from './court17.mjs';
import { CanonSyntaxError, tokenize } from './lexer.mjs';

const MOVE_VERBS = new Set([
  'move', 'cut', 'drive', 'roll', 'pop', 'slip', 'reject', 'lift', 'drift',
]);
const DEF_MOVE_VERBS = new Set([
  'chase', 'navigate', 'shift', 'drop', 'show', 'recover', 'tag', 'closeout',
]);

export function parseCanon(source) {
  const tokens = tokenize(source);
  let pos = 0;

  const peek = (offset = 0) => tokens[pos + offset] ?? tokens[tokens.length - 1];
  const advance = () => tokens[pos++];

  const matchSym = (sym) => {
    if (peek().type === 'SYM' && peek().value === sym) {
      advance();
      return true;
    }
    return false;
  };

  const matchIdent = (kw) => {
    if (peek().type === 'IDENT' && peek().value === kw) {
      advance();
      return true;
    }
    return false;
  };

  const expectSym = (sym) => {
    const t = peek();
    if (t.type !== 'SYM' || t.value !== sym) {
      throw new CanonSyntaxError(`Expected '${sym}', found '${t.value || t.type}'`, t.line, t.col);
    }
    return advance();
  };

  const expectIdent = (kw = null) => {
    const t = peek();
    if (t.type !== 'IDENT' || (kw !== null && t.value !== kw)) {
      throw new CanonSyntaxError(
        kw ? `Expected keyword '${kw}', found '${t.value || t.type}'` : `Expected identifier, found '${t.value || t.type}'`,
        t.line,
        t.col,
      );
    }
    return advance();
  };

  const expectString = () => {
    const t = peek();
    if (t.type !== 'STRING') {
      throw new CanonSyntaxError(`Expected string literal, found '${t.value || t.type}'`, t.line, t.col);
    }
    return advance().value;
  };

  const expectTime = () => {
    const t = peek();
    if (t.type === 'TIME' || t.type === 'NUMBER') {
      return advance().value;
    }
    throw new CanonSyntaxError(`Expected time value (e.g. 0.8s), found '${t.value || t.type}'`, t.line, t.col);
  };

  // --- Program ---
  const ast = {
    type: 'Program',
    version: '0.1',
    court: 'HalfCourt17',
    setups: [],
    plays: [],
    coverages: [],
  };

  if (matchIdent('canon_version')) {
    ast.version = expectString();
  }
  if (matchIdent('court')) {
    ast.court = expectIdent().value;
  }

  while (peek().type !== 'EOF') {
    const t = peek();
    if (t.type === 'IDENT' && t.value === 'setup') {
      ast.setups.push(parseSetup());
    } else if (t.type === 'IDENT' && t.value === 'play') {
      ast.plays.push(parsePlay());
    } else if (t.type === 'IDENT' && t.value === 'coverage') {
      ast.coverages.push(parseCoverage());
    } else {
      throw new CanonSyntaxError(`Unexpected top-level token '${t.value}'`, t.line, t.col);
    }
  }

  return ast;

  // --- Setup ---
  function parseSetup() {
    const kw = expectIdent('setup');
    const name = expectIdent().value;
    expectSym('{');
    const offense = [];
    const defense = [];

    while (!matchSym('}')) {
      if (matchIdent('offense')) {
        expectSym(':');
        while (
          peek().type === 'IDENT' &&
          peek().value !== 'defense' &&
          peek().value !== 'offense'
        ) {
          offense.push(parseOffenseSlot());
        }
      } else if (matchIdent('defense')) {
        expectSym(':');
        while (
          peek().type === 'IDENT' &&
          peek().value !== 'defense' &&
          peek().value !== 'offense'
        ) {
          defense.push(parseDefenseSlot());
        }
      } else {
        const t = peek();
        throw new CanonSyntaxError(`Expected 'offense:' or 'defense:' inside setup`, t.line, t.col);
      }
    }
    return { type: 'Setup', name, offense, defense, line: kw.line };
  }

  function parseOffenseSlot() {
    const roleTok = expectIdent();
    expectSym('@');
    const anchor = parseAnchor(true);
    let hasBall = false;
    if (matchSym('(')) {
      if (matchIdent('ball')) hasBall = true;
      expectSym(')');
    }
    const attrs = [];
    if (matchSym('[')) {
      while (!matchSym(']')) {
        attrs.push(expectIdent().value);
        matchSym(',');
      }
    }
    return {
      role: roleTok.value,
      anchor,
      hasBall,
      attrs,
      line: roleTok.line,
    };
  }

  function parseDefenseSlot() {
    const roleTok = expectIdent();
    expectSym('@');
    const anchor = parseAnchor();
    let posture = 'set';
    if (matchIdent('state')) {
      expectSym(':');
      posture = expectIdent().value;
    }
    return {
      role: roleTok.value,
      anchor,
      posture,
      line: roleTok.line,
    };
  }

  function parseAnchor(requireKnownDir8 = false) {
    const node = expectIdent().value;
    // Distinguish Node[Dir8, dist] from:
    //  1) Case Tag ["Label"] (next token is STRING)
    //  2) Offense player attrs like `S @ RE [big, screener]` (not a DIR8 token when requireKnownDir8=true)
    if (
      peek().type === 'SYM' &&
      peek().value === '[' &&
      peek(1).type === 'IDENT' &&
      (!requireKnownDir8 || DIR8_ANGLES[peek(1).value] !== undefined)
    ) {
      advance();
      const dir = expectIdent().value;
      let dist = null;
      if (matchSym(',')) {
        dist = expectIdent().value;
      }
      expectSym(']');
      return { node, dir, dist };
    }
    return { node, dir: null, dist: null };
  }

  // --- Play & Coverage ---
  function parsePlay() {
    const kw = expectIdent('play');
    const name = expectIdent().value;
    const params = parseParamList();
    let usingSetup = null;
    if (matchIdent('using')) {
      usingSetup = expectIdent().value;
    }
    expectSym('{');
    const timeline = parseTimelineBlock();
    expectSym('}');
    return { type: 'Play', name, params, usingSetup, timeline, line: kw.line };
  }

  function parseCoverage() {
    const kw = expectIdent('coverage');
    const name = expectIdent().value;
    const params = parseParamList();
    expectSym('{');
    const timeline = parseTimelineBlock();
    expectSym('}');
    return { type: 'Coverage', name, params, timeline, line: kw.line };
  }

  function parseParamList() {
    const params = [];
    expectSym('(');
    while (!matchSym(')')) {
      params.push(expectIdent().value);
      matchSym(',');
    }
    return params;
  }

  // --- Timeline ---
  function parseTimelineBlock() {
    const kw = expectIdent('timeline');
    expectSym('[');
    const start = expectTime();
    expectSym('..');
    const end = expectTime();
    expectSym(']');
    expectSym('{');
    const tracks = [];
    const gates = [];

    while (!matchSym('}')) {
      if (peek().type === 'IDENT' && peek().value === 'track') {
        tracks.push(parseTrack());
      } else if (peek().type === 'IDENT' && peek().value === 'gate') {
        gates.push(parseGate());
      } else {
        const t = peek();
        throw new CanonSyntaxError(`Expected 'track' or 'gate' in timeline, found '${t.value}'`, t.line, t.col);
      }
    }
    return { type: 'Timeline', start, end, tracks, gates, line: kw.line };
  }

  function parseTrack() {
    const kw = expectIdent('track');
    const actor = expectIdent().value;
    expectSym(':');
    const actions = [];
    while (
      (peek().type === 'SYM' && peek().value === '@') ||
      (peek().type === 'IDENT' && (peek().value === 'after' || peek().value === 'on'))
    ) {
      const timeSpec = parseTimeSpec();
      const action = parseActionExpr();
      actions.push({ timeSpec, action, line: timeSpec.line });
    }
    return { type: 'Track', actor, actions, line: kw.line };
  }

  function parseTimeSpec() {
    const t = peek();
    if (matchSym('@')) {
      const start = expectTime();
      let end = start;
      if (matchSym('..')) {
        end = expectTime();
      }
      return { kind: 'interval', start, end, line: t.line };
    }
    if (matchIdent('after') || matchIdent('on')) {
      const triggerKind = t.value;
      const actor = expectIdent().value;
      expectSym('.');
      const event = expectIdent().value;
      let offset = 0;
      if (matchSym('(')) {
        const sign = matchSym('-') ? -1 : (matchSym('+'), 1);
        offset = sign * expectTime();
        expectSym(')');
      }
      return { kind: triggerKind, actor, event, offset, line: t.line };
    }
    throw new CanonSyntaxError(`Expected '@time' or 'after'/'on'`, t.line, t.col);
  }

  // --- Actions ---
  function parseActionExpr() {
    const tok = expectIdent();
    const verb = tok.value;

    if (verb === 'hold') {
      return { kind: 'hold', line: tok.line };
    }

    if (MOVE_VERBS.has(verb)) {
      expectSym('(');
      const from = parseAnchor();
      expectSym('->');
      const to = parseAnchor();
      let path = [{ kind: 'line' }];
      let label = null;
      while (matchSym(',')) {
        const keyTok = expectIdent();
        const key = keyTok.value;
        expectSym(':');
        if (key === 'path') {
          path = parsePathExpr();
        } else if (key === 'label') {
          label = expectIdent().value;
        } else {
          throw new CanonSyntaxError(`Unknown parameter '${key}' in '${verb}(...)'`, keyTok.line, keyTok.col);
        }
      }
      expectSym(')');
      return { kind: 'move', verb, from, to, path, label, line: tok.line };
    }

    if (DEF_MOVE_VERBS.has(verb)) {
      expectSym('(');
      const from = parseAnchor();
      let to = from;
      if (matchSym('->')) {
        to = parseAnchor();
      }
      let path = [{ kind: 'line' }];
      let label = null;
      while (matchSym(',')) {
        const keyTok = expectIdent();
        const key = keyTok.value;
        expectSym(':');
        if (key === 'path') {
          path = parsePathExpr();
        } else if (key === 'label') {
          label = expectIdent().value;
        } else {
          throw new CanonSyntaxError(`Unknown parameter '${key}' in '${verb}(...)'`, keyTok.line, keyTok.col);
        }
      }
      expectSym(')');
      return { kind: 'def_move', verb, from, to, path, label, line: tok.line };
    }

    if (verb === 'funnel') {
      expectSym('(');
      const target = expectIdent().value;
      let dir = 'sideline';
      if (matchSym(',')) {
        expectIdent('dir');
        expectSym(':');
        dir = expectIdent().value;
      }
      expectSym(')');
      return { kind: 'funnel', target, dir, line: tok.line };
    }

    if (verb === 'switch') {
      expectSym('(');
      const a = expectIdent().value;
      expectSym('<->');
      const b = expectIdent().value;
      expectSym(')');
      return { kind: 'switch', a, b, line: tok.line };
    }

    if (verb === 'screen') {
      expectSym('(');
      let on = null;
      let at = null;
      let label = null;
      while (!matchSym(')')) {
        const keyTok = expectIdent();
        const key = keyTok.value;
        expectSym(':');
        if (key === 'on' || key === 'target') {
          on = expectIdent().value;
        } else if (key === 'at') {
          at = parseAnchor();
        } else if (key === 'label') {
          label = expectIdent().value;
        } else {
          throw new CanonSyntaxError(`Unknown parameter '${key}' in 'screen(...)'`, keyTok.line, keyTok.col);
        }
        matchSym(',');
      }
      return { kind: 'screen', on, at, label, line: tok.line };
    }

    if (verb === 'pass') {
      expectSym('(');
      let to = null;
      let arc = 'flat';
      let label = null;
      while (!matchSym(')')) {
        if (peek(1).type === 'SYM' && peek(1).value === ':') {
          const keyTok = expectIdent();
          const key = keyTok.value;
          expectSym(':');
          if (key === 'to') to = expectIdent().value;
          else if (key === 'arc') arc = expectIdent().value;
          else if (key === 'label') label = expectIdent().value;
          else throw new CanonSyntaxError(`Unknown parameter '${key}' in 'pass(...)'`, keyTok.line, keyTok.col);
        } else {
          to = expectIdent().value;
        }
        matchSym(',');
      }
      return { kind: 'pass', to, arc, label, line: tok.line };
    }

    if (verb === 'shoot' || verb === 'finish') {
      expectSym('(');
      const at = parseAnchor();
      let points = verb === 'finish' ? 2 : 3;
      if (matchSym(',')) {
        const pStr = expectIdent().value;
        points = pStr.startsWith('3') ? 3 : 2;
      }
      expectSym(')');
      return { kind: 'shoot', verb, at, points, line: tok.line };
    }

    if (verb === 'seal' || verb === 'post_up') {
      expectSym('(');
      const at = parseAnchor();
      let vs = null;
      if (matchSym(',')) {
        expectIdent('vs');
        expectSym(':');
        vs = expectIdent().value;
      }
      expectSym(')');
      return { kind: 'post', verb, at, vs, line: tok.line };
    }

    if (verb === 'call') {
      const targetPlay = expectIdent().value;
      const args = parseParamList();
      return { kind: 'call', targetPlay, args, line: tok.line };
    }

    throw new CanonSyntaxError(`Unknown action verb '${verb}'`, tok.line, tok.col);
  }

  // --- PathExpr: PathSeg ("->" PathSeg)* ---
  function parsePathExpr() {
    const segs = [parsePathSeg()];
    while (matchSym('->')) {
      segs.push(parsePathSeg());
    }
    return segs;
  }

  function parsePathSeg() {
    const tok = expectIdent();
    const kind = tok.value;
    if (kind === 'line') {
      return { kind: 'line' };
    }
    if (kind === 'arc') {
      expectSym('(');
      let bend = 'out';
      let radius = 'tight';
      while (!matchSym(')')) {
        const kTok = expectIdent();
        const k = kTok.value;
        expectSym(':');
        const v = expectIdent().value;
        if (k === 'bend') bend = v;
        else if (k === 'radius') radius = v;
        else throw new CanonSyntaxError(`Unknown parameter '${k}' in 'arc(...)'`, kTok.line, kTok.col);
        matchSym(',');
      }
      return { kind: 'arc', bend, radius };
    }
    if (kind === 'past') {
      expectSym('(');
      const anchor = expectIdent().value;
      let side = 'outside';
      let clearance = 'tight';
      while (matchSym(',')) {
        const kTok = expectIdent();
        const k = kTok.value;
        expectSym(':');
        const v = expectIdent().value;
        if (k === 'side') side = v;
        else if (k === 'clearance') clearance = v;
        else throw new CanonSyntaxError(`Unknown parameter '${k}' in 'past(...)'`, kTok.line, kTok.col);
      }
      expectSym(')');
      return { kind: 'past', anchor, side, clearance };
    }
    if (kind === 'curl') {
      expectSym('(');
      let around = null;
      let clearance = 'tight';
      while (!matchSym(')')) {
        const kTok = expectIdent();
        const k = kTok.value;
        expectSym(':');
        const v = expectIdent().value;
        if (k === 'around') around = v;
        else if (k === 'clearance') clearance = v;
        else throw new CanonSyntaxError(`Unknown parameter '${k}' in 'curl(...)'`, kTok.line, kTok.col);
        matchSym(',');
      }
      return { kind: 'curl', around, clearance };
    }
    if (kind === 'fade') {
      expectSym('(');
      expectIdent('away');
      expectSym(':');
      const away = expectIdent().value;
      expectSym(')');
      return { kind: 'fade', away };
    }
    if (kind === 'via') {
      expectSym('(');
      const nodes = [];
      while (!matchSym(')')) {
        nodes.push(expectIdent().value);
        matchSym(',');
      }
      return { kind: 'via', nodes };
    }
    throw new CanonSyntaxError(`Unknown path segment '${kind}'`, tok.line, tok.col);
  }

  // --- Gate / Decision Tree ---
  function parseGate() {
    const kw = expectIdent('gate');
    const timeSpec = parseTimeSpec();
    expectIdent('read');
    const targets = parseParamList();
    expectSym('{');
    const branches = [];

    while (!matchSym('}')) {
      if (matchIdent('case')) {
        const cond = parseCondition();
        let tag = null;
        if (matchSym('[')) {
          tag = expectString();
          expectSym(']');
        }
        expectSym('=>');
        const body = parseBranchBody();
        branches.push({ kind: 'case', cond, tag: tag || cond.text, body });
      } else if (matchIdent('else')) {
        let tag = 'Else';
        if (matchSym('[')) {
          tag = expectString();
          expectSym(']');
        }
        expectSym('=>');
        const body = parseBranchBody();
        branches.push({ kind: 'else', cond: { kind: 'else', text: 'else' }, tag, body });
      } else {
        const t = peek();
        throw new CanonSyntaxError(`Expected 'case' or 'else' in gate, found '${t.value}'`, t.line, t.col);
      }
    }
    return { type: 'Gate', timeSpec, targets, branches, line: kw.line };
  }

  function parseBranchBody() {
    if (matchSym('{')) {
      if (peek().type === 'IDENT' && peek().value === 'timeline') {
        const timeline = parseTimelineBlock();
        expectSym('}');
        return { kind: 'timeline', timeline };
      }
      const stmts = [];
      while (!matchSym('}')) {
        stmts.push(parseActorActionStmt());
      }
      return { kind: 'sequence', stmts };
    }
    // Single or arrow-chained outcome expression: A.pass(...) -> B.shoot(...)
    const stmts = [parseActorActionStmt()];
    while (matchSym('->')) {
      stmts.push(parseActorActionStmt());
    }
    return { kind: 'sequence', stmts };
  }

  function parseActorActionStmt() {
    const actor = expectIdent().value;
    expectSym('.');
    const action = parseActionExpr();
    return { actor, action };
  }

  // --- Conditions ---
  function parseCondition() {
    const parts = [parseCondAtom()];
    const ops = [];
    while (peek().type === 'SYM' && (peek().value === '&&' || peek().value === '||')) {
      ops.push(advance().value);
      parts.push(parseCondAtom());
    }
    if (parts.length === 1) return parts[0];
    return {
      kind: 'compound',
      ops,
      parts,
      text: parts.map((p, idx) => (idx === 0 ? p.text : `${ops[idx - 1]} ${p.text}`)).join(' '),
    };
  }

  function parseCondAtom() {
    const first = expectIdent().value;
    if (matchSym('@')) {
      const anchor = parseAnchor();
      const aText = anchor.dir
        ? `${anchor.node}[${anchor.dir}${anchor.dist ? `, ${anchor.dist}` : ''}]`
        : anchor.node;
      return { kind: 'at', actor: first, anchor, text: `${first} @ ${aText}` };
    }
    if (matchIdent('in')) {
      expectSym('{');
      const nodes = [];
      while (!matchSym('}')) {
        nodes.push(expectIdent().value);
        matchSym(',');
      }
      return { kind: 'in_nodes', actor: first, nodes, text: `${first} in {${nodes.join(', ')}}` };
    }
    if (matchSym('.')) {
      const prop = expectIdent().value;
      if (peek().type === 'SYM' && (peek().value === '==' || peek().value === '!=')) {
        const op = advance().value;
        const val = expectIdent().value;
        return { kind: 'prop_cmp', actor: first, prop, op, val, text: `${first}.${prop} ${op} ${val}` };
      }
      expectSym('(');
      const args = [];
      while (!matchSym(')')) {
        if (peek(1).type === 'SYM' && peek(1).value === ':') {
          const k = expectIdent().value;
          expectSym(':');
          const v = expectIdent().value;
          args.push(`${k}: ${v}`);
        } else {
          args.push(expectIdent().value);
        }
        matchSym(',');
      }
      return { kind: 'call_pred', actor: first, method: prop, args, text: `${first}.${prop}(${args.join(', ')})` };
    }
    if (matchSym('(')) {
      const args = [];
      while (!matchSym(')')) {
        args.push(expectIdent().value);
        matchSym(',');
      }
      return { kind: 'fn_pred', fn: first, args, text: `${first}(${args.join(', ')})` };
    }
    return { kind: 'flag', name: first, text: first };
  }
}
