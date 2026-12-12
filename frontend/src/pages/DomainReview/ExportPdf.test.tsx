/** "Download as PDF" on an issued document from the reviewer's page: it says "Sample" under the same condition as the analyst's workspace. */
import type { DocumentSnapshotView } from '@intake/shared/api/doors';
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import { configure, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportLog, harness, renderedText, resetExportHarness, saved } from '../../test/exportHarness.ts';

vi.mock('../../services/auditService.ts', () => ({ auditService: { recordExport: (b: unknown) => harness.record(b) } }));
vi.mock('../../components/export/renderPdf.ts', () => ({ renderPdf: (d: never) => harness.render(d) }));
vi.mock('../../components/export/saveBlob.ts', () => ({ saveBlob: (b: Blob, n: string) => harness.save(b, n) }));

import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeDoorsApi, requirementView, summaryOf } from '../../test/fakeDoorsApi.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

const snap: DocumentSnapshotView = {
  requirementId: 'sec.lbc',
  seq: 1,
  issuedBy: 'Bea Lin',
  issuedAt: '2026-01-02T10:00:00.000Z',
  definitionVersion: 1,
  sourceHash: 'h',
  missingSectionIds: [],
  model: { title: 'Lean Business Case', missingSectionIds: [], sections: [{ id: 'p', heading: 'Problem', empty: false, blocks: [{ kind: 'text', text: 'ISSUED-LBC-BODY' }] }] },
};
const settings = { responsible: ['ba'], openIn: ['domainReview'], blocks: [], appliesWhen: null, submitterSees: 'nothing' };
const lbc = {
  id: 'sec.lbc',
  kind: 'producedDocument',
  domain: 'security',
  label: 'Lean Business Case',
  purpose: 'The committee reads it.',
  status: 'active',
  settings,
  contact: null,
  source: 'test',
  template: { titlePattern: 'Lean Business Case', sections: [{ id: 'p', heading: 'Problem', sources: [{ answer: 'strat.problem' }] }] },
} as unknown as DoorRequirement;

let fake: FakeReviewApi;
let doors: FakeDoorsApi;
beforeEach(() => {
  resetExportHarness();
  fake = new FakeReviewApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
});
afterEach(() => {
  doors.uninstall();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

async function download(): Promise<string> {
  fake.of('security').requirements = [requirementView({ requirementId: 'sec.lbc', domain: 'security', kind: 'producedDocument', label: 'Lean Business Case', state: 'complete', latestSnapshot: summaryOf(snap) })];
  doors = new FakeDoorsApi(fake.of('security').requirements);
  doors.snapshots = [snap];
  doors.install();
  renderApp('/submissions/r1/domains/security');
  await screen.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
  await userEvent.click(await screen.findByRole('button', { name: 'Show version 1' }));
  return '';
}

describe('Reviewer page: Lean Business Case PDF', () => {
  it('says "Sample" when the request type uses a sample rubric, as the analyst’s workspace does', async () => {
    fake.definition.doorRequirements = [lbc];
    await download();
    await userEvent.click(await screen.findByRole('button', { name: 'Download as PDF, version 1' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(exportLog).toContain('save');
    const t = renderedText();
    expect(t).toContain('ISSUED-LBC-BODY');
    expect(t).toMatch(/Sample/);
  });

  it('does not say "Sample" when no rubric of the type is a sample', async () => {
    fake.definition.doorRequirements = [lbc];
    fake.definition.rubrics = fake.definition.rubrics.map((r) => ({ ...r, status: 'approved' as never }));
    await download();
    await userEvent.click(await screen.findByRole('button', { name: 'Download as PDF, version 1' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(renderedText()).not.toMatch(/Sample/);
  });
});
