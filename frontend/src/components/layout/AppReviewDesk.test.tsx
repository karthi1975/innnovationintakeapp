/**
 * AppReviewDesk (ARCH-evidence-desk T11): the frame of the domain review page. Two panes from 1024 x 660, one column below that,
 * in CSS and in tab stops alike. The typing never remounts: the boxes in the work pane and the sign-off area are the same DOM
 * elements, with their text and cursor, on both sides of the breakpoint. jsdom cannot lay anything out, so the real heights and the
 * scrolling are proved in Chrome by `e2e/reviewDesk.spec.ts`.
 */
import { FluentProvider } from '@fluentui/react-components';
import type { DoorRequirementView } from '@intake/shared/api/doors';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { has, rulesFor } from '../../test/cssOf.ts';
import { requirementView } from '../../test/fakeDoorsApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';
import { BREAKPOINT, media, mediaQuery } from '../../theme/density.ts';
import { AppDisclosure } from '../common/AppDisclosure.tsx';
import { AppDoorChecklist } from '../doors/AppDoorChecklist.tsx';
import { AppPanel } from '../reviewer/AppPanel.tsx';
import { AppReviewDesk } from './AppReviewDesk.tsx';
import { AppTwoPane } from './AppTwoPane.tsx';

const DESK = /min-width: 1024px.*min-height: 660px/;
const TWO = /min-width: 1024px.*min-height: 600px/;
const Providers = ({ children }: { children: ReactNode }) => (
  <FluentProvider theme={utahHealthTheme}>
    <MemoryRouter>{children}</MemoryRouter>
  </FluentProvider>
);
const noContrast = { rules: { 'color-contrast': { enabled: false } } };

/** A window whose size can change: `matchMedia` answers min-width and min-height queries from it, and tells the listeners. */
function window_(initialW: number, initialH: number) {
  let w = initialW;
  let h = initialH;
  const lists: Array<{ query: string; listeners: Set<() => void>; list: { matches: boolean } }> = [];
  const test = (q: string): boolean => {
    const minW = /min-width:\s*(\d+)px/.exec(q);
    const minH = /min-height:\s*(\d+)px/.exec(q);
    const maxW = /max-width:\s*(\d+)px/.exec(q);
    return (!minW || w >= Number(minW[1])) && (!minH || h >= Number(minH[1])) && (!maxW || w <= Number(maxW[1]));
  };
  vi.stubGlobal('matchMedia', (query: string) => {
    const listeners = new Set<() => void>();
    const list = {
      get matches() {
        return test(query);
      },
      media: query,
      addEventListener: (_: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
      onchange: null,
    };
    lists.push({ query, listeners, list });
    return list;
  });
  return {
    resize(nw: number, nh: number) {
      w = nw;
      h = nh;
      act(() => lists.forEach((l) => l.listeners.forEach((cb) => cb())));
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

const desk = (extra: { work?: ReactNode; signOff?: ReactNode } = {}) => (
  <AppReviewDesk
    requestHeading="The request"
    requestBody={<p>request text</p>}
    workHeading="Security review"
    workBody={extra.work ?? <textarea aria-label="Answer" />}
    signOff={extra.signOff ?? <textarea aria-label="Note" />}
  />
);

describe('the breakpoint: 1024 x 660, not 600', () => {
  it('density has a desk pair: 1024 wide and 660 tall, and the request form keeps 600', () => {
    expect(BREAKPOINT.deskHeight).toBe(660);
    expect(media.desk).toBe('@media (min-width: 1024px) and (min-height: 660px)');
    expect(mediaQuery.desk).toBe('(min-width: 1024px) and (min-height: 660px)');
    expect(media.desk).toBe(`@media ${mediaQuery.desk}`);
    expect(mediaQuery.twoPane).toBe('(min-width: 1024px) and (min-height: 600px)');
  });

  it('is one column at 1024 x 659 and two panes at 1024 x 660: no tab stop in one, the work pane scrolls by keyboard in two', () => {
    const win = window_(1024, 659);
    const { container } = renderWithProviders(desk());
    expect(container.querySelector('[tabindex]')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Security review' })).toBeNull();
    win.resize(1024, 660);
    expect(screen.getByRole('group', { name: 'Security review' })).toHaveAttribute('tabindex', '0');
    win.resize(1023, 900);
    expect(container.querySelector('[tabindex]')).toBeNull();
  });

  it('draws its grid, rows and scrolling only under the desk query, never under the 600 query', () => {
    const { container } = renderWithProviders(desk());
    const root = container.querySelector('[data-pane-body]')!.parentElement!.parentElement as HTMLElement;
    expect(has(root, 'grid-template-columns', 'minmax\\(0px?, 2fr\\) minmax\\(0px?, 3fr\\)', DESK)).toBe(true);
    expect(has(root, 'grid-template-rows', 'minmax\\(0px?, 1fr\\)', DESK)).toBe(true);
    expect(rulesFor(root).some((r) => TWO.test(r.media))).toBe(false);
    for (const body of Array.from(container.querySelectorAll('[data-pane-body]'))) {
      expect(has(body, 'overflow-y', 'auto', DESK)).toBe(true);
      expect(rulesFor(body).some((r) => !DESK.test(r.media) && /overflow-[xy]|overflow:/.test(r.css))).toBe(false);
    }
    expect(rulesFor(root).some((r) => !DESK.test(r.media) && /grid-template-rows/.test(r.css))).toBe(false);
  });

  it('fills the window under the header only in two panes', () => {
    const { container } = renderWithProviders(desk());
    const frame = container.firstElementChild!.firstElementChild as HTMLElement;
    expect(rulesFor(frame).some((r) => DESK.test(r.media) && /(^|;\s*)height:/.test(r.css))).toBe(true);
    expect(rulesFor(frame).some((r) => !DESK.test(r.media) && /(^|;\s*)height:/.test(r.css))).toBe(false);
  });

  it('AppTwoPane without `tall` still changes at 600', () => {
    const { container } = renderWithProviders(<AppTwoPane startHeading="A" startBody="a" endHeading="B" endBody="b" />);
    const root = container.firstElementChild!.firstElementChild as HTMLElement;
    expect(has(root, 'grid-template-columns', 'minmax\\(0px?, 2fr\\) minmax\\(0px?, 3fr\\)', TWO)).toBe(true);
    expect(rulesFor(root).some((r) => DESK.test(r.media))).toBe(false);
  });
});

describe('order and shape', () => {
  it('names the request and the work, and puts the sign-off area last, after the questions, in both layouts', () => {
    window_(1440, 900);
    renderWithProviders(desk());
    expect(screen.getByRole('region', { name: 'The request' })).toBeInTheDocument();
    const work = screen.getByRole('region', { name: 'Security review' });
    const all = Array.from(work.querySelectorAll('textarea'));
    expect(all.map((t) => t.getAttribute('aria-label'))).toEqual(['Answer', 'Note']);
    const body = work.querySelector('[data-pane-body]')!;
    expect(body).toContainElement(screen.getByRole('textbox', { name: 'Answer' }));
    expect(body).not.toContainElement(screen.getByRole('textbox', { name: 'Note' }));
  });

  it('the sign-off area is fixed under the work pane, at most 30% of the window tall (before its padding) (so the panes keep about half at 1024x660), and scrolls inside itself', () => {
    renderWithProviders(desk());
    const area = screen.getByRole('textbox', { name: 'Note' }).closest('[data-pane-footer]') as HTMLElement;
    expect(area).not.toBeNull();
    expect(has(area, 'max-height', '30d?vh', DESK)).toBe(true);
    expect(has(area, 'overflow-y', 'auto', DESK)).toBe(true);
    expect(rulesFor(area).some((r) => !DESK.test(r.media) && /max-height|overflow/.test(r.css))).toBe(false);
  });

  it('passes axe in both layouts', async () => {
    for (const [w, h] of [
      [1440, 900],
      [390, 800],
    ] as const) {
      window_(w, h);
      const { container, unmount } = renderWithProviders(desk());
      expect(await axe(container, noContrast)).toHaveNoViolations();
      unmount();
    }
  });
});

describe('the typing never remounts (ADR-E5)', () => {
  it('the answer box and the note box are the same elements, with their text and cursor, after crossing the breakpoint both ways', async () => {
    const user = userEvent.setup();
    const win = window_(1440, 900);
    renderWithProviders(desk());
    const answer = screen.getByRole('textbox', { name: 'Answer' }) as HTMLTextAreaElement;
    const note = screen.getByRole('textbox', { name: 'Note' }) as HTMLTextAreaElement;
    await user.type(answer, 'The vendor stores no patient data.');
    answer.setSelectionRange(4, 10);
    await user.type(note, 'Signed off.');
    note.setSelectionRange(2, 2);
    note.focus();
    const check = () => {
      expect(screen.getByRole('textbox', { name: 'Answer' })).toBe(answer);
      expect(screen.getByRole('textbox', { name: 'Note' })).toBe(note);
      expect(answer.value).toBe('The vendor stores no patient data.');
      expect(note.value).toBe('Signed off.');
      expect([answer.selectionStart, answer.selectionEnd]).toEqual([4, 10]);
      expect([note.selectionStart, note.selectionEnd]).toEqual([2, 2]);
      expect(note).toHaveFocus();
    };
    win.resize(800, 900);
    check();
    win.resize(1440, 900);
    check();
    win.resize(1440, 640);
    check();
    win.resize(1440, 900);
    check();
  });
});

describe('the pane keeps the place of the box in use', () => {
  type Callback = () => void;
  const observers: Callback[] = [];
  class FakeObserver {
    constructor(cb: Callback) {
      observers.push(cb);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  afterEach(() => {
    observers.length = 0;
  });

  /** A work pane whose box sits `offset` px below the top of the pane, and a pane with a scrollTop we can read. */
  const setup = (twoPanes: boolean) => {
    window_(twoPanes ? 1440 : 390, 900);
    vi.stubGlobal('ResizeObserver', FakeObserver);
    renderWithProviders(desk());
    const box = screen.getByRole('textbox', { name: 'Answer' });
    const pane = box.closest('[data-pane-body]') as HTMLElement;
    let scrollTop = 120;
    Object.defineProperty(pane, 'scrollTop', { configurable: true, get: () => scrollTop, set: (v: number) => (scrollTop = v) });
    let offset = 200;
    const rect = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 400, width: 400, height, x: 0, y: top, toJSON: () => ({}) });
    // the content moves up as the pane scrolls; the box sits `offset` below the top of the content
    const content = pane.firstElementChild as HTMLElement;
    content.getBoundingClientRect = () => rect(50 - scrollTop, 2000);
    box.getBoundingClientRect = () => rect(50 - scrollTop + offset, 80);
    return {
      box,
      pane,
      scroll: () => scrollTop,
      setScroll: (v: number) => (scrollTop = v),
      grow: (by: number) => {
        offset += by;
        act(() => observers.forEach((cb) => cb()));
      },
    };
  };

  it('scrolls by the amount that grew when something above the box in use gets taller', () => {
    const s = setup(true);
    s.box.focus();
    s.grow(48);
    expect(s.scroll()).toBe(120 + 48);
    s.grow(-16);
    expect(s.scroll()).toBe(120 + 48 - 16);
  });

  it('does nothing when no box in the pane has focus', () => {
    const s = setup(true);
    s.grow(48);
    expect(s.scroll()).toBe(120);
  });

  it('is not confused by a person who scrolled by hand: only the growth above the box is made up', () => {
    const s = setup(true);
    s.box.focus();
    s.setScroll(300);
    s.grow(48);
    expect(s.scroll()).toBe(348);
  });

  it('does nothing in one column, where nothing scrolls inside anything', () => {
    const s = setup(false);
    s.box.focus();
    s.grow(48);
    expect(s.scroll()).toBe(120);
  });
});

describe('quieter shells are opt-in and change no other page', () => {
  const borderOf = (el: Element) => rulesFor(el).some((r) => /border-top-width:\s*(var\(--strokeWidthThin\)|1px)/i.test(r.css) || /border-top-style:\s*solid/.test(r.css));

  it('AppPanel flat has no border and its aside follows the title; the default is unchanged', () => {
    const { rerender, container } = render(
      <AppPanel title="Why Security was asked" aside={<span>Needed</span>}>
        text
      </AppPanel>,
    );
    const plain = container.querySelector('section')!;
    expect(borderOf(plain)).toBe(true);
    expect(rulesFor(plain.firstElementChild!).some((r) => /justify-content:\s*space-between/.test(r.css))).toBe(true);
    rerender(
      <AppPanel flat title="Why Security was asked" aside={<span>Needed</span>}>
        text
      </AppPanel>,
    );
    const flat = container.querySelector('section')!;
    expect(rulesFor(flat).some((r) => /border-top-width:\s*0/.test(r.css))).toBe(true);
    expect(rulesFor(flat.firstElementChild!).some((r) => /justify-content:\s*space-between/.test(r.css))).toBe(false);
  });

  it('AppDisclosure quiet has no border; bare is held open with its line hidden but still in the page', () => {
    const { container, rerender } = render(<AppDisclosure title="Work on Security">inside</AppDisclosure>);
    expect(rulesFor(container.querySelector('details')!).some((r) => /border-top-width:\s*0/.test(r.css))).toBe(false);
    rerender(
      <AppDisclosure quiet title="Work on Security">
        inside
      </AppDisclosure>,
    );
    expect(rulesFor(container.querySelector('details')!).some((r) => /border-top-width:\s*0/.test(r.css))).toBe(true);
    rerender(
      <AppDisclosure bare title="Work on Security">
        inside
      </AppDisclosure>,
    );
    const d = container.querySelector('details')!;
    expect(d.open).toBe(true);
    const summary = d.querySelector('summary')!;
    expect(summary).toHaveTextContent('Work on Security');
    expect(summary).toHaveAttribute('tabindex', '-1');
    expect(rulesFor(summary).some((r) => /clip-path|clip:/.test(r.css))).toBe(true);
    summary.click();
    expect(d.open).toBe(true);
  });
});

describe('a domain that goes from one requirement to two keeps the typing', () => {
  const one = requirementView({ requirementId: 'sec.q', kind: 'questions', label: 'Security questions', state: 'inProgress', actions: {} });
  const two = requirementView({ requirementId: 'sec.doc', kind: 'externalForm', label: 'IRQ', state: 'notStarted', actions: {} });
  const list = (reqs: readonly DoorRequirementView[]) => (
    <AppDoorChecklist flat requirements={reqs} renderWork={(r) => (r.requirementId === 'sec.q' ? <textarea aria-label="Answer" /> : <p>{r.label} work</p>)} />
  );

  it('with one requirement the name, the kind word and the Work on line are not seen, but the state and the work are', () => {
    renderWithProviders(list([one]));
    expect(screen.getByText('In progress')).toBeInTheDocument();
    const name = screen.getByRole('heading', { name: 'Security questions' });
    expect(rulesFor(name).some((r) => /clip-path/.test(r.css)) || rulesFor(name.parentElement!).some((r) => /clip-path/.test(r.css))).toBe(true);
    expect(screen.getByRole('textbox', { name: 'Answer' })).toBeVisible();
    expect(screen.getByText('Work on Security questions').closest('summary')).toHaveAttribute('tabindex', '-1');
  });

  it('with two, names and the Work on lines are drawn as usual', () => {
    renderWithProviders(list([one, two]));
    const summary = screen.getByText('Work on Security questions').closest('summary')!;
    expect(summary).not.toHaveAttribute('tabindex');
  });

  it('the answer box is the same element, with its text and cursor, when a second requirement arrives and goes', async () => {
    const user = userEvent.setup();
    const { rerender } = render(list([one]), { wrapper: Providers });
    const box = screen.getByRole('textbox', { name: 'Answer' }) as HTMLTextAreaElement;
    await user.type(box, 'Encrypted at rest.');
    box.setSelectionRange(3, 8);
    rerender(list([one, two]));
    expect(screen.getByRole('textbox', { name: 'Answer' })).toBe(box);
    expect(box.value).toBe('Encrypted at rest.');
    expect([box.selectionStart, box.selectionEnd]).toEqual([3, 8]);
    rerender(list([one]));
    expect(screen.getByRole('textbox', { name: 'Answer' })).toBe(box);
    expect(box.value).toBe('Encrypted at rest.');
  });
});

// T18b points 2, 5 and 8: the options of the review page. All opt in: without them the desk is what T11 made.
describe('options of the review page (fill, sheet, workHeadingUnseen)', () => {
  const props = { requestHeading: 'The request', requestBody: <p>req</p>, workHeading: 'Security review', workBody: <p>work</p>, signOff: <p>sign</p> };

  it('fill: the frame takes what is left of its parent in two panes and does not set a height of its own', () => {
    window_(1440, 900);
    const { container } = renderWithProviders(<AppReviewDesk {...props} fill />);
    const frame = container.firstElementChild!.firstElementChild as HTMLElement;
    // `height: auto` and `flex: 1 1 auto` replace the window's whole height, under the desk query only.
    expect(has(frame, 'height', 'auto', DESK)).toBe(true);
    expect(has(frame, 'flex', '1 1 auto', DESK)).toBe(true);
    expect(has(frame, 'min-height', '0(px)?', DESK)).toBe(true);
    expect(rulesFor(frame).some((r) => !DESK.test(r.media) && /(^|;\s*)(height|flex):/.test(r.css))).toBe(false);
  });

  it('without fill the frame is as it was in T11', () => {
    window_(1440, 900);
    const { container } = renderWithProviders(<AppReviewDesk {...props} />);
    const frame = container.firstElementChild!.firstElementChild as HTMLElement;
    expect(has(frame, 'height', 'auto', DESK)).toBe(false);
    expect(rulesFor(frame).some((r) => DESK.test(r.media) && /(^|;\s*)height:/.test(r.css))).toBe(true);
  });

  it('workHeadingUnseen: the heading is out of sight and still names the region and is in the heading outline', () => {
    window_(1440, 900);
    renderWithProviders(<AppReviewDesk {...props} workHeadingUnseen />);
    const heading = screen.getByRole('heading', { level: 2, name: 'Security review' });
    expect(rulesFor(heading).some((r) => /clip-path/.test(r.css))).toBe(true);
    expect(screen.getByRole('region', { name: 'Security review' })).toBeInTheDocument();
    // the request pane's heading is still seen
    expect(rulesFor(screen.getByRole('heading', { level: 2, name: 'The request' })).some((r) => /clip-path/.test(r.css))).toBe(false);
  });

  it('startHeadingUnseen: the request pane heading is out of sight, still names the region and stays in the outline; off by default', () => {
    window_(1440, 900);
    const a = renderWithProviders(<AppReviewDesk {...props} startHeadingUnseen />);
    const heading = screen.getByRole('heading', { level: 2, name: 'The request' });
    expect(rulesFor(heading).some((r) => /clip-path/.test(r.css))).toBe(true);
    expect(screen.getByRole('region', { name: 'The request' })).toBeInTheDocument();
    // the work pane's heading is still seen
    expect(rulesFor(screen.getByRole('heading', { level: 2, name: 'Security review' })).some((r) => /clip-path/.test(r.css))).toBe(false);
    a.unmount();
    renderWithProviders(<AppReviewDesk {...props} />);
    expect(rulesFor(screen.getByRole('heading', { level: 2, name: 'The request' })).some((r) => /clip-path/.test(r.css))).toBe(false);
  });

  it('sheet: the work pane is white with a thin edge, its footer has one thin line above it, and the request pane has no box', () => {
    window_(1440, 900);
    renderWithProviders(<AppReviewDesk {...props} sheet />);
    const work = screen.getByRole('region', { name: 'Security review' });
    const request = screen.getByRole('region', { name: 'The request' });
    expect(has(work, 'background-color', '(#FFFFFF|#ffffff|rgb\\(255, 255, 255\\))')).toBe(true);
    expect(has(work, 'border-top-width', '[^;]+')).toBe(true);
    expect(has(request, 'background-color', '[^;]+')).toBe(false);
    expect(has(request, 'border-top-width', '[^;]+')).toBe(false);
    const footer = work.querySelector('[data-pane-footer]') as HTMLElement;
    expect(has(footer, 'border-top-width', '[^;]+')).toBe(true);
    expect(has(footer, 'border-top-style', 'solid')).toBe(true);
    // the body inside the sheet is padded, so the scroll bar is at the sheet's edge
    expect(has(work.querySelector('[data-pane-body]')!, 'padding-left', '[^;]+')).toBe(true);
  });

  it('sheet changes nothing about the tree: the same elements before and after the option is switched, and no extra box', () => {
    window_(1440, 900);
    const a = renderWithProviders(<AppReviewDesk {...props} />);
    const plain = a.container.querySelectorAll('*').length;
    a.unmount();
    const b = renderWithProviders(<AppReviewDesk {...props} sheet workHeadingUnseen fill />);
    expect(b.container.querySelectorAll('*').length).toBe(plain);
  });

  it('passes axe with every option on', async () => {
    window_(1440, 900);
    const { container } = renderWithProviders(<AppReviewDesk {...props} sheet workHeadingUnseen fill />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

// S5 (ARCH-all-screens ADR-S5): `split` and `startFooter`, both optional. Without them the output is what it was.
describe('split and startFooter (S5)', () => {
  const props = { requestHeading: 'The request', requestBody: <p>req</p>, workHeading: 'Security review', workBody: <textarea aria-label="Answer" />, signOff: <textarea aria-label="Note" /> };
  const columns = (c: HTMLElement) => c.querySelector('[data-pane-body]')!.parentElement!.parentElement as HTMLElement;

  it('without the settings: 2/5 and 3/5, no foot, and the same markup as with them left out', () => {
    window_(1440, 900);
    const a = renderWithProviders(<AppReviewDesk {...props} />);
    expect(has(columns(a.container), 'grid-template-columns', 'minmax\\(0px?, 2fr\\) minmax\\(0px?, 3fr\\)', DESK)).toBe(true);
    expect(a.container.querySelector('[data-pane-start-footer]')).toBeNull();
    const html = a.container.innerHTML.replace(/_r_[a-z0-9]+_|:r[a-z0-9]+:/g, 'ID');
    a.unmount();
    const b = renderWithProviders(<AppReviewDesk {...props} split={2} />);
    expect(b.container.innerHTML.replace(/_r_[a-z0-9]+_|:r[a-z0-9]+:/g, 'ID')).toBe(html);
  });

  it('split 3: the request pane is 3/5, only under the desk query, and the 600 query is not used', () => {
    window_(1440, 900);
    const { container } = renderWithProviders(<AppReviewDesk {...props} split={3} />);
    const root = columns(container);
    expect(has(root, 'grid-template-columns', 'minmax\\(0px?, 3fr\\) minmax\\(0px?, 2fr\\)', DESK)).toBe(true);
    expect(rulesFor(root).some((r) => !DESK.test(r.media) && /grid-template-columns:\s*minmax\(0px?, [23]fr/.test(r.css))).toBe(false);
  });

  it('startFooter: drawn fixed under the request pane body, after it, in the request region', () => {
    window_(1440, 900);
    renderWithProviders(<AppReviewDesk {...props} startFooter={<p>foot</p>} />);
    const request = screen.getByRole('region', { name: 'The request' });
    const foot = request.querySelector('[data-pane-start-footer]') as HTMLElement;
    expect(foot).toHaveTextContent('foot');
    const body = request.querySelector('[data-pane-body]')!;
    expect(body.compareDocumentPosition(foot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(has(foot, 'flex-shrink', '0')).toBe(true);
  });

  it('text boxes are the same elements with their text and cursor across 1024 x 660 both ways, with both settings', async () => {
    const user = userEvent.setup();
    const win = window_(1440, 900);
    renderWithProviders(<AppReviewDesk {...props} split={3} startFooter={<input aria-label="Foot box" />} />);
    const answer = screen.getByLabelText('Answer') as HTMLTextAreaElement;
    const foot = screen.getByLabelText('Foot box') as HTMLInputElement;
    await user.type(answer, 'hello');
    await user.type(foot, 'foot text');
    answer.setSelectionRange(1, 3);
    win.resize(1000, 600);
    expect(screen.getByLabelText('Answer')).toBe(answer);
    expect(screen.getByLabelText('Foot box')).toBe(foot);
    win.resize(1440, 900);
    expect(screen.getByLabelText('Answer')).toBe(answer);
    expect(answer.value).toBe('hello');
    expect(foot.value).toBe('foot text');
    expect([answer.selectionStart, answer.selectionEnd]).toEqual([1, 3]);
  });

  it('passes axe with both settings', async () => {
    window_(1440, 900);
    const { container } = renderWithProviders(<AppReviewDesk {...props} split={3} startFooter={<p>foot</p>} />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
