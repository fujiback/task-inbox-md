import { readFile, writeFile } from 'node:fs/promises';
import { nextVersion } from './release-version.mjs';

const [kind, date] = process.argv.slice(2);
if (!['current', 'patch', 'minor', 'major'].includes(kind)) throw new Error('Choose current, patch, minor, or major');
if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) throw new Error('Date must be YYYY-MM-DD');
const names = ['manifest.json', 'package.json', 'package-lock.json', 'versions.json'];
const [manifest, pkg, lock, versions] = await Promise.all(names.map(async (name) => JSON.parse(await readFile(name, 'utf8'))));
if (pkg.version !== manifest.version || lock.version !== manifest.version
    || lock.packages?.['']?.version !== manifest.version || versions[manifest.version] !== manifest.minAppVersion) {
  throw new Error('Current release metadata is inconsistent');
}
const version = nextVersion(manifest.version, kind);
const changelog = await readFile('CHANGELOG.md', 'utf8');
let updatedChangelog = changelog;
if (kind !== 'current') {
  if (Object.hasOwn(versions, version) || changelog.includes(`## ${version} -`)) throw new Error('Version already exists');
  let notes = '';
  for await (const chunk of process.stdin) notes += chunk;
  const header = /^# Changelog\r?\n/.exec(changelog);
  if (!notes.trim() || !header) throw new Error('Release notes or changelog are missing');
  const eol = header[0].endsWith('\r\n') ? '\r\n' : '\n';
  updatedChangelog = changelog.replace(header[0], `# Changelog${eol}${eol}## ${version} - ${date}${eol}${eol}${notes.trim().replace(/\r?\n/g, eol)}${eol}`);
}
manifest.version = pkg.version = lock.version = lock.packages[''].version = version;
versions[version] = manifest.minAppVersion;
await Promise.all([...names.map((name, i) => writeFile(name, `${JSON.stringify([manifest, pkg, lock, versions][i], null, 2)}\n`)),
  writeFile('CHANGELOG.md', updatedChangelog)]);
console.log(version);
