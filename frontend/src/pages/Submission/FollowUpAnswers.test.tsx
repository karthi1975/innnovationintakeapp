/**
 * The submitter answers the follow-up questions the analyst sent, on the one reply page (S29): each marked "Drafted with AI and
 * checked by the analyst", each answerable or "I can't answer this". Drafts (unconfirmed scores or summary, questions
 * not sent) never reach a submitter screen: the page reads only the submitter's own view.
 */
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
const asked = { message: 'Two more things, please.', askedQuestionIds: [], askedBy: 'Ana Shah', at: '2026-12-01T09:00:00.000Z' };
const askedAgain = { ...asked, message: 'Which units?', askedQuestionIds: ['basics.beneficiaries'] };
const followUps = [
  { id: 'fu.a1', label: 'Who owns the data today?', type: 'longText' as const, help: 'The team that keeps it.' },
  { id: 'fu.a2', label: 'Does a vendor see the data?', type: 'yesNo' as const },
];
const add = (over: object = {}) => fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, infoRequest: askedAgain, followUps, ...over });
const reply = () => screen.findByRole('textbox', { name: /Your response to the analyst/ });
const sendButton = () => screen.getByRole('button', { name: 'Send my answers to Ana Shah' });
describe('questions answered for an earlier request', () => {
  it('are listed read-only under "Answered earlier" and are not asked again', async () => {
    add({
      infoRequest: asked,
      answers: { ...COMPLETE_ROUND1, 'fu.old1': 'The lab team owns it.', 'fu.old2': { cannotAnswer: true } as never },
      answeredEarlier: [
        { id: 'fu.old1', label: 'Which team owns the equipment?', type: 'longText' },
        { id: 'fu.old2', label: 'What does it cost per year?', type: 'longText' },
      ],
    });
    renderApp('/submissions/m1/respond');
    const earlier = (await screen.findByText('Answered earlier (2)')).closest('details')!;
    expect(within(earlier).getByText('Which team owns the equipment?')).toBeInTheDocument();
    expect(within(earlier).getByText('The lab team owns it.')).toBeInTheDocument();
    expect(within(earlier).getByText("You said: I can't answer this.")).toBeInTheDocument();
    expect(within(earlier).queryAllByRole('textbox')).toHaveLength(0);
    expect(earlier).not.toHaveAttribute('open');
    expect(screen.queryByRole('textbox', { name: /Which team owns the equipment/ })).toBeNull();
  });
});

describe('the old answer in the question asked again', () => {
  it('is quoted exactly as written, and an answer over about 120 characters is shortened to its start with the whole of it in the box', async () => {
    const long = `${'A long answer about the pilot units. '.repeat(5)}The end.`;
    add({ answers: { ...COMPLETE_ROUND1, 'basics.beneficiaries': long } });
    renderApp('/submissions/m1/respond');
    const box = await screen.findByRole('textbox', { name: /Who would benefit from this idea/ });
    expect(box).toHaveValue(long);
    const caption = screen.getByText(/^You answered “/);
    expect(caption.textContent).toMatch(/^You answered “.{1,121}…” Is that still right\?$/);
    expect(caption.textContent).not.toContain('The end.');
  });

  it('names a choice by its label in the same quotes', async () => {
    add({ infoRequest: { ...askedAgain, askedQuestionIds: ['basics.usesAI'] } });
    renderApp('/submissions/m1/respond');
    expect(await screen.findByText('You answered “No”. Is that still right?')).toBeInTheDocument();
  });
});

describe('the reply, on one page', () => {
  it('has the heading with the count, who asked, the message, the question asked again with its old answer, the follow-ups and the reply, with one red button', async () => {
    add();
    renderApp('/submissions/m1/respond');
    expect(await screen.findByRole('heading', { level: 1, name: 'Answer 3 questions' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByText(/Ana Shah asked/)).toBeInTheDocument();
    expect(screen.getByText('“Which units?”')).toBeInTheDocument();
    // Asked again: the old answer stands in the box, and the box says so.
    expect(screen.getByRole('textbox', { name: /Who would benefit from this idea/ })).toHaveValue('Inpatient nurses and discharge planners.');
    expect(screen.getByText('You answered “Inpatient nurses and discharge planners.” Is that still right?')).toBeInTheDocument();
    // Follow-ups: marked as drafted by AI, each with "I can't answer this".
    expect(screen.getAllByText('Drafted with AI and checked by the analyst')).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: "I can't answer this" })).toHaveLength(2);
    // Only the questions asked: no other answer of the request is a box here, and nothing pages.
    expect(screen.queryByRole('textbox', { name: /What problem does this solve/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(sendButton()).toHaveAttribute('data-variant', 'primary');
    expect(screen.getAllByRole('button').filter((b) => b.getAttribute('data-variant') === 'primary')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Finish later' })).toBeInTheDocument();
    expect(screen.getByText('Answer every question to send.')).toBeInTheDocument();
  });

  it('puts "Why we ask" behind the icon', async () => {
    const user = userEvent.setup();
    add();
    renderApp('/submissions/m1/respond');
    await reply();
    const why = screen.getByRole('button', { name: 'Why we ask: Who owns the data today?' });
    expect(why).toHaveAttribute('aria-expanded', 'false');
    await user.click(why);
    expect(why).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('The team that keeps it.')).toBeVisible();
  });

  it('a question asked again saves to the first form, the reply and the follow-ups to the second, and never conflicts with itself', async () => {
    const user = userEvent.setup();
    add();
    renderApp('/submissions/m1/respond');
    const box = await screen.findByRole('textbox', { name: /Who would benefit from this idea/ });
    await user.clear(box);
    await user.type(box, 'Pilot units: 4 West.');
    await user.type(await reply(), 'Pilot on 4 West.');
    await user.type(screen.getByRole('textbox', { name: /Who owns the data today/ }), 'The lab.');
    await waitFor(() => expect(fake.submissions.get('m1')?.answers['fu.a1']).toBe('The lab.'));
    const saved = fake.patches().map((p) => p.body as { viewId: string; answers: Record<string, unknown>; expectedVersion: number });
    for (const p of saved) {
      const ids = Object.keys(p.answers);
      expect(p.viewId, ids.join()).toBe(ids.every((id) => id === 'basics.beneficiaries') ? 'round1' : 'infoResponse');
    }
    expect(saved.some((p) => p.viewId === 'round1')).toBe(true);
    expect(saved.some((p) => p.viewId === 'infoResponse')).toBe(true);
    expect(fake.submissions.get('m1')?.answers).toMatchObject({ 'basics.beneficiaries': 'Pilot units: 4 West.', 'info.response': 'Pilot on 4 West.' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByText(/Someone else changed/)).toBeNull();
  });

  it('with answers missing, Send is not sent: every missing question is marked and the line says why', async () => {
    const user = userEvent.setup();
    add();
    renderApp('/submissions/m1/respond');
    await reply();
    expect(sendButton()).toHaveAttribute('aria-disabled', 'true');
    await user.click(sendButton());
    expect(await screen.findAllByText(/Error:/)).toHaveLength(3);
    expect(fake.calls.some((c) => /transitions/.test(c.path))).toBe(false);
    expect(fake.submissions.get('m1')?.stage).toBe('moreInfo');
  });

  it('lets the person choose "I can\'t answer this", shows it back, and lets them answer after all', async () => {
    const user = userEvent.setup();
    add();
    renderApp('/submissions/m1/respond');
    await reply();
    await user.click(screen.getAllByRole('button', { name: "I can't answer this" })[0]!);
    expect(await screen.findByText("You said: I can't answer this.")).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Who owns the data today/ })).toBeNull();
    await waitFor(() => expect(fake.submissions.get('m1')?.answers['fu.a1']).toEqual({ cannotAnswer: true }));
    await user.click(screen.getByRole('button', { name: 'Answer it instead' }));
    expect(await screen.findByRole('textbox', { name: /Who owns the data today/ })).toBeInTheDocument();
  });

  it('sends once every question is answered or declined, and goes to the receipt', async () => {
    const user = userEvent.setup();
    add();
    const { router } = renderApp('/submissions/m1/respond');
    await reply();
    await user.type(await reply(), 'Pilot on 4 West.');
    await user.click(screen.getAllByRole('button', { name: "I can't answer this" })[0]!);
    await user.click(within(screen.getByRole('radiogroup', { name: /Does a vendor see the data/ })).getByRole('radio', { name: 'No' }));
    await waitFor(() => expect(sendButton()).not.toHaveAttribute('aria-disabled', 'true'));
    expect(screen.queryByText('Answer every question to send.')).toBeNull();
    await user.click(sendButton());
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/submissions/m1/sent');
    expect(fake.submissions.get('m1')?.stage).toBe('triage');
  });

  it('a second round opens with an empty reply and the first round in one closed fold', async () => {
    add({
      earlierInfo: [{ question: 'Which units?', askedBy: 'Ana Shah', askedAt: '2026-11-01T09:00:00.000Z', reply: 'Med-surg first.' }],
      infoRequest: { ...askedAgain, message: 'And the title?' },
    });
    renderApp('/submissions/m1/respond');
    expect(await reply()).toHaveValue('');
    const fold = screen.getByText('Earlier questions (1)').closest('details')!;
    expect(fold).not.toHaveAttribute('open');
    expect(within(fold).getByText('Med-surg first.')).toBeInTheDocument();
  });

  it('says nothing is waiting when nothing is asked', async () => {
    add({ stage: 'triage' });
    renderApp('/submissions/m1/respond');
    expect(await screen.findByText('Nothing is waiting for you on this request.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('passes axe, with the questions open, with the errors shown and after "I can\'t answer this"', async () => {
    const user = userEvent.setup();
    add();
    const { container } = renderApp('/submissions/m1/respond');
    await reply();
    expect(await axe(container, noContrast)).toHaveNoViolations();
    await user.click(sendButton());
    await screen.findAllByText(/Error:/);
    expect(await axe(container, noContrast)).toHaveNoViolations();
    await user.click(screen.getAllByRole('button', { name: "I can't answer this" })[0]!);
    await screen.findByText("You said: I can't answer this.");
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('drafts never appear on a submitter screen', () => {
  it("reads only the submitter's own view: no staff AI route is called, and only confirmed scores and summary are shown", async () => {
    fake.add({
      id: 'a1',
      stage: 'governance',
      reference: 'INN-2026-0003',
      answers: COMPLETE_ROUND1,
      scores: [{ domain: 'security', label: 'Security', score: 4, scaleMax: 10, confirmedBy: 'Security reviewer', rationale: 'Meets the need.', rubricLabel: 'Sample rubric' }],
      committeeSummary: 'The confirmed summary.',
    });
    renderApp('/submissions/a1');
    const scores = (await screen.findByText('Scores (1)')).closest('details')!;
    // The top of the scale comes from the response, and who confirmed it is a role with the IT domain, not a name.
    expect(within(scores).getByText('Security: 4 of 10 (Sample rubric)')).toBeInTheDocument();
    expect(within(scores).getByText('Confirmed by Security reviewer')).toBeInTheDocument();
    expect(within(scores).queryByText(/of 5/)).toBeNull();
    expect(screen.getByText('The confirmed summary.')).toBeInTheDocument();
    expect(fake.calls.some((c) => /\/score|committee-summary|follow-ups|ai-jobs/.test(c.path))).toBe(false);
  });

  it('says in words when a score or the summary was confirmed before the answers changed', async () => {
    fake.add({
      id: 'a1',
      stage: 'governance',
      reference: 'INN-2026-0003',
      answers: COMPLETE_ROUND1,
      scores: [
        {
          domain: 'security',
          label: 'Security',
          score: 4,
          scaleMax: 5,
          confirmedBy: 'Security reviewer',
          rationale: 'Meets the need.',
          outdated: true,
          outdatedLabel: 'Confirmed before the answers changed',
        },
      ],
      committeeSummary: 'The confirmed summary.',
      committeeSummaryOutdated: true,
    });
    renderApp('/submissions/a1');
    const scores = (await screen.findByText('Scores (1)')).closest('details')!;
    expect(within(scores).getByText('Confirmed before the answers changed')).toBeInTheDocument();
    const summary = screen.getByText('Summary for the committee').closest('details')!;
    expect(within(summary).getByText('Confirmed before the answers changed')).toBeInTheDocument();
  });

  it('shows no score and no summary text before anything is confirmed', async () => {
    fake.add({ id: 'a1', stage: 'governance', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1 });
    renderApp('/submissions/a1');
    // Changed on purpose (S23): no Scores fold at all until a score is sent.
    await screen.findByText('Your answers (7)');
    expect(screen.queryByText(/^Scores/)).toBeNull();
    expect(screen.queryByText('No confirmed score yet.')).toBeNull();
    // Nothing about the committee summary until the owner has text to read.
    expect(screen.queryByText('Summary for the committee')).toBeNull();
    expect(screen.queryByText('It has not been written yet.')).toBeNull();
  });
});
