/**
 * A lost answer puts the page in doubt: the writing panels of the door desk stay blocked until the page was read again, and then show the truth
 * (the true next version of a document). The page here is a keyed ReadAgainProvider over one query that stands for the server's state.
 */
import type { DoorRequirementView } from '@intake/shared/api/doors';
import type { ExternalFormRequirement, ProducedDocumentRequirement } from '@intake/shared/definitions/doors';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { buildDocumentModel } from '@intake/shared/engine/doors/index';
import { useQuery } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../../services/api.ts';
import { requirementView, summaryOf, withDoorView } from '../../test/fakeDoorsApi.ts';
import { workspaceDefinition } from '../../test/fakeWorkspaceApi.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { ReadAgainProvider } from '../reviewer/ReadAgainProvider.tsx';
import { AppDoorQuestions, AppExternalFormTracker, AppProducedDocument } from './index.ts';

const def = withDoorView(workspaceDefinition(), 'sectioned');
const allowed = { allowed: true, reasons: [] };
const PAGE = [['page']] as const;

/** The server: counts what it was sent, and `issued` is how many versions exist. */
let server: { issued: number; writes: number };
let restoreAdapter: () => void;
let undo: (() => void) | null = null;
beforeEach(() => {
  server = { issued: 2, writes: 0 };
  const before = api.defaults.adapter;
  api.defaults.adapter = (async (c: { method?: string; url?: string }) => {
    const method = (c.method ?? 'get').toLowerCase();
    if (method !== 'get') {
      server.writes += 1;
      if (/issue/.test(c.url ?? '')) server.issued += 1;
    }
    return { data: { issued: server.issued }, status: 200, statusText: '', headers: {}, config: c };
  }) as never;
  restoreAdapter = () => {
    api.defaults.adapter = before as never;
  };
});
afterEach(() => {
  undo?.();
  undo = null;
  restoreAdapter();
});

function Page({ children }: { children: (issued: number) => React.ReactNode }) {
  const q = useQuery({ queryKey: ['page'], queryFn: async () => (await api.get<{ issued: number }>('/page')).data });
  return q.data ? <>{children(q.data.issued)}</> : <p>Loading</p>;
}

describe('AppProducedDocument, issuing', () => {
  const template: ProducedDocumentRequirement['template'] = {
    titlePattern: 'Lean case for {title}',
    sections: [{ id: 'scope', heading: 'In scope', sources: [{ answer: 'dq.a' }] }],
  };
  const answers: Record<string, AnswerValue> = { 'dq.a': 'Admissions tables.' };
  const extras = { title: 'Bedside checklist' };
  const model = buildDocumentModel({ questions: def.questions }, answers, extras, template);
  const issuedAt = (seq: number) => ({
    requirementId: 'doc',
    seq,
    issuedBy: 'Bea Lin',
    issuedAt: '2026-01-02T10:00:00.000Z',
    definitionVersion: 1,
    sourceHash: 'h',
    missingSectionIds: model.missingSectionIds,
    model,
  });

  it('after a lost answer Issue is blocked (no second version), and after Reload it names the true next version', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ReadAgainProvider keys={PAGE}>
        <Page>
          {(n) => {
            const summary = summaryOf(issuedAt(n));
            const view = requirementView({
              requirementId: 'doc',
              kind: 'producedDocument',
              label: 'Lean Business Case',
              state: 'complete',
              version: 1,
              actions: { issue: allowed },
              latestSnapshot: summary,
            });
            return (
              <AppProducedDocument
                requirement={view}
                template={template}
                questions={def.questions}
                answers={answers}
                extras={extras}
                versions={[summary]}
                shown={issuedAt(n)}
                onShowVersion={() => undefined}
                onIssue={async () => {
                  await api.post('/issue');
                }}
              />
            );
          }}
        </Page>
      </ReadAgainProvider>,
    );
    await user.click(await screen.findByRole('button', { name: 'Issue version 3' }));
    undo = loseNextWrite(true); // the server takes it (version 3 exists), the browser hears nothing
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Issue version 3' }));
    expect(await screen.findByText('We could not tell whether it was issued.')).toBeInTheDocument();
    expect(server.issued).toBe(3);
    // Press two and three: no request leaves, so no second permanent version.
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByRole('button', { name: 'Issue version 3' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(within(dialog).getByRole('button', { name: 'Issue version 3' }));
    expect(server.issued).toBe(3);
    expect(screen.queryByText('It was not issued.')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was issued.')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('button', { name: 'Issue version 4' })).toBeInTheDocument();
  });
});

describe('AppExternalFormTracker, saving', () => {
  const form = {
    id: 'sec.irq',
    domain: 'security',
    label: 'IRQ',
    purpose: 'p',
    status: 'active',
    contact: null,
    source: 'test',
    kind: 'externalForm',
    settings: { responsible: ['ba'], openIn: ['triage'], blocks: null, appliesWhen: 'always', submitterSees: 'status' },
    system: 'S',
    formOwner: 'O',
    ownerContact: null,
    helpContact: null,
    formUrl: null,
    referenceLabel: 'Request number',
    statusOptions: [
      { id: 'notStarted', label: 'Not started' },
      { id: 'completed', label: 'Completed' },
    ],
    completeStatusIds: ['completed'],
    carryOver: [],
  } as ExternalFormRequirement;
  const req: DoorRequirementView = requirementView({ requirementId: 'sec.irq', kind: 'externalForm', label: 'IRQ', version: 1, actions: { updateExternalForm: allowed } });

  it('after a lost answer Save is blocked and sends nothing, the typed words stay, and Reload lets the person save again', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ReadAgainProvider keys={PAGE}>
        <Page>{() => <AppExternalFormTracker requirement={req} form={form} questions={def.questions} answers={{}} onSave={async () => void (await api.put('/form'))} />}</Page>
      </ReadAgainProvider>,
    );
    await user.click(await screen.findByRole('radio', { name: 'Completed' }));
    await user.type(screen.getByLabelText(/Request number/), 'MINE');
    undo = loseNextWrite(false);
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    expect(await screen.findByText('We could not tell whether it was saved.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save status' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    expect(server.writes).toBe(0);
    expect(screen.getByLabelText(/Request number/)).toHaveValue('MINE');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was saved.')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    await waitFor(() => expect(server.writes).toBe(1));
  });
});

describe('AppDoorQuestions, in a page that is in doubt', () => {
  const requirement = requirementView({ requirementId: 'data.intake', kind: 'questions', label: 'Data intake', viewId: 'doorv', actions: { saveAnswers: allowed } });
  const saved = { savedQuestionIds: ['dq.a'], answerRevs: { 'dq.a': 1 }, answersVersion: 2, requirement };

  it('holds the typed answer (kept, not sent), blocks Use, and after Reload saves the answer by itself and lets Use go', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async () => {
      await api.patch('/answers', {});
      return saved;
    });
    const onDecide = vi.fn().mockResolvedValue({ answerRevs: { 'dq.b': 1 } });
    const ai = {
      suggestions: [{ id: 's1', requirementId: 'data.intake', questionId: 'dq.b', value: 'A year', quote: 'q', status: 'pending' as const }],
      task: { state: 'notStarted' as const },
      onRequest: vi.fn(),
      onDecide,
    };
    renderWithProviders(
      <ReadAgainProvider keys={PAGE}>
        <Page>
          {() => (
            <AppDoorQuestions
              requirement={requirement}
              definition={def}
              viewId="doorv"
              answers={{}}
              answerRevs={{}}
              audience="staff"
              onSave={onSave}
              onReload={vi.fn().mockResolvedValue(undefined)}
              ai={ai}
            />
          )}
        </Page>
      </ReadAgainProvider>,
    );
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'important text');
    undo = loseNextWrite(false);
    await user.tab();
    expect(await screen.findByText('We could not tell whether it was saved.')).toBeInTheDocument();
    // Use sends nothing; the typed text is still in its box.
    await user.click(screen.getByRole('button', { name: /^Use suggestion/ }));
    expect(onDecide).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: /Which tables are needed/ })).toHaveValue('important text');
    expect(server.writes).toBe(0);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    // The answer held back is saved by itself once the page was read again.
    await waitFor(() => expect(server.writes).toBe(1));
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was saved.')).toBeNull());
    await user.click(screen.getByRole('button', { name: /^Use suggestion/ }));
    await waitFor(() => expect(onDecide).toHaveBeenCalledTimes(1));
  });
});
