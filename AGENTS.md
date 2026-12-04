# 開発エージェントの入口

## 必須ルール

- ハーネスのcontextとskill loadingはProgressive disclosureにする。
  起動時はこの入口と利用可能なスキルのメタデータだけを読み、
  タスクに必要な詳細を段階的に追加する。
- 通常の開発依頼には、ユーザーによるSkillの明示指定がなくてもOpenSpecを利用する。
  変更時は[OpenSpec運用](docs/development/openspec.md)に従い、
  既存Changeを確認して該当する公式Skillだけを読む。標準ワークフローを使用し、
  成果物は日本語、詳細度は変更規模・リスクに応じて調整する。
- 完了したChangeは検証・レビュー後にArchiveし、現行仕様と関連文書の整合性を保つ。
  生成Skill、設定、仕様、ChangeとArchiveはGit管理する。
- すべての変更は作業ブランチからPRを経由して`main`へ取り込む。
  コード、文書、設定、自動生成物にも適用する。`main`へ直接commit・pushしない。
- PR作成直後に必ずオートマージを有効にする。
  必須チェックなどのマージ条件が満たされたら、GitHubが自動でマージする。
- PR作成・更新時と`main`へのpush時にGitHub Actionsで検証する。
  失敗を修正してからマージし、検証の無効化で通過させない。

## 必要になったときに読む

| タスク | 参照先 |
| --- | --- |
| 開発依頼の計画・実装・完了、Intentの記録 | [OpenSpec運用](docs/development/openspec.md) |
| contextの追加、スキルの選択・追加、作業の引き継ぎ | [context運用](docs/development/context.md) |
| 変更の準備、commit、PR、レビュー | [開発フロー](CONTRIBUTING.md) |
| 検証コマンド、CI変更、`main`の保護設定 | [CI運用](docs/development/ci.md) |

参照先を起動時に一括で読み込まない。変更対象のファイル、関連テスト、
対象ディレクトリに適用される指示を確認してから編集する。
