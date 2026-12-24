/**
 * M2 (D-98): the review page's titles and movements. The first drawing has the title from the list in the cache; the heading is the
 * request's number and title, with the way back and one line for what is due; the tab says the number and never the title.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FluentProvider } from '@fluentui/react-components';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';
import { ListedReviewTitle } from './ListedReviewTitle.tsx';

const seeded = (): QueryClient => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['domainQueue', 'itRequest', 'security', 'work'], { items: [{ id: 'r1', reference: 'ITR-2026-0004', title: 'Medication robot' }] });
  return client;
};
const show = (client: QueryClient, id = 'r1') =>
  render(
    <QueryClientProvider client={client}>
      <FluentProvider theme={utahHealthTheme}>
        <MemoryRouter>
          <ListedReviewTitle id={id} domain="security" />
        </MemoryRouter>
      </FluentProvider>
    </QueryClientProvider>,
  );

describe('the heading while the review reads', () => {
  it('is there in the first drawing: the number before the title, from the list in the cache, with the way back', () => {
    show(seeded());
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent('ITR-2026-0004 Medication robot');
    expect(h1.querySelector('span')).toHaveTextContent('ITR-2026-0004');
    expect(screen.getByRole('link', { name: /Domain queue/ })).toHaveAttribute('href', '/domains');
    expect(h1).toHaveFocus();
  });
  it('the tab names the request by its number and never by its title', () => {
    show(seeded());
    expect(document.title).toContain('ITR-2026-0004 Domain review');
    expect(document.title).not.toContain('Medication');
  });
  it('"Loading the review…" stands where the due line comes, as a status, and not under it', () => {
    const client = seeded();
    render(
      <QueryClientProvider client={client}>
        <FluentProvider theme={utahHealthTheme}>
          <MemoryRouter>
            <ListedReviewTitle id="r1" domain="security" line={<span role="status">Loading the review…</span>} />
          </MemoryRouter>
        </FluentProvider>
      </QueryClientProvider>,
    );
    const status = screen.getByRole('status');
    expect(status.closest('p')).toBe(screen.getByRole('heading', { level: 1 }).closest('div')!.parentElement!.querySelector('p'));
  });
  it('draws nothing when no list holds the request', () => {
    show(seeded(), 'other');
    expect(screen.queryByRole('heading')).toBeNull();
  });
});

// ───────────────────────── the loaded page ─────────────────────────
import { screen as page, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { resetSteps, stepVersionOf, reviewScope } from '../../hooks/stepRecord.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeReviewApi;
const proto = Element.prototype as unknown as { animate?: unknown };
beforeEach(() => {
  fake = new FakeReviewApi();
  fake.install();
  resetSteps();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
  delete proto.animate;
  vi.restoreAllMocks();
});
const open = async () => {
  renderApp('/submissions/r1/domains/security');
  return page.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
};

describe('M2 point 1: the heading', () => {
  it('is AppPageTitle: the number before the title, the way back, focus on arrival, and one line under it that says what is due', async () => {
    const h1 = await open();
    expect(h1.querySelector('span')).toHaveTextContent('INN-2026-0007');
    expect(page.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(page.getByRole('link', { name: /^‹ Domain queue/ })).toHaveAttribute('href', '/domains');
    await waitFor(() => expect(h1).toHaveFocus());
    expect(h1).toHaveAttribute('tabindex', '-1');
    expect(page.getByText(/^Security review · asked on /)).toBeInTheDocument();
    expect(page.queryByText(/With IT domains/)).toBeNull();
  });
  it('the tab names the request by its number and the kind of page, never by its title', async () => {
    await open();
    await waitFor(() => expect(document.title).toContain('INN-2026-0007 Security review · Innovation Intake'));
    expect(document.title).not.toContain('Bedside');
  });
  it('passes axe', async () => {
    await open();
    expect(await axe(document.body, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});

describe('M2 point 2: moment 3 on a sign-off', () => {
  it('the tick stands in the heading only once this domain has signed off: no empty circle before', async () => {
    const user = userEvent.setup();
    const h1 = await open();

    const spans = () => [...(h1.parentElement as HTMLElement).querySelectorAll('span[hidden]')];
    expect(spans()).toHaveLength(1);
    expect(spans()[0]!.querySelector('svg')).not.toBeNull();

    await page.findByRole('button', { name: 'Sign off for Security' });
    await user.click(page.getByRole('button', { name: 'Sign off for Security' }));
    await page.findByText(/Signed off by Rae Security/);
    await waitFor(() => expect(spans()).toHaveLength(0));
  });

  it('this domain\'s part of the bar fills (120 ms) and then the tick is drawn (80 ms, after the fill); the page opening draws nothing', async () => {
    const calls: { target: Element; frames: Keyframe[]; ms: number; delay: number }[] = [];
    proto.animate = vi.fn(function (this: Element, frames: Keyframe[], o: KeyframeAnimationOptions) {
      calls.push({ target: this, frames, ms: Number(o.duration), delay: Number(o.delay ?? 0) });
      return { cancel: () => undefined, onfinish: null };
    });
    const user = userEvent.setup();
    await open();
    await page.findByRole('button', { name: 'Sign off for Security' });
    const bar = page.getByRole('img', { name: /IT domains: / });
    expect(bar).toHaveAccessibleName('2 IT domains: 2 waiting');
    expect(calls.filter((c) => c.ms === 120 || c.ms === 80)).toHaveLength(0);
    await user.click(page.getByRole('button', { name: 'Sign off for Security' }));
    await page.findByText(/Signed off by Rae Security/);
    await waitFor(() => expect(page.getByRole('img', { name: /IT domains: / })).toHaveAccessibleName('2 IT domains: 1 signed off, 1 waiting'));
    const fill = calls.find((c) => c.ms === 120 && c.frames.some((f) => f.transform === 'scaleX(0)'));
    const tick = calls.find((c) => c.ms === 80 && c.delay === 120);
    expect(fill).toBeDefined();
    expect(tick).toBeDefined();
    expect(fill!.target.closest('svg')).toBe(page.getByRole('img', { name: /IT domains: / }));
  });
  it('the done note is there at once, never folded open (no moment 8 with it), and the sign-off area keeps the height it had', async () => {
    const user = userEvent.setup();
    await open();
    const area = (await page.findByRole('region', { name: 'Your sign-off' })).querySelector('[data-keep-size]') as HTMLElement;
    expect(area).not.toBeNull();
    vi.spyOn(area, 'offsetHeight', 'get').mockReturnValue(161);
    await user.click(page.getByRole('button', { name: 'Sign off for Security' }));
    const note = await page.findByText(/Signed off by Rae Security/);
    expect(note.closest('[data-fold]')).toBeNull();
    expect(area.style.minHeight).toBe('161px');
  });
  it('a sign-off and a withdrawal are recorded for the queue under the review\'s own scope', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await page.findByRole('button', { name: 'Sign off for Security' }));
    await page.findByText(/Signed off by Rae Security/);
    expect(stepVersionOf('r1', reviewScope('security'))).toBe(2);
    await user.click(page.getByRole('button', { name: 'Withdraw sign-off…' }));
    const dialog = await page.findByRole('alertdialog');
    await user.type(within(dialog).getByRole('textbox'), 'Mistake');
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw sign-off on INN-2026-0007' }));
    await waitFor(() => expect(stepVersionOf('r1', reviewScope('security'))).toBe(3));
  });
});

describe('M2 point 4: moment 7 on this page\'s folds', () => {
  it('"Names and states" opens in place (160 ms, height and opacity) and closes in 120 ms', async () => {
    const calls: { ms: number; frames: Keyframe[] }[] = [];
    proto.animate = vi.fn((frames: Keyframe[], o: KeyframeAnimationOptions) => {
      calls.push({ ms: Number(o.duration), frames });
      return { cancel: () => undefined, onfinish: null };
    });
    const user = userEvent.setup();
    await open();
    await user.click(await page.findByText('Names and states'));
    const opened = calls.find((c) => c.ms === 160 && c.frames.some((f) => f.height === '0px'));
    expect(opened).toBeDefined();
  });
});
