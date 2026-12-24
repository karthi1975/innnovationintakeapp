// S13: the settle block (ARCH-all-screens screen 2, ADR-S6). The part calls back to the page; it calls no server.
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ASK, QUOTE, check, click, flag, Host, idle, mocks, typeReason } from './routes.fixture.tsx';
import { AppSettleFirst, NO_STEP, type RoutingStep } from './index.ts';

afterEach(cleanup);

const show = (over: Record<string, unknown>, first: RoutingStep = NO_STEP) =>
  renderWithProviders(<Host first={first}>{(step, set) => <AppSettleFirst {...idle} step={step} onStep={set} {...over} />}</Host>);

describe('AppSettleFirst', () => {
  const settle = (over: Record<string, unknown> = {}) => {
    const p = mocks(over);
    show({ checks: [check], flags: [flag], ...p });
    return p;
  };

  it('draws nothing when there is nothing to settle', () => {
    expect(show({}).container.textContent).toBe('');
  });

  it('shows the answer and the words, and says how many wait after it', () => {
    settle();
    expect(screen.getByRole('heading', { name: 'The answer and the text disagree' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New agreement: No' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: QUOTE })).toBeInTheDocument();
    expect(screen.getByText('1 more to settle after this.')).toBeInTheDocument();
  });

  it('gives a press on the answer or the words to the page', async () => {
    const u = userEvent.setup();
    const p = settle();
    await click(u, 'New agreement: No');
    await click(u, QUOTE);
    expect(p.onReason.mock.calls.map((c) => c[0])).toEqual([
      { kind: 'answer', questionId: 'q-agree' },
      { kind: 'quote', quote: 'we sign their terms' },
    ]);
  });

  it('opens the words under the press, in one column, and does not call the page', async () => {
    const u = userEvent.setup();
    const p = mocks();
    show({ checks: [check], onReason: p.onReason, wordsUnder: (r: { kind: string; quote?: string }) => (r.kind === 'quote' ? r.quote : 'No') });
    await click(u, QUOTE);
    expect(p.onReason).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('we sign their terms');
  });

  it('adds Legal in place: the button waits for a reason, and the sentence is built from what is sent', async () => {
    const u = userEvent.setup();
    const p = settle({ flags: [] });
    await click(u, ASK);
    const go = screen.getByRole('button', { name: 'Add Legal' });
    expect(go).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Adds Legal. Nobody is told until you send it. Then Sam Ortiz can read your reason.')).toBeInTheDocument();
    await typeReason(u, 'The vendor terms.');
    await u.click(go);
    expect(p.onAdd).toHaveBeenCalledWith(['legal'], 'The vendor terms.');
  });

  it('closes the check that asked for it, after the add', async () => {
    const u = userEvent.setup();
    const p = settle({ flags: [] });
    await click(u, ASK);
    await typeReason(u);
    await click(u, 'Add Legal');
    await waitFor(() => expect(p.onDismiss).toHaveBeenCalledWith('q-agree'));
    expect(p.onDone).toHaveBeenCalledWith('Added Legal. This check is closed.');
    expect(p.onAdd.mock.invocationCallOrder[0]).toBeLessThan(p.onDismiss.mock.invocationCallOrder[0] as number);
  });

  it('says so when the check could not be closed, and keeps the add', async () => {
    const u = userEvent.setup();
    const p = settle({ flags: [], onDismiss: vi.fn(async () => Promise.reject(new Error('no'))) });
    await click(u, ASK);
    await typeReason(u);
    await click(u, 'Add Legal');
    await waitFor(() => expect(p.onDone).toHaveBeenCalledWith('Added Legal. The check could not be closed: press Keep No.'));
  });

  it('while the IT domains review, says the review opens today and who can read the reason', async () => {
    const u = userEvent.setup();
    show({ checks: [check], reviewing: true });
    await click(u, ASK);
    expect(screen.getByText('Adds Legal and opens the review today. Sam Ortiz can read your reason.')).toBeInTheDocument();
  });

  it('keeps the typed reason when the add fails, and does not close the check', async () => {
    const u = userEvent.setup();
    const p = settle({ flags: [], onAdd: vi.fn(async () => Promise.reject(new Error('Server said no'))) });
    await click(u, ASK);
    await typeReason(u, 'Keep me');
    await click(u, 'Add Legal');
    expect(await screen.findByText('Server said no')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('Keep me');
    expect(p.onDismiss).not.toHaveBeenCalled();
  });

  it('"Keep No" closes the check and changes no domain', async () => {
    const u = userEvent.setup();
    const p = settle({ flags: [] });
    await click(u, 'Keep No');
    expect(p.onDismiss).toHaveBeenCalledWith('q-agree');
    expect(p.onAdd).not.toHaveBeenCalled();
    await waitFor(() => expect(p.onDone).toHaveBeenCalledWith('Kept No. The IT domains did not change.'));
  });

  it('F15: after an add whose check could not be closed, "Keep No" does not say the IT domains did not change', async () => {
    const u = userEvent.setup();
    const dismiss = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(undefined);
    const p = settle({ flags: [], onDismiss: dismiss });
    await click(u, ASK);
    await typeReason(u, 'The vendor terms.');
    await click(u, 'Add Legal');
    await waitFor(() => expect(p.onDone).toHaveBeenCalledWith(expect.stringContaining('The check could not be closed')));
    await click(u, 'Keep No');
    await waitFor(() => expect(p.onDone).toHaveBeenLastCalledWith('Kept No. The check is closed.'));
  });

  it('c) says who found the disagreement: a keyword in the answer, or the AI (marked as AI)', () => {
    show({ checks: [{ ...check, raisedBy: 'words' }] });
    expect(screen.getByText('Found by: a keyword in the answer')).toBeInTheDocument();
    cleanup();
    show({ checks: [{ ...check, raisedBy: 'ai' }] });
    expect(screen.getByText('Found by: AI')).toBeInTheDocument();
  });

  it('offers no add when the routing cannot take one, only Keep', () => {
    show({ checks: [check], addable: false });
    expect(screen.queryByRole('button', { name: /^Add/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Keep No' })).toBeInTheDocument();
  });

  it("settles a flag: the reviewer's words, then Remove or Keep with one reason", async () => {
    const u = userEvent.setup();
    const p = settle({ checks: [] });
    expect(screen.getByRole('heading', { name: 'Security says it is not for them' })).toBeInTheDocument();
    expect(screen.getByText('\u201CNothing is hosted.\u201D')).toBeInTheDocument();
    await click(u, 'Remove Security\u2026');
    expect(screen.getByText('Takes Security off this request. Sam Ortiz can read your reason. Mo Tanaka cannot.')).toBeInTheDocument();
    await typeReason(u, 'Not hosted.');
    await click(u, 'Remove Security');
    expect(p.onResolveFlag).toHaveBeenCalledWith('f1', 'remove', 'Not hosted.');
  });

  it('keeps a flagged domain: it stays and has to sign off, and the flagging person can read the reason', async () => {
    const u = userEvent.setup();
    const p = settle({ checks: [] });
    await click(u, 'Keep Security\u2026');
    expect(screen.getByText('Security stays and has to sign off. Mo Tanaka can read your reason.')).toBeInTheDocument();
    await typeReason(u);
    await click(u, 'Keep Security');
    expect(p.onResolveFlag).toHaveBeenCalledWith('f1', 'keep', 'Because.');
  });

  it('has only one step open, and Cancel closes it', async () => {
    const u = userEvent.setup();
    settle({ checks: [] });
    await click(u, 'Remove Security\u2026');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    await click(u, 'Cancel');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('while a step is open, the buttons that open steps leave, and Cancel brings them back with the cursor on the one pressed', async () => {
    const u = userEvent.setup();
    settle({ flags: [] });
    await click(u, ASK);
    expect(screen.queryByRole('button', { name: ASK })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Keep No' })).toBeNull();
    await click(u, 'Cancel');
    await waitFor(() => expect(screen.getByRole('button', { name: ASK })).toHaveFocus());
    await click(u, ASK);
    await u.keyboard('{Escape}');
    await waitFor(() => expect(screen.getByRole('button', { name: ASK })).toHaveFocus());
  });

  it('does the same for a flag', async () => {
    const u = userEvent.setup();
    settle({ checks: [] });
    await click(u, 'Keep Security\u2026');
    expect(screen.queryByRole('button', { name: 'Remove Security\u2026' })).toBeNull();
    await click(u, 'Cancel');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Keep Security\u2026' })).toHaveFocus());
  });

  it('has the one strong button: red at rest, and not red while another block has a step open', () => {
    show({ checks: [check] });
    expect(screen.getByRole('button', { name: ASK })).toHaveAttribute('data-variant', 'primary');
    cleanup();
    show({ checks: [check] }, { kind: 'decide', domain: 'security', routed: false });
    expect(screen.getByRole('button', { name: ASK })).toHaveAttribute('data-variant', 'secondary');
  });

  it('B3: not red while a step is open in the foot (the page says so with `otherStepOpen`), for a check and for a flag', () => {
    show({ checks: [check], otherStepOpen: true });
    expect(screen.getByRole('button', { name: ASK })).toHaveAttribute('data-variant', 'secondary');
    cleanup();
    show({ checks: [], flags: [flag], otherStepOpen: true });
    expect(screen.getByRole('button', { name: 'Remove Security\u2026' })).toHaveAttribute('data-variant', 'secondary');
  });

  it('keeps "Keep Security\u2026" quiet in the flag block', () => {
    settle({ checks: [] });
    expect(screen.getByRole('button', { name: 'Keep Security\u2026' })).toHaveAttribute('data-variant', 'ghost');
  });

  describe('says who else joins or goes by the rule before it is sent (QA round 3)', () => {
    const whatIf = (c: { add?: readonly string[]; remove?: readonly string[]; clear?: readonly string[] }) => ({
      joins: c.add && c.add.length > 0 ? ['Project Management'] : [],
      leaves: (c.remove?.length ?? 0) + (c.clear?.length ?? 0) > 0 ? ['Project Management'] : [],
    });
    it('an add at a disagreement names who joins', async () => {
      const u = userEvent.setup();
      settle({ flags: [], whatIf });
      await click(u, ASK);
      expect(screen.getByText('Adds Legal. Project Management joins too. Nobody is told until you send it. Then Sam Ortiz can read your reason.')).toBeInTheDocument();
    });

    it('removing a flagged domain names who goes with it, and keeping says nothing more', async () => {
      const u = userEvent.setup();
      settle({ checks: [], whatIf });
      await click(u, 'Remove Security\u2026');
      expect(screen.getByText('Takes Security off this request. Project Management goes too, by the rule. Sam Ortiz can read your reason. Mo Tanaka cannot.')).toBeInTheDocument();
    });
  });
});
