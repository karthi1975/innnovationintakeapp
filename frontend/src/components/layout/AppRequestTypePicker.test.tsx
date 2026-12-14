import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppRequestTypePicker, type RequestTypeOption } from './AppRequestTypePicker.tsx';

const types: RequestTypeOption[] = [
  { id: 'innovation', name: 'Innovation idea', description: 'A new idea.', startable: true, detail: '7 questions.' },
  { id: 'legal', name: 'Legal', description: '', startable: false },
  { id: 'ai', name: 'AI', description: '', startable: false, untilThen: 'Email the AI team.' },
];

describe('AppRequestTypePicker (Gulf of execution)', () => {
  it('starts an available type with a named button', async () => {
    const onStart = vi.fn();
    renderWithProviders(<AppRequestTypePicker types={types} onStart={onStart} />);
    await userEvent.click(screen.getByRole('button', { name: 'Start an Innovation idea' }));
    expect(onStart).toHaveBeenCalledWith('innovation');
  });

  it('lists unavailable types as one line each saying Not available yet, with no button, and gives the reason once', () => {
    renderWithProviders(<AppRequestTypePicker types={types} onStart={() => {}} />);
    const legal = screen.getByText('Legal').closest('li')!;
    expect(within(legal).getByText('Not available yet.')).toBeVisible();
    expect(within(legal).queryByRole('button')).toBeNull();
    const ai = screen.getByText('AI').closest('li')!;
    expect(within(ai).getByText('Until then: Email the AI team.')).toBeVisible();
    expect(screen.getAllByText('Not available yet.')).toHaveLength(2);
    expect(screen.getAllByText('Their questions have not been added.')).toHaveLength(1);
  });

  it('shows no detail line unless the type has one', () => {
    renderWithProviders(<AppRequestTypePicker types={[{ id: 'a', name: 'Idea', description: 'x', startable: true }]} onStart={() => {}} />);
    expect(screen.queryByText('7 questions.')).toBeNull();
  });

  it('reads the available card before the unavailable rows', () => {
    renderWithProviders(<AppRequestTypePicker types={types} onStart={() => {}} />);
    const text = document.body.textContent ?? '';
    expect(text.indexOf('Innovation idea')).toBeLessThan(text.indexOf('Legal'));
  });
});
