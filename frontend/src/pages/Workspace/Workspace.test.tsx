import type { Question } from '@intake/shared/definitions/types';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { ANA, FakeWorkspaceApi, type FakeRecord } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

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
const seed = (extra: Partial<FakeRecord> = {}): FakeRecord =>
  fake.add({
    id: 'r1',
    carried: [fake.carriedItem('risk.ai', true), fake.carriedItem('fit.phi', { value: true, describe: 'Dates and statuses only.' })],
    ...extra,
  });
const open = async (extra: Partial<FakeRecord> = {}, id = 'r1', timing: Parameters<typeof renderApp>[1] = {}) => {
  if (!fake.records.has(id)) seed(extra);
  const app = renderApp(`/submissions/${id}/workspace`, timing);
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  return app;
};
const valueBox = () => screen.findByRole('textbox', { name: /What value does it bring/ });
const writes = (path: RegExp) => fake.writes().filter((c) => path.test(c.path));

describe('Workspace: header, privacy and what the submitter said', () => {
  it('shows the reference, title, stage, assignee and who can see what, each once', async () => {
    seed({ assignee: ANA });
    await open();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('INN-2026-0001 Bedside discharge checklist');
    // The line under the title says it once: number, who sent it, stage, who has it.
    expect(screen.getByText(/INN-2026-0001 · Sam Ortiz/)).toBeInTheDocument();
    expect(screen.getByText('With a business analyst')).toBeInTheDocument();
    expect(screen.getByText('Assigned to Ana Shah')).toBeInTheDocument();
    // F2: a colleague can take it over, as on the live version.
    expect(screen.getByRole('button', { name: /^Assign to me/ })).toBeInTheDocument();
    expect(screen.getAllByText(/stay private to the team until you mark them answered/)).toHaveLength(1);
    expect(screen.getAllByText(/Do not enter patient details/)).toHaveLength(1);
  });

  it('the line under the title says the day the request was sent, not the day its draft was started', async () => {
    await open({ createdAt: '2025-03-01T18:00:00.000Z', sentAt: '2025-04-20T18:00:00.000Z' });
    expect(screen.getByText(/INN-2026-0001 · Sam Ortiz, April 20, 2025/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('March 1, 2025');
  });

  it('with no sent day from the server it says no day, not the day the draft was started', async () => {
    await open({ createdAt: '2025-03-01T18:00:00.000Z' });
    expect(screen.getByText(/INN-2026-0001 · Sam Ortiz ·/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('March 1');
  });

  it('F9: while the requester has the request, the line says whom it waits for, true for the coordinator (not "Waiting for you")', async () => {
    const stage = fake.definition.workflow.stages.find((x) => x.id === 'moreInfo')!;
    Object.assign(stage, { owner: 'submitter', label: 'Waiting for you' });
    await open({ stage: 'moreInfo' });
    expect(screen.getByText(/INN-2026-0001 · Sam Ortiz/)).toHaveTextContent('Waiting for Sam Ortiz');
    expect(screen.queryByText('Waiting for you')).toBeNull();
  });

  it("shows the submitter's round 1 answers read-only beside the work", async () => {
    await open();
    const panel = screen.getByRole('region', { name: 'The request' });
    expect(within(panel).getByText('Nurses re-enter the same steps in three systems.')).toBeInTheDocument();
    expect(within(panel).queryByRole('textbox')).toBeNull();
  });

  it('Assign to me in the header is one request and says who has it', async () => {
    const user = userEvent.setup();
    await open();
    // The line offers "Assign to me" while nobody has it; "Not assigned" is no longer said besides it.
    expect(screen.queryByText(/Not assigned/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Assign to me, INN-2026-0001' }));
    expect(await screen.findByText('Assigned to you')).toBeInTheDocument();
    expect(writes(/assignee/)).toHaveLength(1);
  });

  it('passes axe', async () => {
    const { container } = await open();
    await valueBox();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('Workspace: questions and sections appear and hide as the definition says (D-54)', () => {
  it('a follow-up appears under its parent with why, in a polite notice, and goes when the answer changes back; the section follows', async () => {
    const user = userEvent.setup();
    await open();
    const outline = screen.getByRole('navigation', { name: /sections/i });
    expect(within(outline).queryByText('AI governance')).toBeNull();
    expect(screen.queryByRole('textbox', { name: /explainability/i })).toBeNull();
    const ai = screen.getByRole('radiogroup', { name: /Does it rely on AI or automation/ });
    await user.click(within(ai).getByRole('radio', { name: 'Yes' }));
    expect(await screen.findByRole('textbox', { name: /explainability/i })).toBeInTheDocument();
    expect(screen.getByText('Shown because: AI is involved.')).toBeInTheDocument();
    expect(screen.getByText(/One more question was added: If AI is involved/)).toBeInTheDocument();
    expect(within(outline).getByText('AI governance')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /explainability/i }), 'Reviewed by hand.');
    await user.click(within(ai).getByRole('radio', { name: 'No' }));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: /explainability/i })).toBeNull());
    expect(screen.getByText(/is kept but will not be sent/)).toBeInTheDocument();
    expect(within(outline).queryByText('AI governance')).toBeNull();
  });

  it('is driven by the definition: a condition added to the definition in the test reveals a question nothing in the app knows about', async () => {
    const user = userEvent.setup();
    const extra: Question = { id: 'fit.hours', sectionId: 'fit', label: 'How many hours?', type: 'number', groups: [2] };
    const ward: Question = {
      id: 'fit.ward',
      sectionId: 'fit',
      label: 'Which ward will carry the extra load?',
      type: 'shortText',
      groups: [2],
      visibleWhen: { label: 'The effort is large', gt: [{ answer: 'fit.hours' }, 80] },
    };
    fake.definition.questions.push(extra, ward);
    fake.definition.views.find((v) => v.id === 'round2')!.questionIds.push('fit.hours', 'fit.ward');
    await open();
    expect(screen.queryByRole('textbox', { name: /Which ward/ })).toBeNull();
    await user.type(await screen.findByRole('spinbutton', { name: /How many hours/ }), '120');
    expect(await screen.findByRole('textbox', { name: /Which ward/ })).toBeInTheDocument();
    expect(screen.getByText('Shown because: The effort is large.')).toBeInTheDocument();
    await user.clear(screen.getByRole('spinbutton', { name: /How many hours/ }));
    await user.type(screen.getByRole('spinbutton', { name: /How many hours/ }), '10');
    await waitFor(() => expect(screen.queryByRole('textbox', { name: /Which ward/ })).toBeNull());
  });

  it('the outline lists each section with how many are answered', async () => {
    await open();
    const outline = screen.getByRole('navigation', { name: /sections/i });
    expect(within(outline).getByText('Fit and value')).toBeInTheDocument();
    expect(within(outline).getAllByText(/0 of \d+ answered/).length).toBeGreaterThan(0);
  });
});

describe('Workspace: carried-forward answers are proposals until confirmed (D-13)', () => {
  it('shows each proposal with where it came from, and it is not yet an answer', async () => {
    await open();
    const panel = screen.getByRole('region', { name: 'Carried forward from the submitter' });
    expect(within(panel).getByText('2 to confirm')).toBeInTheDocument();
    expect(within(panel).getAllByText(/From the submitter's answer to "Do you expect this idea to use artificial intelligence\?": Yes/)).toHaveLength(2);
    expect(within(panel).getByText('Proposed: Yes: Dates and statuses only.')).toBeInTheDocument();
    const ai = screen.getByRole('radiogroup', { name: /Does it rely on AI or automation/ });
    expect(within(ai).getByRole('radio', { name: 'Yes' })).not.toBeChecked();
    expect(writes(/carried/)).toHaveLength(0);
  });

  it('confirms one: one request, the answer is filled in, the rest stay proposals', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Confirm: Does it rely on AI or automation?' }));
    await waitFor(() => expect(within(screen.getByRole('radiogroup', { name: /Does it rely on AI/ })).getByRole('radio', { name: 'Yes' })).toBeChecked());
    const calls = writes(/carried\/confirm/);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.body).toMatchObject({ viewId: 'round2', questionIds: ['risk.ai'], expectedVersion: 3 });
    const panel = screen.getByRole('region', { name: 'Carried forward from the submitter' });
    expect(within(panel).getByText('1 to confirm')).toBeInTheDocument();
    expect(within(panel).getByText('Confirmed (1)')).toBeInTheDocument();
  });

  it('confirms all at once, after they were shown, in one request', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Confirm all 2' }));
    await waitFor(() => expect(screen.getByText('All confirmed')).toBeInTheDocument());
    const calls = writes(/carried\/confirm/);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.body).toMatchObject({ viewId: 'round2', questionIds: ['risk.ai', 'fit.phi'] });
    expect(screen.queryByRole('button', { name: /Confirm all/ })).toBeNull();
  });
});

describe('Workspace: an answer is private until it is marked answered (D-25, D-41)', () => {
  it('autosaves privately, says the submitter cannot see it yet, and Mark answered publishes it with commit', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(await valueBox(), 'Saves nurse time.');
    expect(await screen.findByText('Not yet visible to the submitter')).toBeInTheDocument();
    await waitFor(() => expect(fake.patches().length).toBeGreaterThan(0));
    expect(fake.patches().every((p) => (p.body as { commit?: boolean }).commit !== true)).toBe(true);
    expect(fake.records.get('r1')?.pending).toContain('fit.value');
    await user.click(screen.getByRole('button', { name: 'Mark answered: What value does it bring?' }));
    expect(await screen.findByText('Visible to the submitter')).toBeInTheDocument();
    const commit = fake.patches().at(-1);
    expect(commit?.body).toMatchObject({ viewId: 'round2', commit: true, answers: { 'fit.value': 'Saves nurse time.' } });
    expect(fake.records.get('r1')?.pending).not.toContain('fit.value');
  });

  it('Mark all answered publishes everything typed in one request', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(await valueBox(), 'Saves nurse time.');
    await user.click(await screen.findByRole('button', { name: 'Mark all answered' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark all answered' })).toBeNull());
    expect(fake.patches().filter((p) => (p.body as { commit?: boolean }).commit === true)).toHaveLength(1);
  });

  it('says so when the server did not publish an answer', async () => {
    const user = userEvent.setup();
    fake.refusePublish = true;
    await open();
    await user.type(await valueBox(), 'Saves nurse time.');
    await user.click(await screen.findByRole('button', { name: 'Mark answered: What value does it bring?' }));
    expect(await screen.findByText(/still not visible to the submitter/)).toBeInTheDocument();
    expect(screen.getByText('Not yet visible to the submitter')).toBeInTheDocument();
  });
});

describe("Workspace: the analyst's steps", () => {
  it('asks the submitter for more information: a message is required, then one request carries it', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    // The step opens in place (no dialog): the box, the sentence of what it does, and the button.
    const step = screen.getByRole('group', { name: 'Next step' });
    await user.click(within(step).getByRole('button', { name: 'Request more information' }));
    expect(await within(step).findByText('Write a message first.')).toBeInTheDocument();
    expect(writes(/transitions/)).toHaveLength(0);
    await user.type(within(step).getByRole('textbox', { name: /Your message to/ }), 'Which unit would use it?');
    await user.click(within(step).getByRole('button', { name: 'Request more information' }));
    await waitFor(() => expect(writes(/transitions/)).toHaveLength(1));
    expect(writes(/transitions/)[0]?.body).toMatchObject({ transitionId: 'requestInfo', reason: 'Which unit would use it?', expectedVersion: 3 });
    await waitFor(() => expect(screen.getByText('Waiting for the submitter')).toBeInTheDocument());
  });

  it('disqualifying names the request on the button, says it is hard to reverse, and needs a reason', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: /^Disqualify/ }));
    const dialog = screen.getByRole('group', { name: 'Next step' });
    expect(within(dialog).getByText(/Ends the request\./)).toBeInTheDocument();
    expect(within(dialog).getByText(/You cannot undo this/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Disqualify' }));
    expect(await within(dialog).findByText('Write a reason first.')).toBeInTheDocument();
    expect(writes(/transitions/)).toHaveLength(0);
    await user.type(within(dialog).getByRole('textbox'), 'It duplicates an existing service.');
    await user.click(within(dialog).getByRole('button', { name: 'Disqualify' }));
    await waitFor(() => expect(writes(/transitions/)).toHaveLength(1));
    expect(writes(/transitions/)[0]?.body).toMatchObject({ transitionId: 'disqualify', reason: 'It duplicates an existing service.' });
  });

  it('cancel makes no request', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: /^Disqualify/ }));
    await user.click(within(screen.getByRole('group', { name: 'Next step' })).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('textbox', { name: /Why is it being disqualified/ })).toBeNull();
    expect(writes(/transitions/)).toHaveLength(0);
  });

  it("start assessment is blocked with the server's reasons folded behind a count, and goes ahead when allowed", async () => {
    const user = userEvent.setup();
    await open({ blocked: { startAssessment: ['Answer "A" to continue.', 'Answer "B" to continue.', 'Answer "C" to continue.'] } });
    const start = screen.getByRole('button', { name: 'Start assessment' });
    expect(start).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(/3 things to finish first/)).toBeInTheDocument();
    await user.click(start);
    expect(writes(/transitions/)).toHaveLength(0);
  });

  it('start assessment, when allowed, is the one primary action and takes one request', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Start assessment' }));
    await waitFor(() => expect(writes(/transitions/)).toHaveLength(1));
    expect(writes(/transitions/)[0]?.body).toMatchObject({ transitionId: 'startAssessment', expectedVersion: 3 });
    expect(await screen.findByText('Being assessed')).toBeInTheDocument();
  });
});

describe('Workspace: next steps show only what can apply here, with one primary (W1)', () => {
  const stepPanel = () => screen.getByRole('group', { name: 'Next step' });
  const primaries = () =>
    within(stepPanel())
      .getAllByRole('button')
      .filter((b) => b.dataset['variant'] === 'primary');
  const confirmed = { state: 'confirmed', reasons: [] } as unknown as FakeRecord['confirmation'];
  /** Routing confirmed and decided for every domain, so "Send to domain review" is available. */
  const readyToSend = (): Partial<FakeRecord> => ({ stage: 'assessment', confirmation: confirmed, rows: fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r)) });

  it('leaves out a step that can never apply in this stage (no "Start assessment" while it is being assessed)', async () => {
    await open({ stage: 'assessment' });
    const panel = stepPanel();
    expect(within(panel).queryByRole('button', { name: /Start assessment/ })).toBeNull();
    expect(within(panel).queryByText(/Start assessment/)).toBeNull();
    expect(within(panel).queryByText(/not available in the current stage/)).toBeNull();
    expect(within(panel).getByRole('button', { name: 'Send to domain review' })).toBeInTheDocument();
  });

  it('in triage it leaves out the steps that belong to assessment', async () => {
    await open();
    const panel = stepPanel();
    expect(within(panel).queryByRole('button', { name: /Send to domain review/ })).toBeNull();
    expect(within(panel).queryByRole('button', { name: /Back to triage/ })).toBeNull();
    expect(within(panel).getByRole('button', { name: 'Start assessment' })).toBeInTheDocument();
  });

  it('keeps a step that applies but is blocked: visible, not primary, with its reasons', async () => {
    await open({ stage: 'assessment' });
    const send = within(stepPanel()).getByRole('button', { name: 'Send to domain review' });
    expect(send).toHaveAttribute('aria-disabled', 'true');
    expect(send.dataset['variant']).not.toBe('primary');
    // Innovation is still to be decided, and the sentence says so first; confirming comes after it.
    expect(within(stepPanel()).getByText(/First, decide about Innovation/)).toBeInTheDocument();
    expect(primaries()).toHaveLength(0);
  });

  it('has exactly one primary: the furthest forward step available now', async () => {
    await open(readyToSend());
    const found = primaries();
    expect(found).toHaveLength(1);
    expect(found[0]).toHaveAccessibleName('Send to domain review');
  });

  it('in triage the one primary is Start assessment; when it is blocked nothing is primary', async () => {
    await open();
    expect(primaries().map((b) => b.textContent)).toEqual(['Start assessment']);
  });

  it('with the forward step blocked in triage, no step is primary', async () => {
    await open({ blocked: { startAssessment: ['Answer "A" to continue.'] } });
    expect(primaries()).toHaveLength(0);
  });

  it('Disqualify is never primary: a quiet destructive action, last', async () => {
    await open(readyToSend());
    const buttons = within(stepPanel()).getAllByRole('button');
    const last = buttons[buttons.length - 1]!;
    expect(last).toHaveTextContent(/^Disqualify/);
    expect(last.dataset['variant']).not.toBe('primary');
    expect(last.dataset['variant']).not.toBe('danger');
  });
});

describe('Workspace: routing (D-11, D-14, D-48)', () => {
  it('shows each domain as routed, not routed or needs your decision, with the reason in words', async () => {
    await open({ stage: 'assessment' });
    const panel = screen.getByRole('region', { name: 'Routing' });
    expect(within(panel).getByText('1 routed'.replace('1', '2'), { exact: false })).toBeInTheDocument();
    expect(within(panel).getByText('Routed to Security: this is not an existing service scope.')).toBeInTheDocument();
    expect(within(panel).getByText('Not routed to Data: no new access to non-public data.')).toBeInTheDocument();
    const innovation = within(panel).getByText('Innovation').closest('li')!;
    expect(within(innovation).getByText('Needs your decision')).toBeInTheDocument();
    expect(within(innovation).getByText('Decided by hand')).toBeInTheDocument();
    expect(within(innovation).getByText(/Rule not yet confirmed/)).toBeInTheDocument();
    expect(within(innovation).getByText('Facts to look at: New product invention; Has health system value.')).toBeInTheDocument();
    const pm = within(panel).getByText('Project Management').closest('li')!;
    expect(within(pm).getByText(/Decided after the other domains/)).toBeInTheDocument();
    expect(within(pm).getByText(/1 other domain routed so far; estimated hours: 90/)).toBeInTheDocument();
  });

  it('Confirm routing is blocked, with the reason, until Innovation is decided; the decision needs a reason', async () => {
    const user = userEvent.setup();
    await open({ stage: 'assessment' });
    const confirm = screen.getByRole('button', { name: 'Confirm routing' });
    expect(confirm).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(/Innovation: decision needed/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Route to Innovation…' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Route to Innovation' }));
    expect(await within(dialog).findByText('A reason is required.')).toBeInTheDocument();
    expect(writes(/routing/)).toHaveLength(0);
    await user.type(within(dialog).getByRole('textbox'), 'New device concept with licensing interest.');
    await user.click(within(dialog).getByRole('button', { name: 'Route to Innovation' }));
    await waitFor(() => expect(writes(/routing\/innovation/)).toHaveLength(1));
    expect(writes(/routing\/innovation/)[0]).toMatchObject({ method: 'PUT', body: { kind: 'manual', routed: true, reason: 'New device concept with licensing interest.' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm routing' })).not.toHaveAttribute('aria-disabled', 'true'));
  });

  it('adding or removing a computed domain is an override with a required reason, and can be taken back', async () => {
    const user = userEvent.setup();
    await open({ stage: 'assessment' });
    // One button, one dialog (D-77): the domains that are not routed are listed with why, not nine buttons.
    expect(screen.queryByRole('button', { name: 'Add Data…' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Add IT domains…' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Data' }));
    await user.type(within(dialog).getByRole('textbox'), 'It touches the warehouse.');
    await user.click(within(dialog).getByRole('button', { name: 'Add Data' }));
    await waitFor(() => expect(writes(/routing\/add/)).toHaveLength(1));
    expect(writes(/routing\/add/)[0]).toMatchObject({ method: 'POST', body: { domains: ['data'], reason: 'It touches the warehouse.' } });
    await user.click(await screen.findByRole('button', { name: 'Remove the override for Data…' }));
    const clear = await screen.findByRole('alertdialog');
    await user.click(within(clear).getByRole('button', { name: 'Remove the override for Data' }));
    expect(await within(clear).findByText('A reason is required.')).toBeInTheDocument();
    await user.type(within(clear).getByRole('textbox'), 'Not needed after all.');
    await user.click(within(clear).getByRole('button', { name: 'Remove the override for Data' }));
    await waitFor(() => expect(writes(/routing\/data/)).toHaveLength(1));
    expect(writes(/routing\/data/)[0]).toMatchObject({ method: 'DELETE', body: { kind: 'override', reason: 'Not needed after all.' } });
  });

  it('confirmed routing turns stale when an override changes it, says so, and Send to domain review is blocked with the reason until it is confirmed again', async () => {
    const user = userEvent.setup();
    await open({ stage: 'assessment' });
    const send = () => screen.getByRole('button', { name: 'Send to domain review' });
    // not confirmed yet: blocked, and the reason is the server's
    expect(send()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByText(/First, decide about Innovation/).length).toBeGreaterThan(0);
    // decide Innovation, confirm
    await user.click(screen.getByRole('button', { name: 'Route to Innovation…' }));
    await user.type(within(await screen.findByRole('alertdialog')).getByRole('textbox'), 'Licensing interest.');
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Route to Innovation' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm routing' }));
    expect(await screen.findByText('Routing is confirmed by Bea Lin.')).toBeInTheDocument();
    expect(writes(/routing\/confirm/)).toHaveLength(1);
    await waitFor(() => expect(send()).not.toHaveAttribute('aria-disabled', 'true'));
    // an answer the rules read is overridden: routing is stale
    await user.click(screen.getByRole('button', { name: 'Add IT domains…' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('checkbox', { name: 'Data' }));
    await user.type(within(screen.getByRole('alertdialog')).getByRole('textbox'), 'It touches the warehouse.');
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Add Data' }));
    expect(await screen.findByText('Routing changed after you confirmed it.')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Confirm routing again/);
    expect(send()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByText(/Confirm routing again/).length).toBeGreaterThan(0);
    expect(within(screen.getByRole('group', { name: 'Next step' })).getByText(/First, confirm the routing/)).toBeInTheDocument();
    await user.click(send());
    expect(writes(/transitions/)).toHaveLength(0);
    // confirm again: it goes
    await user.click(screen.getByRole('button', { name: 'Confirm routing' }));
    await waitFor(() => expect(send()).not.toHaveAttribute('aria-disabled', 'true'));
    await user.click(send());
    await waitFor(() => expect(writes(/transitions/)).toHaveLength(1));
    expect(writes(/transitions/)[0]?.body).toMatchObject({ transitionId: 'sendToDomains' });
  });

  it('says when routing cannot be changed by this person, and offers no change', async () => {
    await open({ stage: 'domainReview', canChangeRouting: false });
    expect(screen.getByText('Routing can be changed only while the request is in assessment.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Route to Innovation/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Confirm routing' })).toBeNull();
  });
});

describe('Workspace: undo my last step (D-26)', () => {
  it('is offered where the result shows while the server says it is available, needs a reason, and is withdrawn after', async () => {
    const user = userEvent.setup();
    await open();
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Start assessment' }));
    const undo = await screen.findByRole('button', { name: 'Undo “Start assessment”…' });
    // The sentence "You can undo this, with a reason, until something else happens" was said before the step, beside its button.
    await user.click(undo);
    const dialog = screen.getByRole('group', { name: 'Next step' });
    expect(within(dialog).getByText(/sees that it was undone, and your reason/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Undo Start assessment' }));
    expect(await within(dialog).findByText('Write a reason first.')).toBeInTheDocument();
    expect(writes(/undo/)).toHaveLength(0);
    await user.type(within(dialog).getByRole('textbox'), 'Round 2 was not finished.');
    await user.click(within(dialog).getByRole('button', { name: 'Undo Start assessment' }));
    await waitFor(() => expect(writes(/undo/)).toHaveLength(1));
    expect(writes(/undo/)[0]?.body).toMatchObject({ reason: 'Round 2 was not finished.' });
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull());
    expect(await screen.findByText(/Undo is no longer available: that step was already undone/)).toBeInTheDocument();
    expect(await screen.findByText('With a business analyst')).toBeInTheDocument();
  });

  it('is withdrawn when the server says it is no longer available, with the reason', async () => {
    await open({ undo: { available: false, reasons: ['Undo is no longer available: the submitter answered on 10 Dec.'] } });
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
  });

  it('is offered on arrival when the server says the last step is mine to undo', async () => {
    await open({ undo: { available: true, transitionId: 'disqualify', label: 'Disqualify', reasons: [] } });
    expect(await screen.findByRole('button', { name: 'Undo “Disqualify”…' })).toBeInTheDocument();
  });
});

describe('Workspace: misroute flags (D-46)', () => {
  const flag = () => ({
    id: 'f1',
    domain: 'security',
    domainLabel: 'Security',
    reason: 'Uses only public data.',
    by: { oid: 'rae', name: 'Rae Kim' },
    at: '2026-01-06T09:00:00.000Z',
    status: 'open' as const,
  });

  it('shows an open flag at the top; keeping or removing needs a reason; resolving takes it off the screen', async () => {
    const user = userEvent.setup();
    await open({ stage: 'assessment', flags: [flag()] });
    const group = screen.getByRole('region', { name: 'Security says it is not for them' });
    expect(within(group).getByText(/Uses only public data/)).toBeInTheDocument();
    await user.click(within(group).getByRole('button', { name: 'Remove Security…' }));
    const dialog = screen.getByRole('region', { name: 'Security says it is not for them' });
    await user.click(within(dialog).getByRole('button', { name: 'Remove Security' }));
    expect(await within(dialog).findByText('Write a reason first.')).toBeInTheDocument();
    expect(writes(/misroute-flags/)).toHaveLength(0);
    await user.type(within(dialog).getByRole('textbox'), 'Only public data is used.');
    await user.click(within(dialog).getByRole('button', { name: 'Remove Security' }));
    await waitFor(() => expect(writes(/misroute-flags\/f1/)).toHaveLength(1));
    expect(writes(/misroute-flags\/f1/)[0]).toMatchObject({ method: 'PUT', body: { resolution: 'remove', reason: 'Only public data is used.' } });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Security says it is not for them' })).toBeNull());
  });

  it('keeping a domain is the other named action', async () => {
    const user = userEvent.setup();
    await open({ stage: 'assessment', flags: [flag()] });
    await user.click(screen.getByRole('button', { name: 'Keep Security…' }));
    const dialog = screen.getByRole('region', { name: 'Security says it is not for them' });
    await user.type(within(dialog).getByRole('textbox'), 'It does use staff data.');
    await user.click(within(dialog).getByRole('button', { name: 'Keep Security' }));
    await waitFor(() => expect(writes(/misroute-flags\/f1/)).toHaveLength(1));
    expect(writes(/misroute-flags\/f1/)[0]?.body).toMatchObject({ resolution: 'keep' });
  });

  it('shows no flag when none is open', async () => {
    await open({ stage: 'assessment', flags: [{ ...flag(), status: 'resolved' as const }] });
    expect(screen.queryByRole('region', { name: /says it is not for them/ })).toBeNull();
  });
});

describe('Workspace: a request that changed meanwhile (409)', () => {
  it("an answer save that finds someone else's newer answer opens Keep theirs / Keep mine", async () => {
    const user = userEvent.setup();
    // typing is saved only when the box loses focus, so the conflict shows the whole of what was typed
    await open({}, 'r1', { debounceMs: 60_000 });
    const box = await valueBox();
    fake.externalEdit('r1', { 'fit.value': 'Better wording from a colleague' });
    await user.type(box, 'My own wording');
    await user.tab();
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Better wording from a colleague')).toBeInTheDocument();
    expect(within(dialog).getByText('My own wording')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Keep mine' }));
    await waitFor(() => expect(fake.records.get('r1')?.answers['fit.value']).toBe('My own wording'));
  });

  it('a step that finds the request changed says so plainly and offers Reload, which reads it again', async () => {
    const user = userEvent.setup();
    await open();
    fake.externalEdit('r1');
    await user.click(screen.getByRole('button', { name: 'Start assessment' }));
    expect(await screen.findByText('This request changed. Reload to see what is new.')).toBeInTheDocument();
    expect(writes(/transitions/)).toHaveLength(1);
    const reads = fake.calls.filter((c) => c.method === 'GET' && c.path === '/submissions/r1').length;
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('This request changed. Reload to see what is new.')).toBeNull());
    expect(fake.calls.filter((c) => c.method === 'GET' && c.path === '/submissions/r1').length).toBeGreaterThan(reads);
    // and now the step works with the new version
    await user.click(await screen.findByRole('button', { name: 'Start assessment' }));
    await waitFor(() => expect(writes(/transitions/)).toHaveLength(2));
    expect(writes(/transitions/)[1]?.body).toMatchObject({ expectedVersion: 4 });
  });

  it('a routing change on a stale version says the same', async () => {
    const user = userEvent.setup();
    await open({ stage: 'assessment' });
    fake.externalEdit('r1');
    await user.click(screen.getByRole('button', { name: 'Add IT domains…' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('checkbox', { name: 'Data' }));
    await user.type(within(screen.getByRole('alertdialog')).getByRole('textbox'), 'Because.');
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Add Data' }));
    expect(await screen.findAllByText(/This request changed/)).not.toHaveLength(0);
  });
});

describe('Workspace: other stages', () => {
  it('a stage nobody edits shows no form and no empty card; with answers in it, it says why they cannot be changed', async () => {
    await open({ stage: 'domainReview', canChangeRouting: false });
    // Nothing is in the stage's views here, so nothing is drawn (the approved design leaves out the empty card and its sentence).
    expect(screen.queryByText('No answers can be changed while the request is in this stage.')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('a stage with two forms offers both and keeps the answers of each', async () => {
    const user = userEvent.setup();
    await open({ stage: 'assessment' });
    const forms = screen.getByRole('navigation', { name: 'Forms for this stage' });
    expect(within(forms).getByRole('button', { name: 'Round 2: qualify' })).toHaveAttribute('aria-current', 'true');
    await user.click(within(forms).getByRole('button', { name: 'Round 3: assess' }));
    expect(await screen.findByRole('textbox', { name: /estimated development cost/i })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /What value does it bring/ })).toBeNull();
  });
});

describe('an administrator can move one request to another version', () => {
  const asAdmin = () => {
    fake.me.roles = ['admin'];
  };

  it('is offered to administrators only', async () => {
    await open();
    expect(screen.queryByRole('button', { name: /to another version/ })).toBeNull();
  });

  it('needs a version and a reason, sends one move, and lists the answers set aside', async () => {
    const user = userEvent.setup();
    asAdmin();
    fake.retiredOnUpgrade = ['risk.ai'];
    await open();
    await user.click(await screen.findByRole('button', { name: /^Details/ }));
    await user.click(await screen.findByRole('button', { name: /to another version/ }));
    // "Details" closes first; then the move dialog opens, never over another dialog.
    const dialog = await screen.findByRole('alertdialog');
    expect(screen.queryByRole('dialog', { name: 'Details' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Move request' }));
    expect(await within(dialog).findByText('Choose a version.')).toBeInTheDocument();
    expect(within(dialog).getByText('Give a reason.')).toBeInTheDocument();
    expect(fake.writes().filter((c) => c.path.includes('definition-upgrade'))).toHaveLength(0);
    expect(
      within(within(dialog).getByRole('combobox', { name: 'Move to' }))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Choose a version', 'Version 3 (latest)', 'Version 2']);
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Move to' }), '3');
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Needs the new questions');
    await user.click(within(dialog).getByRole('button', { name: 'Move request' }));
    expect(await within(dialog).findByText('Moved from version 1 to version 3.')).toBeInTheDocument();
    expect(within(dialog).getByText('Does it rely on AI or automation?')).toBeInTheDocument();
    const calls = fake.writes().filter((c) => c.path.includes('definition-upgrade'));
    expect(calls).toHaveLength(1);
    expect(calls[0]?.body).toMatchObject({ toVersion: 3, reason: 'Needs the new questions' });
  });

  it('shows what stopped it when the server answers 422', async () => {
    const user = userEvent.setup();
    asAdmin();
    fake.upgradeRefusal = { status: 422, message: 'The answers would not be valid.', blockedBy: ['"Cost": enter a number.', '"Name": required.'] };
    await open();
    await user.click(await screen.findByRole('button', { name: /^Details/ }));
    await user.click(await screen.findByRole('button', { name: /to another version/ }));
    // "Details" closes first; then the move dialog opens, never over another dialog.
    const dialog = await screen.findByRole('alertdialog');
    expect(screen.queryByRole('dialog', { name: 'Details' })).toBeNull();
    await within(dialog).findByRole('option', { name: 'Version 2' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Move to' }), '2');
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Try');
    await user.click(within(dialog).getByRole('button', { name: 'Move request' }));
    expect(await within(dialog).findByText('"Cost": enter a number.')).toBeInTheDocument();
    expect(within(dialog).getByText('"Name": required.')).toBeInTheDocument();
    expect(within(dialog).getByText('It was not moved.')).toBeInTheDocument();
  });
});
