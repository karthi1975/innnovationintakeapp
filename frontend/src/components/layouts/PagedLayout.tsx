/**
 * `paged`: one question (or one tight group) per page, with a numbered step bar over it, Continue and Back,
 * and a check-your-answers page as the last step (DESIGN-intake-ux 3.A; D-52). The submitter's layout (D-22).
 * Pages come from the visible questions only, so a hidden page drops out and a revealed one is added (Dyn-1,
 * Dyn-3); a follow-up question shows on the same page directly under its parent (D-54). Validation runs on
 * Continue; the error summary lists this page's errors. Choosing a step saves first and never validates.
 *
 * A view that names its pages (`pageLabels`) has the list of parts beside the form instead of the step bar, and "Why we ask"
 * behind an icon (ARCH-all-screens, screen 6). The steps, their states and what choosing one does are the same.
 *
 * The page can be owned by the caller (`ctx.page`, for the step in the address) or kept here.
 * Enter in a single-line answer box is Continue (Ease): same checks, same save first, same error summary. It is
 * never Continue in a multi-line box, and not where Enter already belongs to the box: a person search with its
 * list open or text typed (Enter picks), a date box with its calendar open (Enter closes it).
 * HCI: Perceptibility (where you are, what is left), Ease (any step, one tap), Constraints (a step that needs
 * attention says so, only once the person has been there), Memory and load (one chunk per page).
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { PagedLayout as PagedLayoutSpec, QuestionId } from '@intake/shared/definitions/types';
import { useContext, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { density, media, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { FieldEmphasisContext, HelpAsIconContext } from '../fields/AppFieldFrame.tsx';
import { hasFreeText, PhiStatement, PhiStatementContext } from '../fields/PhiCaption.tsx';
import { CheckPageRoutingContext } from '../routing/CheckPageRoutingContext.ts';
import { holdReasonFor, RoutingReviewContext } from '../routing/RoutingReviewContext.ts';
import { AppStepBar, type StepBarStep } from '../layout/AppStepBar.tsx';
import { AppCheckAnswers } from '../renderer/AppCheckAnswers.tsx';
import { AppErrorSummary } from '../renderer/AppErrorSummary.tsx';
import type { LayoutContext } from '../renderer/types.ts';
import { AppPartsList } from './AppPartsList.tsx';
import { pageName, pageNote, pagedChunks } from './chunking.ts';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, maxWidth: density.width.form },
  // With named parts: the list over the form, and beside it on a wide screen where both fit (they do not in a preview's narrow column).
  withParts: { maxWidth: 'none', [media.wide]: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: `calc(${density.gap.page} * 2)` } },
  parts: { [media.wide]: { width: density.width.outline, flexShrink: 0 } },
  column: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
    minWidth: 0,
    maxWidth: density.width.measure,
    [media.wide]: { flexGrow: 1, flexBasis: density.width.side },
  },
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, outlineStyle: 'none' },
  note: { ...textStyle.body, color: tokens.colorNeutralForeground2, margin: 0 },
  // Continue is the one primary action and sits first, bottom-left; Back and Save and finish later follow it.
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.field, rowGap: density.gap.inline },
});

/** The kinds of `<input>` that hold one typed line. A radio, a checkbox and a button are inputs too, but not answer boxes. */
const SINGLE_LINE_TYPES: ReadonlySet<string> = new Set(['text', 'number', 'email', 'tel', 'url', 'search']);

function PagedBody({ ctx, layout }: { ctx: LayoutContext; layout: PagedLayoutSpec }) {
  const styles = useStyles();
  const uid = useId();
  const checkExtra = useContext(CheckPageRoutingContext);
  const routingReview = useContext(RoutingReviewContext);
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
  const idx = Math.min(Math.max(requested, 0), total);
  const review = idx >= total;
  const chunk = review ? [] : (chunks[idx] ?? []);
  const [visited, setVisited] = useState<ReadonlySet<number>>(() => new Set([idx]));
  const summaryRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pendingFocus = useRef<QuestionId | null>(null);
  const moved = useRef(false);
  // The latest Continue, for a Continue that has to wait one turn (see `onEnter`), and the wait itself.
  const continueNow = useRef<() => Promise<void>>(() => Promise.resolve());
  const enterWait = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // A step counts as visited once it has been shown (derived while rendering, not in an effect).
  if (!visited.has(idx)) setVisited(new Set(visited).add(idx));

  const go = (i: number, focusId?: QuestionId): void => {
    pendingFocus.current = focusId ?? null;
    moved.current = true;
    if (!controlled) setLocal(i);
    setSummaryIds(null);
    ctx.clearNotice();
    ctx.onPageChange?.(i);
  };

  // After a move the person lands on the page they chose (or the question they asked to change).
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    if (pendingFocus.current) {
      ctx.focusQuestion(pendingFocus.current);
      pendingFocus.current = null;
    } else if (review) headingRef.current?.focus();
    else pageRef.current?.focus();
  });

  useEffect(() => {
    if (bump > 0) summaryRef.current?.focus();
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
    return ok;
  };

  const onContinue = async (): Promise<void> => {
    if (holding) return;
    const ids = chunk.map((q) => q.id);
    const errors = ctx.attempt(ids);
    if (errors.length > 0) {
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

  const shownErrors = summaryIds ? ctx.errorsFor(summaryIds) : [];
  const statementId = `${uid}-phi`;
  const named = Object.keys(layout.pageLabels ?? {}).length > 0;
  const pagePlace = named ? `Part ${idx + 1} of ${total}: ${steps[idx]?.name ?? ''}` : `Step ${idx + 1} of ${total}`;
  const statement = ctx.phiWarning && hasFreeText(chunk);
  const note = pageNote(chunk, layout.pageNotes);

  const body = (
    <>
      {holding && review ? <span role="status">Saving before moving on…</span> : null}
      {review ? (
        <>
          {checkExtra ? <checkExtra.Block answers={ctx.answers} onChange={changeAnswer} /> : null}
          <AppCheckAnswers
            rows={ctx.checkRows}
            missing={missing}
            holdReason={holdReasonFor(routingReview) ?? checkExtra?.holdReason?.(ctx.answers)}
            phiWarning={ctx.phiWarning}
            headingRef={headingRef}
            onChange={changeAnswer}
            onSend={ctx.onSubmit}
            sendLabel={checkExtra?.sendLabel(ctx.answers) ?? ctx.submitLabel ?? 'Send'}
            onBack={total > 0 ? () => go(total - 1) : undefined}
            onSaveForLater={ctx.onSaveForLater}
          />
        </>
      ) : (
        <>
          <AppErrorSummary ref={summaryRef} errors={shownErrors} onSelect={ctx.focusQuestion} />
          <PhiStatementContext.Provider value={statement ? statementId : null}>
            <div ref={pageRef} tabIndex={-1} role="group" aria-label={pagePlace} className={styles.page} onKeyDownCapture={onEnter}>
              {note ? <p className={styles.note}>{note}</p> : null}
              {statement ? <PhiStatement id={statementId} /> : null}
              <FieldEmphasisContext.Provider value={chunk.length === 1 ? 'prominent' : 'normal'}>
                {chunk.map((q) => (
                  <div key={q.id}>{ctx.renderQuestion(q)}</div>
                ))}
              </FieldEmphasisContext.Provider>
            </div>
          </PhiStatementContext.Provider>
        </>
      )}
      {ctx.notice}
      {review ? null : (
        <div className={styles.actions}>
          <AppButton variant="primary" disabledFocusable={holding} onClick={() => void onContinue()}>
            {holding ? 'Saving before moving on…' : returnToCheck ? 'Back to check your answers' : 'Continue'}
          </AppButton>
          {idx > 0 ? (
            <AppButton
              variant="secondary"
              onClick={() => {
                setReturnToCheck(false);
                go(idx - 1);
              }}
            >
              Back
            </AppButton>
          ) : null}
          {ctx.onSaveForLater ? (
            <AppButton variant="ghost" onClick={ctx.onSaveForLater}>
              Save and finish later
            </AppButton>
          ) : null}
        </div>
      )}
    </>
  );

  if (!named) {
    return (
      <div className={styles.root}>
        <AppStepBar steps={steps} label={`${ctx.view.title}: steps`} onSelect={(i) => void jump(i)} />
        {body}
      </div>
    );
  }
  const parts = steps.map(({ id, name, state, needsAttention }, i) =>
    i < total ? { id, label: name, state, needsAttention } : { id, label: 'Check and send', state, uncounted: true },
  );
  return (
    <div className={mergeClasses(styles.root, styles.withParts)}>
      <div className={styles.parts}>
        <AppPartsList parts={parts} onSelect={(i) => void jump(i)} />
      </div>
      <div className={styles.column}>
        <HelpAsIconContext.Provider value>{body}</HelpAsIconContext.Provider>
      </div>
    </div>
  );
}

export function PagedLayout({ ctx }: { ctx: LayoutContext }) {
  const layout = ctx.view.layout;
  return layout.kind === 'paged' ? <PagedBody ctx={ctx} layout={layout} /> : null;
}
