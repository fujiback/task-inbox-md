# リリース手順

BRATとObsidianの標準形式として、GitHub Releaseに `main.js`、`manifest.json`、
存在する場合は `styles.css` を個別に添付する。第三者ライセンスも添付する。
BRAT用のmanifestやプラグイン本体の特別な処理は不要。
参照: [BRAT開発者向けガイド](https://tfthacker.com/brat-developers)、
[Obsidianの公開手順](https://docs.obsidian.md/plugins/releasing/submit-plugin)、
[versions.json](https://docs.obsidian.md/Reference/Versions)。

## 自動リリース

Node.js、npm、GitとGitHub CLIを用意し、`gh auth login` でこのリポジトリに
PRを作成・Pushできるアカウントを認証する。クリーンな `main` を最新にして
`npm ci` を実行し、リリース区分を選んで実行する。

```sh
npm run release -- patch
```

| 区分 | 意味 | 例 |
| --- | --- | --- |
| `patch` | 互換性のある不具合修正 | 1.2.3 → 1.2.4 |
| `minor` | 互換性のある機能追加 | 1.2.3 → 1.3.0 |
| `major` | 互換性を破る変更 | 1.2.3 → 2.0.0 |
| `current` | 初回のみ、現行バージョンを公開 | 0.1.0 → 0.1.0 |

区分は開発者が変更内容から判断する。0.xも同じ計算を行うが、SemVerでは
1.0.0未満は開発段階であり、互換性の安定を保証しない。
バージョンと互換性の対象は、プラグインの利用方法、設定、保存するMarkdown形式とする。
pre-releaseは扱わない。

コマンドは最新のタグ以降のcommit件名を `CHANGELOG.md` に追記し、manifest、package、
lockfile、versions.jsonを更新する。初回の `current` は既存の変更履歴を使用する。
続いて `release/<version>` ブランチをPushし、PRを作成してオートマージを有効にする。
PRのCI成功後にマージされ、同じマージコミットのmain CIが成功すると、Automatic releaseが
タグとGitHub Releaseを作成する。通常のPRや失敗したCIは公開対象にならない。
リリースノートはGitHubが生成する。最初の公開後にBRATから導入できる。

## 確認と復旧

- PRのCI、main CI、Automatic releaseの結果とReleaseの添付ファイルを確認する。
- mainがリリース準備後に進んでいた場合、変更履歴が古くなるため自動公開は停止する。
  変更履歴を修正して通常のPRを通し、正しいcommitを確認して下記の手動手順で公開する。
- コマンドが途中で失敗した場合は表示されたブランチとPRを確認する。重複作成せず、
  不足するPush、PR作成、オートマージを修復する。
- タグが既に別のcommitを指す場合は公開しない。同じcommitのタグがありReleaseがない場合は
  Automatic releaseを再実行できる。ドラフトが残った場合は添付を確認して不足を修復するか、
  ドラフトを削除してから再実行する。公開済みのバージョンは差し替えない。

## 手動での復旧公開

通常のPRとCIでバージョン関連ファイルと変更履歴を整えた後、対象のmain commitに
manifestと完全一致するタグを作成してPushする。タグ起点のReleaseワークフローが
再度検証・ビルドし、ドラフトに添付した後に公開する。

```sh
git tag 0.1.1 <mainの対象commit>
git push origin 0.1.1
```

リポジトリのActionsには `contents: write` が必要。実際の公開前に対象commitとタグを確認する。
