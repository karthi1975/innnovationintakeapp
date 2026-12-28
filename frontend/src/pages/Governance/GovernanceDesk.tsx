/**
 * GovernanceDesk: the governance page once it has read everything (ARCH-all-screens screen 3). Two panes from 1024 x 660: what the IT
 * domains said and the request (3/5) beside the decision (2/5); one column below that, in the same order, with a link to the decision at
 * the top. Only the stage decides what the decision pane holds: the form and "Record decision", or the decided words and "Reopen…".
 */
import { makeStyles, Text } from '@fluentui/react-components';
import type { ReviewPeerView } from '@intake/shared/api/review';
import type { DoorRequirementView } from '@intake/shared/api/doors';
import type { StaffSubmissionResponse } from '@intake/shared/api/submissions';
import type { AnswerValue, Definition, Question } from '@intake/shared/definitions/types';
import { useRef } from 'react';
import { AppConfirmedScores } from '../../components/ai/scoring/AppConfirmedScores.tsx';
import { AppCommitteeSummary } from '../../components/ai/summary/AppCommitteeSummary.tsx';
import type { SignOffState } from '../../components/ai/summary/AppInsights.tsx';
import { AppBadge, AppDisclosure, AppDoneNote, AppInlineButton } from '../../components/common/index.ts';
import { AppDecisionForm, AppDomainSaid } from '../../components/governance/index.ts';
import { AppPageTitle } from '../../components/layout/AppPageTitle.tsx';
import { AppReviewDesk } from '../../components/layout/AppReviewDesk.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { useUnsaved } from '../../components/layout/unsaved/index.ts';
import { isDefiniteRefusal } from '../../components/reviewer/answerLost.ts';
import { AppAnswerList } from '../../components/reviewer/index.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { density, media, mediaQuery, textStyle } from '../../theme/density.ts';
import { useGovernanceActions } from '../../hooks/queries/useDomains.ts';
import { DecidedBody, ReopenFoot } from './DecidedPane.tsx';
import { RecordFoot } from './RecordFoot.tsx';
import type { SeenVersion } from '../../hooks/useSeenVersion.ts';
import { useDecisionDesk, type Choices } from './useDecisionDesk.ts';
import { noteWords, type DeskStart } from './savedMerge.ts';

export interface GovernanceDeskProps {
  id: string;
  data: StaffSubmissionResponse;
  /** The version this person saw (see `useSeenVersion`): what every write is conditional on. */
  seen: SeenVersion;
  definition: Definition;
  peers: readonly ReviewPeerView[];
  doors: readonly DoorRequirementView[];
  doorAnswers: Readonly<Record<string, AnswerValue | undefined>>;
  doorsState: 'loading' | 'failed' | 'ready';
  onRetryDoors: () => void;
  values: Choices;
  baseline: Choices;
  today: string;
  /** The prefilled date when the person has not chosen one (the day the page was opened on); undefined once they have. */
  prefilledOn?: string | undefined;
  setValue: (questionId: string, value: AnswerValue | undefined) => void;
  done: string | null;
  onDone: (kind: 'recorded' | 'reopened', text: string) => void;
  onReload: () => void;
  /** Which step has a lost answer (it may or may not have been taken), until a fresh read. */
  unconfirmed: 'record' | 'reopen' | null;
  /** The read made after Reload while a step is unconfirmed. */
  read: 'idle' | 'reading' | 'failed';
  onUnconfirmed: (kind: 'record' | 'reopen') => void;
  onAttempt: () => void;
  onRefresh: () => void;
  /** What a colleague saved since the page opened (after a Reload), see `savedMerge`. */
  notes: DeskStart['notes'];
  onSaved: (sent: Record<string, AnswerValue | null>) => void;
}

const useStyles = makeStyles({
  page: {
    ...textStyle.body,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
    [media.desk]: { height: density.fill },
  },
  left: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
    minWidth: 0,
  },
});

export function GovernanceDesk({
  id,
  data,
  seen,
  definition,
  peers,
  doors,
  doorAnswers,
  doorsState,
  onRetryDoors,
  values,
  baseline,
  today,
  prefilledOn,
  setValue,
  done,
  onDone,
  onReload,
  unconfirmed,
  read,
  onUnconfirmed,
  onAttempt,
  onRefresh,
  notes,
  onSaved,
}: GovernanceDeskProps) {
  const styles = useStyles();
  const sub = data.submission;
  const requestName = sub.reference ?? (sub.title || 'this request');
  usePageTitle({ request: sub.reference, page: 'Governance' });
  const act = useGovernanceActions(id);
  // Only where the panes are stacked: in two panes the decision is already beside what the domains said.
  const twoPane = useMediaQuery(mediaQuery.desk);
  const decisionRef = useRef<HTMLDivElement>(null);
  const desk = useDecisionDesk({
    id,
    data,
    seen,
    definition,
    peers,
    values,
    setValue,
    baseline,
    onDone,
    unconfirmed: unconfirmed === 'record',
    onUnconfirmed: () => onUnconfirmed('record'),
    onAttempt,
    onSaved,
    onRefresh,
  });
  const said = noteWords(definition, desk.viewId, { values, baseline, saved: {}, notes });
  const decided = sub.stage === 'decided';
  // A choice that differs from what was loaded and is not recorded is said before a link would lose it.
  useUnsaved('decision', !decided && desk.dirty);

  const stageLabel = definition.workflow.stages.find((s) => s.id === sub.stage)?.label ?? sub.stage;
  // What the definition scores and summarises in this stage; only confirmed results are shown here.
  const scored = peers
    .filter((p) => definition.aiTasks.some((t) => t.kind === 'domainScore' && (t.domains === undefined || t.domains.includes(p.domain))))
    .map((p) => ({ id: p.domain, label: p.label }));
  const withSummary = definition.aiTasks.some((t) => t.kind === 'committeeSummary');
  const signoff: Record<string, SignOffState> = Object.fromEntries(
    peers.map(
      (p) =>
        [
          p.domain,
          p.status === 'signedOff'
            ? { label: 'Signed off', variant: 'success' }
            : p.status === 'needsReReview'
              ? { label: 'Needs another look', variant: 'warning' }
              : { label: 'Waiting', variant: 'neutral' },
        ] as const,
    ),
  );
  const labels = Object.fromEntries(peers.map((p) => [p.domain, p.label]));

  // The request, as the submitter wrote it (the stage's own form is on the right).
  const byId = new Map(definition.questions.map((q) => [q.id, q] as const));
  const submitterViewId = definition.workflow.stages.find((s) => s.kind === 'draft')?.editable[0]?.viewId;
  const asked = (definition.views.find((v) => v.id === submitterViewId)?.questionIds ?? [])
    .map((q) => byId.get(q))
    .filter((q): q is Question => q !== undefined && !(sub.title !== '' && sub.answers[q.id] === sub.title));
  const reopen = data.actions.find((a) => a.transitionId === 'reopen');
  const definite = isDefiniteRefusal;
  const failure = (e: unknown): string => {
    const f = toApiFailure(e);
    if (f.code === 'CONFLICT') return 'This request changed since you opened it. Reload to see what is new. What you wrote stays.';
    if (!definite(e)) return '';
    return f.error?.blockedBy?.length ? f.error.blockedBy.join(' ') : f.message;
  };

  return (
    <div className={styles.page}>
      <AppPageTitle
        title={sub.title || 'Untitled idea'}
        number={sub.reference}
        line="Governance"
        badge={<AppBadge variant={decided ? 'success' : 'info'}>{stageLabel}</AppBadge>}
        back={{ to: `/submissions/${id}/workspace`, label: 'Request' }}
        travelId={id}
        focus={done === null}
        stay={false}
      />
      {done !== null ? <AppDoneNote text={done} focus /> : null}
      {twoPane ? null : (
        <span>
          <AppInlineButton onClick={() => decisionRef.current?.querySelector<HTMLElement>('input, textarea, button')?.focus()}>Go to the decision</AppInlineButton>
        </span>
      )}
      <AppReviewDesk
        fill
        sheet
        split={3}
        requestHeading="What the IT domains said"
        requestBody={
          <div className={styles.left}>
            <AppDomainSaid peers={peers} doors={doors} answers={doorAnswers} definition={definition} answersState={doorsState} onRetry={onRetryDoors} />
            {scored.length > 0 ? <AppConfirmedScores submissionId={id} domains={scored} /> : null}
            {withSummary ? <AppCommitteeSummary governance decided={decided} submissionId={id} requestName={requestName} signoff={signoff} labels={labels} /> : null}
            <AppDisclosure title="The request" quiet>
              <AppAnswerList questions={asked} answers={sub.answers} short pairs empty="The submitter has not answered anything." />
            </AppDisclosure>
          </div>
        }
        workHeading="The decision"
        workBody={
          <div id="record" ref={decisionRef}>
            {decided ? (
              <DecidedBody id={id} definition={definition} viewId={desk.viewId} answers={sub.answers} />
            ) : (
              <>
                {said.updated !== null ? <Text role="status">{said.updated}</Text> : null}
                <AppDecisionForm definition={definition} viewId={desk.viewId} values={values} onChange={setValue} today={today} prefilledOn={prefilledOn} busy={desk.busy} notes={said.beside} />
              </>
            )}
          </div>
        }
        signOff={
          decided && reopen?.allowed !== true ? undefined : decided ? (
            <ReopenFoot
              action={reopen}
              definition={definition}
              submitterName={sub.submitter.name}
              describeError={failure}
              isConflict={(e) => toApiFailure(e).code === 'CONFLICT'}
              unconfirmed={unconfirmed === 'reopen'}
              read={read}
              onReload={onReload}
              onReopen={async (reason) => {
                onAttempt();
                try {
                  seen.own((await act.record.mutateAsync({ transitionId: 'reopen', expectedVersion: seen.get(), reason })).submission.version);
                } catch (e) {
                  if (!definite(e)) onUnconfirmed('reopen');
                  throw e;
                }
                onDone('reopened', `${requestName} was reopened.`);
              }}
            />
          ) : (
            <RecordFoot
              id={id}
              sentence={desk.sentence}
              blockedBy={desk.blockedBy}
              holds={desk.holds}
              problem={desk.problem}
              unconfirmed={unconfirmed === 'record'}
              read={read}
              busy={desk.busy}
              onRecord={() => void desk.recordIt()}
              onReload={onReload}
            />
          )
        }
      />
    </div>
  );
}
