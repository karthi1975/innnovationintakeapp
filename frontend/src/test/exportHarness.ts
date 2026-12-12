/** Test support for the export buttons: what the server was told and what the file was made from, in order. Nothing in the app imports it. */
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { vi } from 'vitest';
import { footerText, textOf } from './pdfText.ts';

export const exportLog: string[] = [];
export const audits: unknown[] = [];
export const rendered: TDocumentDefinitions[] = [];
export const saved: string[] = [];

export const resetExportHarness = (): void => {
  exportLog.length = 0;
  audits.length = 0;
  rendered.length = 0;
  saved.length = 0;
};

export const harness = {
  record: vi.fn(async (body: unknown) => {
    exportLog.push('audit');
    audits.push(body);
    return { auditId: 'a', at: '2026-03-10T09:00:00.000Z' };
  }),
  render: async (def: TDocumentDefinitions): Promise<Blob> => {
    exportLog.push('render');
    rendered.push(def);
    return new Blob(['%PDF-'], { type: 'application/pdf' });
  },
  save: (_blob: Blob, name: string): void => {
    exportLog.push('save');
    saved.push(name);
  },
};

export const renderedText = (): string => rendered.flatMap((d) => [...textOf(d), footerText(d)]).join('\n');
