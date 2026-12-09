# CourtCanon

[English](./README.md) | [日本語](./README.ja.md)

**Open Standard, Formal DSL (`.canon`), 2-Layer Interchange Schemas (`IR` & `Trace`), and Zero-Dependency Core Engine for the Normalization of Basketball Strategy**

---

## Why CourtCanon?

Basketball has no universal, machine-readable and human-readable tactical notation comparable to musical scores or chess PGN.

**CourtCanon** normalizes half-court basketball strategy across four layers so coaching apps, analytics pipelines, LLM agents, and 2D/3D renderers can exchange and verify tactics without loss:

1. **Spatial Node Graph (`HalfCourt17`)**: Projects continuous court space onto 17 semantic tactical landmarks (Top, Slots, Wings, Corners, Elbows, Nail, Short Corners, Low Blocks, Dunker Spots, Rim) with FIBA meter coordinates.
2. **Rim-Relative 8-Neighbor Direction (`Dir8`)**: Anchors defenders and screeners on an 8-point ring around any node (`RIM`, `SHADE_L/R`, `SIDE_L/R`, `TRAIL_L/R`, `TRAIL`) with discrete spacing bands (`tight`, `gap`, `sag`, `help`) to express shade, ice, trail, and screen angles cleanly.
3. **Multi-Actor Timeline & Branching Gates**: Models simultaneous player movements, causal triggers (`after` / `on`), composable defense `coverage` modules, and `gate` decision trees deterministically — executing strictly what is written in `.canon`.
4. **2-Layer Cross-Platform Interchange Models (`IR` & `Trace`)**:
   - **Layer 1 (`court-canon-ir/0.1`)**: Semantic, normalized interchange model with lossless round-trip conversion back to `.canon`, Mermaid decision-tree export, and a deterministic **64-bit SHA-256 canonical hash (`cc_<16hex>`)** invariant to left/right mirroring, role renaming, track ordering, and start-time offsets.
   - **Layer 2 (`court-canon-trace/0.1`)**: Pre-resolved splines and baked playback frames (5–60 fps, including 3D ball height `z`) so thin clients (Web Canvas, Flutter, Unity, video renderers) can play tactics without parsing `.canon` or computing curves.

> **Companion App**: Interactive visual workbench, playbook manager, and SNS video/diagram exporter are developed separately as **CourtCanon Studio**. This repository (`court-canon`) is dedicated strictly to the open standard, JSON Schemas, benchmark examples, and zero-dependency core engine.

---

## Repository Structure

```text
court-canon/
├── README.md                    # Project overview (English)
├── README.ja.md                 # Project overview (Japanese)
├── llms.txt                     # AI / LLM discovery index
├── llms-full.txt                # Single-file self-contained LLM authoring context
├── package.json                 # Zero-dependency ES Module package with TS types
├── LICENSE                      # Apache License 2.0 (engine/, schema/, package.json)
├── LICENSE-SPEC                 # CC BY 4.0 (docs/, examples/)
├── NOTICE                       # Attribution & license scope summary
├── TRADEMARKS.md                # Brand & compatibility mark policy
├── schema/                      # JSON Schema Draft 2020-12 (Apache-2.0)
│   ├── court-canon-ir.v0.1.schema.json     # Layer 1: CourtCanon IR
│   └── court-canon-trace.v0.1.schema.json  # Layer 2: CourtCanon Trace
├── docs/
│   ├── LLM_AUTHORING_GUIDE.md   # AI / LLM system prompt, vocabulary, timing & repair loop
│   ├── ARCHITECTURE.md          # Spatial graph, Dir8, timeline, trajectories & Open RFCs
│   ├── DSL_SPEC.md              # Formal .canon v0.1 EBNF, lint rules & canonicalization
│   └── ja/                      # Japanese specification & LLM authoring guide
├── engine/                      # Zero-dependency ES Modules core + index.d.ts
│   ├── court17.mjs              # HalfCourt17 nodes, edges & Rim-Relative 8-neighbor math
│   ├── lexer.mjs                # .canon tokenizer with line/column diagnostics
│   ├── parser.mjs               # Recursive-descent parser
│   ├── geometry.mjs             # Spline engine (line / arc / past / curl / fade / via)
│   ├── sha256.mjs               # Pure-JS synchronous FIPS 180-4 SHA-256
│   ├── linter.mjs               # Static linter + Right-Canonical SHA-256 hasher
│   ├── interpreter.mjs          # Deterministic timeline, causal triggers & gate compiler
│   ├── converters.mjs           # canonToIr / irToCanon / irToTrace / irToMermaid / sampleTrace
│   ├── index.mjs                # Public API barrel
│   └── index.d.ts               # TypeScript definitions
├── examples/                    # Benchmark half-court plays & defense coverages
│   ├── horns_high_pnr.canon
│   ├── ucla_cut_patterns.canon
│   ├── spain_pnr.canon
│   └── defense_coverages_and_non_linear.canon
└── test/                        # Zero-dependency node:test suite
```

---

## For AI / LLM Agents (Writing `.canon` Automatically)

CourtCanon is designed primarily for **AI / LLM authoring with deterministic engine verification**:

- **[llms-full.txt](./llms-full.txt)** — Drop this single compact file into any LLM context window to generate valid `.canon` v0.1 tactics on the first shot.
- **[llms.txt](./llms.txt)** — Standard AI crawler / agent index for the repository.
- **[docs/LLM_AUTHORING_GUIDE.md](./docs/LLM_AUTHORING_GUIDE.md)** ([日本語版](./docs/ja/LLM_AUTHORING_GUIDE.md)) — Copy-paste system prompts, closed-world vocabulary, distance-to-duration timing tables, top-10 failure fixes, and the `generate → canonToIr() → repair` tool loop.

---

## Core API Quick Start (Zero-Dependency ES Modules)

```bash
npm install @court-canon/core
```

```js
import {
  canonToIr,
  irToCanon,
  irToTrace,
  irToMermaid,
  generateDefenseCoverage,
  sampleTrace,
} from '@court-canon/core';

// 1. Parse & lint `.canon` DSL -> Layer 1 CourtCanon IR (`court-canon-ir/0.1`)
const { ir, diagnostics } = canonToIr(canonSource);

// 2. Lossless round-trip: Layer 1 IR -> formatted `.canon` DSL (identical canonical hash)
const formattedDsl = irToCanon(ir);

// 3. Compile Layer 1 IR -> Layer 2 Playback Trace (`court-canon-trace/0.1`, 30fps)
const trace = irToTrace(ir, { coverageName: 'Horns_Drop', fps: 30 });
const frame = sampleTrace(trace, 1.4);

// 4. Export Decision Tree to Mermaid `flowchart TD`
const mermaid = irToMermaid(ir);

// 5. Generate an editable `.canon` defense coverage scaffold
const { canonText } = generateDefenseCoverage(ir);
```

---

## Testing

Requires Node.js `>=18` (zero external dependencies):

```bash
npm test
```

---

## License & Trademarks

This repository is freely usable for research, education, personal projects, and commercial products with attribution:

| Scope | License |
| :--- | :--- |
| **Core engine, converters, TS types & JSON Schemas** (`engine/`, `schema/`, `test/`, `package.json`) | **Apache License 2.0** (OSI-approved — [LICENSE](./LICENSE)) |
| **Specification documents, LLM guides & tactical examples** (`docs/`, `examples/`, `llms*.txt`) | **CC BY 4.0** ([LICENSE-SPEC](./LICENSE-SPEC)) |

See [NOTICE](./NOTICE) and [TRADEMARKS.md](./TRADEMARKS.md) for attribution details and trademark boundaries between the open standard **CourtCanon** and **CourtCanon Studio**.
