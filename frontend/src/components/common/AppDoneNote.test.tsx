// S4: "what was just done", with Undo only where the app has one. Announced once; takes focus only when asked.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { AppDoneNote } from './AppDoneNote.tsx';

describe('AppDoneNote', () => {
  it('says what was done in one polite status region, with no Undo unless one is given', async () => {
    const { container } = render(<AppDoneNote text="The decision was recorded." />);
    expect(screen.getByRole('status')).toHaveTextContent('The decision was recorded.');
    expect(screen.queryByRole('button')).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('shows Undo only when it is given one, and pressing it calls it once', async () => {
    const onUndo = vi.fn();
    const { container } = render(<AppDoneNote text="Dana Cho is inactive." undo={{ label: 'Undo', onUndo }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('does not take focus by itself', () => {
    render(<AppDoneNote text="Saved." />);
    expect(document.body).toHaveFocus();
  });

  it('takes focus when asked, and then is not also a live region, so it is said once', () => {
    render(<AppDoneNote text="Sent to governance." focus />);
    const note = screen.getByText('Sent to governance.').closest('[tabindex]')!;
    expect(note).toHaveFocus();
    expect(note).toHaveAttribute('tabindex', '-1');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('is announced once: the same text drawn again changes nothing in the page', () => {
    const { rerender, container } = render(<AppDoneNote text="Saved." />);
    const before = container.innerHTML;
    const node = screen.getByRole('status');
    rerender(<AppDoneNote text="Saved." />);
    expect(screen.getByRole('status')).toBe(node);
    expect(container.innerHTML).toBe(before);
    expect(screen.getAllByText('Saved.')).toHaveLength(1);
  });
});
