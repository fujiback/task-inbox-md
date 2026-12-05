import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { prepareVault } from './test-vault.mjs';

const vault = await prepareVault();
console.log(`Test Vault: ${vault}`);
await mkdir('.cache', { recursive: true });
const profile = await mkdtemp(resolve('.cache/obsidian-e2e-profile-'));
await mkdir('test-results', { recursive: true });
await writeFile(`${profile}/obsidian.json`, JSON.stringify({ vaults: { taskinboxe2e: { path: vault, ts: Date.now(), open: true } } }));
const executablePath = process.env.OBSIDIAN_EXECUTABLE ?? `${process.env.LOCALAPPDATA}/Obsidian/Obsidian.exe`;
const child = spawn(executablePath, [`--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-sandbox', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'], { stdio: ['ignore', 'pipe', 'pipe'] });
let launchLog = '';
child.stdout.on('data', data => { launchLog += data; });
child.stderr.on('data', data => { launchLog += data; });
let browser;
let ownsBrowser = false;
try {
  const deadline = Date.now() + 30000;
  let port;
  while (Date.now() < deadline) {
    try { port = (await readFile(`${profile}/DevToolsActivePort`, 'utf8')).split('\n')[0]; if (port) break; } catch (error) { if (error.code !== 'ENOENT') throw error; }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  if (!port) throw new Error('Obsidian DevTools endpoint did not start');
  await new Promise(resolve => setTimeout(resolve, 1500));
  port = (await readFile(`${profile}/DevToolsActivePort`, 'utf8')).split('\n')[0];
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { noDefaults: true });
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? await context.waitForEvent('page');
  page.setDefaultTimeout(10000);
  await page.bringToFront();
  const runtimeErrors = [];
  page.on('console', message => {
    if (message.type() !== 'error') return;
    if (message.text().startsWith('TaskInbox.md Error: 操作開始後にタスクが変更されました')) return;
    runtimeErrors.push(message.text()); console.error('Console:', message.text());
  });
  page.on('pageerror', error => { runtimeErrors.push(String(error)); console.error('Renderer:', error); });
  await page.waitForFunction(() => globalThis.app?.workspace?.layoutReady);
  const connectedVault = await page.evaluate(() => app.vault.adapter.getBasePath());
  assert.equal(resolve(connectedVault).toLowerCase(), resolve(vault).toLowerCase(), 'E2E must connect to its own test vault');
  ownsBrowser = true;
  const trust = page.getByRole('button', { name: 'Trust author and enable plugins' });
  if (await trust.isVisible()) {
    await trust.click();
    await page.locator('.vertical-tab-content-container').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.modal-container').waitFor({ state: 'hidden' });
  }
  await page.evaluate(async () => {
    const file = app.vault.getFileByPath('Inbox.md');
    await app.workspace.getLeaf(false).openFile(file, { state: { mode: 'source' } });
  });
  await page.locator('.taskinbox-panel').waitFor();
  await page.locator('.taskinbox-id').first().waitFor();
  const spacing = await page.evaluate(() => {
    const checkbox = document.querySelector('.taskinbox-checkbox[data-task-id="TASK-1"]');
    const id = document.querySelector('[data-taskinbox-id="TASK-1"]');
    return { gap: id.getBoundingClientRect().left - checkbox.getBoundingClientRect().right,
      fontSize: parseFloat(getComputedStyle(checkbox).fontSize) };
  });
  assert.ok(spacing.gap >= spacing.fontSize * 0.45, `Checkbox and ID gap is too small: ${spacing.gap}px`);
  await page.getByRole('button', { name: 'TaskInbox.mdの設定を開く' }).click();
  await page.getByText('Inbox file', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.modal-container').waitFor({ state: 'hidden' });
  await page.evaluate(() => {
    const setting = app.setting;
    const original = setting.openTabById;
    setting.openTabById = undefined;
    try { app.plugins.plugins['task-inbox-md'].openSettings(); }
    finally { setting.openTabById = original; }
  });
  await page.getByText('TaskInbox.md: Obsidianの設定からTaskInbox.mdを開いてください。', { exact: true }).waitFor();
  console.log('PASS: panel opens plugin settings and unavailable navigation gives guidance');
  const cdp = await context.newCDPSession(page);
  const screenshot = async name => { const capture = await cdp.send('Page.captureScreenshot', { format: 'png' }); await writeFile(`test-results/${name}.png`, Buffer.from(capture.data, 'base64')); };
  await screenshot('poc');
  console.log('PASS: real Obsidian Inbox Live Preview decoration and showPanel');
  const source = () => page.evaluate(() => app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor.getValue());
  const waitSource = pattern => page.waitForFunction(pattern => new RegExp(pattern).test(app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor.getValue()), pattern);
  const original = await source();
  assert.equal(await page.locator('.taskinbox-checkbox').count(), 4);
  await page.evaluate(() => {
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    const line = editor.getValue().split('\n').findIndex(l => l.includes('TASK-1'));
    editor.setCursor({ line, ch: 20 }); editor.focus();
  });
  await page.keyboard.insertText('日本語の追記'); await waitSource('日本語の追記');
  await page.keyboard.press('Control+z');
  await page.waitForFunction(text => app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor.getValue() === text, original);
  await page.evaluate(() => {
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    editor.exec('swapLineDown'); editor.exec('swapLineUp');
    editor.setSelection({ line: 4, ch: 0 }, { line: 6, ch: 0 });
    if (editor.getSelection().includes('経過') || editor.getSelection().includes('⚐')) throw new Error('Derived UI leaked into selection');
    editor.setCursor({ line: 0, ch: 0 });
  });
  assert.equal(await source(), original);
  console.log('PASS: Japanese text insertion, line movement and multi-line source selection');
  await page.locator('.taskinbox-checkbox[data-task-id="TASK-1"]').click();
  await waitSource('\\[/\\] TASK-1.*\\[started::');
  await page.evaluate(() => app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor.focus());
  await page.keyboard.press('Control+z');
  await page.waitForFunction(text => app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor.getValue() === text, original);
  await page.keyboard.press('Control+y'); await waitSource('\\[/\\] TASK-1');
  console.log('PASS: checkbox cycle and single Undo/Redo with timestamps');
  const beforeConflict = await source();
  await page.locator('[data-taskinbox-id="TASK-1"]').click({ button: 'right' });
  await page.evaluate(() => {
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    const line = editor.getValue().split('\n').findIndex(l => l.includes('TASK-1'));
    editor.replaceRange(' [flagged:: true]', { line, ch: editor.getLine(line).length });
  });
  await page.getByText('フラグを設定', { exact: true }).click();
  await page.getByText('TaskInbox.md: 操作開始後にタスクが変更されました', { exact: true }).waitFor();
  await waitSource('TASK-1.*\\[flagged:: true\\]');
  await page.evaluate(() => app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor.undo());
  assert.equal(await source(), beforeConflict);
  console.log('PASS: context-menu snapshot rejects edits made while the menu is open');
  await page.getByRole('button', { name: 'TASK-1: フラグを設定', exact: true }).click();
  await waitSource('TASK-1.*\\[flagged:: true\\]');
  const beforeCancel = await source();
  const dueMenu = async () => {
    await page.locator('[data-taskinbox-id="TASK-1"]').click({ button: 'right' });
    await page.getByText('期限を設定…', { exact: true }).click();
    await page.getByLabel('期限の日付').fill('2026-12-20');
  };
  await dueMenu(); await page.getByRole('button', { name: 'キャンセル', exact: true }).click(); assert.equal(await source(), beforeCancel);
  await dueMenu(); await page.getByRole('button', { name: '確定', exact: true }).click();
  await waitSource('TASK-1.*\\[due:2026-12-20\\]');
  console.log('PASS: context menu calendar cancel/confirm and flag');
  await page.evaluate(async () => {
    const plugin = app.plugins.plugins['task-inbox-md'];
    plugin.settings.labels = { design: { name: '設計', color: '#3b82f6' } }; await plugin.saveSettings();
    const view = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view;
    view.editor.setCursor({ line: view.editor.getValue().split('\n').findIndex(l => l.includes('TASK-1')), ch: 12 });
    app.commands.executeCommandById('task-inbox-md:set-labels');
  });
  await page.getByText('設計', { exact: true }).locator('..').locator('..').locator('.checkbox-container').click();
  await page.getByRole('button', { name: '確定', exact: true }).click(); await waitSource('TASK-1.*\\[labels:: design\\]');
  await page.locator('[data-taskinbox-id="TASK-1"]').click({ modifiers: ['Control'] });
  await page.waitForFunction(() => app.workspace.getActiveFile()?.path === 'Tasks/TASK-1 設計をレビューする.md');
  await page.waitForFunction(() => app.workspace.getActiveFile()?.path.startsWith('Tasks/TASK-1 '));
  await screenshot('detail-note');
  assert.ok(!(await source()).split('\n').find(l => l.includes('TASK-1')).includes('[created::'));
  await page.evaluate(async () => {
    for (const leaf of app.workspace.getLeavesOfType('markdown')) if (leaf.view.file?.path === 'Tasks/TASK-1 設計をレビューする.md') leaf.detach();
    await app.plugins.plugins['task-inbox-md'].openInbox();
  });
  console.log('PASS: labels and lazy detail materialization');
  const externalSource = await source();
  await page.getByRole('button', { name: 'TASK-1: フラグを解除', exact: true }).click();
  await page.waitForFunction(async () => !(await app.vault.read(app.vault.getFileByPath('Tasks/TASK-1 設計をレビューする.md'))).includes('flagged:'));
  assert.equal(await source(), externalSource);
  console.log('PASS: external metadata update leaves Inbox text unchanged');
  await page.getByText('TaskInbox.md: 操作開始後にタスクが変更されました', { exact: true }).waitFor({ state: 'hidden', timeout: 15000 });
  await page.locator('.taskinbox-archive').click();
  await page.waitForFunction(() => !app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor.getValue().includes('TASK-3'));
  const done = await page.evaluate(async () => app.vault.read(app.vault.getFileByPath('Done.md')));
  assert.match(done, /TASK-3/); assert.match(done, /変更点を説明/);
  console.log('PASS: Archive Completed moves the exact completed block');
  await page.evaluate(async () => {
    const normal = app.workspace.getLeaf('split', 'vertical'); await normal.openFile(app.vault.getFileByPath('Normal.md'));
    for (let i = 0; i < 5; i++) normal.view.editor.setCursor({ line: i, ch: 0 });
  });
  assert.equal(await page.evaluate(() => Object.values(app.plugins.plugins['task-inbox-md'].stats['Normal.md'] ?? {}).reduce((a, b) => a + b, 0)), 0);
  const isolation = await page.evaluate(async () => {
    const plugin = app.plugins.plugins['task-inbox-md'];
    const normal = [...plugin.views].find(view => view.state.doc.toString().includes('TASK-999 普通のタスク'));
    const original = normal.dispatch;
    let dispatches = 0;
    normal.dispatch = (...args) => { dispatches++; return original(...args); };
    plugin.refresh();
    await new Promise(resolve => setTimeout(resolve, 50));
    normal.dispatch = original;
    const { ids } = await plugin.allIds();
    return { dispatches, containsUnrelatedId: ids.includes('TASK-999') };
  });
  assert.equal(isolation.dispatches, 0, 'refresh must not dispatch to unrelated editors');
  assert.equal(isolation.containsUnrelatedId, false, 'unrelated IDs must not be scanned');
  const rendering = await page.evaluate(async () => {
    const leaf = app.workspace.getLeavesOfType('markdown').find(item => item.view.file?.path === 'Normal.md');
    await leaf.view.setState({ ...leaf.view.getState(), source: false }, {});
    const editor = leaf.view.editor, last = editor.lastLine();
    editor.replaceRange('\n# 日記\n[[2026-12-04 1日のメモ|前日]]\n\n', { line: last, ch: editor.getLine(last).length });
    editor.setCursor({ line: editor.lastLine(), ch: 0 });
    await new Promise(resolve => setTimeout(resolve, 1200));
    const root = leaf.view.containerEl;
    const heading = [...root.querySelectorAll('.cm-line')].find(line => line.textContent.includes('日記'));
    const link = [...root.querySelectorAll('.cm-line')].find(line => line.textContent.includes('前日'));
    return { heading: heading?.className, link: link?.innerHTML };
  });
  assert.match(rendering.heading, /HyperMD-header/, 'normal note heading remains in Live Preview');
  assert.match(rendering.link, /cm-hmd-internal-link/, 'normal note link remains in Live Preview');
  const unopened = await page.evaluate(async () => {
    const plugin = app.plugins.plugins['task-inbox-md'];
    await app.vault.create('Unrelated.md', '---\nid: TASK-999999\n---\n');
    const original = app.vault.read; let reads = 0;
    app.vault.read = function (file, ...args) { if (file.path === 'Unrelated.md') reads++; return original.call(this, file, ...args); };
    try { const { ids } = await plugin.allIds(); return { reads, found: ids.includes('TASK-999999') }; }
    finally { app.vault.read = original; }
  });
  assert.deepEqual(unopened, { reads: 0, found: false }, 'unopened unrelated notes must not be read');
  await page.evaluate(async () => {
    await app.vault.create('Tasks/TASK-9000 一時.md', '---\nid: TASK-9000\n---\n');
  });
  await page.waitForFunction(() => app.plugins.plugins['task-inbox-md'].index.has('TASK-9000'));
  await page.evaluate(async () => {
    await app.vault.rename(app.vault.getFileByPath('Tasks/TASK-9000 一時.md'), 'TASK-9000 一時.md');
  });
  await page.waitForFunction(() => !app.plugins.plugins['task-inbox-md'].index.has('TASK-9000'));
  await page.evaluate(async () => {
    await app.vault.rename(app.vault.getFileByPath('TASK-9000 一時.md'), 'Tasks/TASK-9000 一時.md');
  });
  await page.waitForFunction(() => app.plugins.plugins['task-inbox-md'].index.has('TASK-9000'));
  await page.evaluate(async () => { await app.vault.delete(app.vault.getFileByPath('Tasks/TASK-9000 一時.md')); });
  await page.waitForFunction(() => !app.plugins.plugins['task-inbox-md'].index.has('TASK-9000'));
  await page.evaluate(() => {
    const plugin = app.plugins.plugins['task-inbox-md'];
    plugin.settings.inboxPath = 'Different-Inbox.md'; plugin.refresh();
  });
  await page.waitForFunction(() => !document.querySelector('.taskinbox-panel'));
  await page.evaluate(() => {
    const plugin = app.plugins.plugins['task-inbox-md'];
    plugin.settings.inboxPath = 'Inbox.md'; plugin.refresh();
  });
  await page.locator('.taskinbox-panel').waitFor();
  await page.evaluate(async () => {
    const file = app.vault.getFileByPath('Done.md');
    await app.vault.process(file, text => `${text}\n- [x] TASK-999 保管済み\n`);
  });
  const parses = await page.evaluate(() => app.plugins.plugins['task-inbox-md'].stats['Inbox.md'].taskParse);
  await page.evaluate(() => {
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    for (let i = 0; i < 5; i++) editor.setCursor({ line: i, ch: 0 });
  });
  assert.equal(await page.evaluate(() => app.plugins.plugins['task-inbox-md'].stats['Inbox.md'].taskParse), parses);
  await screenshot('split-light');
  await page.evaluate(() => { document.body.classList.remove('theme-light'); document.body.classList.add('theme-dark'); });
  await screenshot('split-dark');
  console.log('PASS: split-pane isolation, cursor parse caching and light/dark rendering');
  const stable = await source();
  await page.evaluate(async () => {
    const view = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view;
    await view.setState({ ...view.getState(), source: true }, {});
  });
  assert.equal(await page.locator('.taskinbox-panel').count(), 0);
  assert.equal(await source(), stable);
  await page.evaluate(async () => {
    const view = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view;
    await view.setState({ ...view.getState(), source: false }, {});
  });
  await page.locator('[data-taskinbox-id="TASK-2"]').click({ button: 'right' });
  await page.getByText('期限を設定…', { exact: true }).click();
  await page.getByLabel('期限の日付').waitFor();
  await page.evaluate(() => app.plugins.disablePlugin('task-inbox-md'));
  assert.equal(await page.getByLabel('期限の日付').count(), 0, 'Plugin unload must close task dialogs');
  assert.equal(await page.locator('.taskinbox-panel').count(), 0); assert.equal(await source(), stable);
  await page.evaluate(() => app.plugins.enablePlugin('task-inbox-md'));
  await page.locator('.taskinbox-panel').waitFor();
  assert.equal(await page.locator('.taskinbox-panel').count(), 1);
  console.log('PASS: Source Mode, disable/re-enable and text fidelity');
  await page.locator('.side-dock-ribbon-action[aria-label="Open Inbox"]').click();
  assert.equal(await page.evaluate(() => app.workspace.getLeavesOfType('markdown').filter(l => l.view.file?.path === 'Inbox.md').length), 1);
  await page.evaluate(() => app.commands.executeCommandById('task-inbox-md:create-task'));
  await waitSource('TASK-1000');
  await page.keyboard.insertText('新しいタスク'); await waitSource('TASK-1000 新しいタスク');
  await page.evaluate(() => {
    const view = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view;
    view.editor.setCursor({ line: view.editor.getValue().split('\n').findIndex(l => l.includes('通常のチェックリスト')), ch: 8 });
    app.commands.executeCommandById('task-inbox-md:assign-task-id');
  });
  await waitSource('TASK-1001 通常のチェックリスト');
  console.log('PASS: Ribbon tab reuse, Create Task and Assign Task ID across Vault IDs');
  await page.evaluate(() => {
    const plugin = app.plugins.plugins['task-inbox-md'];
    plugin.testOriginalAllIds = plugin.allIds;
    plugin.allIds = async function () { await new Promise(resolve => setTimeout(resolve, 300)); return this.testOriginalAllIds(); };
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    const last = editor.lastLine();
    editor.replaceRange('\n', { line: last, ch: editor.getLine(last).length });
    editor.setCursor({ line: editor.lastLine(), ch: 0 }); editor.focus();
  });
  await page.keyboard.insertText('- [ ] あああああ');
  assert.match(await source(), /- \[ \] あああああ/);
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('連続入力');
  await page.keyboard.press('Enter');
  await waitSource('TASK-1002 あああああ.*\\[created::');
  assert.match(await source(), /連続入力/);
  await waitSource('TASK-1003 連続入力.*\\[created::');
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => !app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor.getValue().includes('TASK-1003'));
  await page.keyboard.press('Control+y');
  await waitSource('TASK-1003 連続入力.*\\[created::');
  await page.evaluate(() => {
    const plugin = app.plugins.plugins['task-inbox-md'];
    plugin.allIds = plugin.testOriginalAllIds; delete plugin.testOriginalAllIds;
  });
  console.log('PASS: Enter assigns IDs, preserves consecutive typing and supports Undo/Redo');
  await page.evaluate(async () => {
    const view = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view;
    await view.setState({ ...view.getState(), source: true }, {});
    const editor = view.editor, last = editor.lastLine();
    editor.replaceRange('\n- [ ] Source Mode', { line: last, ch: editor.getLine(last).length });
    editor.setCursor({ line: editor.lastLine(), ch: editor.getLine(editor.lastLine()).length }); editor.focus();
  });
  await page.keyboard.press('Enter');
  await waitSource('TASK-1004 Source Mode.*\\[created::');
  await page.evaluate(() => {
    const plugin = app.plugins.plugins['task-inbox-md'];
    plugin.testOriginalAllIds = plugin.allIds;
    plugin.allIds = async function () { await new Promise(resolve => setTimeout(resolve, 500)); return this.testOriginalAllIds(); };
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    const last = editor.lastLine(); editor.replaceRange('\n- [ ] 変更前', { line: last, ch: editor.getLine(last).length });
    editor.setCursor({ line: editor.lastLine(), ch: editor.getLine(editor.lastLine()).length }); editor.focus();
  });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(50);
  await page.evaluate(() => {
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    const line = editor.getValue().split('\n').findIndex(value => value.includes('変更前'));
    editor.replaceRange('変更後', { line, ch: editor.getLine(line).indexOf('変更前') }, { line, ch: editor.getLine(line).length });
  });
  await page.waitForTimeout(800);
  assert.match(await source(), /- \[ \] 変更後/);
  assert.doesNotMatch(await source(), /TASK-\d+ 変更後/);
  await page.evaluate(() => {
    const plugin = app.plugins.plugins['task-inbox-md']; plugin.allIds = plugin.testOriginalAllIds; delete plugin.testOriginalAllIds;
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    const last = editor.lastLine(); editor.replaceRange('\n```\n- [ ] コード内\n```', { line: last, ch: editor.getLine(last).length });
    const line = editor.getValue().split('\n').findIndex(value => value.includes('コード内'));
    editor.setCursor({ line, ch: editor.getLine(line).length }); editor.focus();
  });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  assert.match(await source(), /- \[ \] コード内/);
  assert.doesNotMatch(await source(), /TASK-\d+ コード内/);
  console.log('PASS: changed target and fenced code are not auto-numbered');
  await page.evaluate(async () => {
    const file = app.vault.getFileByPath('Normal.md');
    const leaf = app.workspace.getLeaf(false);
    await leaf.openFile(file, { state: { mode: 'source' } });
    const editor = leaf.view.editor;
    const last = editor.lastLine(); editor.replaceRange('\n- [ ] 他のノート', { line: last, ch: editor.getLine(last).length });
    editor.setCursor({ line: editor.lastLine(), ch: editor.getLine(editor.lastLine()).length }); editor.focus();
  });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const normalText = await page.evaluate(() => app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Normal.md').view.editor.getValue());
  assert.match(normalText, /- \[ \] 他のノート/);
  assert.doesNotMatch(normalText, /TASK-\d+ 他のノート/);
  console.log('PASS: Source Mode is supported and other notes are not auto-numbered');
  await page.evaluate(async () => {
    await app.vault.create('Tasks/Existing-prefix.md', '---\nid: 仕事-7\n---\n');
    await app.plugins.plugins['task-inbox-md'].openInbox();
  });
  await page.getByRole('button', { name: 'TaskInbox.mdの設定を開く' }).click();
  const prefixSetting = page.locator('.setting-item').filter({ hasText: 'タスクIDの接頭辞' });
  await prefixSetting.locator('input').fill('不正 / 値');
  await prefixSetting.getByRole('button', { name: '保存' }).click();
  await page.getByText('接頭辞に空白、ファイル名やMarkdownに使えない文字、先頭のドットは使用できません。').waitFor();
  await prefixSetting.locator('input').fill('仕事');
  await prefixSetting.getByRole('button', { name: '保存' }).click();
  await page.waitForFunction(() => app.plugins.plugins['task-inbox-md'].settings.idPrefix === '仕事');
  await page.keyboard.press('Escape');
  await page.locator('.modal-container').waitFor({ state: 'hidden' });
  await page.evaluate(() => app.commands.executeCommandById('task-inbox-md:create-task'));
  await waitSource('仕事-8');
  await page.evaluate(async () => {
    await app.plugins.disablePlugin('task-inbox-md');
    await app.plugins.enablePlugin('task-inbox-md');
  });
  await page.waitForFunction(() => app.plugins.plugins['task-inbox-md']?.settings.idPrefix === '仕事');
  await page.getByRole('checkbox', { name: /仕事-8/ }).waitFor();
  await page.locator('.taskinbox-checkbox[data-task-id="TASK-1"]').waitFor();
  await page.evaluate(() => {
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    const last = editor.lastLine(); editor.replaceRange('\n- [ ] 日本語の新タスク', { line: last, ch: editor.getLine(last).length });
    editor.setCursor({ line: editor.lastLine(), ch: editor.getLine(editor.lastLine()).length }); editor.focus();
  });
  await page.keyboard.press('Enter');
  await waitSource('仕事-9 日本語の新タスク');
  console.log('PASS: configurable prefix validation, collision avoidance and reload compatibility');
  const detailPath = 'Tasks/仕事-9 日本語の新タスク.md';
  const detailSource = () => readFile(`${vault}/${detailPath}`, 'utf8');
  const focusParentTask = () => page.evaluate(() => {
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    const line = editor.getValue().split('\n').findIndex(text => text.includes('仕事-9 日本語の新タスク'));
    editor.setCursor({ line, ch: 12 }); editor.focus();
  });
  await focusParentTask();
  await page.keyboard.press('Shift+Enter');
  const detail = page.locator('.taskinbox-detail[data-detail-id="仕事-9"]');
  const memo = detail.getByRole('textbox', { name: '仕事-9: タスクの詳細' });
  await memo.waitFor();
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '仕事-9: タスクの詳細');
  await page.waitForFunction(() => {
    const detail = document.querySelector('.taskinbox-detail[data-detail-id="仕事-9"]');
    const checkbox = document.querySelector('.taskinbox-checkbox[data-task-id="仕事-9"]');
    return detail?.getBoundingClientRect().width > 0 && checkbox?.getBoundingClientRect().width > 0;
  });
  assert.ok(await memo.evaluate(element => element === document.activeElement));
  assert.ok(await detail.evaluate(element => element.previousElementSibling?.textContent.includes('仕事-9')));
  assert.match(await detailSource(), /^---\nid: 仕事-9\ncreated: .+\n---\n$/);
  const beforeEmptyClose = await source();
  await page.keyboard.press('Backspace');
  await detail.waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.activeElement?.classList.contains('cm-content')
    && !document.activeElement.closest('.taskinbox-detail'));
  assert.match(await detailSource(), /^---\nid: 仕事-9\ncreated: .+\n---\n$/);
  assert.equal(await source(), beforeEmptyClose);
  await page.evaluate(async () => {
    await app.plugins.disablePlugin('task-inbox-md');
    await app.plugins.enablePlugin('task-inbox-md');
  });
  await page.getByRole('checkbox', { name: /仕事-9/ }).waitFor();
  await page.waitForFunction(() => app.plugins.plugins['task-inbox-md'].index.get('仕事-9')?.length === 1);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await detail.count(), 0, 'empty existing detail must not open automatically');
  await focusParentTask();
  await page.keyboard.press('Shift+Enter');
  await memo.waitFor();
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '仕事-9: タスクの詳細');
  const detailIndent = await detail.evaluate(element => {
    const checkbox = element.ownerDocument.querySelector('.taskinbox-checkbox[data-task-id="仕事-9"]');
    const content = element.querySelector('.cm-content');
    return { offset: content.getBoundingClientRect().left - checkbox.getBoundingClientRect().left,
      detailLeft: element.getBoundingClientRect().left, checkboxLeft: checkbox.getBoundingClientRect().left,
      margin: getComputedStyle(element).marginInlineStart, fontSize: parseFloat(getComputedStyle(checkbox).fontSize) };
  });
  await screenshot('inline-detail-empty');
  assert.ok(detailIndent.offset >= detailIndent.fontSize, `Detail indentation is too small: ${JSON.stringify(detailIndent)}`);
  await page.keyboard.insertText('仮');
  await page.keyboard.press('Backspace');
  assert.equal(await detail.count(), 1, 'deleting the last character must keep the detail open');
  await page.keyboard.insertText('日本語の詳細メモ');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('- [ ] 確認する');
  await page.keyboard.press('Enter');
  await detail.getByRole('checkbox', { name: /仕事-10/ }).waitFor();
  await detail.getByRole('checkbox', { name: /仕事-10/ }).click();
  await detail.getByRole('checkbox', { name: /仕事-10: WIP/ }).waitFor();
  await detail.getByText('確認する', { exact: false }).click();
  assert.equal(await detail.locator('.taskinbox-title').count(), 0);
  const titleWeight = await page.locator('[data-taskinbox-id="仕事-9"]').locator('xpath=..').locator('.taskinbox-title').first().evaluate(element => Number(getComputedStyle(element).fontWeight));
  assert.ok(titleWeight >= 600, `Inbox task title font weight was ${titleWeight}`);
  await page.waitForFunction(() => {
    const view = [...app.plugins.plugins['task-inbox-md'].inlineViews].find(item => item.dom.closest('.taskinbox-detail')?.dataset.detailId === '仕事-9');
    return view.hasFocus && view.state.doc.lineAt(view.state.selection.main.head).text.includes('仕事-10');
  });
  assert.match(await detail.innerText(), /\[created::/);
  await focusParentTask();
  await page.waitForFunction(() => ![...app.plugins.plugins['task-inbox-md'].inlineViews].find(item => item.dom.closest('.taskinbox-detail')?.dataset.detailId === '仕事-9').hasFocus);
  await page.waitForFunction(() => !/\[created::|\[started::/.test(document.querySelector('.taskinbox-detail[data-detail-id="仕事-9"]').innerText));
  assert.doesNotMatch(await detail.innerText(), /\[created::|\[started::/);
  await memo.click();
  await page.evaluate(() => {
    const view = [...app.plugins.plugins['task-inbox-md'].inlineViews].find(item => item.dom.closest('.taskinbox-detail')?.dataset.detailId === '仕事-9');
    view.dom.style.width = '75px'; view.dispatch({ selection: { anchor: 0 } }); view.requestMeasure(); view.focus();
  });
  await page.waitForFunction(() => {
    const view = [...app.plugins.plugins['task-inbox-md'].inlineViews].find(item => item.dom.closest('.taskinbox-detail')?.dataset.detailId === '仕事-9');
    return view.moveToLineBoundary(view.state.selection.main, true, true).head < view.state.doc.line(1).to;
  });
  await page.keyboard.press('ArrowDown');
  assert.ok(await memo.evaluate(element => element === document.activeElement), 'a wrapped visual line must stay in the detail editor');
  await page.evaluate(() => {
    const view = [...app.plugins.plugins['task-inbox-md'].inlineViews].find(item => item.dom.closest('.taskinbox-detail')?.dataset.detailId === '仕事-9');
    view.dom.style.width = ''; view.requestMeasure(); view.dispatch({ selection: { anchor: 0 } }); view.focus();
  });
  await page.keyboard.press('ArrowDown');
  assert.ok(await memo.evaluate(element => element === document.activeElement));
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Shift+ArrowDown');
  assert.ok(await memo.evaluate(element => element === document.activeElement));
  await page.keyboard.press('Control+End');
  const beforeMove = await source();
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => {
    const parent = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    const line = parent.getValue().split('\n').findIndex(text => text.includes('仕事-9 日本語の新タスク'));
    return parent.hasFocus() && parent.getCursor().line === line + 1;
  });
  assert.equal(await source(), beforeMove);
  console.log('PASS: unfocused task metadata is hidden and ArrowDown exits the final detail line');
  await page.waitForFunction(async path => {
    const file = app.vault.getFileByPath(path);
    return (await app.vault.read(file)).includes('[/] 仕事-10 確認する');
  }, detailPath);
  assert.match(await detailSource(), /日本語の詳細メモ\n- \[\/\] 仕事-10 確認する/);
  assert.doesNotMatch(await source(), /日本語の詳細メモ|確認する|!\[\[/);
  await detail.locator('[data-taskinbox-id="仕事-10"]').click({ modifiers: ['Control'] });
  assert.equal(await detail.count(), 1);
  await page.keyboard.press('Control+End');
  await screenshot('inline-detail');
  await detail.getByRole('button', { name: /詳細を閉じる/ }).click();
  assert.equal(await detail.count(), 0);
  await focusParentTask();
  await page.keyboard.press('Shift+Enter');
  await memo.getByText('日本語の詳細メモ', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => app.vault.getMarkdownFiles().filter(file => file.path.startsWith('Tasks/仕事-')).length), 1);
  console.log('PASS: Shift+Enter opens and reuses a body-only detail editor, saving subtasks in the source file');
  await page.evaluate(async () => {
    await app.vault.create('Tasks/仕事-8 追加.md', '---\nid: 仕事-8\n---\n別の詳細\n');
    await app.plugins.disablePlugin('task-inbox-md');
    await app.plugins.enablePlugin('task-inbox-md');
  });
  await detail.getByText('日本語の詳細メモ', { exact: true }).waitFor();
  const anotherDetail = page.locator('.taskinbox-detail[data-detail-id="仕事-8"]');
  await anotherDetail.getByText('別の詳細', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => app.vault.getMarkdownFiles().filter(file => file.path.startsWith('Tasks/仕事-')).length), 2);
  await page.evaluate(async () => {
    const leaf = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md');
    await leaf.openFile(app.vault.getFileByPath('Normal.md'), { state: { mode: 'source' } });
    await leaf.openFile(app.vault.getFileByPath('Inbox.md'), { state: { mode: 'source' } });
  });
  await anotherDetail.getByText('別の詳細', { exact: true }).waitFor();
  await detail.getByText('日本語の詳細メモ', { exact: true }).waitFor();
  await page.evaluate(() => {
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    const line = editor.getValue().split('\n').findIndex(value => value.includes('仕事-9 日本語の新タスク')) + 1;
    editor.replaceRange('次の行の十分に長い文章です。横位置を確認します。', { line, ch: 0 }, { line, ch: editor.getLine(line).length });
    const child = [...app.plugins.plugins['task-inbox-md'].inlineViews].find(item => item.dom.closest('.taskinbox-detail')?.dataset.detailId === '仕事-9');
    child.dispatch({ changes: { from: child.state.doc.line(2).to, to: child.state.doc.length }, selection: { anchor: 5 } });
    child.focus();
  });
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => {
    const child = [...app.plugins.plugins['task-inbox-md'].inlineViews].find(item => item.dom.closest('.taskinbox-detail')?.dataset.detailId === '仕事-9');
    return child.hasFocus && child.state.doc.lineAt(child.state.selection.main.head).number === 2;
  });
  await page.keyboard.press('Control+End');
  await page.evaluate(() => {
    const child = [...app.plugins.plugins['task-inbox-md'].inlineViews].find(item => item.dom.closest('.taskinbox-detail')?.dataset.detailId === '仕事-9');
    const start = child.moveToLineBoundary(child.state.selection.main, false, true).head;
    child.dispatch({ selection: { anchor: Math.min(start + 2, child.state.doc.length) } });
  });
  const childX = await page.evaluate(() => {
    const child = [...app.plugins.plugins['task-inbox-md'].inlineViews].find(item => item.dom.closest('.taskinbox-detail')?.dataset.detailId === '仕事-9');
    return child.coordsAtPos(child.state.selection.main.head).left;
  });
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor.hasFocus());
  const parentX = await page.evaluate(() => {
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    return editor.cm.coordsAtPos(editor.cm.state.selection.main.head).left;
  });
  assert.ok(Math.abs(childX - parentX) < 20, `caret moved horizontally by ${Math.abs(childX - parentX)}px`);
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '仕事-9: タスクの詳細');
  const returnedX = await page.evaluate(() => {
    const child = [...app.plugins.plugins['task-inbox-md'].inlineViews].find(item => item.dom.closest('.taskinbox-detail')?.dataset.detailId === '仕事-9');
    return child.coordsAtPos(child.state.selection.main.head).left;
  });
  assert.ok(Math.abs(parentX - returnedX) < 20, `caret moved horizontally by ${Math.abs(parentX - returnedX)}px`);
  await focusParentTask();
  const taskX = await page.evaluate(() => {
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    return editor.cm.coordsAtPos(editor.cm.state.selection.main.head).left;
  });
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '仕事-9: タスクの詳細');
  const firstX = await page.evaluate(() => {
    const child = [...app.plugins.plugins['task-inbox-md'].inlineViews].find(item => item.dom.closest('.taskinbox-detail')?.dataset.detailId === '仕事-9');
    return child.coordsAtPos(child.state.selection.main.head).left;
  });
  assert.ok(Math.abs(taskX - firstX) < 20, `caret moved horizontally by ${Math.abs(taskX - firstX)}px`);
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(() => app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor.hasFocus());
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '仕事-9: タスクの詳細');
  await page.keyboard.press('Control+End');
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => {
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Inbox.md').view.editor;
    const line = editor.getValue().split('\n').findIndex(value => value.includes('仕事-9 日本語の新タスク'));
    return editor.hasFocus() && editor.getCursor().line === line + 1;
  });
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '仕事-9: タスクの詳細');
  console.log('PASS: existing details reopen together and ArrowDown/ArrowUp enter the correct detail');
  await page.evaluate(async path => {
    const leaf = app.workspace.getLeaf('split', 'vertical');
    await leaf.openFile(app.vault.getFileByPath(path), { state: { mode: 'source' } });
    leaf.view.editor.replaceRange('extra: 保持\n', { line: 1, ch: 0 });
    const second = app.workspace.getLeaf('split', 'vertical');
    await second.openFile(app.vault.getFileByPath(path), { state: { mode: 'source' } });
  }, detailPath);
  await memo.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText(' インラインから追記');
  await page.waitForFunction(path => {
    const leaves = app.workspace.getLeavesOfType('markdown').filter(l => l.view.file?.path === path);
    return leaves.length === 2 && leaves.every(leaf => leaf.view.editor.getValue().includes('インラインから追記') && leaf.view.editor.getValue().includes('extra: 保持'));
  }, detailPath);
  await page.evaluate(path => {
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === path).view.editor;
    const line = editor.lastLine();
    editor.replaceRange('\n別ペインから追記', { line, ch: editor.getLine(line).length });
  }, detailPath);
  await page.waitForFunction(() => document.querySelector('.taskinbox-detail[data-detail-id="仕事-9"] .cm-content').innerText.includes('別ペインから追記'));
  await page.evaluate(async path => {
    const leaf = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === path);
    await leaf.view.setState({ ...leaf.view.getState(), mode: 'preview' }, {});
  }, detailPath);
  await memo.focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText(' プレビューペイン');
  await page.waitForFunction(path => {
    const leaves = app.workspace.getLeavesOfType('markdown').filter(l => l.view.file?.path === path);
    return leaves.some(leaf => leaf.view.getMode() === 'source' && leaf.view.editor.getValue().includes('プレビューペイン'))
      && leaves.some(leaf => leaf.view.getMode() === 'preview' && leaf.view.containerEl.textContent.includes('プレビューペイン'));
  }, detailPath);
  await page.evaluate(path => app.workspace.getLeavesOfType('markdown').filter(l => l.view.file?.path === path && l.view.getMode() === 'source').forEach(leaf => leaf.detach()), detailPath);
  await memo.focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText(' 閲覧時編集');
  await page.waitForFunction(path => app.workspace.getLeavesOfType('markdown').some(leaf => leaf.view.file?.path === path && leaf.view.getMode() === 'preview' && leaf.view.containerEl.textContent.includes('閲覧時編集')), detailPath);
  await page.evaluate(path => app.workspace.getLeavesOfType('markdown').filter(l => l.view.file?.path === path).forEach(leaf => leaf.detach()), detailPath);
  await detail.getByRole('checkbox', { name: /仕事-10: WIP/ }).waitFor();
  console.log('PASS: inline and standalone pane edits synchronize in both directions');
  await memo.focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await cdp.send('Input.imeSetComposition', { text: 'あ', selectionStart: 1, selectionEnd: 1 });
  await page.waitForFunction(() => {
    const child = [...app.plugins.plugins['task-inbox-md'].inlineViews].find(view => view.dom.closest('.taskinbox-detail')?.dataset.detailId === '仕事-9');
    return child.composing;
  });
  await detail.getByRole('checkbox', { name: /仕事-10: WIP/ }).waitFor();
  assert.doesNotMatch(await detail.innerText(), /\[created::|\[started::/);
  await cdp.send('Input.insertText', { text: 'あ' });
  await page.waitForFunction(() => {
    const child = [...app.plugins.plugins['task-inbox-md'].inlineViews].find(view => view.dom.closest('.taskinbox-detail')?.dataset.detailId === '仕事-9');
    return !child.composing;
  });
  console.log('PASS: IME composition on another line keeps task decorations');
  await page.evaluate(async () => {
    const plugin = app.plugins.plugins['task-inbox-md'];
    const leaf = app.workspace.getLeaf('split', 'vertical');
    await leaf.openFile(app.vault.getFileByPath('Tasks/仕事-8 追加.md'), { state: { mode: 'source' } });
    plugin.testProcessOpen = plugin.service.io.processOpen;
    plugin.service.io.processOpen = async (...args) => {
      await new Promise(resolve => { plugin.releaseOpenWrite = resolve; });
      return plugin.testProcessOpen(...args);
    };
  });
  const otherMemo = anotherDetail.getByRole('textbox', { name: '仕事-8: タスクの詳細' });
  await otherMemo.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText('未保存ローカル');
  await page.waitForFunction(() => typeof app.plugins.plugins['task-inbox-md'].releaseOpenWrite === 'function');
  await page.evaluate(() => {
    const plugin = app.plugins.plugins['task-inbox-md'];
    const editor = app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Tasks/仕事-8 追加.md').view.editor;
    const line = editor.lastLine(); editor.replaceRange('別ペイン優先', { line, ch: editor.getLine(line).length });
    plugin.releaseOpenWrite();
  });
  await anotherDetail.getByRole('status').getByText(/未保存.*本文が変更/).waitFor();
  await page.waitForFunction(() => document.querySelector('.taskinbox-detail[data-detail-id="仕事-8"] .cm-content').innerText.includes('未保存ローカル'));
  const conflictingPane = await page.evaluate(() => app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Tasks/仕事-8 追加.md').view.editor.getValue());
  assert.match(conflictingPane, /別ペイン優先/);
  assert.doesNotMatch(conflictingPane, /未保存ローカル/);
  await page.evaluate(() => {
    const plugin = app.plugins.plugins['task-inbox-md'];
    plugin.service.io.processOpen = plugin.testProcessOpen;
    delete plugin.testProcessOpen; delete plugin.releaseOpenWrite;
    app.workspace.getLeavesOfType('markdown').find(l => l.view.file?.path === 'Tasks/仕事-8 追加.md').detach();
  });
  console.log('PASS: concurrent edits retain both the standalone buffer and the unsaved inline draft');
  await page.waitForFunction(async path => (await app.vault.read(app.vault.getFileByPath(path))).endsWith('あ'), detailPath);
  await page.evaluate(async path => {
    const file = app.vault.getFileByPath(path);
    await app.vault.process(file, current => `${current}\n別の場所で更新\n`);
  }, detailPath);
  await memo.focus();
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '仕事-9: タスクの詳細');
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText('未保存の入力');
  await detail.getByRole('status').getByText(/未保存.*本文が変更/).waitFor();
  await page.waitForFunction(() => document.querySelector('.taskinbox-detail[data-detail-id="仕事-9"] .cm-content').innerText.includes('未保存の入力'));
  assert.match(await detailSource(), /別の場所で更新/);
  assert.doesNotMatch(await detailSource(), /未保存の入力/);
  await page.evaluate(async path => {
    const leaf = app.workspace.getLeaf('tab');
    await leaf.openFile(app.vault.getFileByPath(path), { state: { mode: 'source' } });
  }, detailPath);
  const detailTab = page.locator('.workspace-leaf.mod-active');
  await detailTab.getByRole('checkbox', { name: /仕事-10: WIP/ }).waitFor();
  assert.equal(await detailTab.locator('.taskinbox-panel').count(), 0);
  console.log('PASS: external body changes are protected, drafts are retained, and subtasks render in standalone detail notes');
  assert.deepEqual(runtimeErrors, [], 'Unexpected renderer/console errors');
} catch (error) {
  console.error(launchLog);
  if (ownsBrowser) for (const page of browser?.contexts()[0]?.pages() ?? []) await page.screenshot({ path: 'test-results/failure.png' }).catch(() => {});
  throw error;
} finally {
  if (browser) {
    if (ownsBrowser) {
      const session = await browser.newBrowserCDPSession();
      await session.send('Browser.close').catch(() => {});
    }
    await browser.close();
  }
  child.kill();
}
