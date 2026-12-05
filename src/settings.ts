import { PluginSettingTab, Setting } from 'obsidian';
import type { App } from 'obsidian';
import type TaskInboxPlugin from './main.ts';
import { validatePaths, validPrefix } from './core/tasks.ts';

export interface Label { name: string; color: string }
export interface Settings {
  inboxPath: string; tasksDirectory: string; archivePath: string;
  enabled: boolean; showElapsed: boolean; showDue: boolean; hideInlineMetadata: boolean;
  showCompletedMetadata: boolean; labels: Record<string, Label>;
  idPrefix: string; knownPrefixes: string[];
}
export const defaults: Settings = {
  inboxPath: 'Inbox.md', tasksDirectory: 'Tasks', archivePath: 'Done.md', enabled: true,
  showElapsed: true, showDue: true, hideInlineMetadata: true, showCompletedMetadata: false, labels: {}, idPrefix: 'TASK', knownPrefixes: ['TASK'],
};
export const validColor = (value: string) => /^#[0-9a-f]{6}$/i.test(value);

export class TaskInboxSettings extends PluginSettingTab {
  plugin: TaskInboxPlugin;
  constructor(app: App, plugin: TaskInboxPlugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const { containerEl } = this; containerEl.empty();
    containerEl.createEl('h2', { text: 'TaskInbox.md' });
    const error = containerEl.createEl('p', { cls: 'taskinbox-error', attr: { role: 'status' } });
    const validate = () => {
      try { validatePaths(this.plugin.settings.inboxPath, this.plugin.settings.tasksDirectory, this.plugin.settings.archivePath); error.textContent = ''; }
      catch (e) { error.textContent = String(e); }
    };
    let prefix = this.plugin.settings.idPrefix;
    new Setting(containerEl).setName('タスクIDの接頭辞')
      .setDesc('新しいIDに使用します。空白、ファイル名やMarkdownに使えない文字、先頭のドットは使用できません。')
      .addText(input => input.setValue(prefix).onChange(value => { prefix = value; }))
      .addButton(button => button.setButtonText('保存').onClick(async () => {
        if (!validPrefix(prefix)) { error.textContent = '接頭辞に空白、ファイル名やMarkdownに使えない文字、先頭のドットは使用できません。'; return; }
        this.plugin.settings.idPrefix = prefix;
        this.plugin.settings.knownPrefixes = [...new Set([...this.plugin.settings.knownPrefixes, prefix])];
        validate(); await this.plugin.saveSettings();
      }));
    for (const [key, name, description] of [
      ['inboxPath', 'Inbox file', '標準エディタで開くMarkdownファイル。装飾はこのファイルだけに適用します。'],
      ['tasksDirectory', 'Tasks directory', '詳細ノートの保存先フォルダ。'],
      ['archivePath', 'Done file', 'Archive Completedの移動先。Inboxと異なる、Tasks外のMarkdownファイル。'],
    ] as const) {
      new Setting(containerEl).setName(name).setDesc(description).addText(input => input.setValue(this.plugin.settings[key]).onChange(async value => {
        this.plugin.settings[key] = value; validate(); await this.plugin.saveSettings();
      }));
    }
    validate();
    for (const [key, name] of [
      ['enabled', 'Decorations'], ['showElapsed', '経過日数を表示'], ['showDue', '期限を表示'],
      ['hideInlineMetadata', '選択していない行のインライン属性を隠す'], ['showCompletedMetadata', '完了・キャンセルしたタスクにも補助情報を表示'],
    ] as const) {
      new Setting(containerEl).setName(name).addToggle(toggle => toggle.setValue(this.plugin.settings[key]).onChange(async value => {
        this.plugin.settings[key] = value; await this.plugin.saveSettings();
      }));
    }
    containerEl.createEl('h3', { text: 'ラベル' });
    containerEl.createEl('p', { text: 'IDはタスクに保存されます。表示名や色の変更ではMarkdownを書き換えません。定義を削除してもタスクのIDは中立色で残ります。' });
    for (const [id, label] of Object.entries(this.plugin.settings.labels)) {
      new Setting(containerEl).setName(id)
        .addText(input => input.setValue(label.name).setPlaceholder('表示名').onChange(async value => {
          label.name = value || id; await this.plugin.saveSettings();
        }))
        .addColorPicker(picker => picker.setValue(label.color).onChange(async color => {
          if (validColor(color)) { label.color = color; await this.plugin.saveSettings(); }
        }))
        .addExtraButton(button => button.setIcon('trash-2').setTooltip('定義だけを削除（タスクのIDは残ります）').onClick(async () => {
          delete this.plugin.settings.labels[id]; await this.plugin.saveSettings(); this.display();
        }));
    }
    let newId = '';
    new Setting(containerEl).setName('ラベルを追加').setDesc('ID: 英数字・ハイフン・アンダースコア')
      .addText(input => input.setPlaceholder('design').onChange(value => { newId = value.trim(); }))
      .addButton(button => button.setButtonText('追加').onClick(async () => {
        if (!/^[a-zA-Z0-9_-]+$/.test(newId) || Object.hasOwn(this.plugin.settings.labels, newId)) { error.textContent = '未使用の有効なラベルIDを指定してください'; return; }
        Object.defineProperty(this.plugin.settings.labels, newId, { value: { name: newId, color: '#3b82f6' }, enumerable: true, configurable: true, writable: true });
        await this.plugin.saveSettings(); this.display();
      }));
  }
}
