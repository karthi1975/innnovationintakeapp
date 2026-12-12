/** The Lean Business Case PDF is built from the issued snapshot (D17, ARCH-door-requirements 4.2). It tests the definition object, not bytes. */
import type { DocumentSnapshotView } from '@intake/shared/api/doors';
import { describe, expect, it } from 'vitest';
import { footerText, headingsOf, tablesOf, textOf } from '../../test/pdfText.ts';
import { documentPdfDefinition } from './documentPdf.ts';

const snapshot: DocumentSnapshotView = {
  requirementId: 'lbc',
  seq: 2,
  issuedBy: 'someone',
  issuedAt: '2026-03-04T15:00:00.000Z',
  definitionVersion: 1,
  sourceHash: 'abc',
  missingSectionIds: ['risks'],
  model: {
    title: 'Lean Business Case',
    missingSectionIds: ['risks'],
    sections: [
      { id: 'problem', heading: 'Problem', group: 'Why', empty: false, blocks: [{ kind: 'text', text: 'Clinics wait too long.' }] },
      { id: 'benefits', heading: 'Benefits', group: 'Why', empty: false, blocks: [{ kind: 'list', label: 'Expected', items: ['Shorter waits', 'Fewer calls'] }] },
      { id: 'costs', heading: 'Costs', group: 'What', empty: false, blocks: [{ kind: 'table', columns: ['Year', 'Cost'], rows: [['1', '$10,000'], ['2', '$4,000']] }] },
      { id: 'risks', heading: 'Risks', group: 'What', guidance: 'Name the top three risks.', empty: true, blocks: [] },
    ],
  },
};
const meta = { reference: 'INN-2026-0007', requestTitle: 'Shorter waits', sample: false, exportedBy: 'Bea Lin', exportedOn: '2026-03-10T09:00:00.000Z' };

describe('documentPdfDefinition', () => {
  it('has a document title, one level-1 heading and section headings in order', () => {
    const def = documentPdfDefinition(snapshot, meta);
    expect(def.info?.title).toBe('Lean Business Case, INN-2026-0007, version 2');
    expect(def.tagged).toBe(true);
    expect(def.displayTitle).toBe(true);
    expect(def.language).toBe('en-US');
    expect(headingsOf(def)).toEqual([
      { level: 1, text: 'Lean Business Case' },
      { level: 2, text: 'Problem' },
      { level: 2, text: 'Benefits' },
      { level: 2, text: 'Costs' },
      { level: 2, text: 'Risks' },
    ]);
  });

  it('shows the reference, the version and the issue date as text', () => {
    const t = textOf(documentPdfDefinition(snapshot, meta)).join('\n');
    expect(t).toContain('INN-2026-0007');
    expect(t).toContain('Version 2');
    expect(t).toContain('Issued March 4, 2026');
  });

  it('carries every block as real text: paragraphs, lists and a table with a header row', () => {
    const def = documentPdfDefinition(snapshot, meta);
    const t = textOf(def);
    expect(t).toEqual(expect.arrayContaining(['Clinics wait too long.', 'Shorter waits', 'Fewer calls', 'Expected', '$10,000']));
    const [table] = tablesOf(def);
    expect(table).toHaveLength(3);
    expect(textOf({ content: table![0] as never })).toEqual(['Year', 'Cost']);
  });

  it('says "Not answered yet" and the guidance for an empty section', () => {
    const t = textOf(documentPdfDefinition(snapshot, meta));
    expect(t).toContain('Not answered yet');
    expect(t).toContain('Name the top three risks.');
  });

  it('is built from the snapshot only: nothing else is read, so later live answers cannot change it', () => {
    const a = documentPdfDefinition(snapshot, meta);
    const b = documentPdfDefinition(structuredClone(snapshot), { ...meta });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toContain('someone');
  });

  it('says "Sample" where the data is sample, and not otherwise', () => {
    expect(textOf(documentPdfDefinition(snapshot, { ...meta, sample: true })).join('\n')).toMatch(/Sample/);
    expect(textOf(documentPdfDefinition(snapshot, meta)).join('\n')).not.toMatch(/Sample/);
  });

  it('has the University footer on every page, with who and when', () => {
    expect(footerText(documentPdfDefinition(snapshot, meta), 1, 3)).toContain('Exported by Bea Lin on March 10, 2026; handle according to University policy');
    expect(footerText(documentPdfDefinition(snapshot, meta), 2, 3)).toContain('Page 2 of 3');
  });
});
