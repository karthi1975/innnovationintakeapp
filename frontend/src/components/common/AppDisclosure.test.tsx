import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { has, rulesFor } from '../../test/cssOf.ts';
import { AppDisclosure } from './AppDisclosure.tsx';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const details = (c: HTMLElement) => c.querySelector('details')!;

describe('AppDisclosure: never closes under the person (UX-2, A3)', () => {
  it('stays open when defaultOpen turns from true to false', () => {
    const { container, rerender } = render(<AppDisclosure title="Work on X" defaultOpen>body</AppDisclosure>);
    expect(details(container).open).toBe(true);
    rerender(<AppDisclosure title="Work on X" defaultOpen={false}>body</AppDisclosure>);
    expect(details(container).open).toBe(true);
  });

  it('opens when defaultOpen turns from false to true and the person has not touched it', () => {
    const { container, rerender } = render(<AppDisclosure title="Comments" defaultOpen={false}>body</AppDisclosure>);
    expect(details(container).open).toBe(false);
    rerender(<AppDisclosure title="Comments" defaultOpen>body</AppDisclosure>);
    expect(details(container).open).toBe(true);
  });

  it('stays closed when defaultOpen turns true after the person closed it', async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(<AppDisclosure title="Work on X" defaultOpen>body</AppDisclosure>);
    await user.click(screen.getByText('Work on X'));
    expect(details(container).open).toBe(false);
    rerender(<AppDisclosure title="Work on X" defaultOpen={false}>body</AppDisclosure>);
    rerender(<AppDisclosure title="Work on X" defaultOpen>body</AppDisclosure>);
    expect(details(container).open).toBe(false);
  });

  it('has no accessibility violations', async () => {
    const { container } = render(<AppDisclosure title="Files" count={2}>body</AppDisclosure>);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('AppDisclosure: the arrow points down when it is open (T18b point 4)', () => {
  // jsdom does not draw, so the rule itself is read: the arrow turns a quarter turn only for the `open` details, and only its own line's arrow.
  const turn = (c: HTMLElement) => rulesFor(details(c)).filter((r) => /\[open\]/.test(r.selector) && /rotate\(90deg\)/.test(r.css));

  it('has one rule that turns the arrow of its own summary when the details is open, and none for the closed state', () => {
    const { container } = render(<AppDisclosure title="Your idea" count={8}>body</AppDisclosure>);
    const rules = turn(container);
    expect(rules).toHaveLength(1);
    expect(rules[0]!.selector).toMatch(/\[open\] > summary > svg:first-child$/);
    // the arrow is the first svg of the summary, and the summary is the direct child of the details
    expect(details(container).querySelector(':scope > summary > svg:first-child')).not.toBeNull();
  });

  it('applies to the quiet and the held-open look as well, which is the same class on the same element', () => {
    const { container } = render(<AppDisclosure title="Work on X" quiet bare>body</AppDisclosure>);
    expect(turn(container)).toHaveLength(1);
  });

  it('turns with the attribute the browser sets, so no script is needed: opening the details sets `open`', async () => {
    const user = userEvent.setup();
    const { container } = render(<AppDisclosure title="Files">body</AppDisclosure>);
    expect(details(container).hasAttribute('open')).toBe(false);
    await user.click(screen.getByText('Files'));
    expect(details(container).hasAttribute('open')).toBe(true);
  });
});

describe('AppDisclosure quiet: starts at the left edge of the text around it (T18b points 2 and 7)', () => {
  it('has no side padding on its line or its body, and keeps them when it has a box', () => {
    const { container, unmount } = render(<AppDisclosure title="Names" quiet>body</AppDisclosure>);
    const quietSummary = details(container).querySelector('summary')!;
    const quietBody = details(container).lastElementChild as HTMLElement;
    for (const el of [quietSummary, quietBody]) {
      expect(has(el, 'padding-left', '0(px)?(;|$)')).toBe(true);
      expect(has(el, 'padding-right', '0(px)?(;|$)')).toBe(true);
    }
    unmount();
    const boxed = render(<AppDisclosure title="Names">body</AppDisclosure>);
    expect(has(details(boxed.container).querySelector('summary')!, 'padding-left', '0(px)?(;|$)')).toBe(false);
  });
});

describe('AppDisclosure moves (moment 7): opens in place in 160 ms, closes in 120 ms', () => {
  type Run = { frames: Keyframe[]; ms: number; finish: () => void; cancelled: boolean };
  let runs: Run[] = [];
  const proto = HTMLElement.prototype as unknown as { animate?: unknown };
  const install = (): void => {
    runs = [];
    proto.animate = vi.fn((frames: Keyframe[], o: KeyframeAnimationOptions) => {
      const run: Run = { frames, ms: Number(o.duration), finish: () => undefined, cancelled: false };
      const a = { cancel: () => void (run.cancelled = true), onfinish: null as null | (() => void) };
      run.finish = () => a.onfinish?.();
      runs.push(run);
      return a;
    });
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(120);
  };
  afterEach(() => {
    delete proto.animate;
    vi.restoreAllMocks();
    window.matchMedia = undefined as unknown as typeof window.matchMedia;
  });

  it('opening: open at once, the body grows from nothing to its height and fades in, 160 ms, height and opacity only', async () => {
    install();
    const user = userEvent.setup();
    const { container } = render(
      <AppDisclosure title="Names" moves>
        body
      </AppDisclosure>,
    );
    await user.click(screen.getByText('Names'));
    expect(details(container).open).toBe(true);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.ms).toBe(160);
    expect(runs[0]!.frames[0]).toMatchObject({ height: '0px', opacity: 0 });
    expect(runs[0]!.frames[1]).toMatchObject({ height: '120px', opacity: 1 });
    expect(runs[0]!.frames.every((f) => Object.keys(f).every((k) => ['height', 'opacity', 'overflow'].includes(k)))).toBe(true);
  });

  it('closing: stays open while the body shuts, 120 ms, then closes; the control works during it', async () => {
    install();
    const user = userEvent.setup();
    const { container } = render(
      <AppDisclosure title="Names" defaultOpen moves>
        body
      </AppDisclosure>,
    );
    await user.click(screen.getByText('Names'));
    expect(runs).toHaveLength(1);
    expect(runs[0]!.ms).toBe(120);
    expect(details(container).open).toBe(true);
    runs[0]!.finish();
    expect(details(container).open).toBe(false);
    // pressed again before the end of a movement: the movement is let go and the press applies at once
    await user.click(screen.getByText('Names'));
    await user.click(screen.getByText('Names'));
    expect(details(container).open).toBe(false);
    expect(runs.at(-1)!.cancelled || runs.length >= 3).toBe(true);
  });

  it('with reduced motion nothing is made and it opens and closes at once', async () => {
    install();
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    const user = userEvent.setup();
    const { container } = render(
      <AppDisclosure title="Names" moves>
        body
      </AppDisclosure>,
    );
    await user.click(screen.getByText('Names'));
    expect(details(container).open).toBe(true);
    await user.click(screen.getByText('Names'));
    expect(details(container).open).toBe(false);
    expect(runs).toHaveLength(0);
  });

  it('without the option nothing moves', async () => {
    install();
    const user = userEvent.setup();
    const { container } = render(<AppDisclosure title="Names">body</AppDisclosure>);
    await user.click(screen.getByText('Names'));
    expect(details(container).open).toBe(true);
    expect(runs).toHaveLength(0);
  });

  it('plain: the line is in regular weight, not bold (a quiet aside, not a heading)', () => {
    render(
      <>
        <AppDisclosure title="Bold one">x</AppDisclosure>
        <AppDisclosure title="Plain one" plain>
          x
        </AppDisclosure>
      </>,
    );
    // Griffel class names carry the rule; jsdom does not resolve its stylesheet, so the classes are what can be compared.
    const c = (t: string) => (screen.getByText(t).closest('summary') as HTMLElement).className;
    expect(c('Bold one')).not.toBe(c('Plain one'));
  });
});
