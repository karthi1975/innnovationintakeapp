/**
 * T20: `AppAiTaskStatus inline` speaks in the row of the "Draft answers with AI" button: plain text, the words of
 * ARCH-evidence-desk ADR-E9, and a short failure with a white fill and an amber edge. Without the option nothing changes.
 */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { has } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { statusTint } from '../../theme/colors.ts';
import { AppAiTaskStatus } from './AppAiTaskStatus.tsx';

const hex = (h: string): string => `rgb\\(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ')}\\)`;

describe('AppAiTaskStatus, option off', () => {
  it('still draws message bars and a spinner', () => {
    const { container, unmount } = renderWithProviders(<AppAiTaskStatus task={{ state: 'done', count: 2, found: 2 }} />);
    expect(container.querySelector('.fui-MessageBar')).not.toBeNull();
    unmount();
    renderWithProviders(<AppAiTaskStatus task={{ state: 'working' }} />);
    expect(screen.getByText('Working… reading your description. This can take a minute.')).toBeInTheDocument();
  });

  it('when no answer came but a brief did, says the same as the quiet form: the brief is below (it moved below the questions)', () => {
    renderWithProviders(<AppAiTaskStatus task={{ state: 'done', count: 0, found: 0, extras: 2 }} />);
    expect(screen.getByText('No answer could be drafted. The brief is below.')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/brief above/);
  });
});

describe('AppAiTaskStatus inline', () => {
  it('shows nothing before a draft', () => {
    renderWithProviders(<AppAiTaskStatus task={{ state: 'notStarted' }} inline />);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('working: plain words, no spinner, no bar', () => {
    const { container } = renderWithProviders(<AppAiTaskStatus task={{ state: 'working' }} inline />);
    expect(screen.getByRole('status')).toHaveTextContent('Drafting from the request. This can take a minute.');
    expect(container.querySelector('.fui-Spinner, .fui-MessageBar')).toBeNull();
  });

  it('no answer but a brief: says the brief is below', () => {
    renderWithProviders(<AppAiTaskStatus task={{ state: 'done', count: 0, found: 0, extras: 2 }} inline />);
    expect(screen.getByRole('status')).toHaveTextContent('No answer could be drafted. The brief is below.');
  });

  it('answers ready and all checked: the same words as before, as plain text', () => {
    const { container, unmount } = renderWithProviders(<AppAiTaskStatus task={{ state: 'done', count: 2, found: 2 }} inline />);
    expect(screen.getByRole('status')).toHaveTextContent('2 suggestions are ready to check.');
    expect(container.querySelector('.fui-MessageBar')).toBeNull();
    unmount();
    renderWithProviders(<AppAiTaskStatus task={{ state: 'done', count: 0, found: 3 }} inline />);
    expect(screen.getByRole('status')).toHaveTextContent('All suggestions checked.');
  });

  it('failed: short, with its cause, "Nothing you typed has changed." and a quiet Try again, said at once', async () => {
    const user = userEvent.setup();
    const onTryAgain = vi.fn();
    const { container } = renderWithProviders(<AppAiTaskStatus task={{ state: 'failed', cause: 'The AI service did not answer.' }} onTryAgain={onTryAgain} inline />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Suggestions could not be produced.');
    expect(alert).toHaveTextContent('The AI service did not answer.');
    expect(alert).toHaveTextContent('Nothing you typed has changed.');
    expect(alert).not.toHaveTextContent('answer the questions yourself');
    expect(container.querySelector('.fui-MessageBar')).toBeNull();
    const retry = screen.getByRole('button', { name: 'Try again' });
    expect(retry).toHaveAttribute('data-variant', 'ghost');
    await user.click(retry);
    expect(onTryAgain).toHaveBeenCalledTimes(1);
  });

  it('failed: white fill, amber edge, dark text (the warning tint); never yellow', () => {
    renderWithProviders(<AppAiTaskStatus task={{ state: 'failed', cause: 'x' }} inline />);
    const alert = screen.getByRole('alert');
    expect(has(alert, 'background-color', hex(statusTint.warning.background), undefined)).toBe(true);
    expect(has(alert, 'border-top-color', hex(statusTint.warning.border), undefined)).toBe(true);
    expect(has(alert, 'color', hex(statusTint.warning.foreground), undefined)).toBe(true);
  });

  it('failed: sits beside the button as one running paragraph that takes the rest of the row, so the box below does not jump', () => {
    renderWithProviders(<AppAiTaskStatus task={{ state: 'failed', cause: 'x' }} onTryAgain={() => undefined} inline />);
    const alert = screen.getByRole('alert');
    expect(has(alert, 'flex-grow', '1', undefined)).toBe(true);
    expect(has(alert, 'flex-basis', '[^;]*(rem|em|px)', undefined)).toBe(true);
    expect(has(alert, 'display', 'block', undefined)).toBe(true);
    expect(has(alert, 'display', 'inline-flex', undefined)).toBe(false);
  });

  it('moment 10: while the AI reads, the words stay and one thin line moves under them (no spinner); finished, it rests', () => {
    const { container, rerender } = renderWithProviders(<AppAiTaskStatus task={{ state: 'working' }} inline />);
    expect(screen.getByRole('status')).toHaveTextContent('Drafting from the request. This can take a minute.');
    expect(container.querySelector('[data-reading="on"]')).not.toBeNull();
    expect(container.querySelector('[role="progressbar"], .fui-Spinner')).toBeNull();
    rerender(<AppAiTaskStatus task={{ state: 'done', count: 1, found: 1 }} inline />);
    expect(container.querySelector('[data-reading]')).toBeNull();
  });

  it('passes axe in every state', async () => {
    for (const task of [
      { state: 'working' },
      { state: 'done', count: 1, found: 1 },
      { state: 'done', count: 0, found: 0, extras: 1 },
      { state: 'failed', cause: 'It did not answer.' },
    ] as const) {
      const { container, unmount } = renderWithProviders(<AppAiTaskStatus task={task} onTryAgain={() => undefined} inline />);
      expect(await axe(container)).toHaveNoViolations();
      unmount();
    }
  });
});
