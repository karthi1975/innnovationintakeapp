/** Every kind of field while the page may only be read (from the press of Send until it is known what happened): the value stays, nothing takes a change. */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { useReadAgain } from '../reviewer/answerLost.ts';
import { AppQuestion } from '../renderer/AppQuestion.tsx';
import { DEMO_QUESTIONS } from '../renderer/demo.fixture.ts';
import { FormReadAgain } from '../submission/FormReadAgain.tsx';
import { FieldsReadOnlyContext, HeldWhileReadOnly } from './readOnly.tsx';

const VALUES: Partial<Record<string, AnswerValue>> = {
  shortText: 'Words',
  longText: 'Long words',
  number: 4,
  money: { amount: 10, currency: 'USD' },
  moneyRange: { low: 1, high: 2, currency: 'USD' },
  date: '2026-03-31',
  yesNo: true,
  yesNoDescribe: { value: true, describe: 'It is' },
  person: { displayName: 'Ana Shah', mail: 'ana@example.org', manual: true },
};
const kinds = [...new Map(DEMO_QUESTIONS.map((q) => [q.type, q] as const)).values()];

describe('a field that may only be read for now', () => {
  it.each(kinds.map((q) => [q.type, q] as const))('%s: typing, choosing and its buttons change nothing, and it is not disabled', async (type, question) => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const value =
      VALUES[type] ??
      (type === 'singleChoice'
        ? question.options![0]!.id
        : type === 'multiChoice'
          ? { selected: [question.options![0]!.id] }
          : type === 'table'
            ? { rows: [{ [question.columns![0]!.id]: 'x' }] }
            : undefined);
    const { container } = renderWithProviders(
      <FieldsReadOnlyContext.Provider value>
        <AppQuestion question={question} value={value as AnswerValue | undefined} required={false} phiWarning={false} onChange={onChange} />
      </FieldsReadOnlyContext.Provider>,
    );
    for (const box of container.querySelectorAll<HTMLInputElement>('input, textarea')) {
      expect(box).toBeEnabled();
      const [was, on] = [box.value, box.checked];
      await user.click(box);
      await user.keyboard('9a');
      expect(box).toHaveFocus();
      expect([box.value, box.checked]).toEqual([was, on]);
    }
    for (const button of container.querySelectorAll<HTMLElement>('[data-field-control] button')) await user.click(button);
    expect(onChange).not.toHaveBeenCalled();
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});

describe('a piece with its own buttons', () => {
  it('its press does nothing while held, what only opens still opens, and it works again after', async () => {
    const user = userEvent.setup();
    const add = vi.fn();
    const open = vi.fn();
    const piece = (held: boolean) => (
      <FieldsReadOnlyContext.Provider value={held}>
        <HeldWhileReadOnly label="Files">
          <button onClick={add}>Add</button>
          <button aria-expanded={false} onClick={open}>
            Show
          </button>
        </HeldWhileReadOnly>
      </FieldsReadOnlyContext.Provider>
    );
    const { rerender } = renderWithProviders(piece(true));
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.click(screen.getByRole('button', { name: 'Show' }));
    expect([add.mock.calls.length, open.mock.calls.length]).toEqual([0, 1]);
    expect(screen.getByRole('group', { name: 'Files' })).toHaveAttribute('aria-disabled', 'true');
    rerender(piece(false));
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(add).toHaveBeenCalledTimes(1);
  });
});

function LoseSomethingElse() {
  const again = useReadAgain();
  return <button onClick={again.markLost}>{again.doubt ? 'In doubt' : 'Lose a save'}</button>;
}

it('a doubt from another step does not hold the form: typing goes on', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  renderWithProviders(
    <FormReadAgain id="d1" onReadRef={{ current: () => undefined }}>
      <LoseSomethingElse />
      <AppQuestion question={DEMO_QUESTIONS.find((q) => q.type === 'shortText')!} value="" required={false} phiWarning={false} onChange={onChange} />
    </FormReadAgain>,
  );
  await user.click(screen.getByRole('button', { name: 'Lose a save' }));
  expect(screen.getByRole('button', { name: 'In doubt' })).toBeInTheDocument();
  expect(screen.getByRole('textbox')).not.toHaveAttribute('readonly');
  await user.type(screen.getByRole('textbox'), 'a');
  expect(onChange).toHaveBeenCalledWith('a');
});
