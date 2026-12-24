import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeDoorsApi, QUESTIONS_REQUIREMENT, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const allowed = { allowed: true, reasons: [] };
let fake: FakeWorkspaceApi;
let doors: FakeDoorsApi;
beforeEach(() => {
  fake = new FakeWorkspaceApi();
  fake.install();
  withDoorView(fake.definition, 'sectioned');
  fake.definition.doorRequirements = [QUESTIONS_REQUIREMENT];
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  doors?.uninstall();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const dataIntake = (extra: Parameters<typeof requirementView>[0] extends infer P ? Partial<P> : never = {}) =>
  requirementView({
    requirementId: 'data.intake',
    kind: 'questions',
    label: 'Data intake questions',
    viewId: 'doorv',
    actions: {
      saveAnswers: allowed,
      waive: allowed,
      unwaive: { allowed: false, reasons: ['Not waived.'] },
    },
    ...extra,
  });
const open = async (requirements = [dataIntake()]) => {
  fake.add({ id: 'r1' });
  doors = new FakeDoorsApi(requirements);
  doors.install();
  const app = renderApp('/submissions/r1/workspace');
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  return app;
};
const goToDoors = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click((await screen.findAllByText(/What the IT domains need/))[0]!);
};

describe('Workspace: IT domain needs', () => {
  it('has no tab and no extra call result on screen when the request has no door requirements', async () => {
    fake.add({ id: 'r1' });
    renderApp('/submissions/r1/workspace');
    await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
    await screen.findByRole('textbox', { name: /What value does it bring/ });
    expect(screen.queryByText(/IT domains need/)).toBeNull();
    expect(screen.queryByText(/IT domains need/)).toBeNull();
  });

  it('has no tab when the overview is an empty list either', async () => {
    await open([]);
    await screen.findByRole('textbox', { name: /What value does it bring/ });
    await waitFor(() => expect(doors.calls.some((c) => c.method === 'GET' && c.path.endsWith('/doors'))).toBe(true));
    expect(screen.queryByText(/IT domains need/)).toBeNull();
  });

  it('adds the tab with a count, keeps the answers tab as it was, and lists each requirement with its state in words', async () => {
    const user = userEvent.setup();
    await open([
      dataIntake(),
      requirementView({
        requirementId: 'sec.hecvat',
        kind: 'requiredDocument',
        label: 'HECVAT',
        state: 'notOpenYet',
        reason: 'Opens at In domain review',
      }),
    ]);
    const tab = (await screen.findAllByText(/What the IT domains need/))[0]!.closest('summary')!;
    expect(tab).toHaveTextContent('2');
    expect(await screen.findByRole('textbox', { name: /What value does it bring/ })).toBeInTheDocument();
    await goToDoors(user);
    const list = await screen.findByRole('list', {
      name: 'What the IT domains need',
    });
    expect(within(list).getByText('Not started')).toBeInTheDocument();
    expect(within(list).getByText('Not open yet')).toBeInTheDocument();
    expect(within(list).getByText('Opens at In domain review')).toBeInTheDocument();
    // A document that is not open yet shows no upload, only the reason; the old "not available yet" line is gone.
    expect(within(list).queryByText('Uploading files is not available yet')).toBeNull();
    expect(within(list).queryByRole('button', { name: /Choose a file/ })).toBeNull();
    expect(await axe(document.body, noContrast)).toHaveNoViolations();
  });

  it('shows the earlier answer read only and saves a door answer with its revision', async () => {
    const user = userEvent.setup();
    await open();
    await goToDoors(user);
    const region = await screen.findByRole('region', {
      name: 'From your request',
    });
    expect(within(region).getByText('Nurses re-enter the same steps in three systems.')).toBeInTheDocument();
    const box = await screen.findByRole('textbox', {
      name: /Which tables are needed/,
    });
    await user.type(box, 'Admissions');
    await user.tab();
    await waitFor(() =>
      expect(doors.writes().find((c) => c.method === 'PATCH')?.body).toMatchObject({
        requirementId: 'data.intake',
        answers: { 'dq.a': 'Admissions' },
        baseRevs: { 'dq.a': 0 },
      }),
    );
  });

  it('opens the conflict dialog when someone else changed the same door answer', async () => {
    const user = userEvent.setup();
    await open();
    doors.conflictOn = { questionId: 'dq.a', theirs: 'Their tables' };
    await goToDoors(user);
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'Mine');
    await user.tab();
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Their tables')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Keep mine' }));
    await waitFor(() => expect(doors.overview.answers['dq.a']).toBe('Mine'));
  });

  it('waives with a reason, naming the requirement and the request, and shows the waiver and its undo', async () => {
    const user = userEvent.setup();
    await open();
    await goToDoors(user);
    await user.click(
      await screen.findByRole('button', {
        name: 'Waive Data intake questions',
      }),
    );
    const dialog = await screen.findByRole('alertdialog');
    const confirm = within(dialog).getByRole('button', {
      name: /Waive Data intake questions for INN-2026-0001/,
    });
    await user.click(confirm);
    expect(await within(dialog).findByText('A reason is required.')).toBeInTheDocument();
    expect(doors.writes()).toHaveLength(0);
    await user.type(within(dialog).getByRole('textbox'), 'No data is needed.');
    await user.click(confirm);
    expect(await screen.findByText(/Waived by Bea Lin.*“No data is needed\.”/)).toBeInTheDocument();
    expect(doors.writes()[0]).toMatchObject({
      method: 'POST',
      body: { reason: 'No data is needed.', expectedVersion: 0 },
    });
    expect(
      await screen.findByRole('button', {
        name: 'Undo the waiver of Data intake questions',
      }),
    ).toBeInTheDocument();
  });

  it('drafts answers with AI as suggestions to decide, never as answers', async () => {
    const user = userEvent.setup();
    await open([dataIntake({ actions: { saveAnswers: allowed, aiDraft: allowed } })]);
    doors.suggestions = [
      {
        id: 's1',
        jobId: 'job1',
        task: 'doorDraft',
        questionId: 'dq.a',
        requirementId: 'data.intake',
        proposedValue: 'Admissions tables',
        quote: 'admissions data',
        status: 'pending',
      },
    ];
    await goToDoors(user);
    await user.click(await screen.findByRole('button', { name: 'Draft answers with AI' }));
    const card = await screen.findByRole('group', {
      name: /AI suggestion for: Which tables are needed/,
    });
    expect(screen.getByRole('textbox', { name: /Which tables are needed/ })).toHaveValue('');
    await user.click(within(card).getByRole('button', { name: /Use suggestion/ }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /Which tables are needed/ })).toHaveValue('Admissions tables'));
    expect(doors.writes().some((c) => /ai-suggestions\/s1\/decision$/.test(c.path))).toBe(true);
  });
});
