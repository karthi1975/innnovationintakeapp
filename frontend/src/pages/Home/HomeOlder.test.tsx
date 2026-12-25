// Home beyond the first 50 requests (review defects 2 and 3), and a stale sign-off.
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'sam-ortiz' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const asked = { message: 'Which units?', askedQuestionIds: ['basics.beneficiaries', 'basics.title'], askedBy: 'Ana Shah', at: new Date().toISOString() };
// The one red (main) button: a button whose background is the brand red.
const isRed = (b: HTMLElement) => getComputedStyle(b).backgroundColor === 'rgb(190, 0, 0)';

const sent = (from: number, to: number) => {
  for (let i = from; i <= to; i += 1)
    fake.add({ id: `s${i}`, stage: 'triage', reference: `INN-2026-${String(i).padStart(4, '0')}`, answers: { ...COMPLETE_ROUND1, 'basics.title': `Sent ${i}` } });
};

describe('Home: "Show older requests" under StrictMode', () => {
  afterEach(() => configure({ reactStrictMode: false }));
  it('the read ends: the button is not busy for ever, and the older requests are drawn', async () => {
    configure({ reactStrictMode: true });
    const user = userEvent.setup();
    sent(1, 60);
    renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Show older requests' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show older requests' })).toBeNull());
  });
});

describe('Home: requests beyond the first 50 (review defects 2 and 3)', () => {
  it('50 drafts and 5 sent: "Show older requests" is drawn, and the list never says nothing else is on its way', async () => {
    for (let i = 1; i <= 50; i += 1) fake.addDraft({ 'basics.title': `Draft ${i}` }, `d${i}`);
    sent(51, 55);
    renderApp('/');
    const way = await screen.findByRole('region', { name: 'On its way' });
    expect(await within(way).findByRole('button', { name: 'Show older requests' })).toBeInTheDocument();
    expect(screen.queryByText(/Nothing else is on its way/)).toBeNull();
    expect(screen.queryByText(/You have not sent a request yet/)).toBeNull();
  });

  it('60 requests and none waiting: the server found nothing, so Start is red and the screen-reader line says nothing is waiting', async () => {
    fake.serverNeedsYou = true;
    sent(1, 60);
    renderApp('/');
    const way = await screen.findByRole('region', { name: 'Your requests' });
    expect(await within(way).findByRole('button', { name: 'Show older requests' })).toBeInTheDocument();
    expect(screen.getByText('Nothing is waiting for you.')).toBeInTheDocument();
    expect(screen.queryByText(/have not been checked/)).toBeNull();
    expect(isRed(screen.getByRole('button', { name: 'Start an Innovation request' }))).toBe(true);
  });

  it('needsYou rows read again through "Show older requests" still show once, and only in "Needs you"', async () => {
    const user = userEvent.setup();
    fake.serverNeedsYou = true;
    sent(1, 50);
    fake.add({ id: 'm51', stage: 'moreInfo', reference: 'INN-2026-0051', answers: { ...COMPLETE_ROUND1, 'basics.title': 'Asked later' }, infoRequest: asked });
    fake.addDraft({ 'basics.title': 'Late draft' }, 'd52');
    renderApp('/');
    const needs = await screen.findByRole('region', { name: 'Needs you' });
    await user.click(await screen.findByRole('button', { name: 'Show older requests' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show older requests' })).toBeNull());
    expect(screen.getAllByText('Asked later')).toHaveLength(1);
    expect(screen.getAllByText('Late draft')).toHaveLength(1);
    expect(within(needs).getByText('Asked later')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'On its way' })).queryByText('Asked later')).toBeNull();
  });

  it('the newer server: needsYou is merged into "Needs you" with no click, once, and Start is not red', async () => {
    fake.serverNeedsYou = true;
    sent(1, 50);
    fake.add({ id: 'm51', stage: 'moreInfo', reference: 'INN-2026-0051', answers: { ...COMPLETE_ROUND1, 'basics.title': 'Asked later' }, infoRequest: asked });
    fake.addDraft({ 'basics.title': 'Late draft' }, 'd52');
    renderApp('/');
    const needs = await screen.findByRole('region', { name: 'Needs you' });
    expect(within(needs).getByText('Asked later')).toBeInTheDocument();
    expect(within(needs).getByText('Late draft')).toBeInTheDocument();
    // A draft beyond the cap of reads says only that it is not sent.
    expect(within(needs).getByText('Draft. Not sent yet.')).toBeInTheDocument();
    expect(screen.getAllByText('Asked later')).toHaveLength(1);
    expect(isRed(screen.getByRole('button', { name: 'Start an Innovation request' }))).toBe(false);
    expect(screen.queryByText('Nothing is waiting for you.')).toBeNull();
    expect(fake.calls.filter((c) => c.path === '/submissions/d52').length).toBe(0);
  });

  it('needsYouMore with nothing in "Needs you": says there may be more, and "Show older requests" is the one main button, not Start', async () => {
    fake.serverNeedsYou = true;
    fake.serverNeedsYouMoreOnly = true;
    sent(1, 60);
    renderApp('/');
    await screen.findByText('There may be more drafts and questions in your older requests.');
    expect(isRed(screen.getByRole('button', { name: 'Show older requests' }))).toBe(true);
    expect(isRed(screen.getByRole('button', { name: 'Start an Innovation request' }))).toBe(false);
  });

  it('the "may be more" note is hidden once no older page is left to read', async () => {
    const user = userEvent.setup();
    fake.serverNeedsYou = true;
    fake.serverNeedsYouMoreOnly = true;
    sent(1, 60);
    renderApp('/');
    await screen.findByText(/^There may be more drafts and questions/);
    await user.click(screen.getByRole('button', { name: 'Show older requests' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show older requests' })).toBeNull());
    expect(screen.queryByText(/There may be more drafts and questions/)).toBeNull();
  });

  it('needsYouMore says more drafts and questions are in the older requests', async () => {
    fake.serverNeedsYou = true;
    sent(1, 50);
    for (let i = 1; i <= 51; i += 1) fake.addDraft({ 'basics.title': `Late ${i}` }, `l${i}`);
    renderApp('/');
    expect(await screen.findByText('There may be more drafts and questions in your older requests.')).toBeInTheDocument();
  });
});

describe('Home: a sign-off that is out of date', () => {
  it('the line and the bars read well with no date, reviewer or comment', async () => {
    fake.add({
      id: 'a3',
      stage: 'domainReview',
      reference: 'INN-2026-0005',
      answers: { ...COMPLETE_ROUND1, 'basics.title': 'Stale' },
      listExtra: { progress: { signedOff: 1, working: 0, waiting: 0, again: 1 } },
    });
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    expect(await within(region).findByText(/With 2 IT domains, 1 signed off\./)).toBeInTheDocument();
    expect(within(region).getByRole('img', { name: /1 to look at/ })).toBeInTheDocument();
    expect(region.textContent).not.toMatch(/undefined|Invalid Date/);
  });
});
