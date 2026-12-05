# Proposal

## Why

ビルド成果物はあるがGitHub Releasesへの自動配布がなく、BRATから導入・更新できない。

## What Changes

- バージョン整合性を検証し、タグPush時にテストとビルドを経てReleaseを作成する。
- BRATによる導入・更新と開発者向けリリース手順を記録する。
- 実際のタグPushとRelease公開は今回行わない。

## Capabilities

### New Capabilities

- `plugin-release`: Obsidian標準形式のプラグイン配布とリリース検証。

### Modified Capabilities

なし。

## Impact

GitHub Actions、バージョン検証、テスト、READMEと開発者文書。プラグイン本体と依存関係は変更しない。
