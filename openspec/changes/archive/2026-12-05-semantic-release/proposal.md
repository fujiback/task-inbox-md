# Proposal

## Why

リリース準備とタグ作成が手作業であり、バージョン変更と公開の手順に漏れが生じ得る。

## What Changes

- リリース区分からSemVerを計算し、関連ファイルと変更履歴を更新する。
- リリースPRの作成とオートマージ、マージ後のCI成功を経たタグとReleaseの公開を自動化する。
- 今回は実際のタグPushやRelease公開を行わない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `plugin-release`: バージョン更新からPRと公開までの自動化。

## Impact

開発者向けスクリプト、GitHub Actions、リリース文書とテスト。プラグイン本体は変更しない。
