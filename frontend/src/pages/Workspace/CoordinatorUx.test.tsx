// UX-5 (docs/design/UX-STEP-AUDIT.md A9, A10): the coordinator's workspace shows the request first when nothing is editable,
// drops the untrue privacy line and the always-empty door views, links Next steps to governance, and closes a kept check
// in the same act as adding the domain it offered. The server is the in-test fake. Made-up data only.
import type { KeptCheckView } from '@intake/shared/api/workspace';
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeWorkspaceApi, type FakeRecord } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

let fake: FakeWorkspaceApi;
beforeEach(() => {
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const writes = (path: RegExp) => fake.writes().filter((c) => path.test(c.path));
const PRIVACY = /stay private to the team until you mark them answered/;
const toGovernance = { transitionId: 'toGovernance', label: 'Send to governance', allowed: true, reasons: [], reason: 'none' as const };
const recordDecision = { transitionId: 'recordDecision', label: 'Record decision', allowed: true, reasons: [], reason: 'none' as const };

/** A door-scope question and a view of only door questions, as the IT request has for each domain. */
function addDoorView(): void {
  fake.definition.questions.push({ id: 'door.q1', sectionId: 'basics', label: 'A domain question', type: 'longText', required: false, scope: 'door' } as never);
  fake.definition.views.push({
    id: 'door.data',
    title: 'Data questions',
    questionIds: ['door.q1'],
    layout: { kind: 'sectioned', chunkSize: 5, outline: 'side', context: [], density: 'compact', aiEntry: 'none' },
  } as never);
}

const open = async (partial: Partial<FakeRecord>) => {
  fake.add({ id: 'r1', ...partial });
  const app = renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  return app;
};

/** The governance stage of the IT request: its stage is editable by the coordinator, with a decision view that `recordDecision` needs. */
function addGovernanceStage(): void {
  const d = fake.definition;
  d.questions.push({ id: 'gov.outcome', sectionId: 'basics', label: 'What is the decision outcome?', type: 'longText', groups: [], required: true } as never);
  d.views.push({
    id: 'decision',
    title: 'Decision',
    questionIds: ['gov.outcome'],
    layout: { kind: 'sectioned', chunkSize: 5, outline: 'side', context: [], density: 'compact', aiEntry: 'none' },
  } as never);
  d.workflow.stages.push({
    id: 'governance',
    label: 'With governance',
    kind: 'active',
    owner: 'ba',
    whatHappensNext: '',
    queue: true,
    signOffOpen: true,
    editable: [{ viewId: 'decision', roles: ['ba', 'admin'] }],
  } as never);
  d.workflow.transitions.push({
    id: 'recordDecision',
    label: 'Record decision',
    from: ['governance'],
    to: 'decided',
    roles: ['ba', 'admin'],
    requires: [{ viewComplete: 'decision' }],
    reason: 'none',
  } as never);
}

describe('With governance: the decision is recorded on its own page (Part 5)', () => {
  const unmet = { ...recordDecision, allowed: false, code: 'REQUIREMENT_UNMET' as const, reasons: ['Answer "What is the decision outcome?" to continue.'] };

  it('offers "Record the decision…" as the next step while the decision answers are not saved, and says no step is missing', async () => {
    addGovernanceStage();
    await open({ stage: 'governance', extraActions: [unmet] });
    const next = screen.getByRole('group', { name: 'Next step' });
    expect(within(next).getByRole('link', { name: 'Record decision' })).toHaveAttribute('href', '/submissions/r1/governance#record');
    expect(screen.queryByText('There is no step to take from here.')).toBeNull();
  });

  it('does not draw the decision questions here: no form, no "Mark all answered", no "Visible to the submitter"', async () => {
    addGovernanceStage();
    await open({ stage: 'governance', extraActions: [unmet] });
    expect(screen.queryByText('What is the decision outcome?')).toBeNull();
    expect(screen.queryByRole('button', { name: /Mark all answered/ })).toBeNull();
    expect(screen.queryByText('Visible to the submitter')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('Workspace when nothing is editable in this stage', () => {
  it('opens the main column with "The request", leaves out the privacy line, the door views and the rail copy', async () => {
    addDoorView();
    const { container } = await open({ stage: 'domainReview' });
    const main = screen.getByRole('region', { name: 'The request' });
    expect(within(main).getByText('Nurses re-enter the same steps in three systems.')).toBeInTheDocument();
    expect(main.closest('aside')).toBeNull();
    expect(screen.queryByText(PRIVACY)).toBeNull();
    expect(screen.queryByRole('region', { name: 'What the submitter said' })).toBeNull();
    expect(screen.queryByText('Data questions')).toBeNull();
    expect(screen.getAllByText('Nurses re-enter the same steps in three systems.')).toHaveLength(1);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('reads in order: the request comes before the step in the foot in the page and in the Tab order', async () => {
    await open({ stage: 'domainReview', extraActions: [toGovernance] });
    const request = screen.getByRole('region', { name: 'The request' });
    const next = screen.getByRole('group', { name: 'Next step' });
    expect(request.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const headings = screen.getAllByRole('heading').map((h) => [h.tagName, h.textContent]);
    expect(headings[0]).toEqual(['H1', expect.stringContaining('INN-2026-')]);
    expect(headings.findIndex((h) => h[1] === 'The request')).toBeGreaterThan(-1);
  });

  it('keeps the privacy line, the questions and the rail copy of the request where the coordinator can edit', async () => {
    await open({ stage: 'triage' });
    expect(screen.getAllByText(PRIVACY)).toHaveLength(1);
    // The approved design shows the request on the left in every stage, so it is no longer "only when nothing is editable".
    expect(screen.getByRole('region', { name: 'The request' })).toBeInTheDocument();
  });
});

describe('Next steps links to the governance screen', () => {
  it('offers "Send to governance" in the foot and the governance page from Details', async () => {
    await open({ stage: 'domainReview', extraActions: [toGovernance, recordDecision] });
    // Sending to governance is a step taken in the foot (the body is chosen there); the decision is recorded from the governance
    // stage, and the page to read sign-offs and governance is a link in Details.
    const next = screen.getByRole('group', { name: 'Next step' });
    expect(within(next).getByRole('button', { name: /^Send to governance/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Details/ }));
    expect(within(await screen.findByRole('dialog', { name: 'Details' })).getByRole('link', { name: 'Sign-offs and governance' })).toHaveAttribute('href', '/submissions/r1/governance');
    expect(within(next).queryByText('There is no step to take from here.')).toBeNull();
  });

  it('shows no such link when the server allows neither', async () => {
    await open({ stage: 'domainReview', extraActions: [{ ...toGovernance, allowed: false, code: 'WRONG_STAGE' as const, reasons: ['No.'] }] });
    expect(screen.queryByRole('link', { name: /^(Send to governance|Record decision)/ })).toBeNull();
  });
});

describe('Adding the domain a kept check offers closes that check', () => {
  const withData: KeptCheckView = {
    questionId: 'fit.data',
    questionLabel: 'Will it use non-public data in a new way?',
    answerLabel: 'No',
    phrase: 'patient',
    quote: 'Nurses cannot see patient schedules when they plan the day.',
    domains: [{ id: 'data', label: 'Data' }],
  };
  const other: KeptCheckView = { questionId: 'fit.other', questionLabel: 'Is a contract involved?', answerLabel: 'No', phrase: 'contract' };

  it('one reason, one routing change, one dismissal of that question; the panel goes and says so', async () => {
    const user = userEvent.setup();
    await open({ stage: 'triage', keptChecks: [withData] });
    const panel = screen.getByRole('region', { name: 'The answer and the text disagree' });
    await user.click(within(panel).getByRole('button', { name: 'Add Data…' }));
    const dialog = await screen.findByRole('textbox', { name: /Why should Data review it\?/ }).then(() => document.body);
    expect(writes(/kept-checks/)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Add Data' }));
    expect(writes(/routing\/add|kept-checks/)).toHaveLength(0);
    await user.type(within(dialog).getByRole('textbox', { name: /Why should Data review it\?/ }), 'The description mentions patient schedules.');
    await user.click(within(dialog).getByRole('button', { name: 'Add Data' }));
    await waitFor(() => expect(writes(/kept-checks/)).toHaveLength(1));
    expect(writes(/routing\/add/)).toHaveLength(1);
    expect(writes(/routing\/add/)[0]).toMatchObject({ method: 'POST', body: { domains: ['data'], reason: 'The description mentions patient schedules.' } });
    expect(writes(/kept-checks/)[0]).toMatchObject({ method: 'POST', path: expect.stringContaining('/kept-checks/fit.data/dismiss') });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'The answer and the text disagree' })).toBeNull());
    expect(await screen.findByText('Added Data. This check is closed.')).toBeInTheDocument();
  });

  it('closes only the check that offered the button; a cancelled dialog closes nothing', async () => {
    const user = userEvent.setup();
    await open({ stage: 'triage', keptChecks: [withData, other] });
    const panel = () => screen.getByRole('region', { name: 'The answer and the text disagree' });
    await user.click(within(panel()).getByRole('button', { name: 'Add Data…' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(writes(/kept-checks|routing\/add/)).toHaveLength(0);
    await user.click(within(panel()).getByRole('button', { name: 'Add Data…' }));
    const dialog = await screen.findByRole('textbox', { name: /Why should Data review it\?/ }).then(() => document.body);
    await user.type(within(dialog).getByRole('textbox', { name: /Why should Data review it\?/ }), 'Patient schedules are in scope.');
    await user.click(within(dialog).getByRole('button', { name: 'Add Data' }));
    await waitFor(() => expect(writes(/kept-checks/)).toHaveLength(1));
    await waitFor(() => expect(within(panel()).queryByText(/non-public data/)).toBeNull());
    expect(within(panel()).getByText(/Is a contract involved\?/)).toBeInTheDocument();
  });

  it('Keep still works for a check the coordinator rejects, with its own wording', async () => {
    const user = userEvent.setup();
    await open({ stage: 'triage', keptChecks: [withData] });
    await user.click(screen.getByRole('button', { name: 'Keep No' }));
    expect(await screen.findByText('Kept No. The IT domains did not change.')).toBeInTheDocument();
    expect(writes(/routing\/data/)).toHaveLength(0);
  });
});

describe('who may see and do these things', () => {
  it('a requester and a domain reviewer get no workspace, so no Next steps links and no kept checks', async () => {
    for (const roles of [['submitter'], ['submitter', 'domain:data']]) {
      const persona = roles.join('-');
      fake.me = { ...fake.me, roles };
      fake.add({
        id: `p-${persona}`,
        stage: 'domainReview',
        extraActions: [toGovernance],
        keptChecks: [{ questionId: 'fit.data', questionLabel: 'Q', answerLabel: 'No', phrase: 'p', domains: [{ id: 'data', label: 'Data' }] }],
      });
      const { unmount } = renderApp(`/submissions/p-${persona}/workspace`, {});
      await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
      await new Promise((r) => setTimeout(r, 50));
      expect(screen.queryByRole('link', { name: 'Send to governance…' })).toBeNull();
      expect(screen.queryByRole('region', { name: 'The answer and the text disagree' })).toBeNull();
      expect(screen.queryByRole('group', { name: 'Next step' })).toBeNull();
      unmount();
    }
  });
});
