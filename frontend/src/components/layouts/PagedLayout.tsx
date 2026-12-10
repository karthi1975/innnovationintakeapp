/**
 * `paged`: one question (or one tight group) per page, with a numbered step bar over it, Continue and Back,
 * and a check-your-answers page as the last step (DESIGN-intake-ux 3.A; D-52). The submitter's layout (D-22).
 * Pages come from the visible questions only, so a hidden page drops out and a revealed one is added (Dyn-1,
 * Dyn-3); a follow-up question shows on the same page directly under its parent (D-54). Validation runs on
 * Continue; the error summary lists this page's errors. Choosing a step saves first and never validates.
 *
 * The page can be owned by the caller (`ctx.page`, for the step in the address) or kept here.
 * HCI: Perceptibility (where you are, what is left), Ease (any step, one tap), Constraints (a step that needs
 * attention says so, only once the person has been there), Memory and load (one chunk per page).
 */
import { makeStyles } from '@fluentui/react-components';
import type { PagedLayout as PagedLayoutSpec, QuestionId } from '@intake/shared/definitions/types';
import { useEffect, useId, useRef, useState } from 'react';
import { density } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { FieldEmphasisContext } from '../fields/AppFieldFrame.tsx';
import { hasFreeText, PhiStatement, PhiStatementContext } from '../fields/PhiCaption.tsx';
import { AppStepBar, type StepBarStep } from '../layout/AppStepBar.tsx';
import { AppCheckAnswers } from '../renderer/AppCheckAnswers.tsx';
import { AppErrorSummary } from '../renderer/AppErrorSummary.tsx';
import type { LayoutContext } from '../renderer/types.ts';
import { pagedChunks, stepName } from './chunking.ts';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, maxWidth: density.width.form },
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, outlineStyle: 'none' },
  // Continue is the one primary action and sits first, bottom-left; Back and Save and finish later follow it.
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.field, rowGap: density.gap.inline },
});

function PagedBody({ ctx, layout }: { ctx: LayoutContext; layout: PagedLayoutSpec }) {
  const styles = useStyles();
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
  const idx = Math.min(Math.max(requested, 0), total);
  const review = idx >= total;
  const chunk = review ? [] : (chunks[idx] ?? []);
  const [visited, setVisited] = useState<ReadonlySet<number>>(() => new Set([idx]));
  const summaryRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pendingFocus = useRef<QuestionId | null>(null);
  const moved = useRef(false);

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

  const chunkIndexOf = (id: QuestionId): number => chunks.findIndex((c) => c.some((q) => q.id === id));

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
    const name = stepName(c);
    let state: StepBarStep['state'] = 'todo';
    if (i === idx) state = 'current';
    else if (needs && (visited.has(i) || reviewed)) state = 'attention';
    else if (!needs && (visited.has(i) || ctx.statusOf(ids).answered > 0)) state = 'done';
    return { id: c[0]?.id ?? String(i), name: name.name, fullName: name.full, state };
  });
  steps.push({
    id: 'check',
    name: 'Check',
    fullName: 'Check your answers',
    state: review ? 'current' : reviewed ? (missing.length > 0 ? 'attention' : 'done') : 'todo',
  });

  const shownErrors = summaryIds ? ctx.errorsFor(summaryIds) : [];
  const statementId = `${uid}-phi`;
  const statement = ctx.phiWarning && hasFreeText(chunk);

  return (
    <div className={styles.root}>
      <AppStepBar steps={steps} label={`${ctx.view.title}: steps`} onSelect={(i) => void jump(i)} />
      {holding && review ? <span role="status">Saving before moving on…</span> : null}
      {review ? (
        <AppCheckAnswers
          rows={ctx.checkRows}
          missing={missing}
          phiWarning={ctx.phiWarning}
          headingRef={headingRef}
          onChange={(id) => {
            const i = chunkIndexOf(id);
            if (i >= 0) {
              setReturnToCheck(true);
              go(i, id);
            }
          }}
          onSend={ctx.onSubmit}
          sendLabel={ctx.submitLabel ?? 'Send'}
          onBack={total > 0 ? () => go(total - 1) : undefined}
          onSaveForLater={ctx.onSaveForLater}
        />
      ) : (
        <>
          <AppErrorSummary ref={summaryRef} errors={shownErrors} onSelect={ctx.focusQuestion} />
          <PhiStatementContext.Provider value={statement ? statementId : null}>
            <div ref={pageRef} tabIndex={-1} className={styles.page}>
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
    </div>
  );
}

export function PagedLayout({ ctx }: { ctx: LayoutContext }) {
  const layout = ctx.view.layout;
  return layout.kind === 'paged' ? <PagedBody ctx={ctx} layout={layout} /> : null;
}
