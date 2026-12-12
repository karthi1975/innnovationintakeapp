import { act, render } from '@testing-library/react';
import { createRef, type RefObject } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useOverflows } from './useOverflows.ts';

let callbacks: Array<() => void> = [];
const disconnect = vi.fn();
const observe = vi.fn();
class FakeObserver {
  constructor(cb: () => void) {
    callbacks.push(cb);
  }
  observe = observe;
  disconnect = disconnect;
  unobserve = vi.fn();
}

const sizes = { scroll: 100, client: 200 };
function Probe({ box, watch, active, onValue }: { box: RefObject<HTMLDivElement | null>; watch: RefObject<HTMLDivElement | null>; active: boolean; onValue: (v: boolean) => void }) {
  const v = useOverflows(box, [watch], active);
  onValue(v);
  return (
    <div ref={box}>
      <div ref={watch} />
    </div>
  );
}

function mount(active = true) {
  const box = createRef<HTMLDivElement>();
  const watch = createRef<HTMLDivElement>();
  let last = false;
  const ui = (a: boolean) => <Probe box={box} watch={watch} active={a} onValue={(v) => (last = v)} />;
  // jsdom has no layout: report the sizes this test sets.
  const r = render(ui(active));
  return { r, ui, box, watch, value: () => last };
}

function stubLayout() {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => sizes.scroll);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => sizes.client);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  callbacks = [];
  disconnect.mockClear();
  observe.mockClear();
});

describe('useOverflows', () => {
  it('is true when the content is taller than the element', () => {
    vi.stubGlobal('ResizeObserver', FakeObserver);
    stubLayout();
    sizes.scroll = 500;
    sizes.client = 200;
    expect(mount().value()).toBe(true);
  });

  it('is false when the content fits', () => {
    vi.stubGlobal('ResizeObserver', FakeObserver);
    stubLayout();
    sizes.scroll = 100;
    sizes.client = 200;
    expect(mount().value()).toBe(false);
  });

  it('updates when the observer reports a resize, and observes the element and the watched wrapper', () => {
    vi.stubGlobal('ResizeObserver', FakeObserver);
    stubLayout();
    sizes.scroll = 100;
    sizes.client = 200;
    const m = mount();
    expect(observe).toHaveBeenCalledTimes(2);
    expect(m.value()).toBe(false);
    sizes.scroll = 900;
    act(() => callbacks.forEach((cb) => cb()));
    expect(m.value()).toBe(true);
    sizes.scroll = 150;
    act(() => callbacks.forEach((cb) => cb()));
    expect(m.value()).toBe(false);
  });

  it('disconnects its observer on unmount and when it becomes inactive', () => {
    vi.stubGlobal('ResizeObserver', FakeObserver);
    stubLayout();
    sizes.scroll = 500;
    sizes.client = 200;
    const m = mount();
    m.r.rerender(m.ui(false));
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(m.value()).toBe(false);
    m.r.rerender(m.ui(true));
    m.r.unmount();
    expect(disconnect).toHaveBeenCalledTimes(2);
  });

  it('is false where ResizeObserver does not exist', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    stubLayout();
    sizes.scroll = 500;
    expect(mount().value()).toBe(false);
  });
});
