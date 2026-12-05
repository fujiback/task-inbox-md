export class InlineDetailDraft {
  body: string;
  error = '';
  changed?: () => void;
  private base: string;
  private saving = false;

  constructor(body: string, private write: (expected: string, body: string) => Promise<unknown>, private report: (message: string) => void) {
    this.base = this.body = body;
  }

  get dirty() { return this.saving || this.body !== this.base; }

  edit(body: string) {
    this.body = body;
    if (!this.dirty && this.error) {
      this.error = '';
      this.changed?.();
    }
    void this.save();
  }

  private async save() {
    if (this.saving || this.body === this.base) return;
    this.saving = true;
    this.error = '';
    this.changed?.();
    try {
      while (this.body !== this.base) {
        const body = this.body;
        await this.write(this.base, body);
        this.base = body;
      }
    } catch (error) {
      this.error = `未保存: ${error instanceof Error ? error.message : String(error)}`;
      this.report(this.error);
    } finally {
      this.saving = false;
      this.changed?.();
    }
  }
}
