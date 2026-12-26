// M1 (D-98, docs/design/MOTION-and-titles.md): the parts that move. jsdom has no Web Animations, so a stand-in records what is asked for
// and lets each animation end; real timing is measured in Chrome. Reduced motion must leave nothing running and nothing held.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useState, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { makeStyles } from '@fluentui/react-components';
import { duration, transition, viewClass } from '../../theme/motion.ts';
import { surface } from '../../theme/semantic.ts';
import { has, rulesFor } from '../../test/cssOf.ts';
import { AppDoneNote } from '../common/AppDoneNote.tsx';
import { AppDomainBars } from '../progress/AppDomainBars.tsx';
import { AppStateMark } from '../progress/AppStateMark.tsx';
import {
  AppFold,
  AppMovingRow,
  AppReadingLine,
  AppRequestLines,
  AppTravelTitle,
  MotionStyles,
  resetTravel,
  travelClass,
  useOwnAction,
  useTravel,
  LOOPING_PARTS_CSS,
  VIEW_TRANSITION_CSS,
} from './index.ts';

interface Run {
  el: Element;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  live: boolean;
  onfinish: (() => void) | null;
  oncancel: (() => void) | null;
}
let runs: Run[] = [];
// An animation on an element that has left the page is gone from the page's list, as in a browser.
const liveRuns = (): Run[] => runs.filter((r) => r.live && r.el.isConnected);

function installWaapi(): void {
  runs = [];
  Element.prototype.animate = function (this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions = {}) {
    const run: Run = {
      el: this,
      keyframes,
      options,
      live: true,
      onfinish: null,
      oncancel: null,
    };
    runs.push(run);
    const api = {
      get onfinish() {
        return run.onfinish;
      },
      set onfinish(f: (() => void) | null) {
        run.onfinish = f;
      },
      get oncancel() {
        return run.oncancel;
      },
      set oncancel(f: (() => void) | null) {
        run.oncancel = f;
      },
      cancel() {
        if (!run.live) return;
        run.live = false;
        run.oncancel?.();
      },
      finish() {
        queueMicrotask(() => api.end());
      },
      persist() {},
      end() {
        run.onfinish?.();
      },
      effect: { target: this },
    };
    // Every animation ends by itself, as a short one would.
    setTimeout(() => api.end(), 0);
    (run as Run & { api: unknown }).api = api;
    return api as unknown as Animation;
  };
  Element.prototype.getAnimations = function (this: Element) {
    return runs.filter((r) => r.live && r.el === this).map((r) => (r as Run & { api: Animation }).api);
  };
  document.getAnimations = () => liveRuns().map((r) => (r as Run & { api: Animation }).api);
}

function reduced(on: boolean): void {
  window.matchMedia = ((q: string) => ({
    matches: on && q.includes('reduce'),
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
    onchange: null,
  })) as typeof window.matchMedia;
}

beforeEach(() => {
  installWaapi();
  reduced(false);
  resetTravel();
});
afterEach(() => {
  // @ts-expect-error removed again so other test files see a bare jsdom
  delete Element.prototype.animate;
  // @ts-expect-error see above
  delete Element.prototype.getAnimations;
  // @ts-expect-error see above
  delete document.getAnimations;
  vi.restoreAllMocks();
});

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });

function Folder({ keep = false, appear = false }: { keep?: boolean; appear?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)}>
        Toggle
      </button>
      <AppFold open={open} keepMounted={keep} appear={appear}>
        <label>
          Note
          <input />
        </label>
      </AppFold>
    </div>
  );
}

describe('AppFold (moments 5, 7, 8)', () => {
  it('opens in 160 ms and closes in 120 ms, on height and opacity only, and holds nothing once it has ended', async () => {
    const user = userEvent.setup();
    render(<Folder />);
    expect(screen.queryByLabelText('Note')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    expect(screen.getByLabelText('Note')).toBeInTheDocument();
    const open = runs.at(-1)!;
    expect(open.options.duration).toBe(duration.fold);
    expect(Object.keys(open.keyframes[0]!).sort()).toEqual(['height', 'opacity', 'overflow']);
    await settle();
    expect(liveRuns()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    expect(runs.at(-1)!.options.duration).toBe(duration.foldClose);
    await settle();
    expect(screen.queryByLabelText('Note')).toBeNull();
    expect(liveRuns()).toHaveLength(0);
  });

  it('is not a movement when it first appears, open or closed', async () => {
    render(<AppFold open>First</AppFold>);
    render(<AppFold open={false}>Second</AppFold>);
    await settle();
    // Fluent draws a first frame with a finished animation that it holds; none is left in the page.
    expect(liveRuns()).toHaveLength(0);
    expect(document.getAnimations()).toHaveLength(0);
  });

  it('keeps a text box mounted, with what was typed, when it is closed and opened again, if asked', async () => {
    const user = userEvent.setup();
    render(<Folder keep />);
    const box = screen.getByLabelText('Note', {
      selector: 'input',
      exact: false,
    });
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    await user.type(box, 'Kept words');
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    await settle();
    expect(box).toBeInTheDocument();
    expect(box.closest('[hidden]')).not.toBeNull();
    expect(box.closest<HTMLElement>('[hidden]')!.style.display).toBe('none');
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    expect(screen.getByLabelText('Note')).toBe(box);
    expect(box).toHaveValue('Kept words');
    expect(box.closest('[hidden]')).toBeNull();
    await settle();
    expect(liveRuns()).toHaveLength(0);
  });

  it('a second press during a movement works and ends in the state last asked for', async () => {
    const user = userEvent.setup();
    render(<Folder keep />);
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    await settle();
    expect(screen.getByLabelText('Note').closest('[hidden]')).toBeNull();
    expect(liveRuns()).toHaveLength(0);
  });

  it('with reduced motion makes no animation at all and still opens and closes at once', async () => {
    reduced(true);
    const user = userEvent.setup();
    render(<Folder keep />);
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    expect(screen.getByLabelText('Note').closest('[hidden]')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    expect(screen.getByLabelText('Note').closest('[hidden]')).not.toBeNull();
    await settle();
    expect(runs).toHaveLength(0);
    expect(document.getAnimations()).toHaveLength(0);
  });

  it('passes axe open and closed', async () => {
    const user = userEvent.setup();
    const { container } = render(<Folder keep />);
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    await settle();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('AppFold when React runs its effects twice (StrictMode)', () => {
  const strict = (ui: ReactElement) => render(<StrictMode>{ui}</StrictMode>);

  // An animation held on the fold keeps it at the height it was measured at, so what grows in it later is cut off. No animation, no fixed height.
  it.each([false, true])('a fold that starts open is held by nothing, so its content can grow (keepMounted: %s)', async (keep) => {
    const ui = (more: boolean) => (
      <StrictMode>
        <AppFold open keepMounted={keep}>
          <p>First</p>
          {more ? <p>More</p> : null}
        </AppFold>
      </StrictMode>
    );
    const { rerender } = render(ui(false));
    expect(runs.length).toBeGreaterThan(1);
    expect(liveRuns()).toHaveLength(0);
    rerender(ui(true));
    await settle();
    expect(screen.getByText('More')).toBeInTheDocument();
    expect(liveRuns()).toHaveLength(0);
  });

  it.each([false, true])('a fold that starts closed opens and closes, and holds nothing (keepMounted: %s)', async (keep) => {
    const user = userEvent.setup();
    strict(<Folder keep={keep} />);
    expect(liveRuns()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    expect(runs.at(-1)!.options.duration).toBe(duration.fold);
    await settle();
    expect(screen.getByLabelText('Note').closest('[hidden]')).toBeNull();
    expect(liveRuns()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    await settle();
    expect(screen.queryByLabelText('Note')?.closest('[hidden]') ?? null).toEqual(keep ? expect.anything() : null);
    expect(liveRuns()).toHaveLength(0);
  });

  it('a fold that opens as it appears still moves, and holds nothing once it has ended', async () => {
    strict(
      <AppFold open appear>
        Note
      </AppFold>,
    );
    expect(liveRuns()).toHaveLength(1);
    await settle();
    expect(liveRuns()).toHaveLength(0);
  });

  it('with reduced motion makes no animation', async () => {
    reduced(true);
    strict(<AppFold open>First</AppFold>);
    await settle();
    expect(runs).toHaveLength(0);
  });
});

describe('AppDoneNote (moment 8)', () => {
  it('opens where the step was in 160 ms, and holds nothing afterwards; with reduced motion it just appears', async () => {
    render(<AppDoneNote text="Sent." />);
    expect(screen.getByRole('status')).toHaveTextContent('Sent.');
    expect(runs.at(-1)!.options.duration).toBe(duration.note);
    await settle();
    expect(liveRuns()).toHaveLength(0);
  });
  it('makes no animation with reduced motion', async () => {
    reduced(true);
    render(<AppDoneNote text="Sent." focus />);
    await settle();
    expect(runs).toHaveLength(0);
    expect(screen.getByText('Sent.').closest('[tabindex]')).toHaveFocus();
  });
});

describe('the drawn mark and the bar that fills (moment 3)', () => {
  it('draws nothing when the page opens, already signed off or not', async () => {
    render(
      <>
        <AppStateMark state="signedOff" />
        <AppDomainBars counts={{ signedOff: 2, working: 0, waiting: 1, again: 0 }} />
      </>,
    );
    await settle();
    expect(runs).toHaveLength(0);
  });

  it('fills the disc in 120 ms and then draws the tick over 80 ms, once, when the state changes on screen', async () => {
    const { rerender } = render(<AppStateMark state="waiting" />);
    rerender(<AppStateMark state="signedOff" />);
    expect(runs).toHaveLength(2);
    const [fill, tick] = runs as [Run, Run];
    expect(fill.options.duration).toBe(duration.fill);
    expect(tick.options.delay).toBe(duration.fill);
    expect(tick.options.duration).toBe(duration.tick);
    expect((fill.options.duration as number) + (tick.options.duration as number)).toBe(200);
    rerender(<AppStateMark state="signedOff" label="Signed off" />);
    expect(runs).toHaveLength(2);
    await settle();
    expect(liveRuns()).toHaveLength(0);
  });

  it('does not draw for a change to another state, or with reduced motion', () => {
    const { rerender } = render(<AppStateMark state="waiting" />);
    rerender(<AppStateMark state="working" />);
    expect(runs).toHaveLength(0);
    reduced(true);
    const second = render(<AppStateMark state="waiting" />);
    second.rerender(<AppStateMark state="signedOff" />);
    expect(runs).toHaveLength(0);
  });

  it('fills only the one part that signed off, from the left, in 120 ms', async () => {
    const { rerender } = render(<AppDomainBars counts={{ signedOff: 1, working: 0, waiting: 2, again: 0 }} />);
    rerender(<AppDomainBars counts={{ signedOff: 2, working: 0, waiting: 1, again: 0 }} />);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.options.duration).toBe(duration.fill);
    expect(runs[0]!.keyframes[0]).toMatchObject({ transform: 'scaleX(0)' });
    // A domain added is not a sign-off.
    rerender(<AppDomainBars counts={{ signedOff: 2, working: 0, waiting: 2, again: 0 }} />);
    expect(runs).toHaveLength(1);
    await settle();
    expect(liveRuns()).toHaveLength(0);
  });
});

describe('the flag mark', () => {
  it('is a filled diamond 8 of the 14 units wide, inside the picture, so it is plain at 14 pixels', () => {
    const { container } = render(<AppStateMark state="waiting" flagged />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('width', '14');
    const d = Array.from(container.querySelectorAll('path'))
      .map((p) => p.getAttribute('d')!)
      .find((x) => /^M10 0/.test(x))!;
    const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    const [x0, y0] = nums as [number, number];
    const half = nums[2]!;
    expect({
      width: half * 2,
      fits: x0 + half <= 14 && y0 >= 0 && y0 + half * 2 <= 14,
    }).toEqual({ width: 8, fits: true });
  });
});

describe('AppReadingLine (moment 10)', () => {
  it('moves for exactly five seconds in all, then rests with nothing held', async () => {
    const { container } = render(<AppReadingLine active />);
    expect(runs).toHaveLength(1);
    const o = runs[0]!.options;
    expect((o.duration as number) * (o.iterations as number)).toBe(duration.readingTotal);
    expect(Number.isFinite(o.iterations)).toBe(true);
    await settle();
    expect(liveRuns()).toHaveLength(0);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });
  it('does nothing when AI is not reading, and nothing with reduced motion', () => {
    render(<AppReadingLine active={false} />);
    reduced(true);
    render(<AppReadingLine active />);
    expect(runs).toHaveLength(0);
  });
  it('stops at once when the reading ends', () => {
    const { rerender } = render(<AppReadingLine active />);
    rerender(<AppReadingLine active={false} />);
    expect(liveRuns()).toHaveLength(0);
  });
});

describe('AppRequestLines (moment 11)', () => {
  const doms = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `d${i}`, label: `Domain ${i + 1}`, state: 'waiting' as const }));

  const curves = () => runs.filter((r) => 'curve' in (r.el as unknown as SVGElement).dataset);

  it.each([1, 3, 12])('%s domains: one curve each, all drawn within 480 ms, and the same names as a plain list', async (n) => {
    render(<AppRequestLines request="ITR-2026-0004 Medication robot" domains={doms(n)} animate />);
    const list = screen.getByRole('list', { name: 'IT domains' });
    expect(list.querySelectorAll('li')).toHaveLength(n);
    for (let i = 1; i <= n; i += 1) expect(screen.getByText(`Domain ${i}`)).toBeInTheDocument();
    await settle();
    expect(curves()).toHaveLength(n);
    expect(runs).toHaveLength(n);
    expect(Math.max(...runs.map((r) => (r.options.delay ?? 0) + (r.options.duration as number)))).toBe(duration.lines);
    expect(Math.min(...runs.map((r) => r.options.delay ?? 0))).toBe(0);
    for (const r of runs) expect(r.options.fill).toBe('backwards');
    expect(liveRuns()).toHaveLength(0);
  });

  it('draws once: a later draw of the same page does not draw again', () => {
    const { rerender } = render(<AppRequestLines request="Request" domains={doms(2)} animate />);
    const first = runs.length;
    rerender(<AppRequestLines request="Request" domains={doms(2)} animate />);
    expect(runs).toHaveLength(first);
    expect(first).toBe(2);
  });

  it('draws nothing with reduced motion, or where the lines are not shown (a narrow screen), and keeps the list', () => {
    reduced(true);
    const a = render(<AppRequestLines request="Request" domains={doms(3)} animate />);
    expect(runs).toHaveLength(0);
    a.unmount();
    reduced(false);
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
      const s = real(el, pseudo);
      return (el as HTMLElement).hasAttribute('data-gutter') ? ({ ...s, display: 'none' } as CSSStyleDeclaration) : s;
    });
    render(<AppRequestLines request="Request" domains={doms(3)} animate />);
    expect(runs).toHaveLength(0);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('a domain that arrives later opens as a line (moment 5) and is not drawn again with the others', async () => {
    const { rerender } = render(<AppRequestLines request="Request" domains={doms(2)} animate />);
    await settle();
    const before = runs.length;
    rerender(<AppRequestLines request="Request" domains={doms(3)} animate />);
    expect(screen.getByText('Domain 3')).toBeInTheDocument();
    const added = runs.slice(before);
    expect(added).toHaveLength(1);
    expect(added[0]!.options.duration).toBe(duration.line);
    expect(Object.keys(added[0]!.keyframes[0]!)).toEqual(['height', 'opacity', 'overflow']);
    await settle();
    expect(liveRuns()).toHaveLength(0);
  });

  it('a domain that arrives later makes no animation with reduced motion', () => {
    reduced(true);
    const { rerender } = render(<AppRequestLines request="Request" domains={doms(2)} />);
    rerender(<AppRequestLines request="Request" domains={doms(3)} />);
    expect(runs).toHaveLength(0);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('on a narrow screen the request starts at the left edge, like the list under it (not centred)', () => {
    render(<AppRequestLines request="Request" domains={doms(2)} />);
    const request = screen.getByText('Request');
    expect(has(request, 'align-self', 'center', /^$/)).toBe(true);
    expect(has(request, 'align-self', 'flex-start', /max-width:\s*719px/)).toBe(true);
  });

  it('hides the drawing from screen readers: the names are the only content of the list', () => {
    const { container } = render(<AppRequestLines request="Request" domains={doms(3)} />);
    expect(container.querySelector('[data-gutter]')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelectorAll('[data-gutter] [data-curve]')).toHaveLength(3);
    expect(screen.getByRole('list', { name: 'IT domains' })).toHaveTextContent('Domain 1Domain 2Domain 3');
  });

  it('passes axe', async () => {
    const { container } = render(<AppRequestLines request="ITR-2026-0004 Medication robot" domains={doms(4)} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('the moving row (moment 2)', () => {
  // jsdom has no layout: each row's place is read from this table, and a step changes the table and the groups together.
  const place: Record<string, { left: number; top: number }> = {};
  let spy: ReturnType<typeof vi.spyOn>;
  const setPlaces = (ids: string[][]) => ids.forEach((group, g) => group.forEach((id, i) => (place[id] = { left: g * 400, top: i * 40 })));

  function Board() {
    const [groups, setGroups] = useState<string[][]>([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    const [ticks, setTicks] = useState(0);
    const own = useOwnAction();
    const next = (id: string) => {
      const g = groups.map((x) => x.filter((y) => y !== id));
      const to = groups[0]!.includes(id) ? 1 : 0;
      g[to] = [...g[to]!, id];
      setPlaces(g);
      setGroups(g);
    };
    return (
      <div>
        <button type="button" onClick={() => setTicks((t) => t + 1)}>
          Data {ticks}
        </button>
        {groups.map((g, i) => (
          <section key={i} aria-label={`Group ${i}`}>
            {g.map((id) => (
              <AppMovingRow key={id} id={id}>
                <div data-id={id}>
                  <button type="button" onClick={() => own(() => next(id))}>
                    Move {id}
                  </button>
                </div>
              </AppMovingRow>
            ))}
          </section>
        ))}
      </div>
    );
  }
  beforeEach(() => {
    setPlaces([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const p = place[this.dataset.id ?? ''] ?? { left: 0, top: 0 };
      return { left: p.left, top: p.top, x: p.left, y: p.top, right: p.left + 100, bottom: p.top + 30, width: 100, height: 30, toJSON: () => ({}) } as DOMRect;
    });
  });
  afterEach(() => spy.mockRestore());

  it('slides the moved row to its new group and the rows below close up: 240 ms, transform only, nothing else moves', async () => {
    const user = userEvent.setup();
    render(<Board />);
    await user.click(screen.getByRole('button', { name: 'Move a' }));
    // a goes from group 0 (left 0, top 0) to the end of group 1 (left 400, top 80); b closes up from top 40 to top 0.
    const slid = runs.map((r) => ({
      id: (r.el as HTMLElement).dataset.id,
      from: (r.keyframes[0] as { transform: string }).transform,
      to: (r.keyframes[1] as { transform: string }).transform,
      ms: r.options.duration,
      keys: Object.keys(r.keyframes[0]!),
    }));
    expect(slid.sort((x, y) => String(x.id).localeCompare(String(y.id)))).toEqual([
      { id: 'a', from: 'translate(-400px, -80px)', to: 'none', ms: duration.row, keys: ['transform'] },
      { id: 'b', from: 'translate(0px, 40px)', to: 'none', ms: duration.row, keys: ['transform'] },
    ]);
    await settle();
    expect(liveRuns()).toHaveLength(0);
    expect(screen.getByRole('region', { name: 'Group 1' })).toHaveTextContent('Move a');
  });

  it('keeps a button inside a moving row working at every moment: it is the same element, in the page, with no capture over it', async () => {
    const user = userEvent.setup();
    render(<Board />);
    await user.click(screen.getByRole('button', { name: 'Move a' }));
    const button = screen.getByRole('button', { name: 'Move c' });
    // Press the button of a row while the first move is still running: it is not held back.
    await user.click(button);
    expect(screen.getByRole('region', { name: 'Group 0' })).toHaveTextContent('Move c');
    await settle();
    expect(liveRuns()).toHaveLength(0);
  });

  it('a second press mid-move starts from where each row is seen, and the state is the last one asked for', async () => {
    const user = userEvent.setup();
    render(<Board />);
    await user.click(screen.getByRole('button', { name: 'Move a' }));
    const first = runs.length;
    expect(first).toBe(2);
    await user.click(screen.getByRole('button', { name: 'Move a' }));
    expect(runs.length).toBeGreaterThan(first);
    expect(screen.getByRole('region', { name: 'Group 0' })).toHaveTextContent('Move a');
    await settle();
    expect(liveRuns()).toHaveLength(0);
  });

  it('while it moves, and only then, a row has the page background and lies above the others; nothing remains afterwards', async () => {
    render(<Board />);
    const el = () => document.querySelector<HTMLElement>('[data-id="a"]')!;
    fireEvent.click(screen.getByRole('button', { name: 'Move a' })); // synchronous: the flight has not ended yet
    expect(el().style.backgroundColor).not.toBe('');
    expect(el().style.zIndex).not.toBe('');
    expect(el().style.position).toBe('relative');
    await settle();
    expect(el().style.backgroundColor).toBe('');
    expect(el().style.zIndex).toBe('');
    expect(el().style.position).toBe('');
  });

  it('data that arrives moves nothing', async () => {
    const user = userEvent.setup();
    render(<Board />);
    await user.click(screen.getByRole('button', { name: /Data/ }));
    expect(runs).toHaveLength(0);
  });

  it('with reduced motion makes no animation and the row is simply in its new place', async () => {
    reduced(true);
    const user = userEvent.setup();
    render(<Board />);
    await user.click(screen.getByRole('button', { name: 'Move a' }));
    expect(runs).toHaveLength(0);
    expect(screen.getByRole('region', { name: 'Group 1' })).toHaveTextContent('Move a');
  });
});

describe('the travelling title (moment 1)', () => {
  function Opener({ onGo }: { onGo: () => void }) {
    const travel = useTravel();
    return (
      <>
        <AppTravelTitle id="r1">
          <a
            href="#r1"
            onClick={(e) => {
              e.preventDefault();
              travel('r1', onGo);
            }}
          >
            A title
          </a>
        </AppTravelTitle>
      </>
    );
  }

  it('draws its children as they are, and runs the action at once when the browser has no view transitions', async () => {
    const go = vi.fn();
    const user = userEvent.setup();
    render(<Opener onGo={go} />);
    expect(screen.getByRole('link', { name: 'A title' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'A title' }));
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('with view transitions, names the row first and then runs the action as a transition (never the other way round)', async () => {
    (document as unknown as { startViewTransition: () => void }).startViewTransition = () => undefined;
    const order: string[] = [];
    const user = userEvent.setup();
    render(<Opener onGo={() => order.push(`run:${document.querySelector('a')?.textContent}`)} />);
    await user.click(screen.getByRole('link', { name: 'A title' }));
    await waitFor(() => expect(order).toEqual(['run:A title']));
    delete (document as unknown as { startViewTransition?: () => void }).startViewTransition;
  });

  it('with reduced motion nothing is made a transition: the action runs inside the press', async () => {
    reduced(true);
    (document as unknown as { startViewTransition: () => void }).startViewTransition = () => undefined;
    const go = vi.fn();
    render(<Opener onGo={go} />);
    screen.getByRole('link', { name: 'A title' }).click();
    expect(go).toHaveBeenCalledTimes(1);
    delete (document as unknown as { startViewTransition?: () => void }).startViewTransition;
  });

  it('a title has no background of its own at rest: its colour exists only on the picture that travels, one class per ground', () => {
    render(
      <>
        <AppTravelTitle id="a">
          <a href="#a">Page title</a>
        </AppTravelTitle>
        <AppTravelTitle id="b" ground="card">
          <a href="#b">Card title</a>
        </AppTravelTitle>
      </>,
    );
    for (const name of ['Page title', 'Card title']) {
      expect(rulesFor(screen.getByText(name)).filter((r) => /background/.test(r.css))).toHaveLength(0);
    }
    const group = (c: string) => VIEW_TRANSITION_CSS.match(new RegExp(`::view-transition-group\\(\\*\\.${c}\\)\\s*\\{([^}]*)\\}`))?.[1] ?? '';
    expect(group(viewClass.page)).toContain(`background-color: ${surface.page}`);
    expect(group(viewClass.card)).toContain(`background-color: ${surface.card}`);
  });

  it('travelClass: a heading is named only while its request is the one last opened, like a row; never with reduced motion', () => {
    expect(travelClass({ id: 'r1', last: 'r1', ground: 'page', reduced: false })).toBe(`${viewClass.travel} ${viewClass.page}`);
    expect(travelClass({ id: 'r1', last: 'r1', ground: 'card', reduced: false })).toBe(`${viewClass.travel} ${viewClass.card}`);
    // a page opened from an address, or the browser's back button after a step: nothing was opened, so nothing is named
    expect(travelClass({ id: 'r1', last: null, ground: 'page', reduced: false })).toBe('none');
    expect(travelClass({ id: 'r1', last: 'r2', ground: 'page', reduced: false })).toBe('none');
    expect(travelClass({ id: 'r1', last: 'r2', ground: 'page', reduced: false })).toBe('none');
    expect(travelClass({ id: 'r1', last: 'r1', ground: 'page', reduced: true })).toBe('none');
  });

  it('MotionStyles: the page does not cross-fade, clicks pass through, only the title has a time, and reduced motion switches all off', () => {
    render(<MotionStyles />);
    const text = VIEW_TRANSITION_CSS;
    expect(text).toMatch(/::view-transition-old\(root\)\s*\{[^}]*animation:\s*none/);
    expect(text).toMatch(/::view-transition-new\(root\)\s*\{[^}]*animation:\s*none/);
    expect(text).toMatch(/::view-transition-group\(root\)\s*\{[^}]*animation:\s*none/);
    expect(text).toMatch(/::view-transition\s*\{[^}]*pointer-events:\s*none/);
    expect(text).toContain(`animation-duration: ${duration.travel}ms`);
    expect(text).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*animation:\s*none !important/);
  });
});

describe('looping Fluent parts with reduced motion', () => {
  it('stands the spinner, its two arcs, a skeleton and an indeterminate bar still, once for the whole app, and leaves the label alone', () => {
    const css = LOOPING_PARTS_CSS;
    const inReduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(css.startsWith('@media (prefers-reduced-motion: reduce)')).toBe(true);
    for (const part of ['.fui-Spinner__spinner', '.fui-Spinner__spinnerTail', '.fui-ProgressBar__bar', '.fui-SkeletonItem']) expect(inReduced).toContain(part);
    for (const pseudo of ['.fui-Spinner__spinnerTail::before', '.fui-Spinner__spinnerTail::after', '.fui-SkeletonItem::after'])
      expect(inReduced).toContain(pseudo);
    expect(inReduced).toMatch(/animation:\s*none !important/);
    expect(inReduced).not.toContain('__label');
  });
});

describe('theme/motion transition(): a colour or opacity moment as a Griffel style (6, 9, 12)', () => {
  const useStyles = makeStyles({ edge: { ...transition('keep', ['borderTopColor']) } });
  function Edge() {
    return <div data-testid="edge" className={useStyles().edge} />;
  }
  it('is 180 ms on the edge colour, and none at all with reduced motion', () => {
    render(<Edge />);
    const el = screen.getByTestId('edge');
    expect(has(el, 'transition-duration', '180ms')).toBe(true);
    expect(has(el, 'transition-property', 'border-top-color')).toBe(true);
    expect(has(el, 'transition-duration', '0s', /prefers-reduced-motion:\s*reduce/)).toBe(true);
    expect(has(el, 'transition-property', 'none', /prefers-reduced-motion:\s*reduce/)).toBe(true);
  });
});
