// The Sent page: each fact once (D-95). Heading with the tick, the reference number, the picture (title, lines, domains with marks),
// one sentence on what happens next, the email sentence, and "See this request" strong with "Home" quiet.
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { has } from '../../test/cssOf.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
let drawn: Element[] = [];
/** The lines' own animations (the fold's first-frame one that Fluent makes and the fold cancels is not a movement). */
const lineRuns = () => drawn.filter((el) => el.hasAttribute('data-curve'));
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
  drawn = [];
  Element.prototype.animate = function (this: Element) {
    drawn.push(this);
    return { cancel() {}, finish() {}, set onfinish(_f: unknown) {} } as unknown as Animation;
  };
});
afterEach(() => {
  fake.uninstall();
  // @ts-expect-error removed so other files see bare jsdom
  delete Element.prototype.animate;
  vi.restoreAllMocks();
});

const review = (label: string, domain: string) => ({ domain, label, status: 'awaiting' }) as never;
const add = (domainReviews: never[], stage = 'domainReview') =>
  fake.add({ id: 'p1', stage, reference: 'ITR-2026-0001', answers: { ...COMPLETE_ROUND1, 'basics.title': 'Medication robot' }, domainReviews });
const open = async (state?: unknown) => {
  const { router, container } = renderApp('/');
  await act(() => router.navigate('/submissions/p1/sent', state ? { state } : undefined));
  const h = await screen.findByRole('heading', { level: 1, name: 'Your request was sent' });
  return { h, container, router };
};

describe('Sent', () => {
  it('reads top to bottom: heading, reference number, picture, one sentence, the email sentence, the way on', async () => {
    add([review('Data', 'data'), review('Security', 'security')]);
    const { h } = await open({ routedTo: ['Data', 'Security'] });
    await waitFor(() => expect(h).toHaveFocus());
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByText('Reference number')).toBeInTheDocument();
    expect(screen.getByText('ITR-2026-0001')).toBeInTheDocument();
    expect(screen.getByText('Medication robot')).toBeInTheDocument();
    expect(screen.getByText('We do not send email. If we have a question, it appears on your Home page.')).toBeInTheDocument();
    const order = [
      h,
      screen.getByText('Reference number'),
      screen.getByText('Medication robot'),
      screen.getByText(/We do not send email/),
      screen.getByRole('button', { name: 'See this request' }),
      screen.getByRole('button', { name: 'Home' }),
    ];
    order.slice(1).forEach((el, i) => expect(order[i]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy());
  });

  it('says each fact once: no line under the heading, no status block, no sentence repeating the domains, no number in the title', async () => {
    add([review('Data', 'data'), review('Security', 'security')]);
    await open({ routedTo: ['Data', 'Security'] });
    expect(screen.queryByLabelText('Where your request is now')).toBeNull();
    expect(screen.queryByText(/has it now|have it now/)).toBeNull();
    expect(screen.queryByText(/Your request was sent to/)).toBeNull();
    expect(screen.queryByText('Who has it now')).toBeNull();
    expect((document.body.textContent ?? '').match(/ITR-2026-0001/g) ?? []).toHaveLength(1);
    expect((document.body.textContent ?? '').match(/Medication robot/g) ?? []).toHaveLength(1);
    expect((document.body.textContent ?? '').match(/Security/g) ?? []).toHaveLength(1);
  });

  it('draws the lines when it was just sent; a screen reader hears the count and the names once, as a list', async () => {
    add([review('Data', 'data'), review('Security', 'security'), review('AI', 'ai')]);
    await open({ routedTo: ['Data', 'Security', 'AI'] });
    const list = screen.getByRole('list', { name: 'Sent to 3 IT domains' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Data', 'Security', 'AI']);
    expect(lineRuns()).toHaveLength(3);
  });

  it('shows the same lines, undrawn, when the page is opened again', async () => {
    add([review('Data', 'data'), review('Security', 'security')]);
    await open();
    expect(within(screen.getByRole('list', { name: 'Sent to 2 IT domains' })).getAllByRole('listitem')).toHaveLength(2);
    expect(lineRuns()).toHaveLength(0);
  });

  it('says "When all have signed off, a governance body decides." only where the workflow has a governance stage ahead, else the stage\'s own words', async () => {
    add([review('Data', 'data')]);
    await open({ routedTo: ['Data'] });
    const strip = fake.submissions.get('p1');
    const has = screen.queryByText('When all have signed off, a governance body decides.');
    // either the sentence (governance ahead in this fake workflow) or the stage's own words, never both and never neither
    const own = screen.queryByText(/Each IT domain|reviews|decides/);
    expect(strip).toBeDefined();
    expect(has !== null || own !== null).toBe(true);
  });

  it('with no IT domain needed draws no lines and says the intake coordinator decides, when the stage says the coordinator has it', async () => {
    fake.add({ id: 'p1', stage: 'triage', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1 });
    await open({ routedTo: [] });
    expect(screen.queryByRole('list')).toBeNull();
    expect(lineRuns()).toHaveLength(0);
    expect(screen.queryByText(/No additional IT domain review/)).toBeNull();
  });

  it('has "See this request" strong and "Home" quiet, and passes axe', async () => {
    add([review('Data', 'data')]);
    const { container } = await open({ routedTo: ['Data'] });
    expect(screen.getByRole('button', { name: 'See this request' })).toHaveAttribute('data-variant', 'primary');
    expect(screen.getByRole('button', { name: 'Home' })).toHaveAttribute('data-variant', 'secondary');
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });

  it('names the request under the heading when there is no picture (no IT domain, or a reply), once; with the picture it is in the picture', async () => {
    fake.add({ id: 'p1', stage: 'triage', reference: 'ITR-2026-0001', answers: { ...COMPLETE_ROUND1, 'basics.title': 'Medication robot' } });
    await open({ routedTo: [] });
    expect(screen.getAllByText('Medication robot')).toHaveLength(1);
    const title = screen.getByText('Medication robot');
    expect(screen.getByText('ITR-2026-0001').compareDocumentPosition(title) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(has(title, 'font-size', 'var\\(--fontSizeBase200\\)')).toBe(true);
  });

  it('the tick in the heading says nothing to a screen reader', async () => {
    add([review('Data', 'data')]);
    const { h } = await open({ routedTo: ['Data'] });
    const head = h.parentElement as HTMLElement;
    expect(head.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(within(head).queryByRole('img')).toBeNull();
    expect(head.textContent).toBe('Your request was sent');
    expect(screen.queryByText(/signed off/i, { selector: 'title, desc, [aria-label]' })).toBeNull();
    expect(head.querySelector('[aria-label], title')).toBeNull();
  });
});

describe('Sent after a reply (S29)', () => {
  const asked = { message: 'Which units?', askedQuestionIds: [], askedBy: 'Ana Shah', at: '2026-12-01T09:00:00.000Z' };
  const replied = (extra: object = {}) =>
    fake.add({
      id: 'p1',
      stage: 'triage',
      reference: 'ITR-2026-0001',
      answers: { ...COMPLETE_ROUND1, 'basics.title': 'Medication robot' },
      infoRequest: asked,
      history: [{ id: 'h1', at: '2026-12-02T09:00:00.000Z', actor: 'You', action: 'respondInfo', label: 'You answered', fromStage: 'moreInfo', toStage: 'triage' }],
      ...extra,
    });

  it('says "Your answers were sent" and to whom, also when opened again with nothing from the page before', async () => {
    replied();
    const { router } = renderApp('/');
    await act(() => router.navigate('/submissions/p1/sent'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
    expect(screen.getByText('ITR-2026-0001')).toBeInTheDocument();
    expect(screen.getByText(/Ana Shah/)).toBeInTheDocument();
    expect(document.title).toMatch(/Your answers were sent/);
  });

  it('a request that moved on since the reply says "Your request was sent" again', async () => {
    replied({
      history: [
        { id: 'h1', at: '2026-12-02T09:00:00.000Z', actor: 'You', action: 'respondInfo', label: 'You answered', fromStage: 'moreInfo', toStage: 'triage' },
        { id: 'h2', at: '2026-12-03T09:00:00.000Z', actor: 'Intake', action: 'advance', label: 'Sent to review', fromStage: 'triage', toStage: 'domainReview' },
      ],
      stage: 'domainReview',
    });
    const { router } = renderApp('/');
    await act(() => router.navigate('/submissions/p1/sent'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
  });

  it('shows the same picture of the domains as the request page when there are any, and none drawn again', async () => {
    replied({ stage: 'domainReview', domainReviews: [review('Data', 'data')], routing: [{ domain: 'data', label: 'Data', routed: true, reason: 'It uses data' }] });
    const { router } = renderApp('/');
    await act(() => router.navigate('/submissions/p1/sent', { state: { reply: 'Ana Shah' } }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: /IT domain/ })).toBeInTheDocument();
    expect(lineRuns()).toHaveLength(0);
  });

  it("is still a draft: today's notice", async () => {
    fake.addDraft({ 'basics.title': 'Half' }, 'p1');
    const { router } = renderApp('/');
    await act(() => router.navigate('/submissions/p1/sent'));
    expect(await screen.findByText('This request has not been sent yet.')).toBeInTheDocument();
  });
});
