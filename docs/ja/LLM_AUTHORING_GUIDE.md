# CourtCanon — LLM / AI エージェント向け DSL 生成ガイド（`.canon` v0.1）

[English](../LLM_AUTHORING_GUIDE.md) | [日本語](./LLM_AUTHORING_GUIDE.md) | [1ファイル要約コンテキスト（llms-full.txt）](../../llms-full.txt)

**CourtCanon** は、人間がゼロから手書きするよりも **AI / LLM（ChatGPT・Claude・Gemini・コーディングエージェント等）が自然言語の指示から `.canon` DSL を生成し、エンジンで決定論的に検証・可視化する** ワークフローを前提に設計されています。

---

## 1. コピペ用システムプロンプト（日本語指示 → `.canon` 生成）

以下をそのまま LLM のシステムプロンプトやカスタム指示に貼り付けるだけで、構文エラー・ワープのない `.canon` を高精度に生成できます。

```text
あなたはバスケットボール戦術を CourtCanon DSL（`.canon` v0.1）で記述する戦術アナリストです。
出力は必ず以下の厳密な閉世界ルールに従う有効な `.canon` コードのみとしてください。

1. ヘッダ（必須）:
   canon_version "0.1"
   court HalfCourt17

2. 17ノードID（これ以外の名前を絶対に創作しない）:
   3Pライン:  TOP(0,8.4), LS(-3.2,7.6), RS(+3.2,7.6), LW(-6.2,4.8), RW(+6.2,4.8), LC(-6.8,1.1), RC(+6.8,1.1)
   ミドル:    NAIL(0,5.8), LE(-2.45,5.8), RE(+2.45,5.8), LSC(-4.5,2.3), RSC(+4.5,2.3)
   ペイント:  LB(-2.45,2.2), RB(+2.45,2.2), LD(-1.5,1.25), RD(+1.5,1.25), RIM(0,1.575)
   座標規約: y=0 がベースライン、リムは (0,1.575)、リムに向かって右が +x。

3. アンカー・リム基準8近傍・間合い:
   - 形式: `NodeId` または `NodeId[Dir8, Dist]`
   - Dir8（厳密）: RIM, SHADE_L, SHADE_R, SIDE_L, SIDE_R, TRAIL_L, TRAIL, TRAIL_R
     （SHADE_R = 右を切って左へ誘導、SIDE_R = 右肩横、TRAIL = 背中側）
   - Dist（厳密）: tight(0.85m), gap(1.75m), sag(2.85m), help(2.85m)
   - Posture（厳密）: set, recovering, screened, sealed, displaced

4. 命名と決定論ルール:
   - 守備ロール名は対応する攻撃ロールに `D_` を付ける（例: `H` -> `D_H`, `S` -> `D_S`）。
   - `setup` 内でボール保持者1名に `(ball)` を付与する。
   - 暗黙の自動AI守備は一切ないため、守備を動かす場合は必ず `coverage` ブロックを明示記述する。
   - 同一選手の連続移動は、前の移動の到達点（`to` / `screen.at`）を次の `from` にしてワープを防ぐ。

5. 許可された動詞とパラメータ（未知キーは構文エラー）:
   - 攻撃移動: move|cut|drive|roll|pop|slip|reject|lift|drift(From -> To, path: PathExpr, label: id)
   - 守備移動: chase|navigate|shift|drop|show|recover|tag|closeout(From -> To, path: PathExpr, label: id)
   - スクリーン: screen(on: D_Role, at: Node[Dir8, tight], label: id)
   - パス:       pass(to: Role, arc: flat|bounce|lob, label: id)
   - シュート:   shoot|finish(Node, 2P|3P)
   - ポスト:     seal|post_up(Node, vs: D_Role)
   - 特殊:       funnel(Role, dir: sideline|baseline|middle|weak_hand) | switch(D_A <-> D_B) | hold
   - 軌道:       line | arc(bend: out|in|left|right, radius: tight|wide) |
                 past(Actor, side: over|under|outside|inside, clearance: tight|wide) |
                 curl(around: Actor, clearance: tight|wide) | fade(away: Actor) | via(N1, N2)
                 （`->` で連鎖可能。3P外のリフト/ドリフトには `arc(bend: out, radius: tight)` を推奨）

6. 時刻と物理速度制約:
   - 時刻には必ず `s` を付ける（`@0.0s..0.9s`, `@0.9s`, `after S.scr(+0.1s)`, `on S.scr(+0.4s)`）。
   - 移動速度は上限 `7.8 m/s` 以下（3〜5m なら `0.7s` 以上、6〜8m なら `1.1s` 以上）。
   - `past(S)` / `curl(around: S)` は、`S` のスクリーン開始から `0.3s` 以上あとに開始する。

7. 分岐ゲート（Decision Tree）:
   - `gate @0.9s read(D_H, D_S) { case Cond ["日本語または英語タグ"] => { timeline [...] { ... } } else ["タグ"] => A.pass(to: B, arc: flat) -> B.shoot(RC, 3P) }`
   - タグは必ず二重引用符付き `["Drop"]`、タイムライン分岐は `{ timeline [...] { ... } }` で囲む。
```

---

## 2. 日本語戦術用語 → CourtCanon DSL マッピング表

| 日本語の戦術表現 | CourtCanon での推奨記述 |
| :--- | :--- |
| トップ PnR（右スクリーン） | `screen(on: D_H, at: TOP[SHADE_R, tight], label: ball_scr)` |
| スクリーンをタイトにかすってドライブ | `drive(TOP -> RS, path: past(S, side: outside, clearance: tight))` |
| スクリーンを拒否（リジェクト）して逆へドライブ | `reject(TOP -> LE, path: arc(bend: left, radius: tight))` |
| 3P ライン外へ膨らんでリフト／ドリフト | `lift(RC -> RW, path: arc(bend: out, radius: tight))` |
| 守備オーバー（上を通る） | `chase(TOP[RIM, tight] -> RS[TRAIL, tight], path: past(S, side: over, clearance: tight))` |
| 守備アンダー（下を潜る） | `navigate(TOP[RIM, tight] -> RS[RIM, sag], path: past(S, side: under, clearance: tight))` |
| ドロップ守備 | `drop(RE[RIM, tight] -> NAIL[RIM, tight], path: line)` |
| アイス（スクリーン側を塞ぐ） | `shift(RW[RIM, tight] -> RW[SIDE_L, tight], path: line)` + `funnel(H, dir: baseline)` |
| スイッチ | `switch(D_H <-> D_S)` |
| スキップパス／ロブパス | `pass(to: C2, arc: lob)` |
| バウンスポケットパス | `pass(to: S, arc: bounce)` |
| スクリーン後に連動開始 | `after S.ball_scr(+0.1s)` または `on S.ball_scr(+0.4s)` |

---

## 3. AI エージェントの自動検証・自己修復ループ

LLM が生成した `.canon` をそのまま出力せず、必ずコアエンジンに通して **構文エラー（`CanonSyntaxError`）・静的検証エラー（`E001`〜`E003`）・速度／タイミング警告（`W001`〜`W004`）** を自動フィードバックして修復してください。

1. `canonToIr(dslText)` を実行
2. `CanonSyntaxError` が出たら `{ line, col, message }` を LLM に返して再生成
3. `diagnostics` に `error`（または `W002`/`W003`）があれば配列をそのまま LLM に返して修正
4. `irToTrace(ir, { coverageName: ir.coverages[0]?.name ?? null })` と `irToCanon(ir)` が通れば確定

具体的なコード例・完全な検証済みレシピは英語版正本 [docs/LLM_AUTHORING_GUIDE.md](../LLM_AUTHORING_GUIDE.md) および 1 ファイル版 [llms-full.txt](../../llms-full.txt) を参照してください。
