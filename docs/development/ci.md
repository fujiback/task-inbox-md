# CI運用

## 実行契機と現在の検証

[CIワークフロー](../../.github/workflows/ci.yml)を次の場合に実行する。

- PRの作成、追加commit、再オープン。
- `main`へのpush。PRマージで更新された場合も含む。

必須チェックのジョブ名は`quality`とする。
文書だけの変更も対象に含め、パスによるワークフロー全体のスキップは行わない。
PRでは読み取り権限の`pull_request`イベントを使い、秘密情報を必要としない。

現在はアプリコードと技術スタックが未導入のため、次の検証を実行する。

| 検証 | ツール | ローカルでの実行例 |
| --- | --- | --- |
| Markdown | markdownlint-cli2 | `npx markdownlint-cli2@0.24.2 "**/*.md"` |
| GitHub Actionsの構文・式 | actionlint 1.7.12 | `actionlint` |

markdownlint-cli2の実行にはNode.jsとnpm、actionlintには実行ファイルの導入が必要。
CIではバージョンを固定したActionとDockerイメージを使用する。
commit前には`git diff --check`で差分の空白エラーも確認する。

## アプリコードを追加するとき

最初の実装PRで、単体テストの実行コマンドとCIステップを追加する。
採用した技術に応じてlint、型検査、ビルドも同じPRで追加し、
この文書にローカル実行コマンドを記載する。
初期CIの文書検証だけでアプリの検証済みとは扱わない。

テストが0件、実行コマンドが未定義、依存導入が失敗した状態を成功扱いにしない。
`continue-on-error`や`--if-present`で必須検証を回避しない。
CIとローカルで同じ検証を実行し、依存はロックファイルを使って再現する。
新しい検証も`quality`ジョブに追加するか、分離したジョブを必須チェックへ登録する。

## GitHub側での`main`保護

リポジトリのSettings → General → Pull Requestsで`Allow auto-merge`を有効にする。
各PRでも作成直後にオートマージを有効化する。手順は[開発フロー](../../CONTRIBUTING.md)を参照する。

文書とワークフローの追加だけでは直接pushや失敗したPRのマージを禁止できない。
管理者がリポジトリのSettingsから、`main`を対象とする有効なbranch ruleset、
または同等のbranch protectionを設定する。

1. PRを経由したマージを必須にする。
2. ステータスチェック`quality`の成功を必須にする。
   初回PRでCIを実行し、チェックが検出されてから選択する。
3. マージ前に最新の`main`に対してチェック済みであることを必須にする。
4. force pushとブランチ削除を禁止する。
5. 管理者や自動化アカウントにも適用し、PR・検証を迂回する例外を設けない。

設定後、PRなしの更新とチェック失敗時のマージが禁止されていることを確認する。
CIのジョブ名を変更するPRでは、必須チェックの登録も合わせて更新する。

イベントの仕様は[GitHub Actionsの公式資料][events]を参照する。

[events]: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows
