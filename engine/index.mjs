// SPDX-License-Identifier: Apache-2.0
/**
 * CourtCanon Core Engine — Public API Entrypoint
 *
 * Layered Pipeline:
 *   .canon DSL  ──canonToIr()──►  CourtCanon IR (Layer 1)  ──irToTrace()──►  CourtCanon Trace (Layer 2)
 *               ◄──irToCanon()──                           ──irToMermaid()──► Mermaid Decision Tree
 */

export {
  COURT_HEIGHT_M,
  COURT_WIDTH_M,
  DIR8_ANGLES,
  DIR8_LIST,
  DIST_METERS,
  MIRROR_DIR8,
  MIRROR_NODE,
  MOVE_EDGES,
  NODES,
  PAINT_DEPTH_M,
  PAINT_HALF_WIDTH_M,
  RIM_POS,
  THREE_PT_CORNER_X_M,
  THREE_PT_RADIUS_M,
  nodePos,
  quantizeToAnchor,
  resolveAnchor,
  rimUnitVector,
  ringPointsAround,
  zoneAtPoint,
} from './court17.mjs';
export { CanonSyntaxError, tokenize } from './lexer.mjs';
export { parseCanon } from './parser.mjs';
export { buildTrajectory, passInterceptionDistance } from './geometry.mjs';
export { EMPTY_CANONICAL_HASH, MAX_REALISTIC_SPEED_MPS, canonicalizeCanon, lintCanon } from './linter.mjs';
export { sha256Hex } from './sha256.mjs';
export { compileSimulation, extractDecisionTree, sampleFrame } from './interpreter.mjs';
export {
  IR_SCHEMA_VERSION,
  TRACE_SCHEMA_VERSION,
  astToIr,
  canonToIr,
  generateDefenseCoverage,
  irToAst,
  irToCanon,
  irToMermaid,
  irToTrace,
  sampleTrace,
} from './converters.mjs';
