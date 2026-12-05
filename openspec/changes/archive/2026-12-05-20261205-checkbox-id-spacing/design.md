# Design

## Context

Markdownのリスト記号とID前の空白はWidgetで置換されるため、Widget自体の余白で間隔を作る。

## Goals / Non-Goals

**Goals:** 見た目の間隔を広げる。

**Non-Goals:** 保存テキストやチェックボックスの動作変更。

## Decisions

フォントサイズに比例するCSS余白を広げる。文字を挿入すると元文書が変化するため使用しない。

## Risks / Trade-offs

- テーマやフォントによる見え方の差 → 実Obsidianの標準テーマで表示位置とスクリーンショットを確認する。
