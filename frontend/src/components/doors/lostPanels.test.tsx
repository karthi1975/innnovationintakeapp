/**
 * The three door panels that write (issue a document, save an external form, save answers) when the answer is lost and when it is refused. A lost
 * answer says it could not tell, keeps what was typed, and offers Reload, after which the person can go on. A refusal still says it was not done,
 * with the reason.
 */
import type { DoorRequirementView } from '@intake/shared/api/doors';
import type { ExternalFormRequirement, ProducedDocumentRequirement } from '@intake/shared/definitions/doors';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { buildDocumentModel } from '@intake/shared/engine/doors/index';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { requirementView, summaryOf, withDoorView } from '../../test/fakeDoorsApi.ts';
import { workspaceDefinition } from '../../test/fakeWorkspaceApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { ReadAgainProvider } from '../reviewer/ReadAgainProvider.tsx';
import { AppDoorQuestions, AppExternalFormTracker, AppProducedDocument } from './index.ts';

const def = withDoorView(workspaceDefinition(), 'sectioned');
const allowed = { allowed: true, reasons: [] };
const UNTRUE = /not saved|not issued|not done|Nothing was/i;
const lost = () => new AxiosError('Network Error', 'ERR_NETWORK');
const refused = (message: string) =>
  new AxiosError('x', '422', undefined, {}, { data: { error: { code: 'VALIDATION', message } }, status: 422, statusText: '', headers: {}, config: {} as never });
const describeRefusal = (e: unknown) => (e instanceof AxiosError ? (e.response?.data as { error: { message: string } }).error.message : 'x');

describe('AppProducedDocument, issuing', () => {
  const template: ProducedDocumentRequirement['template'] = {
    titlePattern: 'Lean case for {title}',
    sections: [{ id: 'scope', heading: 'In scope', sources: [{ answer: 'dq.a' }] }],
  };
  const answers: Record<string, AnswerValue> = { 'dq.a': 'Admissions tables.' };
  const extras = { title: 'Bedside checklist' };
  const model = buildDocumentModel({ questions: def.questions }, answers, extras, template);
  const issued = {
    requirementId: 'doc',
    seq: 2,
    issuedBy: 'Bea Lin',
    issuedAt: '2026-01-02T10:00:00.000Z',
    definitionVersion: 1,
    sourceHash: 'h',
    missingSectionIds: model.missingSectionIds,
    model,
  };
  const summary = summaryOf(issued);
  const view = requirementView({
    requirementId: 'doc',
    kind: 'producedDocument',
    label: 'Lean Business Case',
    state: 'complete',
    version: 1,
    actions: { issue: allowed },
    latestSnapshot: summary,
  });
  const run = async (onIssue: () => Promise<void>, describeError?: (e: unknown) => string) => {
    const user = userEvent.setup();
    renderWithProviders(
      <AppProducedDocument
        requirement={view}
        template={template}
        questions={def.questions}
        answers={answers}
        extras={extras}
        versions={[summary]}
        shown={issued}
        onShowVersion={() => undefined}
        onIssue={onIssue}
        describeError={describeError}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Issue version 3' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Issue version 3' }));
    return { user, dialog };
  };

  it('a lost answer says it could not tell whether it was issued, and Reload lets the person go on', async () => {
    const onIssue = vi.fn().mockRejectedValueOnce(lost()).mockResolvedValue(undefined);
    const { user } = await run(onIssue);
    expect(await screen.findByText('We could not tell whether it was issued.')).toBeInTheDocument();
    expect(screen.queryByText(UNTRUE)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was issued.')).toBeNull());
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Issue version 3' }));
    await waitFor(() => expect(onIssue).toHaveBeenCalledTimes(2));
  });

  it('a definite refusal still says it was not issued, with the reason', async () => {
    await run(vi.fn().mockRejectedValue(refused('A section is missing.')), describeRefusal);
    expect(await screen.findByText('It was not issued.')).toBeInTheDocument();
    expect(screen.getByText('A section is missing.')).toBeInTheDocument();
    expect(screen.queryByText('We could not tell whether it was issued.')).toBeNull();
  });
});

describe('AppExternalFormTracker, saving the status', () => {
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
  const run = async (onSave: () => Promise<void>, describeError?: (e: unknown) => string) => {
    const user = userEvent.setup();
    renderWithProviders(<AppExternalFormTracker requirement={req} form={form} questions={def.questions} answers={{}} onSave={onSave} describeError={describeError} />);
    await user.click(await screen.findByRole('radio', { name: 'Completed' }));
    await user.type(screen.getByLabelText(/Request number/), 'MINE');
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    return user;
  };

  it('a lost answer says it could not tell whether it was saved, keeps what was typed, and Reload lets the person save again', async () => {
    const onSave = vi.fn().mockRejectedValueOnce(lost()).mockResolvedValue(undefined);
    const user = await run(onSave);
    expect(await screen.findByText('We could not tell whether it was saved.')).toBeInTheDocument();
    expect(screen.queryByText(UNTRUE)).toBeNull();
    expect(screen.getByLabelText(/Request number/)).toHaveValue('MINE');
    expect(screen.getByRole('radio', { name: 'Completed' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was saved.')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
  });

  it('a definite refusal still says it was not saved, with the reason', async () => {
    await run(vi.fn().mockRejectedValue(refused('That reference is not valid.')), describeRefusal);
    expect(await screen.findByText('Not saved.')).toBeInTheDocument();
    expect(screen.getByText('That reference is not valid.')).toBeInTheDocument();
    expect(screen.queryByText('We could not tell whether it was saved.')).toBeNull();
  });
});

describe('AppDoorQuestions, saving an answer', () => {
  const requirement = requirementView({ requirementId: 'data.intake', kind: 'questions', label: 'Data intake', viewId: 'doorv', actions: { saveAnswers: allowed } });
  const saved = { savedQuestionIds: ['dq.a'], answerRevs: { 'dq.a': 1 }, answersVersion: 2, requirement };
  const A = () => screen.getByRole('textbox', { name: /Which tables are needed/ }) as HTMLTextAreaElement;
  const run = async (onSave: () => Promise<unknown>) => {
    const user = userEvent.setup();
    renderWithProviders(
      <ReadAgainProvider>
        <label>
          Notes elsewhere
          <input />
        </label>
        <AppDoorQuestions
          requirement={requirement}
          definition={def}
          viewId="doorv"
          answers={{}}
          answerRevs={{}}
          audience="staff"
          onSave={onSave as never}
          onReload={vi.fn().mockResolvedValue(undefined)}
        />
      </ReadAgainProvider>,
    );
    await user.type(screen.getByRole('textbox', { name: 'Notes elsewhere' }), 'my own notes');
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'important text');
    await user.tab();
    return user;
  };

  it('a lost answer says it could not tell, keeps the typed text, and Reload clears the doubt without touching text elsewhere', async () => {
    // The answer is lost once; after the Reload it is saved again by itself and goes through (a second loss would put the doubt back at once).
    const user = await run(vi.fn().mockRejectedValueOnce(lost()).mockResolvedValue(saved));
    expect(await screen.findByText('We could not tell whether it was saved.')).toBeInTheDocument();
    expect(screen.queryByText(/not saved/i)).toBeNull();
    expect(A().value).toBe('important text');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was saved.')).toBeNull());
    expect(A().value).toBe('important text');
    expect(screen.getByRole('textbox', { name: 'Notes elsewhere' })).toHaveValue('my own notes');
  });

  it('a definite refusal still says the answer was not saved, with the reason, and keeps the text', async () => {
    await run(vi.fn().mockRejectedValue(refused('That answer is too long.')));
    expect(await screen.findByText(/Your answer was not saved\. .*/)).toBeInTheDocument();
    expect(screen.queryByText(/We could not tell/)).toBeNull();
    expect(A().value).toBe('important text');
    void saved;
  });
});
