# リリース手順

BRATとObsidianの標準形式として、GitHub Releaseに `main.js`、`manifest.json`、
存在する場合は `styles.css` を個別に添付する。第三者ライセンスも添付する。
BRAT用のmanifestやプラグイン本体の特別な処理は不要。
参照: [BRAT開発者向けガイド](https://tfthacker.com/brat-developers)、
[Obsidianの公開手順](https://docs.obsidian.md/plugins/releasing/submit-plugin)、
[versions.json](https://docs.obsidian.md/Reference/Versions)。

## 準備

1. 作業ブランチで `manifest.json`、`package.json` と `package-lock.json` の
   バージョンを同じ `x.y.z` に更新する。例えば `npm version 0.1.1 --no-git-tag-version`
   はpackageとlockfileを更新するので、manifestは別途更新する。
2. `versions.json` に新バージョンとmanifestの `minAppVersion` の組を追加し、
   過去のエントリを保持する。最低対応版を変更しない場合もこのプロジェクトでは追加する。
3. `CHANGELOG.md` を更新し、`npm run check:release-version`、テスト、ビルドを実行する。
4. 通常のPRとCIを経て `main` にマージする。対象commitとバージョンを確認する。

## 公開

1. 対象commitにmanifestと完全一致するタグ（例: `0.1.1`、`v` なし）を作成し、Pushする。

   ```sh
   git tag 0.1.1 <mainの対象commit>
   git push origin 0.1.1
   ```

2. Releaseワークフローが既存の品質検証を実行し、タグとJSONを照合してビルドする。
   成功するとドラフトReleaseにファイルを添付し、添付完了後に公開する。
3. Actionsの成功とReleaseのタグ、バージョン、各添付ファイルを確認する。
   初回公開後にBRATから導入でき、新しいバージョンの公開後に更新できる。

リポジトリのActionsが `contents: write` を取得できる必要がある。失敗時はActionsのログを
確認する。ドラフトが残った場合、添付を確認して不足を修復するか、ドラフトを削除してから
ワークフローを再実行する。公開済みバージョンを差し替えず、修正は新しいバージョンにする。
この手順は安定版の `x.y.z` のみを対象とし、pre-releaseは扱わない。
