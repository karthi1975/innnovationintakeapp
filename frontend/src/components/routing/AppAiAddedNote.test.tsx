import type { AiRoutingCheckView } from '@intake/shared/api/workspace';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppAiAddedNote, AppAiAddedReason, aiCheckLine } from './AppAiAddedNote.tsx';

const evidence = [
  { quote: 'the vendor will host it and wants us to accept their terms', sourceQuestionId: 'strat.problem', sourceLabel: 'What problem does this solve?' },
  { quote: 'we will sign a yearly contract', sourceQuestionId: 'fit.value', sourceLabel: 'What value does it bring?' },
];
const ai = { jobId: 'j1', criterionId: 'legal.agreement', criterionShort: 'A new agreement is needed outside an existing service.', evidence, inference: 'The vendor terms need a legal read.', confidence: 'strong' as const };
const noContrast = { rules: { 'color-contrast': { enabled: false } } };

describe('AppAiAddedReason: the three parts, in order', () => {
  it('shows each quote with the question it answers, then the AI sentence marked as written by AI, then the criterion', async () => {
    const { container } = renderWithProviders(<AppAiAddedReason evidence={evidence} inference={ai.inference} criterionShort={ai.criterionShort} />);
    const text = container.textContent ?? '';
    expect(text).toContain('The request says, for “What problem does this solve?”: “the vendor will host it and wants us to accept their terms”');
    expect(text).toContain('The request says, for “What value does it bring?”: “we will sign a yearly contract”');
    expect(text).toContain("AI's reading: The vendor terms need a legal read. (written by AI)");
    expect(text).toContain('Why that routes here: A new agreement is needed outside an existing service.');
    expect(text.indexOf('yearly contract')).toBeLessThan(text.indexOf("AI's reading"));
    expect(text.indexOf("AI's reading")).toBeLessThan(text.indexOf('Why that routes here:'));
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('AppAiAddedNote: the coordinator\'s row', () => {
  it('one line with the first quote and the criterion; "Why" holds all three parts and the quote count, with no extra control to read it', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<AppAiAddedNote ai={ai} />);
    expect(screen.getByText('“the vendor will host it and wants us to accept their terms” → A new agreement is needed outside an existing service.')).toBeInTheDocument();
    const why = screen.getByText('Why', { selector: 'summary span' }).closest('details') as HTMLDetailsElement;
    expect(why.open).toBe(false);
    expect(within(why).getByText('Evidence: 2 quotes')).toBeInTheDocument();
    expect(within(why).getByText(/written by AI/)).toBeInTheDocument();
    await user.tab();
    expect(document.activeElement?.tagName).toBe('SUMMARY');
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('says one quote in the singular', () => {
    renderWithProviders(<AppAiAddedNote ai={{ ...ai, evidence: evidence.slice(0, 1) }} />);
    expect(screen.getByText('Evidence: 1 quote')).toBeInTheDocument();
  });

  it('while the IT domains review, says how to take it off; in triage it says nothing of the kind (the row has its own Remove)', () => {
    renderWithProviders(<AppAiAddedNote ai={ai} reviewing />);
    expect(screen.getByText('To take it off, the domain flags it as misrouted.')).toBeInTheDocument();
    cleanup();
    renderWithProviders(<AppAiAddedNote ai={ai} />);
    expect(screen.queryByText(/flags it as misrouted/)).toBeNull();
  });
});

describe('aiCheckLine: the status line, in plain words', () => {
  const check = (state: AiRoutingCheckView['state'], added: { domain: string; label: string }[] = []): AiRoutingCheckView => ({ state, at: '2026-12-16T10:00:00.000Z', added });
  it('names the domains the AI added', () => {
    expect(aiCheckLine(check('added', [{ domain: 'data', label: 'Data' }]))).toBe('AI added Data after reading the request.');
    expect(aiCheckLine(check('added', [{ domain: 'data', label: 'Data' }, { domain: 'ai', label: 'AI' }]))).toBe('AI added Data and AI after reading the request.');
    expect(aiCheckLine(check('added', [{ domain: 'data', label: 'Data' }, { domain: 'ai', label: 'AI' }, { domain: 'legal', label: 'Legal' }]))).toBe('AI added Data, AI and Legal after reading the request.');
    expect(aiCheckLine(check('added'))).toBe('AI added an IT domain after reading the request.');
  });
  it('says when it added nothing', () => expect(aiCheckLine(check('none'))).toBe('AI read the request and added no IT domain.'));
  it('says when it could not check, for a failure and for a conflict', () => {
    expect(aiCheckLine(check('failed'))).toBe('AI could not check this request. It is routed by the answers alone.');
    expect(aiCheckLine(check('conflict'))).toBe('AI could not check this request. It is routed by the answers alone.');
  });
  it('uses the server\'s line, which describes the request as it stands now (D2)', () => {
    const line = 'AI added Legal after reading the request; the latest check could not finish.';
    expect(aiCheckLine({ ...check('failed'), line })).toBe(line);
    expect(aiCheckLine({ ...check('none'), line: null })).toBeNull();
  });
  it('says nothing when the check was skipped (nothing changed, or the request had moved on) or when no check ran', () => {
    expect(aiCheckLine(check('skipped'))).toBeNull();
    expect(aiCheckLine(undefined)).toBeNull();
  });
});
