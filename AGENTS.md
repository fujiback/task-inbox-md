# 開発エージェントの入口

## 必須ルール

- ハーネスのcontextとskill loadingはProgressive disclosureにする。
  起動時はこの入口と利用可能なスキルのメタデータだけを読み、
  タスクに必要な詳細を段階的に追加する。
- すべての変更は作業ブランチからPRを経由して`main`へ取り込む。
  コード、文書、設定、自動生成物にも適用する。`main`へ直接commit・pushしない。
- PR作成・更新時と`main`へのpush時にGitHub Actionsで検証する。
  失敗を修正してからマージし、検証の無効化で通過させない。

## 必要になったときに読む

| タスク | 参照先 |
| --- | --- |
| contextの追加、スキルの選択・追加、作業の引き継ぎ | [context運用](docs/development/context.md) |
| 変更の準備、commit、PR、レビュー | [開発フロー](CONTRIBUTING.md) |
| 検証コマンド、CI変更、`main`の保護設定 | [CI運用](docs/development/ci.md) |

参照先を起動時に一括で読み込まない。変更対象のファイル、関連テスト、
対象ディレクトリに適用される指示を確認してから編集する。
