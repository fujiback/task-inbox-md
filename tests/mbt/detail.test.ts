import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detailBody } from '../../src/core/frontmatter.ts';
import { TaskService } from '../../src/core/service.ts';
import { MemoryDocument, MemoryIO } from '../support.ts';
import { traces } from './traces.ts';

test('Quint detail traces replay generation, protected saves and nested task rules', async () => {
  const path = 'Tasks/TASK-1 親.md', encode = (body: number) => body === 0 ? '' : `本文 ${body}\n`;
  const covered = new Set<string>();
  for (const { file, states } of await traces('detail')) {
    const io = new MemoryIO(), doc = new MemoryDocument('- [ ] TASK-1 親 [created:: 2026-12-01]\n');
    const nested = { ...new MemoryDocument('- [ ] TASK-2 子'), path, inlineOnly: true,
      read: () => '- [ ] TASK-2 子', change: () => assert.fail('nested materialization changed the parent') };
    const service = new TaskService(io, { inboxPath: 'Inbox.md', tasksDirectory: 'Tasks', archivePath: 'Done.md' });
    let base: string | undefined;
    for (const state of states.slice(1)) {
      const existing = io.files.get(path);
      const scenario = `${file}: ${state.operation}`;
      switch (state.operation) {
        case 'open':
          assert.equal(await service.open(await service.capture(doc, 'TASK-1')), path, scenario);
          base = detailBody(io.files.get(path)!, 'TASK-1');
          covered.add(existing ? 'reuse' : 'create');
          break;
        case 'external-body':
          if (existing) io.files.set(path, existing.replace(/(\n---\n)[\s\S]*$/, `$1${encode(Number(state.body))}`));
          break;
        case 'external-property':
          if (existing) io.files.set(path, existing.replace(/\n(?:revision: \d+\n)?---\n/, `\nrevision: ${state.properties}\n---\n`));
          break;
        case 'pane':
          if (existing && !io.opened.delete(path)) io.opened.add(path);
          break;
        case 'save':
          if (base === undefined) { assert.equal(state.saved, false, scenario); break; }
          const next = encode(Number(state.previousBody) + 1);
          const write = service.writeDetailBody(path, 'TASK-1', base, next);
          if (state.saved) { await write; base = next; covered.add('save'); }
          else { await assert.rejects(write, /閉じて|本文が変更/, scenario); covered.add(io.opened.has(path) ? 'pane conflict' : 'body conflict'); }
          break;
        case 'nested-open':
          await assert.rejects(service.open(await service.capture(nested, 'TASK-2')), /詳細化できません/, scenario);
          covered.add('nested');
          break;
      }
      assert.equal(io.files.size, state.materialized ? 1 : 0, scenario);
      assert.equal(io.opened.has(path), state.inPane, scenario);
      if (state.materialized) {
        const text = io.files.get(path)!;
        assert.equal(detailBody(text, 'TASK-1'), encode(Number(state.body)), scenario);
        assert.equal(Number(/^revision: (\d+)$/m.exec(text)?.[1] ?? 0), state.properties, scenario);
        assert.match(text, /^created: 2026-12-01$/m, scenario);
      }
    }
  }
  assert.deepEqual([...covered].sort(), ['body conflict', 'create', 'nested', 'pane conflict', 'reuse', 'save']);
});
