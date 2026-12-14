/**
 * The guided AI intake page, end to end with the fake API (ARCH-guided-ai-intake 5, 9): the one-line description
 * path, wireframe states a to f. Nothing here calls a real AI; the fake API plays the AI's part.
 */
import type { AiSuggestionResponse } from '@intake/shared/api/ai';
import { AI_ERROR_MESSAGES } from '@intake/shared/api/ai';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { HINT_AFTER_DRAFT, HINT_BEFORE_DRAFT } from '../../components/submission/AppDraftHint.tsx';
import { FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const ONE_LINE = 'A robot that hands out medications in inpatient rooms';
const TITLE_TEXT = 'Medication robot';
const DESC_TEXT = 'A robot that hands out medications in inpatient rooms.';
const sg = (id: string, questionId: string, proposedValue: AiSuggestionResponse['proposedValue'], quote: string): AiSuggestionResponse => ({
  id, jobId: 'j1', task: 'prefill', questionId, proposedValue, quote, status: 'pending',
});
const thin = (): AiSuggestionResponse[] => [sg('t1', 'basics.title', TITLE_TEXT, 'A robot'), sg('t2', 'basics.description', DESC_TEXT, 'hands out medications')];

type User = ReturnType<typeof userEvent.setup>;
const ideaBox = () => screen.findByRole('textbox', { name: /in your own words/ });
const guideText = () => screen.getAllByText(/^Next: |^Every question is answered/)[0]?.textContent;
const sendButton = () => screen.getByRole('button', { name: 'Check and send' });
const reasonText = () => document.getElementById(sendButton().getAttribute('aria-describedby') ?? '')?.textContent;
const aiRequests = () => fake.calls.filter((c) => c.method === 'POST' && /\/ai-jobs$/.test(c.path));

async function open(user: User) {
  fake.addDraft({}, 'd1');
  const app = renderApp('/submissions/d1/describe');
  await user.click(await ideaBox());
  return app;
}
async function draft(user: User, suggestions: AiSuggestionResponse[]) {
  await user.type(await ideaBox(), ONE_LINE);
  fake.ai.suggestions = suggestions;
  await user.click(screen.getByRole('button', { name: 'Draft answers with AI' }));
}

describe('Guided AI intake: one-line description', () => {
  it('a. before a draft: the hint says what AI does, the guide names the first question, the footer says why Check and send waits', async () => {
    const user = userEvent.setup();
    const { container } = await open(user);
    expect(screen.getByText(HINT_BEFORE_DRAFT)).toBeInTheDocument();
    expect(guideText()).toBe('Next: What is a short title for your idea?');
    expect(screen.getByRole('button', { name: 'Go to next question' })).toBeInTheDocument();
    expect(sendButton()).toHaveAttribute('aria-disabled', 'true');
    expect(reasonText()).toBe('Check and send is unavailable until 7 questions are answered: Title, Problem, Description, Who benefits, Sponsor, AI, Patient information.');
    expect(screen.queryByText(/suggestions? (is|are) ready/)).toBeNull();
    // the example is a closed disclosure under the idea box, not in the way
    const example = screen.getAllByText('Why we ask, and an example').map((e) => e.closest('details')!).find((d) => d.textContent?.includes('if you write it here'))!;
    expect(example.open).toBe(false);
    expect(example.textContent).toContain('Why we ask: if you write it here, the assistant can suggest answers to the other questions for you to check. Do not include patient details. Example: I want a small robot');
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('c. after a thin draft: counts, the after-draft hint and Next; focus does not move; nothing is filled in', async () => {
    const user = userEvent.setup();
    const { container } = await open(user);
    await draft(user, thin());
    const box = await ideaBox();
    box.focus();
    expect(await screen.findByText('2 suggestions are ready to check. 5 other questions need your answer.')).toBeInTheDocument();
    expect(box).toHaveFocus();
    expect(screen.getByText(HINT_AFTER_DRAFT)).toBeInTheDocument();
    expect(screen.queryByText(HINT_BEFORE_DRAFT)).toBeNull();
    expect(screen.getByText('5 need your answer')).toBeInTheDocument();
    expect(screen.getByText('2 suggestions to check')).toBeInTheDocument();
    expect(guideText()).toBe('Next: What is a short title for your idea? (AI suggestion to check)');
    expect(screen.getByRole('textbox', { name: /short title/i })).toHaveValue('');
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBeUndefined();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('d. Go to next question lands on Next, a revealed question appears under its parent with focus kept, answered ones fold and Change unfolds; e. everything answered enables Check and send', async () => {
    const user = userEvent.setup();
    const { container } = await open(user);
    await draft(user, thin());
    await screen.findByText('2 suggestions are ready to check. 5 other questions need your answer.');

    // Next is the Title with a suggestion: Go to next opens it and puts the cursor in it
    await user.click(screen.getByRole('button', { name: 'Go to next question' }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /short title/i })).toHaveFocus());
    await user.click(within(await screen.findByRole('group', { name: /AI suggestion for: What is a short title/ })).getByRole('button', { name: /^Use suggestion/ }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /short title/i })).toHaveValue(TITLE_TEXT));
    // using a suggestion folds nothing (R6)
    expect(screen.getByRole('textbox', { name: /short title/i })).toBeInTheDocument();
    expect(guideText()).toBe('Next: What problem or unmet need does this idea address?');

    // Go to next settles: the title folds to one line, the problem opens with its help open
    await user.click(screen.getByRole('button', { name: 'Go to next question' }));
    expect(await screen.findByRole('button', { name: 'Change Title' })).toBeInTheDocument();
    const problem = screen.getByRole('textbox', { name: /What problem/ });
    await waitFor(() => expect(problem).toHaveFocus());
    await user.type(problem, 'Nurses lose time on medication rounds.');
    expect(problem).toHaveFocus();

    // Change unfolds the title and puts the cursor in it
    await user.click(screen.getByRole('button', { name: 'Change Title' }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /short title/i })).toHaveFocus());
    expect(screen.queryByRole('button', { name: 'Change Title' })).toBeNull();

    // the description suggestion, then the rest by hand
    await user.click(within(await screen.findByRole('group', { name: /AI suggestion for: Describe your idea in a few sentences/ })).getByRole('button', { name: /^Use suggestion/ }));
    await user.type(screen.getByRole('textbox', { name: /Who would benefit/i }), 'Inpatient nurses.');
    await user.click(await screen.findByRole('combobox'));
    await user.keyboard('Maria');
    await user.click(await screen.findByRole('option', {}, { timeout: 3000 }));
    expect(sendButton()).toHaveAttribute('aria-disabled', 'true');
    expect(reasonText()).toBe('Check and send is unavailable until 2 questions are answered: AI, Patient information.');

    // Yes to AI reveals its follow-up directly under it; focus stays on the answer just given
    const aiGroup = screen.getByRole('radiogroup', { name: /artificial intelligence/i });
    await user.click(within(aiGroup).getByRole('radio', { name: 'Yes' }));
    const purpose = await screen.findByRole('textbox', { name: /What would the AI do in this idea/ });
    expect(within(aiGroup).getByRole('radio', { name: 'Yes' })).toHaveFocus();
    expect(screen.getByText('One more question was added: What would the AI do in this idea?')).toBeInTheDocument();
    const order = Array.from(container.querySelectorAll<HTMLElement>('[data-question-id]')).map((e) => e.dataset['questionId']);
    expect(order.indexOf('basics.aiPurpose')).toBe(order.indexOf('basics.usesAI') + 1);
    expect(reasonText()).toBe('Check and send is unavailable until 2 questions are answered: AI use, Patient information.');
    await user.type(purpose, 'Recognise pills.');
    await user.click(within(screen.getByRole('radiogroup', { name: /Protected Health Information/i })).getByRole('radio', { name: 'No' }));

    await waitFor(() => expect(sendButton()).not.toHaveAttribute('aria-disabled', 'true'));
    expect(guideText()).toBe('Every question is answered. Check and send when you are ready.');
    expect(screen.getByText('Every question is answered. Check and send when you are ready.', { selector: '[aria-live]' })).toBeInTheDocument();
    expect(screen.queryByText(/Check and send is unavailable/)).toBeNull();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('a reason in the footer takes the cursor to that question', async () => {
    const user = userEvent.setup();
    await open(user);
    await user.click(screen.getByRole('button', { name: 'Sponsor' }));
    await waitFor(() => expect(screen.getByRole('combobox')).toHaveFocus());
  });

  it('after Accept all the guide settles: the filled answers fold and the counts say what is left', async () => {
    const user = userEvent.setup();
    await open(user);
    await draft(user, thin());
    await user.click(await screen.findByRole('button', { name: 'Accept all 2 suggestions' }));
    await screen.findByText(/Filled in 2 answers from the suggestions\./);
    expect(await screen.findByRole('button', { name: 'Change Title' })).toBeInTheDocument();
    expect(screen.getByText('All suggestions checked. 5 questions need your answer.')).toBeInTheDocument();
    expect(guideText()).toBe('Next: What problem or unmet need does this idea address?');
  });

  it('f. a failed draft: the cause and Try again, no hint, no suggestion, the guide and the footer still lead', async () => {
    const user = userEvent.setup();
    fake.ai.job = [{ failed: 'timeout' }];
    const { container } = await open(user);
    await draft(user, []);
    expect(await screen.findByText(AI_ERROR_MESSAGES.timeout)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText(HINT_BEFORE_DRAFT)).toBeNull();
    expect(screen.queryByText(HINT_AFTER_DRAFT)).toBeNull();
    expect(screen.queryByRole('group', { name: /AI suggestion for/ })).toBeNull();
    expect(guideText()).toBe('Next: What is a short title for your idea?');
    expect(reasonText()).toContain('7 questions are answered');
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('nothing found: says so and counts what is left', async () => {
    const user = userEvent.setup();
    await open(user);
    await draft(user, []);
    expect(await screen.findByText('There was nothing to suggest. 7 questions need your answer.')).toBeInTheDocument();
    expect(screen.getByText(HINT_AFTER_DRAFT)).toBeInTheDocument();
  });
});

describe('Guided AI intake: when the AI is asked and when the list moves (hard rules)', () => {
  const later = (): AiSuggestionResponse[] => [sg('p1', 'strat.problem', 'Nurses lose time.', 'hands out'), sg('p2', 'basics.beneficiaries', 'Inpatient nurses.', 'inpatient rooms')];
  const questionOrder = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('[data-question-id]')).map((e) => e.dataset['questionId']);

  it('sends nothing to the AI while the person types in the idea box or in any answer; only the draft button does', async () => {
    const user = userEvent.setup();
    await open(user);
    await user.type(await ideaBox(), ONE_LINE);
    await user.type(screen.getByRole('textbox', { name: /short title/i }), 'Medication robot');
    await user.type(screen.getByRole('textbox', { name: /What problem/ }), 'Nurses lose time.');
    await user.click(within(screen.getByRole('radiogroup', { name: /Protected Health Information/i })).getByRole('radio', { name: 'No' }));
    await user.click(screen.getByRole('textbox', { name: /in your own words/ }));
    await user.tab();
    await user.tab();
    await waitFor(() => expect(fake.calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(aiRequests()).toHaveLength(0);
    fake.ai.suggestions = [];
    await user.click(screen.getByRole('button', { name: 'Draft answers with AI' }));
    await waitFor(() => expect(aiRequests()).toHaveLength(1));
  });

  it('a draft finishing is a settle point: the answers the person typed fold to one line', async () => {
    const user = userEvent.setup();
    await open(user);
    await user.type(screen.getByRole('textbox', { name: /short title/i }), 'Medication robot');
    expect(screen.queryByRole('button', { name: 'Change Title' })).toBeNull();
    await draft(user, later());
    await screen.findByText(/^2 suggestions are ready to check\./);
    expect(await screen.findByRole('button', { name: 'Change Title' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /short title/i })).toBeNull();
    expect(screen.getByText('Medication robot')).toBeInTheDocument();
  });

  it('a draft finishing while the cursor is in the list folds nothing and moves nothing (also when the typing is in a question that is not Next); it folds when the cursor leaves', async () => {
    const user = userEvent.setup();
    const { container } = await open(user);
    fake.ai.job = ['running'];
    await draft(user, later());
    await user.type(screen.getByRole('textbox', { name: /short title/i }), 'Medication robot');
    // Next is now the problem question; the person types in the description instead
    const description = screen.getByRole('textbox', { name: /Describe your idea in a few sentences/ });
    await user.type(description, 'Hands out medicines.');
    const before = questionOrder(container);
    fake.ai.job = ['succeeded'];
    await screen.findByText(/^2 suggestions are ready to check\./);
    expect(description).toHaveFocus();
    expect(description).toHaveValue('Hands out medicines.');
    expect(screen.getByRole('textbox', { name: /short title/i })).toHaveValue('Medication robot');
    expect(screen.queryByRole('button', { name: /^Change (Title|Description)$/ })).toBeNull();
    expect(container.querySelectorAll('details[open]')).toHaveLength(0);
    expect(questionOrder(container)).toEqual(before);
    // the cursor leaves the list: the waiting settle happens
    await user.click(await ideaBox());
    expect(await screen.findByRole('button', { name: 'Change Title' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change Description' })).toBeInTheDocument();
  });

  it('after a thin draft the header count and the footer sentence agree: 2 suggestions to check, 5 need an answer, 7 listed and 2 marked; Use takes the mark and the name away', async () => {
    const user = userEvent.setup();
    await open(user);
    await draft(user, thin());
    await screen.findByText('2 suggestions are ready to check. 5 other questions need your answer.');
    expect(screen.getByText('2 suggestions to check')).toBeInTheDocument();
    expect(screen.getByText('5 need your answer')).toBeInTheDocument();
    expect(reasonText()).toBe(
      'Check and send is unavailable until 7 questions are answered: Title (suggestion to check), Problem, Description (suggestion to check), Who benefits, Sponsor, AI, Patient information.',
    );
    await user.click(within(await screen.findByRole('group', { name: /AI suggestion for: What is a short title/ })).getByRole('button', { name: /^Use suggestion/ }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /short title/i })).toHaveValue(TITLE_TEXT));
    expect(screen.getByText('1 suggestion to check')).toBeInTheDocument();
    expect(screen.getByText('5 need your answer')).toBeInTheDocument();
    expect(reasonText()).toBe(
      'Check and send is unavailable until 6 questions are answered: Problem, Description (suggestion to check), Who benefits, Sponsor, AI, Patient information.',
    );
  });

  it('a draft finishing while the cursor is in the idea box folds the answered questions (as designed) and leaves the idea box, its focus and its caret alone', async () => {
    const user = userEvent.setup();
    await open(user);
    fake.ai.job = ['running'];
    await draft(user, later());
    await user.type(screen.getByRole('textbox', { name: /short title/i }), 'Medication robot');
    const box = (await ideaBox()) as HTMLTextAreaElement;
    box.focus();
    box.setSelectionRange(7, 12);
    const value = box.value;
    expect(screen.queryByRole('button', { name: 'Change Title' })).toBeNull();
    fake.ai.job = ['succeeded'];
    await screen.findByText(/^2 suggestions are ready to check\./);
    expect(await screen.findByRole('button', { name: 'Change Title' })).toBeInTheDocument();
    expect(box).toHaveFocus();
    expect(box).toHaveValue(value);
    expect(box.selectionStart).toBe(7);
    expect(box.selectionEnd).toBe(12);
  });
});
