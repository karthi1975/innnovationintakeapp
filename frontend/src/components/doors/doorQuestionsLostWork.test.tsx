/**
 * AppDoorQuestions: typed work is never lost and a colleague's answer is never overwritten without the conflict dialog
 * (review findings W5, W6, W13). The server's answers move while the person types, so the host here changes the props.
 */
import type { SaveDoorAnswersResponse } from '@intake/shared/api/doors';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { useEffect, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { workspaceDefinition } from '../../test/fakeWorkspaceApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppDoorQuestions, AppExternalFormTracker } from './index.ts';
import type { DoorRequirementView } from '@intake/shared/api/doors';
import type { ExternalFormRequirement } from '@intake/shared/definitions/doors';

const def = withDoorView(workspaceDefinition(), 'sectioned');
const req = requirementView({ requirementId: 'data.intake', kind: 'questions', label: 'Data intake', viewId: 'doorv', actions: { saveAnswers: { allowed: true, reasons: [] } } });
type Props = Parameters<typeof AppDoorQuestions>[0];
type Server = { answers: Record<string, AnswerValue>; answerRevs: Record<string, number> };

const saved = (answerRevs: Record<string, number>): SaveDoorAnswersResponse => ({ savedQuestionIds: [], answerRevs, answersVersion: 2, requirement: req });
const networkDown = () => new AxiosError('Network Error', 'ERR_NETWORK');
const A = () => screen.getByRole('textbox', { name: /Which tables are needed/ }) as HTMLTextAreaElement;
const B = () => screen.getByRole('textbox', { name: /How long is access needed/ }) as HTMLInputElement;

/** Renders the questions over a server state a test can change from outside, as a refetch does. */
function mount(onSave: Props['onSave']) {
  let setServer: (s: Server) => void = () => undefined;
  function Host() {
    const [server, set] = useState<Server>({ answers: { 'strat.problem': 'Nurses re-enter steps.' }, answerRevs: {} });
    useEffect(() => {
      setServer = set;
    }, [set]);
    return <AppDoorQuestions requirement={req} definition={def} viewId="doorv" answers={server.answers} answerRevs={server.answerRevs} audience="staff" onSave={onSave} onReload={vi.fn().mockResolvedValue(undefined)} />;
  }
  renderWithProviders(<Host />);
  return { serverNow: (s: Server) => act(async () => setServer(s)) };
}

describe('AppDoorQuestions: no lost work (W5, W6, W13)', () => {
  it('W5: keeps the revision an unsaved answer was written against when the server answers move, so the save is a conflict', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(saved({ 'dq.a': 1 }));
    const host = mount(onSave);
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'my tables');
    // A colleague answers the same question; the screen reads the answers again while this text is still unsaved.
    await host.serverNow({ answers: { 'strat.problem': 'Nurses re-enter steps.', 'dq.a': 'colleague tables' }, answerRevs: { 'dq.a': 4 } });
    expect(A().value).toBe('my tables');
    await user.tab();
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledWith({ answers: { 'dq.a': 'my tables' }, baseRevs: { 'dq.a': 0 } });
  });

  it('W6: text typed while a save runs stays unsaved and is sent by the next save', async () => {
    const user = userEvent.setup();
    let finish: (r: SaveDoorAnswersResponse) => void = () => undefined;
    const onSave = vi
      .fn()
      .mockImplementationOnce(() => new Promise<SaveDoorAnswersResponse>((res) => (finish = res)))
      .mockResolvedValue(saved({ 'dq.a': 2, 'dq.b': 1 }));
    const host = mount(onSave);
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'first part');
    await user.click(B()); // leaving the box starts the first save
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    await user.click(A());
    await user.type(A(), ' and second part');
    await act(async () => finish(saved({ 'dq.a': 1 })));
    await host.serverNow({ answers: { 'strat.problem': 'Nurses re-enter steps.', 'dq.a': 'first part' }, answerRevs: { 'dq.a': 1 } });
    expect(A().value).toBe('first part and second part');
    // Leaving the box saves what was typed after the first save was sent.
    await user.click(B());
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave).toHaveBeenLastCalledWith({ answers: { 'dq.a': 'first part and second part' }, baseRevs: { 'dq.a': 1 } });
  });

  it('W13: a failed save stays reported, and every later save sends the unsaved answer again until it is saved', async () => {
    const user = userEvent.setup();
    const onSave = vi
      .fn()
      .mockRejectedValueOnce(networkDown())
      .mockResolvedValue(saved({ 'dq.a': 1, 'dq.b': 1 }));
    mount(onSave);
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'important text');
    await user.click(B());
    expect(await screen.findByText('We could not tell whether it was saved.')).toBeInTheDocument();
    // Another answer saves: the failed one is not forgotten, and the error stays until it is saved.
    await user.type(B(), 'A year');
    await user.click(A());
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave).toHaveBeenLastCalledWith({ answers: { 'dq.b': 'A year', 'dq.a': 'important text' }, baseRevs: { 'dq.b': 0, 'dq.a': 0 } });
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was saved.')).toBeNull());
  });
});

describe('AppExternalFormTracker: the version the fields were filled from (W14)', () => {
  const form = {
    id: 'sec.irq', domain: 'security', label: 'IRQ', purpose: 'p', status: 'active', contact: null, source: 'test', kind: 'externalForm',
    settings: { responsible: ['ba'], openIn: ['triage'], blocks: null, appliesWhen: 'always', submitterSees: 'status' },
    system: 'S', formOwner: 'O', ownerContact: null, helpContact: null, formUrl: null, referenceLabel: 'Request number',
    statusOptions: [{ id: 'notStarted', label: 'Not started' }, { id: 'completed', label: 'Completed' }], completeStatusIds: ['completed'], carryOver: [],
  } as ExternalFormRequirement;
  const at = (version: number, extra: Partial<DoorRequirementView> = {}) =>
    requirementView({ requirementId: 'sec.irq', kind: 'externalForm', label: 'IRQ', version, actions: { updateExternalForm: { allowed: true, reasons: [] } }, ...extra });

  it('sends the version of the page it read, even when a newer one has been read since the person started typing', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    let setReq: (r: DoorRequirementView) => void = () => undefined;
    function Host() {
      const [r, set] = useState(at(1));
      useEffect(() => {
        setReq = set;
      }, [set]);
      return <AppExternalFormTracker requirement={r} form={form} questions={def.questions} answers={{}} onSave={onSave} />;
    }
    renderWithProviders(<Host />);
    await user.click(await screen.findByRole('radio', { name: 'Completed' }));
    await user.type(screen.getByLabelText(/Request number/), 'MINE');
    // A colleague saved the form meanwhile and the page read it again: the fields were not filled from that.
    await act(async () => setReq(at(2, { externalForm: { statusId: 'notStarted', reference: 'THEIRS', by: 'Ada Park', at: '2026-01-02T10:00:00.000Z' } })));
    expect(screen.getByLabelText(/Request number/)).toHaveValue('MINE');
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ statusId: 'completed', reference: 'MINE' }, 1));
  });

  it('F9: after a conflict what was typed stays in the boxes, their values are shown, and the person chooses', async () => {
    const user = userEvent.setup();
    const conflict = new AxiosError('c', '409', undefined, {}, { data: { error: { code: 'CONFLICT', message: 'x' } }, status: 409, statusText: '', headers: {}, config: {} as never });
    const onSave = vi.fn().mockRejectedValueOnce(conflict).mockResolvedValue(undefined);
    let setReq: (r: DoorRequirementView) => void = () => undefined;
    function Host() {
      const [r, set] = useState(at(1));
      useEffect(() => {
        setReq = set;
      }, [set]);
      return <AppExternalFormTracker requirement={r} form={form} questions={def.questions} answers={{}} onSave={onSave} describeError={() => 'Someone else changed this just now.'} />;
    }
    renderWithProviders(<Host />);
    await user.click(await screen.findByRole('radio', { name: 'Completed' }));
    await user.type(screen.getByLabelText('Notes'), 'A long note I do not want to lose');
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    await act(async () => setReq(at(2, { externalForm: { statusId: 'notStarted', reference: 'THEIRS', by: 'Ada Park', at: '2026-01-02T10:00:00.000Z' } })));
    expect(await screen.findByText(/Their values: Not started, .*THEIRS/)).toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toHaveValue('A long note I do not want to lose');
    await user.click(screen.getByRole('button', { name: 'Keep mine' }));
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    await waitFor(() => expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ statusId: 'completed', notes: 'A long note I do not want to lose' }), 2));
  });

  /** A host whose save waits for the test to finish it, and whose requirement version the test can move. */
  const gated = () => {
    let finish: () => void = () => undefined;
    const onSave = vi.fn().mockImplementationOnce(() => new Promise<void>((res) => (finish = res))).mockResolvedValue(undefined);
    let setReq: (r: DoorRequirementView) => void = () => undefined;
    function Host() {
      const [r, set] = useState(at(1));
      useEffect(() => {
        setReq = set;
      }, [set]);
      return <AppExternalFormTracker requirement={r} form={form} questions={def.questions} answers={{}} onSave={onSave} />;
    }
    renderWithProviders(<Host />);
    return { onSave, finish: () => act(async () => finish()), setVersion: (v: number) => act(async () => setReq(at(v))) };
  };

  it('text typed while a save runs is kept, is not called saved, and the next save is sent from the version this save made', async () => {
    const user = userEvent.setup();
    const g = gated();
    await user.click(await screen.findByRole('radio', { name: 'Completed' }));
    await user.type(screen.getByLabelText('Notes'), 'first');
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    await waitFor(() => expect(g.onSave).toHaveBeenCalledTimes(1));
    await user.type(screen.getByLabelText('Notes'), ' and typed during the save');
    await g.setVersion(2); // the save's own result is read before it returns
    await g.finish();
    await g.setVersion(2);
    expect(screen.getByLabelText('Notes')).toHaveValue('first and typed during the save');
    expect(screen.queryByText('Saved.')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    await waitFor(() => expect(g.onSave).toHaveBeenCalledTimes(2));
    expect(g.onSave).toHaveBeenLastCalledWith(expect.objectContaining({ notes: 'first and typed during the save' }), 2);
    expect(screen.queryByText(/Someone else saved this form/)).toBeNull();
  });

  it('when the page has read a version newer than the one this save made, the choice is shown instead of overwriting it', async () => {
    const user = userEvent.setup();
    const g = gated();
    await user.click(await screen.findByRole('radio', { name: 'Completed' }));
    await user.type(screen.getByLabelText('Notes'), 'first');
    await user.click(screen.getByRole('button', { name: 'Save status' }));
    await waitFor(() => expect(g.onSave).toHaveBeenCalledTimes(1));
    await user.type(screen.getByLabelText('Notes'), ' more');
    await g.setVersion(3); // this save made 2, and a colleague saved 3
    await g.finish();
    expect(await screen.findByText(/Someone else saved this form/)).toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).toHaveValue('first more');
  });
});

describe('AppDoorQuestions: revisions, order and "Use" (F3, F11, F12)', () => {
  it('F3: a save takes back only the revisions of the questions it sent, so unsaved text keeps the revision it was written against', async () => {
    const user = userEvent.setup();
    // The response carries every question's revision, as the server's does; a colleague has moved A to 5.
    const onSave = vi.fn().mockResolvedValue(saved({ 'dq.a': 5, 'dq.b': 1 }));
    mount(onSave);
    await screen.findByRole('textbox', { name: /Which tables are needed/ });
    fireEvent.change(A(), { target: { value: 'my tables' } }); // typed, not left yet: unsaved
    await user.type(B(), 'A year');
    await user.tab(); // saves B only
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    fireEvent.blur(A());
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave).toHaveBeenLastCalledWith({ answers: { 'dq.a': 'my tables' }, baseRevs: { 'dq.a': 0 } });
  });

  it('F12: saves of one question go one after another, the second with the revision the first returned', async () => {
    const user = userEvent.setup();
    let finish: (r: SaveDoorAnswersResponse) => void = () => undefined;
    const onSave = vi
      .fn()
      .mockImplementationOnce(() => new Promise<SaveDoorAnswersResponse>((res) => (finish = res)))
      .mockResolvedValue(saved({ 'dq.a': 2 }));
    mount(onSave);
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'first');
    await user.click(B()); // first save starts and does not return yet
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    await user.click(A());
    await user.type(A(), ' more');
    await user.click(B()); // second leave, before the first returned
    await new Promise((r) => setTimeout(r, 30));
    expect(onSave).toHaveBeenCalledTimes(1);
    await act(async () => finish(saved({ 'dq.a': 1 })));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave).toHaveBeenLastCalledWith({ answers: { 'dq.a': 'first more' }, baseRevs: { 'dq.a': 1 } });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('F11: text typed while "Use" is in flight is kept, and the person is asked which to keep', async () => {
    const user = userEvent.setup();
    let finish: () => void = () => undefined;
    const onDecide = vi.fn().mockImplementation(
      () =>
        new Promise((res) => {
          finish = () => res({ answerRevs: { 'dq.a': 1 }, answersVersion: 2, suggestion: {} });
        }),
    );
    const ai = {
      suggestions: [{ id: 's1', requirementId: 'data.intake', questionId: 'dq.a', value: 'Encounter table', quote: 'q', status: 'pending' as const }],
      task: { state: 'notStarted' as const },
      onRequest: vi.fn(),
      onDecide,
    };
    renderWithProviders(
      <AppDoorQuestions requirement={req} definition={def} viewId="doorv" answers={{}} answerRevs={{}} audience="staff" onSave={vi.fn().mockResolvedValue(saved({ 'dq.a': 2 }))} onReload={vi.fn().mockResolvedValue({ answerRevs: { 'dq.a': 1 } })} ai={ai} />,
    );
    await user.click(await screen.findByRole('button', { name: /Use suggestion/ }));
    await waitFor(() => expect(onDecide).toHaveBeenCalled());
    fireEvent.change(A(), { target: { value: 'typed meanwhile' } });
    await act(async () => finish());
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Encounter table')).toBeInTheDocument();
    expect(within(dialog).getByText('typed meanwhile')).toBeInTheDocument();
    // The box is behind the open dialog, so it is hidden from screen readers.
    expect(screen.getByRole('textbox', { name: /Which tables are needed/, hidden: true })).toHaveValue('typed meanwhile');
  });

  const conflictOn = (id: string, theirs: string) =>
    new AxiosError('c', '409', undefined, {}, { data: { error: { code: 'CONFLICT', message: 'x', currentAnswers: { [id]: theirs } } }, status: 409, statusText: '', headers: {}, config: {} as never });

  it('Keep mine saves against the revision read after the conflict, and ', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockRejectedValueOnce(conflictOn('dq.a', 'Their tables')).mockResolvedValue(saved({ 'dq.a': 5 }));
    const onReload = vi.fn().mockResolvedValue({ answerRevs: { 'dq.a': 4, 'dq.b': 9 } });
    renderWithProviders(<AppDoorQuestions requirement={req} definition={def} viewId="doorv" answers={{}} answerRevs={{}} audience="staff" onSave={onSave} onReload={onReload} />);
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'Mine');
    await user.tab();
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Keep mine' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave).toHaveBeenLastCalledWith({ answers: { 'dq.a': 'Mine' }, baseRevs: { 'dq.a': 4 } });
  });

  it('R9: when the latest answers cannot be read after Keep mine, the text is not saved, the person is told, and Try again saves it', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockRejectedValueOnce(conflictOn('dq.a', 'Their tables')).mockResolvedValue(saved({ 'dq.a': 5 }));
    const onReload = vi.fn().mockRejectedValueOnce(networkDown()).mockResolvedValue({ answerRevs: { 'dq.a': 4 } });
    renderWithProviders(<AppDoorQuestions requirement={req} definition={def} viewId="doorv" answers={{}} answerRevs={{}} audience="staff" onSave={onSave} onReload={onReload} />);
    await user.type(await screen.findByRole('textbox', { name: /Which tables are needed/ }), 'Mine');
    await user.tab();
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Keep mine' }));
    expect(await screen.findByText(/Your text is not saved yet/)).toBeInTheDocument();
    expect(await screen.findByRole('textbox', { name: /Which tables are needed/ })).toHaveValue('Mine');
    expect(onSave).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave).toHaveBeenLastCalledWith({ answers: { 'dq.a': 'Mine' }, baseRevs: { 'dq.a': 4 } });
    await waitFor(() => expect(screen.queryByText(/Your text is not saved yet/)).toBeNull());
  });
});
