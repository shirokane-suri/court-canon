# CourtCanon — LLM / AI Agent Authoring Guide (`.canon` v0.1)

[English](./LLM_AUTHORING_GUIDE.md) | [日本語](./ja/LLM_AUTHORING_GUIDE.md) | [Compact Single-File Context](../llms-full.txt)

**CourtCanon** is designed so LLMs and AI coaching agents can author valid, physically realistic, machine-verifiable basketball tactics from natural-language descriptions (e.g., *"Draw a Horns High PnR with Drop, Hedge, Ice, and Switch counters"*).

Because `.canon` has a strict parser (`CanonSyntaxError`) and deterministic static linter (`lintCanon`), following the closed-world vocabulary and rules below yields **zero-error, zero-teleport `.canon` on the first generation**.

---

## 1. Copy-Paste System Prompt (Drop into Any LLM)

Use this compact prompt block in ChatGPT, Claude, Gemini, or agent pipelines:

```text
You author half-court basketball tactics in CourtCanon DSL (`.canon` v0.1).
Output ONLY valid `.canon` code following these strict rules:

1. HEADER: Always start with:
   canon_version "0.1"
   court HalfCourt17

2. CLOSED NODE VOCABULARY (use ONLY these 17 exact IDs):
   Perimeter (3P): TOP (0,8.4), LS (-3.2,7.6), RS (+3.2,7.6), LW (-6.2,4.8), RW (+6.2,4.8), LC (-6.8,1.1), RC (+6.8,1.1)
   Midrange (MID): NAIL (0,5.8), LE (-2.45,5.8), RE (+2.45,5.8), LSC (-4.5,2.3), RSC (+4.5,2.3)
   Paint/Rim:      LB (-2.45,2.2), RB (+2.45,2.2), LD (-1.5,1.25), RD (+1.5,1.25), RIM (0,1.575)
   Coordinate convention: y=0 baseline, rim=(0,1.575), +x is offensive RIGHT facing the rim.

3. ANCHORS & 8-NEIGHBOR DIRECTIONS:
   - Offense anchor: NodeId or NodeId[Dir8, Dist]
   - Defense/Screener anchor: NodeId[Dir8, Dist] or NodeId
   - Dir8 (EXACT): RIM, SHADE_L, SHADE_R, SIDE_L, SIDE_R, TRAIL_L, TRAIL, TRAIL_R
     (Relative to facing the rim: RIM=0°, SHADE_R=+45° denies right/forces left, SIDE_R=+90°, TRAIL=180°)
   - Dist (EXACT): tight (0.85m), gap (1.75m), sag (2.85m), help (2.85m)
   - Posture (EXACT): set, recovering, screened, sealed, displaced

4. NAMING & DETERMINISM:
   - Name matchup defenders `D_<OffenseRole>` (e.g., H -> D_H, S -> D_S).
   - Mark exactly one offensive player with `(ball)` in `setup`.
   - ZERO hidden AI defense: defenders ONLY move if you write an explicit `coverage` block.
   - Always chain `from` of an actor's next move from their previous destination anchor (no teleports).

5. EXACT ACTION VERBS & PARAMETERS (unknown keys cause syntax errors!):
   - Offense move: move|cut|drive|roll|pop|slip|reject|lift|drift(From -> To, path: PathExpr, label: id)
   - Defense move: chase|navigate|shift|drop|show|recover|tag|closeout(From -> To, path: PathExpr, label: id)
   - Screen:       screen(on: D_Role, at: Node[Dir8, tight], label: id)
   - Pass:         pass(to: Role, arc: flat|bounce|lob, label: id)
   - Shot:         shoot|finish(Node, 2P|3P)
   - Post:         seal|post_up(Node, vs: D_Role)
   - Special:      funnel(Role, dir: sideline|baseline|middle|weak_hand) | switch(D_A <-> D_B) | hold
   - PathExpr:     line | arc(bend: out|in|left|right, radius: tight|wide) |
                   past(Actor, side: over|under|outside|inside, clearance: tight|wide) |
                   curl(around: Actor, clearance: tight|wide) | fade(away: Actor) | via(N1, N2)
                   (Chain with `->`.)

6. TIMING & PHYSICS:
   - Every time literal MUST end with `s` (e.g., `@0.0s..0.9s`, `@0.9s`, `after S.scr(+0.1s)`, `on S.scr(+0.4s)`).
   - Keep movement speed <= 7.8 m/s (use >= 0.7s for 3-5m moves, >= 1.1s for 6-8m moves).
   - When using `past(S)` or `curl(around: S)`, start >= 0.3s after `S`'s screen begins.

7. GATES (DECISION TREE):
   - `gate @0.9s read(D_H, D_S) { case Cond ["Tag"] => { timeline [...] { ... } } else ["Tag"] => A.pass(to: B, arc: flat) -> B.shoot(RC, 3P) }`
   - Branch tags MUST be double-quoted inside brackets: `["Drop"]`.
```

---

## 2. Closed-World Vocabulary Reference

LLMs frequently fail by inventing plausible-sounding synonyms (like `LEFT_WING`, `dribble`, `FRONT`, `1.2` without `s`). Only the exact tokens below are valid in v0.1.

### 2.1 The 17 `HalfCourt17` Nodes

| Node ID | Basketball Landmark | Zone | `(x, y)` [m] | Common LLM Mistake (DO NOT USE) |
| :--- | :--- | :---: | :---: | :--- |
| `TOP` | Top of the Key (center 3P) | `3P` | `(0.0, 8.4)` | `POINT`, `TOP_KEY` |
| `LS` / `RS` | Left / Right Slot (alley 3P) | `3P` | `(-3.2, 7.6)` / `(+3.2, 7.6)` | `LEFT_SLOT`, `L_SLOT` |
| `LW` / `RW` | Left / Right Wing (45° 3P) | `3P` | `(-6.2, 4.8)` / `(+6.2, 4.8)` | `LEFT_WING`, `WING_L` |
| `LC` / `RC` | Left / Right Corner (baseline 3P) | `3P` | `(-6.8, 1.1)` / `(+6.8, 1.1)` | `CORNER_L`, `L_CORNER` |
| `NAIL` | Free-throw line center | `MID` | `(0.0, 5.8)` | `FT`, `HIGH_POST`, `MIDDLE` |
| `LE` / `RE` | Left / Right Elbow | `MID` | `(-2.45, 5.8)` / `(+2.45, 5.8)` | `L_ELBOW`, `ELBOW_R` |
| `LSC` / `RSC` | Left / Right Short Corner | `MID` | `(-4.5, 2.3)` / `(+4.5, 2.3)` | `SHORT_CORNER_L` |
| `LB` / `RB` | Left / Right Low Block | `PAINT` | `(-2.45, 2.2)` / `(+2.45, 2.2)` | `LOW_POST`, `POST_L` |
| `LD` / `RD` | Left / Right Dunker Spot | `PAINT` | `(-1.5, 1.25)` / `(+1.5, 1.25)` | `DUNKER_L` |
| `RIM` | Restricted Area / Basket | `RIM` | `(0.0, 1.575)` | `HOOP`, `BASKET`, `PAINT` |

### 2.2 Rim-Relative 8-Neighbor Directions (`Dir8`)

Facing from a node toward `RIM`:
- `RIM` (`0°`): Directly between offensive player and basket (standard on-ball stance, flat ball screen).
- `SHADE_L` (`-45°`): Left of rim line → **denies left, forces drive RIGHT**.
- `SHADE_R` (`+45°`): Right of rim line → **denies right, forces drive LEFT** (e.g., Ice a right-side screen, or set a right-hip screen at `TOP[SHADE_R, tight]`).
- `SIDE_L` (`-90°`) / `SIDE_R` (`+90°`): Directly to the player's left / right shoulder (standard side PnR screen or Ice wall).
- `TRAIL_L` (`-135°`) / `TRAIL_R` (`+135°`) / `TRAIL` (`180°`): Behind the player away from the rim (trailing off-ball chase, Spain PnR back-screen at `NAIL[TRAIL, tight]`).

### 2.3 Path Primitives & Handedness

| Path Expression | Use When | Notes |
| :--- | :--- | :--- |
| `line` | Direct cut, rim roll, straight drop | Fastest / shortest path |
| `arc(bend: out, radius: tight\|wide)` | Perimeter lift/drift/banana cut | Always bows **away from the rim** (stays outside 3P arc) |
| `arc(bend: in, radius: tight\|wide)` | Inside-bowing drive | Always bows **toward the rim** |
| `arc(bend: left\|right, radius: tight\|wide)` | Directional drive / reject | Relative to travel direction (`left` = actor's left, `right` = actor's right) |
| `past(S, side: outside\|inside, clearance: tight\|wide)` | Offense rubbing off screener `S` | `outside` = away from rim; `inside` = rim-side |
| `past(S, side: over\|under, clearance: tight\|wide)` | Defense navigating screener `S` | `over` = high side; `under` = rim side |
| `curl(around: S, clearance: tight\|wide)` | Tight off-ball curl cut | Wraps tightly around `S` toward destination |
| `fade(away: D_S)` | Pop / flare away from defender | Separates away from `D_S` |
| `via(NAIL)` or `via(LE, LB)` | Multi-landmark continuous cut | Smooth spline through intermediate nodes |

> **LLM Tip**: For perimeter spacing moves (`lift`, `drift`), prefer `arc(bend: out, radius: tight)` over `left`/`right` — `out` automatically stays behind the 3-point line on both sides of the court.

---

## 3. Distance-to-Duration Cheat Sheet (Preventing `W002` Speed Warnings)

The static linter warns (`W002`) whenever `path_length / duration > 7.8 m/s`. Use these safe duration floors:

| Typical Move | Approx. Distance | Safe Duration |
| :--- | :---: | :---: |
| Short shift / elbow → slot (`RE -> RS`, `TOP -> RS`) | `2.5 – 3.5 m` | `0.65s – 0.90s` |
| Wing ↔ Corner / Slot ↔ Wing (`RC -> RW`, `LW -> LS`) | `3.5 – 4.5 m` | `0.80s – 1.00s` |
| Elbow / Top → Rim (`RE -> RIM`, `LE -> RIM`) | `4.8 – 5.2 m` | `0.85s – 1.10s` |
| Wing → Rim / Corner → Wing curved (`RW -> RIM`, `LC -> LW`) | `6.0 – 7.2 m` | `1.00s – 1.30s` |
| Full top → Rim (`TOP -> RIM`, `LC -> NAIL`) | `6.8 – 8.3 m` | `1.15s – 1.50s` |
| Cross-court skip cut (`LC -> RE`, `LW -> RB`) | `8.5 – 10.5 m` | `1.45s – 1.85s` |

**Screen timing rule (`W003`)**: If `S` runs `@0.0s..0.85s screen(on: D_H, ...)`, start `H`'s `past(S, ...)` at `@0.85s` (or `@0.35s+`, or `after S.screen_set` / `on S.screen_set(+0.4s)`).

---

## 4. Verified Tactical Recipes (0-Error Templates)

### Recipe A: Pick & Roll with Causal Triggers, Gate & Matching Switch Coverage

```canon
canon_version "0.1"
court HalfCourt17

setup SidePnR_Setup {
  offense:
    H  @ RW (ball) [handler, shooter_3p]
    S  @ RE        [big, roller]
    C1 @ RC        [shooter_3p]
    W  @ TOP       [shooter_3p]
    C2 @ LC        [shooter_3p]
  defense:
    D_H  @ RW[RIM, tight] state: set
    D_S  @ RE[RIM, tight] state: set
    D_C1 @ RC[RIM, tight] state: set
    D_W  @ TOP[RIM, gap]  state: set
    D_C2 @ LC[RIM, sag]   state: set
}

play SidePnR_Causal(H, S, C1, W, C2) using SidePnR_Setup {
  timeline [0.0s .. 3.0s] {
    track S:
      @0.0s..0.8s screen(on: D_H, at: RW[SIDE_L, tight], label: side_scr)
    track W:
      @0.2s..1.0s drift(TOP -> LS, path: arc(bend: out, radius: tight))

    gate after S.side_scr read(D_H, D_S) {
      case D_S in {NAIL, RIM} ["Drop"] => {
        timeline [0.8s .. 2.8s] {
          track H:
            @0.8s..1.8s drive(RW -> NAIL, path: past(S, side: outside, clearance: tight))
          track S:
            @1.0s..2.0s roll(RW[SIDE_L, tight] -> RIM, path: line)
          gate @1.85s read(D_S, D_C2) {
            case D_C2.tag(RIM) ["Tag -> Skip Corner 3P"] =>
              H.pass(to: C2, arc: lob) -> C2.shoot(LC, 3P)
            else ["Pocket -> Rim Finish"] =>
              H.pass(to: S, arc: bounce) -> S.finish(RIM, 2P)
          }
        }
      }

      case D_S.switch(onto: H) ["Switch"] => {
        timeline [0.8s .. 2.8s] {
          track S:
            @0.9s..1.8s seal(RB, vs: D_H)
          track H:
            @0.85s..1.75s hold
          gate @1.85s read(D_H) {
            case mismatch(S, D_H) ["Post Seal Mismatch"] =>
              H.pass(to: S, arc: bounce) -> S.finish(RIM, 2P)
            else ["Reset Top"] =>
              H.pass(to: W, arc: flat)
          }
        }
      }

      else ["Hedge -> Short Roll"] =>
        H.pass(to: S, arc: bounce) -> S.finish(RIM, 2P)
    }
  }
}

coverage SidePnR_Switch(D_H, D_S) {
  timeline [0.0s .. 2.5s] {
    track D_H:
      @0.8s..1.5s switch(D_H <-> D_S)
  }
}
```

### Recipe B: Off-Ball Pin-Down Curl vs Fade

```canon
canon_version "0.1"
court HalfCourt17

setup PinDown_Setup {
  offense:
    H @ TOP (ball) [handler]
    W @ LC         [shooter_3p]
    S @ LB         [big]
    C @ RC         [shooter_3p]
  defense:
    D_H @ TOP[RIM, tight] state: set
    D_W @ LC[RIM, tight]  state: set
    D_S @ LB[RIM, gap]    state: set
    D_C @ RC[RIM, sag]    state: set
}

play PinDown_Read(H, W, S, C) using PinDown_Setup {
  timeline [0.0s .. 2.8s] {
    track S:
      @0.0s..0.75s screen(on: D_W, at: LSC[TRAIL, tight], label: pindown)

    gate @0.8s read(D_W) {
      case D_W.state == recovering ["Trail -> Curl Rim"] => {
        timeline [0.8s .. 2.6s] {
          track W:
            @0.8s..2.0s cut(LC -> LE, path: curl(around: S, clearance: tight))
          track H:
            @1.6s..2.0s pass(to: W, arc: flat)
            @2.0s..2.5s hold
          gate @2.05s read(D_S) {
            case D_S @ LE ["Drop -> Pull-Up"] => W.shoot(LE, 2P)
            else ["Attack Rim"] => W.drive(LE -> RIM, path: line) -> W.finish(RIM, 2P)
          }
        }
      }

      else ["Cheating Over -> Flare 3P"] => {
        timeline [0.8s .. 2.5s] {
          track W:
            @0.8s..1.8s pop(LC -> LW, path: fade(away: D_W))
          track H:
            @1.6s..2.0s pass(to: W, arc: flat)
          gate @2.05s read(D_W) {
            case open(W, 3P) ["Open Wing 3P"] => W.shoot(LW, 3P)
            else ["Swing Corner"] => W.pass(to: C, arc: lob) -> C.shoot(RC, 3P)
          }
        }
      }
    }
  }
}
```

---

## 5. Top 10 LLM Failure Modes & Exact Fixes

| # | Common LLM Mistake | Symptom | Exact Fix |
| :---: | :--- | :--- | :--- |
| 1 | `@0.0..1.0` (missing `s`) | `CanonSyntaxError` | Always append `s`: `@0.0s..1.0s` |
| 2 | Unknown node (`LEFT_WING`, `FT`) | `E001` lint error | Use only the 17 exact `HalfCourt17` IDs |
| 3 | Unknown param key (`type: bounce`, `speed: fast`) | `CanonSyntaxError` | Only valid keys: `path`, `label`, `on`/`target`, `at`, `to`, `arc`, `vs`, `dir`, `bend`, `radius`, `side`, `clearance`, `around`, `away` |
| 4 | Missing `P` on shot (`shoot(RS, 3)`) | `CanonSyntaxError` | Write `2P` or `3P`: `shoot(RS, 3P)` |
| 5 | Unquoted gate tag (`[Drop]`) | `CanonSyntaxError` | Quote tags: `["Drop"]` |
| 6 | Bare `timeline` in `case` without `{ ... }` | `CanonSyntaxError` | Wrap timeline branches in braces: `=> { timeline [...] { ... } }` |
| 7 | `from` doesn't match actor's current anchor | Visual jump / warp | Start every chained move from the previous `to` (or `screen.at`) anchor |
| 8 | Too short duration (`@0.8s..1.2s` for 6m) | `W002` speed warning | Keep `length / duration <= 7.8 m/s` |
| 9 | `past(S)` starts at `@0.1s` while `S` screens `@0.0s..0.8s` | `W003` overlap warning | Start `past(S)` at `>= screen.start + 0.3s` or use `after S.label` |
| 10 | Expecting defenders to move automatically | Frozen defenders | Add explicit `coverage Name(D_H, D_S) { ... }` or call `generateDefenseCoverage(ir)` |

---

## 6. Agentic Generate → Verify → Repair Loop

When integrating `court-canon` into an LLM tool-calling agent, always run a deterministic verification loop before showing `.canon` to the user:

```js
import { canonToIr, irToCanon, irToTrace, CanonSyntaxError } from '@court-canon/core';

export function verifyGeneratedCanon(source) {
  try {
    const { ir, diagnostics } = canonToIr(source);
    const errors = diagnostics.filter((d) => d.severity === 'error');
    const warnings = diagnostics.filter((d) => d.severity === 'warning');
    if (errors.length > 0) {
      return { ok: false, stage: 'lint', errors, warnings };
    }
    // Verify trace compilation and canonical round-trip
    const trace = irToTrace(ir, { coverageName: ir.coverages[0]?.name ?? null, fps: 30 });
    const formatted = irToCanon(ir);
    return {
      ok: true,
      hash: ir.canonical.hash,
      warnings,
      formatted,
      duration_s: trace.duration_s,
    };
  } catch (err) {
    if (err instanceof CanonSyntaxError) {
      return {
        ok: false,
        stage: 'syntax',
        errors: [{ line: err.line, col: err.col, message: err.message }],
      };
    }
    throw err;
  }
}
```

If `ok === false` (or `warnings.length > 0`), feed the structured `errors` / `warnings` JSON back to the LLM to self-repair in 1 turn.
