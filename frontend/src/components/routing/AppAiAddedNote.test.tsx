import type { AiRoutingCheckView } from '@intake/shared/api/workspace';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { rulesFor } from '../../test/cssOf.ts';
import { EvidenceProvider, RequestTextProvider, useEvidence, type RequestAnswer } from '../evidence/index.ts';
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
    expect(text).toContain('Written by AI, not checked');
    expect(text).toContain("AI's reading: The vendor terms need a legal read.");
    expect(text).not.toContain('(written by AI)');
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
    expect(within(why).getByText('Written by AI, not checked')).toBeInTheDocument();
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

const ANSWERS: RequestAnswer[] = [
  { questionId: 'strat.problem', label: 'What problem does this solve?', text: 'The vendor will host it and wants us to accept their terms, every year.' },
  { questionId: 'fit.value', label: 'What value does it bring?', text: 'We will sign a yearly contract.' },
];

function ActiveProbe() {
  const ev = useEvidence();
  return <p data-testid="active">{ev?.active ? `${ev.active.claimId}|${ev.active.questionId}|${ev.active.quote}` : 'none'}</p>;
}

const onPage = (ui: React.ReactElement, answers: RequestAnswer[] = ANSWERS) =>
  renderWithProviders(
    <main>
      <RequestTextProvider answers={answers}>
        <EvidenceProvider>
          <ActiveProbe />
          {ui}
        </EvidenceProvider>
      </RequestTextProvider>
    </main>,
  );

describe('the AI\'s sentence is drawn as unchecked AI text (ADR-E2)', () => {
  it('has a dotted edge and the words "Written by AI, not checked" in place of "(written by AI)", and draws no icon', () => {
    const { container } = renderWithProviders(<AppAiAddedReason evidence={evidence} inference={ai.inference} criterionShort={ai.criterionShort} />);
    const box = screen.getByRole('group', { name: 'Written by AI for: why it was added' });
    expect(within(box).getByText('Written by AI, not checked')).toBeInTheDocument();
    expect(rulesFor(box).map((r) => r.css).join(';')).toMatch(/border-top-style:\s*dotted/);
    expect(box).toHaveTextContent("AI's reading: The vendor terms need a legal read.");
    expect(box.querySelector('svg')).toBeNull();
    expect(container.textContent).not.toMatch(/\(written by AI\)/i);
    // The requester's words and the rule are not inside the AI's box.
    expect(box).not.toHaveTextContent('yearly contract');
    expect(box).not.toHaveTextContent('Why that routes here');
  });
});

describe('each quote has "Show in the request" (ADR-E3)', () => {
  it('draws one button per quote, named with its question, and a press shows that quote', async () => {
    const user = userEvent.setup();
    const { container } = onPage(<AppAiAddedReason evidence={evidence} inference={ai.inference} criterionShort={ai.criterionShort} />);
    const buttons = screen.getAllByRole('button', { name: /^Show in the request:/ });
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Show in the request: What problem does this solve?',
      'Show in the request: What value does it bring?',
    ]);
    await user.click(buttons[1]!);
    expect(screen.getByTestId('active')).toHaveTextContent(/\|fit\.value\|we will sign a yearly contract$/);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('keeps each button next to its own quote: quote, then button, then the next quote', () => {
    const { container } = onPage(<AppAiAddedReason evidence={evidence} inference={ai.inference} criterionShort={ai.criterionShort} />);
    const text = container.textContent ?? '';
    const names = [...container.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
    expect(names).toHaveLength(2);
    const order = [text.indexOf('accept their terms'), text.indexOf('Show in the request', 0), text.indexOf('yearly contract')];
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order[0]).toBeLessThan(order[1]!);
    expect(order[1]).toBeLessThan(order[2]!);
  });

  it('finds the words when the quote has no question id, by its question label and then by the words', () => {
    const noId = [
      { quote: 'we will sign a yearly contract', sourceLabel: 'What value does it bring?' },
      { quote: 'the vendor will host it', sourceLabel: 'A label that is not on this page' },
    ];
    onPage(<AppAiAddedReason evidence={noId} inference={ai.inference} criterionShort={ai.criterionShort} />);
    expect(screen.getAllByRole('button', { name: /^Show in the request:/ }).map((b) => b.getAttribute('aria-label'))).toEqual([
      'Show in the request: What value does it bring?',
      'Show in the request: What problem does this solve?',
    ]);
  });

  it('says "These words are no longer in the request." once per quote, and draws no button, when the words are gone', async () => {
    const { container } = onPage(<AppAiAddedReason evidence={evidence} inference={ai.inference} criterionShort={ai.criterionShort} />, [{ questionId: 'strat.problem', label: 'What problem does this solve?', text: 'Changed answer.' }, { questionId: 'fit.value', label: 'What value does it bring?', text: 'Changed answer too.' }]);
    expect(screen.getAllByText('These words are no longer in the request.')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Show in the request/ })).toBeNull();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('draws nothing extra outside the two providers, so the coordinator page reads as it does today', () => {
    const { container } = renderWithProviders(<AppAiAddedReason evidence={evidence} inference={ai.inference} criterionShort={ai.criterionShort} />);
    expect(container.querySelector('button')).toBeNull();
    expect(container.textContent).not.toContain('no longer in the request');
  });

  it('is in the coordinator row\'s "Why" too', () => {
    onPage(<AppAiAddedNote ai={ai} />);
    expect(screen.getAllByRole('button', { name: /^Show in the request:/ })).toHaveLength(2);
  });
});

describe('look="desk": the first quote in view, the rest in a fold (ADR-E9)', () => {
  const long = `${'the vendor will host the whole service and wants us to accept their terms '.repeat(3)}and we have not read them.`;
  const longAnswers: RequestAnswer[] = [{ questionId: 'strat.problem', label: 'What problem does this solve?', text: long }, ANSWERS[1]!];
  const longEvidence = [{ quote: long, sourceQuestionId: 'strat.problem', sourceLabel: 'What problem does this solve?' }, evidence[1]!];
  const occurrences = (text: string, part: string): number => text.split(part).length - 1;

  it('a quote of 150 characters or fewer is shown whole, in the open, and not repeated in the fold', () => {
    const { container } = onPage(<AppAiAddedReason look="desk" evidence={evidence} inference={ai.inference} criterionShort={ai.criterionShort} />);
    const fold = container.querySelector('details')!;
    expect(fold.open).toBe(false);
    expect(within(fold).getByText("Read the AI's reason", { selector: 'summary span' })).toBeInTheDocument();
    const open = container.textContent!.replace(fold.textContent!, '');
    expect(open).toContain('“the vendor will host it and wants us to accept their terms”');
    expect(occurrences(container.textContent!, evidence[0]!.quote)).toBe(1);
    // The question is on the line above the quote.
    expect(open).toContain('What problem does this solve?');
    expect(open.indexOf('What problem does this solve?')).toBeLessThan(open.indexOf('the vendor will host it'));
    // The rest, the AI's reading and the rule are in the fold.
    expect(fold).toHaveTextContent('we will sign a yearly contract');
    expect(fold).toHaveTextContent("AI's reading: The vendor terms need a legal read.");
    expect(fold).toHaveTextContent('Written by AI, not checked');
    expect(fold).toHaveTextContent('Why that routes here: A new agreement is needed outside an existing service.');
    expect(open).not.toContain('Why that routes here');
  });

  it('a longer quote is cut after a whole word at 150 characters with "…" in the open, and the fold starts with all of it', () => {
    const { container } = onPage(<AppAiAddedReason look="desk" evidence={longEvidence} inference={ai.inference} criterionShort={ai.criterionShort} />, longAnswers);
    const fold = container.querySelector('details')!;
    const open = container.textContent!.replace(fold.textContent!, '');
    const shown = /“([^”]*…)”/.exec(open)?.[1];
    expect(shown).toBeDefined();
    const body = shown!.slice(0, -1);
    expect(body.length).toBeLessThanOrEqual(150);
    expect(long.startsWith(body)).toBe(true);
    // After a whole word: the next character in the full quote is a space, or the cut is at the end of a word.
    expect(long[body.length]).toBe(' ');
    // The fold starts with all of it, and it is whole exactly once on the page.
    expect(fold.textContent!.indexOf(long)).toBeGreaterThanOrEqual(0);
    expect(fold.textContent!.indexOf(long)).toBeLessThan(fold.textContent!.indexOf('we will sign a yearly contract'));
    expect(occurrences(container.textContent!, long)).toBe(1);
  });

  it('"Show in the request" for the first quote is in the open and marks the whole quote; the others are in the fold', async () => {
    const user = userEvent.setup();
    const { container } = onPage(<AppAiAddedReason look="desk" evidence={longEvidence} inference={ai.inference} criterionShort={ai.criterionShort} />, longAnswers);
    const fold = container.querySelector('details')!;
    const first = screen.getByRole('button', { name: 'Show in the request: What problem does this solve?' });
    expect(fold.contains(first)).toBe(false);
    expect(fold.contains(screen.getByRole('button', { name: 'Show in the request: What value does it bring?' }))).toBe(true);
    await user.click(first);
    expect(screen.getByTestId('active').textContent).toBe(`${screen.getByTestId('active').textContent!.split('|')[0]}|strat.problem|${long}`);
  });

  it('keyboard order: the first quote\'s button, then the fold', async () => {
    const user = userEvent.setup();
    const { container } = onPage(<AppAiAddedReason look="desk" evidence={evidence} inference={ai.inference} criterionShort={ai.criterionShort} />);
    await user.tab();
    expect(document.activeElement).toHaveAccessibleName('Show in the request: What problem does this solve?');
    await user.tab();
    expect(document.activeElement?.tagName).toBe('SUMMARY');
    expect(container.querySelector('details')!.contains(document.activeElement)).toBe(true);
  });

  it('with one quote, says nothing extra: the fold holds the AI\'s reading and the rule', () => {
    const { container } = onPage(<AppAiAddedReason look="desk" evidence={evidence.slice(0, 1)} inference={ai.inference} criterionShort={ai.criterionShort} />);
    expect(container.querySelector('details')).toHaveTextContent("AI's reading");
    expect(occurrences(container.textContent!, evidence[0]!.quote)).toBe(1);
  });

  it('without the opt-in nothing is folded: everything is in the open, as before', () => {
    const { container } = onPage(<AppAiAddedReason evidence={evidence} inference={ai.inference} criterionShort={ai.criterionShort} />);
    expect(container.querySelector('details')).toBeNull();
  });

  it('has no axe violations, closed and open', async () => {
    const user = userEvent.setup();
    const { container } = onPage(<AppAiAddedReason look="desk" evidence={longEvidence} inference={ai.inference} criterionShort={ai.criterionShort} />, longAnswers);
    expect(await axe(container, noContrast)).toHaveNoViolations();
    await user.click(screen.getByText("Read the AI's reason"));
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
