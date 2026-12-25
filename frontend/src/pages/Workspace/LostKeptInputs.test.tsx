// Everything else typed or chosen on the coordinator page survives a Reload after a lost answer (the Reload does not rebuild the page).
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeAiStaffApi } from '../../test/fakeAiStaffApi.ts';
import { FakeDoorsApi, QUESTIONS_REQUIREMENT, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeWorkspaceApi;
let ai: FakeAiStaffApi;
let doors: FakeDoorsApi | undefined;
const undos: Array<() => void> = [];
beforeEach(() => {
  fake = new FakeWorkspaceApi();
  fake.install();
  ai = new FakeAiStaffApi();
  ai.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  while (undos.length > 0) undos.pop()?.();
  doors?.uninstall();
  doors = undefined;
  ai.uninstall();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const LOST = 'We could not tell whether it was done.';
const routed = () => fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
const open = async (extra: Parameters<FakeWorkspaceApi['add']>[0] extends infer P ? Partial<P> : never = {}) => {
  fake.add({ id: 'r1', stage: 'assessment', rows: routed(), noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never, ...extra });
  renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
};
/** A write whose answer is lost, from a button that needs no box. */
async function loseAQuietWrite(user: ReturnType<typeof userEvent.setup>) {
  undos.push(loseNextWrite(false));
  await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
  await screen.findByText(LOST);
}
const reload = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Reload' }));
  await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
};

describe('Reload after a lost answer keeps every input of the page', () => {
  it('Follow-ups: the ticked question and the message', async () => {
    const user = userEvent.setup();
    fake.definition.aiTasks = [...fake.definition.aiTasks, { kind: 'followUps', roles: ['ba', 'admin'], stages: ['assessment'], sourceViewIds: [] }];
    ai.followUps.followUps = [
      { id: 'fu.1', label: 'Who owns the data?', type: 'longText', status: 'approved', editedByAnalyst: false, approvedBy: 'Bea Lin', approvedAt: '2026-12-05T09:00:00.000Z' },
    ];
    await open();
    await user.click((await screen.findAllByText(/^Follow-ups$/))[0]!);
    await user.click(within(await screen.findByRole('group', { name: 'Approved question: Who owns the data?' })).getByRole('checkbox'));
    await user.type(screen.getByRole('textbox', { name: /Message to the submitter/ }), 'Two more details, please.');
    await loseAQuietWrite(user);
    await reload(user);
    expect(within(await screen.findByRole('group', { name: 'Approved question: Who owns the data?' })).getByRole('checkbox')).toBeChecked();
    expect(screen.getByRole('textbox', { name: /Message to the submitter/ })).toHaveValue('Two more details, please.');
  });

  it('an open routing step: its reason', async () => {
    const user = userEvent.setup();
    await open();
    await loseAQuietWrite(user);
    await user.click(screen.getByRole('button', { name: 'Data' }));
    await user.type(await screen.findByRole('textbox', { name: /Why should Data review it/ }), 'It touches the warehouse.');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/Reload first/)).toBeNull());
    expect(screen.getByRole('textbox', { name: /Why should Data review it/ })).toHaveValue('It touches the warehouse.');
  });

  it('the chosen governance body', async () => {
    const user = userEvent.setup();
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
    await open({
      stage: 'domainReview',
      canChangeRouting: false,
      extraActions: [{ transitionId: 'toGovernance', label: 'Send to governance', allowed: true, reasons: [], reason: 'none' as const }],
    });
    const foot = () => screen.getByRole('group', { name: 'Next step' });
    await user.click(within(foot()).getByRole('radio', { name: 'Security Council' }));
    undos.push(loseNextWrite(false));
    await user.click(within(foot()).getByRole('button', { name: 'Send to governance' }));
    await screen.findByText(LOST);
    await reload(user);
    expect(within(foot()).getByRole('radio', { name: 'Security Council' })).toBeChecked();
  });

  it('a door answer', async () => {
    const user = userEvent.setup();
    withDoorView(fake.definition, 'sectioned');
    fake.definition.doorRequirements = [QUESTIONS_REQUIREMENT];
    doors = new FakeDoorsApi([
      requirementView({
        requirementId: 'data.intake',
        kind: 'questions',
        label: 'Data intake questions',
        viewId: 'doorv',
        actions: { saveAnswers: { allowed: true, reasons: [] } },
      }),
    ]);
    doors.install();
    await open();
    await user.click((await screen.findAllByText(/What the IT domains need/))[0]!);
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'Admissions only');
    undos.push(loseNextWrite(false));
    await user.tab(); // leaving the box saves the answer, and the answer never comes
    await screen.findByText('We could not tell whether it was saved.');
    const before = doors!.writes().length;
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(doors!.writes().length).toBeGreaterThan(before));
    expect(screen.getByRole('textbox', { name: /Which tables are needed/ })).toHaveValue('Admissions only');
  });
});
