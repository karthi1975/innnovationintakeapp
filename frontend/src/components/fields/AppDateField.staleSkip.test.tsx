/**
 * AppDateField: the "skip the open after Enter" flag must not outlive the Enter key event. Here the date picker is a
 * stand-in that never calls `onOpenChange(true)` after Enter (what Fluent might do in a future version); a later open
 * request must still open the calendar the first time.
 */
import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import type { Question } from '@intake/shared/definitions/types';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@fluentui/react-datepicker-compat', () => ({
  DatePicker: (props: { open?: boolean; onOpenChange?: (open: boolean) => void; onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void; id?: string }) => (
    <div>
      <input aria-label="date" onKeyDown={props.onKeyDown} />
      <button type="button" onClick={() => props.onOpenChange?.(true)}>
        open calendar
      </button>
      <span data-testid="state">{props.open ? 'open' : 'closed'}</span>
    </div>
  ),
}));

const { AppDateField } = await import('./AppDateField.tsx');
const question: Question = { id: 'q.when', sectionId: 's1', label: 'When?', type: 'date', groups: [] };

describe('AppDateField skip flag', () => {
  it('does not swallow a later open when the picker never reported one after Enter', async () => {
    const user = userEvent.setup();
    render(
      <FluentProvider theme={webLightTheme}>
        <AppDateField question={question} value={undefined} onChange={vi.fn()} required={false} phiWarning={false} />
      </FluentProvider>,
    );
    await user.type(screen.getByLabelText('date'), '2026-03-31{Enter}');
    expect(screen.getByTestId('state')).toHaveTextContent('closed');
    await user.click(screen.getByRole('button', { name: 'open calendar' }));
    expect(screen.getByTestId('state')).toHaveTextContent('open');
  });
});
