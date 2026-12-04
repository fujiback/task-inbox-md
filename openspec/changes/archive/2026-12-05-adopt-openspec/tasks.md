# Tasks

## 1. 標準構成の導入

- [x] 1.1 CLIと標準Codex Skillを生成し、バージョンと再生成結果の一致を確認する。
- [x] 1.2 日本語・規模別の設定を追加し、instructionsへのcontextとrulesの反映を確認する。

## 2. 開発運用の接続

- [x] 2.1 AGENTS.mdと関連文書を更新し、通常依頼・段階的読み込み・Archiveの導線をレビューする。
- [x] 2.2 CIにOpenSpecと公式Skillの検証を追加し、既存lintとactionlintの成功を確認する。

## 3. 統合確認

- [x] 3.1 全成果物のstrict検証と差分レビューで、仕様・設定・文書の整合性を確認する。

## 検証結果

- npm ci成功、CLIは2.3.0。公式生成Skill全10ファイルの一覧とSHA-256が再生成結果と一致。
- 標準ProjectConfigSchemaでconfig.yamlを検証し、context・rules・operationsの注入を確認。
- npm run lint:md、strictでのChange検証、actionlint 1.7.12、git diff --check成功。
- 仕様、設定、AGENTS.md、開発・context・CI文書、PRテンプレートを照合してレビュー。
- npm auditの到達性判断と再評価日をdocs/development/ci.mdに記録。

## Workflow follow-up

- 完了したChangeをArchiveし、現行仕様とArchive済みChangeのstrict検証を実行する。
- PRを作成して直後にオートマージを有効にし、PRとmainのCI成功を確認する。
