import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import type { Question } from '@intake/shared/definitions/types';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { KeepFocusToolsAlive } from '../common/AppDialog.tsx';
import { AppDateField } from './AppDateField.tsx';

const question: Question = { id: 'q.when', sectionId: 's1', label: 'When was the decision made?', type: 'date', groups: [] };

function setup(onChange = vi.fn()) {
  render(
    <FluentProvider theme={webLightTheme}>
      <KeepFocusToolsAlive />
      <AppDateField question={question} value={undefined} onChange={onChange} required={false} phiWarning={false} />
    </FluentProvider>,
  );
  return { onChange, box: screen.getByRole('combobox') };
}

describe('AppDateField Enter', () => {
  it('keeps a typed date on Enter and does not open the calendar (it would hide the rest of the page from a screen reader)', async () => {
    const user = userEvent.setup();
    const { onChange, box } = setup();
    act(() => box.focus());
    await user.keyboard('2026-03-31{Enter}');
    expect(onChange).toHaveBeenCalledWith('2026-03-31');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(box).toHaveAttribute('aria-expanded', 'false');
  });

  it('still opens the calendar on Enter when nothing usable is typed, and with the arrow key and the icon', async () => {
    const user = userEvent.setup();
    const { box } = setup();
    act(() => box.focus());
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Calendar' })).toBeInTheDocument();
  });

  it('opens the calendar with the down arrow even when a date is typed', async () => {
    const user = userEvent.setup();
    const { box } = setup();
    act(() => box.focus());
    await user.keyboard('2026-03-31{ArrowDown}');
    expect(await screen.findByRole('dialog', { name: 'Calendar' })).toBeInTheDocument();
  });

  it('after Enter on a typed date, the arrow key and the icon each open the calendar the first time', async () => {
    const user = userEvent.setup();
    const { box } = setup();
    act(() => box.focus());
    await user.keyboard('2026-03-31{Enter}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.keyboard('{ArrowDown}');
    expect(await screen.findByRole('dialog', { name: 'Calendar' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(await within(box.parentElement!).findByRole('button'));
    expect(await screen.findByRole('dialog', { name: 'Calendar' })).toBeInTheDocument();
  });
});

describe('AppDateField format hint', () => {
  const HINT = 'Type the date as year-month-day, for example 2026-03-31, or choose it from the calendar.';
  const setupWith = (formatHint?: 'always' | 'whenUnreadable') => {
    render(
      <FluentProvider theme={webLightTheme}>
        <AppDateField question={question} value={undefined} onChange={vi.fn()} required={false} phiWarning={false} {...(formatHint ? { formatHint } : {})} />
      </FluentProvider>,
    );
    return screen.getByRole('combobox');
  };

  it('shows the format line under the field by default', () => {
    setupWith();
    expect(screen.getByText(HINT)).toBeInTheDocument();
  });

  it('with whenUnreadable, shows no format line until what was typed cannot be read as a date, and then says so', async () => {
    const user = userEvent.setup();
    const box = setupWith('whenUnreadable');
    expect(screen.queryByText(new RegExp(HINT.slice(0, 20)))).toBeNull();
    act(() => box.focus());
    await user.keyboard('2026-03-31{Enter}');
    expect(screen.queryByText(new RegExp(HINT.slice(0, 20)))).toBeNull();
    await user.clear(box);
    await user.keyboard('next tuesday');
    await user.tab();
    expect(await screen.findByRole('alert')).toHaveTextContent(`That is not a date we can read. ${HINT}`);
  });
});
