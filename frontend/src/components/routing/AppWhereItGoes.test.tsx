// S27: "Where it goes", changed in place. The page owns the answers; the parts only say what a change does.
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { effectiveAnswers } from '@intake/shared/engine/answers/index';
import { computeRouting } from '@intake/shared/engine/routing/index';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { COMPLETE_ROUND1 } from '../../test/fakeSubmissionApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppFormRenderer } from '../renderer/AppFormRenderer.tsx';
import type { FormDefinition } from '../renderer/types.ts';
import { CheckChangesProvider } from './CheckChangesProvider.tsx';
import { useCheckChanges, type CheckChanges } from './checkChangesContext.ts';
import { checkPageRoutingFor } from './checkPageRouting.tsx';
import { AnswerChecksContext, checkKey, CheckPageRoutingContext } from './CheckPageRoutingContext.ts';

type Answers = Record<string, AnswerValue | undefined>;
const DEF = IT_REQUEST_DEFINITION;
/** The same form without page names: only the steps beside the check page differ. */
const FORM: FormDefinition = {
  ...DEF,
  views: DEF.views.map((v) => (v.id === 'round1' ? { ...v, layout: { kind: 'paged', chunkBy: 'pageGroup', outline: 'stepLabel', aiEntry: 'none' } } : v)),
};
const NO_COLOUR = { rules: { 'color-contrast': { enabled: false } } };
const COMPLETE: Answers = {
  'basics.title': 'Badge printing',
  'strat.sponsor': COMPLETE_ROUND1['strat.sponsor'],
  'strat.problem': 'Badges take days.',
  'basics.beneficiaries': 'New staff.',
  'basics.expectedOutcome': 'Badges on day one.',
  'basics.successMeasure': 'Share of badges on day one.',
  'route.existingService': 'yes',
  'route.agreement': 'yes',
  'route.agreementOutsideScope': 'yes',
  'route.newDesign': 'no',
  'route.nonPublicData': 'no',
  'route.application': 'no',
  'route.newProduct': 'no',
  'route.usesAI': 'no',
  'route.safety': 'no',
  'route.effort': 'le80',
};

let seen: CheckChanges | null = null;
let stored: Answers = {};
const saved = vi.fn();
function Spy() {
  const changes = useCheckChanges();
  useEffect(() => {
    seen = changes;
  });
  return null;
}
/** The page: it owns the answers and is the only one that writes them. */
function Page({ initial, inPlace = true }: { initial: Answers; inPlace?: boolean }) {
  const [answers, setAnswers] = useState<Answers>(initial);
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    stored = answers;
  }, [answers]);
  const change = (id: string, v: AnswerValue | undefined) => {
    saved(id, v);
    setAnswers((a) => ({ ...a, [id]: v }));
  };
  return (
    <CheckPageRoutingContext.Provider value={checkPageRoutingFor(DEF, { questions: DEF, kept })}>
      <AnswerChecksContext.Provider value={{ questions: DEF, kept, keep: (c) => setKept(new Set([checkKey(c)])), undo: () => setKept(new Set()) }}>
        <CheckChangesProvider preview={inPlace ? DEF : undefined} definition={FORM} viewId="round1" answers={answers} onChange={change}>
          <Spy />
          <AppFormRenderer definition={FORM} viewId="round1" answers={answers} initialPage={99} onChange={change} onSubmit={() => undefined} submitLabel="Send the request" />
        </CheckChangesProvider>
      </AnswerChecksContext.Provider>
    </CheckPageRoutingContext.Provider>
  );
}
const open = (initial: Answers) => {
  saved.mockClear();
  return { user: userEvent.setup(), ...renderWithProviders(<Page initial={initial} />) };
};
const section = () => screen.getByRole('region', { name: 'Where it goes' });
const domainsShown = () =>
  within(section())
    .queryAllByRole('listitem')
    .map((li) => li.firstElementChild!.textContent);
const live = (words: string) => screen.getAllByRole('status').filter((s) => s.textContent?.includes(words));
const send = () => screen.getByRole('button', { name: /^Send/ });

describe('Where it goes, changed in place', () => {
  it('shows each IT domain with the answers that brought it in, and does not repeat them below', () => {
    open(COMPLETE);
    expect(domainsShown()).toEqual(['Legal']);
    expect(within(section()).getByRole('button', { name: 'New or changed agreement: Yes. Change it' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('heading', { name: 'Your other answers' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Change, Will this request require a new or changed agreement/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Change, Does this request require a new solution/ })).toBeInTheDocument();
    expect(send()).toHaveAccessibleName('Send to 1 IT domain');
  });

  it('says what leaves, keeps focus and the open question where they are, and Undo brings the answer and its follow-up back', async () => {
    const { user } = open(COMPLETE);
    await user.click(screen.getByRole('button', { name: 'New or changed agreement: Yes. Change it' }));
    const editor = screen.getByRole('group', { name: 'Change your answer: New or changed agreement' });
    await user.click(within(editor).getByRole('radio', { name: 'No' }));
    expect(within(editor).getByRole('radio', { name: 'No' })).toHaveFocus();
    expect(editor).toBeInTheDocument();
    expect(within(editor).getByText(/No longer Legal\./)).toBeInTheDocument();
    expect(live('No longer Legal.')).toHaveLength(1);
    expect(send()).toHaveAccessibleName('Send to the intake coordinator');
    await user.click(within(editor).getByRole('button', { name: 'Undo' }));
    expect(stored).toEqual(COMPLETE);
    expect(within(editor).getByRole('radio', { name: 'Yes' })).toHaveFocus();
    expect(live('New or changed agreement: Yes again.')).toHaveLength(1);
    expect(domainsShown()).toEqual(['Legal']);
    expect(send()).toHaveAccessibleName('Send to 1 IT domain');
  });

  it('says so when nothing moves, Done goes back to the answer, and Undo takes back only the last change', async () => {
    const start = { ...COMPLETE, 'route.nonPublicData': 'unsure', 'basics.involvesPHI': 'no' };
    const { user } = open(start);
    expect(domainsShown()).toEqual(['Legal', 'Data', 'Project Management']);
    await user.click(screen.getByRole('button', { name: 'Nonpublic data: Unsure. Change it' }));
    await user.click(within(screen.getByRole('group', { name: /^Change your answer/ })).getByRole('radio', { name: 'Yes' }));
    expect(live('It goes to the same places.')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('button', { name: 'Nonpublic data: Yes. Change it' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'New or changed agreement: Yes. Change it' }));
    const editor = screen.getByRole('group', { name: /^Change your answer/ });
    await user.click(within(editor).getByRole('radio', { name: 'No' }));
    await user.click(within(editor).getByRole('button', { name: 'Undo' }));
    expect(stored['route.nonPublicData']).toBe('yes');
    expect(stored['route.agreementOutsideScope']).toBe('yes');
  });

  it('a question that opens stands under the changed answer, is reported, and Send waits for it', async () => {
    const { user } = open({ ...COMPLETE, 'route.usesAI': 'unsure' });
    await user.click(screen.getByRole('button', { name: 'Artificial intelligence: Unsure. Change it' }));
    const editor = screen.getByRole('group', { name: /^Change your answer/ });
    await user.click(within(editor).getByRole('radio', { name: 'Yes' }));
    const purpose = within(editor).getByRole('textbox', { name: /What would the AI do/ });
    expect(seen!.unanswered.map((m) => m.questionId)).toEqual(['basics.aiPurpose']);
    expect(send()).toHaveAttribute('aria-disabled', 'true');
    await user.type(purpose, 'Rank.');
    expect(seen!.unanswered).toEqual([]);
    expect(send()).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(within(editor).getByRole('button', { name: 'Undo' }));
    expect(stored['route.usesAI']).toBe('unsure');
    expect(stored['basics.aiPurpose']).toBeUndefined();
  });

  it('follow-ups of follow-ups: all shown, all counted, all undone at once', async () => {
    const start = { ...COMPLETE, 'route.nonPublicData': 'no' };
    const { user } = open(start);
    // Changed through the page's own interface, as a part outside the list would.
    act(() => seen!.change('route.nonPublicData', 'yes'));
    expect(seen!.unanswered.map((m) => m.questionId)).toEqual(['basics.involvesPHI']);
    expect(send()).toHaveAttribute('aria-disabled', 'true');
    expect(seen!.domainCount).toBeUndefined();
    expect(within(section()).getByText('1 question still needs an answer.')).toBeInTheDocument();
    const phi = within(section()).getByRole('radiogroup', { name: /patient health information/ });
    await user.click(within(phi).getByRole('radio', { name: 'Yes' }));
    expect(within(phi).getByRole('radio', { name: 'Yes' })).toHaveFocus();
    expect(seen!.unanswered.map((m) => m.questionId)).toEqual(['route.outsideParty', 'basics.phiDetail']);
    expect(send()).toHaveAttribute('aria-disabled', 'true');
    await user.click(within(within(section()).getByRole('radiogroup', { name: /outside the University/ })).getByRole('radio', { name: 'No' }));
    await user.type(within(section()).getByRole('textbox', { name: /What patient or personal information/ }), 'Clinic names.');
    expect(seen!.unanswered).toEqual([]);
    expect(live('Now also Security, Compliance, Data and Project Management.')).toHaveLength(1);
    expect(send()).toHaveAccessibleName('Send to 5 IT domains');
    expect(send()).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(within(section()).getByRole('button', { name: 'Undo' }));
    expect(effectiveAnswers(DEF, stored)).toEqual(effectiveAnswers(DEF, start));
    expect(stored['basics.involvesPHI']).toBeUndefined();
    expect(stored['basics.phiDetail']).toBeUndefined();
    expect(screen.getByRole('heading', { name: 'Where it goes' })).toHaveFocus();
    expect(send()).toHaveAccessibleName('Send to 1 IT domain');
  });

  it('a question left open moves to the top on Done, and the missing list goes to it there', async () => {
    const { user } = open({ ...COMPLETE, 'route.existingService': 'unsure', 'route.universityHosted': 'no', 'route.usesAI': 'unsure' });
    await user.click(screen.getByRole('button', { name: 'Artificial intelligence: Unsure. Change it' }));
    const editor = screen.getByRole('group', { name: /^Change your answer/ });
    await user.click(within(editor).getByRole('radio', { name: 'Yes' }));
    expect(within(editor).getByRole('textbox', { name: /What would the AI do/ })).toBeInTheDocument();
    await user.click(within(editor).getByRole('button', { name: 'Done' }));
    const box = within(section()).getByRole('textbox', { name: /What would the AI do/ });
    await user.click(screen.getByRole('link', { name: /What would the AI do/ }));
    expect(box).toHaveFocus();
    await user.type(box, 'Rank.');
    expect(box).toHaveFocus();
    expect(send()).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('works with the keyboard alone, through every choice, and Done goes to the heading when the line has gone', async () => {
    const { user } = open(COMPLETE);
    screen.getByRole('button', { name: 'New or changed agreement: Yes. Change it' }).focus();
    await user.keyboard('{Enter}');
    const editor = screen.getByRole('group', { name: /^Change your answer/ });
    within(editor).getByRole('radio', { name: 'Yes' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(within(editor).getByRole('radio', { name: 'No' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(within(editor).getByRole('radio', { name: 'Unsure' })).toHaveFocus();
    expect(stored['route.agreement']).toBe('unsure');
    await user.keyboard('{ArrowUp}');
    within(editor).getByRole('button', { name: 'Done' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { name: 'Where it goes' })).toHaveFocus();
    await waitFor(() => expect(domainsShown()).toEqual([]));
    expect(live('No longer Legal.')).toHaveLength(1);
    await user.click(within(section()).getByRole('button', { name: 'Undo' }));
    expect(stored).toEqual(COMPLETE);
  });

  it('never writes on its own: only the page is told, once for each change', async () => {
    const { user } = open(COMPLETE);
    await user.click(screen.getByRole('button', { name: 'New or changed agreement: Yes. Change it' }));
    expect(saved).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole('group', { name: /^Change your answer/ })).getByRole('radio', { name: 'No' }));
    expect(saved.mock.calls).toEqual([['route.agreement', 'no']]);
  });

  it('a check is changed in place too: Send waits until it has an answer, and "Now also AI." is said once', async () => {
    const { user } = open({ ...COMPLETE, 'strat.problem': 'The vendor says it uses machine learning.' });
    expect(screen.getByRole('button', { name: 'Answer 1 check to send' })).toHaveAttribute('aria-disabled', 'true');
    const checks = screen.getByRole('region', { name: 'Check these answers before you send' });
    await user.click(within(checks).getByRole('button', { name: /^Change my answer to/ }));
    await user.click(within(checks).getByRole('radio', { name: 'Yes' }));
    expect(within(checks).getByRole('radio', { name: 'Yes' })).toHaveFocus();
    expect(live('Now also AI and Project Management.')).toHaveLength(1);
    await user.type(within(checks).getByRole('textbox', { name: /What would the AI do/ }), 'Rank.');
    await user.click(within(checks).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('region', { name: 'Check these answers before you send' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Where it goes' })).toHaveFocus();
    expect(send()).toHaveAccessibleName('Send to 3 IT domains');
    await user.click(within(section()).getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Answer 1 check to send' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('without routing rules for the requester the check page is as before', () => {
    renderWithProviders(<Page initial={COMPLETE} inPlace={false} />);
    expect(seen).toBeNull();
    expect(screen.getByRole('heading', { name: 'Check your answers before sending' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Where it goes' })).toBeNull();
  });

  it('has no axe violations closed, open and after a change', async () => {
    const { user, container } = open({ ...COMPLETE, 'route.usesAI': 'unsure' });
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Artificial intelligence: Unsure. Change it' }));
    await user.click(within(screen.getByRole('group', { name: /^Change your answer/ })).getByRole('radio', { name: 'Yes' }));
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
  });
});

describe('the number on the button', () => {
  /** As `currentRouting` in the backend's routingState.ts runs it at Send, when no person has decided anything yet. */
  const server = (answers: Answers) => computeRouting(DEF, { answers: effectiveAnswers(DEF, answers) });

  it.each(DEF.routing.examples.map((e) => [e.id, e] as const))('equals what the server routes: %s', (_, ex) => {
    renderWithProviders(<Page initial={ex.answers} />);
    const routed = server(ex.answers).routedDomains;
    if (!ex.overrides) expect([...routed].sort()).toEqual([...ex.expectRouted].sort());
    expect(seen!.domainCount).toBe(routed.length);
    expect(seen!.rows.map((r) => r.domain)).toEqual(routed);
    expect(domainsShown()).toHaveLength(routed.length);
    const label = routed.length === 0 ? 'Send to the intake coordinator' : `Send to ${routed.length} IT domain${routed.length === 1 ? '' : 's'}`;
    // The examples carry only routing answers, so other questions are missing; a check may stand before the number.
    expect(checkPageRoutingFor(DEF).sendLabel(effectiveAnswers(DEF, ex.answers))).toBe(label);
  });
});
