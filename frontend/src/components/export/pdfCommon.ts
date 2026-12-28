// Pieces every PDF uses: dates, the University footer, and the document blocks of the produced-document model.
import type { DocBlock } from '@intake/shared/engine/doors/index';
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { PDF_DEFAULT_STYLE, PDF_STYLES } from './pdfStyles.ts';
import { dayWords } from '../common/dates.ts';

export const NOT_ANSWERED = 'Not answered yet';
export const SAMPLE_NOTICE = 'Sample: this contains sample data and is not for decisions.';

export interface ExportMeta {
  /** The request's reference number; absent for a draft that has none yet. */
  reference?: string | undefined;
  requestTitle?: string | undefined;
  /** True when what is shown comes from sample data (for example a sample rubric). It is then said in words. */
  sample: boolean;
  exportedBy: string;
  /** ISO timestamp. */
  exportedOn: string;
}

/** "March 4, 2026", in the reader's own zone, like every date on screen. */
export function longDate(iso: string): string {
  return dayWords(iso, { year: 'always' });
}

export function footerFor(meta: ExportMeta): NonNullable<TDocumentDefinitions['footer']> {
  const line = `Exported by ${meta.exportedBy} on ${longDate(meta.exportedOn)}; handle according to University policy`;
  return (page, pages) => ({
    margin: [40, 8, 40, 0],
    columns: [
      { text: line, style: 'meta' },
      { text: `Page ${page} of ${pages}`, style: 'meta', alignment: 'right' },
    ],
  });
}

/** Parts written one after another as sentences: each ends once ("Yes." is not followed by another full stop). Empty parts are left out. */
export function sentences(parts: readonly (string | undefined)[]): string {
  const kept = parts.map((p) => p?.trim() ?? '').filter((p) => p !== '');
  return kept.map((p, i) => (i < kept.length - 1 && !/[.!?]$/.test(p) ? `${p}.` : p)).join(' ');
}

/**
 * A heading is never left alone at the foot of a page, and neither is the label of a question: unless its first line of words (and, for a heading
 * that is followed by a label, the label with it; a long text may split) comes after it on the same page, it starts the next page. pdfmake asks, for each node, which
 * nodes follow it on its page.
 */
const keepWithNext = (node: { headlineLevel?: number; style?: string | string[] }, following: readonly unknown[]): boolean => {
  const style = Array.isArray(node.style) ? node.style : [node.style];
  if (node.headlineLevel !== undefined || style.includes('h3')) {
    const next = following[0] as { style?: string | string[] } | undefined;
    const nextStyle = Array.isArray(next?.style) ? next.style : [next?.style];
    return following.length < (nextStyle.includes('label') ? 2 : 1);
  }
  return style.includes('label') && following.length < 1;
};

export function baseDefinition(title: string, content: Content[], meta: ExportMeta): TDocumentDefinitions {
  return {
    info: { title },
    language: 'en-US',
    tagged: true,
    displayTitle: true,
    pageSize: 'LETTER',
    pageMargins: [40, 48, 40, 48],
    defaultStyle: { ...PDF_DEFAULT_STYLE },
    styles: PDF_STYLES,
    content,
    pageBreakBefore: (node, queries) => keepWithNext(node as never, queries.getFollowingNodesOnPage()),
    footer: footerFor(meta),
  };
}

/** One block of a produced document as real text. A table keeps a header row. */
export function blockContent(block: DocBlock): Content[] {
  const label: Content[] = block.label ? [{ text: block.label, style: 'label' }] : [];
  if (block.kind === 'text') return [...label, { text: block.text }];
  if (block.kind === 'list') return [...label, { ul: block.items }];
  return [
    ...label,
    {
      table: { headerRows: 1, widths: block.columns.map(() => '*'), body: [block.columns.map((c) => ({ text: c, style: 'th' })), ...block.rows] },
      margin: [0, 2, 0, 4],
    },
  ];
}
