/**
 * The submitter answers the follow-up questions the analyst sent: one per page, each marked "Drafted with AI and
 * checked by the analyst", each answerable or "I can't answer this". Drafts (unconfirmed scores or summary, questions
 * not sent) never reach a submitter screen: the page reads only the submitter's own view.
 */
import { screen, within } from '@testing-library/react';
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
const followUps = [
  { id: 'fu.a1', label: 'Who owns the data today?', type: 'longText' as const, help: 'The team that keeps it.' },
  { id: 'fu.a2', label: 'Does a vendor see the data?', type: 'yesNo' as const },
];
const add = () => fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, infoRequest: asked, followUps });
const answerFirst = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(await screen.findByRole('textbox', { name: /Your response to the analyst/ }), 'Fine.');
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByRole('textbox', { name: /Who owns the data today/ });
};

describe('questions answered for an earlier request', () => {
  it('are listed read-only under "Answered earlier" and are not asked again', async () => {
    const user = userEvent.setup();
    fake.add({
      id: 'm1',
      stage: 'moreInfo',
      reference: 'INN-2026-0004',
      infoRequest: asked,
      followUps,
      answers: { ...COMPLETE_ROUND1, 'fu.old1': 'The lab team owns it.', 'fu.old2': { cannotAnswer: true } as never },
      answeredEarlier: [
        { id: 'fu.old1', label: 'Which team owns the equipment?', type: 'longText' },
        { id: 'fu.old2', label: 'What does it cost per year?', type: 'longText' },
      ],
    });
    renderApp('/submissions/m1/respond');
    const earlier = await screen.findByRole('region', { name: 'Answered earlier' });
    expect(within(earlier).getByText('Which team owns the equipment?')).toBeInTheDocument();
    expect(within(earlier).getByText('The lab team owns it.')).toBeInTheDocument();
    expect(within(earlier).getByText("You said: I can't answer this.")).toBeInTheDocument();
    expect(within(earlier).queryAllByRole('textbox')).toHaveLength(0);
    // Only the current request's questions are asked: the page count is the reply plus the two new follow-ups.
    await answerFirst(user);
    expect(screen.queryByRole('textbox', { name: /Which team owns the equipment/ })).toBeNull();
    await user.type(screen.getByRole('textbox', { name: /Who owns the data today/ }), 'The lab.');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('radiogroup', { name: /Does a vendor see the data/ });
    await user.click(screen.getByRole('radio', { name: 'No' }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
  });
});

describe('follow-up questions, one per page', () => {
  it('asks each follow-up on its own page with the AI-drafted label and the help text', async () => {
    const user = userEvent.setup();
    add();
    renderApp('/submissions/m1/respond');
    await answerFirst(user);
    expect(screen.getByText('Drafted with AI and checked by the analyst')).toBeInTheDocument();
    expect(screen.getByText('The team that keeps it.')).toBeInTheDocument();
    expect(screen.queryByText('Does a vendor see the data?')).toBeNull();
    await user.type(screen.getByRole('textbox', { name: /Who owns the data today/ }), 'The lab.');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('radiogroup', { name: /Does a vendor see the data/ })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Who owns the data today/ })).toBeNull();
    expect(screen.getByText('Drafted with AI and checked by the analyst')).toBeInTheDocument();
  });

  it('lets the person choose "I can\'t answer this", saves it, shows it back, and lets them answer after all', async () => {
    const user = userEvent.setup();
    add();
    renderApp('/submissions/m1/respond');
    await answerFirst(user);
    await user.click(screen.getByRole('button', { name: "I can't answer this" }));
    expect(await screen.findByText("You said: I can't answer this.")).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Who owns the data today/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('radiogroup', { name: /Does a vendor see the data/ });
    expect(fake.submissions.get('m1')?.answers['fu.a1']).toEqual({ cannotAnswer: true });
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await user.click(await screen.findByRole('button', { name: 'Answer it instead' }));
    expect(await screen.findByRole('textbox', { name: /Who owns the data today/ })).toBeInTheDocument();
  });

  it('sends once every follow-up is answered or declined, and the check page reads "I can\'t answer this"', async () => {
    const user = userEvent.setup();
    add();
    renderApp('/submissions/m1/respond');
    await answerFirst(user);
    await user.click(screen.getByRole('button', { name: "I can't answer this" }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(await screen.findByRole('radio', { name: 'No' }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    expect(screen.getByText("I can't answer this")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send my answers to Ana Shah' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
    expect(fake.submissions.get('m1')?.stage).toBe('triage');
  });

  it('passes axe on a follow-up page, and after choosing "I can\'t answer this"', async () => {
    const user = userEvent.setup();
    add();
    const { container } = renderApp('/submissions/m1/respond');
    await answerFirst(user);
    expect(await axe(container, noContrast)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: "I can't answer this" }));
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
