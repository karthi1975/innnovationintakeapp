/**
 * The layout of the reply page: every question one after the other, then the foot with the one red button and "Finish later". The button is
 * `aria-disabled` while something is missing and still takes the press: it marks each missing question and moves to the first (HCI Constraints,
 * Feedback). The foot is part of the page, after the last question, so it is never over a field.
 */
import { makeStyles } from '@fluentui/react-components';
import { createContext, useContext, useId, type ReactNode } from 'react';
import type { Question, QuestionId } from '@intake/shared/definitions/types';
import { AppButton } from '../../components/common/index.ts';
import { answerHere } from '../../components/layouts/answerHere.ts';
import { AppFold } from '../../components/motion/index.ts';
import { useReadAgain } from '../../components/reviewer/answerLost.ts';
import { ReloadFirst } from '../../components/reviewer/ReloadFirst.tsx';
import type { LayoutContext } from '../../components/renderer/types.ts';
import { density, textStyle } from '../../theme/density.ts';
import { text as ink } from '../../theme/semantic.ts';

/** What the foot says that the form does not know: who the answers go to. */
export const ReplyWhoContext = createContext('');

/** The questions on the page in their order (the asked ones, what they opened, the follow-ups, the reply), and those that arrived after it opened. */
export const ReplyOrderContext = createContext<{ order: readonly QuestionId[]; arrived: ReadonlySet<QuestionId> }>({ order: [], arrived: new Set() });

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  questions: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  foot: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.inline },
  line: { ...textStyle.small, color: ink.muted },
});

export function ReplyLayout({ ctx }: { ctx: LayoutContext }) {
  const styles = useStyles();
  const who = useContext(ReplyWhoContext);
  const { order, arrived } = useContext(ReplyOrderContext);
  const lineId = useId();
  const visible = new Map(ctx.questions.map((q) => [q.id, q] as const));
  // Only what the page shows; a visible question that is missing is never left out (it would block Send unseen).
  const listed = order.flatMap((id) => (visible.has(id) ? [visible.get(id)!] : []));
  const onPage = order.length === 0 ? ctx.questions : [...listed, ...ctx.questions.filter((q) => !order.includes(q.id) && ctx.missing().some((m) => m.questionId === q.id))];
  const ids = onPage.map((q) => q.id);
  // While it is not known whether the reply was sent, Send waits for Reload (the one red button then).
  const again = useReadAgain();
  const waiting = again.page && again.doubt;
  const gaps = ctx.missing();
  const missing = gaps.length > 0;
  const draw = (q: Question): ReactNode => answerHere(ctx.renderQuestion(q), q.id, gaps);
  const blocked = missing || waiting;
  const press = (): void => {
    if (waiting) return;
    if (!blocked) {
      ctx.onSubmit?.();
      return;
    }
    const errors = ctx.attempt(ids);
    const first = errors[0]?.questionId ?? ctx.missing()[0]?.questionId;
    if (first) ctx.focusQuestion(first);
  };
  return (
    <div className={styles.root}>
      {ctx.notice}
      <div className={styles.questions}>
        {onPage.map((q) =>
          arrived.has(q.id) ? (
            <AppFold key={q.id} open appear>
              {draw(q)}
            </AppFold>
          ) : (
            draw(q)
          ),
        )}
      </div>
      <div className={styles.foot}>
        {/* A button that is unavailable but focusable swallows the press; this wrapper hears it, so the missing questions can be marked. */}
        <span
          onClick={blocked ? press : undefined}
          onKeyDown={(e) => {
            if (blocked && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              press();
            }
          }}
        >
          <AppButton variant="primary" disabledFocusable={blocked} aria-describedby={lineId} onClick={press}>
            {ctx.submitLabel ?? 'Send'}
          </AppButton>
        </span>
        <AppButton variant="ghost" onClick={ctx.onSaveForLater}>
          Finish later
        </AppButton>
        <span id={lineId} className={styles.line} role="status">
          {waiting ? <ReloadFirst /> : missing ? 'Answer every question to send.' : `They go to ${who}. After sending you can read them, but not change them.`}
        </span>
      </div>
    </div>
  );
}
