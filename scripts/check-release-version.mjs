import { readFile } from 'node:fs/promises';

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));
const [manifest, pkg, lock, versions] = await Promise.all(
  ['manifest.json', 'package.json', 'package-lock.json', 'versions.json'].map(readJson),
);
const version = manifest.version;
const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
if (typeof version !== 'string' || !stableVersion.test(version)) throw new Error('manifest version must be x.y.z');
if (pkg.version !== version || lock.version !== version || lock.packages?.['']?.version !== version) {
  throw new Error('package and lockfile versions must match manifest version');
}
if (typeof manifest.minAppVersion !== 'string' || !stableVersion.test(manifest.minAppVersion)
    || !Object.hasOwn(versions, version) || versions[version] !== manifest.minAppVersion) {
  throw new Error('versions.json must map the current version to minAppVersion');
}
if (process.argv.length > 2 && process.argv[2] !== version) throw new Error('tag must match manifest version exactly');
console.log(`Release metadata verified: ${version}`);
