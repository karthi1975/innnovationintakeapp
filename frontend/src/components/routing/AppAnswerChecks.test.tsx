import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { AnswerValue } from '@intake/shared/definitions/types';
import type { AnswerCheck } from '@intake/shared/engine/checks/index';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { AppAnswerChecks } from './AppAnswerChecks.tsx';
import { checkKey, checksHoldReason, checksNow, checksSendLabel, openChecks } from './CheckPageRoutingContext.ts';
import { checkPageRoutingFor } from './checkPageRouting.tsx';

const NO_COLOUR = { rules: { 'color-contrast': { enabled: false } } };
const CHECK: AnswerCheck = {
  questionId: 'route.usesAI',
  answer: 'no',
  suggested: 'yes',
  phrase: 'machine learning',
  quote: 'The vendor says it uses machine learning to rank results.',
  sourceQuestionId: 'strat.problem',
  negatedNearby: false,
};
const ANSWERS: Record<string, AnswerValue> = { 'route.usesAI': 'no', 'strat.problem': CHECK.quote };
const QUESTION = 'Will the solution use artificial intelligence or machine learning?';
const labelOf = IT_REQUEST_DEFINITION.questions.find((q) => q.id === 'route.usesAI')!.label;

function Harness({ check = CHECK, onChange = () => undefined }: { check?: AnswerCheck; onChange?: (id: string) => void }) {
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  return (
    <AppAnswerChecks
      checks={[check]}
      definition={IT_REQUEST_DEFINITION}
      answers={ANSWERS}
      kept={kept}
      onChange={onChange}
      onKeep={(c) => setKept((k) => new Set(k).add(checkKey(c)))}
      onUndo={(c) => setKept((k) => new Set([...k].filter((x) => x !== checkKey(c))))}
    />
  );
}

describe('AppAnswerChecks', () => {
  it('adds no second full stop after a quoted sentence that already ends with one; adds one when it does not', () => {
    const { unmount } = render(<Harness />);
    expect(document.body.textContent).not.toContain('.”.');
    unmount();
    render(<Harness check={{ ...CHECK, quote: 'The vendor says it uses machine learning' }} />);
    expect(screen.getByText(`Your description says “The vendor says it uses machine learning”. You answered No to “${labelOf}”. Is No right?`)).toBeInTheDocument();
  });

  it('quotes the requester\'s sentence, names the question and the answer, and offers two choices', () => {
    render(<Harness />);
    expect(screen.getByRole('heading', { name: 'Check these answers before you send' })).toBeInTheDocument();
    expect(screen.getByText(`Your description says “${CHECK.quote}” You answered No to “${labelOf}”. Is No right?`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Change my answer to: ${labelOf}` })).toHaveTextContent('Change my answer');
    expect(screen.getByRole('button', { name: `No is right for: ${labelOf}` })).toHaveTextContent('No is right');
    expect(screen.getByText('Found by: a keyword in the answer')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 check needs your answer. Send waits until each one has an answer.');
    expect(labelOf).toBe(QUESTION);
  });

  it('words a check softly when the phrase sits after a negation', () => {
    render(<Harness check={{ ...CHECK, negatedNearby: true, quote: 'It does not use machine learning.' }} />);
    expect(screen.getByText('This may already be covered:')).toBeInTheDocument();
    expect(screen.getByText(/your description says “It does not use machine learning\.”, and you answered No to/)).toBeInTheDocument();
  });

  it('Change my answer goes to the question and answers nothing by itself', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.setup().click(screen.getByRole('button', { name: /^Change my answer to/ }));
    expect(onChange).toHaveBeenCalledWith('route.usesAI');
    expect(screen.queryByText(/You kept/)).toBeNull();
  });

  it('keeping the answer says so, moves focus there and offers Undo, which brings the choice back with focus', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: /^No is right/ }));
    const done = screen.getByText(`You kept No for “${labelOf}”. It stays as your answer.`).parentElement!;
    expect(done).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Every check has your answer.');
    expect(screen.queryByRole('button', { name: /^No is right/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Undo/ }));
    expect(screen.getByRole('button', { name: /^No is right/ })).toHaveFocus();
  });

  it('is reachable by keyboard alone', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.tab();
    expect(screen.getByRole('button', { name: /^Change my answer to/ })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: /^No is right/ })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByText(/You kept No/)).toBeInTheDocument();
  });

  it('an AI check says "Found by: AI" with the same wording and the same two choices', () => {
    render(<Harness check={{ ...CHECK, raisedBy: 'ai', phrase: 'ai:route.usesAI' } as AnswerCheck} />);
    expect(screen.getByText('Found by: AI')).toBeInTheDocument();
    expect(screen.queryByText('Found by: a keyword in the answer')).toBeNull();
    expect(screen.getByText(`Your description says “${CHECK.quote}” You answered No to “${labelOf}”. Is No right?`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Change my answer to: ${labelOf}` })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `No is right for: ${labelOf}` })).toBeInTheDocument();
  });

  it('says in a quiet line that a second check is running, or that the AI read failed, and passes axe', async () => {
    const props = { definition: IT_REQUEST_DEFINITION, answers: ANSWERS, kept: new Set<string>(), onChange: () => undefined, onKeep: () => undefined, onUndo: () => undefined };
    const { container, rerender } = render(<AppAnswerChecks {...props} checks={[CHECK]} aiStatus="running" />);
    expect(screen.getByText('A second check with AI is running. You can send now; if it finds something, it will appear here.')).toBeInTheDocument();
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
    rerender(<AppAnswerChecks {...props} checks={[CHECK]} aiStatus="failed" />);
    expect(screen.getByText('We could not check with AI. The word checks still ran.')).toBeInTheDocument();
    rerender(<AppAnswerChecks {...props} checks={[]} aiStatus="running" />);
    expect(screen.getByRole('status')).toHaveTextContent('A second check with AI is running.');
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('shows nothing when there is no check', () => {
    const { container } = render(<AppAnswerChecks checks={[]} definition={IT_REQUEST_DEFINITION} answers={{}} kept={new Set()} onChange={() => undefined} onKeep={() => undefined} onUndo={() => undefined} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('passes axe, open and kept', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness />);
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: /^No is right/ }));
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
  });
});

describe('checks and the check page words', () => {
  const answers = { ...ANSWERS };
  it('finds the check for the real IT request, none for Yes or Unsure, none when the text says nothing', () => {
    expect(checksNow(IT_REQUEST_DEFINITION, answers).map((c) => c.questionId)).toEqual(['route.usesAI']);
    expect(checksNow(IT_REQUEST_DEFINITION, { ...answers, 'route.usesAI': 'yes' })).toEqual([]);
    expect(checksNow(IT_REQUEST_DEFINITION, { ...answers, 'route.usesAI': 'unsure' })).toEqual([]);
    expect(checksNow(IT_REQUEST_DEFINITION, { ...answers, 'strat.problem': 'Badges take days.' })).toEqual([]);
  });

  it('counts the checks left and words the hold reason and the Send label', () => {
    expect(checksHoldReason(0)).toBeUndefined();
    expect(checksHoldReason(1)).toBe('1 check above still needs your answer');
    expect(checksHoldReason(2)).toBe('2 checks above still need your answer');
    expect(checksSendLabel(0)).toBeUndefined();
    expect(checksSendLabel(1)).toBe('Answer 1 check to send');
    expect(checksSendLabel(3)).toBe('Answer 3 checks to send');
    const checks = checksNow(IT_REQUEST_DEFINITION, answers);
    expect(openChecks(checks, new Set())).toHaveLength(1);
    expect(openChecks(checks, new Set([checkKey(checks[0]!)]))).toHaveLength(0);
  });

  it('the check page object holds Send while a check is open and releases it when it is kept; without state it never holds', () => {
    const preview = { domains: IT_REQUEST_DEFINITION.domains, routing: IT_REQUEST_DEFINITION.routing, questions: IT_REQUEST_DEFINITION.questions };
    const key = checkKey(checksNow(IT_REQUEST_DEFINITION, answers)[0]!);
    const open = checkPageRoutingFor(preview, { questions: IT_REQUEST_DEFINITION, kept: new Set() });
    expect(open.holdReason?.(answers)).toBe('1 check above still needs your answer');
    expect(open.sendLabel(answers)).toBe('Answer 1 check to send');
    const done = checkPageRoutingFor(preview, { questions: IT_REQUEST_DEFINITION, kept: new Set([key]) });
    expect(done.holdReason?.(answers)).toBeUndefined();
    expect(done.sendLabel(answers) ?? '').not.toMatch(/^Answer/);
    expect(checkPageRoutingFor(preview).holdReason?.(answers)).toBeUndefined();
  });
});
