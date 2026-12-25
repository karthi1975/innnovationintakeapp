// DoorWork with the domain brief (ARCH-ai-assistance 2.4 C4, screen S-A4): the context line, the brief, the comparisons with past
// requests and "Add to my sign-off note", all after a draft has run and none of it as an answer.
import type { DoorRequirementView, DraftContextView } from '@intake/shared/api/doors';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { api } from '../../services/api.ts';
import { rulesFor } from '../../test/cssOf.ts';
import { briefSuggestion, comparisonSuggestion, FakeDoorsApi, QUESTIONS_REQUIREMENT, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { workspaceDefinition } from '../../test/fakeWorkspaceApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { mediaQuery } from '../../theme/density.ts';
import { EvidenceProvider, RequestTextProvider, useEvidence, type RequestAnswer } from '../evidence/index.ts';
import { DoorWork, type DoorWorkProps } from './DoorWork.tsx';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const allowed = { allowed: true, reasons: [] };
const past = { id: 'p1', reference: 'INN-2026-0003', title: 'Badge printers', stageLabel: 'Decided', outcome: 'Approved' };
const withRefs: DraftContextView = { mode: 'retrieval', reason: 'retrieval', refs: [past] };

let doors: FakeDoorsApi | undefined;
afterEach(() => {
  doors?.uninstall();
  vi.unstubAllGlobals();
});

// The review desk: the request's answers, and the one place that remembers which claim is being shown.
const ANSWERS: RequestAnswer[] = [
  { questionId: 'q.notes', label: 'What will the vendor do?', text: 'The vendor stores the notes of each visit, and contractors will log in.' },
  { questionId: 'q.a', label: 'Uses patient data?', text: 'Yes' },
  { questionId: 'q.b', label: 'Stored in the cloud?', text: 'Yes' },
];
function Shown() {
  const ev = useEvidence();
  return (
    <>
      <p data-testid="shown">{ev?.active ? `${ev.active.claimId}|${ev.active.questionId ?? ''}` : 'none'}</p>
      <button type="button" onClick={() => ev?.show({ claimId: 'elsewhere', quote: 'Yes', questionId: 'q.a' })}>
        Show another claim
      </button>
    </>
  );
}
const Desk = ({ children }: { children: ReactNode }) => (
  <RequestTextProvider answers={ANSWERS}>
    <EvidenceProvider>
      <Shown />
      {children}
    </EvidenceProvider>
  </RequestTextProvider>
);
const twoPanes = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === mediaQuery.desk, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
const posted = (d: FakeDoorsApi) => d.writes().filter((c) => /ai-draft$/.test(c.path)).length;

function setup(extra: Partial<DoorRequirementView> = {}, onAdd?: (text: string) => void, opts: { look?: 'desk'; desk?: boolean } = {}) {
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
  const work = (
    <DoorWork
      submissionId="r1"
      requestName="INN-2026-0007"
      overview={doors.overview}
      definition={definition}
      requestAnswers={{ 'strat.problem': 'Staff wait too long.' }}
      domainLabel="Security"
      onAddToSignOffNote={onAdd}
      {...(opts.look ? { look: opts.look } : {})}
    />
  );
  const view = renderWithProviders(opts.desk ? <Desk>{work}</Desk> : work);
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
    expect(screen.getAllByText('AI draft, not checked').length).toBeGreaterThanOrEqual(3);
    expect(within(screen.getByRole('group', { name: 'AI draft for: The vendor stores patient notes.' })).getByText('stores the notes of each visit')).toBeInTheDocument();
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

  it('after a draft with brief points but no drafted answer, says where the brief is instead of "nothing to suggest"', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs });
    d.suggestions = suggestions().filter((s) => s.kind !== undefined);
    await draft(user);
    expect(await screen.findByText('No answer could be drafted. The brief is below.')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/brief above/);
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
    const card = await screen.findByRole('group', { name: 'AI draft for: The vendor stores patient notes.' });
    await user.click(within(card).getByRole('button', { name: /Add to my sign-off note/ }));
    expect(onAdd).toHaveBeenCalledExactlyOnceWith('The vendor stores patient notes.');
    expect(within(card).getByRole('status')).toHaveTextContent('Added. The person who made the request can read your comment once you sign off.');
    await user.click(await screen.findByText(/Compared with past requests/));
    await user.click(screen.getByRole('button', { name: /Add to my sign-off note: comparison with INN-2026-0003 Badge printers/ }));
    // The requester reads the sign-off note, so it does not name the other request.
    expect(onAdd).toHaveBeenLastCalledWith('Compared with a past request: Also stored visit notes with a vendor.');
    expect(onAdd).not.toHaveBeenLastCalledWith(expect.stringMatching(/INN-2026-0003|Badge printers/));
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

describe('DoorWork: the brief is below the questions', () => {
  it('draws the questions first and then the context line, the brief and the comparisons, so a finished brief never pushes a box down', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs });
    d.suggestions = suggestions();
    await draft(user);
    const brief = await screen.findByText('Brief');
    const box = screen.getByRole('textbox', { name: /Which tables are needed/ });
    const lastBox = screen.getByRole('textbox', { name: /How long is access needed/ });
    const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(box, brief)).toBe(true);
    expect(follows(lastBox, brief)).toBe(true);
    expect(follows(lastBox, screen.getByText(/Drafted from this request and past requests Security reviewed/))).toBe(true);
    expect(follows(brief, screen.getByText(/Compared with past requests/))).toBe(true);
  });

  it('is the same with the desk look on', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs }, undefined, { look: 'desk' });
    d.suggestions = suggestions();
    await draft(user);
    const brief = await screen.findByText('Brief');
    const lastBox = screen.getByRole('textbox', { name: /How long is access needed/ });
    expect(Boolean(lastBox.compareDocumentPosition(brief) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });
});

describe('DoorWork look="desk"', () => {
  const found = (id: string, text: string, quote: string, label: string, qid: string) => briefSuggestion(id, 'data.intake', text, quote, label, qid);
  const deskSuggestions = () => [
    found('b1', 'The vendor stores patient notes.', 'stores the notes of each visit', 'What will the vendor do?', 'q.notes'),
    found('b2', 'Patient data is used.', 'Yes', 'Stored in the cloud?', 'q.b'),
    briefSuggestion('b3', 'data.intake', 'There is a hidden risk.', 'a sentence that was taken out'),
    comparisonSuggestion('c1', 'data.intake', {
      requestId: 'p1',
      point: 'Also stored visit notes with a vendor.',
      quoteHere: 'stores the notes of each visit',
      quoteHereLabel: 'What will the vendor do?',
      quoteHereQuestionId: 'q.notes',
      quoteThere: 'keeps visit notes on its servers',
    }),
  ];
  const shown = () => screen.getByTestId('shown');
  // The comparison also quotes these words, so a button is looked for inside the card it belongs to.
  const showIn = async (text: string) => within(await screen.findByRole('group', { name: `AI draft for: ${text}` })).getByRole('button', { name: /^Show in the request/ });

  it('one press on "Show in the request" shows the words, in the answer the server named when the same words are in two answers', async () => {
    twoPanes();
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs }, undefined, { look: 'desk', desk: true });
    d.suggestions = deskSuggestions();
    await draft(user);
    await user.click(await showIn('The vendor stores patient notes.'));
    expect(shown()).toHaveTextContent('b1|q.notes');
    await user.click(await showIn('Patient data is used.'));
    expect(shown()).toHaveTextContent('b2|q.b');
    await user.click(await screen.findByText(/Compared with past requests/));
    const comparison = screen.getByRole('group', { name: 'AI draft for: comparison with INN-2026-0003 Badge printers' });
    await user.click(within(comparison).getByRole('button', { name: /^Show in the request/ }));
    expect(shown()).toHaveTextContent('c1|q.notes');
    // The other request's words never open in this request.
    expect(within(comparison).getAllByRole('button', { name: /Shown? in the request/ })).toHaveLength(1);
  });

  it('says how many AI points were left out when the draft context has a count, and says nothing for none', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: { ...withRefs, leftOut: 2 } }, undefined, { look: 'desk', desk: true });
    d.suggestions = deskSuggestions();
    await draft(user);
    expect(await screen.findByText('2 AI points were left out because the words they quoted could not be found.')).toBeInTheDocument();
  });

  it('says nothing about left-out points with no count', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs }, undefined, { look: 'desk', desk: true });
    d.suggestions = deskSuggestions();
    await draft(user);
    await screen.findByText('Brief');
    expect(document.body.textContent).not.toMatch(/left out/);
  });

  it('words that are gone: Add is unavailable with the reason tied to it, and "Draft again" asks for a new draft', async () => {
    twoPanes();
    const user = userEvent.setup();
    const onAdd = vi.fn();
    const { doors: d } = setup({ draftContext: withRefs }, onAdd, { look: 'desk', desk: true });
    d.suggestions = deskSuggestions();
    await draft(user);
    const card = await screen.findByRole('group', { name: 'AI draft for: There is a hidden risk.' });
    const sentence = within(card).getByText('These words are no longer in the request, so this point cannot be added.');
    const add = within(card).getByRole('button', { name: /^Add to my sign-off note/ });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(add.getAttribute('aria-describedby')).toBe(sentence.id);
    await user.click(add);
    expect(onAdd).not.toHaveBeenCalled();
    expect(posted(d)).toBe(1);
    await user.click(within(card).getByRole('button', { name: 'Draft again' }));
    await waitFor(() => expect(posted(d)).toBe(2));
  });

  it('shows the same words as plain "no longer in the request" with no Add, where nothing can be added', async () => {
    twoPanes();
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs }, undefined, { look: 'desk', desk: true });
    d.suggestions = deskSuggestions();
    await draft(user);
    const card = await screen.findByRole('group', { name: 'AI draft for: There is a hidden risk.' });
    expect(within(card).getByText('These words are no longer in the request.')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: /sign-off note/ })).toBeNull();
    expect(within(card).getByRole('button', { name: 'Draft again' })).toBeInTheDocument();
  });

  it('offers no "Draft again" where a draft may not be made', async () => {
    twoPanes();
    const { doors: d } = setup({ draftContext: withRefs, actions: { saveAnswers: allowed, aiDraft: { allowed: false, reasons: ['Someone else is drafting.'] } } }, vi.fn(), { look: 'desk', desk: true });
    d.suggestions = deskSuggestions();
    const card = await screen.findByRole('group', { name: 'AI draft for: There is a hidden risk.' });
    expect(within(card).getByText('These words are no longer in the request, so this point cannot be added.')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Draft again' })).toBeNull();
  });

  it('a new draft clears the claim that is shown, because that point is retired; a claim from elsewhere stays', async () => {
    twoPanes();
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs }, undefined, { look: 'desk', desk: true });
    d.suggestions = deskSuggestions();
    await draft(user);
    await user.click(await showIn('The vendor stores patient notes.'));
    expect(shown()).toHaveTextContent('b1|q.notes');
    await user.click(screen.getByRole('button', { name: 'Draft answers with AI' }));
    await waitFor(() => expect(shown()).toHaveTextContent('none'));
    await user.click(screen.getByRole('button', { name: 'Show another claim' }));
    expect(shown()).toHaveTextContent('elsewhere|q.a');
    await user.click(screen.getByRole('button', { name: 'Draft answers with AI' }));
    await waitFor(() => expect(posted(d)).toBe(3));
    expect(shown()).toHaveTextContent('elsewhere|q.a');
  });

  it('dismissing the point that is shown clears it, and the dismissal is still saved', async () => {
    twoPanes();
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs }, undefined, { look: 'desk', desk: true });
    d.suggestions = deskSuggestions();
    await draft(user);
    await user.click(await showIn('The vendor stores patient notes.'));
    await user.click(screen.getByRole('button', { name: 'Dismiss brief point: The vendor stores patient notes.' }));
    expect(shown()).toHaveTextContent('none');
    await waitFor(() => expect(d.writes().some((c) => /ai-suggestions\/b1\/decision$/.test(c.path))).toBe(true));
  });

  it('a dismissal the server refuses says so with its reason; the point comes back on the next read', async () => {
    twoPanes();
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs }, undefined, { look: 'desk', desk: true });
    d.suggestions = deskSuggestions();
    await draft(user);
    const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
    api.defaults.adapter = (async (c: { method?: string; url?: string }) => {
      if (c.method === 'post' && /\/decision$/.test(c.url ?? '')) {
        throw new AxiosError('x', '422', c as never, {}, { data: { error: { code: 'VALIDATION', message: 'That point was already dealt with.' } }, status: 422, statusText: '', headers: {}, config: c as never });
      }
      return inner(c as never);
    }) as never;
    try {
      await user.click(await showIn('The vendor stores patient notes.'));
      await user.click(screen.getByRole('button', { name: 'Dismiss brief point: The vendor stores patient notes.' }));
      expect(await screen.findByText('That point was not dismissed.')).toBeInTheDocument();
      expect(screen.getByText(/That point was already dealt with\./)).toBeInTheDocument();
    } finally {
      api.defaults.adapter = inner as never;
    }
  });

  it('without the look, nothing of it shows: no button, no count, no "gone", even where the desk\'s providers are', async () => {
    twoPanes();
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: { ...withRefs, leftOut: 2 } }, vi.fn(), { desk: true });
    d.suggestions = deskSuggestions();
    await draft(user);
    await screen.findByText('Brief');
    await user.click(screen.getByText(/Compared with past requests/));
    expect(screen.queryByRole('button', { name: /Show in the request/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Draft again' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/left out|no longer in the request/);
    expect(screen.getAllByRole('button', { name: /^Add to my sign-off note/ }).every((b) => !b.hasAttribute('aria-disabled'))).toBe(true);
  });

  it('with the look on but no providers (the coordinator page), nothing of it shows', async () => {
    twoPanes();
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs }, undefined, { look: 'desk' });
    d.suggestions = deskSuggestions();
    await draft(user);
    await screen.findByText('Brief');
    expect(screen.queryByRole('button', { name: /Show in the request/ })).toBeNull();
    expect(document.body.textContent).not.toMatch(/no longer in the request/);
  });

  it('passes the look on to the questions: the AI button is quiet, the status is in its row, earlier answers come after the questions', async () => {
    const user = userEvent.setup();
    const { doors: d } = setup({ draftContext: withRefs }, undefined, { look: 'desk' });
    d.suggestions = deskSuggestions();
    const button = await screen.findByRole('button', { name: 'Draft answers with AI' });
    expect(button).toHaveAttribute('data-variant', 'ghost');
    await user.click(button);
    const status = await screen.findByText(/suggestion.* ready to check|All suggestions checked|No answer could be drafted/);
    expect(button.parentElement).toContainElement(status);
    expect(screen.getByRole('region', { name: 'Earlier answers' })).toBeInTheDocument();
  });

  it('puts the checklist in its quiet form: a lone requirement\'s name is not seen, but is still in the page', async () => {
    const hidden = (el: Element) => rulesFor(el).some((r) => /clip-path:\s*inset\(50%\)/.test(r.css));
    const a = setup();
    const plain = await screen.findByRole('heading', { name: 'Data intake questions' });
    expect(hidden(plain)).toBe(false);
    a.unmount();
    doors?.uninstall();
    setup({}, undefined, { look: 'desk' });
    const quiet = await screen.findByRole('heading', { name: 'Data intake questions' });
    expect(hidden(quiet)).toBe(true);
  });

  it('has no accessibility violations on the desk with the brief, a gone point and an added one', async () => {
    twoPanes();
    const user = userEvent.setup();
    const { doors: d, container } = setup({ draftContext: { ...withRefs, leftOut: 1 } }, () => undefined, { look: 'desk', desk: true });
    d.suggestions = deskSuggestions();
    await draft(user);
    await user.click(await screen.findByText(/Compared with past requests/));
    await user.click(screen.getAllByRole('button', { name: /^Add to my sign-off note: The vendor/ })[0]!);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
