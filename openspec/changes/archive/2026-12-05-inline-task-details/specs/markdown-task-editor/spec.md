# markdown-task-editor 仕様差分

## ADDED Requirements

### Requirement: 詳細ノート内のタスク

詳細ノートの本文は、Inboxでの本文編集時と詳細ノートのLive Previewでタスク表示とEnterによる採番を提供する（MUST）。
詳細内のタスクはインライン属性を使い、追加の詳細ノートへの昇格を提供しない（MUST）。

#### Scenario: 詳細にチェックリストを追加する

- **WHEN** 詳細の本文でタイトルのあるチェックリスト行を入力し、行末でEnterを押す
- **THEN** 一意のIDとcreatedが付いて、チェックボックス、状態と補助情報がInboxと同様に表示される
- **AND** Shift+EnterやIDのCtrl/Cmdクリックで追加の詳細ノートは作成されない

## MODIFIED Requirements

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

### Requirement: InboxのEnterでタスクIDを付ける

設定されたInboxまたは詳細ノートで、タイトルのあるIDなしチェックリスト行の末尾でEnterを押し、通常の改行が行われた場合、プラグインはその行にVault内で一意なIDとcreatedを付与しなければならない（MUST）。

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
