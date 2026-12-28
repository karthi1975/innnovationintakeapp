// The Sent page picks up an IT domain the AI adds a few seconds after the send: by itself, for a short bounded time, without moving the focus.
import { focusManager, onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => {
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
  fake.uninstall();
});

const review = (label: string, domain: string) => ({ domain, label, status: 'awaiting' }) as never;
const reads = () => fake.calls.filter((c) => c.method === 'GET' && c.path === '/submissions/p1').length;
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));
const arrive = (...more: never[]) => void (fake.submissions.get('p1')!.domainReviews = [review('Security', 'security'), ...more]);
const open = async (follow = { everyMs: 30, reads: 6 }) => {
  fake.add({ id: 'p1', stage: 'domainReview', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1, domainReviews: [review('Security', 'security')] });
  const { router } = renderApp('/', { follow });
  await act(() => router.navigate('/submissions/p1/sent', { state: { routedTo: ['Security'] } }));
  const heading = await screen.findByRole('heading', { level: 1, name: 'Your request was sent' });
  await waitFor(() => expect(heading).toHaveFocus());
  return heading;
};

describe('the Sent page follows the request for a short time', () => {
  it('shows a domain that was added after the send, says so politely, and leaves the focus where the person put it', async () => {
    await open();
    const home = screen.getByRole('button', { name: 'Home' });
    home.focus();
    arrive(review('Data', 'data'));
    const list = await screen.findByRole('list', { name: 'Sent to 2 IT domains' });
    expect(within(list).getByText('Data')).toBeInTheDocument();
    const said = screen.getByText('Your request was also sent to Data.');
    expect(said.closest('[role="status"]')).not.toBeNull();
    expect(home).toHaveFocus();
  });

  it('the first IT domain of a request that had none: "sent to", not "also sent to"', async () => {
    fake.add({ id: 'p1', stage: 'triage', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1, domainReviews: [] });
    const { router } = renderApp('/', { follow: { everyMs: 30, reads: 6 } });
    await act(() => router.navigate('/submissions/p1/sent', { state: {} }));
    await screen.findByRole('heading', { level: 1, name: 'Your request was sent' });
    fake.submissions.get('p1')!.domainReviews = [review('Data', 'data')];
    expect(await screen.findByText('Your request was sent to Data.')).toBeInTheDocument();
  });

  it('says nothing when nothing changed, and stops after its few reads', async () => {
    await open({ everyMs: 10, reads: 3 });
    await waitFor(() => expect(reads()).toBe(4));
    await wait(120);
    expect(reads()).toBe(4);
    expect(screen.queryByText(/also sent to/)).toBeNull();
  });

  it('does not read while the page is hidden or the connection is gone, and goes on after', async () => {
    await open({ everyMs: 20, reads: 50 });
    await waitFor(() => expect(reads()).toBeGreaterThan(1));
    act(() => focusManager.setFocused(false));
    await wait(30);
    const hidden = reads();
    await wait(120);
    expect(reads()).toBe(hidden);
    act(() => focusManager.setFocused(true));
    await waitFor(() => expect(reads()).toBeGreaterThan(hidden));
    act(() => onlineManager.setOnline(false));
    await wait(30);
    const offline = reads();
    await wait(120);
    expect(reads()).toBe(offline);
  });

  it('a read that fails does not move the focus or take the page away', async () => {
    await open({ everyMs: 30, reads: 6 });
    const home = screen.getByRole('button', { name: 'Home' });
    home.focus();
    const it0 = fake.submissions.get('p1')!;
    fake.submissions.delete('p1');
    const before = reads();
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
    fake.submissions.set('p1', it0);
    arrive(review('Data', 'data'));
    await screen.findByText('Your request was also sent to Data.');
    expect(home).toHaveFocus();
  });
});
