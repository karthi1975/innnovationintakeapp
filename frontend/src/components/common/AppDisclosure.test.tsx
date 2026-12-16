import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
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
