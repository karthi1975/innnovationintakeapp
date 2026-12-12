import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { has } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppInlineButton } from './AppInlineButton.tsx';

describe('AppInlineButton', () => {
  it('is a real button of type button with the accessible name of its text', () => {
    renderWithProviders(<AppInlineButton>Problem</AppInlineButton>);
    const b = screen.getByRole('button', { name: 'Problem' });
    expect(b.tagName).toBe('BUTTON');
    expect(b).toHaveAttribute('type', 'button');
  });

  it('activates on click, Enter and Space', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithProviders(<AppInlineButton onClick={onClick}>Problem</AppInlineButton>);
    await user.click(screen.getByRole('button', { name: 'Problem' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Problem' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it('reads inline like a link and shows a solid outline when focused by keyboard', () => {
    renderWithProviders(<AppInlineButton>Problem</AppInlineButton>);
    const b = screen.getByRole('button', { name: 'Problem' });
    expect(has(b, 'display', 'inline')).toBe(true);
    expect(has(b, 'text-decoration-line', 'underline')).toBe(true);
    expect(has(b, 'outline-style', 'solid')).toBe(true);
  });

  it('does not submit a surrounding form', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    renderWithProviders(
      <form onSubmit={onSubmit}>
        <AppInlineButton>Problem</AppInlineButton>
      </form>,
    );
    await user.click(screen.getByRole('button', { name: 'Problem' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('is axe clean inside a sentence', async () => {
    const { container } = renderWithProviders(
      <p>
        Unavailable until answered: <AppInlineButton>Problem</AppInlineButton>.
      </p>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
