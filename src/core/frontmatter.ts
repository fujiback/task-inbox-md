import { Document, isMap, parseDocument } from 'yaml';
import { keys, readValue } from './tasks.ts';
import type { Key, Metadata, Patch } from './tasks.ts';

function split(text: string) {
  const match = /^(?:\uFEFF)?---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)(?:\r?\n|$)/.exec(text);
  return match ? { yaml: match[1], body: text.slice(match[0].length), eol: match[0].includes('\r\n') ? '\r\n' : '\n' } : null;
}

export function frontmatter(text: string) {
  const parts = split(text);
  const metadata: Metadata = {}, diagnostics: string[] = [];
  if (!parts) return { id: undefined as string | undefined, metadata, diagnostics, invalid: /^\uFEFF?---\r?\n/.test(text) };
  const doc = parseDocument(parts.yaml, { uniqueKeys: true });
  if (doc.errors.length || doc.warnings.length || (doc.contents !== null && !isMap(doc.contents))) {
    return { id: undefined, metadata, diagnostics: ['Frontmatterが不正です'], invalid: true };
  }
  const data = doc.toJS() ?? {};
  for (const key of keys) {
    if (!Object.hasOwn(data, key)) continue;
    const value = readValue(key, data[key]);
    if (value === undefined) diagnostics.push(`不正な属性: ${key}`);
    else Object.assign(metadata, { [key]: value });
  }
  return { id: typeof data.id === 'string' ? data.id : undefined, metadata, diagnostics, invalid: diagnostics.length > 0 };
}

export function updateFrontmatter(text: string, id: string, patch: Patch): string {
  const parts = split(text), current = frontmatter(text);
  if (!parts || current.invalid || current.id !== id) throw new Error(`${id}: Frontmatterのidまたは属性が不正です`);
  const doc = parseDocument(parts.yaml, { uniqueKeys: true });
  for (const key of keys) {
    if (!Object.hasOwn(patch, key)) continue;
    const value = patch[key];
    if (value === undefined) doc.delete(key);
    else {
      if (readValue(key, value) === undefined) throw new Error(`不正な属性: ${key}`);
      doc.set(key, value);
    }
  }
  return `---${parts.eol}${String(doc).replace(/\r?\n/g, parts.eol)}---${parts.eol}${parts.body}`;
}

export function createDetail(id: string, metadata: Metadata): string {
  const doc = new Document({ id, ...metadata });
  return `---\n${String(doc)}---\n`;
}

export function detailBody(text: string, id: string): string {
  const parts = split(text), current = frontmatter(text);
  if (!parts || current.invalid || current.id !== id) throw new Error(`${id}: Frontmatterのidまたは属性が不正です`);
  return parts.body.replace(/\r\n/g, '\n');
}

export function replaceDetailBody(text: string, id: string, expected: string, body: string): string {
  if (detailBody(text, id) !== expected) throw new Error(`${id}: 詳細の本文が変更されました`);
  const parts = split(text)!;
  const header = text.slice(0, text.length - parts.body.length);
  const separator = body && !header.endsWith('\n') ? parts.eol : '';
  return header + separator + body.replace(/\n/g, parts.eol);
}

export function undoPatch(before: Metadata, patch: Patch): Patch {
  return Object.fromEntries(Object.keys(patch).map(key => [key, before[key as Key]]));
}
