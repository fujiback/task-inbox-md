# Design

## Context

標準Archiveは、Change名が日付形式で始まらなければ、Archive時の日付を先頭に付ける。
現在の設定と運用文書はChange名にも作成日を求めている。

## Goals / Non-Goals

**Goals:** Change作成日を必須にせず、既存Archiveの二重日付を解消する。

**Non-Goals:** Archiveの成果物の内容や標準Skillを変更する。

## Decisions

既存Archiveは日付部分と目的の間の8桁の作成日だけを除いて移動する。
移動前に全移動先との衝突を検査し、移動後に内容が変わらないことを確認する。
検証記録は当時の名称と現在のArchive名を区別する。

## Risks / Trade-offs

- Archiveのパス変更で参照が切れる可能性 → リポジトリ内の参照を検索し、必要な参照を更新する。
- 同名のArchiveへの移動 → 事前に全移動先を検査し、衝突時は上書きしない。
