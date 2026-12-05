# Proposal

## Why

インライン詳細内のタスクを操作後、フォーカスがInboxに移っても属性の記法が残る。詳細の末尾で下矢印を押してもInboxに戻れず、続けてタスクを編集しにくい。

## What Changes

- 属性とチェックボックスの表示にエディタのフォーカスを反映する。
- 詳細の最終表示行から下矢印でInboxの次の行へ移動する。
- 実機の回帰テストとQuintモデルで編集状態と移動を検証する。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `markdown-task-editor`: フォーカスを考慮した属性の表示。
- `task-detail-notes`: 詳細欄の末尾からInboxへの移動。

## Impact

エディタ拡張、実機検証、Quintモデル、仕様と説明文書。
