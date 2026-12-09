# CourtCanon

[English](./README.md) | [日本語](./README.ja.md)

**バスケットボール戦術の正規化（Normalization）と共通言語化のためのオープン標準仕様・DSL（`.canon`）・2層交換スキーマ（`IR` & `Trace`）＆ゼロ依存コアエンジン**

---

## Why CourtCanon? / なぜ作るのか

バスケットボールには、音楽における「楽譜」やチェス・将棋における「棋譜（PGN / CSA）」に相当する **機械可読かつ人間可読な戦術の共通言語** が存在しません。

**CourtCanon** は、ハーフコート戦術を以下の4層で正規化し、どのアプリ・研究ツール・AIエージェント・コーチングツール間でも戦術を損失なく交換・検証できるオープン標準を提供します：

1. **戦術ノードグラフ（`HalfCourt17`）**: トップ・スロット・ウイング・コーナー・エルボー・ネイル・ショートコーナー・ローブロック・ダンカー・リムの 17 戦術拠点＋エッジで空間を正規化。
2. **リム基準8近傍ディレクション（`Dir8`）**: ディフェンスとスクリーナーをノードの周囲8近傍スロットに配置し、シェード・アイス・トレイル・スクリーン角度を厳密表現。
3. **マルチアクター・タイムライン & 分岐ゲート**: 複数選手の同時並行動作、因果トリガー（`after` / `on`）、守備カバレッジ（`coverage`）、`gate` による Decision Tree 分岐を決定論的に記述。
4. **2層クロスプラットフォーム交換モデル（IR & Trace）**:
   - **Layer 1 (`court-canon-ir/0.1`)**: 意味・正規化交換モデル（`.canon` への完全可逆変換、Mermaid 出力、左右反転・ロール改名・トラック順・開始時刻差に不変な **64-bit SHA-256 正規化ハッシュ `cc_<16hex>`**）。
   - **Layer 2 (`court-canon-trace/0.1`)**: 展開済みスプライン＋ベイク済みフレーム（5〜60fps、3D ボール高さ `z` 含む）により、Web Canvas / Flutter / Unity / 動画レンダラー等の薄いクライアントがパーサーや曲線計算なしでそのまま再生可能。

> **Companion App**: インタラクティブな Web ワークベンチ、戦略ブック、SNS 動画書き出し機能は公式プロダクト **CourtCanon Studio** として別管理しています。本リポジトリ（`court-canon`）はオープン標準仕様・JSON Schema・標準サンプル・ゼロ依存コアエンジンに専念します。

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

const { ir, diagnostics } = canonToIr(canonSource);
const formattedDsl = irToCanon(ir);
const trace = irToTrace(ir, { coverageName: 'Horns_Drop', fps: 30 });
const frame = sampleTrace(trace, 1.4);
const mermaid = irToMermaid(ir);
const { canonText } = generateDefenseCoverage(ir);
```

---

## AI / LLM エージェント向けドキュメント

CourtCanon は人間が手書きするだけでなく、**AI / LLM が自然言語から `.canon` を生成し、エンジンで決定論的に検証・可視化する** 用途を主軸にしています：

- **[llms-full.txt](./llms-full.txt)** — 1ファイルで完結するコンパクトな LLM 用コンテキスト（そのままプロンプトへ投入可能）
- **[llms.txt](./llms.txt)** — AI エージェント・クローラー向け標準インデックス
- **[LLM 向け DSL 生成ガイド（日本語版）](./docs/ja/LLM_AUTHORING_GUIDE.md)** / **[English Guide](./docs/LLM_AUTHORING_GUIDE.md)** — コピペ用システムプロンプト、閉世界語彙表、日本語戦術用語マッピング、自動検証・自己修復ループ

---

## 仕様書（日本語版）

- [アーキテクチャ設計書（docs/ja/ARCHITECTURE.md）](./docs/ja/ARCHITECTURE.md)
- [DSL 仕様書（docs/ja/DSL_SPEC.md）](./docs/ja/DSL_SPEC.md)

---

## License & Trademarks / ライセンスと商標

研究・教育・個人利用・商用アプリや他社プラットフォームでの標準採用まで、帰属表示のみで自由にご利用いただけます。

| 対象 | ライセンス |
| :--- | :--- |
| **コアエンジン・コンバーター・型定義・JSON Schema** (`engine/`, `schema/`, `test/`, `package.json`) | **Apache License 2.0**（OSI認定 — [LICENSE](./LICENSE)） |
| **仕様書・設計書・LLMガイド・サンプル戦術** (`docs/`, `examples/`, `llms*.txt`) | **CC BY 4.0**（[LICENSE-SPEC](./LICENSE-SPEC)） |

帰属表示およびオープン標準「CourtCanon」と公式プロダクト「CourtCanon Studio」の商標ポリシーについては [NOTICE](./NOTICE) および [TRADEMARKS.md](./TRADEMARKS.md) を参照してください。
