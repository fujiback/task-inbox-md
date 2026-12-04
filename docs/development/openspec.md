# OpenSpec運用

## 目的と標準構成

軽量なAI駆動開発を行い、開発Intent（目的・背景・判断理由）を継続的に蓄積する。
公式の[標準ワークフロー][quickstart]と`spec-driven` Schemaを使用する。
初期構成では独自Schemaや独自Skillを作成しない。

| 保存先 | 役割 |
| --- | --- |
| `openspec/config.yaml` | 日本語、詳細度、成果物・操作の方針 |
| `openspec/specs/` | 実装済みの現行仕様 |
| `openspec/changes/<change>/` | 進行中のIntent、仕様差分、設計、tasks |
| `openspec/changes/archive/<日付>-<change>/` | 完了したChangeのIntentと判断の履歴 |
| `.agents/skills/openspec*/` | 公式CLIが生成するCodex向けSkillと参照資料 |

これらをすべてGit管理する。node_modulesはGit管理しない。
成果物の本文は日本語とし、構造見出し、SHALL/MUST、WHEN/THENなどの構文キーワード、
識別子、コマンドは原表記を保つ。公式生成Skillは翻訳・手編集せずに保持する。

## checkout後のセットアップ

Node.js 22.20.0以上とnpmを用意し、リポジトリのルートで実行する。
プラグイン本体はTypeScript、Node.jsは開発・検証用に使用する。

```sh
npm ci
npm run openspec -- --version
npm run openspec -- list
```

CLIはpackage.jsonとpackage-lock.jsonで固定する。グローバル導入は必須ではない。
標準Skill内の`openspec ...`は、PATHにCLIがなければ`npm run openspec -- ...`で実行する。
これは同じ公式CLIを呼び出すためのnpm経由の表記である。

Codexは[公式の対応表][tools]どおり`.agents/skills/`を参照する。
Skillが見えない場合はCodexを再起動するか、このcheckoutで新しいセッションを開始する。
既存checkoutではSkillを再生成する必要はない。

このリポジトリを初期化した[公式CLI][cli]のコマンドは次のとおり。
新しく同じ構成を用意するときに使用する。

```sh
openspec init --tools codex --scope project --profile core --language Japanese
```

`--scope project`でSkillをリポジトリに保存する。
config.yamlにも`skillsScope: project`を記録している。
profileは個人のグローバル設定に依存しないよう、生成・更新時に`core`を明示する。

## 通常の開発依頼から利用する

機能追加、不具合修正、リファクタリング、文書・設定の変更では、ユーザーが
Skill名やOpenSpecを指定しなくても利用する。純粋な調査・相談・説明だけなら
Changeを作らず、必要に応じてexploreで整理する。

1. `npm run openspec -- list --json`で既存Changeを確認する。
   同じIntentのChangeがあれば継続し、候補が複数あって特定できない場合だけ確認する。
2. `npm run openspec -- list --specs`で関連capabilityを探す。
   対象の仕様と変更箇所、関連テスト、必要な規約だけを読む。
3. 次の表から現在の段階に必要な公式Skillだけを読み、その手順に従う。
   判断に迷う場合は標準の`openspec` Skillで次の操作を選ぶ。

新しいChangeの名前は `YYYYMMDD-<intent>` とする。日付は作成日の日本時間、
intentは小文字英数字のkebab-caseとする（例: `20261205-implement-markdown-task-plugin`）。
日をまたいで実装を続けても作成日は変えない。既存のArchiveは改名しない。
標準archiveが追加する `YYYY-MM-DD-` は完了日であり、作成日の接頭辞と併存する。

| 段階 | 標準Skill | 成果 |
| --- | --- | --- |
| 調査・相談（必要時） | `openspec-explore` | 問題・選択肢の整理 |
| 提案 | `openspec-propose` | proposal、仕様差分、必要なdesign、tasks |
| 実装 | `openspec-apply-change` | tasksの実行・進捗更新 |
| 計画の修正 | `openspec-update-change` | Intentや計画と実装の整合 |
| 途中で仕様を同期（必要時） | `openspec-sync-specs` | Changeを開いたまま現行仕様へ反映 |
| 完了 | `openspec-archive-change` | 仕様の同期と日付付きArchive |

coreには上記6つとルーター`openspec`の計7 Skillが含まれる。
Codexでは`$openspec`、`$openspec-propose`などを明示指定してもよいが、必須ではない。

標準のproposeは計画の作成までを担当する。提案を提示してユーザーがレビューし、
実装の依頼を受けてapplyへ進む。実装中に前提や受入条件が変われば成果物も更新する。
全Skillや全Archiveを一括で読まず、[context運用](context.md)に従う。

## 成果物の詳細度

標準Schemaの成果物と構文を保ち、長さとシナリオの粒度を調整する。

- 小規模・低リスク: 目的、対象範囲、受入条件、検証を短く記録する。
  テンプレートの穴埋めだけの長文や、同じ背景の繰り返しを増やさない。
- 複数箇所の振る舞い変更: 影響する既存capabilityを使い、正常系・異常系を記録する。
- 高リスク: データ消失、互換性、安全性などへの影響、代替案、移行・復旧と検証を詳述する。

振る舞いを変えない純粋なリファクタリング・文書・ツール変更では、
Changeの`.openspec.yaml`に標準の`skip_specs: true`を設定できる。
この場合はdelta仕様を作らず、架空の要件を追加しない。
design.mdの要否は`openspec instructions design`の条件に従う。
必要な成果物を独自判断で省略するためのSchema変更は行わない。

## 完了とArchive

1. tasksの全項目について実装・検証結果を確認し、差分をレビューする。
   形式検証の成功だけで、受入条件や実装との整合性を確認した扱いにしない。
2. 実装、delta仕様、現行仕様、関連文書を照合する。
   未完了のtasks・検証・レビュー指摘や不整合があればChangeを進行中として残す。
3. 標準archive Skillでdeltaを現行仕様へ反映し、ChangeをArchiveする。
   CLIを直接使う場合も、同じ事前確認を済ませてから実行する。

   ```sh
   npm run openspec -- archive <change>
   npm run validate:openspec
   npm run validate:openspec:archived
   npm run lint:md
   ```

4. Archive先、更新した現行仕様、検証結果をPRに記載する。
   Archiveも同じ作業ブランチの変更に含め、[開発フロー](../../CONTRIBUTING.md)に従って
   PR作成直後にオートマージを有効にし、[CI運用](ci.md)に従ってCIを確認する。

`--skip-specs`や`--no-validate`で必要な仕様同期・検証を迂回しない。
仕様変更がないChangeは、上記の標準`skip_specs`宣言に従って扱う。
Archiveは将来の判断を支える履歴として保持し、現行仕様には実装済みの内容を残す。
Archiveやmainの全仕様を起動時に読み込む必要はない。

## 更新と再生成

CLI更新は作業ブランチで対象バージョンの公式リリースノートを確認して行う。
package.json、lockfile、公式Skill、影響する文書を同じPRで更新する。

```sh
npm install --save-dev --save-exact @fission-ai/openspec@<version>
npm run openspec -- init --tools codex --scope project --profile core
```

公式の更新コマンド`openspec update`は個人のprofile設定を使う。
このリポジトリではcoreを明示するため、同じく公式が対応するinitの再実行で更新する。

生成Skillにプロジェクト固有の方針を書き足さない。
[公式のプロジェクト設定][config]に従ってconfig.yamlのcontext、rules、operationsを使い、
詳細な運用の正本はこの文書に置く。検証コマンドは[CI運用](ci.md)を参照する。

[quickstart]: https://openspec.dev/docs/quickstart
[tools]: https://openspec.dev/docs/supported-tools
[cli]: https://openspec.dev/docs/cli
[config]: https://openspec.dev/docs/project-config
