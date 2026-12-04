import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile, readFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { prepareVault } from './test-vault.mjs';

const vault = await prepareVault();
console.log(`Test Vault: ${vault}`);
const profile = resolve('.cache/obsidian-e2e-profile');
await mkdir(profile, { recursive: true });
await mkdir('test-results', { recursive: true });
await writeFile(`${profile}/obsidian.json`, JSON.stringify({ vaults: { taskinboxe2e: { path: vault, ts: Date.now(), open: true } } }));
const executablePath = process.env.OBSIDIAN_EXECUTABLE ?? `${process.env.LOCALAPPDATA}/Obsidian/Obsidian.exe`;
await unlink(`${profile}/DevToolsActivePort`).catch(error => { if (error.code !== 'ENOENT') throw error; });
const child = spawn(executablePath, [`--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-sandbox', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'], { stdio: ['ignore', 'pipe', 'pipe'] });
let launchLog = '';
child.stdout.on('data', data => { launchLog += data; });
child.stderr.on('data', data => { launchLog += data; });
let browser;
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
  await page.evaluate(async () => {
    const file = app.vault.getFileByPath('Inbox.md');
    await app.workspace.getLeaf(false).openFile(file, { state: { mode: 'source' } });
  });
  await page.locator('.taskinbox-panel').waitFor();
  await page.locator('.taskinbox-id').first().waitFor();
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
  await page.waitForFunction(() => app.workspace.getActiveFile()?.path === 'Tasks/TASK-1.md');
  await page.locator('.workspace-leaf.mod-active .cm-content').filter({ hasText: '設計をレビューする' }).waitFor();
  await screenshot('detail-note');
  assert.ok(!(await source()).split('\n').find(l => l.includes('TASK-1')).includes('[created::'));
  await page.evaluate(async () => {
    for (const leaf of app.workspace.getLeavesOfType('markdown')) if (leaf.view.file?.path === 'Tasks/TASK-1.md') leaf.detach();
    await app.plugins.plugins['task-inbox-md'].openInbox();
  });
  console.log('PASS: labels and lazy detail materialization');
  const externalSource = await source();
  await page.getByRole('button', { name: 'TASK-1: フラグを解除', exact: true }).click();
  await page.waitForFunction(async () => !(await app.vault.read(app.vault.getFileByPath('Tasks/TASK-1.md'))).includes('flagged:'));
  assert.equal(await source(), externalSource);
  console.log('PASS: external metadata update leaves Inbox text unchanged');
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
  assert.deepEqual(runtimeErrors, [], 'Unexpected renderer/console errors');
} catch (error) {
  console.error(launchLog);
  for (const page of browser?.contexts()[0]?.pages() ?? []) await page.screenshot({ path: 'test-results/failure.png' }).catch(() => {});
  throw error;
} finally {
  if (browser) {
    const session = await browser.newBrowserCDPSession();
    await session.send('Browser.close').catch(() => {});
    await browser.close();
  }
  child.kill();
}
