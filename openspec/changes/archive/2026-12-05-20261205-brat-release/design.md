# Design

## Context

既存ビルドはdist/task-inbox-mdに実行ファイル、manifest、CSSと第三者ライセンスを生成する。

## Goals / Non-Goals

既存のCIとビルドを活用し、標準形式の公開を自動化する。プラグイン本体やローカルObsidianは変更しない。

## Decisions

- CIを再利用可能にし、タグPush時も同じ品質検証を実行する。別の検証セットの重複を避ける。
- 公開ジョブでタグと各JSONを検証してからビルドし、GitHub CLIで個別ファイルを添付する。外部Release Actionは追加しない。
- Obsidianの公式配布と合わせて安定版のx.y.zだけを許す。pre-release専用の別形式は導入しない。

## Risks / Trade-offs

- [公開の失敗] → 失敗時の再実行とRelease確認を手順に記載する。
- [実配布未検証] → 今回はタグをPushせず、ローカルテストと静的検証に範囲を限定する。
