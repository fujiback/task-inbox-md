# plugin-release Specification

## Purpose

TaskInbox.mdを標準のObsidianプラグイン形式で配布し、利用者がBRATを通じて導入と更新を行えるようにする。

## Requirements

### Requirement: 標準形式でリリースする

リリースは検証とビルドを成功させた後、タグと同じバージョンのmanifest.json、main.js、存在するstyles.cssをGitHub Releaseの個別の添付ファイルとして提供しなければならない（MUST）。

#### Scenario: 有効なタグをPushする

- **WHEN** 一致するバージョンタグがPushされ、検証とビルドが成功する
- **THEN** GitHub Releaseに標準ファイルが添付され、BRATが取得できる

#### Scenario: 検証が失敗する

- **WHEN** 検証またはビルドが失敗する
- **THEN** Releaseを公開しない

### Requirement: バージョンの整合性を確認する

manifest.jsonとpackage.jsonとpackage-lock.jsonのバージョンは一致し、versions.jsonの当該バージョンはmanifestのminAppVersionに一致しなければならない（MUST）。リリースタグは接頭辞のないx.y.zで同じバージョンでなければならない（MUST）。

#### Scenario: バージョンが不一致である

- **WHEN** バージョン、対応する最小Obsidianバージョン、またはタグが条件を満たさない
- **THEN** 検証を失敗させる

### Requirement: 利用とリリースの手順を提供する

利用者向けにBRATでの導入と更新を、開発者向けにバージョン更新とリリースの手順を記載しなければならない（MUST）。

#### Scenario: 利用者がリリースを利用する

- **WHEN** 利用者がREADMEを読む
- **THEN** 対象リポジトリを指定したBRATの導入と更新の方法が分かる

### Requirement: リリース準備を自動化する

開発者がリリース区分を指定すると、対応するSemVerのバージョンと変更履歴を準備し、品質検証とオートマージを通るリリースPRを作成しなければならない（MUST）。

#### Scenario: 新しいリリースの準備

- **WHEN** 開発者がpatch、minor、majorのいずれかを指定する
- **THEN** 対応する次のバージョンを計算し、バージョン関連ファイルと変更履歴を更新したPRを作成する

#### Scenario: 初回リリースの準備

- **WHEN** 未公開の現行バージョンを指定する
- **THEN** 既存の現行バージョンでリリースPRを作成する

### Requirement: 検証済みリリースPRから自動公開する

リリースPRのマージ後、そのコミットのmain CIが成功した場合に限り、
同じコミットにバージョンタグを作成し標準ファイルを公開しなければならない（MUST）。
通常のPRやCI失敗時には自動公開してはならない（MUST NOT）。

#### Scenario: リリースPRのCIが成功する

- **WHEN** リリースPRがmainへマージされ、そのコミットのCIが成功する
- **THEN** 対応するタグとGitHub Releaseを作成する

#### Scenario: 通常の変更がマージされる

- **WHEN** リリースPR以外のコミットのCIが成功する
- **THEN** 自動的にタグやReleaseを作成しない

#### Scenario: CIが失敗する

- **WHEN** リリースPRのマージ後CIが失敗する
- **THEN** タグとReleaseを自動作成しない
