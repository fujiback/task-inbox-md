# markdown-task-editor Specification

## Purpose

標準Markdownの行順・見出し・チェックボックスを主要な操作手段として維持しながら、
対象ファイルのLive Previewに状態・期限・詳細リンクを加え、直接編集と補助UIを両立させる。

## Requirements

### Requirement: Markdownを正本としたタスクと明示的な作成

プラグインは登録済み接頭辞と `-数字` を持つチェックリストを認識し、行順・タイトル・状態をMarkdownから導出しなければならない（MUST）。
Create TaskとAssign Task IDは設定されたInbox、Tasks配下、Doneの既存IDとの衝突を検査し、createdを付与する（SHALL）。

#### Scenario: 明示的にタスクを作る

- **WHEN** 利用者がCreate Taskを実行する
- **THEN** Inbox末尾に一意なIDとcreatedを持つタスクが追加される
- **AND** 既存IDは変更されず、入力途中の行は自動変換されない

#### Scenario: 疑似タスクと未知の構文

- **WHEN** コードフェンス、Frontmatter、コードスパン、IDなしチェックリストを含む文書を解析する
- **THEN** それらを独自操作の対象にせず、未知フィールドと未対応状態を保持する

### Requirement: 対象エディタ限定の非永続UI

プラグインはInboxおよび詳細ノートのLive Previewを装飾し、エディタ自身のファイルから適用範囲を判断する（MUST）。
IDとタイトルを編集可能なテキストとして保持し、補助情報をMarkdownへ保存しない（MUST）。

#### Scenario: 別ペインとSource Mode

- **WHEN** Inboxと通常ノートを別ペインで開く、またはSource Modeに切り替える
- **THEN** 通常ノートで解析・メタデータI/O・Widget・パネルを生成しない
- **AND** InboxのSource Modeでは装飾・パネルを表示せず、通常の入力、選択、コピー、行移動、Undo/Redoを利用できる
- **AND** InboxではSource Modeでも対象のEnter操作で採番する

#### Scenario: メタデータの直接編集

- **WHEN** 選択またはカーソルがメタデータを含む行へ入る
- **THEN** 隠れていたインライン属性が編集可能になり、表示のみでは保存内容が変化しない

#### Scenario: 無関係なノートの処理

- **WHEN** 対象外のノートを開く、編集する、または名前を変更する
- **THEN** そのノートに対する周期更新、解析やID検査の読み込みを行わない

### Requirement: 四状態と明示操作による日時

プラグインはTODO、WIP、DONE、CANCELLEDを空白、`/`、`x`または`X`、`-`から導出する（SHALL）。
通常クリックはTODO→WIP→DONE→TODO、CANCELLED→TODOで、キャンセルは明示指定する（SHALL）。
WIPは左半分のアンバー、DONEは緑のチェック、CANCELLEDは水平線で表示する（SHALL）。

#### Scenario: ライフサイクルとUndo

- **WHEN** インラインタスクをWIP、DONE、TODOへ順に操作する
- **THEN** startedは初回WIPで設定、DONEで保持されcompletedが設定、TODOで三つの状態日時が削除される
- **AND** 一操作を一回のUndo/Redoで復元でき、createdとdueは維持される

#### Scenario: 直接編集と同じ状態

- **WHEN** 状態をテキスト編集する、既存状態を再指定する、またはUndoする
- **THEN** 状態表示は追従するが、新しい日時を生成しない

### Requirement: 設定とライフサイクル

プラグインはInbox、Tasks、Doneのパスと主要表示設定を公開し、不正なVault相対パスを拒否する（MUST）。
RibbonとOpen Inboxコマンドは通常エディタを開き、既存タブを再利用する（SHALL）。
無効化時は装飾・イベント・タイマーを解除する（MUST）。

#### Scenario: 設定変更と再ロード

- **WHEN** 対象パスやテーマを変更し、プラグインを再ロードする
- **THEN** 新しい対象にのみUIが表示され、古い装飾・イベントが重複しない

### Requirement: InboxのEnterでタスクIDを付ける

設定されたInboxまたは詳細ノートで、タイトルのあるIDなしチェックリスト行の末尾でEnterを押し、通常の改行が行われた場合、プラグインはその行に設定されたInbox、Tasks配下、Doneの範囲で一意なIDとcreatedを付与しなければならない（MUST）。

#### Scenario: 日本語のチェックリストを入力する

- **WHEN** Inboxで `- [ ] あああああ` の行末にカーソルを置きEnterを押す
- **THEN** 元の行に設定された接頭辞のIDとcreatedが付与され、通常の改行が行われる

#### Scenario: 対象外の入力

- **WHEN** 対象外のファイル、空のチェックリスト、ID付きの行、コードやFrontmatter内、IME変換中、行の途中でEnterを押す
- **THEN** IDを自動付与せず、通常のエディタ操作を維持する

#### Scenario: 非同期採番中の変更

- **WHEN** 採番対象の行や対象ファイルが処理中に変更される
- **THEN** 他の行を変更せず、利用者の入力を保持する

#### Scenario: 連続入力

- **WHEN** 採番処理中に次の行へ入力する、または複数行を連続して確定する
- **THEN** 確定行が変更されていなければ入力内容を維持して一意なIDを付ける

#### Scenario: 管理対象外のID

- **WHEN** 管理対象外のノートにIDが存在する
- **THEN** 採番時にそのノートを読み込まず、IDの重複確認にも含めない

### Requirement: コントロールから設定を開く

InboxのコントロールはTaskInbox.mdの設定画面を開く操作を提供する（MUST）。

#### Scenario: 設定を開く

- **WHEN** 利用者がInboxのコントロールで設定ボタンを操作する
- **THEN** TaskInbox.mdの設定画面が開く

#### Scenario: 設定画面への直接移動が利用できない

- **WHEN** 使用中のObsidianで設定画面への直接移動を利用できない
- **THEN** 利用者に通常の設定画面から開くよう案内する

### Requirement: ID接頭辞の設定

利用者は新規IDの接頭辞を設定でき、初期値は `TASK` とする（MUST）。
空白、ファイル名やMarkdownのIDに使用できない文字、先頭がドットの接頭辞は拒否し、それ以外の文字を使用できる（MUST）。
以前使用した接頭辞のIDも引き続き認識し、未登録のID風テキストを自動的に管理対象としない（MUST）。

#### Scenario: 接頭辞の変更と再ロード

- **WHEN** 接頭辞を変更して新しいタスクを採番し、プラグインを再ロードする
- **THEN** 新しいIDは設定された接頭辞を使い、過去の接頭辞のタスクも操作できる
- **AND** 各接頭辞の既存番号との衝突を避ける

#### Scenario: 不正な接頭辞

- **WHEN** 空文字、空白またはファイル名に使えない文字を含む接頭辞を指定する
- **THEN** 以前の設定を保持してエラーを表示する

### Requirement: チェックボックスとIDの表示間隔

InboxのLive Previewでは、チェックボックスとタスクIDの間に視認できる余白を設ける（MUST）。
余白の表示によってMarkdownを変更してはならない（MUST）。

#### Scenario: タスクを表示する

- **WHEN** 利用者がInboxのタスクをLive Previewで見る
- **THEN** チェックボックスとIDの間が空き、両者を区別できる
- **AND** 元のMarkdownと選択・編集操作は保たれる

### Requirement: 詳細ノート内のタスク

詳細ノートの本文は、Inboxでの本文編集時と詳細ノートのLive Previewでタスク表示とEnterによる採番を提供する（MUST）。
詳細内のタスクはインライン属性を使い、追加の詳細ノートへの昇格を提供しない（MUST）。

#### Scenario: 詳細にチェックリストを追加する

- **WHEN** 詳細の本文でタイトルのあるチェックリスト行を入力し、行末でEnterを押す
- **THEN** 一意のIDとcreatedが付いて、チェックボックス、状態と補助情報がInboxと同様に表示される
- **AND** Shift+EnterやIDのCtrl/Cmdクリックで追加の詳細ノートは作成されない

### Requirement: フォーカスに応じた属性表示

選択位置が残っていてもエディタにフォーカスがなければ、インライン属性は設定に従って隠す（MUST）。

#### Scenario: 詳細からInboxへ移る

- **WHEN** 詳細内のタスクを操作した後、Inboxにフォーカスを移す
- **THEN** 詳細の以前のカーソル行にあるインライン属性は表示されない
- **AND** 詳細にフォーカスを戻すと選択行の属性を編集できる

### Requirement: Inboxのタスク名の太字表示

InboxのLive Previewにあるタスク名は太字で表示し、Markdownを変更しない（MUST）。

#### Scenario: 詳細内とInboxを表示する

- **WHEN** Inboxと詳細欄のタスクを表示する
- **THEN** Inboxのタスク名は太字になり、詳細欄のタスク名は従来の表示を維持する

### Requirement: IME変換中の他行の表示

IME変換中でも、変換対象ではない行のタスク装飾を維持する（MUST）。

#### Scenario: 詳細内の行頭で変換する

- **WHEN** 詳細欄で他のタスク行とは別の行の先頭でIME変換する
- **THEN** 他のタスクのチェックボックスと属性の表示は変わらない
