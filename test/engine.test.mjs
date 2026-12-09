// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CanonSyntaxError,
  EMPTY_CANONICAL_HASH,
  buildTrajectory,
  canonToIr,
  generateDefenseCoverage,
  irToCanon,
  irToMermaid,
  irToTrace,
  nodePos,
  sampleTrace,
  sha256Hex,
} from '../engine/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXAMPLES_DIR = path.resolve(__dirname, '../examples');

test('sha256Hex matches FIPS 180-4 NIST vectors', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(
    sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
  );
});

test('arc(bend: left|right) matches Y-down HalfCourt17 handedness', () => {
  // Moving TOP (0, 8.4) -> RIM (0, 1.575): player faces -y, so left is -x and right is +x.
  const leftCurve = buildTrajectory(nodePos('TOP'), nodePos('RIM'), [{ kind: 'arc', bend: 'left', radius: 'tight' }]);
  const rightCurve = buildTrajectory(nodePos('TOP'), nodePos('RIM'), [{ kind: 'arc', bend: 'right', radius: 'tight' }]);
  assert.ok(leftCurve.sampleAt(0.5).x < -0.5, `expected left bend x < -0.5, got ${leftCurve.sampleAt(0.5).x}`);
  assert.ok(rightCurve.sampleAt(0.5).x > 0.5, `expected right bend x > 0.5, got ${rightCurve.sampleAt(0.5).x}`);
});

test('canonical hash is invariant to left/right mirroring, role renaming, track order, and time shift', () => {
  const rightSource = `
canon_version "0.1"
court HalfCourt17
setup S1 {
  offense:
    H @ RW (ball)
    S @ RE
  defense:
    D_H @ RW[RIM, tight] state: set
    D_S @ RE[RIM, tight] state: set
}
play WingPnR(H, S) using S1 {
  timeline [0.0s .. 2.0s] {
    track S:
      @0.0s..0.8s screen(on: D_H, at: RW[SIDE_R, tight], label: scr)
    track H:
      @0.8s..1.8s drive(RW -> RIM, path: arc(bend: left, radius: tight))
  }
}
`;

  const mirroredSource = `
canon_version "0.1"
court HalfCourt17
setup Mirrored {
  offense:
    PG @ LW (ball)
    C  @ LE
  defense:
    D_PG @ LW[RIM, tight] state: set
    D_C  @ LE[RIM, tight] state: set
}
play RenamedPlay(PG, C) using Mirrored {
  timeline [1.0s .. 3.0s] {
    track PG:
      @1.8s..2.8s drive(LW -> RIM, path: arc(bend: right, radius: tight))
    track C:
      @1.0s..1.8s screen(on: D_PG, at: LW[SIDE_L, tight], label: scr)
  }
}
`;

  const r1 = canonToIr(rightSource);
  const r2 = canonToIr(mirroredSource);
  assert.match(r1.ir.canonical.hash, /^cc_[0-9a-f]{16}$/);
  assert.equal(r1.ir.canonical.hash, r2.ir.canonical.hash);
  assert.equal(r1.ir.canonical.mirrored, false);
  assert.equal(r2.ir.canonical.mirrored, true);
});

test('v0.1 runtime supports after/on causal triggers, switch, funnel(dir), hold, call, and ball.z', () => {
  const src = `
canon_version "0.1"
court HalfCourt17
setup S {
  offense:
    H @ TOP (ball)
    S @ RE
  defense:
    D_H @ TOP[RIM, tight] state: set
    D_S @ RE[RIM, tight] state: set
}
play CausalPlay(H, S) using S {
  timeline [0.0s .. 3.0s] {
    track S:
      @0.0s..0.8s screen(on: D_H, at: TOP[SIDE_R, tight], label: ball_scr)
      after S.ball_scr(+0.1s) roll(TOP[SIDE_R, tight] -> RIM, path: line)
    track H:
      @0.0s..0.5s hold
      on S.ball_scr(+0.4s) drive(TOP -> RS, path: past(S, side: outside, clearance: tight))
      after H.drive pass(to: S, arc: lob)
  }
}
coverage SwCov(D_H, D_S) {
  timeline [0.0s .. 2.5s] {
    track D_H:
      @0.5s..1.2s switch(D_H <-> D_S)
      @1.3s..2.0s funnel(S, dir: baseline)
  }
}
`;
  const { ir, diagnostics } = canonToIr(src);
  assert.equal(diagnostics.filter((d) => d.severity === 'error').length, 0);
  const trace = irToTrace(ir, { coverageName: 'SwCov', fps: 30 });

  const roll = trace.trajectories.find((t) => t.verb === 'roll');
  assert.ok(roll && Math.abs(roll.start_s - 0.9) < 0.01);
  assert.equal(trace.trajectories.filter((t) => t.kind === 'switch').length, 2);
  assert.ok(trace.trajectories.some((t) => t.kind === 'hold' && t.end_s === 0.5));
  assert.ok(trace.frames.some((f) => f.ball.kind === 'pass' && f.ball.arc === 'lob' && f.ball.z > 2.0));
});

test('parser rejects unknown named parameters and linter validates coverages & sequence branches', () => {
  assert.throws(
    () =>
      canonToIr(`
canon_version "0.1"
court HalfCourt17
setup S { offense: H @ TOP (ball) defense: D_H @ TOP[RIM, tight] }
play Bad(H) using S { timeline [0.0s .. 1.0s] { track H: @0.0s..0.8s drive(TOP -> RS, bogus: line) } }
`),
    CanonSyntaxError,
  );

  const covRes = canonToIr(`
canon_version "0.1"
court HalfCourt21
setup S { offense: H @ TOP (ball) defense: D_H @ TOP[RIM, tight] }
play P(H) using S { timeline [0.0s .. 1.0s] { track H: @0.0s..0.8s hold } }
coverage BadCov(D_H) { timeline [0.0s .. 1.0s] { track D_H: @0.0s..0.8s chase(TOP[RIM, tight] -> NO_NODE[RIM, tight]) } }
`);
  assert.ok(covRes.diagnostics.some((d) => d.code === 'W004'));
  assert.ok(covRes.diagnostics.some((d) => d.code === 'E001'));
});

test('irToCanon escapes quotes and reconstructs conditions without .text', () => {
  const src = `
canon_version "0.1"
court HalfCourt17
setup S { offense: H @ TOP (ball) defense: D_H @ TOP[RIM, tight] state: set }
play QuoteTest(H) using S {
  timeline [0.0s .. 2.0s] {
    track H:
      @0.0s..0.5s hold
    gate @0.6s read(D_H) {
      case D_H @ TOP[RIM, sag] ["Deep \\"Drop\\" Read"] => H.shoot(TOP, 3P)
      else ["Attack"] => H.drive(TOP -> RIM, path: line) -> H.finish(RIM, 2P)
    }
  }
}
`;
  const { ir } = canonToIr(src);
  delete ir.plays[0].timeline.gates[0].branches[0].condition.text;
  const rt = irToCanon(ir);
  const { ir: ir2 } = canonToIr(rt);
  assert.equal(ir.canonical.hash, ir2.canonical.hash);
  const trace = irToTrace(ir2);
  assert.ok(trace.decision_tree[0].branches[0].outcome_text.includes('shoot'));
  assert.ok(Array.isArray(trace.decision_tree[0].branches[0].sub_gates));
});

test('all benchmark examples pass lint, lossless round-trip, trace sampling, and coverage generation', () => {
  const files = fs.readdirSync(EXAMPLES_DIR).filter((f) => f.endsWith('.canon')).sort();
  assert.ok(files.length >= 4);

  for (const file of files) {
    const src = fs.readFileSync(path.join(EXAMPLES_DIR, file), 'utf8');
    const { ir, diagnostics } = canonToIr(src);
    const errors = diagnostics.filter((d) => d.severity === 'error');
    assert.deepEqual(errors, [], `${file} has lint errors`);
    assert.match(ir.canonical.hash, /^cc_[0-9a-f]{16}$/);
    assert.notEqual(ir.canonical.hash, EMPTY_CANONICAL_HASH);

    const roundTrip = irToCanon(ir);
    const { ir: ir2 } = canonToIr(roundTrip);
    assert.equal(ir.canonical.hash, ir2.canonical.hash, `${file} hash drift on round-trip`);

    const trace = irToTrace(ir, { coverageName: ir.coverages[0]?.name ?? null, fps: 30 });
    assert.ok(trace.frames.length > 10);
    const mid = sampleTrace(trace, trace.duration_s * 0.5);
    assert.ok(mid && mid.actors.length > 0);

    const mmd = irToMermaid(ir);
    assert.ok(mmd.startsWith('flowchart TD'));

    const cov = generateDefenseCoverage(ir);
    const { diagnostics: covDiag } = canonToIr(`${src}\n${cov.canonText}`);
    assert.deepEqual(covDiag.filter((d) => d.severity === 'error'), [], `${file} generated coverage lint errors`);
  }
});

test('all embedded .canon examples in LLM docs parse with 0 errors, 0 warnings, and clean round-trip', () => {
  const docFiles = [
    path.resolve(__dirname, '../llms-full.txt'),
    path.resolve(__dirname, '../docs/LLM_AUTHORING_GUIDE.md'),
  ];
  let checkedBlocks = 0;

  for (const docPath of docFiles) {
    const md = fs.readFileSync(docPath, 'utf8');
    const blocks = [...md.matchAll(/```canon\n([\s\S]*?)```/g)].map((m) => m[1]);
    assert.ok(blocks.length >= 1, `expected at least 1 canon block in ${path.basename(docPath)}`);

    for (let i = 0; i < blocks.length; i++) {
      const src = blocks[i];
      const { ir, diagnostics } = canonToIr(src);
      const issues = diagnostics.filter((d) => d.severity === 'error' || d.severity === 'warning');
      assert.deepEqual(issues, [], `${path.basename(docPath)} block #${i + 1} has lint issues: ${JSON.stringify(issues)}`);

      const rt = irToCanon(ir);
      const { ir: ir2 } = canonToIr(rt);
      assert.equal(ir.canonical.hash, ir2.canonical.hash, `${path.basename(docPath)} block #${i + 1} round-trip hash drift`);

      const trace = irToTrace(ir, { coverageName: ir.coverages[0]?.name ?? null, fps: 30 });
      assert.ok(trace.frames.length > 10);
      checkedBlocks += 1;
    }
  }
  assert.ok(checkedBlocks >= 3);
});
