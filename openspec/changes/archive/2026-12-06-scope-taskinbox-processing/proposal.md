# Proposal

## Why

採番のたびにVault全体を読み、全エディタへ周期的に更新を送っている。無関係なノートへの負荷と干渉を減らす。

## What Changes

- **BREAKING** IDの衝突確認と検証を設定されたInbox、Tasks、Doneに限定する。
- 更新通知とファイルイベントの処理を対象に限定する。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `markdown-task-editor`: 採番とエディタ更新の対象範囲。

## Impact

エディタ拡張、ID検査、イベント処理、仕様、READMEと実機テスト。範囲外のIDとの重複は検出しない。
