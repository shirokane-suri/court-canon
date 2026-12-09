# CourtCanon DSL 仕様書（`.canon` v0.1 / 日本語版）

[English](../DSL_SPEC.md) | [日本語](./DSL_SPEC.md)

**CourtCanon DSL（`.canon` v0.1）** の構文概要、静的検証（Linter）ルール、および 64-bit SHA-256 正規化ハッシュ規則の日本語サマリです（完全な EBNF 正本は [docs/DSL_SPEC.md](../DSL_SPEC.md) を参照してください）。

---

## 1. 主要構文要素

- **ヘッダ**: `canon_version "0.1"` / `court HalfCourt17`（`HalfCourt21` は v0.2 予約・v0.1 では `W004` 警告）
- **初期配置 (`setup`)**: `offense:`（`Role @ Anchor (ball)? [attrs]?`）および `defense:`（`DefId @ Anchor state: Posture`）。`Dist` は `tight | gap | sag | help`。
- **プレイ (`play`) & 守備カバレッジ (`coverage`)**: `timeline [start .. end]` 内に `track Actor:` と `gate TimeSpec read(...)` を記述。
- **時刻指定 (`TimeSpec`)**: `@t0..t1` / `@t0` / `after Actor.event(±dt)` / `on Actor.event(±dt)`。
- **アクション**: 移動（`move`, `cut`, `drive`, `roll`, `pop`, `slip`, `reject`, `lift`, `drift`、すべて `path:`・`label:` 対応）、守備移動（`chase`, `navigate`, `shift`, `drop`, `show`, `recover`, `tag`, `closeout`, `funnel`, `switch`）、`screen`、`pass`、`shoot`/`finish`、`seal`/`post_up`、`call`、`hold`。
- **未知の名前付き引数**: `move` / `def_move` / `screen` / `pass` / `arc` / `past` / `curl` に未定義キーを書いた場合は `CanonSyntaxError` を送出します。

---

## 2. 静的検証（Linter）コード一覧

| コード | 重大度 | 内容 |
| :---: | :---: | :--- |
| `E001` | error | `setup` / `play` / `sequence` 分岐 / `coverage` / `via(...)` 内の未知ノード ID |
| `E002` | error | 未知の 8近傍方向（`Dir8`） |
| `E003` | error | 未定義 `setup` への `using` 参照 |
| `W001` | warning | `setup` 内の攻撃ノード重複 |
| `W002` | warning | 移動必要速度が上限 `7.8 m/s` を超過 |
| `W003` | warning | スクリーン成立前の `past` / `curl` タイミング重複 |
| `W004` | warning | v0.1 未実装プロファイル（`HalfCourt21` 等）のフォールバック警告 |
| `I001` | info | PnR 分岐木の主要4カバレッジ網羅性ヒント |

---

## 3. 正規化（Canonicalization）と 64-bit SHA-256 ハッシュ（`cc_<16hex>`）

1. **右基準ミラーリング**: ボール保持者（または `TOP`/`NAIL` 開始時の最初のスクリーン方向 `*_L` や横移動）が左側の場合、`setup`・`timeline`・`sequence` 分岐・`gate` 条件・`arc(left ↔ right)` を一括反転して右基準化。
2. **ロールα正規化**: ボール保持者を `O1` とし、`O1..O5` / `D_O1..D_O5` へ決定論的にリネーム。
3. **時刻・順序・キー正規化**: 開始時刻を `0.0s` 基準へシフト、トラックと初期配置を正規ロール順にソート、表示専用名／タグを除外し、JSON キーをアルファベット順に整列。
4. **ハッシュ生成**: 標準 SHA-256（FIPS 180-4）の先頭16桁（64-bit）を `cc_<16hex>` として出力（プレイなし時は `cc_0000000000000000`）。
