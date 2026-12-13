import type { AiSuggestionResponse } from '@intake/shared/api/ai';
import { AI_ERROR_MESSAGES } from '@intake/shared/api/ai';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { acceptAllMessage } from '../../components/submission/useSuggestionDecisions.ts';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { has, rulesFor } from '../../test/cssOf.ts';
import { renderApp } from '../../test/renderApp.tsx';
import type { AiPrefillClient } from '../../services/aiService.ts';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const NARRATIVE = 'On the wards we type the same discharge steps into three places and nurses lose time.';
const PROBLEM = 'Nurses lose time re-entering discharge steps.';

const sg = (id: string, questionId: string, proposedValue: AiSuggestionResponse['proposedValue'], quote: string): AiSuggestionResponse => ({
  id, jobId: 'j1', task: 'prefill', questionId, proposedValue, quote, status: 'pending',
});
const suggestions = (): AiSuggestionResponse[] => [
  sg('sg1', 'strat.problem', PROBLEM, 'we type the same discharge steps into three places'),
  sg('sg2', 'basics.beneficiaries', 'Inpatient nurses.', 'nurses lose time'),
];

type User = ReturnType<typeof userEvent.setup>;
const ideaBox = () => screen.findByRole('textbox', { name: /in your own words/ });
const problemBox = () => screen.getByRole('textbox', { name: /problem or unmet need/i });
const card = (label: RegExp) => screen.findByRole('group', { name: label });

async function describeAndDraft(user: User, opts?: Parameters<typeof renderApp>[1], seed: Record<string, never> = {}) {
  // The server has no suggestions until a run produces them.
  const planned = fake.ai.suggestions;
  fake.ai.suggestions = [];
  fake.addDraft(seed, 'd1');
  const app = renderApp('/submissions/d1/describe', opts);
  await user.type(await ideaBox(), NARRATIVE);
  await user.click(screen.getByRole('button', { name: 'Draft answers with AI' }));
  fake.ai.suggestions = planned;
  return app;
}

describe('AI intake: when the AI cannot be used (D-23, AI-5)', () => {
  it('a job that fails with "not set up" says so in words with the cause, Try again and the manual path, and keeps the idea', async () => {
    const user = userEvent.setup();
    fake.ai.job = [{ failed: 'not_configured' }];
    fake.addDraft({}, 'd1');
    const { router } = renderApp('/submissions/d1/describe');
    const box = await ideaBox();
    const draft = screen.getByRole('button', { name: 'Draft answers with AI' });
    expect(draft).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(/Write something about your idea first/)).toBeInTheDocument();
    await user.type(box, NARRATIVE);
    await user.click(screen.getByRole('button', { name: 'Draft answers with AI' }));

    expect(await screen.findByText('Suggestions could not be produced.')).toBeInTheDocument();
    expect(screen.getByText(AI_ERROR_MESSAGES.not_configured)).toBeInTheDocument();
    expect(screen.getByText('Nothing you typed has changed. You can try again, or answer the questions yourself.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText(/Working…/)).toBeNull();
    expect(screen.queryByRole('group', { name: /AI suggestion for/ })).toBeNull();
    expect(screen.getByRole('textbox', { name: /in your own words/ })).toHaveValue(NARRATIVE);
    expect(fake.submissions.get('d1')?.answers['basics.ideaNarrative']).toBe(NARRATIVE);

    // Try again runs the whole request again and can succeed; the suggestions appear in the form beside the idea
    fake.ai.job = ['succeeded'];
    fake.ai.suggestions = suggestions();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/^2 suggestions are ready to check\./)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/submissions/d1/describe');
  });

  it.each(['timeout', 'rate_limited', 'unavailable', 'invalid_output'] as const)('shows the %s cause in words', async (code) => {
    const user = userEvent.setup();
    fake.ai.job = [{ failed: code }];
    await describeAndDraft(user);
    expect(await screen.findByText(AI_ERROR_MESSAGES[code])).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Answer one question at a time' }).length).toBeGreaterThan(0);
  });

  it('a server that cannot be reached says so, offers Try again and the manual path, and the manual path shows no suggestion', async () => {
    const user = userEvent.setup();
    fake.ai.unreachable = true;
    const { router } = await describeAndDraft(user);
    expect(await screen.findByText('Suggestions could not be produced.')).toBeInTheDocument();
    expect(screen.getByText(AI_ERROR_MESSAGES.unavailable)).toBeInTheDocument();
    expect(fake.submissions.get('d1')?.answers['basics.ideaNarrative']).toBe(NARRATIVE);
    await user.click(screen.getAllByRole('button', { name: 'Answer one question at a time' }).at(-1)!);
    await screen.findByRole('textbox', { name: /short title/i });
    expect(router.state.location.pathname).toBe('/submissions/d1/edit');
    expect(screen.queryByText(/Suggested by AI/)).toBeNull();
  });

  it('a run already in progress is explained, not a dead end', async () => {
    const user = userEvent.setup();
    fake.ai.requestError = { code: 'JOB_ALREADY_RUNNING', message: 'busy' };
    await describeAndDraft(user);
    expect(await screen.findByText(/already being prepared/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('never shows a made-up result: a failed run adds no suggestion and fills no answer', async () => {
    const user = userEvent.setup();
    fake.ai.job = [{ failed: 'timeout' }];
    fake.ai.suggestions = [];
    await describeAndDraft(user);
    await screen.findByText('Suggestions could not be produced.');
    expect(screen.getByText('0 of 7 answered')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Accept all/ })).toBeNull();
  });

  it('the failure state passes axe', async () => {
    const user = userEvent.setup();
    fake.ai.job = [{ failed: 'not_configured' }];
    const { container } = await describeAndDraft(user);
    await screen.findByText('Suggestions could not be produced.');
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('AI intake: one screen with a live form (D-53)', () => {
  it('shows the idea box and the whole round-1 form together, in two regions, with no step bar', async () => {
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/describe');
    await ideaBox();
    expect(screen.getByRole('region', { name: 'Your idea' })).toBeInTheDocument();
    const form = screen.getByRole('region', { name: 'Your answers' });
    for (const q of [/short title/i, /problem or unmet need/i, /Describe your idea in a few sentences/, /Who would benefit/i]) expect(within(form).getByRole('textbox', { name: q })).toBeInTheDocument();
    expect(within(form).getByRole('radiogroup', { name: /artificial intelligence/i })).toBeInTheDocument();
    expect(within(form).getByRole('radiogroup', { name: /Protected Health Information/i })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: /: steps$/ })).toBeNull();
    // the idea box is on the left only once
    expect(screen.getAllByRole('textbox', { name: /in your own words/ })).toHaveLength(1);
    expect(screen.getByText('Draft, not sent')).toBeInTheDocument();
  });

  it('says the patient-details reminder once for the whole screen, and every box points at it', async () => {
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/describe');
    await ideaBox();
    expect(screen.getAllByText('Do not enter patient details.')).toHaveLength(1);
    const id = screen.getByText('Do not enter patient details.').closest('[id]')?.id ?? '';
    for (const box of [screen.getByRole('textbox', { name: /in your own words/ }), problemBox()]) expect(box.getAttribute('aria-describedby') ?? '').toContain(id);
  });

  it('gives progress in words and counts it up as answers are typed', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/describe');
    await ideaBox();
    expect(screen.getByText('0 of 7 answered')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /short title/i }), 'Checklist');
    expect(screen.getByText('1 of 7 answered')).toBeInTheDocument();
  });

  it('shows each suggestion in place, under its question, with the value, the quote and Use, Edit and Dismiss; fills in nothing by itself', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = suggestions();
    await describeAndDraft(user);
    expect(await screen.findByText(/^2 suggestions are ready to check\./)).toBeInTheDocument();
    const c = await card(/AI suggestion for: What problem or unmet need/);
    expect(within(c).getByText(PROBLEM)).toBeInTheDocument();
    expect(within(c).getByText(/we type the same discharge steps into three places/)).toBeInTheDocument();
    for (const name of ['Use', 'Edit', 'Dismiss']) expect(within(c).getByRole('button', { name: new RegExp(`^${name} suggestion for`) })).toHaveTextContent(name);
    // it sits inside the form region, next to its question
    expect(within(screen.getByRole('region', { name: 'Your answers' })).getByRole('group', { name: /AI suggestion for: What problem/ })).toBe(c);
    expect(problemBox()).toHaveValue('');
    expect(fake.submissions.get('d1')?.answers['strat.problem']).toBeUndefined();
    expect(fake.calls.some((x) => x.path.includes('/ai-suggestions/') && x.method === 'POST')).toBe(false);
    expect(within(c).getByRole('button', { name: /^Use suggestion/ })).not.toHaveFocus();
    expect(screen.getByText('2 suggestions to check')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept all 2 suggestions' })).toBeInTheDocument();
  });

  it('Use sends the decision with the version, shows the answer, labels it, and the count goes down', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = suggestions();
    await describeAndDraft(user);
    const c = await card(/AI suggestion for: What problem/);
    await user.click(within(c).getByRole('button', { name: /^Use suggestion/ }));
    await waitFor(() => expect(problemBox()).toHaveValue(PROBLEM));
    expect(fake.calls.find((x) => x.path === '/submissions/d1/ai-suggestions/sg1/decision')?.body).toMatchObject({ decision: 'accept', expectedVersion: expect.any(Number) });
    expect(fake.submissions.get('d1')?.answers['strat.problem']).toBe(PROBLEM);
    expect(screen.getByText('Suggested by AI, accepted by you')).toBeInTheDocument();
    expect(screen.getByText('1 suggestion to check')).toBeInTheDocument();
    expect(screen.getByText('1 of 7 answered')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('Edit puts the suggestion in the box, moves focus there, and records the edit with the final text when leaving', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = suggestions();
    await describeAndDraft(user);
    await user.click(within(await card(/AI suggestion for: What problem/)).getByRole('button', { name: /^Edit suggestion/ }));
    await waitFor(() => expect(problemBox()).toHaveFocus());
    expect(problemBox()).toHaveValue(PROBLEM);
    await user.type(problemBox(), ' Also on weekends.');
    await user.click(screen.getAllByRole('button', { name: 'Answer one question at a time' })[0]!);
    await screen.findByRole('textbox', { name: /short title/i });
    expect(fake.calls.find((x) => x.path.endsWith('/sg1/decision'))?.body).toMatchObject({ decision: 'edit', editedValue: `${PROBLEM} Also on weekends.`, replaceExisting: true });
    expect(fake.submissions.get('d1')?.answers['strat.problem']).toBe(`${PROBLEM} Also on weekends.`);
  });

  it('Dismiss removes the card, leaves the box empty and writes no answer', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = suggestions();
    await describeAndDraft(user);
    await user.click(within(await card(/AI suggestion for: What problem/)).getByRole('button', { name: /^Dismiss suggestion/ }));
    expect(screen.queryByRole('group', { name: /AI suggestion for: What problem/ })).toBeNull();
    expect(problemBox()).toHaveValue('');
    await waitFor(() => expect(fake.calls.find((x) => x.path.endsWith('/sg1/decision'))?.body).toMatchObject({ decision: 'reject' }));
    expect(fake.submissions.get('d1')?.answers['strat.problem']).toBeUndefined();
    expect(screen.getByText('1 suggestion to check')).toBeInTheDocument();
  });

  it('keeps a suggestion visible when the person already typed a different answer, and only replaces it after "Replace your answer?"', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = suggestions();
    await describeAndDraft(user, undefined, { 'strat.problem': 'Typed by me first.' } as never);
    const c = await card(/AI suggestion for: What problem/);
    expect(problemBox()).toHaveValue('Typed by me first.');
    await user.click(within(c).getByRole('button', { name: /^Use suggestion/ }));
    expect(await screen.findByText('Replace your answer with the suggestion?')).toBeInTheDocument();
    expect(fake.submissions.get('d1')?.answers['strat.problem']).toBe('Typed by me first.');
    await user.click(screen.getByRole('button', { name: 'Replace my answer' }));
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['strat.problem']).toBe(PROBLEM));
    expect(fake.calls.filter((x) => x.path.endsWith('/sg1/decision')).at(-1)?.body).toMatchObject({ replaceExisting: true });
  });

  it('marks the words of the idea a suggestion came from, while it is focused, and only while it is', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = suggestions();
    await describeAndDraft(user);
    const c = await card(/AI suggestion for: What problem/);
    const mirror = () => document.querySelector('[data-quote-mirror] mark');
    expect(mirror()).toBeNull();
    within(c).getByRole('button', { name: /^Use suggestion/ }).focus();
    await waitFor(() => expect(mirror()?.textContent).toBe('we type the same discharge steps into three places'));
    // the copy of the text is not read out; the real box is unchanged
    expect(document.querySelector('[data-quote-mirror]')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('textbox', { name: /in your own words/ })).toHaveValue(NARRATIVE);
    await user.click(screen.getByRole('textbox', { name: /short title/i }));
    await waitFor(() => expect(mirror()).toBeNull());
    await user.hover(c);
    await waitFor(() => expect(mirror()?.textContent).toBe('we type the same discharge steps into three places'));
    await user.unhover(c);
    await waitFor(() => expect(mirror()).toBeNull());
  });

  it('draft again says before it runs that it replaces the suggestions still to check', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = suggestions();
    await describeAndDraft(user);
    await screen.findByText(/^2 suggestions are ready to check\./);
    const again = screen.getByRole('button', { name: 'Draft again with AI' });
    expect(again).toHaveAccessibleDescription(/Drafting again replaces the 2 suggestions you have not checked yet/);
    await user.click(within(await card(/AI suggestion for: What problem/)).getByRole('button', { name: /^Use suggestion/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Draft again with AI' })).toHaveAccessibleDescription(/replaces the 1 suggestion you have not checked yet/));
  });
});

describe('AI intake: layout (P1)', () => {
  const TWO = /min-width:\s*1024px\) and \(min-height:\s*600px/;

  it('under two panes the page is as tall as the window and the answers list scrolls on its own, between a fixed header and footer; the idea pane scrolls on its own too', async () => {
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/describe');
    await ideaBox();
    const idea = screen.getByRole('region', { name: 'Your idea' });
    const answers = screen.getByRole('region', { name: 'Your answers' });
    const page = idea.parentElement!.parentElement!;
    expect(has(page, 'height', '.+', TWO)).toBe(true);
    for (const pane of [idea, answers]) {
      const body = pane.querySelector('[data-pane-body]') as HTMLElement;
      expect(has(body, 'overflow-y', 'auto', TWO)).toBe(true);
    }
    // the summary and Check and send are outside the scrolling list
    const list = answers.querySelector('[data-pane-body]') as HTMLElement;
    expect(list).not.toContainElement(screen.getByRole('button', { name: 'Check and send' }));
    expect(list).not.toContainElement(screen.getByText('0 of 7 answered'));
    // nothing sticks or scrolls outside the two-pane rules (one column below it)
    expect(rulesFor(idea).some((r) => /sticky|overflow/.test(r.css))).toBe(false);
  });

  it('the questions are in the view\'s own order, the same as one question at a time', async () => {
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/describe');
    await ideaBox();
    const ids = Array.from(screen.getByRole('region', { name: 'Your answers' }).querySelectorAll<HTMLElement>('[data-question-id]')).map((e) => e.dataset['questionId']);
    expect(ids).toEqual(['basics.title', 'strat.problem', 'basics.description', 'basics.beneficiaries', 'strat.sponsor', 'basics.usesAI', 'basics.involvesPHI']);
  });
});

describe('AI intake: Accept all (D-53)', () => {
  it('fills every pending suggestion in one step through the batch route, labels them, and says how many in words', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = suggestions();
    await describeAndDraft(user);
    await user.click(await screen.findByRole('button', { name: 'Accept all 2 suggestions' }));
    await screen.findByText(/Filled in 2 answers from the suggestions\./);
    const batch = fake.calls.find((c) => c.path === '/submissions/d1/ai-suggestions/decisions');
    expect(batch?.body).toEqual({ expectedVersion: expect.any(Number), decisions: [{ suggestionId: 'sg1', decision: 'accept' }, { suggestionId: 'sg2', decision: 'accept' }] });
    expect(fake.submissions.get('d1')?.answers).toMatchObject({ 'strat.problem': PROBLEM, 'basics.beneficiaries': 'Inpatient nurses.' });
    // Accept all is a settle point: the filled answers fold to one line, with where they came from; Change opens one
    expect(screen.getAllByText('Suggested by AI, accepted by you')).toHaveLength(2);
    await user.click(await screen.findByRole('button', { name: 'Change Problem' }));
    expect(problemBox()).toHaveValue(PROBLEM);
    // nothing left to check, so the button is gone; the filled answers stay editable
    expect(screen.queryByRole('button', { name: /Accept all/ })).toBeNull();
    // P3: with nothing left to check the page does not claim there was nothing to suggest.
    expect(screen.queryByText('There was nothing to suggest.')).toBeNull();
    expect(screen.getByText(/^All suggestions checked\./)).toBeInTheDocument();
    await user.type(problemBox(), ' Edited.');
    expect(problemBox()).toHaveValue(`${PROBLEM} Edited.`);
    await waitFor(() => expect(screen.getByText('Suggested by AI, edited by you')).toBeInTheDocument());
  });

  it('announces what it did in a polite live region', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = suggestions();
    await describeAndDraft(user);
    await user.click(await screen.findByRole('button', { name: 'Accept all 2 suggestions' }));
    const note = await screen.findByText(/Filled in 2 answers/);
    expect(note.closest('[role="status"]')).toHaveAttribute('aria-live', 'polite');
  });

  it('never replaces an answer the person typed: it is left for them, the filled count and the reason are said, and the suggestion stays', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = suggestions();
    await describeAndDraft(user, undefined, { 'strat.problem': 'Typed by me first.' } as never);
    await user.click(await screen.findByRole('button', { name: 'Accept all 2 suggestions' }));
    expect(await screen.findByText(/Filled in 1 answer from the suggestions\. 1 is left for you: 1 because you had already answered it\./)).toBeInTheDocument();
    expect(fake.submissions.get('d1')?.answers['strat.problem']).toBe('Typed by me first.');
    expect(fake.submissions.get('d1')?.answers['basics.beneficiaries']).toBe('Inpatient nurses.');
    expect(problemBox()).toHaveValue('Typed by me first.');
    // still there to decide one by one, with the explicit Replace step
    expect(await card(/AI suggestion for: What problem/)).toBeInTheDocument();
    expect(screen.getByText('1 suggestion to check')).toBeInTheDocument();
  });

  it('does not show or count a suggestion for a follow-up question that is hidden; it appears when the parent becomes Yes', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = [...suggestions(), sg('sg3', 'basics.aiPurpose', 'Read referral letters and suggest the clinic.', 'read incoming letters')];
    await describeAndDraft(user);
    await screen.findByRole('button', { name: 'Accept all 2 suggestions' });
    expect(screen.queryByRole('group', { name: /AI suggestion for: What would the AI do/ })).toBeNull();
    expect(screen.getByText('2 suggestions to check')).toBeInTheDocument();
    await user.click(within(screen.getByRole('radiogroup', { name: /artificial intelligence/i })).getByRole('radio', { name: 'Yes' }));
    expect(await card(/AI suggestion for: What would the AI do/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept all 3 suggestions' })).toBeInTheDocument();
    // and it is announced where it appeared, with the reason, without moving focus off the answer just given
    expect(screen.getByText('One more question was added: What would the AI do in this idea?')).toBeInTheDocument();
    expect(within(screen.getByRole('radiogroup', { name: /artificial intelligence/i })).getByRole('radio', { name: 'Yes' })).toHaveFocus();
  });

  it('a hidden follow-up is not filled by Accept all, and its suggestion comes back counted once the parent is accepted', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = [sg('sg9', 'basics.usesAI', true, 'we want AI'), sg('sg3', 'basics.aiPurpose', 'Read referral letters.', 'read incoming letters')];
    await describeAndDraft(user);
    await user.click(await screen.findByRole('button', { name: 'Accept the suggestion' }));
    await screen.findByText(/Filled in 1 answer from the suggestions\./);
    expect(fake.submissions.get('d1')?.answers['basics.aiPurpose']).toBeUndefined();
    expect(await card(/AI suggestion for: What would the AI do/)).toBeInTheDocument();
    expect(screen.getByText('1 suggestion to check')).toBeInTheDocument();
  });

  it('says in plain words why each kind of suggestion was left (a test double returns every reason)', async () => {
    const user = userEvent.setup();
    const double: AiPrefillClient = {
      requestPrefill: vi.fn(async () => ({ jobId: 'j9' })),
      getJobStatus: vi.fn(async () => ({ state: 'done' as const })),
      listSuggestions: vi.fn(async () => [
        { id: 'a', questionId: 'strat.problem', value: 'A.', quote: 'qa', status: 'proposed' as const },
        { id: 'b', questionId: 'basics.beneficiaries', value: 'B.', quote: 'qb', status: 'proposed' as const },
        { id: 'c', questionId: 'basics.description', value: 'C.', quote: 'qc', status: 'proposed' as const },
        { id: 'd', questionId: 'basics.title', value: 'D.', quote: 'qd', status: 'proposed' as const },
      ]),
      decide: vi.fn(async () => ({ version: undefined })),
      decideMany: vi.fn(async ({ expectedVersion }) => ({
        version: expectedVersion,
        applied: [],
        skipped: [
          { suggestionId: 'a', reason: 'alreadyDecided' as const },
          { suggestionId: 'b', reason: 'wouldOverwrite' as const },
          { suggestionId: 'c', reason: 'notVisible' as const },
          { suggestionId: 'd', reason: 'invalid' as const },
        ],
      })),
    };
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/describe', { ai: double });
    await user.click(await screen.findByRole('button', { name: 'Accept all 4 suggestions' }));
    const text = (await screen.findByText(/No answers were filled in\./)).textContent ?? '';
    expect(text).toContain('4 are left for you');
    for (const why of ['1 because it had already been decided', '1 because you had already answered it', '1 because it is not needed with your other answers', '1 because the suggestion no longer fits the question']) expect(text).toContain(why);
    expect(double.decideMany).toHaveBeenCalledWith({ submissionId: 'd1', expectedVersion: expect.any(Number), decisions: expect.arrayContaining([{ suggestionId: 'a', decision: 'accept' }]) });
  });

  it('retries once on a stale version, with the version the server named', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = suggestions();
    await describeAndDraft(user);
    await screen.findByRole('button', { name: 'Accept all 2 suggestions' });
    fake.externalEdit('d1', { 'basics.title': 'Changed elsewhere' });
    await user.click(screen.getByRole('button', { name: 'Accept all 2 suggestions' }));
    await screen.findByText(/Filled in 2 answers/);
    const batches = fake.calls.filter((c) => c.path === '/submissions/d1/ai-suggestions/decisions');
    expect(batches).toHaveLength(2);
  });

  it('the message builder gives plain words for every count', () => {
    expect(acceptAllMessage(3, [])).toBe('Filled in 3 answers from the suggestions. You can still change them.');
    expect(acceptAllMessage(1, [{ reason: 'wouldOverwrite' }, { reason: 'wouldOverwrite' }])).toBe(
      'Filled in 1 answer from the suggestions. 2 are left for you: 2 because you had already answered it. You can still change the filled answers.',
    );
    expect(acceptAllMessage(0, [{ reason: 'invalid' }])).toBe('No answers were filled in. 1 is left for you: 1 because the suggestion no longer fits the question.');
  });
});

describe('AI intake: switching mode, checking and sending', () => {
  it('switches to one question at a time and back without losing answers or the idea (D-51)', async () => {
    const user = userEvent.setup();
    fake.addDraft({ 'basics.title': 'Kept title', 'basics.ideaNarrative': NARRATIVE }, 'd1');
    const { router } = renderApp('/submissions/d1/describe');
    // the page opens with the answered title folded to one line
    expect(await screen.findByText('Kept title')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /problem or unmet need/i }), 'Typed here');
    await user.click(screen.getByRole('button', { name: 'Answer one question at a time' }));
    expect(await screen.findByRole('textbox', { name: /Describe your idea in a few sentences/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/submissions/d1/edit');
    expect(fake.submissions.get('d1')?.answers['strat.problem']).toBe('Typed here');
    await user.click(screen.getByRole('button', { name: /^Step 1: / }));
    expect(await screen.findByRole('textbox', { name: /short title/i })).toHaveValue('Kept title');
    await user.click(screen.getByRole('button', { name: 'Describe it and let AI draft the answers instead' }));
    expect(await ideaBox()).toHaveValue(NARRATIVE);
    // the typed answer is folded on return; Change brings it back into its editable field with what was typed
    await user.click(await screen.findByRole('button', { name: 'Change Problem' }));
    expect(screen.getByRole('textbox', { name: /problem or unmet need/i })).toHaveValue('Typed here');
  });

  it('Check and send is blocked with the reasons listed until the form is complete', async () => {
    const user = userEvent.setup();
    fake.addDraft({ 'basics.title': 'T' }, 'd1');
    const { router } = renderApp('/submissions/d1/describe');
    await ideaBox();
    const check = screen.getByRole('button', { name: 'Check and send' });
    expect(check).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(/Check and send is unavailable until 6 questions are answered:/)).toBeInTheDocument();
    // the reason names the missing question, as a button that takes the person to it, and it describes Check and send
    expect(check).toHaveAccessibleDescription(/until 6 questions are answered: .*Problem/);
    expect(screen.getByRole('button', { name: 'Problem' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Problem' }));
    expect(screen.getByRole('textbox', { name: /problem or unmet need/i })).toBeInTheDocument();
    await user.click(check);
    expect(router.state.location.pathname).toBe('/submissions/d1/describe');
  });

  it('Check and send is blocked when the chosen sponsor is no longer on the approved list', async () => {
    const user = userEvent.setup();
    fake.sponsors = { items: [], contact: null };
    const riley = { sponsorId: 'sp-old', displayName: 'Riley Chen', mail: 'r.chen@example.org', title: 'Dean', department: 'Surgery' };
    fake.addDraft({ ...COMPLETE_ROUND1, 'strat.sponsor': riley }, 'd1');
    const { router } = renderApp('/submissions/d1/describe');
    await ideaBox();
    const check = await waitFor(() => {
      const b = screen.getByRole('button', { name: 'Check and send' });
      expect(b).toHaveAttribute('aria-disabled', 'true');
      return b;
    });
    expect(screen.getByText(/Check and send is unavailable until 1 question is answered/)).toBeInTheDocument();
    await user.click(check);
    expect(router.state.location.pathname).toBe('/submissions/d1/describe');
  });

  it('a complete form goes to the existing check page, and Send there sends it', async () => {
    const user = userEvent.setup();
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    const { router } = renderApp('/submissions/d1/describe');
    await ideaBox();
    expect(screen.queryByText(/Check and send is unavailable/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Check and send' }));
    expect(await screen.findByRole('heading', { name: 'Check your answers before sending' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/submissions/d1/review');
    await user.click(screen.getByRole('button', { name: 'Send to the intake team' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
  });

  it('Save and finish later saves and goes home', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    const { router } = renderApp('/submissions/d1/describe');
    await user.type(await screen.findByRole('textbox', { name: /short title/i }), 'Half');
    await user.click(screen.getByRole('button', { name: 'Save and finish later' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Half');
  });

  it('there is one primary action on the screen: Check and send, first at the bottom, then Save and finish later', async () => {
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/describe');
    await ideaBox();
    const bottom = screen.getByRole('button', { name: 'Check and send' }).parentElement!;
    expect(Array.from(bottom.querySelectorAll('button')).map((b) => b.textContent)).toEqual(['Check and send', 'Save and finish later']);
  });

  it('reads the server\'s own provenance line for answers that came from a suggestion, on load', async () => {
    fake.addDraft({ 'strat.problem': PROBLEM, 'basics.beneficiaries': 'Nurses and the unit.' }, 'd1');
    fake.submissions.get('d1')!.provenance = { 'strat.problem': 'Suggested by AI, accepted by you', 'basics.beneficiaries': 'Suggested by AI, edited by you' };
    renderApp('/submissions/d1/describe');
    await ideaBox();
    expect(screen.getByText('Suggested by AI, accepted by you')).toBeInTheDocument();
    expect(screen.getByText('Suggested by AI, edited by you')).toBeInTheDocument();
  });

  it('works with a typed answer and the leave guard: moving between pages of this app asks first while something is unsaved', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    const { router } = renderApp('/submissions/d1/describe');
    fake.failSaves = Infinity;
    await user.type(await screen.findByRole('textbox', { name: /short title/i }), 'Unsaved');
    const { act } = await import('@testing-library/react');
    await act(async () => {
      void router.navigate('/');
    });
    expect(await screen.findByText('Leave and lose 1 unsaved answer?')).toBeInTheDocument();
  });

  it('writes no answer text to localStorage, sessionStorage or IndexedDB', async () => {
    const user = userEvent.setup();
    const writes: string[] = [];
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((k: string, v: string) => {
      writes.push(`${k}=${v}`);
    });
    const idbOpen = vi.fn();
    vi.stubGlobal('indexedDB', { open: idbOpen });
    try {
      fake.addDraft({}, 'd1');
      renderApp('/submissions/d1/describe');
      await user.type(await ideaBox(), 'Zebra-quartz-4417 discharge steps idea');
      await user.click(screen.getByRole('button', { name: 'Draft answers with AI' }));
      fake.ai.suggestions = [sg('sg1', 'strat.problem', 'Quartz-9921 problem.', 'discharge steps')];
      await user.click(await screen.findByRole('button', { name: 'Accept the suggestion' }));
      await screen.findByText(/Filled in 1 answer/);
      expect(writes.filter((w) => /Zebra|Quartz/.test(w))).toEqual([]);
      for (const store of [window.localStorage, window.sessionStorage]) {
        for (let i = 0; i < store.length; i += 1) expect(store.getItem(store.key(i) ?? '') ?? '').not.toMatch(/Zebra|Quartz/);
      }
      expect(idbOpen).not.toHaveBeenCalled();
    } finally {
      setItem.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('the one-screen page passes axe, with suggestions showing', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = suggestions();
    const { container } = await describeAndDraft(user);
    await screen.findAllByRole('group', { name: /AI suggestion for/ });
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('AI suggestions in the one-question-at-a-time form', () => {

  it('shows the suggestion with its quote under the question and counts the ones still to check', async () => {
    fake.ai.suggestions = suggestions();
    fake.addDraft({ 'basics.title': 'Checklist' }, 'd1');
    renderApp('/submissions/d1/edit?step=2');
    const c = await card(/AI suggestion for: What problem or unmet need/);
    expect(within(c).getByText('Suggested by AI. Check it before you use it.')).toBeInTheDocument();
    expect(within(c).getByText(PROBLEM)).toBeInTheDocument();
    expect(screen.getByText('Suggested by AI, not saved.')).toBeInTheDocument();
    expect(problemBox()).toHaveValue('');
    expect(screen.getByText('2 of 2 suggestions still to check')).toBeInTheDocument();
  });

  it('Use, Edit and Dismiss work here too, and an answered question shows no card', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = suggestions();
    fake.addDraft({ 'basics.title': 'Checklist' }, 'd1');
    renderApp('/submissions/d1/edit?step=2');
    await user.click(within(await card(/AI suggestion for: What problem/)).getByRole('button', { name: /^Use suggestion/ }));
    await waitFor(() => expect(problemBox()).toHaveValue(PROBLEM));
    expect(screen.getByText('Suggested by AI, accepted by you')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /AI suggestion for/ })).toBeNull();
    expect(screen.getByText('1 of 2 suggestions still to check')).toBeInTheDocument();
  });

  it('works through the AiPrefillClient interface with a test double too (no server)', async () => {
    const user = userEvent.setup();
    const double: AiPrefillClient = {
      requestPrefill: vi.fn(async () => ({ jobId: 'j9' })),
      getJobStatus: vi.fn(async () => ({ state: 'done' as const })),
      listSuggestions: vi.fn(async () => [{ id: 'z1', questionId: 'strat.problem', value: 'Doubled.', quote: 'q', status: 'proposed' as const }]),
      decide: vi.fn(async () => ({ version: undefined })),
      decideMany: vi.fn(async ({ expectedVersion }) => ({ version: expectedVersion, applied: [], skipped: [] })),
    };
    fake.addDraft({ 'basics.title': 'T' }, 'd1');
    renderApp('/submissions/d1/edit', { ai: double });
    expect(await screen.findByRole('group', { name: /AI suggestion for/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Dismiss suggestion/ }));
    expect(double.decide).toHaveBeenCalledWith({ submissionId: 'd1', suggestionId: 'z1', decision: 'reject' });
  });
});
