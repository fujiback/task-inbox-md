export function nextVersion(version, kind) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version);
  if (!match || !['current', 'patch', 'minor', 'major'].includes(kind)) throw new Error('Invalid version or release type');
  const parts = match.slice(1).map(Number);
  if (parts.some((part) => !Number.isSafeInteger(part))) throw new Error('Version component is too large');
  if (kind === 'major') { parts[0]++; parts[1] = 0; parts[2] = 0; }
  if (kind === 'minor') { parts[1]++; parts[2] = 0; }
  if (kind === 'patch') parts[2]++;
  if (parts.some((part) => !Number.isSafeInteger(part))) throw new Error('Version component is too large');
  return parts.join('.');
}
