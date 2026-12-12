import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { INNOVATION_DEFINITION, ROUND1_VIEW_ID } from '@intake/shared/definitions/seed/index';
import type { AnswerValue } from '@intake/shared/definitions/types';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { useEffect, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { has, rulesFor } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppFormRenderer } from '../renderer/AppFormRenderer.tsx';
import type { QuestionMeta } from '../renderer/types.ts';
import { GuidedLayout, GuidedLayoutContext } from './GuidedLayout.tsx';

// Ids are test data here; the component itself holds none.
const TITLE = 'basics.title';
const PROBLEM = 'strat.problem';
const DESC = 'basics.description';
const WHO = 'basics.beneficiaries';
const SPONSOR = 'strat.sponsor';
const USES_AI = 'basics.usesAI';
const AI_PURPOSE = 'basics.aiPurpose';
const PHI = 'basics.involvesPHI';
const NO_COLOUR = { rules: { 'color-contrast': { enabled: false } } };

const FULL: AnswerMap = {
  [TITLE]: 'Faster triage',
  [PROBLEM]: 'Long waits',
  [DESC]: 'A tool that sorts requests.',
  [WHO]: 'Nurses',
  [SPONSOR]: { displayName: 'Dr A', manual: true },
  [USES_AI]: false,
  [PHI]: false,
};
const without = (m: AnswerMap, ...ids: string[]): AnswerMap => Object.fromEntries(Object.entries(m).filter(([k]) => !ids.includes(k)));

const handle = { bump: () => {}, setAnswers: null as ((m: AnswerMap) => void) | null };
const bump = (): void => handle.bump();
const setAnswersFromOutside = (m: AnswerMap): void => handle.setAnswers?.(m);

function Harness({ initial = {}, suggestions = [] }: { initial?: AnswerMap; suggestions?: string[] }) {
  const [answers, setAnswers] = useState<AnswerMap>(initial);
  const [settleKey, setKey] = useState(0);
  useEffect(() => {
    handle.bump = () => setKey((k) => k + 1);
    handle.setAnswers = setAnswers;
  }, []);
  const meta: Record<string, QuestionMeta> = Object.fromEntries(suggestions.map((id) => [id, { suggestion: { text: `AI says ${id}` } }]));
  return (
    <GuidedLayoutContext.Provider value={{ settleKey }}>
      <label>
        Idea box
        <input />
      </label>
      <AppFormRenderer
        definition={INNOVATION_DEFINITION}
        viewId={ROUND1_VIEW_ID}
        answers={answers}
        meta={meta}
        layout={GuidedLayout}
        embedded
        suggestionSlot={(q) => <div>{`Suggestion card ${q.id}`}</div>}
        onChange={(id, v: AnswerValue | undefined) =>
          setAnswers((a) => {
            const n = { ...a };
            if (v === undefined) delete n[id];
            else n[id] = v;
            return n;
          })
        }
      />
    </GuidedLayoutContext.Provider>
  );
}

const ids = (c: HTMLElement): (string | undefined)[] => Array.from(c.querySelectorAll<HTMLElement>('[data-question-id]')).map((e) => e.dataset['questionId']);
const titleBox = () => screen.getByRole('textbox', { name: /short title/ });
const nextText = () => screen.getByText(/^Next: /).textContent;

describe('GuidedLayout with the real seed', () => {
  it('lists every visible question in view order with no section headings, and marks Next', () => {
    const { container } = renderWithProviders(<Harness />);
    expect(ids(container)).toEqual([TITLE, PROBLEM, DESC, WHO, SPONSOR, USES_AI, PHI, 'basics.ideaNarrative']);
    expect(screen.queryAllByRole('heading')).toHaveLength(0);
    expect(nextText()).toBe('Next: What is a short title for your idea?');
    const current = container.querySelectorAll('[aria-current="step"]');
    expect(current).toHaveLength(1);
    expect(current[0]?.querySelector(`[data-question-id="${TITLE}"]`)).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Go to next question' })).toBeInTheDocument();
  });

  it('says when the next question has an AI suggestion to check, and renders the suggestion slot', () => {
    renderWithProviders(<Harness initial={{ [TITLE]: 'x' }} suggestions={[TITLE]} />);
    expect(nextText()).toBe('Next: What is a short title for your idea? (AI suggestion to check)');
    expect(screen.getByText(`Suggestion card ${TITLE}`)).toBeInTheDocument();
  });

  it('folds answered questions when the page opens, to one line with provenance-free Change', () => {
    renderWithProviders(<Harness initial={{ [TITLE]: 'Faster triage', [PROBLEM]: 'Long waits' }} />);
    expect(screen.queryByRole('textbox', { name: /short title/ })).toBeNull();
    expect(screen.getByText('Faster triage')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change Title' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change Problem' })).toBeInTheDocument();
    expect(nextText()).toBe('Next: Describe your idea in a few sentences.');
  });

  it('Go to next question folds, opens that question\'s help and puts the cursor in its field', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<Harness initial={{ [TITLE]: 'Faster triage' }} />);
    // the person has typed a problem; it stays open until a settle
    await user.type(screen.getByRole('textbox', { name: /What problem/ }), 'Waits');
    expect(screen.queryByRole('button', { name: 'Change Problem' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Go to next question' }));
    expect(screen.getByRole('button', { name: 'Change Problem' })).toBeInTheDocument();
    const desc = screen.getByRole('textbox', { name: /Describe your idea in a few sentences/ });
    expect(desc).toHaveFocus();
    const help = desc.closest('[data-question-id]')?.querySelector('details');
    expect(help).not.toBeNull();
    expect(help?.open).toBe(true);
    // other questions' help stays closed
    expect(Array.from(container.querySelectorAll('details')).filter((d) => d.open)).toHaveLength(1);
  });

  it('typing in Next folds nothing, opens no help and moves no focus', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<Harness initial={without(FULL, TITLE)} />);
    const box = titleBox();
    await user.click(box);
    await user.type(box, 'Faster');
    expect(box).toHaveFocus();
    expect(box).toHaveValue('Faster');
    expect(container.querySelectorAll('details[open]')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Change Title' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Change Problem' })).toBeInTheDocument();
  });

  it('defers a settle that comes while the cursor is in the list until it leaves', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness initial={without(FULL, TITLE)} />);
    await user.type(titleBox(), 'Faster');
    act(() => bump());
    expect(titleBox()).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Change Title' })).toBeNull();
    await user.click(screen.getByRole('textbox', { name: 'Idea box' }));
    expect(screen.getByRole('button', { name: 'Change Title' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /short title/ })).toBeNull();
  });

  it('settles at once when the cursor is outside the list', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness initial={without(FULL, TITLE)} />);
    await user.type(titleBox(), 'Faster');
    await user.click(screen.getByRole('textbox', { name: 'Idea box' }));
    // already folded by leaving? no: nothing was pending, so a typed answer stays open until a settle
    expect(screen.queryByRole('button', { name: 'Change Title' })).toBeNull();
    act(() => bump());
    expect(screen.getByRole('button', { name: 'Change Title' })).toBeInTheDocument();
  });

  it('Change unfolds that one question and puts the cursor in its field', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness initial={FULL} />);
    await user.click(screen.getByRole('button', { name: 'Change Problem' }));
    expect(screen.getByRole('textbox', { name: /What problem/ })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Change Title' })).toBeInTheDocument();
  });

  it('shows a folded question open when its answer is emptied, and makes it Next again', () => {
    renderWithProviders(<Harness initial={FULL} />);
    expect(screen.queryByRole('textbox', { name: /short title/ })).toBeNull();
    act(() => setAnswersFromOutside(without(FULL, TITLE)));
    expect(titleBox()).toBeInTheDocument();
    expect(nextText()).toBe('Next: What is a short title for your idea?');
  });

  it('puts a revealed question under its parent, keeps focus, and announces it once', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<Harness initial={without(FULL, USES_AI)} />);
    await user.click(screen.getByRole('radio', { name: 'Yes' }));
    const order = ids(container);
    const at = order.indexOf(USES_AI);
    expect(order[at + 1]).toBe(AI_PURPOSE);
    expect(screen.getAllByText(/One more question was added/)).toHaveLength(1);
    expect(screen.getByRole('radio', { name: 'Yes' })).toHaveFocus();
  });

  it('announces "Every question is answered" on the change, not on mount', async () => {
    const user = userEvent.setup();
    const done = 'Every question is answered. Check and send when you are ready.';
    renderWithProviders(<Harness initial={FULL} />);
    expect(screen.getByText(done)).toBeInTheDocument(); // the visible guide line
    expect(screen.queryByRole('button', { name: 'Go to next question' })).toBeNull();
    expect(screen.getAllByRole('status').filter((el) => el.textContent === done)).toHaveLength(0);
    act(() => setAnswersFromOutside(without(FULL, TITLE)));
    await user.type(titleBox(), 'Faster');
    const live = screen.getAllByRole('status').find((el) => el.textContent === done);
    expect(live).toBeDefined();
    expect(live).toHaveAttribute('aria-live', 'polite');
  });

  it('keeps the guide line sticky only under the two-pane media query', () => {
    renderWithProviders(<Harness />);
    const line = screen.getByRole('button', { name: 'Go to next question' }).parentElement as HTMLElement;
    expect(has(line, 'position', 'sticky', /min-width: 1024px.*min-height: 600px/)).toBe(true);
    expect(has(line, 'position', 'sticky', /^$/)).toBe(false);
  });

  it('puts the same gap between the sentence and the button side by side and when the button wraps under it', () => {
    renderWithProviders(<Harness />);
    const line = screen.getByRole('button', { name: 'Go to next question' }).parentElement as HTMLElement;
    const gap = (prop: string): string | undefined =>
      rulesFor(line)
        .map((r) => new RegExp(`(?:^|;\\s*)${prop}:\\s*([^;]+)`).exec(r.css)?.[1])
        .find((v) => v !== undefined);
    expect(gap('column-gap')).toBeDefined();
    expect(gap('row-gap')).toBe(gap('column-gap'));
  });

  it('has no axe violations open, folded and with a suggestion', async () => {
    const a = renderWithProviders(<Harness />);
    expect(await axe(a.container, NO_COLOUR)).toHaveNoViolations();
    a.unmount();
    const b = renderWithProviders(<Harness initial={without(FULL, TITLE)} suggestions={[DESC]} />);
    expect(await axe(b.container, NO_COLOUR)).toHaveNoViolations();
  });
});
