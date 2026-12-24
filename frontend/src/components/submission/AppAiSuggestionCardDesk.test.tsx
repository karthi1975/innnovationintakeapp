// The drafted-answer card on the review desk (ARCH-evidence-desk T13): the one AI look, the requester's words first, "Show in the request".
// Without `look="desk"` the card is the one the request form and the coordinator page already draw.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { has } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { mediaQuery } from '../../theme/density.ts';
import { EvidenceProvider, RequestTextProvider, useEvidence, type RequestAnswer } from '../evidence/index.ts';
import { AppAiSuggestionCard, type AppAiSuggestionCardProps } from './AppAiSuggestionCard.tsx';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const ANSWERS: RequestAnswer[] = [{ questionId: 'q.problem', label: 'What problem are you solving?', text: 'Staff wait too long for a badge.' }];
const base: AppAiSuggestionCardProps = {
  questionLabel: 'Which tables are needed?',
  text: 'Admissions tables',
  quote: 'wait too long',
  onUse: () => undefined,
  onEdit: () => undefined,
  onReject: () => undefined,
};
const desk = { look: 'desk', claimId: 's1', quoteQuestionId: 'q.problem', sourceLabel: 'What problem are you solving?' } as const;
function Shown() {
  const ev = useEvidence();
  return <p data-testid="shown">{ev?.active ? `${ev.active.claimId}|${ev.active.questionId ?? ''}` : 'none'}</p>;
}
const onDesk = (ui: ReactElement, answers = ANSWERS) => (
  <RequestTextProvider answers={answers}>
    <EvidenceProvider>
      <Shown />
      {ui}
    </EvidenceProvider>
  </RequestTextProvider>
);
const twoPanes = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === mediaQuery.desk, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
afterEach(() => vi.unstubAllGlobals());
const card = () => screen.getByRole('group', { name: 'AI draft for: Which tables are needed?' });

describe('AppAiSuggestionCard without the desk look', () => {
  it('is as it was: "From your idea", the old name and no evidence button, even inside the desk providers', () => {
    twoPanes();
    renderWithProviders(onDesk(<AppAiSuggestionCard {...base} />));
    expect(screen.getByRole('group', { name: 'AI suggestion for: Which tables are needed?' })).toBeInTheDocument();
    expect(screen.getByText('From your idea:')).toBeInTheDocument();
    expect(screen.getByText('Suggested by AI. Check it before you use it.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Show in the request/ })).toBeNull();
  });
});

describe('AppAiSuggestionCard on the desk', () => {
  it('is an AI draft: the state, where the words are from, the requester\'s words, the AI\'s reading, then the buttons', () => {
    renderWithProviders(<AppAiSuggestionCard {...base} {...desk} />);
    const text = card().textContent ?? '';
    const order = ['AI draft, not checked', 'From this request, for “What problem are you solving?”:', 'wait too long', "AI's reading: Admissions tables", 'Use', 'Edit', 'Dismiss'];
    const at = order.map((t) => text.indexOf(t));
    expect(at.every((n) => n >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(card()).toHaveAttribute('data-ai-state', 'draft');
    expect(has(card(), 'border-top-style', 'dotted')).toBe(true);
    expect(document.body.textContent).not.toMatch(/From your idea|Check it before you use it/);
    expect(card().querySelector('svg')).toBeNull();
  });

  it('says only "From this request:" when the question the words are from is not known', () => {
    renderWithProviders(<AppAiSuggestionCard {...base} look="desk" claimId="s1" />);
    expect(within(card()).getByText('From this request:')).toBeInTheDocument();
  });

  it('keeps the three buttons, their names and their callbacks; none is the page\'s red one', async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    renderWithProviders(<AppAiSuggestionCard {...base} {...desk} onUse={() => calls.push('use')} onEdit={() => calls.push('edit')} onReject={() => calls.push('reject')} />);
    const use = screen.getByRole('button', { name: 'Use suggestion for Which tables are needed?' });
    expect(use).toHaveAttribute('data-variant', 'secondary');
    expect(screen.getByRole('button', { name: 'Edit suggestion for Which tables are needed?' })).toHaveAttribute('data-variant', 'secondary');
    expect(screen.getByRole('button', { name: 'Dismiss suggestion for Which tables are needed?' })).toHaveAttribute('data-variant', 'ghost');
    expect(use).not.toHaveFocus();
    await user.click(use);
    await user.click(screen.getByRole('button', { name: /^Edit suggestion/ }));
    await user.click(screen.getByRole('button', { name: /^Dismiss suggestion/ }));
    expect(calls).toEqual(['use', 'edit', 'reject']);
  });

  it('disables the buttons while busy, and still tells the page when it is pointed at', async () => {
    const user = userEvent.setup();
    const onHighlight = vi.fn();
    renderWithProviders(<AppAiSuggestionCard {...base} {...desk} busy onHighlight={onHighlight} />);
    expect(screen.getByRole('button', { name: /^Use suggestion/ })).toHaveAttribute('aria-disabled', 'true');
    await user.hover(card());
    expect(onHighlight).toHaveBeenCalledWith(true);
  });

  it('has "Show in the request" between the words and the reading; one press shows them in the answer the server named', async () => {
    twoPanes();
    const user = userEvent.setup();
    renderWithProviders(onDesk(<AppAiSuggestionCard {...base} {...desk} />));
    const text = card().textContent ?? '';
    expect(text.indexOf('wait too long')).toBeLessThan(text.indexOf('Show in the request'));
    expect(text.indexOf('Show in the request')).toBeLessThan(text.indexOf("AI's reading"));
    await user.click(within(card()).getByRole('button', { name: /^Show in the request/ }));
    expect(screen.getByTestId('shown')).toHaveTextContent('s1|q.problem');
  });

  it('draws no such button outside the desk\'s providers', () => {
    renderWithProviders(<AppAiSuggestionCard {...base} {...desk} />);
    expect(screen.queryByRole('button', { name: /Show in the request/ })).toBeNull();
  });

  it('words that are gone: one short sentence, no button to show them, and Use is not blocked', () => {
    twoPanes();
    renderWithProviders(onDesk(<AppAiSuggestionCard {...base} {...desk} quote="a sentence that was taken out" />));
    expect(screen.getAllByText('These words are no longer in the request.')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Show in the request/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Use suggestion/ })).not.toHaveAttribute('aria-disabled');
    expect(screen.queryByRole('button', { name: 'Draft again' })).toBeNull();
  });

  it('offers "Draft again" for gone words where a draft may be made', async () => {
    twoPanes();
    const user = userEvent.setup();
    const again = vi.fn();
    renderWithProviders(onDesk(<AppAiSuggestionCard {...base} {...desk} quote="a sentence that was taken out" onDraftAgain={again} />));
    await user.click(screen.getByRole('button', { name: 'Draft again' }));
    expect(again).toHaveBeenCalledOnce();
  });

  it('has no axe violations, with the words found and gone', async () => {
    twoPanes();
    const a = renderWithProviders(onDesk(<AppAiSuggestionCard {...base} {...desk} />));
    expect(await axe(a.container, noContrast)).toHaveNoViolations();
    a.unmount();
    const b = renderWithProviders(onDesk(<AppAiSuggestionCard {...base} {...desk} quote="gone words" onDraftAgain={() => undefined} />));
    expect(await axe(b.container, noContrast)).toHaveNoViolations();
  });
});
