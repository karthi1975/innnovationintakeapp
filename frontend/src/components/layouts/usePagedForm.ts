/**
 * usePagedForm: how a `paged` form behaves, whatever it looks like (`PagedLayout` with the step bar, `PartsLayout` with the list of parts):
 * the pages and their states, Continue (checks, then saves, then moves), Back, choosing a page (saves, never checks), "Change" on the check
 * page and the way back, Enter as Continue, and where the cursor goes after each. It draws nothing.
 */
import type { PagedLayout as PagedLayoutSpec, QuestionId } from '@intake/shared/definitions/types';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { hasFreeText } from '../fields/PhiCaption.tsx';
import type { StepBarStep } from '../layout/AppStepBar.tsx';
import type { LayoutContext } from '../renderer/types.ts';
import { pageName, pageNote, pagedChunks } from './chunking.ts';

/** The kinds of `<input>` that hold one typed line. A radio, a checkbox and a button are inputs too, but not answer boxes. */
const SINGLE_LINE_TYPES: ReadonlySet<string> = new Set(['text', 'number', 'email', 'tel', 'url', 'search']);

export type PagedForm = ReturnType<typeof usePagedForm>['form'];

export function usePagedForm(ctx: LayoutContext, layout: PagedLayoutSpec) {
  const uid = useId();
  const chunks = pagedChunks(ctx.questions, layout.chunkBy);
  const total = chunks.length;
  const controlled = ctx.page !== undefined;
  const [local, setLocal] = useState(ctx.initialPage ?? 0);
  const requested = ctx.page ?? local;
  const [summaryIds, setSummaryIds] = useState<readonly QuestionId[] | null>(null);
  const [bump, setBump] = useState(0);
  // After "Change" on the check page, Continue goes straight back to the check page.
  const [returnToCheck, setReturnToCheck] = useState(false);
  const [holding, setHolding] = useState(false);
  /** The last press that had to save first could not: the person is still on this page. */
  const [stayed, setStayed] = useState(false);
  const idx = Math.min(Math.max(requested, 0), total);
  const review = idx >= total;
  const chunk = review ? [] : (chunks[idx] ?? []);
  const [visited, setVisited] = useState<ReadonlySet<number>>(() => new Set([idx]));
  const summaryRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  /** The page's own h1, when the layout draws one: after a move the cursor goes there. */
  const titleRef = useRef<HTMLHeadingElement>(null);
  /** With no summary on the page, Continue with gaps goes to the first of them. */
  const firstGap = useRef<QuestionId | null>(null);
  const pendingFocus = useRef<QuestionId | null>(null);
  /** The page a move goes to, until it is on screen: when the address owns the page, it arrives a render later. */
  const movingTo = useRef<number | null>(null);
  // The latest Continue, for a Continue that has to wait one turn (see `onEnter`), and the wait itself.
  const continueNow = useRef<() => Promise<void>>(() => Promise.resolve());
  const enterWait = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // A step counts as visited once it has been shown (derived while rendering, not in an effect).
  if (!visited.has(idx)) setVisited(new Set(visited).add(idx));

  const go = (i: number, focusId?: QuestionId): void => {
    pendingFocus.current = focusId ?? null;
    movingTo.current = i;
    if (!controlled) setLocal(i);
    setSummaryIds(null);
    ctx.clearNotice();
    ctx.onPageChange?.(i);
  };

  // After a move the person lands on the page they chose (or the question they asked to change).
  useEffect(() => {
    if (movingTo.current !== idx) return;
    movingTo.current = null;
    if (pendingFocus.current) {
      ctx.focusQuestion(pendingFocus.current);
      pendingFocus.current = null;
    } else if (titleRef.current) titleRef.current.focus();
    else if (review) headingRef.current?.focus();
    else pageRef.current?.focus();
  });

  useEffect(() => {
    if (bump === 0) return;
    if (summaryRef.current) summaryRef.current.focus();
    else if (firstGap.current) ctx.focusQuestion(firstGap.current);
    // Once for each Continue that found gaps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bump]);

  useEffect(() => () => clearTimeout(enterWait.current), []);

  const chunkIndexOf = (id: QuestionId): number => chunks.findIndex((c) => c.some((q) => q.id === id));
  /** "Change" on the check page: to the question, and Continue comes straight back here. */
  const changeAnswer = (id: QuestionId): void => {
    const i = chunkIndexOf(id);
    if (i >= 0) {
      setReturnToCheck(true);
      go(i, id);
    }
  };

  /** Saves what is typed; false keeps the person here (the save failed and says so). */
  const settle = async (): Promise<boolean> => {
    if (!ctx.beforeContinue) return true;
    setHolding(true);
    const ok = await ctx.beforeContinue(chunk.map((q) => q.id));
    setHolding(false);
    setStayed(!ok);
    return ok;
  };

  const onContinue = async (): Promise<void> => {
    if (holding) return;
    const ids = chunk.map((q) => q.id);
    const errors = ctx.attempt(ids);
    if (errors.length > 0) {
      firstGap.current = errors[0]?.questionId ?? null;
      setSummaryIds(ids);
      setBump((b) => b + 1);
      return;
    }
    if (!(await settle())) return;
    if (returnToCheck) {
      setReturnToCheck(false);
      go(total);
    } else go(idx + 1);
  };

  useEffect(() => {
    continueNow.current = onContinue;
  });

  /** Enter in a single-line answer box: Continue. Caught on the way down, before the box's own handler runs. */
  const onEnter = (e: KeyboardEvent<HTMLElement>): void => {
    const box = e.target;
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.nativeEvent.isComposing) return;
    if (!(box instanceof HTMLInputElement) || !SINGLE_LINE_TYPES.has(box.type)) return;
    // A list or a calendar is open: Enter belongs to it (it picks, or closes it).
    if (box.getAttribute('aria-expanded') === 'true') return;
    // The person search with text typed: Enter is for picking a result, even before the list has come back.
    if (box.getAttribute('role') === 'combobox' && box.getAttribute('aria-autocomplete') === 'list' && box.value !== '') return;
    e.preventDefault();
    if (box.getAttribute('aria-haspopup') === 'dialog') {
      // A date box keeps what was typed until it loses focus, and would open its calendar on Enter. Leave it the way
      // Continue does (the box loses focus, the typed date is read), then go on once that has been taken in.
      e.stopPropagation();
      box.blur();
      clearTimeout(enterWait.current);
      enterWait.current = setTimeout(() => void continueNow.current(), 0);
      return;
    }
    void onContinue();
  };

  /** A step chosen in the bar: saved first, never validated, never blocked by what is missing. */
  const jump = async (i: number): Promise<void> => {
    if (holding || i === idx) return;
    if (!(await settle())) return;
    setReturnToCheck(false);
    go(i);
  };

  const missing = ctx.missing();
  const reviewed = visited.has(total);
  const steps: StepBarStep[] = chunks.map((c, i) => {
    const ids = c.map((q) => q.id);
    const needs = missing.some((m) => ids.includes(m.questionId));
    const { name, full } = pageName(c, layout.pageLabels);
    let state: StepBarStep['state'] = 'todo';
    if (i === idx) state = 'current';
    else if (needs && (visited.has(i) || reviewed)) state = 'attention';
    else if (!needs && (visited.has(i) || ctx.statusOf(ids).answered > 0)) state = 'done';
    return { id: c[0]?.id ?? String(i), name, fullName: full, state, needsAttention: i === idx && needs && summaryIds !== null };
  });
  steps.push({
    id: 'check',
    name: 'Check',
    fullName: 'Check your answers',
    state: review ? 'current' : reviewed ? (missing.length > 0 ? 'attention' : 'done') : 'todo',
  });

  const form = {
    /** The parts by name, with their questions. */
    parts: chunks.map((c) => ({ name: pageName(c, layout.pageLabels).name, questions: c })),
    idx,
    total,
    review,
    chunk,
    steps,
    missing,
    holding,
    stayed,
    returnToCheck,
    /** The errors showing after a Continue that found gaps. */
    shownErrors: summaryIds ? ctx.errorsFor(summaryIds) : [],
    note: pageNote(chunk, layout.pageNotes),
    statementId: `${uid}-phi`,
    statement: ctx.phiWarning && hasFreeText(chunk),
    onContinue: () => void onContinue(),
    onEnter,
    jump: (i: number) => void jump(i),
    back: () => {
      setReturnToCheck(false);
      go(idx - 1);
    },
    toLastPage: total > 0 ? () => go(total - 1) : undefined,
    changeAnswer,
  };
  return { form, summaryRef, pageRef, headingRef, titleRef };
}
