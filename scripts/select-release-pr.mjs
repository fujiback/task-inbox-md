const [sha, repository, version, intent] = process.argv.slice(2);
let input = '';
for await (const chunk of process.stdin) input += chunk;
const pulls = JSON.parse(input);
if (!Array.isArray(pulls)) throw new Error('Expected pull requests array');
const matches = pulls.filter((pr) => pr.merged_at && pr.merge_commit_sha === sha
  && pr.base?.ref === 'main' && pr.base?.repo?.full_name === repository
  && pr.head?.repo?.full_name === repository && pr.head?.ref === `release/${version}`);
if (matches.length > 1) throw new Error('Multiple release pull requests match');
if (matches.length === 1 && version === intent && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
  console.log(version);
}
