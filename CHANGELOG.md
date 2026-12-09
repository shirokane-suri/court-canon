# Changelog

All notable changes to `court-canon` are documented in this file.
This project follows [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-09

### Added
- Formal `.canon` v0.1 DSL lexer, recursive-descent parser, static linter, and deterministic timeline interpreter.
- `HalfCourt17` spatial graph and Rim-Relative 8-Neighbor defensive leverage geometry (`engine/court17.mjs`).
- 2-layer cross-platform interchange schemas (`court-canon-ir/0.1` and `court-canon-trace/0.1`) with full JSON Schema Draft 2020-12 definitions.
- Official converters: `canonToIr`, `irToCanon`, `irToTrace`, `irToMermaid`, `generateDefenseCoverage`, and `sampleTrace`.
- Deterministic 64-bit SHA-256 canonical hashing (`cc_<16hex>`) with right-canonical mirroring, alpha-renaming, time normalization, and key sorting (`engine/sha256.mjs`, `engine/linter.mjs`).
- Runtime support for `after`/`on` causal triggers, `switch(D_A <-> D_B)`, directional `funnel`, `hold`, `call`, and parabolic `ball.z` flight heights.
- AI / LLM authoring guides (`llms.txt`, `llms-full.txt`, `docs/LLM_AUTHORING_GUIDE.md`, `docs/ja/LLM_AUTHORING_GUIDE.md`).
- TypeScript declarations (`engine/index.d.ts`) and zero-dependency `node:test` test suite.
- Benchmark examples: Horns High PnR, UCLA Cut, Spain PnR, and Wing PnR defense coverages.
