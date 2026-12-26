/**
 * `paged`: one question (or one tight group) per page, with a numbered step bar over it, Continue and Back,
 * and a check-your-answers page as the last step (DESIGN-intake-ux 3.A; D-52). The submitter's layout (D-22).
 * Pages come from the visible questions only, so a hidden page drops out and a revealed one is added (Dyn-1,
 * Dyn-3); a follow-up question shows on the same page directly under its parent (D-54). Validation runs on
 * Continue; the error summary lists this page's errors. Choosing a step saves first and never validates.
 *
 * How it behaves is `usePagedForm`. A view that names its pages (`pageLabels`) is drawn by `PartsLayout` instead: the list of parts beside
 * the form (ARCH-all-screens, screen 6). The pages, their states and what choosing one does are the same.
 *
 * The page can be owned by the caller (`ctx.page`, for the step in the address) or kept here.
 * Enter in a single-line answer box is Continue (Ease): same checks, same save first, same error summary. It is
 * never Continue in a multi-line box, and not where Enter already belongs to the box: a person search with its
 * list open or text typed (Enter picks), a date box with its calendar open (Enter closes it).
 * HCI: Perceptibility (where you are, what is left), Ease (any step, one tap), Constraints (a step that needs
 * attention says so, only once the person has been there), Memory and load (one chunk per page).
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { PagedLayout as PagedLayoutSpec } from '@intake/shared/definitions/types';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { FieldEmphasisContext } from '../fields/AppFieldFrame.tsx';
import { PhiStatement, PhiStatementContext } from '../fields/PhiCaption.tsx';
import { AppStepBar } from '../layout/AppStepBar.tsx';
import { AppErrorSummary } from '../renderer/AppErrorSummary.tsx';
import type { LayoutContext } from '../renderer/types.ts';
import { CheckPage } from './CheckPage.tsx';
import { PartsLayout } from './PartsLayout.tsx';
import { usePagedForm } from './usePagedForm.ts';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, maxWidth: density.width.form },
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, outlineStyle: 'none' },
  note: { ...textStyle.body, color: tokens.colorNeutralForeground2, margin: 0 },
  // Continue is the one primary action and sits first, bottom-left; Back and Save and finish later follow it.
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.field, rowGap: density.gap.inline },
});

function PagedBody({ ctx, layout }: { ctx: LayoutContext; layout: PagedLayoutSpec }) {
  const styles = useStyles();
  const { form, summaryRef, pageRef, headingRef } = usePagedForm(ctx, layout);
  const { idx, total, review, chunk, holding, note } = form;
  return (
    <div className={styles.root}>
      <AppStepBar steps={form.steps} label={`${ctx.view.title}: steps`} onSelect={form.jump} />
      {holding && review ? <span role="status">Saving before moving on…</span> : null}
      {review ? (
        <CheckPage ctx={ctx} form={form} headingRef={headingRef} />
      ) : (
        <>
          <AppErrorSummary ref={summaryRef} errors={form.shownErrors} onSelect={ctx.focusQuestion} />
          <PhiStatementContext.Provider value={form.statement ? form.statementId : null}>
            <div ref={pageRef} tabIndex={-1} role="group" aria-label={`Step ${idx + 1} of ${total}`} className={styles.page} onKeyDownCapture={form.onEnter}>
              {note ? <p className={styles.note}>{note}</p> : null}
              {form.statement ? <PhiStatement id={form.statementId} /> : null}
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
          <AppButton variant={ctx.embedded ? 'secondary' : 'primary'} disabledFocusable={holding} onClick={form.onContinue}>
            {holding ? 'Saving before moving on…' : form.returnToCheck ? 'Back to check your answers' : 'Continue'}
          </AppButton>
          {idx > 0 ? (
            <AppButton variant="secondary" onClick={form.back}>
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
  if (layout.kind !== 'paged') return null;
  return Object.keys(layout.pageLabels ?? {}).length > 0 ? <PartsLayout ctx={ctx} layout={layout} /> : <PagedBody ctx={ctx} layout={layout} />;
}
