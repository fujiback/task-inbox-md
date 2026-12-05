import { spawnSync } from 'node:child_process';
import { mkdir, readdir, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';

const cli = resolve('node_modules/@informalsystems/quint/dist/src/cli.js');
for (const model of ['lifecycle', 'archive', 'detail', 'inline_navigation', 'detail_visibility', 'detail_panes']) {
  const directory = `.cache/traces/${model}`;
  await mkdir(directory, { recursive: true });
  for (const file of await readdir(directory)) {
    if (file.endsWith('.itf.json')) await unlink(`${directory}/${file}`);
  }
  for (const args of [
    ['typecheck', `models/${model}.qnt`],
    ['run', `models/${model}.qnt`, '--backend=typescript', '--invariant=safety',
      '--seed=7301', '--max-samples=10000', '--max-steps=30', '--n-traces=100',
      '--mbt', `--out-itf=${directory}/trace_{seq}.itf.json`, '--verbosity=1'],
  ]) {
    const result = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit' });
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}
