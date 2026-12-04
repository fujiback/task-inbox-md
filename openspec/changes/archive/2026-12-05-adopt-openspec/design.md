# Design

## Context

動機と対象範囲は[proposal](proposal.md)を参照する。
既存構成にはアプリコードがなく、Markdown lintとactionlintによるCIがある。
AGENTS.mdは短い入口とし、必要な詳細だけを読み込む規約を維持する。

## Goals / Non-Goals

- 目的: 標準Skillを再生成できる共有構成と、Intentを残す最小の運用を整える。
- 対象外: アプリ用の実行環境やアーキテクチャを、この開発ツール導入で決めない。

## Decisions

- CLIは開発依存として2.3.0に固定し、package-lock.jsonとnpm ciで再現する。
  グローバル導入だけに依存する案はcheckout間の差が生じるため採用しない。
  公式Skillの裸のopenspecコマンドには、必要に応じnpm run openspec --を使う。
- initはtools=codex、scope=project、profile=core、language=Japaneseを指定する。
  project scopeをconfig.yamlにも保存し、Skillが個人のホームだけに移ることを防ぐ。
- 日本語と詳細度は標準config.yamlのcontext・rules・operationsで指定する。
  生成Skillの翻訳・独自Schema・独自Skillは採用せず、公式生成物のまま維持する。
- AGENTS.mdは通常の開発依頼から標準Skillを選ぶ入口とし、手順の正本を運用文書へ置く。
  既存Changeと関連capabilityだけを確認し、過去のArchive全件は読み込まない。
- 管理文書とOpenSpec成果物には既存のMarkdown lintを適用する。
  公式Skillには既存lintと合わない書式があるため、CLIによる再生成結果との完全一致で
  検証する。対象外にするのは依存文書と公式OpenSpec Skillだけとし、lint規則は変えない。
- 導入によって開発依頼の扱いが変わるため、開発Intent管理を一つのcapabilityとして残す。
  アプリ機能の仕様は作成しない。

## Risks / Trade-offs

- Skillが新しいCodexセッションまで検出されない → 再起動・新規セッションの手順を案内する。
- CLI更新で生成物が変わる → バージョン、lockfile、Skillを同じPRで更新し完全一致を確認する。
- 形式検証だけでは意味の整合性を保証できない → 実装と仕様・関連文書をレビューで照合する。

## Migration Plan

作業ブランチで導入し、今回のChangeを検証してArchiveする。
PRのCI成功後にオートマージし、mainのCIも確認する。
導入を戻す場合も、作業ブランチとPRで関連設定・生成物・仕様を一緒に戻す。
