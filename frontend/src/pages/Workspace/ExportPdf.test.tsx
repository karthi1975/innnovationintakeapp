/** "Export to PDF" in the analyst's workspace: the staff record with the latest issued snapshot, the audit call first. */
import { configure, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audits, exportLog, harness, renderedText, resetExportHarness, saved } from '../../test/exportHarness.ts';

vi.mock('../../services/auditService.ts', () => ({ auditService: { recordExport: (b: unknown) => harness.record(b) } }));
vi.mock('../../components/export/renderPdf.ts', () => ({ renderPdf: (d: never) => harness.render(d) }));
vi.mock('../../components/export/saveBlob.ts', () => ({ saveBlob: (b: Blob, n: string) => harness.save(b, n) }));

import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeDoorsApi, QUESTIONS_REQUIREMENT, requirementView, summaryOf, withDoorView } from '../../test/fakeDoorsApi.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

let fake: FakeWorkspaceApi;
let doors: FakeDoorsApi | undefined;
beforeEach(() => {
  resetExportHarness();
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  doors?.uninstall();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
  doors = undefined;
});

describe('Workspace: Export to PDF', () => {
  it('records the export, then makes a PDF of the record with the latest issued document', async () => {
    withDoorView(fake.definition, 'sectioned');
    fake.definition.doorRequirements = [QUESTIONS_REQUIREMENT];
    fake.add({ id: 'r1', reference: 'INN-2026-0009' });
    const snap = {
      requirementId: 'lbc',
      seq: 2,
      issuedBy: 'Bea Lin',
      issuedAt: '2026-01-02T10:00:00.000Z',
      definitionVersion: 1,
      sourceHash: 'h',
      missingSectionIds: [],
      model: { title: 'Lean Business Case', missingSectionIds: [], sections: [{ id: 'p', heading: 'Problem', empty: false, blocks: [{ kind: 'text' as const, text: 'ISSUED-LBC-BODY' }] }] },
    };
    doors = new FakeDoorsApi([requirementView({ requirementId: 'lbc', kind: 'producedDocument', label: 'Lean Business Case', state: 'complete', latestSnapshot: summaryOf(snap) })]);
    doors.snapshots = [snap];
    doors.install();
    renderApp('/submissions/r1/workspace');
    await screen.findByRole('heading', { level: 1, name: /INN-2026-0009/ });
    await userEvent.click(await screen.findByRole('button', { name: /^Details/ }));
    await userEvent.click(await screen.findByRole('button', { name: /^Export to PDF/ }));
    await waitFor(() => expect(saved).toEqual(['INN-2026-0009-request.pdf']));
    expect(exportLog).toEqual(['audit', 'render', 'save']);
    expect(audits).toEqual([{ scope: 'request', format: 'pdf', submissionId: 'r1' }]);
    const t = renderedText();
    expect(t).toContain('Nurses re-enter the same steps in three systems.');
    expect(t).toContain('ISSUED-LBC-BODY');
    expect(t).toContain('Version 2');
    expect(t).toContain('Exported by Bea Lin');
  });
});
