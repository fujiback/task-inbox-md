import type { ChangeDesc } from '@codemirror/state';
import { assignIdChange, parseTasks } from './tasks.ts';

export interface EnterCandidate { from: number; to: number; raw: string }

export function enterCandidate(text: string, offset: number, prefixes: readonly string[] = ['TASK']): EnterCandidate | null {
  if (offset < 0 || offset > text.length) return null;
  const from = text.lastIndexOf('\n', offset - 1) + 1;
  const newline = text.indexOf('\n', from);
  const to = newline < 0 ? text.length : text[newline - 1] === '\r' ? newline - 1 : newline;
  if (offset !== to) return null;
  try {
    const change = assignIdChange(text, offset, 'TASK-0', '2000-01-01T00:00:00.000Z', prefixes);
    const proposed = text.slice(0, change.from) + change.text + text.slice(change.to);
    const task = parseTasks(proposed, prefixes).find(item => item.from === from && item.id === 'TASK-0');
    if (!task?.title.trim()) return null;
    return { from, to, raw: text.slice(from, to) };
  } catch { return null; }
}

export function mapCandidate(candidate: EnterCandidate, changes: ChangeDesc): EnterCandidate | null {
  let touched = false;
  changes.iterChangedRanges((from, to) => {
    if (from <= candidate.to && to >= candidate.from) touched = true;
  });
  return touched ? null : { ...candidate, from: changes.mapPos(candidate.from), to: changes.mapPos(candidate.to) };
}
