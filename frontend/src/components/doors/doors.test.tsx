import type { DoorRequirementView } from '@intake/shared/api/doors';
import type { ExternalFormRequirement, ProducedDocumentRequirement } from '@intake/shared/definitions/doors';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { buildDocumentModel } from '@intake/shared/engine/doors/index';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { rulesFor } from '../../test/cssOf.ts';
import { requirementView, summaryOf, withDoorView } from '../../test/fakeDoorsApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { workspaceDefinition } from '../../test/fakeWorkspaceApi.ts';
import { AppContacts, AppDoorChecklist, AppDoorQuestions, AppExternalFormTracker, AppProducedDocument, AppWaiveDialog, STATE_WORDS } from './index.ts';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const def = withDoorView(workspaceDefinition(), 'sectioned');
const allowed = { allowed: true, reasons: [] };

const hecvat = requirementView({
  requirementId: 'sec.hecvat',
  kind: 'requiredDocument',
  label: 'HECVAT',
  state: 'notOpenYet',
  reason: 'Opens at In domain review',
});
const vendor = requirementView({
  requirementId: 'sec.vendor',
  kind: 'questions',
  label: 'Vendor questions',
  state: 'mayApply',
  reason: 'May be needed: Vendor involved not answered yet',
  viewId: 'doorv',
});

describe('AppDoorChecklist: every state in words', () => {
  const all = Object.keys(STATE_WORDS).map((state, i) =>
    requirementView({
      requirementId: `r${i}`,
      kind: 'externalForm',
      label: `Item ${i}`,
      state: state as DoorRequirementView['state'],
    }),
  );

  it('shows each state as text, with the server reasons, and no state by colour alone', async () => {
    const { container } = renderWithProviders(<AppDoorChecklist requirements={[hecvat, vendor, ...all]} requestName="INN-2026-0007" />);
    // "Not needed" requirements fold into one line (UX-2), so they have no badge of their own.
    for (const [state, w] of Object.entries(STATE_WORDS)) if (state !== 'notApplicable') expect(screen.getAllByText(w.label).length).toBeGreaterThan(0);
    expect(screen.getByText('Opens at In domain review')).toBeInTheDocument();
    expect(screen.getByText('May be needed: Vendor involved not answered yet')).toBeInTheDocument();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('names a required document as a document to attach, and draws its slot (the page supplies it) in the item, not behind a disclosure', () => {
    const open = { ...hecvat, state: 'notStarted' as const, reason: '' };
    const { container } = renderWithProviders(<AppDoorChecklist requirements={[open]} requestName="INN-2026-0007" renderWork={(r) => <p>{`Slot for ${r.label}`}</p>} />);
    expect(screen.getByText('Document to attach')).toBeInTheDocument();
    expect(screen.getByText('Slot for HECVAT')).toBeInTheDocument();
    expect(container.querySelector('details')).toBeNull();
    expect(screen.queryByText('Uploading files is not available yet')).toBeNull();
  });

  it('draws no slot for a required document that is not open yet, and says why in words', () => {
    renderWithProviders(<AppDoorChecklist requirements={[hecvat]} requestName="INN-2026-0007" renderWork={(r) => <p>{`Slot for ${r.label}`}</p>} />);
    expect(screen.getByText('Opens at In domain review')).toBeInTheDocument();
    expect(screen.queryByText('Slot for HECVAT')).toBeNull();
  });

  it('explains a blocked action with the reason the server gave', () => {
    const blocked = requirementView({
      requirementId: 'x',
      kind: 'questions',
      label: 'Data intake',
      state: 'notOpenYet',
      actions: {
        saveAnswers: {
          allowed: false,
          reasons: ['Opens at In domain review.'],
        },
      },
    });
    renderWithProviders(<AppDoorChecklist requirements={[blocked]} requestName="INN-2026-0007" blockedReasons={['Security sign-off needs: HECVAT attached.']} blockedSummary="top" />);
    expect(screen.getByText(/You cannot save these answers now\. Opens at In domain review\./)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Security sign-off needs: HECVAT attached.');
  });

  it('offers Waive only where the server allows it, naming the requirement', async () => {
    const user = userEvent.setup();
    const onWaive = vi.fn();
    const r = requirementView({
      requirementId: 'x',
      kind: 'externalForm',
      label: 'IRQ',
      actions: {
        waive: allowed,
        unwaive: { allowed: false, reasons: ['Not waived.'] },
      },
    });
    renderWithProviders(<AppDoorChecklist requirements={[r, hecvat]} requestName="INN-2026-0007" onWaive={onWaive} />);
    expect(screen.getAllByRole('button', { name: /Waive/ })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Waive IRQ' }));
    expect(onWaive).toHaveBeenCalledWith(r, 'waive');
  });

  it('lists a waiver with who, when and why', () => {
    const r = requirementView({
      requirementId: 'x',
      kind: 'externalForm',
      label: 'IRQ',
      state: 'waived',
      waiver: {
        reason: 'No vendor.',
        by: 'Bea Lin',
        at: '2026-01-02T10:00:00.000Z',
      },
    });
    renderWithProviders(<AppDoorChecklist requirements={[r]} requestName="INN-2026-0007" />);
    expect(screen.getByText(/Waived by Bea Lin.*“No vendor\.”/)).toBeInTheDocument();
  });
});

describe('AppDoorChecklist: says each thing once (UX-2, A4)', () => {
  const na = (id: string, label: string) => requirementView({ requirementId: id, kind: 'questions', label, state: 'notApplicable', reason: `Not needed: ${label} is not involved`, actions: { saveAnswers: { allowed: false, reasons: ["You don't have access to do this."] } } });
  const live = (id: string, label: string) => requirementView({ requirementId: id, kind: 'questions', label, state: 'notStarted' });

  it('folds requirements that do not apply into one disclosure with their reasons, and drops the "cannot save" text', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<AppDoorChecklist requirements={[live('a', 'Data questions'), na('b', 'Security questions'), na('c', 'Legal questions')]} />);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Data questions']);
    const fold = screen.getByText(/^Not needed for this request \(2\)/).closest('details')!;
    expect(fold).toHaveTextContent('Security questions, Legal questions');
    expect(fold).not.toHaveAttribute('open');
    await user.click(screen.getByText(/^Not needed for this request/));
    expect(within(fold).getByText(/Not needed: Security questions is not involved/)).toBeInTheDocument();
    expect(screen.queryByText(/You cannot save these answers now/)).toBeNull();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('keeps a not-needed requirement as a row where Waive is allowed', () => {
    const r = { ...na('b', 'Security questions'), actions: { waive: allowed } };
    renderWithProviders(<AppDoorChecklist requirements={[r]} />);
    expect(screen.getByRole('button', { name: 'Waive Security questions' })).toBeInTheDocument();
    expect(screen.queryByText(/^Not needed for this request/)).toBeNull();
  });

  it('has no "For <reference>" footer', () => {
    renderWithProviders(<AppDoorChecklist requirements={[live('a', 'Data questions')]} requestName="ITR-2026-0001" />);
    expect(screen.queryByText(/ITR-2026-0001/)).toBeNull();
  });

  it('leaves the blocked reason to the page by default, and shows it above the list when asked', () => {
    const reasons = ['Data sign-off needs: Data questions answered'];
    const { unmount } = renderWithProviders(<AppDoorChecklist requirements={[live('a', 'Data questions')]} blockedReasons={reasons} />);
    expect(screen.queryByText('Not ready yet')).toBeNull();
    expect(screen.queryByText(/Data sign-off needs/)).toBeNull();
    unmount();
    renderWithProviders(<AppDoorChecklist requirements={[live('a', 'Data questions')]} blockedReasons={reasons} blockedSummary="top" />);
    expect(screen.getByText('Not ready yet')).toBeInTheDocument();
  });

  it('keeps "Work on" open after the requirement turns complete', () => {
    const work = () => <p>questions</p>;
    const { container, rerender } = render(<AppDoorChecklist requirements={[live('a', 'Data questions')]} renderWork={work} />);
    expect(container.querySelector('details')!.open).toBe(true);
    rerender(<AppDoorChecklist requirements={[{ ...live('a', 'Data questions'), state: 'complete' }]} renderWork={work} />);
    expect(container.querySelector('details')!.open).toBe(true);
  });
});

describe('AppDoorChecklist: where "Work on" starts', () => {
  const work = () => <p>questions</p>;
  const live = (id: string, label: string) => requirementView({ requirementId: id, kind: 'questions', label, state: 'notStarted' });
  it('a page can say it starts open for a complete requirement, and closed for one still in progress', () => {
    const done = { ...live('a', 'Data questions'), state: 'complete' as const };
    const open = render(<AppDoorChecklist requirements={[done]} renderWork={work} workStartsOpen />);
    expect(open.container.querySelector('details')!.open).toBe(true);
    open.unmount();
    const closed = render(<AppDoorChecklist requirements={[live('a', 'Data questions')]} renderWork={work} workStartsOpen={false} />);
    expect(closed.container.querySelector('details')!.open).toBe(false);
  });
});

describe('AppWaiveDialog', () => {
  it('names the requirement and the request, requires a reason, then confirms with it', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<AppWaiveDialog mode="waive" requirementLabel="HECVAT" requestName="INN-2026-0007" onCancel={() => undefined} onConfirm={onConfirm} />);
    const dialog = await screen.findByRole('alertdialog');
    const button = within(dialog).getByRole('button', {
      name: 'Waive HECVAT for INN-2026-0007',
    });
    await user.click(button);
    expect(await within(dialog).findByText('A reason is required.')).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole('textbox'), 'No vendor is involved.');
    await user.click(button);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('No vendor is involved.'));
    expect(await axe(dialog, noContrast)).toHaveNoViolations();
  });
});

describe('AppContacts', () => {
  it('shows a mailto link, or says the contact is not set', async () => {
    const { container } = render(
      <>
        <AppContacts label="Form owner" contacts={[{ name: 'Door contact', email: 'door-contact@example.org' }]} />
        <AppContacts label="Help" contacts={[null]} />
      </>,
    );
    expect(screen.getByRole('link', { name: 'Door contact' })).toHaveAttribute('href', 'mailto:door-contact@example.org');
    expect(screen.getByText('Help: Contact not set yet')).toBeInTheDocument();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('AppExternalFormTracker', () => {
  const form = (extra: Partial<ExternalFormRequirement> = {}): ExternalFormRequirement => ({
    id: 'sec.irq',
    domain: 'security',
    label: 'IRQ',
    purpose: 'Security reviews the system.',
    status: 'active',
    contact: null,
    source: 'test',
    kind: 'externalForm',
    settings: {
      responsible: ['ba'],
      openIn: ['triage'],
      blocks: null,
      appliesWhen: 'always',
      submitterSees: 'status',
    },
    system: 'ServiceNow (IT Portal)',
    formOwner: 'Information Security Office',
    ownerContact: null,
    helpContact: null,
    formUrl: null,
    referenceLabel: 'Request number',
    statusOptions: [
      { id: 'notStarted', label: 'Not started' },
      { id: 'completed', label: 'Completed' },
    ],
    completeStatusIds: ['completed'],
    carryOver: [
      {
        externalLabel: 'Information system',
        from: ['basics.title'],
        note: 'Pick the option yourself',
      },
      {
        externalLabel: 'Information system description',
        from: ['strat.problem'],
      },
      { externalLabel: 'Is this a cloud service?', from: ['risk.ai'] },
    ],
    ...extra,
  });
  const answers: Record<string, AnswerValue> = {
    'basics.title': 'Bedside checklist',
    'strat.problem': 'Nurses re-enter steps.',
  };
  const req = requirementView({
    requirementId: 'sec.irq',
    kind: 'externalForm',
    label: 'IRQ',
    actions: { updateExternalForm: allowed },
  });
  const renderIt = (f: ExternalFormRequirement, onSave = vi.fn().mockResolvedValue(undefined), r = req) =>
    renderWithProviders(<AppExternalFormTracker requirement={r} form={f} questions={def.questions} answers={answers} onSave={onSave} />);

  it('opens the form only from an https link, in a new tab with noopener noreferrer', async () => {
    const { container } = renderIt(form({ formUrl: 'https://portal.example.org/irq' }));
    const link = screen.getByRole('link', {
      name: /Open the ServiceNow \(IT Portal\) form \(opens in a new tab\)/,
    });
    expect(link).toHaveAttribute('href', 'https://portal.example.org/irq');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('says "Form link not set yet" with the owner contact, or "Contact not set yet"', () => {
    const withContact = renderIt(
      form({
        formUrl: 'http://portal.example.org/irq',
        ownerContact: {
          name: 'Door contact',
          email: 'door-contact@example.org',
        },
      }),
    );
    expect(screen.getByText('Form link not set yet')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open the/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Door contact' })).toHaveAttribute('href', 'mailto:door-contact@example.org');
    withContact.unmount();
    renderIt(form());
    expect(screen.getByText('Form link not set yet')).toBeInTheDocument();
    expect(screen.getByText('Form owner: Contact not set yet')).toBeInTheDocument();
  });

  it('copies each value, and all of them, as the formatted answers', async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText');
    renderIt(form());
    expect(screen.getByText('Not answered in this request')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Copy: Is this a cloud service/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Copy: Information system' }));
    expect(write).toHaveBeenLastCalledWith('Bedside checklist');
    expect(await screen.findByText('Copied: Information system')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Copy all' }));
    expect(write).toHaveBeenLastCalledWith('Information system: Bedside checklist\nInformation system description: Nurses re-enter steps.');
  });

  it('records the status from the closed list, and refuses a link that is not https', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderIt(form(), onSave);
    await user.click(screen.getByRole('radio', { name: 'Completed' }));
    await user.type(screen.getByLabelText(/Link to your request/), 'http://x.example.org');
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    expect(await screen.findByText('The link must start with https://')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    await user.clear(screen.getByLabelText(/Link to your request/));
    await user.type(screen.getByLabelText(/Request number/), 'RITM0001');
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        {
          statusId: 'completed',
          reference: 'RITM0001',
        },
        req.version,
      ),
    );
  });

  it("says why it cannot be changed, in the server's words, and disables saving", () => {
    renderIt(
      form(),
      undefined,
      requirementView({
        requirementId: 'sec.irq',
        kind: 'externalForm',
        label: 'IRQ',
        actions: {
          updateExternalForm: {
            allowed: false,
            reasons: ['Opens at In domain review.'],
          },
        },
      }),
    );
    expect(screen.getByText('Opens at In domain review.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save status' })).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('AppProducedDocument', () => {
  const template: ProducedDocumentRequirement['template'] = {
    titlePattern: 'Lean case for {title}',
    sections: [
      {
        id: 'scope',
        heading: 'In scope',
        guidance: 'Say what is included.',
        sources: [{ answer: 'dq.a' }],
      },
      { id: 'time', heading: 'Duration', sources: [{ answer: 'dq.b' }] },
    ],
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
  const view = (state: DoorRequirementView['state']) =>
    requirementView({
      requirementId: 'doc',
      kind: 'producedDocument',
      label: 'Lean Business Case',
      state,
      version: 1,
      actions: { issue: allowed },
      latestSnapshot: summary,
    });

  const renderDoc = (state: DoorRequirementView['state'], onIssue = vi.fn().mockResolvedValue(undefined), more: Partial<Parameters<typeof AppProducedDocument>[0]> = {}) =>
    renderWithProviders(
      <AppProducedDocument
        requirement={view(state)}
        template={template}
        questions={def.questions}
        answers={answers}
        extras={extras}
        versions={[summary]}
        shown={issued}
        onShowVersion={() => undefined}
        onIssue={onIssue}
        {...more}
      />,
    );

  it('previews exactly what was issued for the same answers', async () => {
    const { container } = renderDoc('complete');
    const preview = screen.getByRole('article', {
      name: 'Preview of the document',
    });
    const version = screen.getByRole('article', { name: 'Issued version 2' });
    expect(preview.textContent).toBe(version.textContent);
    expect(within(preview).getByText('Lean case for Bedside checklist')).toBeInTheDocument();
    expect(within(preview).getByText('Admissions tables.')).toBeInTheDocument();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('warns that the answers changed since the version was issued', () => {
    renderDoc('outOfDate');
    expect(screen.getByText('Answers changed since version 2 was issued')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Issue again as version 3' })).toBeInTheDocument();
  });

  it('does not warn when the answers match the issued version', () => {
    renderDoc('complete');
    expect(screen.queryByText(/Answers changed since/)).toBeNull();
  });

  it('lists the empty sections with a way to the question, and the confirm names them', async () => {
    const user = userEvent.setup();
    const onIssue = vi.fn().mockResolvedValue(undefined);
    const go = vi.fn();
    renderDoc('complete', onIssue, { onGoToQuestion: go });
    expect(screen.getByText('Not answered yet (1)')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', {
        name: 'Answer: How long is access needed?',
      }),
    );
    expect(go).toHaveBeenCalledWith('dq.b');
    await user.click(screen.getByRole('button', { name: 'Issue version 3' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/These sections will say “Not answered yet”: Duration\./)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Issue version 3' }));
    await waitFor(() => expect(onIssue).toHaveBeenCalledWith(2));
  });

  it('keeps Issue off and says why when the server does not allow it', () => {
    renderWithProviders(
      <AppProducedDocument
        requirement={requirementView({
          requirementId: 'doc',
          kind: 'producedDocument',
          label: 'Lean',
          actions: {
            issue: { allowed: false, reasons: ['Opens at In domain review.'] },
          },
        })}
        template={template}
        questions={def.questions}
        answers={answers}
        extras={extras}
        versions={[]}
        onShowVersion={() => undefined}
        onIssue={vi.fn()}
      />,
    );
    expect(screen.getByText('Opens at In domain review.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Issue version 1' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Nothing has been issued yet.')).toBeInTheDocument();
  });
});

describe('AppDoorQuestions', () => {
  const req = requirementView({
    requirementId: 'data.intake',
    kind: 'questions',
    label: 'Data intake',
    viewId: 'doorv',
    actions: { saveAnswers: allowed },
  });
  const conflict = (currentAnswers: Record<string, unknown>) =>
    new AxiosError(
      'conflict',
      '409',
      undefined,
      {},
      {
        data: {
          error: {
            code: 'CONFLICT',
            message: 'Someone else changed it.',
            currentAnswers,
          },
        },
        status: 409,
        statusText: '',
        headers: {},
        config: {} as never,
      },
    );
  const props = (extra: Partial<Parameters<typeof AppDoorQuestions>[0]> = {}): Parameters<typeof AppDoorQuestions>[0] => ({
    requirement: req,
    definition: def,
    viewId: 'doorv',
    answers: { 'strat.problem': 'Nurses re-enter steps.' },
    answerRevs: {},
    audience: 'staff',
    onSave: vi.fn().mockResolvedValue({
      savedQuestionIds: ['dq.a'],
      answerRevs: { 'dq.a': 1 },
      answersVersion: 2,
      requirement: req,
    }),
    onReload: vi.fn().mockResolvedValue({ answerRevs: { 'dq.a': 2 } }),
    ...extra,
  });

  it("saves one question on leaving it, with the revision it saw, and never layers the owner's", async () => {
    const user = userEvent.setup();
    const p = props({ answerRevs: { 'dq.a': 3 } });
    const { container } = renderWithProviders(<AppDoorQuestions {...p} />);
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'Admissions');
    await user.tab();
    await waitFor(() =>
      expect(p.onSave).toHaveBeenCalledWith({
        answers: { 'dq.a': 'Admissions' },
        baseRevs: { 'dq.a': 3 },
      }),
    );
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('a staff-only requirement keeps "Mark answered" and says answers are private until then; marking sends commit', async () => {
    const user = userEvent.setup();
    const p = props({ answers: { 'strat.problem': 'x', 'dq.a': 'Admissions' } });
    renderWithProviders(<AppDoorQuestions {...p} />);
    expect(screen.getByText('Your answers are private to the team until you mark them answered.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mark answered' }));
    await waitFor(() => expect(p.onSave).toHaveBeenCalledWith({ answers: { 'dq.a': 'Admissions' }, baseRevs: { 'dq.a': 0 }, commit: true }));
  });

  it('where the owner can never read the answers (answersFinalOnSave) there is no "Mark answered": a save is final and the line says so', async () => {
    const user = userEvent.setup();
    const final = { ...req, answersFinalOnSave: true as const };
    const p = props({ requirement: final, answerRevs: { 'dq.a': 1 } });
    renderWithProviders(<AppDoorQuestions {...p} />);
    expect(screen.queryByRole('button', { name: 'Mark answered' })).toBeNull();
    expect(screen.queryByText(/private to the team/)).toBeNull();
    expect(screen.getByText('Saved as you go. Only staff can read these answers.')).toBeInTheDocument();
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'Admissions');
    await user.tab();
    await waitFor(() => expect(p.onSave).toHaveBeenCalledWith({ answers: { 'dq.a': 'Admissions' }, baseRevs: { 'dq.a': 1 } }));
  });

  it('shows no AI draft button and no reason when the server leaves aiDraft out, even with AI props', () => {
    renderWithProviders(
      <AppDoorQuestions {...props({ requirement: { ...req, actions: { saveAnswers: allowed } }, ai: { suggestions: [], task: { state: 'notStarted' }, onRequest: vi.fn(), onDecide: vi.fn() } })} />,
    );
    expect(screen.queryByRole('button', { name: 'Draft answers with AI' })).toBeNull();
    expect(screen.queryByText(/AI drafting is not set up/)).toBeNull();
  });

  it('a shared requirement shows no draft or commit affordance to staff, and never sends commit; saving is shared at once', async () => {
    const user = userEvent.setup();
    const shared = { ...req, sharedQuestionIds: ['dq.a', 'dq.b'] };
    const p = props({ requirement: shared, answerRevs: { 'dq.a': 2 } });
    renderWithProviders(<AppDoorQuestions {...p} />);
    expect(screen.queryByRole('button', { name: 'Mark answered' })).toBeNull();
    expect(screen.queryByText(/private to the team/)).toBeNull();
    expect(screen.getByText('Answers on this requirement are shared with the person who made the request as soon as they are saved.')).toBeInTheDocument();
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'Admissions');
    await user.tab();
    await waitFor(() => expect(p.onSave).toHaveBeenCalledWith({ answers: { 'dq.a': 'Admissions' }, baseRevs: { 'dq.a': 2 } }));
  });

  it('a shared question inside an otherwise staff-only requirement is never marked answered or sent with commit; the others still are', async () => {
    const user = userEvent.setup();
    const p = props({ requirement: { ...req, sharedQuestionIds: ['dq.a'] }, answers: { 'strat.problem': 'x', 'dq.a': 'Shared text', 'dq.b': 'Layered text' } });
    renderWithProviders(<AppDoorQuestions {...p} />);
    await user.click(screen.getByRole('button', { name: 'Mark answered' }));
    await waitFor(() => expect(p.onSave).toHaveBeenCalledWith({ answers: { 'dq.b': 'Layered text' }, baseRevs: { 'dq.b': 0 }, commit: true }));
  });

  it('the submitter sees no draft or commit affordance on a shared or an own requirement', () => {
    renderWithProviders(<AppDoorQuestions {...props({ requirement: { ...req, sharedQuestionIds: ['dq.a', 'dq.b'] }, audience: 'submitter' })} />);
    expect(screen.queryByRole('button', { name: 'Mark answered' })).toBeNull();
    expect(screen.queryByText(/private to the team|shared with the person/)).toBeNull();
  });

  it('the conflict dialog works on a shared requirement as well', async () => {
    const user = userEvent.setup();
    const p = props({ requirement: { ...req, sharedQuestionIds: ['dq.a', 'dq.b'] }, onSave: vi.fn().mockRejectedValue(conflict({ 'dq.a': 'Their tables' })) });
    renderWithProviders(<AppDoorQuestions {...p} />);
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'Mine');
    await user.tab();
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Their tables')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Keep theirs' }));
    expect(await screen.findByRole('textbox', { name: /Which tables are needed/ })).toHaveValue('Their tables');
  });

  it('opens the conflict dialog on a revision conflict and keeps theirs', async () => {
    const user = userEvent.setup();
    const p = props({
      onSave: vi.fn().mockRejectedValue(conflict({ 'dq.a': 'Their tables' })),
    });
    renderWithProviders(<AppDoorQuestions {...p} />);
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'Mine');
    await user.tab();
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Someone else changed "Which tables are needed?"')).toBeInTheDocument();
    expect(within(dialog).getByText('Their tables')).toBeInTheDocument();
    expect(within(dialog).getByText('Mine')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Keep theirs' }));
    expect(await screen.findByRole('textbox', { name: /Which tables are needed/ })).toHaveValue('Their tables');
  });

  it('shows earlier answers read only with where they came from', () => {
    renderWithProviders(<AppDoorQuestions {...props()} />);
    const region = screen.getByRole('region', { name: 'From your request' });
    expect(within(region).getByText('Nurses re-enter steps.')).toBeInTheDocument();
    expect(within(region).getByText('Answered earlier, in "About the idea"')).toBeInTheDocument();
    expect(within(region).queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('textbox', { name: /What problem or unmet need/ })).toBeNull();
  });

  it('gives a submitter one question per page', async () => {
    const paged = withDoorView(workspaceDefinition(), 'paged');
    renderWithProviders(<AppDoorQuestions {...props({ definition: paged, audience: 'submitter' })} />);
    expect(await screen.findByRole('textbox', { name: /Which tables are needed/ })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /How long is access needed/ })).toBeNull();
  });

  it('shows an AI draft as a suggestion under an unanswered question only, and Use records the decision', async () => {
    const user = userEvent.setup();
    const onDecide = vi.fn().mockResolvedValue({
      answerRevs: { 'dq.a': 1 },
      answersVersion: 2,
      suggestion: {},
    });
    const suggestions = [
      {
        id: 's1',
        requirementId: 'data.intake',
        questionId: 'dq.a',
        value: 'Admissions tables',
        quote: 'admissions',
        status: 'pending' as const,
      },
      {
        id: 's2',
        requirementId: 'data.intake',
        questionId: 'dq.b',
        value: 'One year',
        quote: 'a year',
        status: 'pending' as const,
      },
    ];
    const reqAi = {
      ...req,
      actions: { saveAnswers: allowed, aiDraft: allowed },
    };
    renderWithProviders(
      <AppDoorQuestions
        {...props({
          requirement: reqAi,
          answers: { 'strat.problem': 'x', 'dq.b': 'Typed by hand' },
          ai: {
            suggestions,
            task: { state: 'done', count: 1 },
            onRequest: vi.fn(),
            onDecide,
          },
        })}
      />,
    );
    expect(screen.getAllByRole('group', { name: /AI suggestion for/ })).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: /How long is access needed/ })).toHaveValue('Typed by hand');
    await user.click(screen.getByRole('button', { name: /Use suggestion for Which tables/ }));
    await waitFor(() =>
      expect(onDecide).toHaveBeenCalledWith('s1', {
        decision: 'accept',
        baseRev: 0,
      }),
    );
    expect(await screen.findByRole('textbox', { name: /Which tables are needed/ })).toHaveValue('Admissions tables');
  });

  it("says why AI drafting is not available, in the server's words", () => {
    const reqAi = {
      ...req,
      actions: {
        saveAnswers: allowed,
        aiDraft: {
          allowed: false,
          reasons: ['AI drafting is not set up for this door.'],
        },
      },
    };
    renderWithProviders(
      <AppDoorQuestions
        {...props({
          requirement: reqAi,
          ai: {
            suggestions: [],
            task: { state: 'notStarted' },
            onRequest: vi.fn(),
            onDecide: vi.fn(),
          },
        })}
      />,
    );
    expect(screen.getByRole('button', { name: 'Draft answers with AI' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('AI drafting is not set up for this door.')).toBeInTheDocument();
  });
});

// T18b point 6 and 10: the quiet checklist of the review desk.
describe('AppDoorChecklist flat: a lone requirement is not seen at all, and its purpose can be left out', () => {
  const lone = requirementView({ requirementId: 'sec.q', kind: 'questions', label: 'Security questions', purpose: 'The one question Security needs.', state: 'notStarted', viewId: 'doorv' });
  const clipped = (el: Element | null): boolean => el !== null && (rulesFor(el).some((r) => /clip-path/.test(r.css)) || clipped(el.parentElement));

  it('puts its name, its state and its kind out of sight and out of the layout, and keeps them for a screen reader', () => {
    renderWithProviders(<AppDoorChecklist flat requirements={[lone]} renderWork={() => <p>work</p>} />);
    for (const text of ['Security questions', 'Not started', 'Questions']) expect(clipped(screen.getAllByText(text)[0]!)).toBe(true);
    const head = screen.getByRole('heading', { name: 'Security questions' }).parentElement!;
    // the row itself is the clipped box (it takes no room, so it leaves no gap)
    expect(rulesFor(head).some((r) => /clip-path/.test(r.css))).toBe(true);
  });

  it('leaves everything in sight when there is more than one requirement', () => {
    const second = requirementView({ requirementId: 'sec.irq', kind: 'questions', label: 'IRQ', state: 'complete', viewId: 'doorv' });
    renderWithProviders(<AppDoorChecklist flat requirements={[lone, second]} renderWork={() => <p>work</p>} />);
    expect(clipped(screen.getByText('Not started'))).toBe(false);
    expect(clipped(screen.getByRole('heading', { name: 'Security questions' }))).toBe(false);
  });

  it('drops the purpose of the requirements `hidePurpose` names, and only with `flat`', () => {
    const { unmount } = renderWithProviders(<AppDoorChecklist flat hidePurpose={(r) => r.requirementId === 'sec.q'} requirements={[lone]} renderWork={() => <p>work</p>} />);
    expect(screen.queryByText('The one question Security needs.')).toBeNull();
    unmount();
    renderWithProviders(<AppDoorChecklist hidePurpose={() => true} requirements={[lone]} renderWork={() => <p>work</p>} />);
    expect(screen.getByText('The one question Security needs.')).toBeInTheDocument();
  });
});
