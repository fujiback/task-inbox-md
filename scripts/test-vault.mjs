import { mkdir, mkdtemp, cp, copyFile, writeFile, realpath } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function prepareVault() {
  const workspace = await realpath('.');
  const vault = await mkdtemp(resolve(workspace, '.test-vault-'));
  await mkdir(`${vault}/.obsidian/plugins/task-inbox-md`, { recursive: true });
  await cp('examples/vault', vault, { recursive: true });
  for (const file of ['main.js', 'manifest.json', 'styles.css', 'THIRD_PARTY_NOTICES.txt']) await copyFile(`dist/task-inbox-md/${file}`, `${vault}/.obsidian/plugins/task-inbox-md/${file}`);
  await writeFile(`${vault}/.obsidian/community-plugins.json`, JSON.stringify(['task-inbox-md']));
  await writeFile(`${vault}/.obsidian/app.json`, JSON.stringify({ livePreview: true, defaultViewMode: 'source', showLineNumber: false }));
  await writeFile(`${vault}/.obsidian/core-plugins.json`, JSON.stringify(['file-explorer', 'switcher', 'command-palette']));
  return vault;
}
if (process.argv[1]?.endsWith('test-vault.mjs')) {
  console.log(await prepareVault());
}
