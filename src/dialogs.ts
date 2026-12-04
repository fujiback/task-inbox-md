import { Modal, Setting, SuggestModal } from 'obsidian';
import type { App } from 'obsidian';
import type { Label } from './settings.ts';
import type { Status } from './core/tasks.ts';

export class DueModal extends Modal {
  current: string | undefined;
  save: (date: string) => void;
  restore: () => void;
  constructor(app: App, current: string | undefined, save: (date: string) => void, restore: () => void) {
    super(app); this.current = current; this.save = save; this.restore = restore;
  }
  onOpen() {
    this.titleEl.setText('期限を設定');
    if (this.current?.includes('T')) this.contentEl.createEl('p', { text: '日時指定の期限です。確定すると日付のみの期限に変更します。' });
    const label = this.contentEl.createEl('label', { text: '日付を選択', attr: { for: 'taskinbox-due-date' } });
    label.className = 'taskinbox-date-label';
    const input = this.contentEl.createEl('input', { type: 'date', attr: { id: 'taskinbox-due-date', 'aria-label': '期限の日付' } });
    input.value = this.current?.slice(0, 10) ?? '';
    const buttons = new Setting(this.contentEl);
    buttons.addButton(button => button.setButtonText('キャンセル').onClick(() => this.close()));
    buttons.addButton(button => button.setButtonText('確定').setCta().onClick(() => {
      if (!input.value || !input.checkValidity()) { input.reportValidity(); return; }
      this.save(input.value); this.close();
    }));
    input.focus();
  }
  onClose() { this.contentEl.empty(); this.restore(); }
}

export class LabelsModal extends Modal {
  current: string[]; labels: Record<string, Label>; save: (ids: string[]) => void; restore: () => void;
  constructor(app: App, current: string[], labels: Record<string, Label>, save: (ids: string[]) => void, restore: () => void) {
    super(app); this.current = [...current]; this.labels = labels; this.save = save; this.restore = restore;
  }
  onOpen() {
    this.titleEl.setText('ラベルを設定');
    const selected = new Set(this.current);
    const ids = [...new Set([...this.current, ...Object.keys(this.labels)])];
    if (!ids.length) this.contentEl.createEl('p', { text: '設定画面でラベルを定義してください。' });
    for (const id of ids) {
      new Setting(this.contentEl).setName(this.labels[id]?.name ?? id).setDesc(id).addToggle(toggle =>
        toggle.setValue(selected.has(id)).onChange(value => { if (value) selected.add(id); else selected.delete(id); }));
    }
    new Setting(this.contentEl)
      .addButton(button => button.setButtonText('キャンセル').onClick(() => this.close()))
      .addButton(button => button.setButtonText('確定').setCta().onClick(() => { this.save([...selected]); this.close(); }));
  }
  onClose() { this.contentEl.empty(); this.restore(); }
}

export class StatusModal extends SuggestModal<Status> {
  choose: (status: Status) => void;
  constructor(app: App, choose: (status: Status) => void) { super(app); this.choose = choose; this.setPlaceholder('状態を選択'); }
  getSuggestions(query: string): Status[] { return (['TODO', 'WIP', 'DONE', 'CANCELLED'] as Status[]).filter(s => s.toLowerCase().includes(query.toLowerCase())); }
  renderSuggestion(status: Status, element: HTMLElement) { element.setText(status); }
  onChooseSuggestion(status: Status) { this.choose(status); }
}
