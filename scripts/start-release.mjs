import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { nextVersion } from './release-version.mjs';

const kind = process.argv[2];
if (!['current', 'patch', 'minor', 'major'].includes(kind)) throw new Error('Usage: npm run release -- current|patch|minor|major');
const run = (command, args, options = {}) => execFileSync(command, args, { encoding: 'utf8', ...options }).trim();
const git = (...args) => run('git', args);
const gh = (...args) => run('gh', args);
if (git('rev-parse', '--show-prefix')) throw new Error('Run from the repository root');
if (git('status', '--porcelain', '--untracked-files=no')) throw new Error('Commit or stash tracked changes first');
if (git('branch', '--show-current') !== 'main') throw new Error('Run from main');
if (existsSync('.github/release-intent.json') && !git('ls-files', '--', '.github/release-intent.json')) {
  throw new Error('Untracked .github/release-intent.json would be overwritten');
}
gh('auth', 'status');
git('fetch', 'origin', 'main', '--tags');
const base = git('rev-parse', 'HEAD');
if (base !== git('rev-parse', 'origin/main')) throw new Error('Update main before starting a release');
const current = JSON.parse(readFileSync('manifest.json', 'utf8')).version;
const version = nextVersion(current, kind);
const remoteTags = git('ls-remote', '--tags', '--refs', 'origin').split('\n').filter(Boolean)
  .map((line) => line.split('\t')[1].replace('refs/tags/', ''))
  .filter((tag) => /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag));
const compare = (a, b) => {
  const x = a.split('.').map(BigInt); const y = b.split('.').map(BigInt);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
};
remoteTags.sort(compare);
if (remoteTags.length && compare(version, remoteTags.at(-1)) <= 0) throw new Error('Release version must exceed every existing version tag');
if (kind === 'current' && remoteTags.length) throw new Error('current is only for the first release');
const branch = `release/${version}`;
if (git('branch', '--list', branch) || git('ls-remote', '--heads', 'origin', `refs/heads/${branch}`)) {
  throw new Error(`Branch ${branch} already exists`);
}
let notes = '';
if (kind !== 'current') {
  const latest = remoteTags.at(-1);
  if (latest) git('merge-base', '--is-ancestor', latest, 'HEAD');
  notes = git('log', ...(latest ? [`${latest}..HEAD`] : []), '--format=- %s');
  if (!notes) throw new Error('No commits to include in release notes');
}
git('switch', '-c', branch);
try {
  const date = new Date().toISOString().slice(0, 10);
  run(process.execPath, ['scripts/prepare-release-files.mjs', kind, date], { input: notes });
  writeFileSync('.github/release-intent.json', `${JSON.stringify({ version, base }, null, 2)}\n`);
  git('add', 'manifest.json', 'package.json', 'package-lock.json', 'versions.json', 'CHANGELOG.md', '.github/release-intent.json');
  git('commit', '-m', `chore: release ${version}`);
  git('push', '-u', 'origin', branch);
  const url = gh('pr', 'create', '--base', 'main', '--head', branch, '--title', `Release ${version}`,
    '--body', `SemVer: ${kind}. CI成功後のマージとmain CIを経て ${version} を公開します。`);
  gh('pr', 'merge', branch, '--auto', '--squash');
  console.log(`Release PR: ${url}\nAuto-merge enabled. Publication follows successful main CI.`);
} catch (error) {
  console.error(`Release preparation stopped on ${branch}. Inspect the branch and PR before retrying.`);
  throw error;
}
