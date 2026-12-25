/**
 * Defects found by driving the submitter screens in a real browser (P1: D1-D7) and the suggestion count (E1).
 * Each test failed before its fix. Layout facts jsdom can compute (display, max-width) are asserted on
 * the computed style; the pixel result is for the browser.
 */
import type { AiSuggestionResponse } from '@intake/shared/api/ai';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const NARRATIVE = 'On the wards we type the same discharge steps into three places.';

const suggestion = (id: string, questionId: string, proposedValue: AiSuggestionResponse['proposedValue']): AiSuggestionResponse => ({
  id,
  jobId: 'j1',
  task: 'prefill',
  questionId,
  proposedValue,
  quote: 'the same discharge steps',
  status: 'pending',
});

const display = (el: HTMLElement): string => getComputedStyle(el).display;

describe('D1: a heading and its intro are separate blocks', () => {
  it('on the start page', async () => {
    renderApp('/new/innovation');
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Start an Innovation request' });
    const intro = screen.getByText(/Choose how to begin/);
    expect(display(h1)).not.toBe('inline');
    expect(intro.tagName).toBe('P');
    expect(h1.contains(intro)).toBe(false);
  });

  it('on the describe page', async () => {
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/describe');
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Describe your idea' });
    const intro = screen.getByText(/Write your idea in your own words, then let AI draft answers/);
    expect(display(h1)).not.toBe('inline');
    expect(intro.tagName).toBe('P');
  });
});

describe('D2: the heading follows the saved title', () => {
  it('shows a typed title as soon as it is saved', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit');
    await user.type(await screen.findByRole('textbox', { name: /short title/i }), 'Bedside checklist');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Bedside checklist'));
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveTextContent('Untitled');
  });

  it('shows an accepted AI title as soon as it is used', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = [suggestion('t1', 'basics.title', 'Discharge checklist')];
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit');
    await user.click(await screen.findByRole('button', { name: /^Use suggestion for/ }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Discharge checklist'));
  });
});

describe('D3: the narrative typed on the describe page is shown in the form', () => {
  it('is on the check page after client-side navigation, not "Not answered"', async () => {
    const user = userEvent.setup();
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    renderApp('/submissions/d1/describe');
    await user.type(await screen.findByRole('textbox', { name: /in your own words/ }), NARRATIVE);
    await user.click(screen.getByRole('button', { name: 'Answer one question at a time' }));
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    expect(fake.submissions.get('d1')?.answers['basics.ideaNarrative']).toBe(NARRATIVE);
    const row = screen.getByText('Your idea in your own words', { exact: false }).closest('div') as HTMLElement;
    expect(row).toHaveTextContent(NARRATIVE);
    expect(row).not.toHaveTextContent('Not answered');
  });
});

describe('D4/E1: AI suggestion captions and the pending count', () => {
  const stepNow = () => screen.getByRole('button', { current: 'step' }).textContent;
  async function next(user: ReturnType<typeof userEvent.setup>) {
    const before = stepNow();
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(stepNow()).not.toBe(before));
  }
  async function untilCheckPage(user: ReturnType<typeof userEvent.setup>) {
    for (let i = 0; i < 9 && screen.queryByRole('heading', { name: 'Check your answers before sending' }) === null; i += 1) {
      await next(user);
    }
    return screen.findByRole('heading', { name: 'Check your answers before sending' });
  }

  it('reads accepted after Use this answer and edited only when the person changed it; both pages agree', async () => {
    const user = userEvent.setup();
    const { 'strat.problem': _p, 'basics.beneficiaries': _b, ...rest } = COMPLETE_ROUND1;
    void _p;
    void _b;
    fake.ai.suggestions = [suggestion('sg1', 'strat.problem', 'Nurses lose time.'), suggestion('sg2', 'basics.beneficiaries', 'Inpatient nurses.')];
    fake.addDraft(rest, 'd1');
    renderApp('/submissions/d1/edit');
    await user.click(await screen.findByRole('button', { name: /^Use suggestion for/ }));
    await screen.findByDisplayValue('Nurses lose time.');
    expect(screen.getByText('Suggested by AI, accepted by you')).toBeInTheDocument();
    expect(screen.queryByText(/Edited from an AI suggestion/)).toBeNull();

    for (let i = 0; i < 4 && screen.queryByRole('textbox', { name: /Who would benefit/i }) === null; i += 1) {
      await next(user);
    }
    await user.click(await screen.findByRole('button', { name: /^Edit suggestion for/ }));
    await user.type(screen.getByRole('textbox', { name: /Who would benefit/i }), ' and planners');
    expect(screen.getByText('Suggested by AI, edited by you')).toBeInTheDocument();

    await untilCheckPage(user);
    const dl = document.querySelector('dl') as HTMLElement;
    expect(within(dl).getByText('Suggested by AI, accepted by you')).toBeInTheDocument();
    expect(within(dl).getByText('Suggested by AI, edited by you')).toBeInTheDocument();
  });

  it('counts the suggestions still to check on the form page, and counts down as they are decided', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = [suggestion('sg1', 'basics.title', 'Checklist'), suggestion('sg2', 'strat.problem', 'Nurses lose time.')];
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit');
    expect(await screen.findByText('2 of 2 suggestions still to check')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Use suggestion for/ }));
    expect(await screen.findByText('1 of 2 suggestions still to check')).toBeInTheDocument();
    expect(fake.calls.filter((c) => c.path.endsWith('/decision'))).toHaveLength(1);
  });

  it('shows no count when nothing is waiting', async () => {
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit');
    await screen.findByRole('textbox', { name: /short title/i });
    expect(screen.queryByText(/suggestions? still to check/)).toBeNull();
  });

  it('lists a pending suggestion on the check page with a Check suggestion link that opens its question, accepting nothing', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = [suggestion('sg1', 'basics.ideaNarrative', 'A narrative.')];
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    const { container } = renderApp('/submissions/d1/edit');
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    expect(await screen.findByText('1 of 1 suggestion still to check')).toBeInTheDocument();
    expect(await axe(container, noContrast)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: /Check suggestion/ }));
    expect(await screen.findByRole('group', { name: /AI suggestion for/ })).toBeInTheDocument();
    expect(fake.calls.some((c) => c.path.endsWith('/decision'))).toBe(false);
    expect(fake.submissions.get('d1')?.answers['basics.ideaNarrative']).toBeUndefined();
  });
});

describe('D5: Continue lines up with the content when there is no Back', () => {
  it('has no spacer before Continue on the first step', async () => {
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit');
    const next = await screen.findByRole('button', { name: 'Continue' });
    expect(next.previousElementSibling).toBeNull();
  });
});

describe('D6: the reply page', () => {
  const asked = { message: 'Which units would pilot this?', askedQuestionIds: ['basics.beneficiaries'], askedBy: 'Ana Shah', at: '2026-12-05T10:00:00Z' };

  it('says the answers are saved once, and the banner shares the form column', async () => {
    fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, infoRequest: asked });
    const { container } = renderApp('/submissions/m1/respond');
    const banner = (await screen.findByRole('heading', { name: /You have been asked/ })).closest('section') as HTMLElement;
    expect(screen.getAllByText(/Your answers are saved as you go\./)).toHaveLength(1);
    const column = banner.parentElement as HTMLElement;
    expect(getComputedStyle(column).maxWidth).toBe('720px');
    const next = screen.getByRole('button', { name: 'Continue' });
    expect(next.previousElementSibling).toBeNull();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('D7: the request page', () => {
  // Changed on purpose (D-96): the stage strip is gone from the request page; the line under the title says where it is.
  it('names the type, and has no stage strip', async () => {
    fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1 });
    const { container } = renderApp('/submissions/a1');
    expect(await screen.findByText('INN-2026-0003 · Innovation')).toBeInTheDocument();
    expect(screen.queryByText(/· innovation/)).toBeNull();
    expect(screen.queryByRole('list', { name: 'Where this request is in the process' })).toBeNull();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
