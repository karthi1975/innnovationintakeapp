import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { AppKeptChecks } from './AppKeptChecks.tsx';

const base = { questionId: 'route.usesAI', questionLabel: 'Will it use AI?', answerLabel: 'No', phrase: 'machine learning', quote: 'The vendor uses machine learning.' };
const props = { canChangeRouting: true, onAdd: () => undefined, onChangeRouting: () => undefined, onDismiss: async () => undefined, describeError: () => '' };

describe('AppKeptChecks: who found the check', () => {
  it('says "Found by: a keyword in the answer" for a word check and "Found by: AI" for an AI check, with the quote for both', async () => {
    const { container } = render(<AppKeptChecks {...props} checks={[base, { ...base, questionId: 'route.newProduct', questionLabel: 'A new product?', phrase: 'ai:route.newProduct', raisedBy: 'ai', quote: 'We want to sell this tool.' }]} />);
    expect(screen.getByText('Found by: a keyword in the answer')).toBeInTheDocument();
    expect(screen.getByText('Found by: AI')).toBeInTheDocument();
    expect(screen.getByText(/although the description says “We want to sell this tool\.”/)).toBeInTheDocument();
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});

describe('AppKeptChecks: Add names the check that offered it', () => {
  it('passes the domain and the question id, so the screen can close that check when the add succeeds', async () => {
    const onAdd = vi.fn();
    render(<AppKeptChecks {...props} onAdd={onAdd} checks={[{ ...base, domains: [{ id: 'ai', label: 'AI' }] }]} />);
    await userEvent.setup().click(screen.getByRole('button', { name: /^Add AI…/ }));
    expect(onAdd).toHaveBeenCalledWith('ai', 'route.usesAI', expect.any(HTMLElement));
  });
});
