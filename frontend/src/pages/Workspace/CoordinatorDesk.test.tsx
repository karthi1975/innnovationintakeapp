// The coordinator page as one desk (ARCH-all-screens screen 2, ADR-S6, S14 plan rows 1-36): ONE open step, the sentence beside the button is
// what is sent, the governance body is chosen in the foot, the corner hands over to a dialog without stacking, and a step leaves a note
// that takes the focus. The server is the in-test fake. Made-up data only.
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

const writes = (path: RegExp) => fake.writes().filter((c) => path.test(c.path));
const open = async (extra: Partial<FakeRecord> = {}) => {
  fake.add({ id: 'r1', ...extra });
  const app = renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  return app;
};
const foot = () => screen.getByRole('group', { name: 'Next step' });
const toGovernance = { transitionId: 'toGovernance', label: 'Send to governance', allowed: true, reasons: [], reason: 'none' as const };

const kept = {
  questionId: 'fit.data',
  questionLabel: 'Will it use non-public data in a new way?',
  answerLabel: 'No',
  phrase: 'patient',
  quote: 'Nurses cannot see patient schedules when they plan the day.',
  domains: [{ id: 'data', label: 'Data' }],
};
const withKept = () => {
  const rows = fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
  return open({ stage: 'assessment', rows, confirmation: { state: 'confirmed', reasons: [] } as never, keptChecks: [kept] as never });
};

describe('an answer that failed to save is not an open step (F17)', () => {
  it('it does not stop another step from opening, but a typed reason still does', async () => {
    const user = userEvent.setup();
    await withKept();
    fake.failAnswerSave = true;
    const box = await screen.findByRole('textbox', { name: /What value does it bring/ });
    await user.type(box, 'Saves nurse time.');
    await user.tab();
    await waitFor(() => expect(fake.patches().length).toBeGreaterThan(0));
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    expect(screen.queryByText('Send or cancel the open step first. What you wrote in it is kept.')).toBeNull();
    expect(await within(foot()).findByRole('textbox', { name: /Your message to/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add Data…' }));
    expect(await screen.findByRole('textbox', { name: /Why should Data review it/ })).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /Why should Data review it/ }), 'Because.');
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    expect(await screen.findByText('Send or cancel the open step first. What you wrote in it is kept.')).toBeInTheDocument();
  });
});

describe('the one open step', () => {
  it('another step cannot be opened while a reason is typed; it says why and keeps the words', async () => {
    const user = userEvent.setup();
    await withKept();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(within(foot()).getByRole('textbox', { name: /Your message to/ }), 'Which unit would use it?');
    await user.click(screen.getByRole('button', { name: 'Add Data…' }));
    expect(await screen.findByText('Send or cancel the open step first. What you wrote in it is kept.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Why should Data review it/ })).toBeNull();
    expect(within(foot()).getByRole('textbox', { name: /Your message to/ })).toHaveValue('Which unit would use it?');
  });

  it('with nothing typed, opening another step closes the first: never two boxes', async () => {
    const user = userEvent.setup();
    await withKept();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.click(screen.getByRole('button', { name: 'Add Data…' }));
    expect(await screen.findByRole('textbox', { name: /Why should Data review it/ })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Your message to/ })).toBeNull();
  });
});

describe('the sentence beside the button is what is sent', () => {
  it('a reason step: the box, the sentence and the body agree', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: /^Disqualify/ }));
    expect(within(foot()).getByText(/Ends the request\. .* your reason\. You cannot undo this\./)).toBeInTheDocument();
    await user.type(within(foot()).getByRole('textbox'), 'It duplicates an existing service.');
    await user.click(within(foot()).getByRole('button', { name: 'Disqualify' }));
    await waitFor(() => expect(writes(/transitions/)).toHaveLength(1));
    expect(writes(/transitions/)[0]?.body).toMatchObject({ transitionId: 'disqualify', reason: 'It duplicates an existing service.' });
  });

  it('send to domain review names the domains that are routed, and sends that step', async () => {
    const user = userEvent.setup();
    const rows = fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
    await open({ stage: 'assessment', rows, confirmation: { state: 'confirmed', reasons: [] } as never });
    const routed = rows.filter((r) => r.routed === true).map((r) => r.label);
    const sentence = within(foot()).getByText(/^Sends it to /);
    for (const label of routed) expect(sentence).toHaveTextContent(label);
    expect(sentence).toHaveTextContent('You cannot undo this.');
    await user.click(within(foot()).getByRole('button', { name: 'Send to domain review' }));
    await waitFor(() => expect(writes(/transitions/)).toHaveLength(1));
    expect(writes(/transitions/)[0]?.body).toMatchObject({ transitionId: 'sendToDomains' });
  });
});

describe('the governance body is chosen in the foot', () => {
  const withBodies = () => {
    fake.definition.questions.push({
      id: 'gov.body',
      sectionId: 'basics',
      label: 'Which body?',
      type: 'singleChoice',
      required: false,
      options: [
        { id: 'arb', label: 'Architecture Review Board' },
        { id: 'sec', label: 'Security Council' },
      ],
    } as never);
  };

  it('asks first, says what happens, and sends the id of the body chosen', async () => {
    const user = userEvent.setup();
    withBodies();
    await open({ stage: 'domainReview', canChangeRouting: false, extraActions: [toGovernance] });
    expect(within(foot()).getByText('First, choose which body decides.')).toBeInTheDocument();
    expect(within(foot()).getByRole('button', { name: 'Send to governance' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(within(foot()).getByRole('radio', { name: 'Security Council' }));
    expect(await within(foot()).findByText('Goes to Security Council to decide. You cannot undo this.')).toBeInTheDocument();
    await user.click(within(foot()).getByRole('button', { name: 'Send to governance' }));
    await waitFor(() => expect(writes(/transitions/)).toHaveLength(1));
    expect(writes(/transitions/)[0]?.body).toMatchObject({ transitionId: 'toGovernance', governanceBodyId: 'sec' });
  });
});

describe('no IT domain is needed', () => {
  it('the foot still offers Request more information and Disqualify, and the way back is not blocked', async () => {
    const rows = fake.sampleRows().map((r) => ({ ...r, routed: false }));
    await open({ stage: 'assessment', rows, confirmation: { state: 'confirmed', reasons: [] } as never });
    expect(within(foot()).getByRole('button', { name: 'Request more information…' })).not.toHaveAttribute('aria-disabled', 'true');
    expect(within(foot()).getByRole('button', { name: /^Disqualify/ })).not.toHaveAttribute('aria-disabled', 'true');
  });
});

describe('the server routes another domain as well', () => {
  it('after an add, the note says which other domain joined ("Project Management joins too")', async () => {
    const user = userEvent.setup();
    const rows = fake.sampleRows().map((r) => ({ ...r, routed: r.domain === 'projectManagement' ? false : r.routed === null ? false : r.routed }));
    await open({ stage: 'assessment', rows, noConfirmationNeeded: true, joinOnAdd: 'projectManagement', confirmation: { state: 'confirmed', reasons: [] } as never });
    await user.click(screen.getByRole('button', { name: /^Data$/ }));
    await user.type(await screen.findByRole('textbox', { name: /Why should .*review it\?/ }), 'It touches the warehouse.');
    await user.click(screen.getByRole('button', { name: 'Add Data' }));
    expect(await screen.findByText(/Project Management joins too\./)).toBeInTheDocument();
    expect(writes(/routing\/add/)[0]?.body).toMatchObject({ domains: ['data'] });
  });
});

describe('the corner and its dialog', () => {
  it('"Move to another version" closes Details first, opens its own dialog, and gives the focus back to Details', async () => {
    const user = userEvent.setup();
    fake.me.roles = ['admin'];
    await open();
    await user.click(screen.getByRole('button', { name: /^Details/ }));
    await user.click(await screen.findByRole('button', { name: /to another version/ }));
    const dialog = await screen.findByRole('alertdialog');
    expect(screen.queryByRole('dialog', { name: 'Details' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Details/ })).toHaveFocus());
  });
});

describe('a step leaves a note that takes the focus', () => {
  it('after Start assessment the note says it is done and has the focus', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Start assessment' }));
    const note = await screen.findByText('Start assessment: done.');
    await waitFor(() => expect(note.closest('[tabindex="-1"]')).toHaveFocus());
  });
});

describe('what went wrong is said beside the button that was pressed (QA F3, F5)', () => {
  it('F3: "Send or cancel the open step first" and a 409 are in the foot, not at the top of the work pane', async () => {
    const user = userEvent.setup();
    await withKept();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(within(foot()).getByRole('textbox', { name: /Your message to/ }), 'Which unit?');
    await user.click(screen.getByRole('button', { name: 'Add Data…' }));
    const said = await screen.findByText('Send or cancel the open step first. What you wrote in it is kept.');
    expect(said.closest('[data-pane-footer]')).not.toBeNull();
    fake.externalEdit('r1');
    await user.click(within(foot()).getByRole('button', { name: 'Request more information' }));
    const changed = await screen.findByText('This request changed. Reload to see what is new.');
    expect(changed.closest('[data-pane-footer]')).not.toBeNull();
    expect(screen.getAllByRole('alert').some((a) => a.contains(changed))).toBe(true);
  });

  it('F5: Reload after a 409 reopens the step with what was typed; nothing is sent again by itself', async () => {
    const user = userEvent.setup();
    await withKept();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(within(foot()).getByRole('textbox', { name: /Your message to/ }), 'Which unit would use it?');
    fake.externalEdit('r1');
    await user.click(within(foot()).getByRole('button', { name: 'Request more information' }));
    await screen.findByText('This request changed. Reload to see what is new.');
    const sent = writes(/transitions/).length;
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    const box = await screen.findByRole('textbox', { name: /Your message to/ });
    expect(box).toHaveValue('Which unit would use it?');
    expect(writes(/transitions/)).toHaveLength(sent);
  });
});
