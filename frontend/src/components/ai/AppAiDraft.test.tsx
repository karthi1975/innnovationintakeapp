/**
 * The one look for unchecked AI text (ARCH-evidence-desk ADR-E2, task T5). Dotted edge = AI wrote it and nobody has checked it.
 * Solid edge = a person kept it. The requester's words always come before the AI's reading. No sparkle icon.
 */
import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { rulesFor } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { ai, surface } from '../../theme/semantic.ts';
import { AppAiDraft } from './AppAiDraft.tsx';

const hex = (h: string): string => `rgb(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ')})`;
const plain = (el: Element): string => rulesFor(el).filter((r) => /^\.[\w-]+$/.test(r.selector)).map((r) => r.css).join(';').toLowerCase();

const base = {
  name: 'Data privacy',
  from: 'From this request, for “What data is used?”:',
  quote: '“Patient names and dates of birth.”',
  reading: 'The reading: this touches identifiable patient data.',
  actions: <button type="button">Use</button>,
};
const draft = (extra: { state?: 'kept'; keptWords?: string; evidence?: ReactNode } = {}) =>
  renderWithProviders(extra.state === 'kept' ? <AppAiDraft {...base} state="kept" keptWords={extra.keptWords ?? ''} /> : <AppAiDraft {...base} state="draft" {...(extra.evidence ? { evidence: extra.evidence } : {})} />);

describe('AppAiDraft: draft', () => {
  it('has a 2 px dotted edge, the pale AI surface and the words "AI draft, not checked"', () => {
    draft();
    const group = screen.getByRole('group', { name: 'AI draft for: Data privacy' });
    const css = plain(group);
    expect(css).toMatch(/border-top-style:\s*dotted/);
    expect(css).toMatch(/border-top-width:\s*var\(--strokewidththick\)|border-top-width:\s*2px/);
    expect(css).toContain(hex(ai.edge));
    expect(css).toContain(hex(ai.surface));
    expect(within(group).getByText('AI draft, not checked')).toBeInTheDocument();
  });

  it('reads in this order: state, source line, the requester\'s quote, then the AI\'s reading, then the buttons', () => {
    draft();
    const group = screen.getByRole('group');
    const order = ['AI draft, not checked', 'From this request', 'Patient names and dates of birth.', 'this touches identifiable patient data', 'Use'];
    const at = order.map((t) => (group.textContent ?? '').indexOf(t));
    expect(at.every((n) => n >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('puts the evidence (the show button and the opened words) between the quote and the reading', () => {
    draft({ evidence: <button type="button">Show in the request</button> });
    const text = screen.getByRole('group').textContent ?? '';
    expect(text.indexOf('Patient names')).toBeLessThan(text.indexOf('Show in the request'));
    expect(text.indexOf('Show in the request')).toBeLessThan(text.indexOf('The reading:'));
  });

  it('has no sparkle or other icon of its own', () => {
    draft();
    expect(screen.getByRole('group').querySelector('svg')).toBeNull();
  });

  it('passes axe', async () => {
    const { container } = draft();
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});

describe('AppAiDraft: kept', () => {
  it('has a solid edge on a white card, and says what the caller gives instead of "AI draft, not checked"', () => {
    draft({ state: 'kept', keptWords: 'Added to your sign-off note' });
    const group = screen.getByRole('group', { name: 'AI draft for: Data privacy' });
    const css = plain(group);
    expect(css).toMatch(/border-top-style:\s*solid/);
    expect(css).not.toMatch(/dotted/);
    expect(css).toContain(hex(surface.card));
    expect(within(group).getByText('Added to your sign-off note')).toBeInTheDocument();
    expect(screen.queryByText('AI draft, not checked')).toBeNull();
  });

  it('keeps the quote before the reading', () => {
    draft({ state: 'kept', keptWords: 'Added to your sign-off note' });
    const text = screen.getByRole('group').textContent ?? '';
    expect(text.indexOf('Patient names')).toBeLessThan(text.indexOf('The reading:'));
  });

  it('a kept draft without words from the caller is a mistake the compiler catches', () => {
    // @ts-expect-error kept needs keptWords
    const props: Parameters<typeof AppAiDraft>[0] = { state: 'kept', name: 'x', quote: 'q', reading: 'r' };
    expect(props.state).toBe('kept');
  });

  it('passes axe', async () => {
    const { container } = draft({ state: 'kept', keptWords: 'Added to your sign-off note' });
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});

describe('AppAiDraft: the other unchecked words, and no quote', () => {
  const written = { name: 'why it was added', reading: 'The reading: a legal read is needed.', stateWords: 'Written by AI, not checked' } as const;

  it('says "Written by AI, not checked" instead of the default words, with the same dotted edge, and names the group by them', () => {
    const { container } = renderWithProviders(<AppAiDraft {...written} state="draft" />);
    const group = screen.getByRole('group', { name: 'Written by AI for: why it was added' });
    expect(within(group).getByText('Written by AI, not checked')).toBeInTheDocument();
    expect(screen.queryByText('AI draft, not checked')).toBeNull();
    expect(plain(group)).toMatch(/border-top-style:\s*dotted/);
    expect(plain(group)).toContain(hex(ai.surface));
    expect(group.querySelector('svg')).toBeNull();
    expect(container.querySelector('[data-ai-state="draft"]')).toBe(group);
  });

  it('draws no quote line when there is no quote, and keeps the state before the reading', () => {
    renderWithProviders(<AppAiDraft {...written} state="draft" />);
    const group = screen.getByRole('group');
    expect(group.querySelectorAll('p')).toHaveLength(2);
    const text = group.textContent ?? '';
    expect(text.indexOf('Written by AI, not checked')).toBeLessThan(text.indexOf('The reading:'));
  });

  it('keeps today\'s props working: the default words and the default group name', () => {
    draft();
    expect(screen.getByRole('group', { name: 'AI draft for: Data privacy' })).toHaveTextContent('AI draft, not checked');
  });

  it('only the two phrases are offered: free text is a mistake the compiler catches, and a kept draft has no stateWords', () => {
    // @ts-expect-error not one of the two phrases
    const free: Parameters<typeof AppAiDraft>[0] = { state: 'draft', name: 'x', reading: 'r', stateWords: 'Checked by AI' };
    // @ts-expect-error a kept draft says what the caller gives
    const kept: Parameters<typeof AppAiDraft>[0] = { state: 'kept', keptWords: 'Added', name: 'x', reading: 'r', stateWords: 'Written by AI, not checked' };
    expect([free.state, kept.state]).toEqual(['draft', 'kept']);
  });

  it('passes axe', async () => {
    const { container } = renderWithProviders(<AppAiDraft {...written} state="draft" />);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});

describe('AppAiDraft: moment 6, the dotted edge turns solid (180 ms)', () => {
  const edge = (c: HTMLElement) => c.querySelector('[data-keep-edge]');
  const withAnimate = (fn: (calls: { frames: Keyframe[]; ms: number }[]) => void): void => {
    const calls: { frames: Keyframe[]; ms: number }[] = [];
    const proto = HTMLElement.prototype as unknown as { animate?: unknown };
    proto.animate = vi.fn((frames: Keyframe[], o: KeyframeAnimationOptions) => {
      calls.push({ frames, ms: Number(o.duration) });
      return { cancel: () => undefined, onfinish: null };
    });
    try {
      fn(calls);
    } finally {
      delete proto.animate;
    }
  };

  it('keeping a draft fades the dotted edge out over 180 ms (opacity only) while the card is solid at once; the first draw moves nothing', () => {
    withAnimate((calls) => {
      const { rerender, container } = render(<AppAiDraft {...base} state="draft" />);
      expect(calls).toHaveLength(0);
      expect(edge(container)).toBeNull();
      rerender(<AppAiDraft {...base} state="kept" keptWords="Kept" />);
      expect(calls).toHaveLength(1);
      expect(calls[0]!.ms).toBe(180);
      expect(calls[0]!.frames.every((f) => Object.keys(f).every((k) => k === 'opacity' || k === 'offset'))).toBe(true);
      expect(edge(container)).not.toBeNull();
      expect(edge(container)).toHaveAttribute('aria-hidden', 'true');
      expect(screen.getByRole('group')).toHaveAttribute('data-ai-state', 'kept');
    });
  });

  it('a draft that starts kept, or is only changed, moves nothing', () => {
    withAnimate((calls) => {
      const { rerender } = render(<AppAiDraft {...base} state="kept" keptWords="Kept" />);
      rerender(<AppAiDraft {...base} state="kept" keptWords="Kept again" />);
      expect(calls).toHaveLength(0);
    });
  });
});

describe('AppAiDraft: text buttons start at the text\'s own left edge', () => {
  it('the first quiet button of the buttons row, and the one of the evidence slot, are pulled back by their own padding and edge', () => {
    draft({ evidence: <button type="button" data-variant="ghost">Show</button> });
    const group = screen.getByRole('group');
    const actions = within(group).getByRole('button', { name: 'Use' }).parentElement!;
    expect(rulesFor(actions).some((r) => /data-variant="ghost"\]:first-child/.test(r.selector) && /margin-left:\s*calc\(-1/.test(r.css))).toBe(true);
    const slot = within(group).getByRole('button', { name: 'Show' }).parentElement!;
    expect(rulesFor(slot).some((r) => /data-variant="ghost"\]:first-of-type/.test(r.selector) && /margin-left:\s*calc\(-1/.test(r.css))).toBe(true);
  });
});
