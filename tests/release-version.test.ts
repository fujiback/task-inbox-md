import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const script = resolve('scripts/check-release-version.mjs');
const base = {
  'manifest.json': { version: '1.2.3', minAppVersion: '1.8.7' },
  'package.json': { version: '1.2.3' },
  'package-lock.json': { version: '1.2.3', packages: { '': { version: '1.2.3' } } },
  'versions.json': { '1.2.3': '1.8.7' },
};

function check(files: Record<string, unknown>, tag?: string) {
  const dir = mkdtempSync(join(tmpdir(), 'release-version-'));
  try {
    for (const [name, value] of Object.entries(files)) writeFileSync(join(dir, name), JSON.stringify(value));
    return spawnSync(process.execPath, [script, ...(tag === undefined ? [] : [tag])], { cwd: dir, encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('accepts matching metadata and tag', () => {
  assert.equal(check(base, '1.2.3').status, 0);
  assert.equal(check(base).status, 0);
});

test('rejects mismatched or invalid release metadata', () => {
  for (const files of [
    { ...base, 'package.json': { version: '1.2.4' } },
    { ...base, 'package-lock.json': { version: '1.2.3', packages: { '': { version: '1.2.4' } } } },
    { ...base, 'package-lock.json': { version: '1.2.4', packages: { '': { version: '1.2.3' } } } },
    { ...base, 'versions.json': { '1.2.3': '1.9.0' } },
    { ...base, 'versions.json': {} },
    { ...base, 'manifest.json': { version: '01.2.3', minAppVersion: '1.8.7' } },
  ]) assert.notEqual(check(files).status, 0);
  for (const tag of ['v1.2.3', '1.2.4', '1.2.3-beta.1', '']) assert.notEqual(check(base, tag).status, 0);
});
