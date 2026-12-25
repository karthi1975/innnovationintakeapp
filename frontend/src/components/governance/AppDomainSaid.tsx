/**
 * AppDomainSaid: what each IT domain said, for the person who records the decision. Each domain: its name, its state in words (never
 * colour alone), who signed and when, its comment, and its answers in a closed fold. Read-only: one domain never signs for another.
 *
 *   <AppDomainSaid peers={review.peers} doors={doors.requirements} answers={doors.answers} definition={definition} />
 */
import { makeStyles } from '@fluentui/react-components';
import type { DoorRequirementView } from '@intake/shared/api/doors';
import type { ReviewPeerView } from '@intake/shared/api/review';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { isAnswered } from '@intake/shared/engine/answers/index';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppBadge, AppButton, AppDisclosure, AppMessageBar } from '../common/index.ts';
import { AppAnswerList } from '../reviewer/AppAnswerList.tsx';
import { REVIEW_STATUS, whenText } from '../signoff/index.ts';
import { viewQuestions, type DecisionDefinition } from './decisionForm.ts';

export interface AppDomainSaidProps {
  peers: readonly ReviewPeerView[];
  /** The request's IT domain work: each item names its domain and the view of questions it asks. */
  doors: readonly Pick<DoorRequirementView, 'domain' | 'viewId'>[];
  answers: Readonly<Record<string, AnswerValue | undefined>>;
  definition: DecisionDefinition;
  /** Shown when no domain reviews the request. */
  empty?: string;
  /** Whether the answers are still being read or could not be read: said in words, never shown as "none". Default ready. */
  answersState?: 'loading' | 'failed' | 'ready';
  onRetry?: (() => void) | undefined;
}

const useStyles = makeStyles({
  list: {
    margin: 0,
    padding: 0,
    listStyleType: 'none',
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
    ...textStyle.body,
  },
  row: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    minWidth: 0,
  },
  head: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.inline,
  },
  name: { ...textStyle.labelDense },
  text: { margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  muted: { ...textStyle.small, color: brand.slateGray },
});

export function AppDomainSaid({ peers, doors, answers, definition, empty = 'No IT domain is reviewing this request.', answersState = 'ready', onRetry }: AppDomainSaidProps) {
  const styles = useStyles();
  if (peers.length === 0) return <span className={styles.muted}>{empty}</span>;
  return (
    <>
      {answersState === 'loading' ? (
        <p className={styles.muted} role="status">
          Loading the IT domains’ answers…
        </p>
      ) : null}
      {answersState === 'failed' ? (
        <div role="alert">
          <AppMessageBar intent="warning" title="We could not load the IT domains’ answers.">
            <AppButton variant="secondary" onClick={onRetry}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}
      <ul className={styles.list}>
        {peers.map((p) => {
          const questions = [
            ...new Map(
              doors
                .filter((d) => d.domain === p.domain && d.viewId !== undefined)
                .flatMap((d) => viewQuestions(definition, d.viewId ?? ''))
                .map((q) => [q.id, q] as const),
            ).values(),
          ];
          const given = questions.filter((q) => isAnswered(answers[q.id]));
          const signed = p.reviewer ? `${p.reviewer}${whenText(p.signedOffAt) ? `, ${whenText(p.signedOffAt)}` : ''}` : '';
          return (
            <li key={p.domain} className={styles.row} aria-label={p.label}>
              <span className={styles.head}>
                <span className={styles.name}>{p.label}</span>
                <AppBadge variant={REVIEW_STATUS[p.status].variant}>{REVIEW_STATUS[p.status].word}</AppBadge>
                {p.addedByAi ? <AppBadge variant="info">Added by AI</AppBadge> : null}
              </span>
              {signed ? <p className={styles.text}>{signed}</p> : null}
              {p.comment ? <p className={styles.text}>{`“${p.comment}”`}</p> : null}
              {given.length > 0 ? (
                <AppDisclosure title="Answers" count={given.length} quiet>
                  <AppAnswerList questions={given} answers={answers} short />
                </AppDisclosure>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
