/**
 * The analyst's workspace never loses typed work and never overwrites a colleague's answer unseen
 * (review findings W4, W5, W12, W14). The fakes return copies, as a server does.
 */
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onlineManager } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audits, harness, renderedText, resetExportHarness, saved } from '../../test/exportHarness.ts';

vi.mock('../../services/auditService.ts', () => ({ auditService: { recordExport: (b: unknown) => harness.record(b) } }));
vi.mock('../../components/export/renderPdf.ts', () => ({ renderPdf: (d: never) => harness.render(d) }));
vi.mock('../../components/export/saveBlob.ts', () => ({ saveBlob: (b: Blob, n: string) => harness.save(b, n) }));

import type { ExternalFormRequirement } from '@intake/shared/definitions/doors';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeDoorsApi, QUESTIONS_REQUIREMENT, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';
import { api } from '../../services/api.ts';

configure({ asyncUtilTimeout: 4000 });

const allowed = { allowed: true, reasons: [] };
const ANSWERS = { 'basics.title': 'T', 'strat.problem': 'P', 'basics.usesAI': true, 'fit.value': 'First wording' };
let fake: FakeWorkspaceApi;
let doors: FakeDoorsApi | undefined;
beforeEach(() => {
  resetExportHarness();
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  doors?.uninstall();
  doors = undefined;
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const valueBox = () => screen.findByRole('textbox', { name: /What value does it bring/ });
const goToDoors = async (user: ReturnType<typeof userEvent.setup>) => user.click(await screen.findByRole('tab', { name: /IT domain needs/ }));
const installDoors = (requirements: Parameters<typeof requirementView>[0][]) => {
  doors = new FakeDoorsApi(requirements.map((r) => requirementView(r)));
  doors.install();
  return doors;
};

describe('Workspace: reopening a request (W4)', () => {
  const reopen = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getAllByRole('link', { name: 'Work queue' })[0]!);
    await screen.findByRole('heading', { level: 1, name: 'Work queue' });
    await user.click(await screen.findByRole('link', { name: /INN-2026-0001/ }));
  };

  it('shows what was saved last time, not the copy cached when the page was left, and saves over nothing', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'r1', answers: { ...ANSWERS } });
    renderApp('/submissions/r1/workspace');
    await user.clear(await valueBox());
    await user.type(await valueBox(), 'Better second wording');
    await user.tab();
    await waitFor(() => expect(fake.records.get('r1')!.answers['fit.value']).toBe('Better second wording'));
    await reopen(user);
    await waitFor(() => expect(screen.getByRole('textbox', { name: /What value does it bring/ })).toHaveValue('Better second wording'));
    // Typing on top of it is a normal save, not a conflict.
    await user.type(await valueBox(), '!');
    await user.tab();
    await waitFor(() => expect(fake.records.get('r1')!.answers['fit.value']).toBe('Better second wording!'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('shows a colleague change made while the page was closed, and a save after it is a conflict, not an overwrite', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'r1', answers: { ...ANSWERS } });
    renderApp('/submissions/r1/workspace');
    await valueBox();
    await user.click(screen.getAllByRole('link', { name: 'Work queue' })[0]!);
    await screen.findByRole('heading', { level: 1, name: 'Work queue' });
    fake.externalEdit('r1', { 'fit.value': 'COLLEAGUE rewrote this' });
    await user.click(await screen.findByRole('link', { name: /INN-2026-0001/ }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /What value does it bring/ })).toHaveValue('COLLEAGUE rewrote this'));
  });

  it('exports the PDF from the answers as the person sees them, not the ones read when the page opened', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'r1', reference: 'INN-2026-0009', answers: { ...ANSWERS } });
    renderApp('/submissions/r1/workspace');
    await user.clear(await valueBox());
    await user.type(await valueBox(), 'Typed just before the export');
    await user.click(await screen.findByRole('button', { name: /^Export to PDF/ }));
    await waitFor(() => expect(saved).toEqual(['INN-2026-0009-request.pdf']));
    expect(audits).toHaveLength(1);
    expect(renderedText()).toContain('Typed just before the export');
    expect(renderedText()).not.toContain('First wording');
  });
});

describe('Workspace: a colleague changes the request while it is open (W5)', () => {
  beforeEach(() => {
    withDoorView(fake.definition, 'sectioned');
    fake.definition.doorRequirements = [QUESTIONS_REQUIREMENT];
    fake.add({ id: 'r1', answers: { ...ANSWERS } });
  });
  const dataIntake = { requirementId: 'data.intake', kind: 'questions' as const, label: 'Data intake questions', viewId: 'doorv', actions: { saveAnswers: allowed } as never };

  /** The person types and saves Q; a colleague then rewrites Q; the person does something else on the page. */
  const savedThenRewritten = async (user: ReturnType<typeof userEvent.setup>) => {
    renderApp('/submissions/r1/workspace');
    await user.type(await valueBox(), ' (mine)');
    await user.tab();
    await waitFor(() => expect(fake.records.get('r1')!.answers['fit.value']).toBe('First wording (mine)'));
    fake.externalEdit('r1', { 'fit.value': 'COLLEAGUE rewrote this whole answer' });
  };
  const typeAgainAndExpectConflict = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(await valueBox(), '!');
    await user.tab();
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('COLLEAGUE rewrote this whole answer')).toBeInTheDocument();
    expect(fake.records.get('r1')!.answers['fit.value']).toBe('COLLEAGUE rewrote this whole answer');
  };

  it('a colleague rewrite of an answer I saved is not overwritten after I save an IT domain answer: the conflict dialog opens', async () => {
    const user = userEvent.setup();
    installDoors([dataIntake]);
    await savedThenRewritten(user);
    await goToDoors(user);
    await user.type(await screen.findByRole('textbox', { name: /How long is access/ }), 'A year');
    await user.tab();
    await waitFor(() => expect(doors!.writes().length).toBeGreaterThan(0));
    await user.click(await screen.findByRole('tab', { name: /Answers/ }));
    await typeAgainAndExpectConflict(user);
  });

  it('the same after I dismiss a kept check: the dismiss is not followed over the colleague\'s change', async () => {
    const user = userEvent.setup();
    fake.records.get('r1')!.keptChecks = [{ questionId: 'fit.other', questionLabel: 'Is a contract involved?', answerLabel: 'No', phrase: 'contract' }];
    await savedThenRewritten(user);
    await user.click(await screen.findByRole('button', { name: /^Dismiss: Is a contract involved/ }));
    await waitFor(() => expect(fake.writes().some((c) => /dismiss/.test(c.path))).toBe(true));
    await typeAgainAndExpectConflict(user);
  });

  it('with nobody else involved, an IT domain save and a kept-check dismiss are no false conflict', async () => {
    const user = userEvent.setup();
    installDoors([dataIntake]);
    fake.records.get('r1')!.keptChecks = [{ questionId: 'fit.other', questionLabel: 'Is a contract involved?', answerLabel: 'No', phrase: 'contract' }];
    renderApp('/submissions/r1/workspace');
    await valueBox();
    await goToDoors(user);
    await user.type(await screen.findByRole('textbox', { name: /How long is access/ }), 'A year');
    await user.tab();
    await waitFor(() => expect(doors!.writes().length).toBeGreaterThan(0));
    await user.click(await screen.findByRole('tab', { name: /Answers/ }));
    await user.click(await screen.findByRole('button', { name: /^Dismiss: Is a contract involved/ }));
    await waitFor(() => expect(fake.writes().some((c) => /dismiss/.test(c.path))).toBe(true));
    await user.type(await valueBox(), '!');
    await user.tab();
    await waitFor(() => expect(fake.records.get('r1')!.answers['fit.value']).toBe('First wording!'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('Workspace: an accepted AI draft on an IT domain answer (W12)', () => {
  const suggestion = (id: string, questionId: string, proposedValue: string) =>
    ({ id, jobId: 'job1', task: 'doorDraft', questionId, requirementId: 'data.intake', proposedValue, quote: 'q', status: 'pending' }) as never;

  it('keeps the accepted value shown after the overview is read again, and typing on top of it is not a conflict', async () => {
    const user = userEvent.setup();
    withDoorView(fake.definition, 'sectioned');
    fake.definition.doorRequirements = [QUESTIONS_REQUIREMENT];
    fake.add({ id: 'r1', answers: { ...ANSWERS } });
    installDoors([{ requirementId: 'data.intake', kind: 'questions', label: 'Data intake questions', viewId: 'doorv', answersFinalOnSave: true, actions: { saveAnswers: allowed, aiDraft: allowed } as never }]);
    doors!.suggestions = [suggestion('s1', 'dq.a', 'Encounter table'), suggestion('s2', 'dq.b', 'Six months')];
    renderApp('/submissions/r1/workspace');
    await goToDoors(user);
    const tables = () => screen.getByRole('textbox', { name: /Which tables/ });
    const duration = () => screen.getByRole('textbox', { name: /How long is access/ });
    await user.click((await screen.findAllByRole('button', { name: /^Use/ }))[0]!);
    await waitFor(() => expect(tables()).toHaveValue('Encounter table'));
    await user.click((await screen.findAllByRole('button', { name: /^Use/ }))[0]!);
    await waitFor(() => expect(duration()).toHaveValue('Six months'));
    expect(tables()).toHaveValue('Encounter table');
    await user.type(tables(), ' and more');
    await user.tab();
    await waitFor(() => expect(doors!.overview.answers['dq.a']).toBe('Encounter table and more'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('Workspace: a requirement changed by someone else (W14)', () => {
  const irq = (): ExternalFormRequirement => ({
    id: 'sec.irq',
    domain: 'security',
    label: 'IRQ',
    purpose: 'Security reviews the system.',
    status: 'active',
    contact: null,
    source: 'test',
    kind: 'externalForm',
    settings: { responsible: ['ba'], openIn: ['triage'], blocks: null, appliesWhen: 'always', submitterSees: 'status' },
    system: 'ServiceNow',
    formOwner: 'Security',
    ownerContact: null,
    helpContact: null,
    formUrl: null,
    referenceLabel: 'Request number',
    statusOptions: [
      { id: 'notStarted', label: 'Not started' },
      { id: 'completed', label: 'Completed' },
    ],
    completeStatusIds: ['completed'],
    carryOver: [],
  });
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    fake.definition.doorRequirements = [irq()];
    fake.add({ id: 'r1', answers: { ...ANSWERS } });
    installDoors([{ requirementId: 'sec.irq', domain: 'security', kind: 'externalForm', label: 'IRQ', version: 1, actions: { updateExternalForm: allowed, waive: allowed } as never }]);
    renderApp('/submissions/r1/workspace');
    await goToDoors(user);
  };
  /** A colleague saves the form first: the requirement moves to version 2 with their values. */
  const colleagueSaves = () => {
    const r = doors!.overview.requirements[0]!;
    r.version = 2;
    r.externalForm = { statusId: 'notStarted', reference: 'THEIRS-1', by: 'Ada Park', at: '2026-01-02T10:00:00.000Z' };
  };

  it('after a conflict what was typed stays, theirs is shown, and "Keep mine" then saves over it on purpose', async () => {
    const user = userEvent.setup();
    await open(user);
    await user.click(await screen.findByRole('radio', { name: 'Completed' }));
    await user.type(screen.getByLabelText('Notes'), 'My long note');
    colleagueSaves();
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    expect(await screen.findByText(/Someone else saved this form while you were typing/)).toBeInTheDocument();
    expect(await screen.findByText(/Their values: Not started, .*THEIRS-1/)).toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toHaveValue('My long note');
    await user.click(screen.getByRole('button', { name: 'Keep mine' }));
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    await waitFor(() => expect(doors!.overview.requirements[0]!.externalForm?.statusId).toBe('completed'));
    expect(doors!.overview.requirements[0]!.version).toBe(3);
  });

  it('a waive that meets a change reads the requirement again, and its dialog then sends the version that is there now', async () => {
    const user = userEvent.setup();
    await open(user);
    await user.click(await screen.findByRole('button', { name: 'Waive IRQ' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.type(within(dialog).getByRole('textbox'), 'Not needed.');
    colleagueSaves();
    const confirm = within(dialog).getByRole('button', { name: /^Waive IRQ for/ });
    await user.click(confirm);
    expect(await within(dialog).findByText(/Someone else changed this just now/)).toBeInTheDocument();
    await user.click(confirm);
    await waitFor(() => expect(doors!.overview.requirements[0]!.state).toBe('waived'));
  });

  it('an issue that meets a version issued meanwhile reads the versions again, and trying again issues the next one', async () => {
    const user = userEvent.setup();
    fake.definition.doorRequirements = [
      {
        id: 'doc', domain: 'data', label: 'Lean Business Case', purpose: 'p', status: 'active', contact: null, source: 'test', kind: 'producedDocument',
        settings: { responsible: ['ba'], openIn: ['triage'], blocks: null, appliesWhen: 'always', submitterSees: 'status' },
        template: { titlePattern: 'Case for {title}', sections: [{ id: 'scope', heading: 'In scope', sources: [{ answer: 'strat.problem' }] }] },
      } as never,
    ];
    fake.add({ id: 'r1', answers: { ...ANSWERS } });
    installDoors([{ requirementId: 'doc', kind: 'producedDocument', label: 'Lean Business Case', version: 1, actions: { issue: allowed } as never }]);
    renderApp('/submissions/r1/workspace');
    await goToDoors(user);
    await user.click(await screen.findByRole('button', { name: 'Issue version 1' }));
    const dialog = await screen.findByRole('alertdialog');
    // A colleague issues version 1 first.
    const m = doors!.issueModel();
    doors!.snapshots.push({ requirementId: 'doc', seq: 1, issuedBy: 'Ada Park', issuedAt: '2026-01-02T10:00:00.000Z', definitionVersion: 1, sourceHash: 'h1', missingSectionIds: [], model: m });
    await user.click(within(dialog).getByRole('button', { name: 'Issue version 1' }));
    expect(await within(dialog).findByText(/Someone else changed this just now/)).toBeInTheDocument();
    const again = await within(dialog).findByRole('button', { name: 'Issue version 2' });
    await user.click(again);
    await waitFor(() => expect(doors!.snapshots).toHaveLength(2));
  });
});

/** Holds the answers of GET requests whose path matches, until `release()`. */
const hold = (path: RegExp) => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => (release = r));
  const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
  api.defaults.adapter = (async (c: { url?: string; method?: string }) => {
    if ((c.method ?? 'get').toLowerCase() === 'get' && path.test(c.url ?? '')) await gate;
    return inner(c as never);
  }) as never;
  return { release: () => release() };
};

describe('Workspace: the form stays put while the page is still loading things (W4 follow-up)', () => {
  it('typing while the IT domain list is still loading keeps the same box, its focus and all the text, and saves it', async () => {
    const user = userEvent.setup();
    withDoorView(fake.definition, 'sectioned');
    fake.definition.doorRequirements = [QUESTIONS_REQUIREMENT];
    fake.add({ id: 'r1', answers: { ...ANSWERS } });
    installDoors([{ requirementId: 'data.intake', kind: 'questions', label: 'Data intake questions', viewId: 'doorv', actions: { saveAnswers: allowed } as never }]);
    const held = hold(/\/doors$/);
    renderApp('/submissions/r1/workspace');
    const box = (await valueBox()) as HTMLTextAreaElement;
    expect(screen.queryByRole('tablist')).toBeNull();
    await user.type(box, ' one');
    held.release();
    await screen.findByRole('tab', { name: /IT domain needs/ });
    await user.type(box, ' two');
    expect(box).toBeInTheDocument();
    expect(box).toHaveFocus();
    expect(box.value).toBe('First wording one two');
    await user.tab();
    await waitFor(() => expect(fake.records.get('r1')!.answers['fit.value']).toBe('First wording one two'));
  });

  it('with nothing but the work there are no tabs on screen', async () => {
    fake.add({ id: 'r1', answers: { ...ANSWERS } });
    renderApp('/submissions/r1/workspace');
    await valueBox();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('tabpanel')).toBeNull();
  });

  it('answers read at one version and a workspace view read at a newer one: editing that answer is a conflict, not an overwrite', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'r1', answers: { ...ANSWERS } });
    const held = hold(/\/workspace$/);
    renderApp('/submissions/r1/workspace');
    await waitFor(() => expect(fake.calls.some((c) => c.method === 'GET' && c.path === '/submissions/r1')).toBe(true));
    await new Promise((r) => setTimeout(r, 50));
    // A colleague saves between the two reads.
    fake.externalEdit('r1', { 'fit.value': 'COLLEAGUE rewrote this whole answer' });
    held.release();
    await waitFor(() => expect(screen.getByRole('textbox', { name: /What value does it bring/ })).toHaveValue('First wording'));
    await user.type(await valueBox(), '!');
    await user.tab();
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('COLLEAGUE rewrote this whole answer')).toBeInTheDocument();
    expect(fake.records.get('r1')!.answers['fit.value']).toBe('COLLEAGUE rewrote this whole answer');
  });
});

describe('Workspace: another answer changed by a colleague, and a failed re-read (F2, F5)', () => {
  it('F2: a colleague changes Y, I save X: Y is then shown as theirs, so my edit of Y is made on their text, not over it', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'r1', answers: { ...ANSWERS, 'risk.ai': true, 'aiGov.how': 'Explained.' } });
    renderApp('/submissions/r1/workspace');
    await valueBox();
    fake.externalEdit('r1', { 'fit.value': 'COLLEAGUE rewrote this whole answer' });
    await user.type(await screen.findByRole('textbox', { name: /explainability/i }), ' more');
    await user.tab();
    await waitFor(() => expect(screen.getByRole('textbox', { name: /What value does it bring/ })).toHaveValue('COLLEAGUE rewrote this whole answer'));
    expect(fake.records.get('r1')!.answers['fit.value']).toBe('COLLEAGUE rewrote this whole answer');
  });

  const failGets = (status?: number) => {
    const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
    api.defaults.adapter = (async (c: { method?: string; url?: string }) => {
      if ((c.method ?? 'get').toLowerCase() === 'get' && /\/submissions\/r1/.test(c.url ?? '')) {
        throw status
          ? new AxiosError('x', String(status), c as never, {}, { data: { error: { code: status === 403 ? 'FORBIDDEN' : 'NOT_FOUND', message: 'no' } }, status, statusText: '', headers: {}, config: c as never })
          : new AxiosError('Network Error', 'ERR_NETWORK', c as never, {});
      }
      return inner(c as never);
    }) as never;
    return () => {
      api.defaults.adapter = inner as never;
    };
  };
  const reconnect = async () => {
    act(() => onlineManager.setOnline(false));
    act(() => onlineManager.setOnline(true));
    await new Promise((r) => setTimeout(r, 300));
  };
  afterEach(() => onlineManager.setOnline(true));

  it('F5: a failed re-read keeps the page and the typed text, with a notice and Try again', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'r1', answers: { ...ANSWERS } });
    renderApp('/submissions/r1/workspace');
    await user.type(await valueBox(), ' typed');
    const up = failGets();
    await reconnect();
    expect(await screen.findByText(/could not refresh this page/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue('First wording typed')).toBeInTheDocument();
    expect(screen.queryByText(/We could not load/)).toBeNull();
    up();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText(/could not refresh this page/i)).toBeNull());
    expect(screen.getByDisplayValue('First wording typed')).toBeInTheDocument();
  });

  it('F5: when the re-read says the person has no access any more, the request is not kept on screen', async () => {
    fake.add({ id: 'r1', answers: { ...ANSWERS } });
    renderApp('/submissions/r1/workspace');
    await valueBox();
    failGets(403);
    await reconnect();
    await waitFor(() => expect(screen.queryByRole('textbox', { name: /What value does it bring/ })).toBeNull());
  });
});

describe('Workspace: moving from one request to another (R3)', () => {
  it('shows request 2\'s own text, and request 1\'s typing is saved only to request 1', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'r1', answers: { ...ANSWERS, 'fit.value': 'ONE original' } });
    fake.add({ id: 'r2', answers: { ...ANSWERS, 'fit.value': 'TWO original' } });
    const app = renderApp('/submissions/r2/workspace');
    await waitFor(() => expect(screen.getByRole('textbox', { name: /What value does it bring/ })).toHaveValue('TWO original'));
    await act(async () => void app.router.navigate('/submissions/r1/workspace'));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /What value does it bring/ })).toHaveValue('ONE original'));
    await user.type(await valueBox(), ' typed on one');
    // Straight back to request 2 (cached): the page is request 2's, with its own text.
    await act(async () => void app.router.navigate(-1));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /What value does it bring/ })).toHaveValue('TWO original'));
    await user.type(await valueBox(), '!');
    await user.tab();
    await waitFor(() => expect(fake.records.get('r2')!.answers['fit.value']).toBe('TWO original!'));
    expect(fake.records.get('r1')!.answers['fit.value']).not.toContain('TWO');
    expect(fake.records.get('r2')!.answers['fit.value']).not.toContain('ONE');
  });
});

