import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const script = resolve('scripts/select-release-pr.mjs');
const sha = 'a'.repeat(40);
const repository = 'fujiback/task-inbox-md';
const pr = { merged_at: '2026-12-05T00:00:00Z', merge_commit_sha: sha, base: { ref: 'main', repo: { full_name: repository } }, head: { ref: 'release/0.2.0', repo: { full_name: repository } } };

function select(pulls: unknown[], version = '0.2.0', intent = '0.2.0') {
  return spawnSync(process.execPath, [script, sha, repository, version, intent], { input: JSON.stringify(pulls), encoding: 'utf8' });
}

test('selects only a merged release PR for the exact tested commit', () => {
  assert.equal(select([pr]).stdout.trim(), '0.2.0');
  for (const pull of [
    { ...pr, merge_commit_sha: 'b'.repeat(40) },
    { ...pr, merged_at: null },
    { ...pr, head: { ...pr.head, ref: 'codex/normal' } },
    { ...pr, head: { ...pr.head, repo: { full_name: 'other/repo' } } },
    { ...pr, base: { ...pr.base, ref: 'other' } },
  ]) assert.equal(select([pull]).stdout.trim(), '');
  assert.equal(select([pr], '0.2.1').stdout.trim(), '');
  assert.equal(select([pr], '0.2.0', '0.1.0').stdout.trim(), '');
  assert.notEqual(select([pr, pr]).status, 0);
});
