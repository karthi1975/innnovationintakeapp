/**
 * PartsCheck: the check page of a form with named parts whose answers route the request (ARCH-all-screens, screen 6; S28). First what is
 * missing, then the word check and "Where it goes" (the block of `CheckPageRoutingContext`), changed in place through `CheckChangesProvider`;
 * the other answers beside them where both fit, under them where they do not. The foot has Send, which names where the request goes, and one
 * short reason while it waits.
 */
import { makeStyles } from '@fluentui/react-components';
import { useContext, useId, useRef } from 'react';
import { density } from '../../theme/density.ts';
import { AppButton, AppInlineButton } from '../common/index.ts';
import type { LayoutContext } from '../renderer/types.ts';
import { useReadAgain } from '../reviewer/answerLost.ts';
import { ReloadFirst } from '../reviewer/ReloadFirst.tsx';
import { shortName } from '../routing/checkChange.ts';
import type { CheckChanges } from '../routing/checkChangesContext.ts';
import { AnswerChecksContext, CheckPageRoutingContext, checksNow, openChecks } from '../routing/CheckPageRoutingContext.ts';
import { holdReasonFor, RoutingReviewContext } from '../routing/RoutingReviewContext.ts';
import { CheckMissing, useQuestionHere } from './CheckMissing.tsx';
import { CheckOtherAnswers } from './CheckOtherAnswers.tsx';
import { clearOfFootStyle, useClearOfFoot } from './clearOfFoot.ts';
import type { FormPage } from './FormPageContext.ts';
import { PartsFoot } from './PartsFoot.tsx';
import type { PagedForm } from './usePagedForm.ts';

const useStyles = makeStyles({
  body: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, minWidth: 0, flexGrow: 1, flexBasis: density.width.side, ...clearOfFootStyle },
  columns: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: `calc(${density.gap.page} * 2)`, rowGap: density.gap.page },
  main: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.page,
    minWidth: 0,
    flexGrow: 3,
    flexShrink: 1,
    flexBasis: density.width.side,
    maxWidth: `calc(${density.width.term} * 4)`,
  },
  // The files stand under the other answers, in the same column, so their edges are the same at every width.
  others: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
    minWidth: 0,
    flexGrow: 2,
    flexShrink: 1,
    flexBasis: density.width.side,
    maxWidth: `calc(${density.width.term} * 4)`,
  },
  text: { margin: 0 },
  pending: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, alignItems: 'flex-start' },
});

export interface PartsCheckProps {
  ctx: LayoutContext;
  form: PagedForm;
  page: FormPage | null;
  changes: CheckChanges;
}

export function PartsCheck({ ctx, form, page, changes }: PartsCheckProps) {
  const styles = useStyles();
  const reasonId = useId();
  const clear = useClearOfFoot();
  const missingRef = useRef<HTMLDivElement>(null);
  const extra = useContext(CheckPageRoutingContext);
  const checks = useContext(AnswerChecksContext);
  const review = useContext(RoutingReviewContext);
  const suggested = holdReasonFor(review);
  const byId = new Map(ctx.checkRows.map((r) => [r.questionId, r] as const));
  const questions = new Map(form.parts.flatMap((p) => p.questions).map((q) => [q.id, q] as const));
  const nameOf = (id: string): string => {
    const q = questions.get(id);
    return q ? shortName(q) : id;
  };
  // A question whose suggested answer waits in the block above is decided there, and not said a second time as missing.
  const inReview = new Set(review?.items.filter((i) => i.state === 'pending').map((i) => i.question.id));
  const missing = form.missing.filter((m) => !inReview.has(m.questionId));
  const { here, waiting } = useQuestionHere(changes, missing, (id) => byId.has(id));
  const shown = new Set([...changes.shown, ...form.missing.map((m) => m.questionId), ...(here ? [here] : [])]);
  const pending = ctx.checkRows.filter((r) => r.suggestionPending === true);

  const open = checks ? openChecks(checksNow(checks.questions, ctx.answers, checks.ai?.items), checks.kept).length : 0;
  const toMissing = (): void => {
    if (missingRef.current) missingRef.current.focus();
    else changes.focusInPlace(missing[0]?.questionId ?? '');
  };
  const again = useReadAgain();
  // One reason at a time: what is not known first, then in the order the page is read.
  const reason =
    again.page && again.doubt ? (
      <ReloadFirst />
    ) : missing.length > 0 ? (
      <AppInlineButton onClick={toMissing}>First, answer what is missing.</AppInlineButton>
    ) : suggested !== undefined ? (
      `First, ${suggested.charAt(0).toLowerCase()}${suggested.slice(1)}.`
    ) : open > 0 ? (
      `First, check the ${open === 1 ? 'answer' : 'answers'} above.`
    ) : undefined;
  const blocked = reason !== undefined || form.missing.length > 0;

  return (
    <>
      <div className={styles.body} {...clear}>
        {page?.intro}
        {form.holding ? <span role="status">Saving before moving on…</span> : null}
        <div className={styles.columns}>
          <div className={styles.main}>
            <CheckMissing changes={changes} waiting={waiting} here={here} nameOf={nameOf} onGoTo={form.changeAnswer} boxRef={missingRef} />
            {pending.length > 0 ? (
              <div className={styles.pending}>
                <p className={styles.text}>{`${pending.length} AI ${pending.length === 1 ? 'suggestion is' : 'suggestions are'} still to check:`}</p>
                {pending.map((r) => (
                  <AppInlineButton key={r.questionId} onClick={() => form.changeAnswer(r.questionId)}>
                    {nameOf(r.questionId)}
                  </AppInlineButton>
                ))}
              </div>
            ) : null}
            {extra ? <extra.Block answers={ctx.answers} onChange={form.changeAnswer} /> : null}
          </div>
          <div className={styles.others}>
            <CheckOtherAnswers parts={form.parts} rows={ctx.checkRows} shown={shown} onChange={form.changeAnswer} />
            {page?.after}
          </div>
        </div>
        {ctx.phiWarning ? <p className={styles.text}>Check that nothing above identifies a patient.</p> : null}
        {ctx.notice}
        {page?.sendNotice}
      </div>
      <PartsFoot
        inline={ctx.embedded}
        page={page}
        busy={form.holding}
        stayed={form.stayed}
        onBack={form.toLastPage}
        onSaveForLater={ctx.onSaveForLater}
        reason={blocked ? <span id={reasonId}>{reason}</span> : null}
      >
        <AppButton
          variant={ctx.embedded ? 'secondary' : 'primary'}
          disabledFocusable={blocked}
          aria-describedby={blocked ? reasonId : undefined}
          onClick={blocked ? undefined : ctx.onSubmit}
        >
          {extra?.sendLabel(ctx.answers) ?? ctx.submitLabel ?? 'Send'}
        </AppButton>
      </PartsFoot>
    </>
  );
}
