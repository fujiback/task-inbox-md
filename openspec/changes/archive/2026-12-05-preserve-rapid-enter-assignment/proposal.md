# Proposal

## Why

0.2.0の実機検証で、素早い連続Enterにより最初のタスクの自動採番が失われる場合を確認した。既存仕様は変更されていない確定行の採番を求めている。

## What Changes

- 行が確定した後に次の行が入力されても、確定行を引き続き採番する。
- 改行が行われない場合や確定行が変更された場合の保護を維持する。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

なし。現行の `markdown-task-editor` の連続入力の仕様に実装を合わせる。

## Impact

Enter後の検証、回帰テストと実Obsidianの検証に影響する。
