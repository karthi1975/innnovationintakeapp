import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { labelsFit, measureLabelsInDom, useLabelsFit, type MeasureLabels } from './useLabelsFit.ts';

const m = (width: number, longestWord = width) => ({ width, longestWord });

describe('labelsFit: whole labels, whole words, at most two lines', () => {
  it('fits when every label fits its share on one line', () => {
    expect(labelsFit([m(60), m(70)], 200)).toBe(true);
  });
  it('lets whole words wrap onto a second line', () => {
    // share 100; a 130 wide label of words up to 60 wraps onto two lines
    expect(labelsFit([m(130, 60)], 100)).toBe(true);
  });
  it('does not fit when a word is wider than its share (it would be broken)', () => {
    expect(labelsFit([m(150, 101)], 100)).toBe(false);
  });
  it('does not fit when the label needs more than two lines', () => {
    expect(labelsFit([m(190, 60)], 100)).toBe(false);
  });
  it('takes each item padding off its share', () => {
    expect(labelsFit([m(90)], 100, { slotExtra: 20 })).toBe(false);
    expect(labelsFit([m(80)], 100, { slotExtra: 20 })).toBe(true);
  });
  it('does not fit in no width, and an empty row fits', () => {
    expect(labelsFit([m(10)], 0)).toBe(false);
    expect(labelsFit([], 0)).toBe(true);
  });
  it('is judged by the most demanding label', () => {
    expect(labelsFit([m(10), m(10), m(10), m(10), m(10), m(300, 50)], 600)).toBe(false);
  });
});

function Probe({ labels, measure, onValue }: { labels: readonly string[]; measure?: MeasureLabels; onValue: (v: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  onValue(useLabelsFit(ref, labels, measure));
  return <div ref={ref} />;
}

afterEach(() => vi.unstubAllGlobals());

describe('useLabelsFit', () => {
  it('uses the measure it is given', () => {
    let last: boolean | undefined;
    const measure: MeasureLabels = () => ({ metrics: [m(500, 40)], available: 100, slotExtra: 0 });
    render(<Probe labels={['a long label']} measure={measure} onValue={(v) => (last = v)} />);
    expect(last).toBe(false);
  });

  it('says it fits where nothing can be measured (a test DOM has no layout)', () => {
    let last: boolean | undefined;
    render(<Probe labels={['Description']} onValue={(v) => (last = v)} />);
    expect(last).toBe(true);
    expect(measureLabelsInDom(document.createElement('div'), ['x'])).toBeNull();
  });

  it('decides again when the row changes size', () => {
    let resize: () => void = () => {};
    class FakeObserver {
      constructor(cb: () => void) {
        resize = cb;
      }
      observe = vi.fn();
      disconnect = vi.fn();
    }
    vi.stubGlobal('ResizeObserver', FakeObserver);
    let available = 1000;
    const measure: MeasureLabels = () => ({ metrics: [m(150, 60), m(150, 60)], available, slotExtra: 0 });
    let last: boolean | undefined;
    render(<Probe labels={['a', 'b']} measure={measure} onValue={(v) => (last = v)} />);
    expect(last).toBe(true);
    available = 100;
    act(() => resize());
    // re-render happens through state
    expect(last).toBe(false);
  });

  it('measures real text in the page: the whole label and its longest word, and leaves nothing behind', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return (this.textContent ?? '').length * 10;
    });
    const result = measureLabelsInDom(el, ['Sponsor', 'Who maintains it']);
    expect(result?.available).toBe(400);
    expect(result?.metrics).toEqual([
      { width: 70, longestWord: 70 },
      { width: 160, longestWord: 90 },
    ]);
    expect(el.childNodes).toHaveLength(0);
    vi.restoreAllMocks();
    el.remove();
  });
});
