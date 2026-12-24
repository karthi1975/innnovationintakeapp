// AppDoorQuestions on the review desk (ARCH-evidence-desk T13): the AI button and its status in one row, the drafted answer under its
// box in the one AI look with "Show in the request", and the quiet frame. Without `look="desk"` it is what the coordinator page draws.
// Typed text survives a draft arriving, a draft being dismissed and a re-read.
import type { DoorRequirementView } from '@intake/shared/api/doors';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { DoorSuggestion } from '../../services/doorService.ts';
import { requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { workspaceDefinition } from '../../test/fakeWorkspaceApi.ts';
import { has } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { mediaQuery } from '../../theme/density.ts';
import { EvidenceProvider, RequestTextProvider, useEvidence } from '../evidence/index.ts';
import type { AppAiTaskState } from '../submission/AppAiTaskStatus.tsx';
import { AppDoorQuestions } from './index.ts';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const def = withDoorView(workspaceDefinition(), 'sectioned');
const allowed = { allowed: true, reasons: [] };
const req = (extra: Partial<DoorRequirementView> = {}) =>
  requirementView({ requirementId: 'data.intake', kind: 'questions', label: 'Data intake', viewId: 'doorv', actions: { saveAnswers: allowed, aiDraft: allowed }, ...extra });
const draftOf = (extra: Partial<DoorSuggestion> = {}): DoorSuggestion => ({
  id: 's1',
  requirementId: 'data.intake',
  questionId: 'dq.a',
  value: 'Admissions tables',
  quote: 'wait too long',
  status: 'pending',
  quoteQuestionId: 'strat.problem',
  ...extra,
});
const answers = { 'strat.problem': 'Staff wait too long for a badge.' };
type Props = Parameters<typeof AppDoorQuestions>[0];

function Shown() {
  const ev = useEvidence();
  return <p data-testid="shown">{ev?.active ? `${ev.active.claimId}|${ev.active.questionId ?? ''}` : 'none'}</p>;
}
const providers = (ui: React.ReactElement) => (
  <RequestTextProvider answers={[{ questionId: 'strat.problem', label: 'What problem?', text: answers['strat.problem'] }]}>
    <EvidenceProvider>
      <Shown />
      {ui}
    </EvidenceProvider>
  </RequestTextProvider>
);
const twoPanes = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === mediaQuery.desk, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
afterEach(() => vi.unstubAllGlobals());

function props(extra: Partial<Props> = {}, task: AppAiTaskState = { state: 'notStarted' }, suggestions: DoorSuggestion[] = []): Props {
  return {
    requirement: req(),
    definition: def as unknown as Props['definition'],
    viewId: 'doorv',
    answers,
    answerRevs: {},
    audience: 'staff',
    onSave: vi.fn().mockResolvedValue({ savedQuestionIds: [], answerRevs: {}, answersVersion: 2, requirement: req() }),
    onReload: vi.fn().mockResolvedValue(undefined),
    ai: { suggestions, task, onRequest: vi.fn(), onDecide: vi.fn().mockResolvedValue({ answerRevs: {} }) },
    ...extra,
  };
}
const show = (p: Props, desk: boolean) => renderWithProviders(providers(<AppDoorQuestions {...p} {...(desk ? { look: 'desk' as const } : {})} />));
const box = () => screen.getByRole('textbox', { name: /Which tables are needed/ });

describe('AppDoorQuestions look="desk": the AI row', () => {
  it('puts the quiet button and its status in one row, as plain words and not a bar', () => {
    show(props({}, { state: 'done', count: 1, found: 1 }, [draftOf()]), true);
    const button = screen.getByRole('button', { name: 'Draft answers with AI' });
    expect(button).toHaveAttribute('data-variant', 'ghost');
    const status = screen.getByText('1 suggestion is ready to check.');
    expect(button.parentElement).toContainElement(status);
    expect(document.querySelector('.fui-MessageBar, .fui-Spinner')).toBeNull();
  });

  it('the row starts what is beside the button at the button\'s top: the first line of a message (top), so a failure stands on the button\'s own line', () => {
    show(props({}, { state: 'failed', cause: 'It did not answer.' }, []), true);
    const row = screen.getByRole('button', { name: 'Draft answers with AI' }).parentElement!;
    expect(has(row, 'align-items', 'flex-start')).toBe(true);
  });

  it('says what is happening in the row, and a failure in the row with a quiet Try again', async () => {
    const p = props({}, { state: 'failed', cause: 'The AI service took too long.' });
    show(p, true);
    const alert = screen.getByRole('alert');
    expect(screen.getByRole('button', { name: 'Draft answers with AI' }).parentElement).toContainElement(alert);
    await userEvent.setup().click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(p.ai?.onRequest).toHaveBeenCalledOnce();
  });

  it('says the brief is below when no answer could be drafted', () => {
    show(props({}, { state: 'done', count: 0, found: 0, extras: 2 }), true);
    expect(screen.getByText('No answer could be drafted. The brief is below.')).toBeInTheDocument();
  });

  it('without the look: the button is outlined and the status is the bar below it, as today', () => {
    show(props({}, { state: 'done', count: 1, found: 1 }, [draftOf()]), false);
    expect(screen.getByRole('button', { name: 'Draft answers with AI' })).toHaveAttribute('data-variant', 'secondary');
    const status = screen.getByText('1 suggestion is ready to check.');
    expect(screen.getByRole('button', { name: 'Draft answers with AI' }).parentElement).not.toContainElement(status);
    expect(document.querySelector('.fui-MessageBar')).not.toBeNull();
  });
});

describe('AppDoorQuestions look="desk": the drafted answer', () => {
  it('is under its box, in the AI look, with the words from this request and "Show in the request"', async () => {
    twoPanes();
    const user = userEvent.setup();
    show(props({}, { state: 'done', count: 1, found: 1 }, [draftOf()]), true);
    const card = screen.getByRole('group', { name: 'AI draft for: Which tables are needed?' });
    expect(Boolean(box().compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(card).toHaveAttribute('data-ai-state', 'draft');
    expect(within(card).getByText(/^From this request/)).toBeInTheDocument();
    expect(card.textContent).not.toMatch(/From your idea/);
    await user.click(within(card).getByRole('button', { name: /^Show in the request/ }));
    expect(screen.getByTestId('shown')).toHaveTextContent('s1|strat.problem');
  });

  it('Use is outlined: the desk\'s only red button is Sign off', () => {
    show(props({}, { state: 'done', count: 1, found: 1 }, [draftOf()]), true);
    const card = screen.getByRole('group', { name: /AI draft for/ });
    for (const b of within(card).getAllByRole('button')) expect(['secondary', 'ghost']).toContain(b.getAttribute('data-variant'));
    expect(within(card).getByRole('button', { name: /^Use suggestion/ })).toHaveAttribute('data-variant', 'secondary');
  });

  it('Use still asks for the draft to be accepted, and Dismiss to be rejected', async () => {
    const user = userEvent.setup();
    const p = props({}, { state: 'done', count: 1, found: 1 }, [draftOf()]);
    show(p, true);
    await user.click(screen.getByRole('button', { name: /^Dismiss suggestion/ }));
    expect(p.ai?.onDecide).toHaveBeenCalledWith('s1', expect.objectContaining({ decision: 'reject' }));
  });

  it('gone words: says so, and offers "Draft again" only where a draft may be made', async () => {
    twoPanes();
    const user = userEvent.setup();
    const p = props({}, { state: 'done', count: 1, found: 1 }, [draftOf({ quote: 'a sentence that was taken out' })]);
    const a = show(p, true);
    expect(screen.getByText('These words are no longer in the request.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Draft again' }));
    expect(p.ai?.onRequest).toHaveBeenCalledOnce();
    a.unmount();
    const off = props({ requirement: req({ actions: { saveAnswers: allowed, aiDraft: { allowed: false, reasons: ['Not now.'] } } }) }, { state: 'done', count: 1, found: 1 }, [draftOf({ quote: 'gone words' })]);
    show(off, true);
    expect(screen.queryByRole('button', { name: 'Draft again' })).toBeNull();
  });

  it('without the look: the same card as today, with nothing of the desk, even inside the providers', () => {
    twoPanes();
    show(props({}, { state: 'done', count: 1, found: 1 }, [draftOf()]), false);
    expect(screen.getByRole('group', { name: 'AI suggestion for: Which tables are needed?' })).toBeInTheDocument();
    expect(screen.getByText('From your idea:')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Show in the request/ })).toBeNull();
  });
});

describe('AppDoorQuestions look="desk": the frame and the saving line', () => {
  it('says "Saved when you leave the box." where saves are final; "Saved as you go." without the look', () => {
    const final = { requirement: req({ answersFinalOnSave: true }) };
    const a = show(props(final), true);
    expect(screen.getByText('Saved when you leave the box. Only staff can read these answers.')).toBeInTheDocument();
    a.unmount();
    show(props(final), false);
    expect(screen.getByText('Saved as you go. Only staff can read these answers.')).toBeInTheDocument();
  });

  it('draws the quiet frame (earlier answers after the questions) and keeps "Do not enter patient details."', () => {
    show(props(), true);
    expect(screen.getByRole('region', { name: 'Earlier answers' })).toBeInTheDocument();
    expect(screen.getAllByText('Do not enter patient details.').length).toBeGreaterThan(0);
  });

  it('without the look there is no "Earlier answers" region', () => {
    show(props(), false);
    expect(screen.queryByRole('region', { name: 'Earlier answers' })).toBeNull();
  });
});

describe('AppDoorQuestions look="desk": typed text survives', () => {
  type Server = { suggestions: DoorSuggestion[]; answers: Record<string, AnswerValue> };
  function mount() {
    let setServer: (s: Server) => void = () => undefined;
    function Host() {
      const [server, set] = useState<Server>({ suggestions: [], answers: { ...answers } });
      useEffect(() => {
        setServer = set;
      }, [set]);
      const base = props({ answers: server.answers }, { state: 'done', count: server.suggestions.length, found: server.suggestions.length }, server.suggestions);
      return providers(<AppDoorQuestions {...base} look="desk" />);
    }
    renderWithProviders(<Host />);
    return { server: (s: Server) => act(async () => setServer(s)) };
  }

  it('a draft arriving, a re-read of the answers, and a draft dismissed keep the same box, its text and its place', async () => {
    const user = userEvent.setup();
    const host = mount();
    const other = screen.getByRole('textbox', { name: /How long is access needed/ }) as HTMLInputElement;
    await user.type(other, 'six months');
    await host.server({ suggestions: [draftOf()], answers: { ...answers } });
    expect(screen.getByRole('textbox', { name: /How long is access needed/ })).toBe(other);
    expect(other).toHaveValue('six months');
    await host.server({ suggestions: [draftOf()], answers: { ...answers, 'strat.problem': 'Staff wait too long for a badge. Edited.' } });
    expect(screen.getByRole('textbox', { name: /How long is access needed/ })).toBe(other);
    expect(other).toHaveValue('six months');
    await user.click(screen.getByRole('button', { name: /^Dismiss suggestion/ }));
    expect(other).toHaveValue('six months');
    expect(screen.getByRole('textbox', { name: /How long is access needed/ })).toBe(other);
  });

  it('has no axe violations with a draft, its words gone and the status in the row', async () => {
    twoPanes();
    const { container } = show(props({}, { state: 'done', count: 1, found: 1 }, [draftOf({ quote: 'gone words' })]), true);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
