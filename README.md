# TaskInbox.md

**An Obsidian plugin for Org-mode inspired, Markdown-native task management.**

標準Markdownを直接編集しながら使う、Obsidianデスクトップ用プラグインです。
行順が優先順位、見出しがグループです。専用ビューやコードブロックは不要です。

![TaskInbox.mdのInboxに英語のタスク一覧と詳細を表示した画面](docs/images/task-inbox-screenshot.png)

## 導入

### BRATを使う

最初のGitHub Releaseが公開されると、公式コミュニティプラグインへの登録前でも
[BRAT](https://github.com/TfTHacker/obsidian42-brat)から導入できます。
TaskInbox.mdはObsidian 1.8.7以降のデスクトップ版に対応します。

1. ObsidianのコミュニティプラグインからBRATをインストールして有効にします。
2. コマンドパレットで **BRAT: Add a beta plugin for testing** を実行します。
3. `fujiback/task-inbox-md` を入力し、**Add Plugin** を選びます。
4. コミュニティプラグイン一覧を更新し、TaskInbox.mdを有効にします。

更新するにはコマンドパレットで **BRAT: Check for updates to all beta plugins and UPDATE**
を実行します。BRATの設定でObsidian起動時の自動更新も有効にできます。
バージョンを固定するコマンドで導入した場合は自動更新されません。
設定でInbox、Tasks、Doneのパスを変更できます。
Inbox上部の「設定」ボタンからTaskInbox.mdの設定を開けます。
タスクIDの接頭辞も設定でき、変更前に使っていたIDも引き続き操作できます。
接頭辞には空白、ファイル名やMarkdownに使えない文字、先頭のドットを使用できません。

### ソースからビルドする

Node.js 24とnpmを用意し、このリポジトリで実行します。

```sh
npm ci
npm run build
```

`dist/task-inbox-md/` に生成される `main.js`、`manifest.json`、`styles.css` と
第三者ライセンスを、Vaultの `.obsidian/plugins/task-inbox-md/` に配置します。
Obsidianのコミュニティプラグイン設定でTaskInbox.mdを有効にしてください。

まず試す場合は `npm run prepare:test-vault` が出力する `.test-vault-*/` をVaultとして開きます。
このコマンドとE2Eテストは実行ごとに新しい専用Vaultを作り、以前の結果を残します。原稿は
[examples/vault](examples/vault)にあり、既存の利用者Vaultへは自動導入しません。

## 使い方

1. 左RibbonのInboxアイコンか **Open Inbox** で通常のMarkdownエディタを開きます。
2. Inboxで `- [ ] タスク名` と入力して行末でEnterを押すと、IDとcreatedが付きます。
   **Create Task** でも作成でき、既存の行には **Assign Task ID** を使えます。
3. チェックボックスをクリックするとTODO → WIP → DONE → TODOと変わります。
   WIPは左半分のアンバーです。キャンセルは **Set Task Status** で指定します。
4. 行末のフラグ、または右クリックからフラグ・ラベル・期限を編集します。
   期限はカレンダーで選び、確定するまで保存されません。
5. 本文のある詳細ノートはInboxのタスクの直下に表示されます。新しく詳細を作るか、空の詳細を開くには、
   タスク行で **Shift+Enter** を押します。空の詳細欄でBackspaceを押すと欄が閉じます。
   下矢印でタスクから詳細へ、上矢印で次の行から詳細へ移動できます。
   プロパティは表示されず、入力は元の詳細ノートに自動保存されます。Escでタスク行へ戻れます。
   詳細を別ペインで開いていても、本文をどちらからでも編集できます。
   詳細欄の最終行で下矢印を押すとInboxの次の行へ移動します。欄の間では横位置をできるだけ保ちます。
   IDをCtrl/Cmdクリック、または **Open Task / Materialize Task** で別タブにも開けます。
   新規ノート名にはIDとタスク本文が入り、本文は空で始まります。既存の詳細ノートはそのまま再利用します。
   初回だけ `Tasks/TASK-番号 タスク本文.md` を生成し、既知の属性をFrontmatterへ移します。
6. **Archive Completed** で完了した最上位タスクをDoneへ移します。
   未完了の子や曖昧な継続行がある親は残り、理由が通知されます。

通常のクリックではIDやタイトルを編集できます。属性を含む行にカーソルや選択が
入るとインライン属性が見えます。Inboxと詳細ノートのLive Previewで装飾します。
詳細の本文に `- [ ] タスク名` を書いてEnterを押すと、同様に採番・装飾します。
詳細内のタスクは本文内で完結し、追加の詳細ノートへの昇格はできません。
Source Modeとプラグイン無効化後は元のMarkdownをそのまま編集できます。
標準のホットキー設定から各コマンドにキーを割り当てられます。
自動採番はInboxまたは詳細ノートの行末で実際に改行したときに行い、空の行、コード内、属性が不正な行、
IME変換中、他のファイルや行の途中では行いません。採番中に対象行を変更した場合は再操作してください。
採番と **Validate Tasks** は、設定されたInbox、Tasksフォルダ配下、Doneを対象にIDを確認します。
それ以外のノートのIDは確認しないため、管理範囲外では同じIDが存在する場合があります。

## 保存形式

```markdown
- [ ] TASK-1 設計レビュー [created:: 2026-12-01] [due:2026-12-22]
- [/] TASK-2 技術調査 [started:: 2026-12-03T10:00:00+09:00]
- [x] TASK-3 完了した作業 [flagged:: true] [labels:: design, review]
- [-] TASK-4 中止した作業
```

期限の正規形式は `[due:YYYY-MM-DD]` で、旧 `[due:: ...]` と日時形式も読めます。
日付のみの期限はローカル日付で扱い、当日中は超過としません。
ラベルの表示名と色は設定で管理し、タスクにはIDだけを保存します。
未知のラベルや属性は消去しません。詳細ノートがある場合はFrontmatterを参照します。
状態記号、行順、一覧タイトルの正本は引き続き一覧Markdownです。

日時はプラグインによる明示操作だけで記録します。直接状態記号を書き換えても
表示は追従しますが、日時は推定しません。**Validate Tasks** で重複や不正値、
状態と日時の不整合を確認できます。

## データ保護と復旧

詳細ノートのメタデータ操作やDoneへの移動では、対象ファイルをすべてのペインで閉じてください。
Inbox内の編集で「未保存」と出たときは、入力が残っているうちにコピーし、元の詳細ノートの内容と照合してください。
編集中バッファを安全に保存確認できない場合は、変更を中止して通知します。
インラインと外部属性が重複・競合していれば、表示上は外部を参照し、GUI更新は拒否します。
比較して残す値を決めてから、テキストで重複を解消してください。

Archive CompletedはDoneへの保存を確認してから元のブロックを削除します。
削除失敗はプラグインの `data.json` のjournalへ残り、確認済みのコピーなら再追記せず
再試行できます。コピーの成否や削除の成否が不明な記録は自動削除の根拠にしません。
両文書を比較し、保持する内容を判断して手動で整理してください。
復旧が済むまで `data.json` を消さず、必要ならVaultと一緒に控えを残してください。

通常のUndoはInboxだけを戻し、外部ノートやDoneまで巻き戻しません。
Undoで戻ったタスク、由来不明の同じID、異なる内容のコピーは勝手に削除しません。
複数端末での同時採番、同期との完全な原子性、クロスファイルUndoは保証しません。
不正な属性は表示・操作を壊さず保持し、テキストで修正できます。

## 開発と検証

```sh
npm run typecheck
npm test
npm run test:models
npm run test:mbt
npm run build
npm run test:e2e
```

Quintで状態遷移とArchive Completedの失敗・再実行を設計し、生成したITFトレースを
TypeScriptの実処理へ再生します。[モデル検証](docs/model-testing.md)を参照してください。
E2EはWindowsのインストール済みObsidianと専用プロファイルを使用します。
別の場所にある場合は環境変数 `OBSIDIAN_EXECUTABLE` でexeを指定します。
実施済みと未確認の範囲は[検証記録](docs/verification.md)に記載しています。

[開発フロー](CONTRIBUTING.md)、[OpenSpec運用](docs/development/openspec.md)、
[CI運用](docs/development/ci.md)、[構成と判断](docs/architecture_description.md)も参照してください。
[リリース手順](docs/development/release.md)にはバージョン更新と配布の方法を記載しています。
