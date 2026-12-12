/** Test support: the readable text, headings and tables of a pdfmake definition (never PDF bytes). Nothing in the app imports it. */
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';

type Node = Record<string, unknown>;

/** Every string in reading order, including list items and table cells. */
export function textOf(def: TDocumentDefinitions): string[] {
  const out: string[] = [];
  const walk = (n: unknown): void => {
    if (n === null || n === undefined) return;
    if (typeof n === 'string') {
      out.push(n);
      return;
    }
    if (Array.isArray(n)) return n.forEach(walk);
    const o = n as Node;
    for (const key of ['text', 'stack', 'ul', 'ol', 'columns']) if (o[key] !== undefined) walk(o[key]);
    const table = o['table'] as { body?: unknown[][] } | undefined;
    for (const row of table?.body ?? []) for (const cell of row) walk(cell);
  };
  walk(def.content as Content);
  return out;
}

export interface Heading {
  level: number;
  text: string;
}

/** Headings in reading order, by the style `h1`, `h2`, `h3` (and `headlineLevel`). */
export function headingsOf(def: TDocumentDefinitions): Heading[] {
  const out: Heading[] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (typeof n !== 'object' || n === null) return;
    const o = n as Node;
    const style = o['style'];
    const m = typeof style === 'string' ? /^h([1-3])$/.exec(style) : null;
    if (m && typeof o['text'] === 'string') out.push({ level: Number(m[1]), text: o['text'] });
    if (o['stack'] !== undefined) walk(o['stack']);
  };
  walk(def.content);
  return out;
}

export const tablesOf = (def: TDocumentDefinitions): unknown[][][] => {
  const out: unknown[][][] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (typeof n !== 'object' || n === null) return;
    const o = n as Node;
    const table = o['table'] as { body?: unknown[][] } | undefined;
    if (table?.body) out.push(table.body);
    if (o['stack'] !== undefined) walk(o['stack']);
  };
  walk(def.content);
  return out;
};

export const footerText = (def: TDocumentDefinitions, page = 1, pages = 1): string => {
  const f = def.footer;
  const node = typeof f === 'function' ? f(page, pages, { width: 612, height: 792, orientation: 'portrait' }) : f;
  const wrapper: TDocumentDefinitions = { content: node as Content };
  return textOf(wrapper).join(' ');
};
