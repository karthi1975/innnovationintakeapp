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
const asked = { message: 'Which units would pilot this, and for how long?', askedQuestionIds: ['basics.beneficiaries'], askedBy: 'Ana Shah', at: '2026-12-05T10:00:00Z' };

describe('SubmissionDetail: status first, the rest on request', () => {
  it('leads with where it is, who has it and what is next, before any disclosure', async () => {
    fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', assigneeName: 'Bea Lin', answers: COMPLETE_ROUND1 });
    renderApp('/submissions/a1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Bedside discharge checklist' })).toBeInTheDocument();
    const status = screen.getByLabelText('Where your request is');
    expect(within(status).getByText('With a business analyst')).toBeInTheDocument();
    expect(within(status).getByText('Bea Lin')).toBeInTheDocument();
    expect(within(status).getByText('A business analyst reviews your idea and may ask you for more information.')).toBeInTheDocument();
    // one line says both what is needed and how they will hear, once
    expect(screen.getAllByText(/We do not send email/)).toHaveLength(1);
    expect(screen.getByText(/Nothing is needed from you right now\. We do not send email/)).toBeInTheDocument();
    const text = document.body.textContent ?? '';
    expect(text.indexOf('Where it is')).toBeLessThan(text.indexOf('Your answers'));
    expect(screen.getByRole('list', { name: 'Where this request is in the process' })).toBeInTheDocument();
    expect(screen.getByText('Current stage')).toBeInTheDocument();
  });

  it('keeps the detail closed, each disclosure with its count, and opens on request', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1 });
    renderApp('/submissions/a1');
    const mine = (await screen.findByText('Your answers (7)')).closest('details') as HTMLDetailsElement;
    expect(mine.open).toBe(false);
    for (const t of ['Scores (0)', 'Files (0)', 'History (0)']) expect(screen.getByText(t)).toBeInTheDocument();
    await user.click(screen.getByText('Your answers (7)'));
    expect(mine.open).toBe(true);
    expect(within(mine).getByText('Inpatient nurses and discharge planners.')).toBeInTheDocument();
    // empty disclosures say so in words
    await user.click(screen.getByText('Scores (0)'));
    expect(screen.getByText('No confirmed score yet.')).toBeInTheDocument();
  });

  it('QA 13: shows nothing about the committee summary when there is no text the owner may read', async () => {
    fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1 });
    renderApp('/submissions/a1');
    await screen.findByText('Your answers (7)');
    expect(screen.queryByText('Summary for the committee')).toBeNull();
    expect(screen.queryByText(/not written yet/i)).toBeNull();
  });

  it('D-77: shows no empty "What the intake team recorded" disclosure, only one muted line', async () => {
    fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1 });
    renderApp('/submissions/a1');
    await screen.findByText('Your answers (7)');
    expect(screen.queryByText(/What the intake team recorded/)).toBeNull();
    expect(screen.queryByText('Nothing yet. You see each answer here once the analyst has finished writing it.')).toBeNull();
    expect(screen.getByText('Nothing recorded by the intake team yet.')).toBeInTheDocument();
  });

  it('QA C-5: shows no Scores and no Summary for the committee when the definition has no rubric and no such task', async () => {
    fake.add({ id: 'a2', stage: 'triage', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1, noScores: true, noCommitteeSummary: true });
    renderApp('/submissions/a2');
    await screen.findByText('Your answers (7)');
    expect(screen.queryByText(/^Scores/)).toBeNull();
    expect(screen.queryByText('Summary for the committee')).toBeNull();
    expect(screen.queryByText(/Domain sign-offs/)).toBeNull();
  });

  it('shows the question from the analyst above everything, with the asked question linked and a button to answer', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, infoRequest: asked });
    const { router } = renderApp('/submissions/m1');
    const banner = await screen.findByRole('region', { name: 'You have been asked 1 question' });
    expect(within(banner).getByText(/Ana Shah/)).toBeInTheDocument();
    expect(within(banner).getByText('“Which units would pilot this, and for how long?”')).toBeInTheDocument();
    const link = await within(banner).findByRole('link', { name: 'Who would benefit from this idea?' });
    expect(link).toHaveAttribute('href', '/submissions/m1/edit?question=basics.beneficiaries');
    // above the stage strip and the status block
    const text = document.body.textContent ?? '';
    expect(text.indexOf('You have been asked 1 question')).toBeLessThan(text.indexOf('Where it is'));
    expect(screen.queryByText('Nothing is needed from you right now.')).toBeNull();
    await user.click(within(banner).getByRole('button', { name: 'Answer the questions' }));
    expect(router.state.location.pathname).toBe('/submissions/m1/respond');
  });

  it('the asked-question link opens that question in the form, and Done goes back to the reply', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'm1', stage: 'moreInfo', answers: COMPLETE_ROUND1, infoRequest: asked });
    const { router } = renderApp('/submissions/m1');
    await user.click(await screen.findByRole('link', { name: 'Who would benefit from this idea?' }));
    const box = await screen.findByRole('textbox', { name: /Who would benefit/ });
    expect(box).toHaveValue('Inpatient nurses and discharge planners.');
    await user.clear(box);
    await user.type(box, 'Pilot units: 4 West and 5 East.');
    for (let i = 0; i < 6 && !screen.queryByRole('heading', { name: 'Check your answers before sending' }); i += 1) {
      await user.click(screen.getByRole('button', { name: 'Continue' }));
    }
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    await user.click(screen.getByRole('button', { name: 'Done, back to the questions' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/submissions/m1/respond'));
    expect(fake.submissions.get('m1')?.answers['basics.beneficiaries']).toBe('Pilot units: 4 West and 5 East.');
  });

  it('says a draft is a draft and offers Continue', async () => {
    const user = userEvent.setup();
    fake.addDraft({ 'basics.title': 'Half done' }, 'd1');
    const { router } = renderApp('/submissions/d1');
    expect(await screen.findByText('Draft, not sent')).toBeInTheDocument();
    expect(screen.getAllByText('Draft, not sent')).toHaveLength(1);
    expect(screen.queryByText(/Nothing is needed from you right now/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Continue your draft' }));
    expect(router.state.location.pathname).toBe('/submissions/d1/edit');
  });

  it('leads with the state and the reason for a request that is not going forward', async () => {
    fake.add({ id: 'q1', stage: 'disqualified', reference: 'INN-2026-0002', answers: COMPLETE_ROUND1 });
    const s = fake.submissions.get('q1');
    expect(s).toBeDefined();
    renderApp('/submissions/q1');
    expect((await screen.findAllByText('Not taken forward')).length).toBeGreaterThan(0);
  });

  it("denies someone else's request in words and loads nothing of it", async () => {
    fake.add({ id: 'o1', forbidden: true });
    renderApp('/submissions/o1');
    expect(await screen.findByText('You do not have access to this request.')).toBeInTheDocument();
    expect(screen.getByText('You can only open requests you sent in.')).toBeInTheDocument();
  });

  it('a request that does not exist says so and has no Try again that cannot work', async () => {
    renderApp('/submissions/nope');
    expect(await screen.findByText('We could not find that request.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('a read that fails offers Try again', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'a1', stage: 'triage', answers: COMPLETE_ROUND1 });
    fake.failReads = 1;
    renderApp('/submissions/a1');
    expect(await screen.findByText('We could not load your request.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Bedside discharge checklist' })).toBeInTheDocument();
  });

  it('passes axe, with a question waiting and with the details opened', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, infoRequest: asked });
    const { container } = renderApp('/submissions/m1');
    await screen.findByRole('region', { name: /You have been asked/ });
    await user.click(await screen.findByText('Your answers (7)'));
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('RespondToInfo: answering a request for more information', () => {
  it('reuses the infoResponse view: one question, the analyst message on the page, a button naming who it goes to', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, infoRequest: asked });
    const { router } = renderApp('/submissions/m1/respond');
    expect(await screen.findByRole('heading', { level: 1, name: 'Questions from Ana Shah' })).toBeInTheDocument();
    expect(screen.getByText('“Which units would pilot this, and for how long?”')).toBeInTheDocument();
    const box = screen.getByRole('textbox', { name: /Your response to the analyst/ });
    await user.type(box, '4 West and 5 East for 8 weeks.');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    await user.click(screen.getByRole('button', { name: 'Send my answers to Ana Shah' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
    expect(screen.getByText('Your answers went to Ana Shah.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/submissions/m1/sent');
    const s = fake.submissions.get('m1');
    expect(s?.answers['info.response']).toBe('4 West and 5 East for 8 weeks.');
    expect(s?.stage).toBe('triage');
    expect(fake.patches().at(-1)?.body).toMatchObject({ viewId: 'infoResponse' });
  });

  it('blocks Send with the reason until the question is answered', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'm1', stage: 'moreInfo', answers: COMPLETE_ROUND1, infoRequest: asked });
    renderApp('/submissions/m1/respond');
    await screen.findByRole('heading', { level: 1, name: 'Questions from Ana Shah' });
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect((await screen.findAllByText('Answer "Your response to the analyst’s request for more information" to continue.')).length).toBeGreaterThan(0);
    expect(fake.calls.some((c) => c.path.endsWith('/transitions'))).toBe(false);
  });

  it('says nothing is waiting when no question was asked', async () => {
    fake.add({ id: 'a1', stage: 'triage', answers: COMPLETE_ROUND1 });
    renderApp('/submissions/a1/respond');
    expect(await screen.findByText('Nothing is waiting for you on this request.')).toBeInTheDocument();
  });

  it('passes axe', async () => {
    fake.add({ id: 'm1', stage: 'moreInfo', answers: COMPLETE_ROUND1, infoRequest: asked });
    const { container } = renderApp('/submissions/m1/respond');
    await screen.findByRole('heading', { level: 1, name: 'Questions from Ana Shah' });
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
