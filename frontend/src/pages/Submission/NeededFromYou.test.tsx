import type { SubmitterDoorRequirement } from '@intake/shared/api/types';
import type { Definition } from '@intake/shared/definitions/types';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { FakeDoorsApi, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { workspaceDefinition } from '../../test/fakeWorkspaceApi.ts';
import { COMPLETE_ROUND1, FakeSubmissionApi, submitterDefinition } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const allowed = { allowed: true, reasons: [] };
let fake: FakeSubmissionApi;
let doors: FakeDoorsApi | undefined;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
  fake.add({
    id: 'a1',
    stage: 'domainReview',
    reference: 'INN-2026-0003',
    answers: COMPLETE_ROUND1,
  });
});
afterEach(() => {
  doors?.uninstall();
  fake.uninstall();
  doors = undefined;
});

/** The submitter is sent the door view they answer (one question per page) and its questions. */
function withSubmitterDoorView(): FakeDoorsApi {
  const staff: Definition = withDoorView(workspaceDefinition(), 'paged');
  const sub = submitterDefinition();
  const view = staff.views.find((v) => v.id === 'doorv');
  const questions = staff.questions.filter((q) => q.scope === 'door');
  if (!view) throw new Error('no view');
  const d = new FakeDoorsApi([], 'submitter');
  d.submitterDefinition = {
    ...sub,
    sections: [...sub.sections, ...staff.sections.filter((s) => s.id === 'door.data')],
    questions: [...sub.questions, ...questions],
    views: [...sub.views, view],
  };
  return d;
}

const CONTACT = { name: 'Example Intake Desk', email: 'door-contact@example.org' };
const submitterSettings = { responsible: ['submitter' as const], submitterSees: 'status' as const };

/** The submitter's own outside form and produced document, as the server now projects them (no source, no open questions). */
const outsideForm: SubmitterDoorRequirement = {
  id: 'sec.irq',
  kind: 'externalForm',
  domain: 'security',
  label: 'Risk form',
  purpose: 'The security office needs it.',
  status: 'active',
  settings: submitterSettings,
  contact: CONTACT,
  system: 'Example Portal',
  formOwner: 'Example Office',
  ownerContact: CONTACT,
  helpContact: CONTACT,
  formUrl: 'https://example.org/form',
  referenceLabel: 'Request number',
  statusOptions: [{ id: 'sent', label: 'Sent' }, { id: 'done', label: 'Done' }],
  completeStatusIds: ['done'],
  carryOver: [],
};
const producedDoc: SubmitterDoorRequirement = {
  id: 'gov.case',
  kind: 'producedDocument',
  domain: 'governance',
  label: 'Business case',
  purpose: 'The committee reads it.',
  status: 'active',
  settings: submitterSettings,
  contact: CONTACT,
  template: { titlePattern: 'Business case for {title}', sections: [{ id: 'sum', heading: 'Summary', sources: [{ answer: 'basics.title' }] }] },
};

describe('SubmissionDetail: the submitter works on their own outside form and document', () => {
  it('tracks their own outside form when they are responsible', async () => {
    const user = userEvent.setup();
    doors = new FakeDoorsApi([], 'submitter');
    doors.submitterDefinition = { ...submitterDefinition(), doorRequirements: [outsideForm] };
    doors.overview.requirements = [requirementView({ requirementId: 'sec.irq', kind: 'externalForm', label: 'Risk form', actions: { updateExternalForm: allowed } })];
    doors.install();
    renderApp('/submissions/a1');
    const card = await screen.findByRole('group', { name: 'Needed from you' });
    expect(within(card).queryByText('Your analyst works on this with you.')).toBeNull();
    expect(await within(card).findByText('Example Portal, owned by Example Office')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Example Intake Desk' })).toHaveAttribute('href', 'mailto:door-contact@example.org');
    await user.click(within(card).getByRole('radio', { name: 'Sent' }));
    await user.type(within(card).getByRole('textbox', { name: /Request number/ }), 'R-1');
    await user.click(within(card).getByRole('button', { name: 'Save status' }));
    await waitFor(() => expect(doors?.writes()[0]).toMatchObject({ method: 'PUT', body: { statusId: 'sent', reference: 'R-1' } }));
  });

  it('issues their own produced document when they are responsible', async () => {
    doors = new FakeDoorsApi([], 'submitter');
    doors.submitterDefinition = { ...submitterDefinition(), doorRequirements: [producedDoc] };
    doors.overview.requirements = [requirementView({ requirementId: 'gov.case', kind: 'producedDocument', label: 'Business case', actions: { issue: allowed } })];
    doors.install();
    renderApp('/submissions/a1');
    const card = await screen.findByRole('group', { name: 'Needed from you' });
    expect(await within(card).findByText('Preview: this is what would be issued now')).toBeInTheDocument();
    expect(within(card).queryByText('Your analyst works on this with you.')).toBeNull();
  });

  it('with no requirement details (not responsible, nothing to read) the card keeps saying the analyst works on it', async () => {
    doors = new FakeDoorsApi([], 'submitter');
    doors.overview.requirements = [requirementView({ requirementId: 'sec.irq', kind: 'externalForm', label: 'Risk form', actions: {} })];
    doors.install();
    renderApp('/submissions/a1');
    const card = await screen.findByRole('group', { name: 'Needed from you' });
    expect(await within(card).findByText('Your analyst works on this with you.')).toBeInTheDocument();
    expect(within(card).queryByText(/owned by/)).toBeNull();
  });
});

describe('SubmissionDetail: Needed from you', () => {
  it('has no card when no IT domain needs or shows anything', async () => {
    doors = new FakeDoorsApi([], 'submitter');
    doors.install();
    renderApp('/submissions/a1');
    await screen.findByRole('heading', {
      level: 1,
      name: 'Bedside discharge checklist',
    });
    await waitFor(() => expect(doors?.calls.some((c) => c.path.endsWith('/doors'))).toBe(true));
    expect(screen.queryByRole('group', { name: 'Needed from you' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'What the IT domains are doing' })).toBeNull();
  });

  it('has no card when the request page cannot read the overview at all', async () => {
    renderApp('/submissions/a1');
    await screen.findByRole('heading', {
      level: 1,
      name: 'Bedside discharge checklist',
    });
    expect(screen.queryByRole('group', { name: /Needed from you/ })).toBeNull();
  });

  it('shows what is needed, by which requirement and why, and asks one question per page', async () => {
    const user = userEvent.setup();
    doors = withSubmitterDoorView();
    doors.overview.requirements = [
      requirementView({
        requirementId: 'data.intake',
        kind: 'questions',
        label: 'Data intake questions',
        purpose: 'Tells the Data team what you need.',
        viewId: 'doorv',
        actions: { saveAnswers: allowed },
      }),
    ];
    doors.install();
    renderApp('/submissions/a1');
    const card = await screen.findByRole('group', { name: 'Needed from you' });
    expect(within(card).getByText('Data intake questions')).toBeInTheDocument();
    expect(within(card).getByText('Tells the Data team what you need.')).toBeInTheDocument();
    expect(within(card).getByText('Not started')).toBeInTheDocument();
    expect(
      await within(card).findByRole('textbox', {
        name: /Which tables are needed/,
      }),
    ).toBeInTheDocument();
    expect(
      within(card).queryByRole('textbox', {
        name: /How long is access needed/,
      }),
    ).toBeNull();
    expect(within(card).queryByRole('button', { name: /Waive/ })).toBeNull();
    await user.type(within(card).getByRole('textbox', { name: /Which tables are needed/ }), 'Admissions');
    await user.tab();
    await waitFor(() =>
      expect(doors?.writes()[0]).toMatchObject({
        method: 'PATCH',
        body: { answers: { 'dq.a': 'Admissions' } },
      }),
    );
    expect(await axe(card, noContrast)).toHaveNoViolations();
  });

  it('lists only the state of what the setting lets the submitter read', async () => {
    doors = new FakeDoorsApi([], 'submitter');
    doors.overview.submitterItems = [
      {
        requirementId: 'sec.irq',
        domain: 'security',
        label: 'Security questionnaire',
        state: 'inProgress',
        reason: '',
      },
    ];
    doors.install();
    renderApp('/submissions/a1');
    // Work the person only watches is a row of the one IT domains list, not a second card.
    const list = (await screen.findByRole('heading', { name: 'IT domains working on this' })).closest('section')!;
    expect(await within(list).findByText('Security questionnaire')).toBeInTheDocument();
    expect(within(list).getByText('In progress')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Needed from you' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'What the IT domains are doing' })).toBeNull();
  });

  it('names the door history events in plain words', async () => {
    const user = userEvent.setup();
    fake.add({
      id: 'a2',
      stage: 'domainReview',
      reference: 'INN-2026-0004',
      answers: COMPLETE_ROUND1,
      history: [
        {
          id: 'h1',
          at: '2026-01-02T10:00:00.000Z',
          actor: 'Bea Lin',
          action: 'door.waived',
          label: 'door.waived',
          reason: 'Not needed',
        },
      ],
    });
    renderApp('/submissions/a2');
    await user.click(await screen.findByText(/^History \(/));
    expect(await screen.findByText('Requirement waived')).toBeInTheDocument();
  });
});
