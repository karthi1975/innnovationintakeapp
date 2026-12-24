// S13: the IT domains of a request, with their reasons and steps (ARCH-all-screens screen 2, ADR-S6).
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import type { RoutingDomainRow } from '@intake/shared/api/workspace';
import { has, rulesFor } from '../../test/cssOf.ts';
import { AppDomainRoutes } from './index.ts';
import { NOW, click, deciders, Host, legal, noContrast, row, said, security, typeReason } from './routes.fixture.tsx';

afterEach(cleanup);

describe('AppDomainRoutes', () => {
  const ai = {
    jobId: 'j',
    criterionId: 'c',
    criterionShort: 'A new agreement.',
    evidence: [{ quote: 'we sign terms', sourceQuestionId: 'x', sourceLabel: 'X' }],
    inference: 'Terms need a read.',
    confidence: 'strong' as const,
  };
  const aiRow = row('legal2', 'Contracts', { override: { routed: true, reason: 'Added automatically by AI.', by: 'AI assistant', source: 'ai', ai } });
  const base = {
    deciders,
    canChange: true,
    reviewing: false,
    sent: false,
    flagged: new Set<string>(),
    requesterName: 'Sam Ortiz',
    now: NOW,
    describeError: said,
    onDecide: async () => {},
    onClear: async () => {},
  };
  const routes = (rows: RoutingDomainRow[], over: Record<string, unknown> = {}) => {
    const p = { onDecide: vi.fn(async () => {}), onClear: vi.fn(async () => {}), onReason: vi.fn(), ...over };
    const r = renderWithProviders(<Host>{(step, set) => <AppDomainRoutes {...base} rows={rows} step={step} onStep={set} {...p} />}</Host>);
    return { ...p, ...r };
  };

  it('between two rows there is a clear gap (the rows of the list are spaced apart)', () => {
    routes([security, legal]);
    expect(has(screen.getByRole('list', { name: 'IT domains' }), 'row-gap', '.+')).toBe(true);
  });

  it('lists only the IT domains that are needed, each name a button, with "Not sent yet" before sending', () => {
    routes([security, legal]);
    expect(within(screen.getByRole('button', { name: /^Security/ }).closest('li')!).getByText('Not sent yet')).toBeInTheDocument();
    expect(screen.queryByText('Legal')).toBeNull();
  });

  it('says the state once sent, from the domain state', () => {
    routes([security], { sent: true, reviewing: true, states: [{ domain: 'security', label: 'Security', state: 'working', since: '2026-12-20T09:00:00Z', assigneeName: 'Mo Tanaka' }] });
    expect(screen.getByText('Working on it, 3 days')).toBeInTheDocument();
  });

  it('F7: while the IT domains do not have the request (disqualified, back with the coordinator, with the requester) no row says waiting; a sign-off is still said', () => {
    routes([security, row('data', 'Data')], {
      sent: true,
      reviewing: false,
      states: [
        { domain: 'security', label: 'Security', state: 'waiting', since: '2026-12-20T09:00:00Z' },
        { domain: 'data', label: 'Data', state: 'signedOff', since: '2026-12-20T09:00:00Z' },
      ],
    });
    expect(screen.queryByText(/Waiting/)).toBeNull();
    expect(screen.getByText(/Signed off/)).toBeInTheDocument();
  });

  it("shows the rule's reason as pressable words and gives a press to the page", async () => {
    const u = userEvent.setup();
    const p = routes([security]);
    await click(u, 'Hosted by the University: No');
    expect(p.onReason).toHaveBeenCalledWith({ kind: 'answer', questionId: 'hosted' });
  });

  it('opens the words under the row in one column', async () => {
    const u = userEvent.setup();
    const p = routes([security], { wordsUnder: () => 'No, it is hosted by the vendor.' });
    await click(u, 'Hosted by the University: No');
    expect(screen.getByRole('status')).toHaveTextContent('No, it is hosted by the vendor.');
    expect(p.onReason).not.toHaveBeenCalled();
  });

  it('removes a domain with one reason, and the sentence names what is recorded', async () => {
    const u = userEvent.setup();
    const p = routes([security]);
    await click(u, 'Remove Security\u2026');
    expect(screen.getByText('Takes Security off this request. Nobody is told until you send it. Then Sam Ortiz can read your reason.')).toBeInTheDocument();
    await typeReason(u, 'Not hosted.');
    await click(u, 'Remove Security');
    expect(p.onDecide).toHaveBeenCalledWith('security', 'override', false, 'Not hosted.');
  });

  it('keeps the typed reason when the save fails', async () => {
    const u = userEvent.setup();
    routes([security], { onDecide: vi.fn(async () => Promise.reject(new Error('Not saved'))) });
    await click(u, 'Remove Security\u2026');
    await typeReason(u, 'Still here');
    await click(u, 'Remove Security');
    expect(await screen.findByText('Not saved')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('Still here');
  });

  it('a hand-decided domain says so and offers both ways; an override can be taken back', async () => {
    const u = userEvent.setup();
    const innovation = row('innovation', 'Innovation', { mode: 'manual', routed: null, computed: 'awaitingDecision', notice: 'Decide by hand.', factLabels: ['Estimated hours'] });
    const p = routes([innovation, row('privacy', 'Privacy', { override: { routed: true, reason: 'Needed.', by: 'Bea Lin' } })]);
    expect(screen.getByText('Needs your decision')).toBeInTheDocument();
    await click(u, 'Route to Innovation\u2026');
    await typeReason(u, 'Yes.');
    await click(u, 'Route to Innovation');
    expect(p.onDecide).toHaveBeenCalledWith('innovation', 'manual', true, 'Yes.');
    await click(u, 'Back to the rule for Privacy\u2026');
    await typeReason(u, 'Back to the rule.');
    await click(u, 'Back to the rule for Privacy');
    expect(p.onClear).toHaveBeenCalledWith('privacy', 'override', 'Back to the rule.');
  });

  it('marks a domain the AI added in words, with its reason, and offers no override to clear', () => {
    routes([aiRow]);
        expect(screen.getByRole('button', { name: 'Added by AI: \u201Cwe sign terms\u201D' })).toBeInTheDocument();
    expect(screen.getByText('Why')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /override/ })).toBeNull();
  });

  it('says a flagged domain is not for them, and offers no step on it here (settle comes first)', () => {
    routes([security], { flagged: new Set(['security']) });
    expect(screen.getByText('Says it is not for them')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
  });

  it('offers no step when the routing cannot change, and says why', () => {
    routes([security], { canChange: false, blockedReason: 'The IT domains are reviewing it.' });
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
    expect(screen.getByText('The IT domains are reviewing it.')).toBeInTheDocument();
  });

  it('says what an undecided rule waits for', () => {
    routes([row('pm', 'Project Management', { routed: null, computed: 'undetermined', missingFacts: ['Estimated hours'] })]);
    expect(screen.getByText('Cannot be decided yet. Waiting for: Estimated hours.')).toBeInTheDocument();
  });

  it('marks every row so the page can move it for its own step, and has no axe fault', async () => {
    const { container } = routes([security, aiRow]);
    expect(container.querySelectorAll('[data-moving-row]')).toHaveLength(2);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('puts a quiet "Remove\u2026" at the end of the first line, named for the domain; a step that is due keeps its border', () => {
    routes([security, row('innovation', 'Innovation', { mode: 'manual', routed: null, computed: 'awaitingDecision' })]);
    const remove = screen.getByRole('button', { name: 'Remove Security\u2026' });
    expect(remove).toHaveTextContent(/^Remove\u2026$/);
    expect(remove).toHaveAttribute('data-variant', 'ghost');
    expect(screen.getByRole('button', { name: 'Route to Innovation\u2026' })).toHaveAttribute('data-variant', 'secondary');
  });

  it('keeps name, state and reason in one line of the row', () => {
    routes([security]);
    const line = screen.getByRole('button', { name: /^Security/ }).closest('[data-row-line]')!;
    expect(line).toHaveTextContent('Not sent yet');
    expect(within(line as HTMLElement).getByRole('button', { name: 'Hosted by the University: No' })).toBeInTheDocument();
  });

  it('while a step is open on a row its opening buttons leave, and Cancel brings them back with the cursor on the one pressed', async () => {
    const u = userEvent.setup();
    routes([security]);
    await click(u, 'Remove Security\u2026');
    expect(screen.queryByRole('button', { name: 'Remove Security\u2026' })).toBeNull();
    await click(u, 'Cancel');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Security\u2026' })).toHaveFocus());
  });

  it('keeps "Remove\u2026" quiet and regular, and gives each row one even height', () => {
    routes([security]);
    expect(has(screen.getByRole('button', { name: 'Remove Security\u2026' }), 'font-weight', 'var\\(--fontWeightRegular\\)')).toBe(true);
    const line = screen.getByRole('button', { name: /^Security/ }).closest('[data-row-line]')!;
    expect(rulesFor(line).some((r) => /min-height/.test(r.css))).toBe(true);
  });

  it('presses the AI quote to mark its words, as the mock-up does', async () => {
    const u = userEvent.setup();
    const p = routes([aiRow]);
    await click(u, 'Added by AI: \u201Cwe sign terms\u201D');
    expect(p.onReason).toHaveBeenCalledWith({ kind: 'quote', quote: 'we sign terms' });
  });

  it('says how many other domains a count rule waited for, as plain words beside its answers', () => {
    const pm = row('pm', 'Project Management');
    const byCount = { domains: [{ domain: 'a', label: 'Data' }, { domain: 'b', label: 'Legal' }] };
    routes([pm], { deciders: [{ domain: 'pm', label: 'Project Management', by: 'rule', answers: [{ questionId: 'e', label: 'Hours', answer: '90' }], byCount }] });
    const line = screen.getByRole('button', { name: /^Project Management/ }).closest('[data-row-line]') as HTMLElement;
    expect(within(line).getByText('2 other IT domains')).toBeInTheDocument();
    expect(within(line).queryByRole('button', { name: '2 other IT domains' })).toBeNull();
    expect(within(line).getByRole('button', { name: 'Hours: 90' })).toBeInTheDocument();
  });

  it('keeps the reasons in their own column, apart from "Remove\u2026", so several wrap under each other', () => {
    routes([security], { deciders: [{ domain: 'security', label: 'Security', by: 'rule', answers: [{ questionId: 'a', label: 'A', answer: '1' }, { questionId: 'b', label: 'B', answer: '2' }] }] });
    const list = screen.getByRole('button', { name: 'A: 1' }).closest('[data-reasons]') as HTMLElement;
    expect(within(list).getByRole('button', { name: 'B: 2' })).toBeInTheDocument();
    expect(within(list).queryByRole('button', { name: /^Remove/ })).toBeNull();
  });

  describe('says who else joins or goes by the rule before it is sent (QA round 3)', () => {
    const whatIf = (c: { add?: readonly string[]; remove?: readonly string[]; clear?: readonly string[] }) => ({
      joins: c.add && c.add.length > 0 ? ['Project Management'] : [],
      leaves: (c.remove?.length ?? 0) + (c.clear?.length ?? 0) > 0 ? ['Project Management'] : [],
    });
    it('removing a domain, and going back to the rule', async () => {
      const u = userEvent.setup();
      routes([security, row('privacy', 'Privacy', { override: { routed: true, reason: 'Needed.', by: 'Bea Lin' } })], { whatIf });
      await click(u, 'Remove Security\u2026');
      expect(screen.getByText('Takes Security off this request. Project Management goes too, by the rule. Nobody is told until you send it. Then Sam Ortiz can read your reason.')).toBeInTheDocument();
      await click(u, 'Cancel');
      await click(u, 'Back to the rule for Privacy\u2026');
      expect(
        screen.getByText('Privacy goes back to what the rule says. Project Management goes too, by the rule. Nobody is told until you send it. Only the intake team can read your reason.'),
      ).toBeInTheDocument();
    });
  });
});
