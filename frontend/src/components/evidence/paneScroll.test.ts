import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLEAR_MARGIN, isInClearView, MOVE_MS, prefersReducedMotion, scrollPaneTo, scrollParent } from './paneScroll.ts';

function rect(top: number, height: number): DOMRect {
  return { top, height, bottom: top + height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) };
}

function setup(paneTop: number, paneHeight: number, targetTop: number, targetHeight: number, scrollTop = 0) {
  const pane = document.createElement('div');
  const target = document.createElement('div');
  pane.appendChild(target);
  document.body.appendChild(pane);
  Object.defineProperty(pane, 'clientHeight', { value: paneHeight, configurable: true });
  Object.defineProperty(pane, 'scrollHeight', { value: 5000, configurable: true });
  pane.scrollTop = scrollTop;
  pane.getBoundingClientRect = () => rect(paneTop, paneHeight);
  // The target moves with the pane's scroll, as in a browser.
  target.getBoundingClientRect = () => rect(targetTop - pane.scrollTop, targetHeight);
  return { pane, target };
}

const reduce = (on: boolean) =>
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: on && q.includes('prefers-reduced-motion'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('paneScroll', () => {
  it('moves in 180 ms', () => {
    expect(MOVE_MS).toBe(180);
  });

  it('reads the reduced-motion setting, and is false where matchMedia does not exist', () => {
    reduce(true);
    expect(prefersReducedMotion()).toBe(true);
    reduce(false);
    expect(prefersReducedMotion()).toBe(false);
    vi.stubGlobal('matchMedia', undefined);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('knows whether the target is wholly inside the pane', () => {
    const inView = setup(100, 400, 200, 50);
    expect(isInClearView(inView.pane, inView.target)).toBe(true);
    const below = setup(100, 400, 600, 50);
    expect(isInClearView(below.pane, below.target)).toBe(false);
    const cut = setup(100, 400, 480, 50);
    expect(isInClearView(cut.pane, cut.target)).toBe(false);
  });

  it('does nothing when the words are already in clear view', () => {
    reduce(false);
    const { pane, target } = setup(100, 400, 200, 50, 10);
    scrollPaneTo(pane, target);
    expect(pane.scrollTop).toBe(10);
  });

  it('jumps at once with reduced motion, and puts the target inside the pane', () => {
    reduce(true);
    const { pane, target } = setup(100, 400, 1000, 50);
    scrollPaneTo(pane, target);
    expect(pane.scrollTop).toBeGreaterThan(0);
    expect(isInClearView(pane, target)).toBe(true);
  });

  it('animates with a timed function otherwise, ends on the same place, and can be cancelled', () => {
    reduce(false);
    vi.useFakeTimers();
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const { pane, target } = setup(100, 400, 1000, 50);
    scrollPaneTo(pane, target);
    expect(pane.scrollTop).toBe(0);
    now = MOVE_MS / 2;
    frames.shift()?.(now);
    const mid = pane.scrollTop;
    expect(mid).toBeGreaterThan(0);
    now = MOVE_MS + 5;
    frames.shift()?.(now);
    expect(pane.scrollTop).toBeGreaterThan(mid);
    expect(isInClearView(pane, target)).toBe(true);
    const done = pane.scrollTop;
    expect(frames).toHaveLength(0);

    const second = setup(100, 400, 3000, 50);
    const cancel = scrollPaneTo(second.pane, second.target);
    cancel();
    now = 0;
    frames.shift()?.(MOVE_MS / 2);
    expect(second.pane.scrollTop).toBe(0);
    expect(done).toBeGreaterThan(0);
    vi.useRealTimers();
  });

  it('counts a target touching the pane edge as not in clear view, when asked for a margin', () => {
    const edge = setup(100, 400, 400, 50, 300);
    expect(isInClearView(edge.pane, edge.target)).toBe(true);
    expect(isInClearView(edge.pane, edge.target, CLEAR_MARGIN)).toBe(false);
    reduce(true);
    scrollPaneTo(edge.pane, edge.target);
    expect(isInClearView(edge.pane, edge.target, CLEAR_MARGIN)).toBe(true);
  });

  it('moves to a small target far down a tall answer, which the answer itself would not tell', () => {
    reduce(true);
    // The pane shows 400; the answer is 3000 tall; the words are 2000 down inside it.
    const { pane, target } = setup(100, 400, 2100, 20);
    scrollPaneTo(pane, target);
    expect(isInClearView(pane, target, CLEAR_MARGIN)).toBe(true);
    expect(pane.scrollTop).toBeGreaterThan(1800);
  });

  it('finds the nearest ancestor that scrolls on its own, and never the page', () => {
    const outer = document.createElement('div');
    outer.style.overflowY = 'scroll';
    const inner = document.createElement('div');
    inner.style.overflowY = 'auto';
    const leaf = document.createElement('span');
    inner.appendChild(leaf);
    outer.appendChild(inner);
    document.body.appendChild(outer);
    expect(scrollParent(leaf)).toBe(inner);
    expect(scrollParent(inner)).toBe(outer);
    expect(scrollParent(outer)).toBeNull();
  });

  it('never moves the window', () => {
    reduce(true);
    const spy = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const { pane, target } = setup(100, 400, 1000, 50);
    scrollPaneTo(pane, target);
    expect(spy).not.toHaveBeenCalled();
  });
});
