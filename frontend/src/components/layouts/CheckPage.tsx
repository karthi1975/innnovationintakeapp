/**
 * CheckPage: the last page of a `paged` form, for both layouts. The one place that says what the check page is made of: swap the parts here
 * and both the step-bar form and the form with parts have the new page.
 */
import { useContext, type Ref } from 'react';
import { AppCheckAnswers } from '../renderer/AppCheckAnswers.tsx';
import type { LayoutContext } from '../renderer/types.ts';
import { useReadAgain } from '../reviewer/answerLost.ts';
import { CheckPageRoutingContext } from '../routing/CheckPageRoutingContext.ts';
import { holdReasonFor, RoutingReviewContext } from '../routing/RoutingReviewContext.ts';
import type { PagedForm } from './usePagedForm.ts';

export function CheckPage({ ctx, form, headingRef }: { ctx: LayoutContext; form: PagedForm; headingRef: Ref<HTMLHeadingElement> }) {
  const extra = useContext(CheckPageRoutingContext);
  const again = useReadAgain();
  const routingReview = useContext(RoutingReviewContext);
  return (
    <>
      {extra ? <extra.Block answers={ctx.answers} onChange={form.changeAnswer} /> : null}
      <AppCheckAnswers
        rows={ctx.checkRows}
        missing={form.missing}
        holdReason={holdReasonFor(routingReview) ?? extra?.holdReason?.(ctx.answers)}
        reloadFirst={again.page && again.doubt}
        phiWarning={ctx.phiWarning}
        headingRef={headingRef}
        onChange={form.changeAnswer}
        onSend={ctx.onSubmit}
        sendLabel={extra?.sendLabel(ctx.answers) ?? ctx.submitLabel ?? 'Send'}
        onBack={form.toLastPage}
        onSaveForLater={ctx.onSaveForLater}
      />
    </>
  );
}
