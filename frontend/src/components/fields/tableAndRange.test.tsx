import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { axe } from 'vitest-axe';
import { describe, expect, it } from 'vitest';
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { DEMO_QUESTIONS } from '../renderer/demo.fixture.ts';
import { FIELD_REGISTRY } from './registry.ts';

const find = (id: string): Question => DEMO_QUESTIONS.find((q) => q.id === id)!;

function Harness({ question, initial, phi = true }: { question: Question; initial?: AnswerValue; phi?: boolean }) {
  const [value, setValue] = useState<AnswerValue | undefined>(initial);
  const { Control } = FIELD_REGISTRY[question.type];
  return (
    <>
      <Control question={question} value={value} onChange={setValue} required={false} phiWarning={phi} />
      <output data-testid="value">{JSON.stringify(value ?? null)}</output>
    </>
  );
}

describe('table field', () => {
  const q = find('q.indicators');

  it('labels every cell "Row n, column", counts rows, and shows the patient-details warning', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness question={q} />);
    expect(screen.getByText('0 of 4 rows')).toBeInTheDocument();
    expect(screen.getByText('Do not enter patient details.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add row' }));
    await user.click(screen.getByRole('button', { name: 'Add row' }));
    expect(screen.getByText('2 of 4 rows')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Row 1, Indicator' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Row 2, Target' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Row 2, How it is measured' })).toBeInTheDocument();
  });

  it('adds and removes rows by keyboard; an empty row goes without asking, a filled row asks first', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness question={q} />);
    screen.getByRole('button', { name: 'Add row' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('textbox', { name: 'Row 1, Indicator' })).toHaveFocus();
    await user.keyboard('Wait time');
    await user.tab({ shift: true });
    screen.getByRole('button', { name: 'Remove row 1' }).focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Remove row 1?')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Keep row' }));
    expect(await screen.findByRole('textbox', { name: 'Row 1, Indicator' })).toHaveValue('Wait time');
    screen.getByRole('button', { name: 'Remove row 1' }).focus();
    await user.keyboard('{Enter}');
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove row 1' }));
    expect(screen.queryByRole('textbox', { name: 'Row 1, Indicator' })).toBeNull();
    expect(screen.getByTestId('value')).toHaveTextContent('null');
    await user.click(screen.getByRole('button', { name: 'Add row' }));
    await user.click(screen.getByRole('button', { name: 'Remove row 1' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('stores numbers as numbers and stops adding at the maximum', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness question={q} initial={{ rows: [{}, {}, {}] }} />);
    await user.type(screen.getByRole('spinbutton', { name: 'Row 1, Target' }), '12');
    expect(screen.getByTestId('value')).toHaveTextContent('"target":12');
    await user.click(screen.getByRole('button', { name: 'Add row' }));
    expect(screen.getByText(/^4 of 4 rows/)).toHaveTextContent('Remove a row to add another.');
    await user.click(screen.getByRole('button', { name: 'Add row' }));
    expect(screen.getByText(/^4 of 4 rows/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Remove row/ })).toHaveLength(4);
  });

  it('passes axe', async () => {
    const { container } = renderWithProviders(<Harness question={q} initial={{ rows: [{ indicator: 'A', target: 3 }, {}] }} />);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});

describe('moneyRange field', () => {
  const q = find('q.budget');

  it('stores a range only when both amounts are entered', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness question={q} />);
    await user.type(screen.getByRole('textbox', { name: 'Low (US dollars)' }), '1000');
    expect(screen.getByTestId('value')).toHaveTextContent('null');
    await user.type(screen.getByRole('textbox', { name: 'High (US dollars)' }), '2,500');
    expect(JSON.parse(screen.getByTestId('value').textContent!)).toEqual({ low: 1000, high: 2500, currency: 'USD' });
  });

  it('passes axe', async () => {
    const { container } = renderWithProviders(<Harness question={q} initial={{ low: 1, high: 2, currency: 'USD' }} />);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});
