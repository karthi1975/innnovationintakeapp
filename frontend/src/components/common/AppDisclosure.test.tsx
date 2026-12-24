import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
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
