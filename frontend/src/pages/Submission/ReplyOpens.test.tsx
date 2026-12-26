/**
 * Y1: a question asked again, once changed, can open another required question of round 1. The server's `respondInfo` needs round 1 whole, so the
 * reply page must hold what that check would name: whenever Send looks ready, the server's own check (the shared `viewComplete` of round 1) passes.
 */
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { viewComplete } from '@intake/shared/engine/answers/index';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';
import { replyFormOf } from './replyForm.ts';
import { ROUND1, atOpen, pageOrder, shownExtras } from './replyPlan.ts';

const DEF = IT_REQUEST_DEFINITION;
const IT_ANSWERS: Record<string, AnswerValue> = {
  'basics.title': 'Faster badge printing',
  'strat.problem': 'New staff wait days for a badge.',
  'basics.beneficiaries': 'New staff and the badge office.',
  'basics.expectedOutcome': 'Badges ready on the first day.',
  'basics.successMeasure': 'Share of badges ready on day one.',
  'strat.sponsor': COMPLETE_ROUND1['strat.sponsor']!,
  'route.existingService': 'yes',
  'route.agreement': 'no',
  'route.newDesign': 'no',
  'route.nonPublicData': 'yes',
  'basics.involvesPHI': 'no',
  'route.application': 'no',
  'route.newProduct': 'no',
  'route.usesAI': 'unsure',
  'route.safety': 'no',
  'route.effort': 'le80',
};
const HOSTED = 'Will the solution be hosted or operated by the University or University of Utah Health?';
const info = (asked: string[]) => ({
  message: 'Please look again.',
  askedQuestionIds: asked,
  followUpIds: [],
  followUps: [],
  answeredEarlier: [],
  askedBy: 'Bea Lin',
  at: '2026-12-01T09:00:00.000Z',
});

/** What the page does, as functions: the shown questions and whether Send looks ready, for these answers. */
function page(asked: string[], opened: Record<string, AnswerValue>, now: Record<string, AnswerValue>) {
  const open = atOpen(DEF, opened);
  const form = replyFormOf(DEF, info(asked) as never, {}, open);
  const reply = { ...now, 'info.response': 'Done.' };
  const shown = shownExtras(form.definition, 'reply', form.extras, open, reply, new Set());
  const order = pageOrder(form.definition, form.asked, shown, form.followUpIds, 'info.response');
  const missing = viewComplete(form.definition, 'reply', reply).missing.map((m) => m.questionId);
  return { shown, order, missing, ready: missing.length === 0, server: viewComplete(DEF, ROUND1, now) };
}

describe('the page holds what the server would name (shared functions)', () => {
  it('existing IT service Yes -> No opens "hosted": it is shown directly under the asked question and blocks Send', () => {
    const p = page(['route.existingService'], IT_ANSWERS, { ...IT_ANSWERS, 'route.existingService': 'no' });
    expect(p.server.missing.map((m) => m.label)).toContain(HOSTED);
    expect(p.shown.has('route.universityHosted')).toBe(true);
    expect(p.order.slice(0, 2)).toEqual(['route.existingService', 'route.universityHosted']);
    expect(p.ready).toBe(false);
  });

  it('changed back to Yes, it goes away and Send is ready', () => {
    const p = page(['route.existingService'], IT_ANSWERS, IT_ANSWERS);
    expect(p.shown.size).toBe(0);
    expect(p.ready).toBe(true);
  });

  it('one answered and visible when the page opened, and not asked again, is not shown; one missing then is shown before the reply', () => {
    const { 'route.agreement': _a, ...without } = IT_ANSWERS;
    void _a;
    const p = page(['basics.beneficiaries'], without, without);
    expect(p.shown.has('route.agreement')).toBe(true);
    expect(p.order.at(-2)).toBe('route.agreement');
    expect(p.shown.has('route.safety')).toBe(false);
  });

  it('once shown it stays while visible: answering it does not remove it, and a reopened page does not list it again', () => {
    const opened = { ...IT_ANSWERS, 'route.existingService': 'no' };
    const now = { ...opened, 'route.universityHosted': 'yes' };
    const open = atOpen(DEF, opened);
    const form = replyFormOf(DEF, info(['route.existingService']) as never, {}, open);
    const stuck = new Set(['route.universityHosted']);
    expect(shownExtras(form.definition, 'reply', form.extras, open, { ...now, 'info.response': 'x' }, stuck).has('route.universityHosted')).toBe(true);
    // Opened again after it was saved: answered and visible then, so not on the page.
    expect(page(['route.existingService'], now, now).shown.size).toBe(0);
  });

  const asks = DEF.views.find((v) => v.id === ROUND1)!.questionIds.map((id) => DEF.questions.find((q) => q.id === id)!);
  const valuesOf = (q: Question): AnswerValue[] =>
    q.options
      ? q.options.map((o) => (q.type === 'multiChoice' ? { selected: [o.id] } : o.id))
      : q.type === 'yesNo'
        ? [true, false]
        : q.type === 'longText' || q.type === 'shortText'
          ? ['Some words.']
          : [];
  const cases = asks.flatMap((q) => valuesOf(q).map((v) => [q.id, JSON.stringify(v), v] as const));

  it.each(cases)(
    'every question that can be asked again, each value (%s = %s): when Send looks ready, the server check passes, and what it names stands on the page',
    (id, _label, value) => {
      const now = { ...IT_ANSWERS, [id]: value };
      const p = page([id], IT_ANSWERS, now);
      if (p.ready) expect(p.server.complete, `Send looks ready but the server names ${p.server.missing.map((m) => m.label).join(' | ')}`).toBe(true);
      for (const m of p.server.missing) expect(p.order.includes(m.questionId), `${m.label} is not on the page`).toBe(true);
    },
  );
});

describe('the reply page, through the fake API (the IT request)', () => {
  let fake: FakeSubmissionApi;
  beforeEach(() => {
    fake = new FakeSubmissionApi();
    fake.install();
    fake.def = DEF;
    fake.add({
      id: 'm1',
      stage: 'moreInfo',
      reference: 'ITR-2026-0001',
      answers: IT_ANSWERS,
      infoRequest: { message: 'Is it within a service?', askedQuestionIds: ['route.existingService'], askedBy: 'Bea Lin', at: '2026-12-01T09:00:00.000Z' },
    });
  });
  afterEach(() => fake.uninstall());
  const noOf = async (user: ReturnType<typeof userEvent.setup>) => {
    const group = await screen.findByRole('radiogroup', { name: /existing, approved IT service/ });
    await user.click(within(group).getByRole('radio', { name: 'No' }));
  };

  it('opens the hosted question under the asked one, counts it for Send, keeps it while answered, and sends', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/m1/respond');
    await noOf(user);
    const hosted = await screen.findByRole('radiogroup', { name: HOSTED });
    expect(screen.getByRole('heading', { level: 1, name: 'Answer 1 question' })).toBeInTheDocument();
    expect(screen.getByText('One more question was added: ' + HOSTED)).toBeInTheDocument();
    const asked = screen.getByRole('radiogroup', { name: /existing, approved IT service/ });
    expect(asked.compareDocumentPosition(hosted) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.type(screen.getByRole('textbox', { name: /Your response to the/ }), 'No, it needs a change.');
    expect(screen.getByRole('button', { name: 'Send my answers to Bea Lin' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(within(hosted).getByRole('radio', { name: 'Yes' }));
    // Answered, it stays on the page.
    expect(screen.getByRole('radiogroup', { name: HOSTED })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send my answers to Bea Lin' })).not.toHaveAttribute('aria-disabled', 'true'));
    await user.click(screen.getByRole('button', { name: 'Send my answers to Bea Lin' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
    expect(fake.submissions.get('m1')?.answers['route.universityHosted']).toBe('yes');
    expect(
      fake.patches().some((p) => (p.body as { viewId: string; answers: object }).viewId === 'round1' && 'route.universityHosted' in (p.body as { answers: object }).answers),
    ).toBe(true);
  });

  it('changed back, the opened question goes away and Send is ready again', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/m1/respond');
    await noOf(user);
    await screen.findByRole('radiogroup', { name: HOSTED });
    await user.click(within(screen.getByRole('radiogroup', { name: /existing, approved IT service/ })).getByRole('radio', { name: 'Yes' }));
    await waitFor(() => expect(screen.queryByRole('radiogroup', { name: HOSTED })).toBeNull());
    await user.type(screen.getByRole('textbox', { name: /Your response to the/ }), 'Fine as it was.');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send my answers to Bea Lin' })).not.toHaveAttribute('aria-disabled', 'true'));
  });

  it('opened again after the change was saved: the answered question is not asked again, and Send is ready', async () => {
    fake.submissions.get('m1')!.answers = { ...IT_ANSWERS, 'route.existingService': 'no', 'route.universityHosted': 'yes' };
    const user = userEvent.setup();
    renderApp('/submissions/m1/respond');
    await user.type(await screen.findByRole('textbox', { name: /Your response to the/ }), 'Done.');
    expect(screen.queryByRole('radiogroup', { name: HOSTED })).toBeNull();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send my answers to Bea Lin' })).not.toHaveAttribute('aria-disabled', 'true'));
  });

  it('a round 1 question that was already missing when the page opened is on it, before the reply', async () => {
    const { 'route.agreement': _gone, ...rest } = IT_ANSWERS;
    void _gone;
    fake.submissions.get('m1')!.answers = rest;
    renderApp('/submissions/m1/respond');
    const box = await screen.findByRole('radiogroup', { name: /new or changed agreement/ });
    const reply = screen.getByRole('textbox', { name: /Your response to the/ });
    expect(box.compareDocumentPosition(reply) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('if the server still refuses for a question that is not on the page, the message links to it', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/m1/respond');
    await user.type(await screen.findByRole('textbox', { name: /Your response to the/ }), 'Fine.');
    await waitFor(() => expect(fake.submissions.get('m1')?.answers['info.response']).toBe('Fine.'));
    // Somebody else's change made a question missing that this page did not know of.
    const sub = fake.submissions.get('m1')!;
    delete sub.answers['route.agreement'];
    sub.version += 1;
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send my answers to Bea Lin' })).not.toHaveAttribute('aria-disabled', 'true'));
    await user.click(screen.getByRole('button', { name: 'Send my answers to Bea Lin' }));
    const link = await screen.findByRole('link', { name: /new or changed agreement/ });
    expect(link).toHaveAttribute('href', '/submissions/m1/edit?question=route.agreement');
  });

  it('passes axe with the opened question on the page', async () => {
    const user = userEvent.setup();
    const { container } = renderApp('/submissions/m1/respond');
    await noOf(user);
    await screen.findByRole('radiogroup', { name: HOSTED });
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});

it('an empty reply says so at its box, without naming the question a second time', async () => {
  const fake = new FakeSubmissionApi();
  fake.install();
  try {
    fake.def = DEF;
    fake.add({ id: 'e1', stage: 'moreInfo', reference: 'IT-2026-0001', answers: IT_ANSWERS, infoRequest: info([]) } as never);
    const user = userEvent.setup();
    renderApp('/submissions/e1/respond');
    const box = await screen.findByRole('textbox', { name: /Your response/ });
    await user.click(screen.getByRole('button', { name: 'Send my answers to Bea Lin' }));
    expect(await screen.findByText('Answer this question to continue.')).toBeInTheDocument();
    expect(box).toHaveAccessibleDescription(/Answer this question to continue\./);
    expect(screen.queryByText(/^Answer "/)).toBeNull();
  } finally {
    fake.uninstall();
  }
});
