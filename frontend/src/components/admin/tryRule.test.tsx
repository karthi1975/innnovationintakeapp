import type { RoutingTrialResponse } from '@intake/shared/api/admin';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAdminApi, innovationDefinition } from '../../test/fakeAdminApi.ts';
import { FluentProvider } from '@fluentui/react-components';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';
import { TryRulePane, type TryRulePaneProps } from './TryRulePane.tsx';

const definition = {
  ...innovationDefinition(),
  domains: [
    { id: 'd1', label: 'Legal', order: 1 },
    { id: 'd2', label: 'Security', order: 2 },
    { id: 'pm', label: 'Project Management', order: 3 },
  ],
} as never;
let fake: FakeAdminApi;
beforeEach(() => {
  fake = new FakeAdminApi();
  fake.install();
  fake.openDraft('innovation');
});
afterEach(() => fake.uninstall());

const result = (over: Partial<RoutingTrialResponse> = {}): RoutingTrialResponse => ({
  revision: 1,
  tried: 24,
  undecided: 0,
  perDomain: [{ domain: 'd1', before: 6, after: 9 }],
  changed: [
    { id: 'a', reference: 'ITR-2026-0004', title: 'Payroll export', added: ['d1'], removed: [], because: [{ domain: 'd1', questionId: 'q.kind', answer: 'Software' }] },
    { id: 'b', title: 'Badge reader', added: ['d1', 'pm'], removed: ['d2'], because: [] },
  ],
  ...over,
});
const props = (over: Partial<TryRulePaneProps> = {}): TryRulePaneProps => ({ typeId: 'innovation', domain: 'd1', revision: 1, unsaved: false, definition, ...over });
/** The pane in its providers; `set` changes its props the way the editor does as the draft is saved. */
function mount(over: Partial<TryRulePaneProps> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <FluentProvider theme={utahHealthTheme}>{children}</FluentProvider>
    </QueryClientProvider>
  );
  const r = render(<TryRulePane {...props(over)} />, { wrapper });
  return { ...r, set: (next: Partial<TryRulePaneProps>) => r.rerender(<TryRulePane {...props(next)} />) };
}
/** The words of the result as shown (the hidden announcement repeats the headline for a screen reader). */
const SHOWN = { selector: '[data-testid="trial-result"] p' };
const calls = () => fake.calls.filter((c) => c.path.endsWith('/routing-trial'));

describe('Try this rule: what the draft would change on the requests already sent', () => {
  it('says how many would change, what it does to this domain, and why in the answers that decided', async () => {
    fake.trial = () => result();
    const { container } = mount();
    expect(await screen.findByText('2 of 24 past requests would change', SHOWN)).toBeInTheDocument();
    expect(screen.getByText('Legal would review 9, not 6.')).toBeInTheDocument();
    expect(screen.getByText('Tried on the rules alone.')).toBeInTheDocument();
    // the domain being edited comes first, each group names what happens and how many
    const heads = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(heads).toEqual(['Legal added (2)', 'Project Management added (1)', 'Security left out (1)']);
    const first = screen.getByText('Payroll export').closest('details')!;
    expect(first.open).toBe(false);
    await userEvent.setup().click(screen.getByText('Payroll export'));
    expect(within(first).getByText('ITR-2026-0004')).toBeInTheDocument();
    expect(within(first).getByText(/What kind of work is it\?/)).toBeInTheDocument();
    expect(within(first).getByText('Software')).toBeInTheDocument();
    // an empty reason is said in true words, never left blank
    await userEvent.setup().click(screen.getAllByText('Badge reader')[0]!);
    expect(within(screen.getAllByText('Badge reader')[0]!.closest('details')!).getByText('No one answer decided this. It depends on a count or a number.')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('says none would change, one at a time, and that nothing is claimed for a request already sent', async () => {
    fake.trial = () => result({ changed: [], perDomain: [{ domain: 'd1', before: 6, after: 6 }] });
    mount();
    expect(await screen.findByText('None of the 24 past requests would change.', SHOWN)).toBeInTheDocument();
    expect(screen.queryByText(/would review/)).toBeNull();
    expect(screen.getByText(/Requests already sent keep their routing/)).toBeInTheDocument();
  });

  it('says there are no sent requests to try it on', async () => {
    mount();
    expect(await screen.findByText('There are no sent requests to try it on.')).toBeInTheDocument();
  });

  it('says how many could not be tried and why, and when only the newest were', async () => {
    fake.trial = () => result({ changed: [], undecided: 3, truncated: true });
    mount();
    expect(await screen.findByText(/^3 could not be tried\./)).toBeInTheDocument();
    expect(screen.getByText(/did not have an answer the rule reads/)).toBeInTheDocument();
    expect(screen.getByText('Only the newest 500 sent requests were tried.')).toBeInTheDocument();
  });

  it('says why a rule cannot be tried, from the server', async () => {
    fake.trialFailure = {
      code: 'UNPROCESSABLE',
      message: 'A rule cannot be worked out.',
      extra: { blockedBy: ['Routing rule "d1": it reads a question that is gone.'], fieldErrors: { 'routingRule:d1': ['It reads a question that is gone.'] } },
    };
    mount();
    expect(await screen.findByText('This rule cannot be tried yet.')).toBeInTheDocument();
    expect(screen.getByText('It reads a question that is gone.')).toBeInTheDocument();
  });

  it('names the rule that is broken, and says "this rule" only when it is this one', async () => {
    fake.trialFailure = { code: 'UNPROCESSABLE', message: 'x', extra: { blockedBy: ['y'], fieldErrors: { 'routingRule:d2': ['It reads a question that is gone.'] } } };
    mount();
    expect(await screen.findByText('The rules cannot be tried yet.')).toBeInTheDocument();
    expect(screen.getByText('Security: It reads a question that is gone.')).toBeInTheDocument();
    expect(screen.queryByText('This rule cannot be tried yet.')).toBeNull();
  });

  it('does not present the answer for a newer draft (another admin) as the result of this page', async () => {
    fake.trial = () => result({ revision: 5 });
    mount({ revision: 2 });
    expect(await screen.findByText(/Someone else has changed the draft since this page was read/)).toBeInTheDocument();
    expect(screen.queryByText('2 of 24 past requests would change')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('offers to read the draft again beside that, unless an edit of mine is not saved (nothing typed is lost)', async () => {
    fake.trial = () => result({ revision: 5 });
    const again = vi.fn(() => Promise.resolve(true));
    const { set } = mount({ revision: 2, onReadAgain: again });
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Read the draft again' }));
    expect(again).toHaveBeenCalledTimes(1);
    set({ revision: 2, unsaved: true, onReadAgain: again });
    expect(screen.getByRole('button', { name: 'Read the draft again' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('fails on its own and tries again when asked', async () => {
    fake.trialFailure = { code: 'INTERNAL', message: 'The server had a problem.' };
    mount();
    expect(await screen.findByText('The rule could not be tried.')).toBeInTheDocument();
    fake.trialFailure = null;
    fake.trial = () => result({ changed: [] });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('None of the 24 past requests would change.', SHOWN)).toBeInTheDocument();
  });

  it('shows that it is trying while it waits', async () => {
    let release: (r: RoutingTrialResponse) => void = () => undefined;
    fake.trial = () => new Promise((r) => (release = r));
    mount();
    expect(await screen.findByText('Trying the rule on past requests…')).toBeInTheDocument();
    await act(async () => release(result()));
    expect(await screen.findByText('2 of 24 past requests would change', SHOWN)).toBeInTheDocument();
  });

  it('announces each result once, politely', async () => {
    fake.trial = () => result();
    mount();
    await screen.findByText('2 of 24 past requests would change', SHOWN);
    const live = screen.getAllByRole('status');
    expect(live).toHaveLength(1);
    expect(live[0]).toHaveAttribute('aria-live', 'polite');
    expect(live[0]).toHaveTextContent('2 of 24 past requests would change');
  });
});

describe('Cached trials are dropped when the draft is opened, discarded or published', () => {
  it.each(['useDiscard', 'usePublish', 'useOpenDraft'] as const)('%s', async (hook) => {
    fake.drafts.get('innovation')!.definition.questions[0]!.label = 'Changed wording';
    const client = new QueryClient();
    client.setQueryData(['admin', 'routing-trial', 'innovation', 1], result());
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { renderHook } = await import('@testing-library/react');
    const admin = await import('../../hooks/queries/useAdmin.ts');
    const { result: r } = renderHook(() => admin[hook]('innovation'), { wrapper });
    await act(async () => {
      await (r.current.mutateAsync as (b?: unknown) => Promise<unknown>)({ baseRevision: 1, notes: '', acknowledgeWarnings: true }).catch(() => undefined);
    });
    await waitFor(() => expect(client.getQueryCache().findAll({ queryKey: ['admin', 'routing-trial'] })).toHaveLength(0));
  });
});

describe('Try this rule follows the saved edit', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('asks 600 ms after an edit is saved, once, and not while it is still being saved', async () => {
    fake.trial = (rev) => result({ revision: rev, changed: [], tried: 10 + rev });
    const { set } = mount();
    expect(await screen.findByText('None of the 11 past requests would change.', SHOWN)).toBeInTheDocument();
    expect(calls()).toHaveLength(1);
    fake.drafts.get('innovation')!.revision = 2;
    set({ revision: 2, unsaved: true });
    await act(async () => void (await vi.advanceTimersByTimeAsync(2000)));
    expect(calls()).toHaveLength(1);
    set({ revision: 2 });
    await act(async () => void (await vi.advanceTimersByTimeAsync(500)));
    expect(calls()).toHaveLength(1);
    await act(async () => void (await vi.advanceTimersByTimeAsync(150)));
    expect(await screen.findByText('None of the 12 past requests would change.', SHOWN)).toBeInTheDocument();
    expect(calls()).toHaveLength(2);
  });

  it('does not read an older result as the current one while the newer is on its way', async () => {
    fake.trial = (rev) => result({ revision: rev, tried: 10 + rev, changed: [] });
    const { set } = mount();
    await screen.findByText('None of the 11 past requests would change.', SHOWN);
    fake.drafts.get('innovation')!.revision = 2;
    set({ revision: 2, unsaved: true });
    expect(await screen.findByText('Your edit is not saved yet. This is the result before it.')).toBeInTheDocument();
    expect(screen.getByTestId('trial-result')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('never lets an older reply replace a newer one', async () => {
    const waiting = new Map<number, (r: RoutingTrialResponse) => void>();
    fake.trial = (rev) => new Promise((r) => waiting.set(rev, r));
    const { set } = mount();
    await waitFor(() => expect(waiting.has(1)).toBe(true));
    fake.drafts.get('innovation')!.revision = 2;
    set({ revision: 2 });
    await act(async () => void (await vi.advanceTimersByTimeAsync(700)));
    await waitFor(() => expect(waiting.has(2)).toBe(true));
    await act(async () => waiting.get(2)!(result({ revision: 2, tried: 22, changed: [] })));
    expect(await screen.findByText('None of the 22 past requests would change.', SHOWN)).toBeInTheDocument();
    await act(async () => waiting.get(1)!(result({ revision: 1, tried: 99, changed: [] })));
    await act(async () => void (await vi.advanceTimersByTimeAsync(100)));
    expect(screen.queryByText(/99 past requests/, SHOWN)).toBeNull();
    expect(screen.getByText('None of the 22 past requests would change.', SHOWN)).toBeInTheDocument();
  });
});
