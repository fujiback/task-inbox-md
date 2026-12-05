# CI運用

## 実行契機と現在の検証

[CIワークフロー](../../.github/workflows/ci.yml)を次の場合に実行する。

- PRの作成、追加commit、再オープン。
- `main`へのpush。PRマージで更新された場合も含む。
- バージョンタグのpush時はReleaseワークフローから同じ品質検証を呼び出す。
- リリースPRのマージ後はmain CIの成功を確認してAutomatic releaseが公開する。

必須チェックのジョブ名は`quality`とする。
文書だけの変更も対象に含め、パスによるワークフロー全体のスキップは行わない。
PRでは読み取り権限の`pull_request`イベントを使い、秘密情報を必要としない。

TaskInbox.md本体、Quintモデル、文書とOpenSpecの開発基盤を検証する。
Node.js 22.20.0以上とnpmを用意し、`npm ci`でlockfileから開発依存を導入する。
CIではNode.js 24を使用する。

| 検証 | ツール | ローカルでの実行例 |
| --- | --- | --- |
| Markdown | markdownlint-cli2 0.24.2 | `npm run lint:md` |
| 型検査 | TypeScript 7.0.2 | `npm run typecheck` |
| リリースメタデータ | Node.js | `npm run check:release-version` |
| 単体・故障注入 | Node.js test runner | `npm test` |
| モデルの型検査・不変条件 | Quint 0.35.0 | `npm run test:models` |
| モデルベーステスト | ITFトレースを実装へ再生 | `npm run test:mbt` |
| プラグインのビルド | esbuild 0.28.2 | `npm run build` |
| 現行仕様と進行中Change | OpenSpec 2.3.0 | `npm run validate:openspec` |
| Archive済みChangeの完了状態 | OpenSpec 2.3.0 | `npm run validate:openspec:archived` |
| 公式生成Skill | 同じCLIでの再生成・完全一致 | 下記参照 |
| GitHub Actionsの構文・式 | actionlint 1.7.12 | `actionlint` |

OpenSpecの検証は`--strict --no-interactive`で警告も失敗として扱う。
`--all`は現行仕様と進行中Changeを検証し、`--archived`はArchiveのtasks完了を検証する。
Archiveの過去deltaを現行仕様として再適用する検証ではない。
意味の整合性は[OpenSpec運用](openspec.md)に従って別途レビューする。

Markdown lintは既存の規則を維持し、管理文書とOpenSpec成果物に適用する。
ローカルの依存・生成Vault・キャッシュ・distは除外し、サンプルの原稿は検証する。
依存パッケージの文書と公式生成Skillは`.markdownlint-cli2.jsonc`で区別する。
公式Skillは上流の書式を変更せず、CIで次の完全一致を確認する。
追加・欠落・手編集した生成物は失敗する。

```sh
reference="$(mktemp -d)"
npm run openspec -- init "$reference" --tools codex --scope project \
  --profile core --no-animation
diff --recursive --unified "$reference/.agents/skills" .agents/skills
```

上記はBash用。PowerShellでは一時ディレクトリに同じinitを実行し、ファイル一覧と
各ファイルのSHA-256を比較する。生成先と比較対象を混同しない。
actionlintは実行ファイルの導入が必要。
CIではcommit SHAを固定したActionとバージョン固定のDockerイメージを使用する。
commit前には`git diff --check`で差分の空白エラーも確認する。

## 導入時の依存確認

2026-12-05の`npm audit`は開発依存にhigh 3件、low 4件を報告した。
highはOpenSpec → skills → tarの経路、lowはMarkdown lint → KaTeXの経路にある。
OpenSpec 2.3.0のSkill生成は同梱テキストを一時ローカルディレクトリからコピーするため、
tarによる外部アーカイブの展開を通らないことを導入済みコードで確認した。
Markdown lintもHTMLの生成・ブラウザへの挿入を行わない。
現行の検証経路では悪用条件に到達しないと判断し、上流の互換範囲を外す強制更新は行わない。
CLIや依存の更新時、または2026-12-12までに再評価し、外部Skillの取得やHTML描画を
追加する場合は先に修正版への移行を確認する。
根拠は[tarの公式Advisory][tar-advisory]と[KaTeXの公式Advisory][katex-advisory]を参照する。

## アプリコードを追加するとき

最初の実装PRで、単体テストの実行コマンドとCIステップを追加する。
採用した技術に応じてlint、型検査、ビルドも同じPRで追加し、
この文書にローカル実行コマンドを記載する。
初期CIの文書検証だけでアプリの検証済みとは扱わない。

テストが0件、実行コマンドが未定義、依存導入が失敗した状態を成功扱いにしない。
`continue-on-error`や`--if-present`で必須検証を回避しない。
CIとローカルで同じ検証を実行し、依存はロックファイルを使って再現する。
新しい検証も`quality`ジョブに追加するか、分離したジョブを必須チェックへ登録する。

## 実機テストと依存の実行

`npm run test:e2e` はWindows上のインストール済みObsidianに接続する。
専用Vaultとプロファイルだけを使い、既存Vaultは変更しない。GUIを持たないLinuxの
qualityでは実行せず、実機の実行条件と結果を[検証記録](../verification.md)に残す。
Quintモデルの範囲と再現方法は[モデル検証](../model-testing.md)を参照する。

`.npmrc` で依存のinstall scriptを無効にする。esbuildはlockfileで導入する
プラットフォーム別パッケージの実行ファイルを使用する。`npm ci` の後に型検査・
テスト・モデル検証・ビルドを明示実行する。追加依存には既知のhigh/criticalはなく、
上記のOpenSpecとMarkdown lint経由の既存7件は2026-12-05の再監査でも残っている。
プラグインにバンドルする処理ではこれらを読み込まない。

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
[tar-advisory]: https://github.com/advisories/GHSA-7c32-79xj-j3jp
[katex-advisory]: https://github.com/advisories/GHSA-238p-pmpm-9mq7
