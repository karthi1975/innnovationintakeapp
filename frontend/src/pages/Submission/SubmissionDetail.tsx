/**
 * SubmissionDetail (`/submissions/:id`): the requester's request page (ARCH-all-screens screen 5, D-98).
 * Top to bottom: the title and the one line on where it is and what comes next, what was asked of the person (the only red button is
 * "Answer"), what is needed from them, the picture of the request (sent, one lane per IT domain, governance, decided), the decision, and the
 * folds: your answers, not needed, files, history. Nothing here is a flag, an unchecked draft, the AI's own sentence or a staff answer.
 */
import { Text, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { SubmitterSubmissionResponse } from '@intake/shared/api/submissions';
import { useNavigate, useParams } from 'react-router';
import { AppSubmitterRequestExport } from '../../components/export/index.ts';
import { AppButton } from '../../components/common/index.ts';
import { AppPageTitle } from '../../components/layout/AppPageTitle.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { AppInfoRequestBanner, answersOf, domainProgress, isReopened, requiredLeft, whereLine } from '../../components/submission/index.ts';
import { AppNeededFromYou } from '../../components/doors/index.ts';
import { useDoorsOverview } from '../../hooks/queries/useDoors.ts';
import { useListedMine, useSubmission } from '../../hooks/queries/useSubmissions.ts';
import { useDefinition, useTypes } from '../../hooks/queries/useTypes.ts';
import { ReReadNotice, judgeReads } from '../../components/reviewer/rereads.tsx';
import { density, textStyle } from '../../theme/density.ts';
import { isSubmitterView, Loading, LoadFailed, NotSubmitterView } from '../Intake/pageState.tsx';
import { BODY_ID, DATE_ID, OUTCOME_ID, decisionWords } from './decisionWords.ts';
import { decidersOf, withRuleWords } from './requestFacts.ts';
import { RequestFolds, answerLines, type AnswerLine } from './RequestFolds.tsx';
import { RequestPicture } from './RequestPicture.tsx';
import type { PinnedDefinition } from '../../services/typesService.ts';
import { decisionText } from '../../components/submission/format.ts';

const useStyles = makeStyles({
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, maxWidth: '70rem' },
  sub: { color: tokens.colorNeutralForeground2 },
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  list: { margin: 0, paddingLeft: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  row: { display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalXXS },
  label: { fontWeight: tokens.fontWeightSemibold },
  dd: { margin: 0 },
  value: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  small: { ...textStyle.small, color: tokens.colorNeutralForeground2 },
  where: { margin: 0 },
});

/** One request at a time: moving to another request starts a fresh page. */
export function SubmissionDetail() {
  const { id = '' } = useParams();
  return <SubmissionDetailFor key={id} id={id} />;
}

function SubmissionDetailFor({ id }: { id: string }) {
  const submission = useSubmission(id);
  const listed = useListedMine(id);
  const view = submission.data && isSubmitterView(submission.data) ? submission.data.view : undefined;
  const definition = useDefinition(view?.typeId, submission.data && isSubmitterView(submission.data) ? submission.data.definitionVersion : undefined);
  const types = useTypes();
  usePageTitle({ request: view?.reference, page: 'Your request' });
  const reads = judgeReads([{ what: 'your request', query: submission }]);
  if (reads.state === 'loading')
    return (
      <>
        {/* The title the row had, in the first commit, where the title that travelled from Home lands. */}
        {listed ? <AppPageTitle title={listed.title || 'Untitled idea'} line={listed.reference} back={{ to: '/', label: 'Home' }} travelId={id} /> : null}
        <Loading what="your request" />
      </>
    );
  if (reads.state === 'gone' || reads.state === 'failed')
    return <LoadFailed what={reads.read.what} error={reads.read.query.error} onRetry={() => void reads.read.query.refetch()} />;
  if (!submission.data || !isSubmitterView(submission.data)) return <NotSubmitterView />;
  const typeLabel = types.data?.find((t) => t.id === view?.typeId)?.label ?? view?.typeId ?? '';
  // The same elements on every render, so a failed re-read adds the notice without rebuilding the page.
  return (
    <>
      <ReReadNotice failed={reads.failed} />
      <Detail submission={submission.data} definition={definition.data} definitionLoading={definition.isPending} typeLabel={typeLabel} />
    </>
  );
}

function Detail({
  submission,
  definition,
  definitionLoading,
  typeLabel,
}: {
  submission: SubmitterSubmissionResponse;
  definition: PinnedDefinition | undefined;
  definitionLoading: boolean;
  typeLabel: string;
}) {
  const styles = useStyles();
  const navigate = useNavigate();
  const v = submission.view;
  const drafting = v.stage.id === 'draft';
  const doors = useDoorsOverview(v.id);
  // The server still sends the request for information after the reply; it is asked only while the request is.
  const info = v.stage.id === 'moreInfo' ? v.infoRequest : undefined;

  const round1 = definition?.views.find((x) => x.id === 'round1')?.questionIds ?? [];
  const decisionIds = Object.keys(v.decision?.answers ?? {});
  const mine = definition ? answerLines(definition, round1, v.answers) : [];
  const recorded = definition
    ? answerLines(
        definition,
        Object.keys(v.answers).filter((k) => !round1.includes(k) && !decisionIds.includes(k)),
        v.answers,
      )
    : [];

  const progress = domainProgress({ routing: v.routing, reviews: v.domainReviews, items: doors.data?.submitterItems ?? v.doors });
  const deciders = decidersOf(v, definition);
  const rows = withRuleWords(progress.rows, deciders);
  const words = decisionWords(v);
  // The line says the outcome, the body and the day; the section below is only for a field the line does not say.
  const said = new Set([words?.outcome ? OUTCOME_ID : '', words?.body ? BODY_ID : '', words?.on ? DATE_ID : '']);
  const decision: AnswerLine[] =
    v.stage.id !== 'decided'
      ? []
      : (v.decision?.fields ?? []).flatMap((f) => {
          const value = v.decision?.answers[f.id];
          return value === undefined || said.has(f.id) ? [] : [{ id: f.id, label: f.label, text: decisionText(value, f.options) }];
        });
  const sentOn = (v.history.find((h) => h.action === 'submit') ?? v.history[0])?.at;
  const left = drafting && definition ? requiredLeft(definition, 'round1', answersOf(v.answers)) : undefined;
  const where = whereLine({
    stageId: v.stage.id,
    stageLabel: v.stage.label,
    domains: { total: progress.total, signedOff: progress.signed },
    governanceBody: v.governanceBody,
    // The view's own stageEnteredAt is what Home shows too, also after an Undo.
    movedAt: v.stageEnteredAt,
    decision: words,
    left,
    asked: info ? { by: info.askedBy, questions: info.askedQuestionIds.length + info.followUps.length, at: info.at } : undefined,
    disqualified: v.disqualification ? { reason: v.disqualification.reason } : undefined,
    reopened: isReopened(v.stage.id, v.history) ? { reason: v.history.at(-1)?.reason } : undefined,
  });

  const askedLines = (info?.askedQuestionIds ?? []).map((qid) => ({
    id: qid,
    label: definition?.questions.find((q) => q.id === qid)?.label ?? qid,
    to: `/submissions/${v.id}/edit?question=${encodeURIComponent(qid)}`,
  }));
  const name = v.reference ?? (v.title || 'your request');

  return (
    <div className={styles.page}>
      <div className={styles.stack}>
        <AppPageTitle title={v.title || 'Untitled idea'} line={v.reference ? `${v.reference} · ${typeLabel}` : undefined} back={{ to: '/', label: 'Home' }} travelId={v.id} />
        <p className={styles.where}>
          <strong>{where.now}</strong>
          {where.next ? ` ${where.next}` : ''}
        </p>
      </div>

      {info ? (
        <AppInfoRequestBanner
          quiet
          askedBy={info.askedBy}
          at={info.at}
          message={info.message}
          asked={askedLines}
          followUps={info.followUps.length}
          onAnswer={() => void navigate(`/submissions/${v.id}/respond`)}
        />
      ) : null}

      {doors.data ? (
        <AppNeededFromYou
          submissionId={v.id}
          requestName={name}
          overview={doors.data}
          definition={definition}
          requestAnswers={Object.fromEntries(Object.entries(v.answers).map(([k, a]) => [k, a.value]))}
        />
      ) : null}

      {drafting ? (
        <div>
          <AppButton variant="secondary" onClick={() => void navigate(`/submissions/${v.id}/edit`)}>
            Continue your draft
          </AppButton>
        </div>
      ) : null}

      {decision.length > 0 ? (
        <section aria-labelledby="decision-heading" className={styles.stack}>
          <Text as="h2" id="decision-heading" className={styles.label}>
            The decision
          </Text>
          <dl className={styles.list}>
            {decision.map((d) => (
              <div key={d.id} className={styles.row}>
                <dt className={styles.small}>{d.label}</dt>
                <dd className={mergeClasses(styles.value, styles.dd)}>{d.text}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {progress.rows.length > 0 ? <RequestPicture view={v} rows={rows} total={progress.total} signed={progress.signed} deciders={deciders} sentOn={sentOn} /> : null}

      <RequestFolds view={v} mine={mine} recorded={recorded} notNeeded={progress.notInvolved} definitionLoading={definitionLoading} requestName={name} />
      {drafting ? null : (
        <div>
          <AppSubmitterRequestExport view={v} definition={definition} typeLabel={typeLabel} />
        </div>
      )}
    </div>
  );
}
