/** The governance parts: the decision form of the request's own version, the sentence it records, and what the domains said. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { AnswerValue, Definition, Question } from '@intake/shared/definitions/types';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import { AppDecisionForm } from './AppDecisionForm.tsx';
import { AppDomainSaid } from './AppDomainSaid.tsx';
import { answersToSend, governanceViewId, missingQuestions, missingSentence, shownQuestions } from './decisionForm.ts';
import { decisionSentence, reopenWords } from './restate.ts';

const today = INNOVATION_DEFINITION as unknown as Definition;

/** A definition as it was before D-90: "Approved with conditions", and a conditions box that shows (and is required) only for it. */
const beforeD90 = (): Definition => {
  const d = structuredClone(today);
  const decision = d.questions.find((q) => q.id === 'gov.decision') as Question;
  decision.options = [
    { id: 'approved', label: 'Approved' },
    { id: 'conditions', label: 'Approved with conditions' },
    { id: 'declined', label: 'Declined' },
  ];
  const conditions = {
    id: 'gov.conditions',
    sectionId: 'gov',
    label: 'What are the conditions?',
    type: 'longText',
    groups: [],
    required: true,
    visibleWhen: { eq: [{ answer: 'gov.decision' }, 'conditions'] },
  } as unknown as Question;
  d.questions.push(conditions);
  const view = d.views.find((v) => v.id === 'governanceDecision')!;
  view.questionIds = [...view.questionIds, 'gov.conditions'];
  return d;
};

const wrap = (ui: React.ReactElement) => render(<FluentProvider theme={webLightTheme}>{ui}</FluentProvider>);

function Harness({ definition, start = {} }: { definition: Definition; start?: Record<string, AnswerValue | undefined> }) {
  const [values, setValues] = useState<Record<string, AnswerValue | undefined>>(start);
  return (
    <>
      <AppDecisionForm
        definition={definition}
        viewId={governanceViewId(definition)}
        values={values}
        onChange={(id, v) => setValues((s) => ({ ...s, [id]: v }))}
        today="2026-12-23"
      />
      <output data-testid="sent">{JSON.stringify(answersToSend(definition, governanceViewId(definition), values))}</output>
    </>
  );
}
const sent = () => JSON.parse(screen.getByTestId('sent').textContent ?? '{}') as Record<string, unknown>;

describe("the governance view of the request's own version", () => {
  it('is the view the record step asks to be complete', () => {
    expect(governanceViewId(today)).toBe('governanceDecision');
  });

  it("shows every question of today's version in its order, none chosen, and the date as today", () => {
    wrap(<Harness definition={today} start={{ 'gov.date': '2026-12-23' }} />);
    expect(screen.getByRole('radiogroup', { name: /Which governance body decided/ })).toBeInTheDocument();
    const decision = screen.getByRole('radiogroup', {
      name: /What was the decision/,
    });
    expect(
      within(decision)
        .getAllByRole('radio')
        .map((r) => (r as HTMLInputElement).labels?.[0]?.textContent),
    ).toEqual(['Approved', 'Declined', 'Deferred', 'Needs further investigation']);
    for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
    expect(screen.getByRole('combobox', { name: /When was the decision made/ })).toHaveValue('2026-12-23');
    expect(screen.getByText(/Today, December 23, 2026/)).toBeInTheDocument();
    expect(screen.queryByText(/What are the conditions/)).toBeNull();
  });

  it('draws the conditions box of a version from before D-90 only for "Approved with conditions", and sends what is typed', async () => {
    const user = userEvent.setup();
    const old = beforeD90();
    wrap(<Harness definition={old} />);
    expect(screen.queryByRole('textbox', { name: /What are the conditions/ })).toBeNull();
    expect(within(screen.getByRole('radiogroup', { name: /What was the decision/ })).getByRole('radio', { name: 'Approved with conditions' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Approved with conditions' }));
    await user.type(await screen.findByRole('textbox', { name: /What are the conditions/ }), 'Review in a year.');
    expect(sent()).toMatchObject({
      'gov.decision': 'conditions',
      'gov.conditions': 'Review in a year.',
    });
  });

  it('does not send the old value of a question that is hidden again', async () => {
    const user = userEvent.setup();
    wrap(<Harness definition={beforeD90()} />);
    await user.click(screen.getByRole('radio', { name: 'Approved with conditions' }));
    await user.type(await screen.findByRole('textbox', { name: /What are the conditions/ }), 'Only with audit.');
    await user.click(screen.getByRole('radio', { name: 'Declined' }));
    expect(screen.queryByRole('textbox', { name: /What are the conditions/ })).toBeNull();
    expect(sent()).toEqual({ 'gov.decision': 'declined' });
  });

  it('asks for what the version makes required: the conditions, only once "with conditions" is chosen', () => {
    const old = beforeD90();
    const view = governanceViewId(old);
    expect(
      missingQuestions(old, view, {
        'gov.body': 'eac',
        'gov.decision': 'approved',
        'gov.date': '2026-12-23',
      }),
    ).toEqual([]);
    const missing = missingQuestions(old, view, {
      'gov.body': 'eac',
      'gov.decision': 'conditions',
      'gov.date': '2026-12-23',
    });
    expect(missing.map((q) => q.id)).toEqual(['gov.conditions']);
    expect(shownQuestions(old, view, { 'gov.decision': 'conditions' }).map((q) => q.id)).toContain('gov.conditions');
  });

  it('says what is missing: the outcome first, otherwise the questions by name', () => {
    const view = governanceViewId(today);
    expect(
      missingSentence(
        missingQuestions(today, view, {
          'gov.body': 'eac',
          'gov.date': '2026-12-23',
        }),
      ),
    ).toBe('Choose what was decided.');
    expect(
      missingSentence(
        missingQuestions(today, view, {
          'gov.decision': 'approved',
          'gov.date': '2026-12-23',
        }),
      ),
    ).toBe('Still to answer: Which governance body decided?');
    expect(missingSentence([])).toBeNull();
  });

  it('shows a failed field its own error, and passes axe', async () => {
    const { container } = wrap(
      <AppDecisionForm
        definition={today}
        viewId="governanceDecision"
        values={{ 'gov.date': '2026-12-23' }}
        onChange={() => {}}
        today="2026-12-23"
        errors={{ 'gov.decision': 'Choose what was decided.' }}
      />,
    );
    expect(screen.getByText('Choose what was decided.')).toBeInTheDocument();
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});

describe('the sentence the record button stands on', () => {
  const view = governanceViewId(today);
  const transitions = today.workflow.transitions;
  const base = {
    definition: today,
    viewId: view,
    transitions,
    submitterName: 'Sam Ortiz',
  };

  it("is built from the values that are sent, and the workflow's own facts", () => {
    const answers = {
      'gov.body': 'eac',
      'gov.decision': 'approved',
      'gov.date': '2026-12-23',
    };
    expect(decisionSentence({ ...base, answers })).toBe('Records “Approved” by EAC, December 23, 2026. Sam Ortiz reads it at once. Only an admin can reopen it.');
    expect(Object.keys(answersToSend(today, view, answers))).toEqual(['gov.body', 'gov.decision', 'gov.date']);
  });

  it('changes with each choice', () => {
    expect(
      decisionSentence({
        ...base,
        answers: {
          'gov.body': 'dec',
          'gov.decision': 'furtherInvestigation',
          'gov.date': '2026-01-05',
        },
      }),
    ).toContain('Records “Needs further investigation” by DEC, January 5, 2026.');
    expect(decisionSentence({ ...base, answers: { 'gov.decision': 'deferred' } })).toMatch(/^Records “Deferred”\. Sam Ortiz reads it at once\./);
  });

  it('counts an extra answer of an older version', () => {
    const old = beforeD90();
    const sentence = decisionSentence({
      ...base,
      definition: old,
      answers: {
        'gov.body': 'eac',
        'gov.decision': 'conditions',
        'gov.date': '2026-12-23',
        'gov.conditions': 'x',
      },
    });
    expect(sentence).toContain('Records “Approved with conditions” by EAC, December 23, 2026, with 1 more answer.');
  });

  it('follows the workflow: a record step the submitter does not read, and who may reopen', () => {
    const quiet = structuredClone(transitions);
    const record = quiet.find((t) => t.id === 'recordDecision')!;
    record.reasonVisibleToSubmitter = false;
    quiet.find((t) => t.id === 'reopen')!.roles = ['admin', 'ba'];
    const sentence = decisionSentence({
      ...base,
      transitions: quiet,
      answers: { 'gov.decision': 'approved' },
    });
    expect(sentence).toContain('Sam Ortiz does not read it.');
    expect(sentence).toContain('An admin or a business analyst can reopen it.');
    // On an IT request the same role is the intake coordinator.
    const it = decisionSentence({ ...base, definition: { ...base.definition, workflow: { routingConfirmation: 'none' } }, transitions: quiet, answers: { 'gov.decision': 'approved' } });
    expect(it).toContain('An admin or an intake coordinator can reopen it.');
  });

  it('names who may reopen in words', () => {
    expect(reopenWords(['admin'])).toBe('Only an admin can reopen it.');
    expect(reopenWords([])).toBe('');
  });

  it('says nothing until an outcome is chosen', () => {
    expect(decisionSentence({ ...base, answers: { 'gov.body': 'eac' } })).toBe('');
  });
});

describe('what the IT domains said', () => {
  const peers = [
    {
      domain: 'security',
      label: 'Security',
      status: 'signedOff' as const,
      reviewer: 'Rae Fox',
      signedOffAt: '2026-12-02T09:00:00.000Z',
      comment: 'Fine with the vendor audit.',
    },
    {
      domain: 'legal',
      label: 'Legal',
      status: 'stale' as const,
      reviewer: 'Lena Fox',
    },
    { domain: 'privacy', label: 'Privacy', status: 'awaiting' as const },
  ];
  const doors = [
    {
      requirementId: 'sec-q',
      domain: 'security',
      viewId: 'round2',
      label: 'Security questions',
    },
  ] as never;

  it('shows each domain, its state in words, its comment, who signed and when', () => {
    wrap(<AppDomainSaid peers={peers} doors={doors} answers={{}} definition={today} />);
    const security = screen.getByRole('listitem', { name: /Security/ });
    expect(within(security).getByText('Signed off')).toBeInTheDocument();
    expect(within(security).getByText(/Rae Fox/)).toBeInTheDocument();
    expect(within(security).getByText(/2 December 2026|December 2, 2026/)).toBeInTheDocument();
    expect(within(security).getByText('“Fine with the vendor audit.”')).toBeInTheDocument();
    expect(within(screen.getByRole('listitem', { name: /Legal/ })).getByText('Needs another look')).toBeInTheDocument();
    expect(within(screen.getByRole('listitem', { name: /Privacy/ })).getByText('Waiting for review')).toBeInTheDocument();
  });

  it('keeps the answers of a domain in a fold that is closed to start with', async () => {
    const user = userEvent.setup();
    const q = today.views.find((v) => v.id === 'round2')!.questionIds[0]!;
    const { container } = wrap(<AppDomainSaid peers={peers} doors={doors} answers={{ [q]: 'Yes' }} definition={today} />);
    const fold = screen.getByText(/^Answers/).closest('details')!;
    expect(fold).not.toHaveAttribute('open');
    await user.click(screen.getByText(/^Answers/));
    expect(fold).toHaveAttribute('open');
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});
