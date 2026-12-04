import { readdir, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

export async function traces(model: string): Promise<{ file: string; states: Record<string, unknown>[] }[]> {
  const directory = `.cache/traces/${model}`;
  const files = (await readdir(directory)).filter(f => f.endsWith('.itf.json')).sort();
  assert.equal(files.length, 100, 'Run npm run test:models first; exactly 100 fresh traces are required');
  return Promise.all(files.map(async file => {
    const trace = JSON.parse(await readFile(`${directory}/${file}`, 'utf8'), (_key, value) =>
      value && typeof value === 'object' && '#bigint' in value ? Number(value['#bigint']) : value);
    assert.equal(trace['#meta'].status, 'ok');
    assert.equal(trace.states.length, 31);
    return { file, states: trace.states };
  }));
}
