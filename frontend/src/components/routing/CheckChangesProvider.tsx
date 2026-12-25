/**
 * CheckChangesProvider: lets a person change an answer on the check page itself and see where the request goes then (S27, moment 5).
 *
 * Put it around the form (`AppFormRenderer`), inside the page that owns the answers:
 *
 *   <CheckChangesProvider preview={preview} definition={definition} viewId="round1" answers={auto.answers} onChange={auto.change} onBlur={flush} meta={meta}>
 *
 * - `answers` are the stored ones, hidden answers included: that is how Undo brings a follow-up answer back.
 * - It never saves. Every change and every Undo goes through the page's `onChange`, so the page's one autosave saves it.
 * - `preview` undefined (a definition whose answers do not route) gives no context: the check page stays as it is.
 *
 * One change starts when an answer is opened and altered. Choosing again before closing it, and answering the questions it opened, belong to
 * the same change, so one Undo takes all of it back.
 */
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import { isAnswered, isRequired, resolveVisibility } from '@intake/shared/engine/answers/index';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppQuestion } from '../renderer/AppQuestion.tsx';
import type { FormDefinition, QuestionMeta } from '../renderer/types.ts';
import { answerWords, changeWords, domainChange, keepPinned, openedBy, shortName, stillMissing, undoOf, whereItGoes, type Pin } from './checkChange.ts';
import { CheckChangesContext, domainKey, type CheckChanges, type LastChange } from './checkChangesContext.ts';
import type { RoutingPreviewDefinition } from './summarizeRouting.ts';

export interface CheckChangesProviderProps {
  /** The domains and rules of the definition, when the requester's answers route the request. */
  preview: RoutingPreviewDefinition | undefined;
  definition: FormDefinition;
  /** The form being checked: only its questions can be changed. */
  viewId: string;
  /** Every stored answer, hidden ones included. */
  answers: AnswerMap;
  onChange: (id: QuestionId, value: AnswerValue | undefined) => void;
  /** A field lost focus: the page may save now. */
  onBlur?: ((id: QuestionId) => void) | undefined;
  meta?: Readonly<Record<QuestionId, QuestionMeta | undefined>> | undefined;
  fieldErrors?: Readonly<Record<QuestionId, string>> | undefined;
  children: ReactNode;
}

interface Change {
  questionId: QuestionId;
  /** The opening it was made in. */
  session: number;
  before: AnswerMap;
  /** Every question altered since `before`. */
  changed: QuestionId[];
  opened: QuestionId[];
}
interface State {
  session: number;
  editing?: { key: string; questionId: QuestionId; pin?: Pin | undefined } | undefined;
  change?: Change | undefined;
  /** What Undo brought back, in words. */
  undone?: { questionId: QuestionId; words: string } | undefined;
  left: QuestionId[];
}
const NO_SESSION = -1;
const START: State = { session: 0, left: [] };
type FocusTarget = { key: string } | { question: QuestionId } | 'heading';

const CONTROL = '[data-field-control] :is(input:checked, textarea, input, button, [role="combobox"], [tabindex="0"])';

function placeOf(id: QuestionId): HTMLElement | undefined {
  const holder = Array.from(document.querySelectorAll<HTMLElement>('[data-in-place] [data-question-id]')).find((el) => el.dataset['questionId'] === id);
  // The chosen radio when there is one: focus in a radio group belongs there, not on the first option.
  return holder?.querySelector<HTMLElement>('[data-field-control] input:checked') ?? holder?.querySelector<HTMLElement>(CONTROL) ?? holder;
}

export function CheckChangesProvider({ preview, children, ...rest }: CheckChangesProviderProps) {
  return preview ? (
    <Changes preview={preview} {...rest}>
      {children}
    </Changes>
  ) : (
    children
  );
}

function Changes({ preview, definition, viewId, answers, onChange, onBlur, meta, fieldErrors, children }: CheckChangesProviderProps & { preview: RoutingPreviewDefinition }) {
  const [state, setState] = useState<State>(START);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef<FocusTarget | null>(null);
  const { editing, change } = state;

  const byId = useMemo(() => new Map(definition.questions.map((q) => [q.id, q] as const)), [definition.questions]);
  const viewIds = useMemo(() => new Set(definition.views.find((v) => v.id === viewId)?.questionIds ?? []), [definition.views, viewId]);
  const where = useMemo(() => whereItGoes(preview, answers), [preview, answers]);
  const before = change?.before;
  const whereBefore = useMemo(() => (before ? whereItGoes(preview, before) : undefined), [preview, before]);
  const { visible, answers: effective } = resolveVisibility(definition, answers);

  useEffect(() => {
    const to = focusNext.current;
    if (to === null) return;
    focusNext.current = null;
    const opener =
      to !== 'heading' && 'key' in to ? Array.from(document.querySelectorAll<HTMLElement>('[data-change-key]')).find((el) => el.dataset['changeKey'] === to.key) : undefined;
    const question = to !== 'heading' && 'question' in to ? placeOf(to.question) : undefined;
    (opener ?? question ?? headingRef.current)?.focus();
  });

  const nameOf = (id: QuestionId): string => shortName(byId.get(id) ?? { id, label: id });
  const line = editing
    ? { questionId: editing.questionId, label: nameOf(editing.questionId), answer: answerWords(definition, editing.questionId, effective[editing.questionId]) }
    : undefined;
  const rows = keepPinned(where, editing?.pin, line);

  const openedNow = (change?.opened ?? []).filter((id) => visible.has(id));
  const here = change !== undefined && change.session === state.session && editing !== undefined;
  const openedHere = here ? openedNow : [];
  const left = state.left.filter((id) => visible.has(id) && !openedHere.includes(id));
  const unanswered = stillMissing(definition, viewId, answers, [...left, ...openedNow]);
  /** The opened questions still blank: they move to the top when the answer that opened them is closed. */
  const leftNow = (): QuestionId[] => [...new Set([...left, ...openedNow])].filter((id) => !isAnswered(effective[id]));

  const canChange = (id: QuestionId): boolean => viewIds.has(id) && visible.has(id) && !meta?.[id]?.readOnly;

  const alter = (id: QuestionId, value: AnswerValue | undefined): void => {
    const next = { ...answers, [id]: value };
    // A question answered at the top, left over from an earlier change, is not part of the opening that is on now.
    const session = editing?.questionId === id ? state.session : NO_SESSION;
    const same = change !== undefined && ((change.questionId === id && change.session === session) || change.opened.includes(id));
    const base: Change = same ? change : { questionId: id, session, before: answers, changed: [], opened: [] };
    const made: Change = { ...base, changed: [...new Set([...base.changed, id])], opened: openedBy(definition, viewId, base.before, next, base.opened) };
    const underIt = editing !== undefined && made.session === state.session;
    setState((s) => ({ ...s, change: made, undone: undefined, left: underIt ? s.left : [...new Set([...s.left, ...made.opened])] }));
    onChange(id, value);
  };

  const undo = (): void => {
    if (!change) return;
    const back = change.before[change.questionId];
    for (const [id, value] of undoOf(change.before, answers, change.changed)) onChange(id, value);
    focusNext.current = here ? { question: change.questionId } : 'heading';
    setState((s) => ({
      ...s,
      change: undefined,
      undone: { questionId: change.questionId, words: `${nameOf(change.questionId)}: ${answerWords(definition, change.questionId, back)} again.` },
    }));
  };

  const close = (): void => setState((s) => ({ ...s, editing: undefined, left: leftNow() }));
  const done = (): void => {
    if (!editing) return;
    const { pin } = editing;
    // The line goes with its answer: then the heading of the section takes the focus, never a line that is closing.
    const stays = pin === undefined || where.rows.some((r) => r.domain === pin.domain && r.answers.some((a) => a.questionId === pin.questionId));
    focusNext.current = stays ? { key: editing.key } : 'heading';
    close();
  };
  const toggle = (key: string, id: QuestionId): void => {
    if (editing?.key === key) {
      done();
      return;
    }
    const row = rows.find((r) => domainKey(r.domain, id) === key);
    const pin = row ? { domain: row.domain, label: row.label, questionId: id, lineIndex: row.answers.findIndex((a) => a.questionId === id) } : undefined;
    setState((s) => ({ ...s, session: s.session + 1, editing: { key, questionId: id, pin }, left: leftNow() }));
  };
  const reset = useCallback(() => setState(START), []);
  const setHeading = useCallback((el: HTMLHeadingElement | null) => {
    headingRef.current = el;
  }, []);
  const heading = useCallback(() => headingRef.current, []);

  const waiting = unanswered.filter((m) => openedNow.includes(m.questionId)).length;
  const last: LastChange | undefined =
    change && whereBefore
      ? undoOf(change.before, answers, change.changed).length > 0
        ? { questionId: change.questionId, words: changeWords(domainChange(whereBefore, where), waiting), undone: false }
        : undefined
      : state.undone && { ...state.undone, undone: true };

  const renderQuestion = (id: QuestionId): ReactNode => {
    const q = byId.get(id);
    return q ? (
      <AppQuestion
        key={id}
        question={q}
        value={effective[id]}
        required={isRequired(q, effective)}
        error={fieldErrors?.[id]}
        meta={meta?.[id]}
        phiWarning
        onChange={(v) => alter(id, v)}
        onBlur={() => onBlur?.(id)}
      />
    ) : null;
  };

  const value: CheckChanges = {
    rows,
    where,
    domainCount: where.domainCount,
    unanswered,
    last,
    change: alter,
    undo,
    focusInPlace: (id) => {
      const el = placeOf(id);
      el?.focus();
      return el !== undefined;
    },
    editing,
    canChange,
    toggle,
    done,
    close,
    reset,
    openedHere,
    left,
    shown: new Set([...rows.flatMap((r) => r.answers.map((a) => a.questionId)), ...left, ...openedHere]),
    renderQuestion,
    setHeading,
    heading,
  };
  return <CheckChangesContext.Provider value={value}>{children}</CheckChangesContext.Provider>;
}
