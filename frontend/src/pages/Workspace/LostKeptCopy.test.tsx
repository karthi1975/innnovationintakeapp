// A step that was taken changes the stage and the page is built again. What was typed and not sent in the page's panels (a door answer, the
// follow-up message, the summary edit) is shown in "Your words" to copy, with the name of its place, and is not lost although the notice says
// "What you wrote stays." What a step has sent is not shown as unsent. Without a rebuild (the same stage) these boxes keep their words.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeAiStaffApi } from '../../test/fakeAiStaffApi.ts';
import { FakeDoorsApi, QUESTIONS_REQUIREMENT, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { api } from '../../services/api.ts';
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

type User = ReturnType<typeof userEvent.setup>;
const LOST = 'We could not tell whether it was done.';
const routed = () => fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
const open = async (stage = 'assessment') => {
  fake.add({ id: 'r1', stage, rows: routed(), noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never });
  renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
};
const turnOn = (kind: 'followUps' | 'committeeSummary', stages: string[]) => {
  fake.definition.aiTasks = [...fake.definition.aiTasks, { kind, roles: ['ba', 'admin'], stages, sourceViewIds: [] }];
};
/** A step is taken and its answer is lost: the stage moves on (the form of this stage is gone after the Reload). */
async function takeAStep(user: User) {
  undos.push(loseNextWrite(true));
  await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
  await screen.findByText(LOST);
}
const words = async () => {
  await screen.findByText(/Your words, so that you can copy them/);
  return (screen.getByRole('textbox', { name: 'Your words' }) as HTMLTextAreaElement).value;
};

describe('after a taken step the page is built again, and the words of the panels are shown to copy', () => {
  it('a held door answer, with the name of its panel and question', async () => {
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
    const box = await screen.findByRole('textbox', { name: /Which tables are needed/ });
    await takeAStep(user);
    await user.type(box, 'Admissions only');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    const text = await words();
    expect(text).toContain('Data intake questions');
    expect(text).toContain('Which tables are needed');
    expect(text).toContain('Admissions only');
  });

  it('a typed follow-up message', async () => {
    const user = userEvent.setup();
    turnOn('followUps', ['assessment']);
    ai.followUps.followUps = [
      { id: 'fu.1', label: 'Who owns the data?', type: 'longText', status: 'approved', editedByAnalyst: false, approvedBy: 'Bea Lin', approvedAt: '2026-12-05T09:00:00.000Z' },
    ];
    await open();
    await user.click((await screen.findAllByText(/^Follow-ups$/))[0]!);
    await user.click(within(await screen.findByRole('group', { name: 'Approved question: Who owns the data?' })).getByRole('checkbox'));
    await user.type(screen.getByRole('textbox', { name: /Message to the submitter/ }), 'Two more details, please.');
    await takeAStep(user);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    const text = await words();
    expect(text).toContain('Message to the submitter');
    expect(text).toContain('Two more details, please.');
  });

  it('a summary edit', async () => {
    const user = userEvent.setup();
    turnOn('committeeSummary', ['assessment']);
    await open();
    await user.click((await screen.findAllByText(/^Summary$/))[0]!);
    await user.click(await screen.findByRole('button', { name: 'Draft the committee summary with AI' }));
    await user.click(await screen.findByRole('button', { name: 'Edit the summary' }));
    const box = await screen.findByRole('textbox', { name: 'Your summary' });
    await user.clear(box);
    await user.type(box, 'My own summary.');
    await takeAStep(user);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    const text = await words();
    expect(text).toContain('committee summary');
    expect(text).toContain('My own summary.');
  });

  it('the follow-up message that was itself the step taken is not shown as unsent', async () => {
    const user = userEvent.setup();
    turnOn('followUps', ['assessment']);
    ai.followUps.followUps = [
      { id: 'fu.1', label: 'Who owns the data?', type: 'longText', status: 'approved', editedByAnalyst: false, approvedBy: 'Bea Lin', approvedAt: '2026-12-05T09:00:00.000Z' },
    ];
    await open();
    await user.click((await screen.findAllByText(/^Follow-ups$/))[0]!);
    await user.click(within(await screen.findByRole('group', { name: 'Approved question: Who owns the data?' })).getByRole('checkbox'));
    await user.type(screen.getByRole('textbox', { name: /Message to the submitter/ }), 'Two more details, please.');
    undos.push(loseNextWrite(true));
    await user.click(screen.getByRole('button', { name: /^Send 1 question to the submitter/ }));
    await screen.findByText(LOST);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    expect(screen.queryByRole('textbox', { name: 'Your words' })).toBeNull();
  });
});

describe('the same stage: a Reload does not rebuild the page, so the edits stay in their boxes', () => {
  async function lostQuietWrite(user: User) {
    undos.push(loseNextWrite(false));
    await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
    await screen.findByText(LOST);
  }

  it('the summary edit', async () => {
    const user = userEvent.setup();
    turnOn('committeeSummary', ['assessment']);
    await open();
    await user.click((await screen.findAllByText(/^Summary$/))[0]!);
    await user.click(await screen.findByRole('button', { name: 'Draft the committee summary with AI' }));
    await user.click(await screen.findByRole('button', { name: 'Edit the summary' }));
    const box = await screen.findByRole('textbox', { name: 'Your summary' });
    await user.clear(box);
    await user.type(box, 'My own summary.');
    await lostQuietWrite(user);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    expect(screen.getByRole('textbox', { name: 'Your summary' })).toHaveValue('My own summary.');
  });
});

describe('a door answer that was saved at the same moment the step was taken', () => {
  it('is saved, so it is not shown as unsent after the page is built again', async () => {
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
    await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
    await waitFor(() => expect(fake.writes().some((w) => /transitions/.test(w.path))).toBe(true));
    await waitFor(() => expect(doors!.writes().length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 500));
    expect(screen.queryByRole('textbox', { name: 'Your words' })).toBeNull();
  });

  it('a save that ends only after the page was built again takes the words out of the box', async () => {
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
    // The door's save is held on its way, and goes through when `release` is called.
    const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    api.defaults.adapter = (async (c: { method?: string; url?: string }) => {
      if ((c.method ?? 'get').toLowerCase() === 'patch' && /requirements|doors/.test(c.url ?? '')) await gate;
      return inner(c as never);
    }) as never;
    undos.push(() => {
      api.defaults.adapter = inner as never;
    });
    await open();
    await user.click((await screen.findAllByText(/What the IT domains need/))[0]!);
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'Admissions only');
    await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
    expect((await words()).toString()).toContain('Admissions only');
    release();
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Your words' })).toBeNull());
  });
});
