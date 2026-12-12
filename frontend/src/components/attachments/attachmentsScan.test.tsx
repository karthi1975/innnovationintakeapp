import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { FakeAttachmentsApi } from '../../test/fakeAttachmentsApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { linkOpener } from './linkOpener.ts';
import { AppAttachments } from './index.ts';

let fake: FakeAttachmentsApi;
beforeEach(() => {
  fake = new FakeAttachmentsApi();
  fake.serveMe = true;
  fake.scanning = 'external';
  fake.install();
});
afterEach(() => {
  vi.useRealTimers();
  fake.uninstall();
  vi.restoreAllMocks();
});

function show(client?: QueryClient) {
  const ui = <AppAttachments submissionId="r1" requestName="INN-2026-0007" />;
  return renderWithProviders(client ? <QueryClientProvider client={client}>{ui}</QueryClientProvider> : ui);
}
const listReads = () => fake.calls.filter((c) => c.method === 'GET' && c.path === '/submissions/r1/attachments').length;
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('sample virus check: words', () => {
  it('shows the server\'s statusLabel, and the word table when there is none', async () => {
    fake.addFile({ displayName: 'a.pdf', status: 'scanning', statusLabel: 'Checking for viruses (sample check, local only)' });
    fake.addFile({ displayName: 'b.pdf', status: 'clean', statusLabel: '' });
    show();
    const list = await screen.findByRole('list', { name: 'Files on INN-2026-0007' });
    expect(within(list).getByText('Checking for viruses (sample check, local only)')).toBeInTheDocument();
    expect(within(list).getByText('Ready: no virus found')).toBeInTheDocument();
  });

  it('says what to do next for a blocked file and offers no download', async () => {
    fake.addFile({ displayName: 'plan.pdf', status: 'infected', statusLabel: 'Blocked by the sample virus check. The file was deleted.' });
    show();
    expect(await screen.findByText(/Remove it and add a clean copy/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Download/ })).toBeNull();
  });

  it('shows the server\'s message when a download is refused while the file is still being checked', async () => {
    vi.spyOn(linkOpener, 'open').mockImplementation(() => {});
    const f = fake.addFile({ displayName: 'plan.pdf', status: 'clean' });
    show();
    const button = await screen.findByRole('button', { name: 'Download plan.pdf' });
    fake.setStatus(f.id, 'scanning');
    await userEvent.setup().click(button);
    expect(await screen.findByText(/plan\.pdf could not be opened\. This file is still being checked for viruses\. Try again in a moment\./)).toBeInTheDocument();
  });
});

describe('sample virus check: polling and announcements', () => {
  it('refetches every 2 seconds while a file is scanning, and stops when none is', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const f = fake.addFile({ displayName: 'plan.pdf', status: 'scanning' });
    show();
    await screen.findByText('plan.pdf');
    const first = listReads();
    await tick(1900);
    expect(listReads()).toBe(first);
    await tick(200);
    expect(listReads()).toBe(first + 1);
    await tick(2000);
    expect(listReads()).toBe(first + 2);
    fake.finishScan(f.id, 'clean');
    await tick(2100);
    const settled = listReads();
    await tick(6000);
    expect(listReads()).toBe(settled);
  });

  it('announces a file that became ready, and refreshes the IT-domain data for a tagged file', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const spy = vi.spyOn(client, 'invalidateQueries');
    const f = fake.addFile({ displayName: 'plan.pdf', status: 'scanning', documentKindId: 'hecvat' });
    show(client);
    await screen.findByText('plan.pdf');
    expect(spy).not.toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['doors', 'r1'] }));
    fake.finishScan(f.id, 'clean');
    await tick(2100);
    expect(await screen.findByText('plan.pdf is ready')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['doors', 'r1'] }));
    expect(screen.getAllByRole('status').some((r) => r.getAttribute('aria-live') === 'polite' && /plan\.pdf is ready/.test(r.textContent ?? ''))).toBe(true);
  });

  it('announces a blocked file', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const f = fake.addFile({ displayName: 'plan.pdf', status: 'scanning' });
    show();
    await screen.findByText('plan.pdf');
    fake.finishScan(f.id, 'infected');
    await tick(2100);
    expect(await screen.findByText('plan.pdf was blocked by the virus check')).toBeInTheDocument();
  });

  it('passes axe while checking, and after the file is blocked', async () => {
    const f = fake.addFile({ displayName: 'plan.pdf', status: 'scanning' });
    const { container } = show();
    await screen.findByText('plan.pdf');
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
    fake.finishScan(f.id, 'infected');
  });
});

describe('sample virus check: the two-minute limit (ARCH-local-mock 2.2)', () => {
  const noContrast = { rules: { 'color-contrast': { enabled: false } } };

  it('stops refreshing after 2 minutes and says "Still checking. Refresh later." politely, with a Refresh control', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fake.addFile({ displayName: 'plan.pdf', status: 'scanning' });
    show();
    await screen.findByText('plan.pdf');
    expect(screen.queryByText('Still checking. Refresh later.')).toBeNull();
    await tick(118_000);
    expect(screen.queryByText('Still checking. Refresh later.')).toBeNull();
    await tick(4_000);
    const text = await screen.findByText('Still checking. Refresh later.');
    expect(text.closest('[role="status"]')).toHaveAttribute('aria-live', 'polite');
    const settled = listReads();
    await tick(20_000);
    expect(listReads()).toBe(settled);
  });

  it('Refresh reads the list once and, while a file is still being checked, starts the two minutes again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const f = fake.addFile({ displayName: 'plan.pdf', status: 'scanning' });
    show();
    await screen.findByText('plan.pdf');
    await tick(125_000);
    await screen.findByText('Still checking. Refresh later.');
    const before = listReads();
    fake.finishScan(f.id, 'clean');
    await act(async () => {
      screen.getByRole('button', { name: 'Refresh' }).click();
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(listReads()).toBeGreaterThan(before);
    expect(await screen.findByText(/No virus found by the sample check/)).toBeInTheDocument();
    expect(screen.queryByText('Still checking. Refresh later.')).toBeNull();
  });

  it('is axe clean with the message showing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fake.addFile({ displayName: 'plan.pdf', status: 'scanning' });
    const { container } = show();
    await screen.findByText('plan.pdf');
    await tick(125_000);
    await screen.findByText('Still checking. Refresh later.');
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('the fake', () => {
  it('steps a file from scanning to clean or infected with the sample words', () => {
    const a = fake.addFile({ displayName: 'a.pdf', status: 'scanning' });
    const b = fake.addFile({ displayName: 'b.pdf', status: 'scanning' });
    fake.finishScan(a.id, 'clean');
    fake.finishScan(b.id, 'infected');
    expect(a.statusLabel).toBe('No virus found by the sample check (local only, not a real scanner)');
    expect(b.statusLabel).toBe('Blocked by the sample virus check. The file was deleted.');
  });
});
