// Pieces every PDF uses: dates, the University footer, and the document blocks of the produced-document model.
import type { DocBlock } from '@intake/shared/engine/doors/index';
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { PDF_DEFAULT_STYLE, PDF_STYLES } from './pdfStyles.ts';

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

/** "March 4, 2026", always in UTC so the same instant reads the same everywhere. */
export function longDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

export function footerFor(meta: ExportMeta): NonNullable<TDocumentDefinitions['footer']> {
  const line = `Exported by ${meta.exportedBy} on ${longDate(meta.exportedOn)}; handle according to University policy`;
  return (page, pages) => ({ margin: [40, 8, 40, 0], columns: [{ text: line, style: 'meta' }, { text: `Page ${page} of ${pages}`, style: 'meta', alignment: 'right' }] });
}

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
