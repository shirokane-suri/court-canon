# CourtCanon DSL Specification (`.canon` v0.1)

[English](./DSL_SPEC.md) | [日本語](./ja/DSL_SPEC.md)

This document defines the formal grammar (EBNF), static lint rules, and canonicalization algorithm for **CourtCanon DSL (`.canon` v0.1)**.

---

## 1. EBNF Grammar (v0.1)

```ebnf
Program        ::= Header SetupDecl* (PlayDecl | CoverageDecl)+ ;

Header         ::= "canon_version" StringLit
                   "court" CourtProfile ;
CourtProfile   ::= "HalfCourt17" | "HalfCourt21" ;  (* HalfCourt21 reserved for v0.2 *)

(* --- Initial Setup --- *)
SetupDecl      ::= "setup" Ident "{"
                     "offense" ":" OffenseSlot+
                     "defense" ":" DefenseSlot+
                   "}" ;

OffenseSlot    ::= RoleId "@" Anchor BallFlag? RoleAttrs? ;
BallFlag       ::= "(" "ball" ")" ;
RoleAttrs      ::= "[" Attr ("," Attr)* "]" ;

DefenseSlot    ::= DefId "@" Anchor PostureAttr? ;
Anchor         ::= NodeId "[" Dir8 ("," Dist)? "]"
                 | NodeId ;
PostureAttr    ::= "state" ":" Posture ;

Dir8           ::= "RIM" | "SHADE_L" | "SHADE_R"
                 | "SIDE_L" | "SIDE_R"
                 | "TRAIL_L" | "TRAIL" | "TRAIL_R" ;
Dist           ::= "tight" | "gap" | "sag" | "help" ;
Posture        ::= "set" | "recovering" | "screened" | "sealed" | "displaced" ;

(* --- Play & Coverage Modules --- *)
PlayDecl       ::= "play" Ident "(" ParamList? ")" UsingClause? "{"
                     TimelineBlock
                   "}" ;
UsingClause    ::= "using" Ident ;

CoverageDecl   ::= "coverage" Ident "(" ParamList? ")" "{"
                     TimelineBlock
                   "}" ;

TimelineBlock  ::= "timeline" "[" TimeLit ".." TimeLit "]" "{"
                     TimelineItem+
                   "}" ;

TimelineItem   ::= TrackDecl | GateDecl ;
TrackDecl      ::= "track" ActorId ":" TimedAction+ ;
TimedAction    ::= TimeSpec ActionExpr ;

TimeSpec       ::= "@" TimeLit ".." TimeLit
                 | "@" TimeLit
                 | "after" EventRef Offset?
                 | "on" EventRef Offset? ;
Offset         ::= "(" ("+" | "-") TimeLit ")" ;
EventRef       ::= Ident "." Ident ;

(* --- Actions --- *)
ActionExpr     ::= MoveAction
                 | DefAction
                 | ScreenAction
                 | PassAction
                 | ShootAction
                 | PostAction
                 | CallAction
                 | "hold" ;

MoveAction     ::= ("move" | "cut" | "drive" | "roll" | "pop" | "slip" | "reject" | "lift" | "drift")
                   "(" Anchor "->" Anchor
                       ("," "path" ":" PathExpr)?
                       ("," "label" ":" Ident)?
                   ")" ;

DefAction      ::= ("chase" | "navigate" | "shift" | "drop" | "show" | "recover" | "tag" | "closeout")
                   "(" Anchor ("->" Anchor)?
                       ("," "path" ":" PathExpr)?
                       ("," "label" ":" Ident)?
                   ")"
                 | "funnel" "(" RoleId ("," "dir" ":" FunnelDir)? ")"
                 | "switch" "(" DefId "<->" DefId ")" ;
FunnelDir      ::= "sideline" | "baseline" | "middle" | "weak_hand" ;

ScreenAction   ::= "screen" "("
                     ("on" | "target") ":" DefId ","
                     "at" ":" Anchor
                     ("," "label" ":" Ident)?
                   ")" ;

PassAction     ::= "pass" "("
                     ("to" ":")? RoleId
                     ("," "arc" ":" PassArc)?
                     ("," "label" ":" Ident)?
                   ")" ;
PassArc        ::= "flat" | "bounce" | "lob" ;

ShootAction    ::= ("shoot" | "finish") "(" Anchor ("," ("2P" | "3P"))? ")" ;
PostAction     ::= ("seal" | "post_up") "(" Anchor ("," "vs" ":" DefId)? ")" ;
CallAction     ::= "call" Ident "(" ArgList? ")" ;

(* --- Topological Paths --- *)
PathExpr       ::= PathSeg ("->" PathSeg)* ;
PathSeg        ::= "line"
                 | "arc" "(" "bend" ":" BendDir ("," "radius" ":" Radius)? ")"
                 | "past" "(" ActorId ("," "side" ":" PassSide)? ("," "clearance" ":" Clearance)? ")"
                 | "curl" "(" "around" ":" ActorId ("," "clearance" ":" Clearance)? ")"
                 | "fade" "(" "away" ":" ActorId ")"
                 | "via" "(" NodeId ("," NodeId)* ")" ;

PassSide       ::= "over" | "under" | "outside" | "inside" ;
BendDir        ::= "out" | "in" | "left" | "right" ;
Radius         ::= "tight" | "wide" ;
Clearance      ::= "tight" | "wide" ;

(* --- Decision Tree Gates --- *)
GateDecl       ::= "gate" TimeSpec "read" "(" ParamList ")" "{"
                     CaseBranch+
                     ElseBranch?
                   "}" ;

CaseBranch     ::= "case" Condition Tag? "=>" BranchBody ;
ElseBranch     ::= "else" Tag? "=>" BranchBody ;
Tag            ::= "[" StringLit "]" ;

BranchBody     ::= "{" TimelineBlock "}"
                 | "{" ActionStmt+ "}"
                 | OutcomeExpr ;

ActionStmt     ::= ActorId "." ActionExpr ;
OutcomeExpr    ::= ActionStmt ("->" ActionStmt)* ;

Condition      ::= CondAtom (("&&" | "||") CondAtom)* ;
CondAtom       ::= Ident "@" Anchor
                 | Ident "in" "{" NodeId ("," NodeId)* "}"
                 | Ident "." Ident ("==" | "!=") Ident
                 | Ident "." Ident "(" CondArgList? ")"
                 | Ident "(" ArgList? ")"
                 | Ident ;
```

Unknown named parameters in `move`, `def_move`, `screen`, `pass`, `arc`, `past`, and `curl` are rejected with a `CanonSyntaxError`.

---

## 2. Static Linter Diagnostics (`engine/linter.mjs`)

| Code | Severity | Check |
| :---: | :---: | :--- |
| `E001` | `error` | Unknown `HalfCourt17` node ID in `setup`, `play`, `sequence` branch, `coverage`, or `via(...)`. |
| `E002` | `error` | Unknown `Dir8` value in any anchor. |
| `E003` | `error` | `play ... using SetupName` references an undefined `setup`. |
| `W001` | `warning` | Setup occupancy collision (multiple offensive players on the same node). |
| `W002` | `warning` | Required movement speed exceeds `7.8 m/s` (`MAX_REALISTIC_SPEED_MPS`). |
| `W003` | `warning` | Screen timing overlap (`past`/`curl` starts before the referenced screen has set). |
| `W004` | `warning` | Non-v0.1 court profile (e.g., `HalfCourt21`) falls back to `HalfCourt17`. |
| `I001` | `info` | PnR decision tree coverage completeness hint (`Drop/Under`, `Hedge/Blitz`, `Ice`, `Switch`). |

---

## 3. Canonicalization & 64-Bit SHA-256 Fingerprint (`cc_<16hex>`)

`canonicalizeCanon()` produces a deterministic structural fingerprint invariant to formatting, comments, left/right mirroring, role naming, display names/tags, track ordering, and start-time offsets:

1. **Right-Canonical Mirroring**: If the initial ball-handler (or, when centered at `TOP`/`NAIL`, the first screen direction `SIDE_L`/`SHADE_L`/`TRAIL_L` or first lateral move) is on the left (`x < -0.1`), mirror `setup` and `timeline` (`L* ↔ R*`, `*_L ↔ *_R`, `arc(bend: left ↔ right)`, `sequence` bodies, and `gate` conditions).
2. **Role Alpha-Renaming**: Deterministically rename offensive roles (`O1..O5`, starting with the ball-handler) and defensive roles (`D_O1..D_O5` / `D1..D5`).
3. **Time & Ordering Normalization**: Shift all interval timestamps by `-timeline.start_s`, sort tracks and setup roles by normalized actor ID, omit display-only names/tags, and serialize with deterministically sorted JSON object keys (`canon_hash_v: 1`).
4. **Hashing**: Compute FIPS 180-4 SHA-256 over the canonical UTF-8 JSON and format as `cc_<first 16 lowercase hex chars>` (64-bit collision resistance; `cc_0000000000000000` when no play is present).
