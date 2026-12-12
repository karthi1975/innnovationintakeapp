/** "Export to PDF" on the submitter's request page: exactly what that page shows, the audit call first. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audits, exportLog, harness, renderedText, resetExportHarness, saved } from '../../test/exportHarness.ts';

vi.mock('../../services/auditService.ts', () => ({ auditService: { recordExport: (b: unknown) => harness.record(b) } }));
vi.mock('../../components/export/renderPdf.ts', () => ({ renderPdf: (d: never) => harness.render(d) }));
vi.mock('../../components/export/saveBlob.ts', () => ({ saveBlob: (b: Blob, n: string) => harness.save(b, n) }));

import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  resetExportHarness();
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => fake.uninstall());

describe('Submission page: Export to PDF', () => {
  it('records the export, then makes a PDF with the confirmed score and summary and the reference in its name', async () => {
    fake.add({
      id: 'a1',
      stage: 'domainReview',
      reference: 'INN-2026-0003',
      answers: COMPLETE_ROUND1,
      scores: [{ domain: 'security', label: 'Security', score: 4, scaleMax: 5, confirmedBy: 'Security reviewer', rationale: 'Confirmed rationale.', rubricLabel: 'Sample rubric' }],
      committeeSummary: 'The confirmed summary.',
    });
    renderApp('/submissions/a1');
    await userEvent.click(await screen.findByRole('button', { name: /^Export to PDF/ }));
    await waitFor(() => expect(saved).toEqual(['INN-2026-0003-request.pdf']));
    expect(exportLog).toEqual(['audit', 'render', 'save']);
    expect(audits).toEqual([{ scope: 'request', format: 'pdf', submissionId: 'a1' }]);
    const t = renderedText();
    expect(t).toContain('Security: 4 of 5 (Sample rubric)');
    expect(t).toContain('Confirmed rationale.');
    expect(t).toContain('The confirmed summary.');
    expect(t).toContain('Inpatient nurses and discharge planners.');
    expect(t).toMatch(/Sample/);
    expect(t).toContain('Exported by Sam Ortiz');
  });

  it('says in words when the export could not be recorded, and makes no file', async () => {
    fake.add({ id: 'a1', stage: 'domainReview', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1 });
    harness.record.mockRejectedValueOnce(new Error('503'));
    renderApp('/submissions/a1');
    await userEvent.click(await screen.findByRole('button', { name: /^Export to PDF/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/not downloaded/i);
    expect(exportLog).toEqual([]);
    expect(saved).toEqual([]);
  });
});
