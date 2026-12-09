# CourtCanon Architecture Blueprint (v0.1)

[English](./ARCHITECTURE.md) | [日本語](./ja/ARCHITECTURE.md)

**Normalization of Basketball Strategy — Unified Model for Court Space, Defensive Leverage, Multi-Actor Timelines, Topological Trajectories, and Decision Trees**

---

## 1. Core Idea: Normalizing Basketball Strategy

The same "Side Pick & Roll" can be drawn in hundreds of incompatible ways depending on court side, jersey numbers, or coach-specific diagrams. **CourtCanon** normalizes half-court basketball tactics along four axes:

1. **Spatial Normalization**: Project continuous floor coordinates onto a semantic **17-node tactical graph (`HalfCourt17`)**.
2. **Directional Normalization**: Express defensive leverage and screen angles using a **Rim-Relative 8-Neighbor Ring (`Dir8`)** instead of absolute compass headings.
3. **Symmetry & Role Normalization**: Replace fixed positions with abstract role variables (`H`, `S`, `W`, `C1`, `C2`, ...) and canonicalize plays to **Right-Canonical** orientation with alpha-renaming (`O1..O5`, `D_O1..D_O5`).
4. **Temporal & Decision Normalization**: Represent overlapping actions on a **multi-actor timeline** with explicit observation points (`gate`) that compile to both a **Decision Tree** and deterministic playback traces.

---

## 2. Spatial Model: `HalfCourt17`

### 2.1 Coordinate System & Axis Handedness

CourtCanon uses **FIBA meters** on a top-down **Y-down** half-court coordinate system (`15.0m` wide × `14.0m` deep):
- **`x ∈ [-7.5, +7.5]`**: `+x` is **court-RIGHT** when facing the rim from `TOP` (`RS`, `RW`, `RC`); `-x` is **court-LEFT** (`LS`, `LW`, `LC`).
- **`y ∈ [0.0, 14.0]`**: `y = 0.0` is the **baseline**, the rim center is at `(0.0, 1.575)`, and `+y` extends toward half-court (`TOP` at `y = 8.4`).
- **`z ≥ 0.0`** (Layer 2 Trace `ball.z`): vertical elevation above the floor in meters (rim height `3.05m`).
- **Travel-relative perpendiculars**: For a movement vector `v = (dx, dy)` of length `L`, actor-RIGHT (`+90°` CW in Y-down) is `(-dy / L, dx / L)` and actor-LEFT (`-90°` CCW) is `(dy / L, -dx / L)`.

### 2.2 Canonical 17 Nodes (Exact `engine/court17.mjs` Coordinates)

| Group | Node ID | Name | Zone | Coordinates `(x, y)` [m] |
| :--- | :--- | :--- | :---: | :---: |
| Perimeter | `TOP` | Top of Key | `3P` | `(0.0, 8.4)` |
| Perimeter | `LS` / `RS` | Left / Right Slot | `3P` | `(-3.2, 7.6)` / `(+3.2, 7.6)` |
| Perimeter | `LW` / `RW` | Left / Right Wing | `3P` | `(-6.2, 4.8)` / `(+6.2, 4.8)` |
| Perimeter | `LC` / `RC` | Left / Right Corner | `3P` | `(-6.8, 1.1)` / `(+6.8, 1.1)` |
| High / Mid | `NAIL` | Nail (FT Center) | `MID` | `(0.0, 5.8)` |
| High / Mid | `LE` / `RE` | Left / Right Elbow | `MID` | `(-2.45, 5.8)` / `(+2.45, 5.8)` |
| High / Mid | `LSC` / `RSC` | Left / Right Short Corner | `MID` | `(-4.5, 2.3)` / `(+4.5, 2.3)` |
| Paint / Rim | `LB` / `RB` | Left / Right Low Block | `PAINT` | `(-2.45, 2.2)` / `(+2.45, 2.2)` |
| Paint / Rim | `LD` / `RD` | Left / Right Dunker Spot | `PAINT` | `(-1.5, 1.25)` / `(+1.5, 1.25)` |
| Paint / Rim | `RIM` | Rim / Restricted Area | `RIM` | `(0.0, 1.575)` |

Reference court dimensions: `THREE_PT_RADIUS_M = 6.75`, `THREE_PT_CORNER_X_M = 6.6`, `PAINT_HALF_WIDTH_M = 2.45`, `PAINT_DEPTH_M = 5.8`.

---

## 3. Rim-Relative 8-Neighbor Ring (`Dir8`)

Around any node `v`, let `u_rim = normalize(RIM - v)` point from `v` toward the rim (`0°`), and `r_perp = (-u_rim.y, u_rim.x)` point to the player's right when facing the rim (`+90°`):

```text
                        [ RIM (0°) ]
                             │
                SHADE_L(-45°)│ SHADE_R(+45°)
                       \     │     /
     SIDE_L (-90°) ───── ( Node v ) ───── SIDE_R (+90°)
                       /     │     \
               TRAIL_L(-135°)│ TRAIL_R(+135°)
                             │
                       [ TRAIL (180°) ]
```

### Distance Bands (`DIST_METERS`)
- `tight`: `0.85 m` (on-ball pressure, tight screen contact)
- `gap`: `1.75 m` (one-step cushion / help-gap positioning)
- `sag`: `2.85 m` (deep help / non-shooter sag)
- `help`: `2.85 m` (semantic alias for weak-side help depth)

### Discrete Defensive Postures (`Posture`)
`set` | `recovering` | `screened` | `sealed` | `displaced`

---

## 4. Multi-Actor Timeline, Causal Triggers & Gates

- **Explicit intervals**: `@0.8s..2.0s` (or instantaneous `@0.9s`).
- **Causal triggers**: `after Actor.event(+0.1s)` (relative to event end) and `on Actor.event(+0.4s)` (relative to event start). Events resolve against action `label:` names, verb names, and built-in aliases (`screen_set`, `pass_release`, `shot_release`).
- **Branching `gate`**: Evaluates defensive coverage states to branch into nested `timeline` blocks or action sequences (`A.pass(...) -> B.shoot(...)`).
- **Deterministic execution**: Only tracks authored in `play` and the selected `coverage` execute. Optional `autoRubScreens` (default `true`, opt-out via `autoRubScreens: false`) routes plain `line` cuts cleanly around active teammate screens.

---

## 5. Trajectory Primitives & Pass Arcs

| Primitive | Geometry | Typical Use |
| :--- | :--- | :--- |
| `line` | Straight segment | Backdoor cuts, rim rolls, direct drives |
| `arc(bend: out\|in\|left\|right, radius?: tight\|wide)` | Catmull-Rom curve with lateral offset | Banana cuts, 3P drift, reject drives |
| `past(Anchor, side: over\|under\|outside\|inside, clearance?: tight\|wide)` | Shoulder-clearance waypoint around actor | Screen rub, defender Over / Under navigation |
| `curl(around: Anchor, clearance?: tight\|wide)` | 3-point tight wrap around screener | Curl cuts toward the paint/rim |
| `fade(away: Anchor)` | Outward separation curve | Flare screens, trail pops |
| `via(Node, ...)` | Multi-node spline chain | Baseline loops, snake dribbles |

Primitives chain with `->` (e.g., `past(S, side: outside, clearance: tight) -> via(NAIL) -> line`).

**Pass arcs**: `flat` (lowest flight time, checked for pass-lane interception), `bounce` (pocket/entry passes), `lob` (high parabolic `z` arc over paint defenders).

---

## 6. Open RFCs (Design Trade-Offs)

| # | Topic | Current v0.1 Baseline |
| :---: | :--- | :--- |
| **C1** | Node granularity | `HalfCourt17` standard; `HalfCourt21` reserved for v0.2 (`W004` lint warning in v0.1). |
| **C2** | Rim-relative vs ball-line defense | Unified Rim-Relative 8-Neighbor ring + discrete `gap`/`sag`/`help` spacing. |
| **C3** | Exact timestamps vs causal timing | Both `@t0..t1` and `after`/`on` triggers supported in v0.1. |
| **C4** | Curve freedom vs canonicalization | Restricted to 6 discrete topological primitives (`line`, `arc`, `past`, `curl`, `fade`, `via`). |
| **C5** | Explicit vs autonomous defense | 100% explicit `coverage` modules + `generateDefenseCoverage()` scaffold generator. |
| **C6** | Roster skill separation | Abstract roles in `.canon` with optional attribute tags (`[shooter_3p, roller]`). |
| **C7** | Decision tree modularity | Composable sub-plays via `call PlayName(args...)`. |
| **C8** | Tactical realism validation | Benchmark play suite (`examples/*.canon`) + CI round-trip & schema validation. |
