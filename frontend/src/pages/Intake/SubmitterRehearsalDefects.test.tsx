/**
 * Rough edges found by rehearsing both submitter paths in a real browser, before the demo (R2 to R5 and R7).
 * Each test failed before its fix, except R7, which only pins down what the check page already does. What
 * jsdom cannot see (the page scrolling, how the sentence looks) is asserted from the calls and the CSS rules.
 */
import type { AiSuggestionResponse } from '@intake/shared/api/ai';
import { AI_PROVENANCE_EDITED_LABEL, AI_PROVENANCE_LABEL } from '@intake/shared/policy/project';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { has } from '../../test/cssOf.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => {
  fake.uninstall();
  vi.restoreAllMocks();
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

const NARRATIVE = 'On the wards we type the same discharge steps into three places and nurses lose time.';
const PROBLEM = 'Nurses lose time re-entering discharge steps.';

const sg = (id: string, questionId: string, proposedValue: AiSuggestionResponse['proposedValue'], quote: string): AiSuggestionResponse => ({
  id, jobId: 'j1', task: 'prefill', questionId, proposedValue, quote, status: 'pending',
});

type User = ReturnType<typeof userEvent.setup>;
const ideaBox = () => screen.findByRole('textbox', { name: /in your own words/ });
const holder = (id: string): HTMLElement => {
  const el = document.querySelector<HTMLElement>(`[data-question-id="${id}"]`);
  if (!el) throw new Error(`no question ${id} on screen`);
  return el;
};

/** Opens the one-screen AI page, types the idea and runs the draft; the suggestions arrive from `planned`. */
async function describeAndDraft(user: User, planned: AiSuggestionResponse[], seed: Record<string, never> = {}) {
  fake.ai.suggestions = [];
  fake.addDraft(seed, 'd1');
  const app = renderApp('/submissions/d1/describe');
  await user.type(await ideaBox(), NARRATIVE);
  await user.click(screen.getByRole('button', { name: 'Draft answers with AI' }));
  fake.ai.suggestions = planned;
  return app;
}

describe('R2: Accept all does not throw the person to the bottom of the form', () => {
  const four = () => [
    sg('sg1', 'strat.problem', PROBLEM, 'we type the same discharge steps'),
    sg('sg2', 'basics.beneficiaries', 'Inpatient nurses.', 'nurses lose time'),
    sg('sg3', 'basics.usesAI', true, 'we want AI'),
    sg('sg4', 'basics.aiPurpose', 'Read referral letters.', 'read incoming letters'),
  ];

  it('moves focus to the sentence that says what happened, not into an answer box, and asks the browser not to scroll', async () => {
    const user = userEvent.setup();
    await describeAndDraft(user, four());
    // the follow-up's suggestion is not counted until its parent is Yes
    await user.click(await screen.findByRole('button', { name: 'Accept all 3 suggestions' }));
    const sentence = await screen.findByText(/Filled in 3 answers from the suggestions\./);
    const region = sentence.closest('[role="status"]') as HTMLElement;
    await waitFor(() => expect(region).toHaveFocus());
    // let any delayed focus move (the old code moved it a frame later) happen before looking
    await new Promise((r) => setTimeout(r, 60));
    expect(region).toHaveFocus();
    expect(document.activeElement?.closest('[data-question-id]')).toBeNull();
    expect(document.activeElement?.tagName).not.toMatch(/^(TEXTAREA|INPUT)$/);
  });

  it('never calls focus on an answer box, and focuses the sentence with preventScroll', async () => {
    const user = userEvent.setup();
    await describeAndDraft(user, four());
    const button = await screen.findByRole('button', { name: 'Accept all 3 suggestions' });
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const scroll = vi.fn();
    Object.defineProperty(Element.prototype, 'scrollIntoView', { value: scroll, configurable: true, writable: true });
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    await user.click(button);
    const region = (await screen.findByText(/Filled in 3 answers/)).closest('[role="status"]') as HTMLElement;
    await waitFor(() => expect(region).toHaveFocus());
    await new Promise((r) => setTimeout(r, 60));
    const focused = focus.mock.contexts as HTMLElement[];
    expect(focused.filter((el) => el.closest('[data-question-id]') !== null && el !== button)).toEqual([]);
    expect(focus.mock.calls[focused.indexOf(region)]?.[0]).toEqual({ preventScroll: true });
    expect(scroll).not.toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('says in the sentence when accepting revealed a follow-up question that has its own suggestion', async () => {
    const user = userEvent.setup();
    await describeAndDraft(user, four());
    await user.click(await screen.findByRole('button', { name: 'Accept all 3 suggestions' }));
    const sentence = await screen.findByText(/Filled in 3 answers from the suggestions\./);
    expect(sentence.textContent).toContain('1 more suggestion to check');
    // and the bar agrees: one is waiting, and it is the follow-up's
    expect(screen.getByText('1 suggestion to check')).toBeInTheDocument();
    expect(await screen.findByRole('group', { name: /AI suggestion for: What would the AI do/ })).toBeInTheDocument();
  });

  it('says nothing extra when nothing was revealed', async () => {
    const user = userEvent.setup();
    await describeAndDraft(user, [sg('sg1', 'strat.problem', PROBLEM, 'q'), sg('sg2', 'basics.beneficiaries', 'Inpatient nurses.', 'q')]);
    await user.click(await screen.findByRole('button', { name: 'Accept all 2 suggestions' }));
    const sentence = await screen.findByText(/Filled in 2 answers from the suggestions\./);
    expect(sentence.textContent).not.toMatch(/more suggestion/);
  });

  it('moves focus to the sentence again when a second run says the very same words', async () => {
    const user = userEvent.setup();
    await describeAndDraft(user, [sg('sg1', 'strat.problem', PROBLEM, 'q'), sg('sg2', 'basics.beneficiaries', 'Inpatient nurses.', 'q')]);
    await user.click(await screen.findByRole('button', { name: 'Accept all 2 suggestions' }));
    const first = (await screen.findByText(/Filled in 2 answers/)).closest('[role="status"]') as HTMLElement;
    await waitFor(() => expect(first).toHaveFocus());
    // the person goes back to their idea; a new draft brings two more, and accepting them says the same words
    await user.click(await ideaBox());
    expect(first).not.toHaveFocus();
    fake.ai.suggestions = [
      sg('sg3', 'basics.description', 'A tablet checklist.', 'q'),
      sg('sg4', 'basics.title', 'Discharge checklist', 'q'),
    ];
    await user.click(screen.getByRole('button', { name: 'Draft again with AI' }));
    await user.click(await screen.findByRole('button', { name: 'Accept all 2 suggestions' }));
    const again = (await screen.findByText(/Filled in 2 answers/)).closest('[role="status"]') as HTMLElement;
    await waitFor(() => expect(again).toHaveFocus());
  });

  it('Edit on a single suggestion still puts focus in its own box (unchanged)', async () => {
    const user = userEvent.setup();
    await describeAndDraft(user, [sg('sg1', 'strat.problem', PROBLEM, 'q'), sg('sg2', 'basics.beneficiaries', 'Inpatient nurses.', 'q')]);
    await user.click(await screen.findByRole('button', { name: /^Edit suggestion for What problem/ }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /problem or unmet need/i })).toHaveFocus());
  });
});

describe('R3: "One more question was added" is for screen readers, not visible text', () => {
  const usesAi = () => screen.getByRole('radiogroup', { name: /artificial intelligence/i });

  /** True when the element carries the rules that take it out of sight but keep it in the reading order. */
  const isVisuallyHidden = (el: Element): boolean =>
    has(el, 'position', 'absolute') && has(el, 'width', '1px') && has(el, 'height', '1px') && has(el, 'overflow-x', 'hidden');

  it('on the one-screen AI page, the announcement is in a polite live region that is visually hidden, and the "New question" tag stays visible', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/describe');
    await ideaBox();
    await user.click(within(usesAi()).getByRole('radio', { name: 'Yes' }));
    const line = await screen.findByText('One more question was added: What would the AI do in this idea?');
    const region = line.closest('[role="status"]') as HTMLElement;
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(isVisuallyHidden(region)).toBe(true);
    // the question itself says why it is there, in text that is shown
    const question = holder('basics.aiPurpose');
    expect(within(question).getByText('New question')).toBeInTheDocument();
    expect(within(question).getByText(/Shown because/)).toBeInTheDocument();
    expect(isVisuallyHidden(within(question).getByText('New question'))).toBe(false);
  });

  it('a removed question is announced the same way, also hidden from sight', async () => {
    const user = userEvent.setup();
    fake.addDraft({ 'basics.usesAI': true, 'basics.aiPurpose': 'Sort letters.' }, 'd1');
    renderApp('/submissions/d1/describe');
    await ideaBox();
    // the page opens with answered questions folded to one line; Change opens the one asked about
    await user.click(await screen.findByRole('button', { name: 'Change AI' }));
    await user.click(within(usesAi()).getByRole('radio', { name: 'No' }));
    const line = await screen.findByText(/Your answer to "What would the AI do in this idea\?" is kept but will not be sent\./);
    const region = line.closest('[role="status"]') as HTMLElement;
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(isVisuallyHidden(region)).toBe(true);
  });

  it('in the one-question form too: the announcement is hidden, the new question shows its cue and reason, and it goes again on No', async () => {
    const user = userEvent.setup();
    const before = { ...COMPLETE_ROUND1 } as Record<string, never>;
    delete before['basics.usesAI'];
    delete before['basics.involvesPHI'];
    fake.addDraft(before, 'd1');
    renderApp('/submissions/d1/edit?step=6');
    await screen.findByRole('radiogroup', { name: /artificial intelligence/i });
    await user.click(within(usesAi()).getByRole('radio', { name: 'Yes' }));
    const line = await screen.findByText('One more question was added: What would the AI do in this idea?');
    expect(isVisuallyHidden(line.closest('[role="status"]') as HTMLElement)).toBe(true);
    expect(await screen.findByRole('textbox', { name: /What would the AI do in this idea/ })).toBeInTheDocument();
    expect(screen.getByText('Shown because: AI is expected.')).toBeInTheDocument();
    await user.click(within(usesAi()).getByRole('radio', { name: 'No' }));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: /What would the AI do in this idea/ })).toBeNull());
  });
});

describe('R4: one suggestion reads "Accept the suggestion"', () => {
  it('one pending suggestion: "Accept the suggestion"; two: "Accept all 2 suggestions"; never "Accept all 1 suggestion"', async () => {
    const user = userEvent.setup();
    await describeAndDraft(user, [sg('sg1', 'strat.problem', PROBLEM, 'q'), sg('sg2', 'basics.beneficiaries', 'Inpatient nurses.', 'q')]);
    expect(await screen.findByRole('button', { name: 'Accept all 2 suggestions' })).toBeInTheDocument();
    await user.click(within(await screen.findByRole('group', { name: /AI suggestion for: What problem/ })).getByRole('button', { name: /^Dismiss suggestion/ }));
    expect(await screen.findByRole('button', { name: 'Accept the suggestion' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Accept all/ })).toBeNull();
    expect(screen.getByText('1 suggestion to check')).toBeInTheDocument();
  });

  it('the one-suggestion button still accepts it through the batch route', async () => {
    const user = userEvent.setup();
    await describeAndDraft(user, [sg('sg1', 'strat.problem', PROBLEM, 'q')]);
    await user.click(await screen.findByRole('button', { name: 'Accept the suggestion' }));
    await screen.findByText(/Filled in 1 answer from the suggestions\./);
    expect(fake.submissions.get('d1')?.answers['strat.problem']).toBe(PROBLEM);
  });
});

describe('R5: the idea box on the AI page is not tagged optional', () => {
  const tag = /\((optional|required)\)/;

  it('shows neither "(optional)" nor "(required)" on the idea box, and no dangling reference to it, while the other questions keep their tag', async () => {
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/describe');
    const box = await ideaBox();
    const frame = holder('basics.ideaNarrative');
    expect(within(frame).queryByText(tag)).toBeNull();
    for (const id of (box.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)) expect(document.getElementById(id), id).not.toBeNull();
    expect(within(holder('basics.title')).getByText('(required)')).toBeInTheDocument();
    expect(within(holder('basics.usesAI')).getByText('(required)')).toBeInTheDocument();
  });

  it('keeps "(optional)" on the same question in form mode', async () => {
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    renderApp('/submissions/d1/edit?question=basics.ideaNarrative');
    await ideaBox();
    expect(within(holder('basics.ideaNarrative')).getByText('(optional)')).toBeInTheDocument();
  });
});

describe('R6: Enter in a single-line answer box continues, on the real form', () => {
  const stepNow = () => screen.getByRole('button', { current: 'step' }).textContent;

  it('Enter in the title box saves the answer and moves to the next step, as Continue does', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit');
    const title = await screen.findByRole('textbox', { name: /short title/i });
    const before = stepNow();
    await user.type(title, 'Bedside checklist{Enter}');
    await waitFor(() => expect(stepNow()).not.toBe(before));
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Bedside checklist');
  });

  it('Enter with the required answer missing shows the error summary and stays, as Continue does', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit');
    const title = await screen.findByRole('textbox', { name: /short title/i });
    const before = stepNow();
    await user.click(title);
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('group', { name: 'There is a problem' })).toBeInTheDocument();
    expect(stepNow()).toBe(before);
  });

  it('Enter in a long answer box makes a new line and stays', async () => {
    const user = userEvent.setup();
    fake.addDraft({ 'basics.title': 'Checklist' }, 'd1');
    renderApp('/submissions/d1/edit?question=strat.problem');
    const box = await screen.findByRole('textbox', { name: /problem or unmet need/i });
    const before = stepNow();
    await user.type(box, 'Line one{Enter}Line two');
    expect(box).toHaveValue('Line one\nLine two');
    expect(stepNow()).toBe(before);
  });
});

describe('R7: the check page shows the provenance label the API returns', () => {
  const withProvenance = () => {
    const d = fake.addDraft(COMPLETE_ROUND1, 'd1');
    d.provenance = { 'strat.problem': AI_PROVENANCE_LABEL, 'basics.beneficiaries': AI_PROVENANCE_EDITED_LABEL };
  };
  const row = (label: RegExp): HTMLElement => (screen.getByText(label).closest('div') as HTMLElement);

  it('shows the accepted label and the edited label, each beside its own answer', async () => {
    withProvenance();
    renderApp('/submissions/d1/review');
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    expect(within(row(/problem or unmet need/i)).getByText(AI_PROVENANCE_LABEL)).toBeInTheDocument();
    expect(within(row(/Who would benefit/i)).getByText(AI_PROVENANCE_EDITED_LABEL)).toBeInTheDocument();
    expect(screen.getAllByText(AI_PROVENANCE_LABEL)).toHaveLength(1);
    expect(screen.getAllByText(AI_PROVENANCE_EDITED_LABEL)).toHaveLength(1);
  });

  it('shows the label as the API words it, not its own', async () => {
    const d = fake.addDraft(COMPLETE_ROUND1, 'd1');
    d.provenance = { 'strat.problem': 'Suggested by AI, then reworded by you' };
    renderApp('/submissions/d1/review');
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    expect(within(row(/problem or unmet need/i)).getByText('Suggested by AI, then reworded by you')).toBeInTheDocument();
  });

  it('from the AI screen: an accepted and an edited suggestion both keep their mark on the check page', async () => {
    const user = userEvent.setup();
    const { 'strat.problem': _p, 'basics.beneficiaries': _b, ...rest } = COMPLETE_ROUND1;
    void _p;
    void _b;
    fake.ai.suggestions = [sg('sg1', 'strat.problem', PROBLEM, 'q'), sg('sg2', 'basics.beneficiaries', 'Inpatient nurses.', 'q')];
    fake.addDraft(rest, 'd1');
    renderApp('/submissions/d1/describe');
    await ideaBox();
    await user.click(within(await screen.findByRole('group', { name: /AI suggestion for: What problem/ })).getByRole('button', { name: /^Use suggestion/ }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /problem or unmet need/i })).toHaveValue(PROBLEM));
    await user.click(within(await screen.findByRole('group', { name: /AI suggestion for: Who would benefit/ })).getByRole('button', { name: /^Edit suggestion/ }));
    const who = screen.getByRole('textbox', { name: /Who would benefit/i });
    await waitFor(() => expect(who).toHaveFocus());
    await user.type(who, ' and planners');
    await waitFor(() => expect(screen.getByText(AI_PROVENANCE_EDITED_LABEL)).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Check and send' }));
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    expect(within(row(/problem or unmet need/i)).getByText(AI_PROVENANCE_LABEL)).toBeInTheDocument();
    expect(within(row(/Who would benefit/i)).getByText(AI_PROVENANCE_EDITED_LABEL)).toBeInTheDocument();
  });
});
