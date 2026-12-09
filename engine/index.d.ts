// SPDX-License-Identifier: Apache-2.0

export type Dir8 =
  | 'RIM'
  | 'SHADE_L'
  | 'SHADE_R'
  | 'SIDE_L'
  | 'SIDE_R'
  | 'TRAIL_L'
  | 'TRAIL'
  | 'TRAIL_R';

export type DistBand = 'tight' | 'gap' | 'sag' | 'help';
export type Posture = 'set' | 'recovering' | 'screened' | 'sealed' | 'displaced';
export type CourtZone = '3P' | 'MID' | 'PAINT' | 'RIM';
export type PassArc = 'flat' | 'bounce' | 'lob';

export interface Vec2 {
  x: number;
  y: number;
}

export interface NodeDef {
  readonly id: string;
  readonly nameJa: string;
  readonly nameEn: string;
  readonly zone: CourtZone;
  readonly x: number;
  readonly y: number;
}

export interface Anchor {
  node: string;
  dir: Dir8 | null;
  dist: DistBand | null;
}

export interface Diagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;
  line: number;
  message: string;
}

export type TimeSpecIr =
  | { kind: 'interval'; start_s: number; end_s: number }
  | { kind: 'after' | 'on'; actor: string; event: string; offset_s: number };

export type PathSegIr =
  | { kind: 'line' }
  | { kind: 'arc'; bend: 'out' | 'in' | 'left' | 'right'; radius?: 'tight' | 'wide' }
  | { kind: 'past'; anchor: string; side: 'over' | 'under' | 'outside' | 'inside'; clearance?: 'tight' | 'wide' }
  | { kind: 'curl'; around: string; clearance?: 'tight' | 'wide' }
  | { kind: 'fade'; away: string }
  | { kind: 'via'; nodes: string[] };

export interface ActionIr {
  kind: 'move' | 'def_move' | 'screen' | 'pass' | 'shoot' | 'post' | 'funnel' | 'switch' | 'call' | 'hold';
  verb?: string;
  from?: Anchor;
  to?: Anchor | string;
  path?: PathSegIr[];
  on?: string;
  at?: Anchor;
  arc?: PassArc;
  points?: 2 | 3;
  vs?: string;
  target?: string;
  dir?: 'sideline' | 'baseline' | 'middle' | 'weak_hand';
  a?: string;
  b?: string;
  target_play?: string;
  args?: string[];
  label?: string;
}

export interface TimelineIr {
  start_s: number;
  end_s: number;
  tracks: Array<{ actor: string; actions: Array<{ time: TimeSpecIr; action: ActionIr }> }>;
  gates: Array<{
    time: TimeSpecIr;
    targets: string[];
    branches: Array<{
      kind: 'case' | 'else';
      tag: string;
      condition: Record<string, unknown>;
      body:
        | { kind: 'timeline'; timeline: TimelineIr }
        | { kind: 'sequence'; stmts: Array<{ actor: string; action: ActionIr }> };
    }>;
  }>;
}

export interface CourtCanonIr {
  schema_version: 'court-canon-ir/0.1';
  canon_version: string;
  court_profile: string;
  canonical: {
    hash: string;
    mirrored: boolean;
    play_name: string | null;
  };
  setups: Array<{
    name: string;
    offense: Array<{ role: string; anchor: Anchor; has_ball: boolean; attrs: string[] }>;
    defense: Array<{ role: string; anchor: Anchor; posture: Posture }>;
  }>;
  plays: Array<{ name: string; params: string[]; using_setup: string | null; timeline: TimelineIr }>;
  coverages: Array<{ name: string; params: string[]; timeline: TimelineIr }>;
}

export interface DecisionTreeBranch {
  index: number;
  tag: string;
  condition: string;
  outcome_text: string;
  sub_gates: DecisionTreeGate[];
}

export interface DecisionTreeGate {
  id: string;
  time: number;
  targets: string[];
  branches: DecisionTreeBranch[];
}

export interface TraceActorFrame {
  id: string;
  side: 'offense' | 'defense';
  x: number;
  y: number;
  posture: Posture;
  active_label: string | null;
  active_verb: string | null;
  is_screening: boolean;
  screen_target: string | null;
}

export interface TraceBallFrame {
  x: number;
  y: number;
  z: number;
  holder: string | null;
  in_flight: boolean;
  kind: 'hold' | 'pass' | 'shot' | 'shot_made';
  arc: PassArc;
  points: number;
  from_pos: Vec2 | null;
  to_pos: Vec2 | null;
}

export interface TraceFrameTelemetry {
  holder_id: string | null;
  holder_zone: CourtZone;
  nearest_def_id: string | null;
  nearest_def_dist_m: number | null;
  shot_window: 'WIDE_OPEN' | 'OPEN' | 'TIGHT' | 'CONTESTED';
  pass_risk: { defender: string; dist_m: number } | null;
}

export interface TraceFrame {
  t: number;
  actors: TraceActorFrame[];
  ball: TraceBallFrame;
  telemetry: TraceFrameTelemetry;
}

export interface CourtCanonTrace {
  schema_version: 'court-canon-trace/0.1';
  ir_hash: string;
  court: { profile: string; width_m: number; height_m: number; rim: Vec2 };
  play_name: string;
  setup_name: string;
  coverage_name: string | null;
  branch_path: string[];
  duration_s: number;
  fps: number;
  actors: Array<{ id: string; side: 'offense' | 'defense'; anchor: Anchor; attrs: string[]; initial_pos: Vec2 }>;
  trajectories: Array<{
    actor: string;
    side: 'offense' | 'defense';
    start_s: number;
    end_s: number;
    kind: string;
    verb: string | null;
    arc: PassArc | null;
    label: string;
    is_curved: boolean;
    length_m: number | null;
    speed_mps: number | null;
    waypoints: Vec2[];
    samples: Vec2[];
  }>;
  gates: Array<{
    id: string;
    time_s: number;
    targets: string[];
    chosen_index: number;
    chosen_tag: string;
    condition: string;
  }>;
  decision_tree: DecisionTreeGate[];
  frames: TraceFrame[];
}

export interface TraceCompileOptions {
  playName?: string;
  branchChoices?: Record<string, number>;
  coverageName?: string | null;
  fps?: number;
  autoRubScreens?: boolean;
}

export const COURT_WIDTH_M: number;
export const COURT_HEIGHT_M: number;
export const RIM_POS: Readonly<Vec2>;
export const THREE_PT_RADIUS_M: number;
export const THREE_PT_CORNER_X_M: number;
export const PAINT_HALF_WIDTH_M: number;
export const PAINT_DEPTH_M: number;
export const NODES: Readonly<Record<string, NodeDef>>;
export const MOVE_EDGES: ReadonlyArray<readonly [string, string]>;
export const DIR8_ANGLES: Readonly<Record<Dir8, number>>;
export const DIR8_LIST: ReadonlyArray<Dir8>;
export const DIST_METERS: Readonly<Record<DistBand, number>>;
export const MIRROR_NODE: Readonly<Record<string, string>>;
export const MIRROR_DIR8: Readonly<Record<Dir8, Dir8>>;
export const IR_SCHEMA_VERSION: 'court-canon-ir/0.1';
export const TRACE_SCHEMA_VERSION: 'court-canon-trace/0.1';
export const MAX_REALISTIC_SPEED_MPS: number;
export const EMPTY_CANONICAL_HASH: string;

export class CanonSyntaxError extends Error {
  line: number;
  col: number;
  constructor(message: string, line: number, col: number);
}

export function nodePos(nodeId: string): Vec2;
export function rimUnitVector(pt: Vec2): Vec2;
export function resolveAnchor(anchor: Anchor | string | null, defaultDist?: DistBand): Vec2;
export function ringPointsAround(nodeId: string, dist?: DistBand): Array<{ dir: Dir8; x: number; y: number }>;
export function quantizeToAnchor(pt: Vec2): Anchor;
export function zoneAtPoint(pt: Vec2): CourtZone;
export function tokenize(source: string): Array<{ type: string; value: string | number; line: number; col: number; raw?: string }>;
export function parseCanon(source: string): Record<string, unknown>;
export function buildTrajectory(
  start: Vec2,
  end: Vec2,
  pathSegs?: PathSegIr[],
  resolveActorPos?: (actorId: string) => Vec2 | null,
): { waypoints: Vec2[]; samples: Vec2[]; lengthM: number; isCurved: boolean; sampleAt: (u: number) => Vec2 };
export function passInterceptionDistance(from: Vec2, to: Vec2, defPt: Vec2): number;
export function sha256Hex(input: string): string;
export function lintCanon(ast: Record<string, unknown>): Diagnostic[];
export function canonicalizeCanon(
  ast: Record<string, unknown>,
  playName?: string | null,
): { mirrored: boolean; hash: string; canonicalPlay: Record<string, unknown> | null };
export function extractDecisionTree(play: Record<string, unknown>): DecisionTreeGate[];
export function compileSimulation(ast: Record<string, unknown>, options?: TraceCompileOptions): Record<string, unknown>;
export function sampleFrame(sim: Record<string, unknown>, tRaw: number): Record<string, unknown>;
export function astToIr(ast: Record<string, unknown>): CourtCanonIr;
export function canonToIr(source: string): { ir: CourtCanonIr; diagnostics: Diagnostic[] };
export function irToAst(ir: CourtCanonIr): Record<string, unknown>;
export function irToCanon(ir: CourtCanonIr): string;
export function irToTrace(ir: CourtCanonIr, options?: TraceCompileOptions): CourtCanonTrace;
export function sampleTrace(trace: CourtCanonTrace, tRaw: number): TraceFrame | null;
export function irToMermaid(ir: CourtCanonIr, options?: { playName?: string }): string;
export function generateDefenseCoverage(
  ir: CourtCanonIr,
  options?: { playName?: string; branchChoices?: Record<string, number>; coverageName?: string },
): { coverageName: string; coverageIr: CourtCanonIr['coverages'][number]; canonText: string };
