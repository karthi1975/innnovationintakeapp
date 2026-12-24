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

  it('failed: "Nothing was drafted.", the cause in one short sentence, "Your answers are as they were." and a quiet Try again, said at once', async () => {
    const user = userEvent.setup();
    const onTryAgain = vi.fn();
    const { container } = renderWithProviders(<AppAiTaskStatus task={{ state: 'failed', cause: 'The AI service did not answer.' }} onTryAgain={onTryAgain} inline />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Nothing was drafted. The AI service did not answer. Your answers are as they were.');
    expect(alert).not.toHaveTextContent('Suggestions could not be produced');
    expect(alert).not.toHaveTextContent('Nothing you typed has changed');
    expect(alert).not.toHaveTextContent('answer the questions yourself');
    expect(container.querySelector('.fui-MessageBar')).toBeNull();
    const retry = screen.getByRole('button', { name: 'Try again' });
    expect(retry).toHaveAttribute('data-variant', 'ghost');
    await user.click(retry);
    expect(onTryAgain).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['not_configured', 'AI help is not set up on this system, so it could not read your idea. You can answer the questions yourself.', 'AI help is not set up here.'],
    ['timeout', 'The AI service took too long to answer. Try again, or answer the questions yourself.', 'The AI service took too long.'],
    ['rate_limited', 'The AI service is busy right now. Wait a minute and try again, or answer the questions yourself.', 'The AI service is busy. Wait a minute.'],
    ['unavailable', 'The AI service could not be reached. Try again later, or answer the questions yourself.', 'The AI service did not answer.'],
    ['invalid_output', 'The AI service sent back something we could not use. Try again, or answer the questions yourself.', 'The AI sent back something unusable.'],
  ])('failed, cause %s: the server\'s long sentence is said in at most 8 words', (_code, long, short) => {
    renderWithProviders(<AppAiTaskStatus task={{ state: 'failed', cause: long }} inline />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(`Nothing was drafted. ${short} Your answers are as they were.`);
    expect(short.split(' ').length).toBeLessThanOrEqual(8);
  });

  it('failed: a cause that is already short stays as it is; a long unknown one gives way to a neutral true sentence', () => {
    const { unmount } = renderWithProviders(<AppAiTaskStatus task={{ state: 'failed', cause: 'Another draft is running.' }} inline />);
    expect(screen.getByRole('alert')).toHaveTextContent('Nothing was drafted. Another draft is running. Your answers are as they were.');
    unmount();
    renderWithProviders(<AppAiTaskStatus task={{ state: 'failed', cause: 'Something went wrong while the service was talking to the model for a very long time. More words follow.' }} inline />);
    expect(screen.getByRole('alert')).toHaveTextContent('Nothing was drafted. The draft could not be made. Your answers are as they were.');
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

  it('failed: the buttons in the running text take the height of a word, so the line with them is no taller', () => {
    renderWithProviders(<AppAiTaskStatus task={{ state: 'failed', cause: 'x' }} onTryAgain={() => undefined} onManual={() => undefined} inline />);
    for (const b of screen.getAllByRole('button')) {
      expect(has(b, 'min-height', '0(px)?', undefined)).toBe(true);
    }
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
