# Contributing to CourtCanon

Thank you for your interest in contributing to **CourtCanon**, the open standard and zero-dependency core engine for basketball strategy normalization!

## Guiding Principles

1. **Zero Runtime Dependencies**: Everything under `engine/` must remain pure, portable ES Modules that run identically in browsers, Node.js (`>=18`), Deno, Bun, and edge runtimes without a build step.
2. **Spec ↔ Schema ↔ Engine Parity**: Any syntax, geometry, or output change must update `docs/DSL_SPEC.md`, `docs/ARCHITECTURE.md`, `schema/*.json`, `engine/index.d.ts`, and `test/` together.
3. **Deterministic & Lossless**: Every `.canon` example must round-trip cleanly (`canonToIr` → `irToCanon` → `canonToIr`) with an identical `canonical.hash`.

## Local Verification

```bash
npm test
```

## Proposing Specification Changes (RFCs)

For changes to court profiles (`HalfCourt17` / `HalfCourt21`), 8-neighbor geometry, canonical hash rules, or IR/Trace schemas, please open a **Spec RFC** issue first so trade-offs can be discussed before implementation.

## Licensing of Contributions

By submitting a pull request, you agree that:
- Code, schemas, and tests (`engine/`, `schema/`, `test/`, `package.json`) are contributed under **Apache License 2.0**.
- Specification documents and tactical examples (`docs/`, `examples/`) are contributed under **CC BY 4.0**.
