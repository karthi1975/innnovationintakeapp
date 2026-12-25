// Words shown to be copied after the page was built again leave the box only by a save that SUCCEEDED, told by the panel that made it. Opening
// the same fold again (a new, empty panel under the same key), or a failed late save, leaves them. Two panels with the same text are told apart.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { api } from '../../services/api.ts';
import { FakeAiStaffApi } from '../../test/fakeAiStaffApi.ts';
import { FakeDoorsApi, QUESTIONS_REQUIREMENT, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeWorkspaceApi;
let ai: FakeAiStaffApi;
let doors: FakeDoorsApi;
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
  ai.uninstall();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

type User = ReturnType<typeof userEvent.setup>;
const TABLES = /Which tables are needed/;
const boxText = () => (screen.getByRole('textbox', { name: 'Your words' }) as HTMLTextAreaElement).value;

/** The door's save is held on its way; `release(true)` lets it through, `release(false)` makes it fail with a server fault. */
function holdDoorSave(): (ok: boolean) => void {
  const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
  let go!: (ok: boolean) => void;
  const gate = new Promise<boolean>((r) => (go = r));
  api.defaults.adapter = (async (c: { method?: string; url?: string }) => {
    if ((c.method ?? 'get').toLowerCase() === 'patch' && /doors/.test(c.url ?? '')) {
      if (!(await gate))
        throw new AxiosError('x', '500', c as never, {}, { data: { error: { code: 'INTERNAL', message: 'no' } }, status: 500, statusText: '', headers: {}, config: c as never });
    }
    return inner(c as never);
  }) as never;
  undos.push(() => {
    api.defaults.adapter = inner as never;
  });
  return go;
}

async function setup(withFollowUps: boolean) {
  withDoorView(fake.definition, 'sectioned');
  fake.definition.doorRequirements = [QUESTIONS_REQUIREMENT];
  doors = new FakeDoorsApi([
    requirementView({ requirementId: 'data.intake', kind: 'questions', label: 'Data intake questions', viewId: 'doorv', actions: { saveAnswers: { allowed: true, reasons: [] } } }),
  ]);
  doors.install();
  if (withFollowUps) {
    fake.definition.aiTasks = [...fake.definition.aiTasks, { kind: 'followUps', roles: ['ba', 'admin'], stages: ['assessment', 'domainReview'], sourceViewIds: [] }];
    ai.followUps.followUps = [
      { id: 'fu.1', label: 'Who owns the data?', type: 'longText', status: 'approved', editedByAnalyst: false, approvedBy: 'Bea Lin', approvedAt: '2026-12-05T09:00:00.000Z' },
    ];
  }
  const rows = fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
  fake.add({ id: 'r1', stage: 'assessment', rows, noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never });
  renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
}
const doorFold = async () => (await screen.findAllByText(/What the IT domains need/))[0]!;
const typeDoor = async (user: User, text: string) => {
  await user.click(await doorFold());
  await user.type(await screen.findByRole('textbox', { name: TABLES }), text);
};
const takeAStep = async (user: User) => {
  await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
  await screen.findByText(/Your words, so that you can copy them/);
};

describe('opening the same fold again does not take the words away', () => {
  it('a door answer', async () => {
    const user = userEvent.setup();
    await setup(false);
    holdDoorSave();
    await typeDoor(user, 'Admissions only');
    await takeAStep(user);
    expect(boxText()).toContain('Admissions only');
    await user.click(await doorFold());
    await user.click(await doorFold());
    await screen.findByRole('textbox', { name: TABLES });
    expect(boxText()).toContain('Admissions only');
  });

  it('a follow-up message', async () => {
    const user = userEvent.setup();
    await setup(true);
    await user.click((await screen.findAllByText(/^Follow-ups$/))[0]!);
    await user.click(within(await screen.findByRole('group', { name: 'Approved question: Who owns the data?' })).getByRole('checkbox'));
    await user.type(screen.getByRole('textbox', { name: /Message to the submitter/ }), 'Two more details, please.');
    await takeAStep(user);
    await user.click((await screen.findAllByText(/^Follow-ups$/))[0]!);
    await user.click((await screen.findAllByText(/^Follow-ups$/))[0]!);
    expect(boxText()).toContain('Two more details, please.');
  });
});

describe('a save of the old panel that ends after the page was built again', () => {
  it('succeeds: its words leave the box, also a text with an empty line', async () => {
    const user = userEvent.setup();
    await setup(false);
    const release = holdDoorSave();
    await user.click(await doorFold());
    const box = await screen.findByRole('textbox', { name: TABLES });
    await user.type(box, 'Line one{Enter}{Enter}Line two');
    await takeAStep(user);
    expect(boxText()).toContain('Line two');
    release(true);
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Your words' })).toBeNull());
  });

  it('fails: the words stay', async () => {
    const user = userEvent.setup();
    await setup(false);
    const release = holdDoorSave();
    await typeDoor(user, 'Admissions only');
    await takeAStep(user);
    release(false);
    await new Promise((r) => setTimeout(r, 600));
    expect(boxText()).toContain('Admissions only');
  });

  it('succeeds for one panel only: the other panel with the same words stays', async () => {
    const user = userEvent.setup();
    await setup(true);
    const release = holdDoorSave();
    await typeDoor(user, 'Same words');
    await user.click((await screen.findAllByText(/^Follow-ups$/))[0]!);
    await user.click(within(await screen.findByRole('group', { name: 'Approved question: Who owns the data?' })).getByRole('checkbox'));
    await user.type(screen.getByRole('textbox', { name: /Message to the submitter/ }), 'Same words');
    await takeAStep(user);
    expect(boxText()).toContain('Message to the submitter (follow-ups): Same words');
    release(true);
    await waitFor(() => expect(boxText()).not.toContain('Data intake questions'));
    expect(boxText()).toContain('Message to the submitter (follow-ups): Same words');
  });
});

describe('leaving the page while words are shown to be copied', () => {
  it('asks first, and Stay keeps the box', async () => {
    const user = userEvent.setup();
    await setup(false);
    holdDoorSave();
    await typeDoor(user, 'Admissions only');
    await takeAStep(user);
    await user.click(screen.getAllByRole('link', { name: /Work queue/ })[0]!);
    expect(await screen.findByText(/Leave and lose your text to copy/)).toBeInTheDocument();
    expect(screen.getByText('Your text to copy is not saved.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Stay' }));
    expect(boxText()).toContain('Admissions only');
  });
});
