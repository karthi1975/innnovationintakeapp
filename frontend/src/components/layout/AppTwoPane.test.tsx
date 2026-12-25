import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { has, rulesFor } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppTwoPane } from './AppTwoPane.tsx';

const TWO = /min-width: 1024px.*min-height: 600px/;

const ui = (
  <AppTwoPane
    startHeading="Your idea"
    startBody={<p>idea text</p>}
    endHeading="Your answers"
    endHeader={<div>counts</div>}
    endBody={<p>list</p>}
    endFooter={<button type="button">Check and send</button>}
  />
);

const stubMatch = (matches: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  }));

afterEach(() => vi.unstubAllGlobals());

describe('AppTwoPane', () => {
  it('has two regions named by their h2', () => {
    renderWithProviders(ui);
    expect(screen.getByRole('region', { name: 'Your idea' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Your answers' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Your idea' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Your answers' })).toBeInTheDocument();
  });

  it('sheet: a shown end heading is padded in from the sheet edge like the body; a hidden one is not touched', () => {
    const { container, rerender } = renderWithProviders(<AppTwoPane sheet startHeading="A" startBody={<p>a</p>} endHeading="The decision" endBody={<p>b</p>} endFooter={<b>f</b>} />);
    const head = screen.getByRole('heading', { name: 'The decision' });
    expect(has(head, 'padding-left', '.+')).toBe(true);
    expect(has(head, 'padding-top', '.+')).toBe(true);
    rerender(<AppTwoPane sheet startHeading="A" startBody={<p>a</p>} endHeading="The decision" endHeadingUnseen endBody={<p>b</p>} endFooter={<b>f</b>} />);
    expect(has(screen.getByRole('heading', { name: 'The decision' }), 'padding-left', '.+')).toBe(false);
    expect(container).toBeTruthy();
  });

  it('under twoPane: 2fr/3fr columns, fills its parent, panes scroll on their own', () => {
    const { container } = renderWithProviders(ui);
    const root = container.firstElementChild!.firstElementChild as HTMLElement;
    expect(has(root, 'grid-template-columns', 'minmax\\(0px?, 2fr\\) minmax\\(0px?, 3fr\\)', TWO)).toBe(true);
    // the one row is exactly the grid's height, so the panes (min-height 0) scroll inside it
    expect(has(root, 'grid-template-rows', 'minmax\\(0px?, 1fr\\)', TWO)).toBe(true);
    expect(has(root, 'flex', '1 1 auto', TWO)).toBe(true);
    expect(has(root, 'min-height', '0(px)?', TWO)).toBe(true);
    const bodyOf = (name: string) => screen.getByRole('region', { name }).querySelector('[data-pane-body]') as HTMLElement;
    for (const name of ['Your idea', 'Your answers']) {
      const body = bodyOf(name);
      expect(has(body, 'overflow-y', 'auto', TWO)).toBe(true);
      expect(has(body, 'overscroll-behavior-y', 'contain', TWO)).toBe(true);
      expect(has(body, 'scroll-padding-top', '.+', TWO)).toBe(true);
      // no overflow rule outside the query
      expect(rulesFor(body).some((r) => !TWO.test(r.media) && /overflow/.test(r.css))).toBe(false);
    }
  });

  it('keeps the end header and footer outside the scrolling body', () => {
    renderWithProviders(ui);
    const body = screen.getByRole('region', { name: 'Your answers' }).querySelector('[data-pane-body]') as HTMLElement;
    expect(body).toContainElement(screen.getByText('list'));
    expect(body).not.toContainElement(screen.getByText('counts'));
    expect(body).not.toContainElement(screen.getByRole('button', { name: 'Check and send' }));
  });

  it('two-pane mode: the end body is a focusable, named group with a focus outline', () => {
    stubMatch(true);
    renderWithProviders(ui);
    const group = screen.getByRole('group', { name: 'Your answers' });
    expect(group).toHaveAttribute('tabindex', '0');
    expect(group).toContainElement(screen.getByText('list'));
    expect(has(group, 'outline-style', 'solid') || has(group, 'outline', '.+')).toBe(true);
    expect(screen.getByRole('region', { name: 'Your idea' }).querySelector('[tabindex]')).toBeNull();
  });

  it('no grid-row rule outside the two-pane query (one column grows with its content)', () => {
    const { container } = renderWithProviders(ui);
    const root = container.firstElementChild!.firstElementChild as HTMLElement;
    expect(rulesFor(root).some((r) => !TWO.test(r.media) && /grid-template-rows/.test(r.css))).toBe(false);
  });

  describe('the idea pane scrolls by keyboard only when it is taller than the pane', () => {
    type Callback = () => void;
    const observers: Callback[] = [];
    const fakeObserver = class {
      constructor(cb: Callback) {
        observers.push(cb);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    const setSizes = (scrollHeight: number, clientHeight: number) => {
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => scrollHeight });
      Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => clientHeight });
    };
    afterEach(() => {
      delete (HTMLElement.prototype as unknown as Record<string, unknown>)['scrollHeight'];
      delete (HTMLElement.prototype as unknown as Record<string, unknown>)['clientHeight'];
      observers.length = 0;
    });

    it('is a focusable, named group with a focus outline when its content overflows', async () => {
      stubMatch(true);
      vi.stubGlobal('ResizeObserver', fakeObserver);
      setSizes(900, 400);
      const { container } = renderWithProviders(ui);
      const group = screen.getByRole('group', { name: 'Your idea' });
      expect(group).toHaveAttribute('tabindex', '0');
      expect(group).toContainElement(screen.getByText('idea text'));
      expect(has(group, 'outline-style', 'solid')).toBe(true);
      expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
    });

    it('is no tab stop when everything fits, and becomes one when the content grows', () => {
      stubMatch(true);
      vi.stubGlobal('ResizeObserver', fakeObserver);
      setSizes(300, 400);
      renderWithProviders(ui);
      expect(screen.queryByRole('group', { name: 'Your idea' })).toBeNull();
      act(() => {
        setSizes(900, 400);
        observers.forEach((cb) => cb());
      });
      expect(screen.getByRole('group', { name: 'Your idea' })).toHaveAttribute('tabindex', '0');
    });

    it('is never a tab stop in one column, even when the content is tall', () => {
      stubMatch(false);
      vi.stubGlobal('ResizeObserver', fakeObserver);
      setSizes(900, 400);
      const { container } = renderWithProviders(ui);
      expect(container.querySelector('[tabindex]')).toBeNull();
    });
  });

  it('one-column mode: nothing is a tab stop', () => {
    stubMatch(false);
    const { container } = renderWithProviders(ui);
    expect(container.querySelector('[tabindex]')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Your answers' })).toBeNull();
  });

  it('passes axe in both modes', async () => {
    for (const m of [true, false]) {
      stubMatch(m);
      const { container, unmount } = renderWithProviders(ui);
      expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
      unmount();
    }
  });
});
