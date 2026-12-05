import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const script = resolve('scripts/prepare-release-files.mjs');

function prepare(kind: string, current = '0.1.0', eol = '\n') {
  const dir = mkdtempSync(join(tmpdir(), 'release-prepare-'));
  const files = {
    'manifest.json': { version: current, minAppVersion: '1.8.7' },
    'package.json': { version: current },
    'package-lock.json': { version: current, packages: { '': { version: current } } },
    'versions.json': { [current]: '1.8.7' },
  };
  try {
    for (const [file, value] of Object.entries(files)) writeFileSync(join(dir, file), `${JSON.stringify(value, null, 2)}\n`);
    writeFileSync(join(dir, 'CHANGELOG.md'), ['# Changelog', '', '## 0.1.0 - 2026-12-05', '', '- 初回', ''].join(eol));
    const result = spawnSync(process.execPath, [script, kind, '2026-12-05'], { cwd: dir, input: '- 変更\n', encoding: 'utf8' });
    const updated = Object.fromEntries(Object.keys(files).map((file) => [file, JSON.parse(readFileSync(join(dir, file), 'utf8'))]));
    return { result, updated, changelog: readFileSync(join(dir, 'CHANGELOG.md'), 'utf8') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('semantic increments synchronize files and retain history', () => {
  for (const [kind, version] of [['patch', '0.1.1'], ['minor', '0.2.0'], ['major', '1.0.0']]) {
    const { result, updated, changelog } = prepare(kind);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(updated['manifest.json'].version, version);
    assert.equal(updated['package.json'].version, version);
    assert.equal(updated['package-lock.json'].version, version);
    assert.equal(updated['package-lock.json'].packages[''].version, version);
    assert.equal(updated['versions.json'][version], '1.8.7');
    assert.equal(updated['versions.json']['0.1.0'], '1.8.7');
    assert.match(changelog, new RegExp(`## ${version.replaceAll('.', '\\.')} - 2026-12-05`));
    assert.match(changelog, /- 変更/);
  }
});

test('current keeps the existing version and invalid input fails', () => {
  const { result, updated, changelog } = prepare('current');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(updated['manifest.json'].version, '0.1.0');
  assert.equal((changelog.match(/## 0\.1\.0/g) ?? []).length, 1);
  assert.notEqual(prepare('invalid').result.status, 0);
  assert.notEqual(prepare('patch', '1.2.03').result.status, 0);
});

test('updates a Windows CRLF changelog without changing its line endings', () => {
  const { result, changelog } = prepare('patch', '0.1.0', '\r\n');
  assert.equal(result.status, 0, result.stderr);
  assert.match(changelog, /## 0\.1\.1 - 2026-12-05\r\n/);
  assert.equal(changelog.replaceAll('\r\n', '').includes('\n'), false);
});
