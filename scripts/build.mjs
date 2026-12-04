import * as esbuild from 'esbuild';
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';

const context = await esbuild.context({
  entryPoints: ['src/main.ts'],
  bundle: true,
  platform: 'browser',
  format: 'cjs',
  target: 'es2022',
  external: ['obsidian', 'electron', 'node:*', '@codemirror/*', '@lezer/common', '@lezer/lr'],
  outfile: 'main.js',
  logLevel: 'info',
  sourcemap: process.argv.includes('--watch') ? 'inline' : false,
});
if (process.argv.includes('--watch')) {
  await context.watch();
} else {
  await context.rebuild();
  await context.dispose();
  await mkdir('dist/task-inbox-md', { recursive: true });
  for (const name of ['main.js', 'manifest.json', 'styles.css']) {
    await copyFile(name, `dist/task-inbox-md/${name}`);
  }
  const notices = [];
  for (const name of ['yaml', '@lezer/markdown', '@lezer/highlight']) {
    notices.push(`${name}\n${await readFile(`node_modules/${name}/LICENSE`, 'utf8')}`);
  }
  await writeFile('dist/task-inbox-md/THIRD_PARTY_NOTICES.txt', notices.join('\n\n'));
}
