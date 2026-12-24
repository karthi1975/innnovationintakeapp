import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeAiStaffApi } from '../../test/fakeAiStaffApi.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
let fake: FakeWorkspaceApi;
let ai: FakeAiStaffApi;
beforeEach(() => {
  fake = new FakeWorkspaceApi();
  fake.install();
  ai = new FakeAiStaffApi();
  ai.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  ai.uninstall();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const turnOn = (kind: 'followUps' | 'committeeSummary', stages: string[]): void => {
  fake.definition.aiTasks = [...fake.definition.aiTasks, { kind, roles: ['ba', 'admin'], stages, sourceViewIds: [] }];
};
const open = async (stage = 'triage') => {
  fake.add({ id: 'r1', stage });
  const app = renderApp('/submissions/r1/workspace');
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  return app;
};

describe('the Summary and Follow-ups tabs come from the definition', () => {
  it('shows no tabs where the definition turns neither on', async () => {
    await open();
    expect(screen.queryByText(/^(Summary|Follow-ups)$/)).toBeNull();
  });

  it('shows the Follow-ups tab in the stages the definition names, and not the Summary tab', async () => {
    turnOn('followUps', ['triage']);
    turnOn('committeeSummary', ['governance']);
    await open('triage');
    expect((await screen.findAllByText(/^Follow-ups$/))[0]!).toBeInTheDocument();
    expect(await screen.findByRole('textbox', { name: /What value does it bring/ })).toBeInTheDocument();
    expect(screen.queryByText(/^Summary$/)).toBeNull();
  });

  it('shows the Summary tab in governance and drafts a summary there', async () => {
    const user = userEvent.setup();
    turnOn('committeeSummary', ['governance']);
    await open('governance');
    await user.click((await screen.findAllByText(/^Summary$/))[0]!);
    await user.click(await screen.findByRole('button', { name: 'Draft the committee summary with AI' }));
    expect(await screen.findByText('Draft, not confirmed')).toBeInTheDocument();
  });

  it('does not ask the server for either until its tab is opened', async () => {
    turnOn('followUps', ['triage']);
    await open('triage');
    await screen.findAllByText(/^Follow-ups$/);
    expect(ai.calls).toHaveLength(0);
  });
});

describe('sending approved follow-ups is the "Request more information" step', () => {
  it('approves one question, then sends it with the message and its id in the transition', async () => {
    const user = userEvent.setup();
    turnOn('followUps', ['triage']);
    ai.followUps.followUps = [{ id: 'fu.1', label: 'Who owns the data?', type: 'longText', status: 'approved', editedByAnalyst: false, approvedBy: 'Bea Lin', approvedAt: '2026-12-05T09:00:00.000Z' }];
    await open('triage');
    await user.click((await screen.findAllByText(/^Follow-ups$/))[0]!);
    const row = await screen.findByRole('group', { name: 'Approved question: Who owns the data?' });
    await user.click(within(row).getByRole('checkbox'));
    await user.type(screen.getByRole('textbox', { name: /Message to the submitter/ }), 'Two more details, please.');
    await user.click(screen.getByRole('button', { name: 'Send 1 question to the submitter' }));
    await waitFor(() => expect(fake.calls.some((c) => c.method === 'POST' && c.path.endsWith('/transitions'))).toBe(true));
    const call = fake.calls.find((c) => c.method === 'POST' && c.path.endsWith('/transitions'));
    expect(call?.body).toMatchObject({ transitionId: 'requestInfo', reason: 'Two more details, please.', followUpIds: ['fu.1'] });
  });

  it('has no axe violations on the Follow-ups tab', async () => {
    const user = userEvent.setup();
    turnOn('followUps', ['triage']);
    const { container } = await open('triage');
    await user.click((await screen.findAllByText(/^Follow-ups$/))[0]!);
    await screen.findByRole('button', { name: 'Propose follow-up questions with AI' });
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('a fold that is closed again keeps what was typed in it', () => {
  it('the message typed in the Follow-ups fold is still there when the fold is opened again', async () => {
    const user = userEvent.setup();
    turnOn('followUps', ['triage']);
    ai.followUps.followUps = [{ id: 'fu.1', label: 'Who owns the data?', type: 'longText', status: 'approved', editedByAnalyst: false, approvedBy: 'Bea Lin', approvedAt: '2026-12-05T09:00:00.000Z' }];
    await open('triage');
    const fold = (await screen.findAllByText(/^Follow-ups$/))[0]!;
    await user.click(fold);
    await user.click(within(await screen.findByRole('group', { name: 'Approved question: Who owns the data?' })).getByRole('checkbox'));
    await user.type(screen.getByRole('textbox', { name: /Message to the submitter/ }), 'Two more details, please.');
    await user.click(fold);
    await user.click(fold);
    expect(screen.getByRole('textbox', { name: /Message to the submitter/ })).toHaveValue('Two more details, please.');
  });
});
