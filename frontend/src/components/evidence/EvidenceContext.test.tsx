import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EvidenceProvider, useEvidence } from './EvidenceContext.tsx';

function Probe({ id = 'c1' }: { id?: string }) {
  const ev = useEvidence();
  if (ev === null) return <p>no provider</p>;
  return (
    <div>
      <p data-testid="active">{ev.active === null ? 'none' : ev.active.claimId}</p>
      <button type="button" onClick={() => ev.show({ claimId: id, quote: 'secret words from the requester', questionId: 'q1', label: 'Q' })}>show {id}</button>
      <button type="button" onClick={() => ev.clear()}>clear</button>
    </div>
  );
}

afterEach(() => vi.restoreAllMocks());

describe('EvidenceContext', () => {
  it('is null outside a provider', () => {
    render(<Probe />);
    expect(screen.getByText('no provider')).toBeInTheDocument();
  });

  it('shows, replaces and clears one claim', async () => {
    const user = userEvent.setup();
    render(<EvidenceProvider><Probe id="c1" /><Probe id="c2" /></EvidenceProvider>);
    expect(screen.getAllByTestId('active')[0]).toHaveTextContent('none');
    await user.click(screen.getByRole('button', { name: 'show c1' }));
    expect(screen.getAllByTestId('active')[0]).toHaveTextContent('c1');
    await user.click(screen.getByRole('button', { name: 'show c2' }));
    expect(screen.getAllByTestId('active')[0]).toHaveTextContent('c2');
    await user.click(screen.getAllByRole('button', { name: 'clear' })[0] as HTMLElement);
    expect(screen.getAllByTestId('active')[0]).toHaveTextContent('none');
  });

  it('clears on Escape, and leaves an Escape that something else already used', async () => {
    const user = userEvent.setup();
    render(<EvidenceProvider><Probe /></EvidenceProvider>);
    await user.click(screen.getByRole('button', { name: 'show c1' }));
    act(() => {
      const used = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      document.body.addEventListener('keydown', (e) => e.preventDefault(), { once: true });
      document.body.dispatchEvent(used);
    });
    expect(screen.getByTestId('active')).toHaveTextContent('c1');
    await user.keyboard('{Escape}');
    expect(screen.getByTestId('active')).toHaveTextContent('none');
  });

  it('leaves focus where it was', async () => {
    const user = userEvent.setup();
    render(<EvidenceProvider><Probe /></EvidenceProvider>);
    const b = screen.getByRole('button', { name: 'show c1' });
    await user.click(b);
    expect(b).toHaveFocus();
  });

  it('puts no quote in the URL, the console or any storage', async () => {
    const user = userEvent.setup();
    const logs = [vi.spyOn(console, 'log'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error'), vi.spyOn(console, 'info'), vi.spyOn(console, 'debug')];
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const push = vi.spyOn(history, 'pushState');
    const replace = vi.spyOn(history, 'replaceState');
    const before = window.location.href;
    render(<EvidenceProvider><Probe /></EvidenceProvider>);
    await user.click(screen.getByRole('button', { name: 'show c1' }));
    await user.keyboard('{Escape}');
    expect(window.location.href).toBe(before);
    expect(setItem).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    for (const l of logs) expect(l).not.toHaveBeenCalled();
    expect(JSON.stringify(Object.entries(localStorage)) + JSON.stringify(Object.entries(sessionStorage)) + document.cookie).not.toContain('secret');
  });
});
