import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AiSuggestionResponse } from '@intake/shared/api/ai';
import { FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => fake.uninstall());

/** Press Tab until focus is on the element `find` returns (a keyboard user's search), at most `max` times. */
async function tabTo(user: ReturnType<typeof userEvent.setup>, find: () => HTMLElement | undefined, max = 40): Promise<HTMLElement> {
  for (let i = 0; i < max; i += 1) {
    await user.tab();
    const target = find();
    if (target && document.activeElement === target) return target;
  }
  throw new Error(`Tab never reached the element; stopped on <${document.activeElement?.tagName}> ${document.activeElement?.getAttribute('role')} ${document.body.textContent?.slice(100, 400)}`);
}
const button = (name: string | RegExp) => () => screen.queryByRole('button', { name }) ?? undefined;
const textbox = (name: RegExp) => () => screen.queryByRole('textbox', { name }) ?? undefined;

describe('Keyboard only: start, answer, check, send (Equity)', () => {
  it('a whole request can be completed with Tab, typing, arrows and Enter', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/new/innovation');
    await screen.findByRole('heading', { level: 1, name: 'Start an Innovation request' });

    // start page: Tab to "Start the questions" and press Enter
    await tabTo(user, button('Start the questions'));
    await user.keyboard('{Enter}');
    await screen.findByRole('textbox', { name: /short title/i });
    // the step bar is reachable by keyboard and says where we are
    expect(screen.getByRole('button', { name: /^Step 1: .*current step/ })).toHaveAttribute('aria-current', 'step');

    const answerAndContinue = async (label: RegExp, text: string): Promise<void> => {
      await screen.findByRole('textbox', { name: label });
      await tabTo(user, textbox(label));
      await user.keyboard(text);
      await tabTo(user, button('Continue'));
      await user.keyboard('{Enter}');
    };
    await answerAndContinue(/short title/i, 'Bedside checklist');
    await answerAndContinue(/problem or unmet need/i, 'Nurses re-enter steps.');
    await answerAndContinue(/Describe your idea in a few sentences/i, 'A tablet checklist.');
    await answerAndContinue(/Who would benefit/i, 'Inpatient nurses.');

    // sponsor: the directory combobox, by keyboard
    await screen.findByRole('combobox');
    await tabTo(user, () => screen.queryByRole('combobox') ?? undefined);
    await user.keyboard('Maria');
    await screen.findByRole('option', {}, { timeout: 3000 });
    await user.keyboard('{ArrowDown}{Enter}');
    await tabTo(user, button('Continue'));
    await user.keyboard('{Enter}');

    // two yes/no questions on one page: radios by arrow keys
    await screen.findAllByRole('radio', { name: 'No' });
    for (let group = 0; group < 2; group += 1) {
      // Tab into the group (it lands on "Yes"), arrow down to "No", which selects it
      let guard = 0;
      do await user.tab();
      while (!(document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'radio') && (guard += 1) < 30);
      await user.keyboard('{ArrowDown}');
      expect(document.activeElement).toHaveAccessibleName('No');
      expect(document.activeElement).toBeChecked();
    }
    await tabTo(user, button('Continue'));
    await user.keyboard('{Enter}');

    // optional narrative page, then the check page
    await screen.findByRole('textbox', { name: /in your own words/i });
    await tabTo(user, button('Continue'));
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'Check your answers before sending' });

    // send with the keyboard
    await tabTo(user, button('Send to the intake team'));
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toMatch(/\/sent$/));
    expect(screen.getByText('INN-2026-0007')).toBeInTheDocument();
    const sent = [...fake.submissions.values()][0];
    expect(sent?.stage).toBe('triage');
    expect(sent?.answers['basics.title']).toBe('Bedside checklist');
  }, 30_000);
});

describe('Keyboard only: describe it, let AI draft, accept all, answer the rest, check, send (D-53)', () => {
  const sg = (id: string, questionId: string, proposedValue: string, quote: string): AiSuggestionResponse => ({ id, jobId: 'j1', task: 'prefill', questionId, proposedValue, quote, status: 'pending' });

  it('the one-screen AI intake can be completed with Tab, typing, arrows and Enter', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/new/innovation');
    await screen.findByRole('heading', { level: 1, name: 'Start an Innovation request' });

    // choose the AI way in
    await tabTo(user, button('Describe my idea'));
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { level: 1, name: 'Describe your idea' });

    // type the idea, then draft (the button is reachable but says why while there is no text)
    const idea = await screen.findByRole('textbox', { name: /in your own words/ });
    await tabTo(user, () => idea);
    await user.keyboard('Nurses type the same discharge steps into three places.');
    await tabTo(user, button('Draft answers with AI'));
    await user.keyboard('{Enter}');
    fake.ai.suggestions = [
      sg('s1', 'basics.title', 'Discharge checklist', 'discharge steps'),
      sg('s2', 'strat.problem', 'Nurses re-enter steps.', 'same discharge steps'),
      sg('s3', 'basics.description', 'One checklist at the bedside.', 'three places'),
      sg('s4', 'basics.beneficiaries', 'Inpatient nurses.', 'Nurses'),
    ];
    expect(await screen.findByText(/^4 suggestions are ready to check\./)).toBeInTheDocument();

    // accept all, by keyboard; the result is said in words
    await tabTo(user, button('Accept all 4 suggestions'));
    await user.keyboard('{Enter}');
    expect(await screen.findByText(/Filled in 4 answers from the suggestions\./)).toBeInTheDocument();
    // Accept all is a settle point: the filled answers fold to one line each
    expect(screen.getByText('Discharge checklist')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /short title/i })).toBeNull();
    // Change opens it again with the accepted value in its editable field
    await tabTo(user, button(/^Change .*title/i), 60);
    await user.keyboard('{Enter}');
    expect(screen.getByRole('textbox', { name: /short title/i })).toHaveValue('Discharge checklist');

    // the sponsor: the directory combobox, by keyboard
    await tabTo(user, () => screen.queryByRole('combobox') ?? undefined);
    await user.keyboard('Maria');
    await screen.findByRole('option', {}, { timeout: 3000 });
    await user.keyboard('{ArrowDown}{Enter}');

    // the two yes/no questions: arrow to No
    for (let group = 0; group < 2; group += 1) {
      let guard = 0;
      do await user.tab();
      while (!(document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'radio') && (guard += 1) < 30);
      await user.keyboard('{ArrowDown}');
      expect(document.activeElement).toHaveAccessibleName('No');
      expect(document.activeElement).toBeChecked();
    }
    expect(await screen.findByText('7 of 7 answered')).toBeInTheDocument();

    // check, then send
    await tabTo(user, button('Check and send'));
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    await tabTo(user, button('Send to the intake team'));
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toMatch(/\/sent$/));
    const sent = [...fake.submissions.values()][0];
    expect(sent?.stage).toBe('triage');
    expect(sent?.answers['basics.title']).toBe('Discharge checklist');
    expect(sent?.answers['basics.ideaNarrative']).toBe('Nurses type the same discharge steps into three places.');
    // every filled answer says it came from a suggestion
    expect(sent?.provenance?.['basics.title']).toBe('Suggested by AI, accepted by you');
  }, 40_000);
});
