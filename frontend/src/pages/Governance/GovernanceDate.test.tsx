/** The date of the decision: it starts as today, can be changed, and is asked for when it is cleared. */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake, typeDate } from '../../test/governanceKit.ts';

setupGovernanceFake();
const fake = () => kit.fake;
const record = () => screen.getByRole('button', { name: RECORD });
const bodyOf = (n: number) => fake().writes()[n]!.body as { answers: Record<string, unknown> };

describe('the date of the decision starts as today (D-77)', () => {
  beforeEach(() => {
    // Only the clock: 16 December 2026, in the evening, in the machine's own time zone.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 16, 21, 30) });
    inGovernance();
  });
  afterEach(() => vi.useRealTimers());
  const dateBox = () => screen.getByRole('combobox', { name: /When was the decision made/ });

  it('shows today in the field and in words beside it, with one line of help, and nothing else pre-filled', async () => {
    await openGovernance();
    await screen.findByRole('radiogroup', { name: /What was the decision/ });
    expect(dateBox()).toHaveValue('2026-12-16');
    expect(screen.getByText('Today, December 16, 2026. Change it if the body decided on another day.')).toBeInTheDocument();
    expect(screen.queryByText(/Type the date as year-month-day/)).toBeNull();
    for (const name of ['Approved', 'Declined', 'Deferred', 'Needs further investigation']) expect(screen.getByRole('radio', { name })).not.toBeChecked();
  });

  it('says how to type the date only after what was typed cannot be read', async () => {
    const user = userEvent.setup();
    await openGovernance();
    await screen.findByRole('radiogroup', { name: /What was the decision/ });
    act(() => dateBox().focus());
    await user.clear(dateBox());
    await user.keyboard('someday soon');
    await user.tab();
    expect(
      await screen.findByText(/That is not a date we can read\. Type the date as year-month-day, for example 2026-03-31, or choose it from the calendar\./),
    ).toBeInTheDocument();
  });

  it('saves today when the person leaves it', async () => {
    const user = userEvent.setup();
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    await user.click(record());
    await waitFor(() => expect(fake().writes()).toHaveLength(2));
    expect(bodyOf(0).answers['gov.date']).toBe('2026-12-16');
  });

  it.each([
    ['a past date', '2026-12-03', 'December 3, 2026'],
    ['a future date', '2027-01-10', 'January 10, 2027'],
  ])('keeps %s the person types, and says it in words instead of "Today"', async (_n, typed, words) => {
    const user = userEvent.setup();
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    await typeDate(user, typed);
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.queryByText(/^Today,/)).toBeNull();
    await user.click(record());
    await waitFor(() => expect(fake().writes()).toHaveLength(2));
    expect(bodyOf(0).answers['gov.date']).toBe(typed);
  });

  it('a person who clears it is told what is missing, and nothing is saved', async () => {
    const user = userEvent.setup();
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    act(() => dateBox().focus());
    await user.clear(dateBox());
    await user.keyboard('{Tab}');
    expect(record()).toHaveAttribute('aria-disabled', 'true');
    expect(record()).toHaveAccessibleDescription('Still to answer: When was the decision made?');
    await user.click(record());
    expect(fake().writes()).toHaveLength(0);
  });

  it("uses the person's own calendar day: 23:30 local time is still the same day, not the next one in UTC", async () => {
    vi.setSystemTime(new Date(2026, 11, 16, 23, 30));
    await openGovernance();
    await screen.findByRole('radiogroup', { name: /What was the decision/ });
    expect(dateBox()).toHaveValue('2026-12-16');
  });
});
