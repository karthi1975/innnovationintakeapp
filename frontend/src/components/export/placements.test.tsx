/** Where the buttons are, and what each file is made from. The server call and the file are observed through the harness. */
import type { DocumentSnapshotView } from '@intake/shared/api/doors';
import type { ProducedDocumentRequirement } from '@intake/shared/definitions/doors';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { harness, exportLog, audits, rendered, renderedText, resetExportHarness, saved } from '../../test/exportHarness.ts';

vi.mock('../../services/auditService.ts', () => ({ auditService: { recordExport: (b: unknown) => harness.record(b) } }));
vi.mock('./renderPdf.ts', () => ({ renderPdf: (d: never) => harness.render(d) }));
vi.mock('./saveBlob.ts', () => ({ saveBlob: (b: Blob, n: string) => harness.save(b, n) }));

import { requirementView, summaryOf } from '../../test/fakeDoorsApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppProducedDocument } from '../doors/AppProducedDocument.tsx';

const template: ProducedDocumentRequirement['template'] = { titlePattern: 'Lean case', sections: [{ id: 'scope', heading: 'In scope', sources: [{ answer: 'dq.a' }] }] };
const questions = [{ id: 'dq.a', label: 'What is in scope?', type: 'longText', scope: 'door' }] as never;
const issued: DocumentSnapshotView = {
  requirementId: 'doc',
  seq: 2,
  issuedBy: 'Bea Lin',
  issuedAt: '2026-01-02T10:00:00.000Z',
  definitionVersion: 1,
  sourceHash: 'h',
  missingSectionIds: [],
  model: { title: 'Lean case', missingSectionIds: [], sections: [{ id: 'scope', heading: 'In scope', empty: false, blocks: [{ kind: 'text', text: 'ISSUED-SCOPE' }] }] },
};
const allowed = { allowed: true, reasons: [] };

beforeEach(() => resetExportHarness());

const mount = (shown: DocumentSnapshotView | undefined, withContext = true) =>
  renderWithProviders(
    <AppProducedDocument
      requirement={requirementView({ requirementId: 'doc', kind: 'producedDocument', label: 'Lean Business Case', state: 'outOfDate', actions: { issue: allowed }, latestSnapshot: summaryOf(issued) })}
      template={template}
      questions={questions}
      answers={{ 'dq.a': 'LIVE-SCOPE-NOT-ISSUED' }}
      extras={{}}
      versions={[summaryOf(issued)]}
      shown={shown}
      onShowVersion={() => undefined}
      onIssue={async () => undefined}
      {...(withContext ? { exportContext: { submissionId: 'R1', reference: 'INN-2026-0007', requestTitle: 'Shorter waits', sample: true, exportedBy: 'Bea Lin' } } : {})}
    />,
  );

describe('Download as PDF on an issued version', () => {
  it('is offered next to a shown issued version, not before one is shown', () => {
    mount(undefined);
    expect(screen.queryByRole('button', { name: /Download as PDF/ })).toBeNull();
  });

  it('records the export (scope document) first, then makes the PDF from the issued version, not the live answers', async () => {
    mount(issued);
    await userEvent.click(screen.getByRole('button', { name: 'Download as PDF, version 2' }));
    await waitFor(() => expect(saved).toEqual(['INN-2026-0007-lean-business-case-v2.pdf']));
    expect(exportLog).toEqual(['audit', 'render', 'save']);
    expect(audits).toEqual([{ scope: 'document', format: 'pdf', submissionId: 'R1' }]);
    const t = renderedText();
    expect(t).toContain('ISSUED-SCOPE');
    expect(t).toContain('Version 2');
    expect(t).toContain('Issued January 2, 2026');
    expect(t).toMatch(/Sample/);
    expect(t).not.toContain('LIVE-SCOPE-NOT-ISSUED');
    expect(rendered[0]?.info?.title).toContain('version 2');
  });

  it('is not offered where no export context is given (a preview elsewhere)', () => {
    mount(issued, false);
    expect(screen.queryByRole('button', { name: /Download as PDF/ })).toBeNull();
  });
});
