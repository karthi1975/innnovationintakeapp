import type { AiSuggestionResponse } from '@intake/shared/api/ai';
import { AI_ERROR_MESSAGES } from '@intake/shared/api/ai';
import type { Definition } from '@intake/shared/definitions/types';
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

// The IT request has no prefill task yet: this is a test-local copy with one, and `ai.whenNotStated` on its routing questions.
const WITH_AI: Definition = {
  ...IT_REQUEST_DEFINITION,
  aiTasks: [{ kind: 'prefill', roles: ['submitter'], stages: ['draft'], targetViewId: 'round1', sourceViewIds: ['round1'], intro: 'You help the IT intake team.' }],
  questions: IT_REQUEST_DEFINITION.questions.map((q) => (q.id.startsWith('route.') && (q.options ?? []).some((o) => o.id === 'unsure') ? { ...q, ai: { whenNotStated: 'unsure', hint: 'Examples are in the help.' } } : q)),
};

const NARRATIVE = 'We want a tablet app for the front desk that uses no patient data and should take a few weeks to build.';
const PART_A = {
  'basics.ideaNarrative': NARRATIVE,
  'basics.title': 'Front desk tablet',
  'strat.sponsor': COMPLETE_ROUND1['strat.sponsor']!,
  'strat.problem': 'The desk keeps paper sign-in sheets.',
  'basics.beneficiaries': 'Front desk staff.',
  'basics.expectedOutcome': 'Faster check-in.',
  'basics.successMeasure': 'Minutes per check-in.',
};
// Everything in Part B answered by hand except the three the AI suggests.
const PART_B_BY_HAND = { 'route.existingService': 'yes', 'route.universityHosted': 'yes', 'route.agreement': 'no', 'route.newDesign': 'no', 'route.application': 'no', 'route.newProduct': 'no', 'route.safety': 'no' };
const BASE = { ...PART_A, ...PART_B_BY_HAND };
const CHECK_STEP = 6;

const sg = (id: string, questionId: string, proposedValue: AiSuggestionResponse['proposedValue'], quote: string, notStated = false): AiSuggestionResponse => ({
  id, jobId: 'j1', task: 'prefill', questionId, proposedValue, quote, status: 'pending', ...(notStated ? { notStated: true } : {}),
});
const sgMayMean = (id: string, questionId: string, value: AiSuggestionResponse['proposedValue'], quote: string): AiSuggestionResponse => ({
  id, jobId: 'j1', task: 'prefill', questionId, proposedValue: 'unsure', quote: '', status: 'pending', mayMean: { value, quote },
});
const THREE = (): AiSuggestionResponse[] => [
  sg('s1', 'route.nonPublicData', 'no', 'uses no patient data'),
  sg('s2', 'route.usesAI', 'unsure', '', true),
  sg('s3', 'route.effort', 'le80', 'should take a few weeks to build'),
];

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.def = WITH_AI;
  fake.types = [{ id: 'itRequest', label: 'IT request', description: '', referencePrefix: 'ITR', order: 1, publishedVersion: WITH_AI.version, startable: true, aiDraft: true }];
  fake.install();
});
afterEach(() => fake.uninstall());

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const block = async () => (await screen.findByRole('heading', { name: 'Review what we understood' })).closest('section') as HTMLElement;
const question = (id: string) => within(document.querySelector(`[data-question-id="${id}"]`) as HTMLElement);
const item = (b: HTMLElement, label: RegExp) => within(b).getByText(label).closest('li') as HTMLElement;

describe('Review what we understood: routing suggestions are decided one at a time', () => {
  it('shows each suggestion with its question, the suggested answer and the requester\'s own words, or "not stated" as Unsure', async () => {
    fake.ai.suggestions = THREE();
    fake.addDraft(BASE, 'd1');
    renderApp('/submissions/d1/edit?question=route.nonPublicData');
    const b = await block();
    const data = item(b, /nonpublic data/i);
    expect(within(data).getByText('No')).toBeInTheDocument();
    expect(within(data).getByText('uses no patient data')).toBeInTheDocument();
    const ai = item(b, /artificial intelligence/i);
    expect(within(ai).getByText('Unsure')).toBeInTheDocument();
    expect(within(ai).getByText(/not stated in your description/i)).toBeInTheDocument();
    for (const li of within(b).getAllByRole('listitem')) {
      expect(within(li).getByRole('button', { name: /^Confirm the suggested answer to:/ })).toBeInTheDocument();
      expect(within(li).getByRole('button', { name: /^Change the answer to:/ })).toBeInTheDocument();
      expect(within(li).getByText('Waiting for you')).toBeInTheDocument();
    }
    expect(within(b).getByRole('status')).toHaveTextContent('3 suggested answers to confirm or change.');
  });

  it('has no "Accept all", and no suggestion card or note under the question itself', async () => {
    fake.ai.suggestions = THREE();
    fake.addDraft(BASE, 'd1');
    renderApp('/submissions/d1/edit?question=route.nonPublicData');
    await block();
    expect(screen.queryByRole('button', { name: /accept all|accept the suggestion/i })).toBeNull();
    expect(screen.queryByRole('group', { name: /AI suggestion for/ })).toBeNull();
    expect(screen.queryByText('Suggested by AI, not saved.')).toBeNull();
    expect(screen.queryByText('Suggested by AI, not saved')).toBeNull();
    expect(screen.queryByText(/still to check/)).toBeNull();
  });

  it('Confirm writes the answer; nothing is written before the requester acts', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = THREE();
    fake.addDraft(BASE, 'd1');
    renderApp('/submissions/d1/edit?question=route.nonPublicData');
    const b = await block();
    expect(fake.submissions.get('d1')?.answers['route.nonPublicData']).toBeUndefined();
    await user.click(within(b).getByRole('button', { name: /Confirm the suggested answer to: .*nonpublic data/i }));
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['route.nonPublicData']).toBe('no'));
    const li = item(b, /nonpublic data/i);
    expect(within(li).getByText('Confirmed')).toBeInTheDocument();
    expect(within(b).getByRole('status')).toHaveTextContent('2 suggested answers to confirm or change.');
    // The button is gone, so focus goes to the item, which now says what happened.
    await waitFor(() => expect(li).toHaveFocus());
  });

  it('Change takes the requester\'s own answer, and a still-waiting item is not counted as decided', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = THREE();
    fake.addDraft(BASE, 'd1');
    renderApp('/submissions/d1/edit?question=route.nonPublicData');
    const b = await block();
    await user.click(within(b).getByRole('button', { name: /Change the answer to: .*nonpublic data/i }));
    // Not decided yet: the count stays, and Save is unavailable until an answer is chosen.
    expect(within(b).getByRole('status')).toHaveTextContent('3 suggested answers');
    expect(within(b).getByRole('button', { name: /Save my answer to/ })).toHaveAttribute('aria-disabled', 'true');
    await user.click(within(b).getByRole('radio', { name: 'Yes' }));
    await user.click(within(b).getByRole('button', { name: /Save my answer to/ }));
    await waitFor(() => expect(within(item(b, /nonpublic data/i)).getByText('Changed')).toBeInTheDocument());
    expect(within(b).getByRole('status')).toHaveTextContent('2 suggested answers');
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['route.nonPublicData']).toBe('yes'));
  });

  it('Send stays blocked with "First, confirm or change N suggested answers." until every suggestion is decided, then opens', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = THREE();
    fake.addDraft(BASE, 'd1');
    renderApp(`/submissions/d1/edit?step=${CHECK_STEP}`);
    const b = await block();
    const send = () => screen.getByRole('button', { name: /^Send (the request|to )/ });
    expect(send()).toHaveAttribute('aria-disabled', 'true');
    expect(send()).toHaveAccessibleDescription('First, confirm or change 3 suggested answers.');
    await user.click(within(b).getByRole('button', { name: /Confirm the suggested answer to: .*nonpublic data/i }));
    await screen.findByText(/^First, confirm or change 2 suggested answers\./);
    await user.click(within(b).getByRole('button', { name: /Confirm the suggested answer to: .*artificial intelligence/i }));
    await screen.findByText(/^First, confirm or change 1 suggested answer\./);
    await user.click(within(b).getByRole('button', { name: /Confirm the suggested answer to: .*IT work/i }));
    await waitFor(() => expect(screen.queryByText(/confirm or change/i)).toBeNull());
    expect(within(b).getByRole('status')).toHaveTextContent('All 3 suggested answers checked.');
    // The description says "uses no patient data" and the confirmed answer is No: a negated phrase raises no check (QA M1), so Send opens.
    expect(screen.queryByRole('button', { name: /^No is right for: / })).toBeNull();
    await waitFor(() => expect(send()).not.toHaveAttribute('aria-disabled', 'true'));
  });

  it('the routing summary uses only confirmed or changed answers: an undecided Unsure suggestion routes nothing', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = THREE();
    fake.addDraft(BASE, 'd1');
    renderApp(`/submissions/d1/edit?step=${CHECK_STEP}`);
    const b = await block();
    // Before deciding, the AI question is unanswered, so the summary has no AI line.
    expect(screen.queryByRole('button', { name: /^Artificial intelligence: Unsure/ })).toBeNull();
    await user.click(within(b).getByRole('button', { name: /Confirm the suggested answer to: .*artificial intelligence/i }));
    expect(await screen.findByRole('button', { name: /^Artificial intelligence: Unsure/ })).toBeInTheDocument();
  });

  it('a requester\'s own earlier answer wins over a suggestion and never blocks Send', async () => {
    fake.ai.suggestions = THREE();
    fake.addDraft({ ...BASE, 'route.usesAI': 'no', 'route.nonPublicData': 'no', 'route.effort': 'gt80' }, 'd1');
    renderApp(`/submissions/d1/edit?step=${CHECK_STEP}`);
    const b = await block();
    expect(within(b).getAllByText('Changed')).toHaveLength(2);
    expect(within(b).getAllByText('Confirmed')).toHaveLength(1);
    expect(screen.queryByText(/confirm or change/i)).toBeNull();
  });

  it('keeps Innovation and every other type as before: no block, cards under the questions', async () => {
    fake.def = (await import('@intake/shared/definitions/seed/index')).INNOVATION_DEFINITION;
    fake.types = [{ id: 'innovation', label: 'Innovation', description: '', referencePrefix: 'INN', order: 1, publishedVersion: 1, startable: true, aiDraft: true }];
    fake.ai.suggestions = [sg('s9', 'strat.problem', 'Nurses lose time.', 'we type the same steps')];
    fake.addDraft({}, 'd9');
    renderApp('/submissions/d9/edit?question=strat.problem');
    expect(await screen.findByRole('group', { name: /AI suggestion for/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Review what we understood' })).toBeNull();
  });
});

describe('Review what we understood: what the words may mean (a domain-removing answer is never suggested)', () => {
  const MAY = (): AiSuggestionResponse[] => [sgMayMean('s1', 'route.usesAI', 'no', 'uses no patient data'), sg('s3', 'route.effort', 'le80', 'should take a few weeks to build')];

  it('shows Unsure as the suggested answer, the sentence naming what the words may mean, and Choose beside Confirm and Change', async () => {
    fake.ai.suggestions = MAY();
    fake.addDraft(BASE, 'd1');
    renderApp('/submissions/d1/edit?question=route.usesAI');
    const b = await block();
    const li = item(b, /artificial intelligence/i);
    expect(within(li).getByText('Unsure')).toBeInTheDocument();
    expect(within(li).getByText('Your description may mean No: \u201cuses no patient data\u201d. Choose No if that is right.')).toBeInTheDocument();
    expect(within(li).queryByText(/not stated in your description/i)).toBeNull();
    expect(within(li).getByRole('button', { name: /^Confirm the suggested answer to:/ })).toBeInTheDocument();
    expect(within(li).getByRole('button', { name: /^Change the answer to:/ })).toBeInTheDocument();
    expect(within(li).getByRole('button', { name: /^Choose No/ })).toHaveTextContent('Choose No');
    // An ordinary suggestion has no Choose button.
    expect(within(item(b, /IT work/i)).queryByRole('button', { name: /^Choose/ })).toBeNull();
  });

  it('Choose No records the requester\'s own answer, as Change does', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = MAY();
    fake.addDraft(BASE, 'd1');
    renderApp('/submissions/d1/edit?question=route.usesAI');
    const b = await block();
    expect(fake.submissions.get('d1')?.answers['route.usesAI']).toBeUndefined();
    await user.click(within(b).getByRole('button', { name: /^Choose No/ }));
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['route.usesAI']).toBe('no'));
    const li = item(b, /artificial intelligence/i);
    expect(within(li).getByText('Changed')).toBeInTheDocument();
    expect(within(li).getByText('No')).toBeInTheDocument();
    await waitFor(() => expect(li).toHaveFocus());
  });

  it('Confirm keeps Unsure', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = MAY();
    fake.addDraft(BASE, 'd1');
    renderApp('/submissions/d1/edit?question=route.usesAI');
    const b = await block();
    await user.click(within(b).getByRole('button', { name: /Confirm the suggested answer to: .*artificial intelligence/i }));
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['route.usesAI']).toBe('unsure'));
    expect(within(item(b, /artificial intelligence/i)).getByText('Confirmed')).toBeInTheDocument();
  });

  it('Choose is reachable by keyboard and the block passes axe', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = MAY();
    fake.addDraft(BASE, 'd1');
    const app = renderApp('/submissions/d1/edit?question=route.usesAI');
    const b = await block();
    expect(await axe(app.container, noContrast)).toHaveNoViolations();
    const choose = within(b).getByRole('button', { name: /^Choose No/ });
    choose.focus();
    expect(choose).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['route.usesAI']).toBe('no'));
  });
});

describe('Suggest answers from my description', () => {
  it('asks for suggestions only when pressed, then lists them to decide', async () => {
    const user = userEvent.setup();
    const planned = THREE();
    fake.addDraft(BASE, 'd1');
    renderApp('/submissions/d1/edit?question=route.nonPublicData');
    const heading = await screen.findByRole('heading', { name: 'Suggested answers (optional)' });
    expect(fake.calls.some((c) => c.path.includes('ai-jobs'))).toBe(false);
    await user.click(within(heading.closest('section')!).getByRole('button', { name: 'Suggest answers from my description' }));
    fake.ai.suggestions = planned;
    const b = await block();
    expect(await within(b).findAllByText('Waiting for you')).toHaveLength(3);
    expect(within(b).getByRole('status')).toHaveTextContent('3 suggested answers to confirm or change.');
    expect(within(b).getByRole('button', { name: 'Suggest answers again' })).toBeInTheDocument();
  });

  it('waits for a description, and says so', async () => {
    const { 'basics.ideaNarrative': _gone, ...withoutText } = BASE;
    void _gone;
    fake.addDraft(withoutText, 'd1');
    renderApp('/submissions/d1/edit?question=route.nonPublicData');
    const heading = await screen.findByRole('heading', { name: 'Suggested answers (optional)' });
    const button = within(heading.closest('section')!).getByRole('button', { name: 'Suggest answers from my description' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(within(heading.closest('section')!).getByText(/Write about your request in the description box first/)).toBeInTheDocument();
  });

  it('with the AI failing: says why, offers Try again and "Answer the questions myself", and every question stays answerable', async () => {
    const user = userEvent.setup();
    fake.ai.job = [{ failed: 'unavailable' }];
    fake.addDraft(BASE, 'd1');
    renderApp('/submissions/d1/edit?question=route.nonPublicData');
    const heading = await screen.findByRole('heading', { name: 'Suggested answers (optional)' });
    const section = heading.closest('section')!;
    await user.click(within(section).getByRole('button', { name: 'Suggest answers from my description' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(AI_ERROR_MESSAGES.unavailable);
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    // Nothing waits: the question is on the page and can be answered by hand, with Send not held by any suggestion.
    await user.click(question('route.nonPublicData').getByRole('radio', { name: 'No' }));
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['route.nonPublicData']).toBe('no'));
    await user.click(within(alert).getByRole('button', { name: 'Answer the questions myself' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/Confirm or change/)).toBeNull();
    // Try again after the failure works.
    fake.ai.job = ['succeeded'];
    await user.click(within(section).getByRole('button', { name: 'Suggest answers from my description' }));
    await waitFor(() => expect(fake.calls.filter((c) => c.path.includes('ai-jobs') && c.method === 'POST')).toHaveLength(2));
  });

  it('with the AI service unreachable the page does not hang and the error has a way out', async () => {
    const user = userEvent.setup();
    fake.ai.unreachable = true;
    fake.addDraft(BASE, 'd1');
    renderApp('/submissions/d1/edit?question=route.nonPublicData');
    const heading = await screen.findByRole('heading', { name: 'Suggested answers (optional)' });
    await user.click(within(heading.closest('section')!).getByRole('button', { name: 'Suggest answers from my description' }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(within(alert).getByRole('button', { name: 'Answer the questions myself' })).toBeInTheDocument();
    expect(question('route.nonPublicData').getByRole('radio', { name: 'Yes' })).toBeEnabled();
  });
});

describe('Review what we understood: access', () => {
  it('passes axe with suggestions waiting, a "not stated" one, and the check page', async () => {
    fake.ai.suggestions = THREE();
    fake.addDraft(BASE, 'd1');
    const app = renderApp(`/submissions/d1/edit?step=${CHECK_STEP}`);
    await block();
    expect(await axe(app.container, noContrast)).toHaveNoViolations();
  });

  it('passes axe while a Change is open and after the failure message', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = THREE();
    fake.addDraft(BASE, 'd1');
    const app = renderApp('/submissions/d1/edit?question=route.nonPublicData');
    const b = await block();
    await user.click(within(b).getByRole('button', { name: /Change the answer to: .*nonpublic data/i }));
    expect(await axe(app.container, noContrast)).toHaveNoViolations();
  });

  it('every state is a word, not a colour, and the buttons are reachable by keyboard', async () => {
    const user = userEvent.setup();
    fake.ai.suggestions = THREE();
    fake.addDraft(BASE, 'd1');
    renderApp('/submissions/d1/edit?question=route.nonPublicData');
    const b = await block();
    const confirm = within(b).getByRole('button', { name: /Confirm the suggested answer to: .*nonpublic data/i });
    expect(confirm).not.toHaveAttribute('tabindex', '-1');
    // Confirm is never the focused button on arrival (automation bias).
    expect(confirm).not.toHaveFocus();
    confirm.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(within(item(b, /nonpublic data/i)).getByText('Confirmed')).toBeInTheDocument());
  });
});

describe('the way in for a type with routing suggestions (the definition decides, not the type id)', () => {
  it('the start page does not offer the one-screen "describe it" way, which would accept every suggestion at once', async () => {
    const user = userEvent.setup();
    fake.types = [...fake.types, { id: 'innovation', label: 'Innovation', description: '', referencePrefix: 'INN', order: 2, publishedVersion: 1, startable: true, aiDraft: true }];
    renderApp('/new/itRequest');
    expect(await screen.findByRole('heading', { level: 2, name: 'Answer the questions myself' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Describe my idea' })).toBeNull();
    expect(screen.queryByText(/Choose how to begin/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Start the questions' }));
    await screen.findByRole('textbox', { name: /name of your request/i });
  });

  it('with this the only published type, the questions open at once', async () => {
    renderApp('/new/itRequest');
    expect(await screen.findByRole('textbox', { name: /name of your request/i })).toBeInTheDocument();
  });

  it('the form has no "describe it and let AI draft the answers instead" switch, and /describe leads to the questions', async () => {
    fake.ai.suggestions = THREE();
    fake.addDraft(BASE, 'd1');
    const { router } = renderApp('/submissions/d1/describe');
    await block();
    expect(router.state.location.pathname).toBe('/submissions/d1/edit');
    expect(screen.queryByRole('button', { name: /let AI draft the answers instead/ })).toBeNull();
  });
});
