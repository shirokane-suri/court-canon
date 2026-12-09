# CourtCanon Architecture Blueprint (v0.1 / 日本語版)

[English](../ARCHITECTURE.md) | [日本語](./ARCHITECTURE.md)

**Normalization of Basketball Strategy — 空間・守備ディレクション・タイムライン・軌道・分岐木の統合モデル**

---

## 1. 空間モデル：`HalfCourt17` と座標系規約

### 1.1 座標系・左手系／右手系規約（FIBA メートル・Y下向き）
- **`x ∈ [-7.5, +7.5]`**：`TOP` からリムを見たときの **右手側が `+x`**（`RS`, `RW`, `RC`）、**左手側が `-x`**（`LS`, `LW`, `LC`）。
- **`y ∈ [0.0, 14.0]`**：`y = 0.0` がベースライン、リム中心が `(0.0, 1.575)`、`+y` がハーフコート方向（`TOP` は `y = 8.4`）。
- **`z ≥ 0.0`**（Layer 2 Trace `ball.z`）：床面からの鉛直高さ [m]（リム高さ `3.05m`）。
- **進行方向基準の左右法線**：進行ベクトル `(dx, dy)`（長さ `L`）に対し、選手から見た **右（+90°）** は `(-dy/L, dx/L)`、**左（-90°）** は `(dy/L, -dx/L)`。

### 1.2 全17ノード代表座標（`engine/court17.mjs` 準拠）

| 区分 | ノードID | 名称 | ゾーン | 代表座標 `(x, y)` [m] |
| :--- | :--- | :--- | :---: | :---: |
| ペリメーター | `TOP` | Top of Key | `3P` | `(0.0, 8.4)` |
| ペリメーター | `LS` / `RS` | Left / Right Slot | `3P` | `(-3.2, 7.6)` / `(+3.2, 7.6)` |
| ペリメーター | `LW` / `RW` | Left / Right Wing | `3P` | `(-6.2, 4.8)` / `(+6.2, 4.8)` |
| ペリメーター | `LC` / `RC` | Left / Right Corner | `3P` | `(-6.8, 1.1)` / `(+6.8, 1.1)` |
| ハイ／ミドル | `NAIL` | Nail (FT Center) | `MID` | `(0.0, 5.8)` |
| ハイ／ミドル | `LE` / `RE` | Left / Right Elbow | `MID` | `(-2.45, 5.8)` / `(+2.45, 5.8)` |
| ハイ／ミドル | `LSC` / `RSC` | Left / Right Short Corner | `MID` | `(-4.5, 2.3)` / `(+4.5, 2.3)` |
| ペイント／リム | `LB` / `RB` | Left / Right Low Block | `PAINT` | `(-2.45, 2.2)` / `(+2.45, 2.2)` |
| ペイント／リム | `LD` / `RD` | Left / Right Dunker Spot | `PAINT` | `(-1.5, 1.25)` / `(+1.5, 1.25)` |
| ペイント／リム | `RIM` | Rim | `RIM` | `(0.0, 1.575)` |

---

## 2. リム基準8近傍リング（`Dir8`）と間合い（`DIST_METERS`）

- 方向：`RIM (0°)`、`SHADE_L (-45°)`、`SHADE_R (+45°)`、`SIDE_L (-90°)`、`SIDE_R (+90°)`、`TRAIL_L (-135°)`、`TRAIL (180°)`、`TRAIL_R (+135°)`。
- 距離バンド：`tight = 0.85m`、`gap = 1.75m`、`sag = 2.85m`、`help = 2.85m`。
- 守備体勢タグ（`Posture`）：`set` / `recovering` / `screened` / `sealed` / `displaced`。

---

## 3. マルチアクター・タイムライン、因果トリガー、軌道プリミティブ

- **時刻指定**：明示区間 `@0.8s..2.0s` に加え、`after Actor.event(+0.1s)` / `on Actor.event(+0.4s)` の因果トリガーに対応（`label:`・動詞名・`screen_set` / `pass_release` / `shot_release` へ解決）。
- **軌道プリミティブ（6種＋連鎖 `->`）**：`line`、`arc(bend: out|in|left|right, radius?: tight|wide)`、`past(Anchor, side: over|under|outside|inside, clearance?: tight|wide)`、`curl(around: Anchor, clearance?: tight|wide)`、`fade(away: Anchor)`、`via(Node, ...)`。
- **守備カバレッジ（`coverage`）**：`chase`/`navigate`/`shift`/`drop`/`show`/`recover`/`tag`/`closeout`/`funnel`/`switch` を第一級モジュールとして記述可能。
- **パス軌道**：`flat` / `bounce` / `lob`（`lob` とシュートは放物線の鉛直高さ `ball.z` を出力）。

詳細な Open RFCs（C1〜C8）および英語版正本は [docs/ARCHITECTURE.md](../ARCHITECTURE.md) を参照してください。
