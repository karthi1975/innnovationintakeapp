// DoorWork with the domain brief (ARCH-ai-assistance 2.4 C4, screen S-A4): the context line, the brief, the comparisons with past
// requests and "Add to my sign-off note", all after a draft has run and none of it as an answer.
import type { DoorRequirementView, DraftContextView } from '@intake/shared/api/doors';
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { api } from '../../services/api.ts';
import { briefSuggestion, comparisonSuggestion, FakeDoorsApi, QUESTIONS_REQUIREMENT, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { workspaceDefinition } from '../../test/fakeWorkspaceApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { DoorWork, type DoorWorkProps } from './DoorWork.tsx';

configure({ asyncUtilTimeout: 4000 });

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const allowed = { allowed: true, reasons: [] };
const past = { id: 'p1', reference: 'INN-2026-0003', title: 'Badge printers', stageLabel: 'Decided', outcome: 'Approved' };
const withRefs: DraftContextView = { mode: 'retrieval', reason: 'retrieval', refs: [past] };

let doors: FakeDoorsApi | undefined;
afterEach(() => doors?.uninstall());

function setup(extra: Partial<DoorRequirementView> = {}, onAdd?: (text: string) => void) {
  const def = withDoorView(workspaceDefinition(), 'sectioned');
  const r = requirementView({
    requirementId: 'data.intake',
    domain: 'security',
    kind: 'questions',
    label: 'Data intake questions',
    viewId: 'doorv',
    actions: { saveAnswers: allowed, aiDraft: allowed },
    ...extra,
  });
  doors = new FakeDoorsApi([r]);
  doors.install();
  const definition = { ...def, doorRequirements: [QUESTIONS_REQUIREMENT] } as unknown as DoorWorkProps['definition'];
  const view = renderWithProviders(
    <DoorWork
      submissionId="r1"
      requestName="INN-2026-0007"
      overview={doors.overview}
      definition={definition}
      requestAnswers={{ 'strat.problem': 'Staff wait too long.' }}
      domainLabel="Security"
      onAddToSignOffNote={onAdd}
    />,
  );
  return { ...view, doors };
}
const draft = async (user: ReturnType<typeof userEvent.setup>) => user.click(await screen.findByRole('button', { name: 'Draft answers with AI' }));
const suggestions = () => [
  {
    id: 's1',
    jobId: 'job1',
    task: 'doorDraft' as const,
    questionId: 'dq.a',
    requirementId: 'data.intake',
    proposedValue: 'Admissions tables',
    quote: 'admissions data',
    status: 'pending' as const,
  },
  briefSuggestion('b1', 'data.intake', 'The vendor stores patient notes.', 'stores the notes of each visit'),
  briefSuggestion('b2', 'data.intake', 'Access is for outside staff.', 'contractors will log in'),
  comparisonSuggestion('c1', 'data.intake', {
    requestId: 'p1',
    point: 'Also stored visit notes with a vendor.',
    quoteHere: 'stores the notes of each visit',
    quoteThere: 'keeps visit notes on its servers',
  }),
  comparisonSuggestion('c2', 'data.intake', { requestId: 'p9', point: 'A request this reader may not open.', quoteThere: 'secret words' }),
];

describe('DoorWork: the domain brief, after a draft has run', () => {
  it('shows none of it before a draft has run', async () => {
    setup();
    await screen.findByRole('button', { name: 'Draft answers with AI' });
    expect(screen.queryByText('Brief')).toBeNull();
    expect(screen.queryByText(/Drafted from this request/)).toBeNull();
    expect(screen.queryByText(/Compared with past requests/)).toBeNull();
  });

  it('shows the context line, the brief and the comparisons, labelled as AI drafts, next to the drafted answer; only answers are counted as ready to check', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs });
    d.suggestions = suggestions();
    await draft(user);
    expect(await screen.findByText('Brief')).toBeInTheDocument();
    expect(screen.getByText(/Drafted from this request and past requests Security reviewed\. You can open:/)).toBeInTheDocument();
    expect(screen.getAllByText('Drafted by AI, not checked').length).toBeGreaterThanOrEqual(3);
    expect(within(screen.getByRole('group', { name: 'AI brief point: The vendor stores patient notes.' })).getByText('stores the notes of each visit')).toBeInTheDocument();
    expect(screen.getByText('Compared with past requests (1)')).toBeInTheDocument();
    // The drafted answer is the existing card, and is the only suggestion counted.
    expect(screen.getByRole('group', { name: /AI suggestion for: Which tables are needed/ })).toBeInTheDocument();
    expect(await screen.findByText('1 suggestion is ready to check.')).toBeInTheDocument();
  });

  it('hides a comparison whose request is not in the list of requests this reader may open', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs });
    d.suggestions = suggestions();
    await draft(user);
    await user.click(await screen.findByText(/Compared with past requests/));
    expect(screen.getByText('Also stored visit notes with a vendor.')).toBeInTheDocument();
    expect(screen.getByText('INN-2026-0003 · Badge printers (Decided: Approved)')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/may not open|secret words/);
  });

  it('says "this request only" with the reason when no past request was used, and shows no comparisons', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: { mode: 'direct', reason: 'noMatch', refs: [] } });
    d.suggestions = suggestions().slice(0, 3);
    await draft(user);
    expect(await screen.findByText('Drafted from this request only. No past request was close enough to use.')).toBeInTheDocument();
    expect(screen.queryByText(/Compared with past requests/)).toBeNull();
    expect(screen.getByText('The vendor stores patient notes.')).toBeInTheDocument();
  });

  it('says so when retrieval was used but this reader may open none of the past requests', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: { mode: 'retrieval', reason: 'retrieval', refs: [] } });
    d.suggestions = suggestions();
    await draft(user);
    expect(await screen.findByText('Drafted from this request and past requests Security reviewed. You cannot open any of them, so none are listed.')).toBeInTheDocument();
    expect(screen.queryByText(/Compared with past requests/)).toBeNull();
  });

  it('shows the question beside a brief quote and a comparison quote when the server sent it, and the plain form when it did not', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs });
    d.suggestions = [
      briefSuggestion('b1', 'data.intake', 'The request involves patient information.', 'Yes', 'Will this request involve Protected Health Information (PHI)?'),
      briefSuggestion('b2', 'data.intake', 'Access is for outside staff.', 'contractors will log in'),
      comparisonSuggestion('c1', 'data.intake', { requestId: 'p1', point: 'Also stored notes.', quoteHere: 'Yes', quoteHereLabel: 'Will it store notes?', quoteThere: 'keeps notes', quoteThereLabel: 'What does it do?' }),
    ];
    await draft(user);
    expect(await screen.findByText('From this request, for “Will this request involve Protected Health Information (PHI)?”:')).toBeInTheDocument();
    expect(screen.getByText('From this request:')).toBeInTheDocument();
    await user.click(await screen.findByText(/Compared with past requests/));
    expect(screen.getByText('This request, for “Will it store notes?”:')).toBeInTheDocument();
    expect(screen.getByText('That request, for “What does it do?”:')).toBeInTheDocument();
  });

  it('after a draft with brief points but no drafted answer, says so instead of "nothing to suggest"', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs });
    d.suggestions = suggestions().filter((s) => s.kind !== undefined);
    await draft(user);
    expect(await screen.findByText("No answer could be drafted from the request's own words. The brief above is from the same run.")).toBeInTheDocument();
    expect(screen.queryByText('There was nothing to suggest.')).toBeNull();
  });

  it('after a draft that produced nothing at all, says the AI found nothing it could back with words from this request', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: { mode: 'direct', reason: 'notEnabled', refs: [] } });
    d.suggestions = [];
    await draft(user);
    expect(await screen.findByText('The AI found nothing it could back with words from this request.')).toBeInTheDocument();
  });

  it('says the brief is empty when a draft ran and gave no points', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: { mode: 'direct', reason: 'notEnabled', refs: [] } });
    d.suggestions = suggestions().slice(0, 1);
    await draft(user);
    expect(await screen.findByText('The AI had no points for the brief on this request.')).toBeInTheDocument();
  });

  it('keeps the existing message when AI drafts are not set up, and shows no brief', async () => {
    setup({ actions: { saveAnswers: allowed, aiDraft: { allowed: false, reasons: ['AI drafting is not set up for this door.'] } } });
    expect(await screen.findByText('AI drafting is not set up for this door.')).toBeInTheDocument();
    expect(screen.queryByText('Brief')).toBeNull();
    expect(screen.queryByText(/Drafted from this request/)).toBeNull();
  });

  it('shows the existing failure message, and not an older brief as if it were new, when the draft fails', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs });
    d.suggestions = suggestions();
    const inner = api.defaults.adapter;
    api.defaults.adapter = (config) => {
      if (/ai-draft$/.test(config.url ?? '')) {
        throw new AxiosError(
          'The AI draft could not be made.',
          '503',
          config,
          {},
          { data: { error: { code: 'AI_UNAVAILABLE', message: 'The AI draft could not be made.' } }, status: 503, statusText: '', headers: {}, config },
        );
      }
      return typeof inner === 'function' ? inner(config) : Promise.reject(new Error('no adapter'));
    };
    await draft(user);
    expect(await screen.findByText('Suggestions could not be produced.')).toBeInTheDocument();
    expect(screen.queryByText('Brief')).toBeNull();
    expect(screen.queryByText(/Drafted from this request/)).toBeNull();
    if (inner !== undefined) api.defaults.adapter = inner;
  });

  it('offers no "Add to my sign-off note" when the page gives no sign-off note to add to', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs });
    d.suggestions = suggestions();
    await draft(user);
    await screen.findByText('Brief');
    expect(screen.queryByRole('button', { name: /sign-off note/ })).toBeNull();
  });

  it('Add to my sign-off note passes the text on, and writes nothing: no answer, no suggestion decision, no sign-off', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    const { doors: d } = setup({ draftContext: withRefs }, onAdd);
    d.suggestions = suggestions();
    await draft(user);
    const card = await screen.findByRole('group', { name: 'AI brief point: The vendor stores patient notes.' });
    await user.click(within(card).getByRole('button', { name: /Add to my sign-off note/ }));
    expect(onAdd).toHaveBeenCalledExactlyOnceWith('The vendor stores patient notes.');
    expect(within(card).getByRole('status')).toHaveTextContent('Added to your sign-off note.');
    await user.click(await screen.findByText(/Compared with past requests/));
    await user.click(screen.getByRole('button', { name: /Add to my sign-off note: comparison with INN-2026-0003 Badge printers/ }));
    expect(onAdd).toHaveBeenLastCalledWith('Compared with INN-2026-0003 · Badge printers: Also stored visit notes with a vendor.');
    // The only write is the request for the draft itself.
    expect(d.writes().map((c) => c.path.replace(/^.*\//, ''))).toEqual(['ai-draft']);
    expect(screen.getByRole('textbox', { name: /Which tables are needed/ })).toHaveValue('');
  });

  it('has no accessibility violations with the context line, the brief and the comparisons open', async () => {
    const user = userEvent.setup();
    const { doors: d, container } = setup({ draftContext: withRefs }, () => undefined);
    d.suggestions = suggestions();
    await draft(user);
    await user.click(await screen.findByText(/Compared with past requests/));
    await waitFor(() => expect(screen.getByText('Also stored visit notes with a vendor.')).toBeInTheDocument());
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
