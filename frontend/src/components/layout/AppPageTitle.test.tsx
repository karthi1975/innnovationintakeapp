import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { has } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppBadge } from '../common/AppBadge.tsx';
import { AppPageTitle, type AppPageTitleProps } from './AppPageTitle.tsx';

interface FakeEntry {
  isIntersecting: boolean;
  boundingClientRect: { top: number; bottom: number };
}
let observers: { callback: (entries: FakeEntry[]) => void; options: IntersectionObserverInit | undefined; target: Element | null }[] = [];

class FakeObserver {
  callback: (entries: FakeEntry[]) => void;
  options: IntersectionObserverInit | undefined;
  target: Element | null = null;
  constructor(callback: (entries: FakeEntry[]) => void, options?: IntersectionObserverInit) {
    this.callback = callback;
    this.options = options;
    observers.push(this);
  }
  observe(el: Element): void {
    this.target = el;
  }
  unobserve(): void {}
  disconnect(): void {
    observers = observers.filter((o) => o !== this);
  }
}

/** The heading scrolled up out of view, or back into it. */
const scrollHeading = (out: boolean) => act(() => observers.forEach((o) => o.callback([{ isIntersecting: !out, boundingClientRect: { top: out ? -200 : 100, bottom: out ? -160 : 140 } }])));

describe('AppPageTitle: the number kept out of sight', () => {
  it('numberUnseen: the heading shows the title, and its name still starts with the number', () => {
    show({ number: 'ITR-2026-0001', numberUnseen: true });
    const h = screen.getByRole('heading', { level: 1 });
    expect(h).toHaveAccessibleName(/^ITR-2026-0001 Medication robot/);
    expect(has(within(h).getByText('ITR-2026-0001'), 'position', 'absolute')).toBe(true);
  });

  it("badgeUp: the badge is not on the heading row (it stands at the right end of the back link's line when narrow)", () => {
    show({ badge: <button type="button">Details</button>, back: { to: '/queue', label: 'Work queue' }, badgeUp: true });
    const h = screen.getByRole('heading', { level: 1 });
    expect(h.parentElement).not.toContainElement(screen.getByRole('button', { name: 'Details' }));
    expect(screen.getByRole('button', { name: 'Details' }).parentElement).toBe(h.parentElement?.parentElement?.querySelector('[data-badge-up]'));
  });
});

const TITLE = 'Medication robot for inpatient rooms';
const show = (props: Partial<AppPageTitleProps> = {}) => renderWithProviders(<AppPageTitle title={TITLE} {...props} />);
const stay = (...args: unknown[]) => (void args, document.querySelector('[data-stay]') as HTMLElement);
/** A header as the shell has it: it sticks to the top, and its lower edge is measured from the top of the window (so it is further down while a bar above it has not scrolled away). */
const fakeHeader = (height: number, bottom = height) => {
  const h = document.createElement('header');
  h.getBoundingClientRect = () => ({ top: bottom - height, bottom, left: 0, right: 100, width: 100, height, x: 0, y: bottom - height, toJSON: () => ({}) });
  const slot = document.createElement('div');
  slot.setAttribute('data-stay-slot', '');
  h.append(slot);
  document.body.prepend(h);
  return { header: h, slot };
};

beforeEach(() => {
  observers = [];
  vi.stubGlobal('IntersectionObserver', FakeObserver);
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.style.scrollPaddingTop = '';
  document.body.innerHTML = '';
});

describe('AppPageTitle: the heading', () => {
  it('is one h1 that names the page, and the line that stays is not a second heading', () => {
    const { container } = show({ number: 'ITR-2026-0004' });
    scrollHeading(true);
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName(`ITR-2026-0004 ${TITLE}`);
    expect(stay(container)).toHaveAttribute('aria-hidden', 'true');
  });

  it('has the title alone when there is no number', () => {
    show();
    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName(TITLE);
  });

  it('puts the number before the title, in the same heading', () => {
    show({ number: 'ITR-2026-0004' });
    const h = screen.getByRole('heading', { level: 1 });
    expect(h.textContent).toBe(`ITR-2026-0004 ${TITLE}`);
  });

  it('draws the one line under it, the badge slot and the way back', () => {
    show({ line: '4 need you, 9 wait for others', badge: <AppBadge variant="info">With governance</AppBadge>, back: { to: '/queue', label: 'Work queue' } });
    expect(screen.getByText('4 need you, 9 wait for others')).toBeInTheDocument();
    expect(screen.getByText('With governance')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Work queue/ })).toHaveAttribute('href', '/queue');
    expect(screen.getAllByRole('heading')).toHaveLength(1);
  });

  it('draws no line and no back link when none is given', () => {
    const { container } = show();
    expect(screen.queryByRole('link')).toBeNull();
    expect(container.querySelector('p')).toBeNull();
  });

  it('hands the title to a wrapper for the travelling title, inside the heading, and starts no movement itself', () => {
    const wrap = vi.fn((title: React.ReactNode) => <span data-testid="travels">{title}</span>);
    const { container } = show({ wrapTitle: wrap });
    const h = screen.getByRole('heading', { level: 1 });
    expect(wrap).toHaveBeenCalled();
    expect(within(h).getByTestId('travels')).toHaveTextContent(TITLE);
    expect(h.querySelectorAll('h1')).toHaveLength(0);
    // no transition name and no animation of its own on the heading or the title
    for (const el of [h, within(h).getByTestId('travels')]) {
      expect(has(el, 'view-transition-name', '.+')).toBe(false);
      expect(has(el, 'animation-name', '.+')).toBe(false);
    }
    expect(container.querySelectorAll('h1')).toHaveLength(1);
  });

  it('wraps a title of 140 characters instead of running off the page', () => {
    const long = 'Medication robot '.repeat(9).slice(0, 140);
    show({ title: long, number: 'ITR-2026-0004' });
    const h = screen.getByRole('heading', { level: 1 });
    expect(has(h, 'overflow-wrap', 'anywhere')).toBe(true);
  });

  it('has no axe violations, with everything given', async () => {
    const { container } = renderWithProviders(
      <main>
        <AppPageTitle title={TITLE} number="ITR-2026-0004" line="Waiting for Security" badge={<AppBadge variant="info">With governance</AppBadge>} back={{ to: '/', label: 'Work queue' }} />
      </main>,
    );
    scrollHeading(true);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('AppPageTitle: the travelling title and focus (M1)', () => {
  it('travelId wraps the title text in the travelling title, once, inside the heading, and the number stays outside it', () => {
    show({ number: 'ITR-2026-0004', travelId: 'r1' });
    const h = screen.getByRole('heading', { level: 1 });
    expect(h.textContent).toBe(`ITR-2026-0004 ${TITLE}`);
    const words = within(h).getByText(TITLE);
    // the element that travels is the title text alone, and it takes the shrink-to-words class
    expect(words.tagName).toBe('SPAN');
    expect(words.className).not.toBe('');
    expect(h.firstElementChild).toHaveTextContent('ITR-2026-0004');
    expect(h.firstElementChild).not.toContainElement(words);
  });

  it('a title of 140 characters at 390 px still wraps and is neither cut nor widened', () => {
    const long = 'Medication robot '.repeat(9).slice(0, 140);
    show({ title: long, number: 'ITR-2026-0004', travelId: 'r1' });
    const h = screen.getByRole('heading', { level: 1 });
    expect(h.textContent).toBe(`ITR-2026-0004 ${long}`);
    const words = within(h).getByText(long);
    for (const el of [h, words]) {
      expect(has(el, 'text-overflow', 'ellipsis')).toBe(false);
      expect(has(el, 'white-space', 'nowrap')).toBe(false);
      expect(has(el, 'overflow-x', 'hidden')).toBe(false);
    }
    expect(has(h, 'overflow-wrap', 'anywhere')).toBe(true);
    // not a box that can be wider than its line: no fixed or minimum width, no inline-block that would drop below the number
    expect(has(words, 'display', 'inline-block')).toBe(false);
    expect(has(words, 'min-width', '.+')).toBe(false);
  });

  it('focus puts focus on the heading, without scrolling, and it is not a tab stop', () => {
    const spy = vi.spyOn(HTMLElement.prototype, 'focus');
    show({ focus: true });
    const h = screen.getByRole('heading', { level: 1 });
    expect(h).toHaveFocus();
    expect(h).toHaveAttribute('tabindex', '-1');
    expect(spy).toHaveBeenCalledWith({ preventScroll: true });
    expect(has(h, 'outline-style', 'none')).toBe(true);
    spy.mockRestore();
  });

  it('takes no focus unless asked', () => {
    show();
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveFocus();
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveAttribute('tabindex');
  });
});

describe('AppPageTitle: the line that stays', () => {
  it('is there but hidden while the heading is in view', () => {
    const { container } = show({ number: 'ITR-2026-0004' });
    expect(stay(container)).toHaveAttribute('data-stay', 'hidden');
    scrollHeading(false);
    expect(stay(container)).toHaveAttribute('data-stay', 'hidden');
  });

  it('shows the number and the title when the heading has left the view, and hides again when it comes back', () => {
    const { container } = show({ number: 'ITR-2026-0004' });
    scrollHeading(true);
    expect(stay(container)).toHaveAttribute('data-stay', 'shown');
    expect(stay(container)).toHaveTextContent(`ITR-2026-0004 ${TITLE}`);
    scrollHeading(false);
    expect(stay(container)).toHaveAttribute('data-stay', 'hidden');
  });

  it('holds nothing that takes focus, and is hidden from screen readers', () => {
    const { container } = show({ number: 'ITR-2026-0004', back: { to: '/', label: 'Work queue' }, badge: <AppBadge variant="info">x</AppBadge> });
    scrollHeading(true);
    const line = stay(container);
    expect(line).toHaveAttribute('aria-hidden', 'true');
    expect(line.querySelector('a, button, input, select, textarea, [tabindex]')).toBeNull();
  });

  it('fades in within 120 ms, and appears at once with reduced motion', () => {
    const { container } = show();
    const line = stay(container);
    expect(has(line, 'transition-duration', '120ms')).toBe(true);
    expect(has(line, 'transition-duration', '0s', /prefers-reduced-motion/)).toBe(true);
    expect(has(line, 'transition-timing-function', 'cubic-bezier\\(0.33, 0, 0.1, 1\\)')).toBe(true);
    expect(has(line, 'opacity', '0')).toBe(true);
  });

  it('keeps one thin line: a long title is cut with an ellipsis, not wrapped', () => {
    const { container } = show({ title: 'x'.repeat(140), number: 'ITR-2026-0004' });
    const text = stay(container).querySelector('[data-stay-title]') as HTMLElement;
    expect(has(text, 'text-overflow', 'ellipsis')).toBe(true);
    expect(has(text, 'white-space', 'nowrap')).toBe(true);
  });

  it('is not drawn when the page does not scroll (the heading is always in view, as in the two-pane desk)', () => {
    const { container } = show();
    scrollHeading(false);
    scrollHeading(false);
    expect(stay(container)).toHaveAttribute('data-stay', 'hidden');
  });

  it('can be turned off', () => {
    const { container } = show({ stay: false });
    expect(stay(container)).toBeNull();
    expect(observers).toHaveLength(0);
  });

  it('hangs from the header itself: it is drawn inside the header, with no top of its own to measure, so there is no gap at any scroll position or with a bar above', () => {
    const { slot } = fakeHeader(52, 128); // a test bar of 76 px above has not scrolled away yet
    const { container } = show({ number: 'ITR-2026-0004' });
    expect(slot).toContainElement(stay(container));
    expect(container.querySelector('[data-stay]')).toBeNull();
    expect(stay(container).style.top).toBe('');
    expect(stay(container).style.position).toBe('');
  });

  it('without a header to hang from, it is drawn at the top of the window', () => {
    const { container } = show();
    expect(container).toContainElement(stay(container));
    expect(has(stay(container), 'top', '0')).toBe(true);
  });

  it('counts the header HEIGHT as covering the top, not where its lower edge is now (a bar above the header changes that)', () => {
    fakeHeader(52, 128);
    show();
    expect(observers[0]?.options?.rootMargin).toBe('-52px 0px 0px 0px');
  });

  it('keeps a focused field clear of the header and the line by scroll padding, and gives it back on leaving', () => {
    fakeHeader(52, 128);
    document.documentElement.style.scrollPaddingTop = '4px';
    const { unmount, container } = show();
    Object.defineProperty(stay(container), 'offsetHeight', { value: 28, configurable: true });
    scrollHeading(true);
    expect(parseFloat(document.documentElement.style.scrollPaddingTop)).toBeGreaterThanOrEqual(52 + 28);
    unmount();
    expect(document.documentElement.style.scrollPaddingTop).toBe('4px');
  });

  describe('when the header changes height later (resize, wrapping, zoom)', () => {
    let height = 52;
    let resize: (() => void) | undefined;
    let disconnected = 0;
    beforeEach(() => {
      height = 52;
      resize = undefined;
      disconnected = 0;
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(cb: () => void) {
            resize = cb;
          }
          observe(): void {}
          unobserve(): void {}
          disconnect(): void {
            disconnected += 1;
          }
        },
      );
    });
    const header = () => {
      const { header: h } = fakeHeader(52);
      h.getBoundingClientRect = () => ({ top: 0, bottom: height, left: 0, right: 100, width: 100, height, x: 0, y: 0, toJSON: () => ({}) });
    };

    it('moves the observer margin and the scroll padding to the new height (the line itself follows the header with no measuring)', () => {
      header();
      const { container } = show();
      Object.defineProperty(stay(container), 'offsetHeight', { value: 28, configurable: true });
      scrollHeading(true);
      height = 81; // the navigation wrapped to a second line
      act(() => resize?.());
      expect(observers.at(-1)?.options?.rootMargin).toBe('-81px 0px 0px 0px');
      expect(parseFloat(document.documentElement.style.scrollPaddingTop)).toBeGreaterThanOrEqual(81 + 28);
    });

    it('keeps exactly one observer on the heading after a change, and stops watching the header when it leaves', () => {
      header();
      const { unmount } = show();
      height = 90;
      act(() => resize?.());
      expect(observers).toHaveLength(1);
      unmount();
      expect(observers).toHaveLength(0);
      expect(disconnected).toBeGreaterThan(0);
    });
  });

  it('draws the page without error where the browser has no IntersectionObserver, and never shows the line', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const { container } = show({ number: 'ITR-2026-0004' });
    expect(stay(container)).toHaveAttribute('data-stay', 'hidden');
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });
});
