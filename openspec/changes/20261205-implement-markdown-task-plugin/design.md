# Design

## Context

現行リポジトリにアプリ実装・AD・テストはない。目的と範囲はproposalを参照する。
製品名はユーザー指定の **TaskInbox.md**、識別子は `task-inbox-md`。
添付のエージェント向け文言は要件の背景資料として扱い、実行権限の根拠にはしない。

## Goals / Non-Goals

**Goals:** 原文保持、公開API、対象外コストの隔離、故障注入可能な保存境界。
**Non-Goals:** クロスファイルUndo・同期の完全な原子性や標準エディタの置換。

## Decisions

- TypeScript、esbuildのCommonJSを使う。ObsidianとCodeMirrorはホスト提供の外部依存とする。
  React等は加えずObsidianの設定・Modal・Menuを利用し、アプリと同じデザインにする。
- Markdownの構造はLezer Markdownの構文木で判断する。行の正規表現だけで移動範囲を決めず、
  フェンス・Frontmatter・子要素・コードスパンの所属を確認する。曖昧な継続は移動を中止する。
- 純粋な解析・日時・差分・移動計画を `src/core/` に、Obsidian依存を境界モジュールに分離する。
  Node組み込みテストを使用し、テスト用のI/Oに失敗・競合を注入する。
- CodeMirrorのeditorInfoFieldとeditorLivePreviewFieldで対象を判断する。
  文書変更時に解析結果を更新し、選択・スクロールでは結果を再利用する。
  mark、チェックボックスだけのreplace、行末widget、showPanelで標準編集を保持する。
  ソースを直接編集できるよう選択行ではメタデータと状態記号を露出する。
- IDは通常クリックで編集し、Ctrl/CmdクリックとOpen Taskで詳細を開く。
  入力との競合を避けるための添付仕様の初期案を採用する。
- 詳細索引はTasks内のファイルとMetadataCacheで構築し、変更イベントで更新する。
  Vault全体の本文走査は採番とValidate Tasksの明示操作だけで行う。
- 編集中の一覧はEditorトランザクション、閉じた詳細・DoneはVault.processを使う。
  開いた詳細・Doneは公開APIで保存確認ができないため操作を中止して閉じるよう通知する。
  FrontmatterはYAMLの構文木を使って対象キーだけ変更し、未知の値・コメント・本文を保持する。
- 詳細生成はcreate後の再照合、外部状態更新は条件付き復元、Archive Completedは永続journalと保存後検証を行う。
  同一ID操作とArchive Completedを共有排他で制御し、古いスナップショットで全文上書きしない。
- Quintモデルを実装前に作り、状態日時と移動の不変条件をシミュレーションで検証する。
  ITFの操作列を独立したテストドライバで実際のTypeScript処理に再生し、各ステップで比較する。
  シミュレーションによる検証と網羅的証明を区別して結果を記録する。
- 復旧記録はprepared / copied / deletingの段階を保存する。ハッシュ一致だけを
  コピーの由来と扱わず、削除成否が不明な場合はUndo復活も含めて保持し手動確認を求める。
- 実機の行移動との組合せに対応し、状態更新には公開isolateHistory注釈を付ける。
- 実機検証は専用Vaultと別ユーザーデータ領域で行う。ユーザーの既存Vaultは変更しない。

## Risks / Trade-offs

- 複数ファイルの途中失敗 → データを両方に残すことを優先し、Noticeとjournalで再実行を案内する。
- 標準チェックボックスとの競合 → 最小PoCを実Obsidianで先に確認し、編集行はソースへ戻す。
- IME・他テーマの差 → composition中は置換を抑制し、実際に確認した範囲だけ報告する。
- Tasks内の編集中ファイル → 安全を優先した操作拒否。クロスファイルUndoは保証しない。
- 同時端末採番 → 単一プラグイン内を直列化し、複数端末の衝突は検出して通知する。

## Migration Plan

既存設定の欠落値を既定値で補う。既存Markdownの読み込みだけでは書き換えない。
ビルドしたmanifest、main.js、styles.cssをVaultのプラグインフォルダへ配置する。
無効化またはフォルダ削除で元のMarkdown編集へ戻せる。
