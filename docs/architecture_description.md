# TaskInbox.mdの構成と設計判断

## 目的と境界

Markdownの自由な編集を保ち、Inboxと詳細ノートのLive Previewにタスクの操作を加えます。
デスクトップ版を対象とし、通常のMarkdownエディタを使用します。
既存のプロジェクト規約・OpenSpecの判断履歴と、この文書を併せて参照してください。

## 論理構成

```mermaid
flowchart LR
  Editor[標準エディタ] --> Scope[ファイルとLive Previewの判定]
  Scope --> Parse[構文木と解析キャッシュ]
  Parse --> Render[状態・属性・パネルの装飾]
  Render --> Editor
  UI[Ribbon / Menu / Commands / Modal] --> Service[TaskService]
  Service --> Plan[状態更新 / メタデータ / 移動計画]
  Service --> IO[Editor / Vaultの公開API]
  IO --> Markdown[MarkdownとFrontmatter]
  IO --> Journal[移動の復旧記録]
```

| 保存先 | 責務 |
| --- | --- |
| `src/core/tasks.ts` | 構文解析、差分、日付、状態、パス、移動単位 |
| `src/core/frontmatter.ts` | YAML構文木による既知キーの更新、本文と未知属性の保持 |
| `src/core/service.ts` | 共通保存、再検証、排他、詳細昇格と移動の復旧 |
| `src/editor.ts` | エディタ自身の適用範囲、解析結果の再利用、DecorationとshowPanel |
| `src/inline-detail.ts` | Inbox内での本文編集の保存順と未保存入力の保持 |
| `src/main.ts` | Obsidianとの接続、索引、コマンド、設定・journalの保存 |
| `src/settings.ts` / `src/dialogs.ts` | 設定画面、期限・ラベル・状態選択 |
| `models/` / `tests/mbt/` | 独立した設計モデルと実装トレース比較 |

## 主な判断と理由

TypeScriptとesbuildのCommonJSを採用し、ObsidianとCodeMirrorはホストのものを
使用します。UIはObsidian標準のSetting・Modal・MenuとCSS変数に合わせます。
パースはLezerのMarkdown構文木で行い、正規表現だけでブロックの所属を推測しません。
移動は原文のoffset範囲で行い、未完了の子や曖昧な継続行はスキップします。

editorInfoFieldとeditorLivePreviewFieldで各ペインを判定し、対象外なら解析・
ファイル読み込み・Widget・パネルを生成しません。全文解析は文書変更時に行い、
選択・スクロール・時刻の更新には解析結果を再利用します。
非同期I/Oは描画に入れず、Tasks内の索引とイベントで更新するキャッシュを使います。

Inboxではタスク行の直下に本文専用のCodeMirrorを置きます。保存時は読み込んだ本文を照合し、
プロパティを保持したまま本文だけ更新します。別ペインで詳細を開いている間は、編集中のバッファを
照合して差分を適用し、そのペインの変更も詳細欄へ反映します。詳細内の子タスクはインライン属性を使います。

実機でObsidian標準のチェックボックス置換との重複が判明したため、行頭のリスト記号と
チェック記号を囲む範囲だけをWidgetへ置換します。IDとタイトルはテキストとして残り、
チェック記号を選択した場合はソースへ戻ります。IDはCtrl/Cmdクリックで開きます。

編集中の一覧は公開CodeMirrorトランザクション、閉じた詳細とDoneはVault.processで更新します。
isolateHistoryを付け、直前の行移動や入力とUndoの単位が結合しないようにします。
メタデータ操作やDoneへの移動では、対象ノートが開いている場合は更新を拒否します。
YAMLの構文木を用い、本文と未知属性・コメントを保ちます。書式は再整形される場合があります。

クロスファイルの原子性は保証せず、元データの保持と再検証を優先します。
詳細はcreate成功後だけ移行属性を削除し、既存ファイルは上書きしません。
状態の外部更新に失敗した場合は、自分が書いた値が維持されているときだけ復元します。
Archiveは保存確認とprepared / copied / deletingの永続記録で部分失敗を区別します。
同一プラグイン内の変更操作は直列化し、処理中の設定を途中で切り替えません。

## データと安全性

正本はMarkdownで、索引と表示値は再生成できます。ネットワーク通信を実装しません。
Markdownと設定は未信頼入力として扱い、文字列をHTMLとして挿入せずtextContentを使います。
ラベル色は6桁hexに制限し、Vault相対パスと役割の重なりを検証します。
復旧記録には移動元・先、ID、原文、段階、期待する移動先のハッシュを保存します。
ハッシュの一致だけでコピーの由来を証明したことにはしません。

既存タスクIDは変更しません。採番とValidate Tasksだけが明示的にVault全体を走査し、
同じIDの一覧行と正常な詳細ノートの対応を区別します。

## 参照

- [ObsidianのDecoration](https://docs.obsidian.md/Plugins/Editor/Decorations)
- [公式sample plugin](https://github.com/obsidianmd/obsidian-sample-plugin)
- [CodeMirrorのPanel](https://codemirror.net/docs/ref/#view.showPanel)
- [CodeMirrorの履歴注釈](https://codemirror.net/docs/ref/#commands.isolateHistory)
- [Quintによる検証](model-testing.md)

実装時にはobsidian 1.16.0の型と、そのpeer依存であるCodeMirrorの型を確認しました。
実機の組合せと未確認範囲は[検証記録](verification.md)を参照してください。
