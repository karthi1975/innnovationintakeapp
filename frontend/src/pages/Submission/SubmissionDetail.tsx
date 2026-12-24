/**
 * SubmissionDetail (`/submissions/:id`): the submitter's request page (DESIGN-intake-ux 6.4).
 * Top to bottom: any question waiting for the person (above everything), the stage strip, the status block
 * (where it is, who has it, what is next, last change), then progressive disclosure for the rest. Every
 * other disclosure carries a count and is closed on arrival; an empty one says so in words.
 * HCI: Gulf of evaluation, Perceptibility (stage, owner, next step always visible), Synthesizability
 * (history), Value-sensitive design (decision and reasons shown), Simplicity (details are one click away).
 * The IT domains are ONE open list with status and reason (`AppDomainProgress`), not three places.
 */
import { Text, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useState } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { HistoryList } from './HistoryList.tsx';
import type { SubmitterSubmissionResponse } from '@intake/shared/api/submissions';
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import type { PinnedDefinition } from '../../services/typesService.ts';
import { useNavigate, useParams } from 'react-router';
import { AppFilesDisclosure } from '../../components/attachments/index.ts';
import { AppSubmitterRequestExport } from '../../components/export/index.ts';
import { AppBadge, AppButton, AppDisclosure, AppLink } from '../../components/common/index.ts';
import { formatAnswer } from '../../components/fields/registry.ts';
import { AppStageStrip } from '../../components/layout/AppStageStrip.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { AppDomainProgress } from '../../components/submission/AppDomainProgress.tsx';
import { holderOf } from '../../components/submission/holder.ts';
import { stageVariant } from '../../components/submission/stageVariant.ts';
import { AppInfoRequestBanner, AppStatusBlock, formatWhen, stripItems, type StatusRow } from '../../components/submission/index.ts';
import { AppNeededFromYou, historyLabel } from '../../components/doors/index.ts';
import { useDoorsOverview } from '../../hooks/queries/useDoors.ts';
import { useSubmission } from '../../hooks/queries/useSubmissions.ts';
import { useDefinition, useTypes } from '../../hooks/queries/useTypes.ts';
import { ReReadNotice, judgeReads } from '../../components/reviewer/rereads.tsx';
import { isSubmitterView, Loading, LoadFailed, NotSubmitterView } from '../Intake/pageState.tsx';

const useStyles = makeStyles({
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, maxWidth: density.width.read },
  titleRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
  title: { ...textStyle.pageTitle },
  sub: { color: tokens.colorNeutralForeground2 },
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  list: { margin: 0, paddingLeft: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  row: { display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalXXS },
  label: { fontWeight: tokens.fontWeightSemibold },
  dd: { margin: 0 },
  value: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  small: { ...textStyle.small, color: tokens.colorNeutralForeground2 },
  inline: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
});

/** One request at a time: moving to another request starts a fresh page. */
export function SubmissionDetail() {
  const { id = '' } = useParams();
  return <SubmissionDetailFor key={id} id={id} />;
}

function SubmissionDetailFor({ id }: { id: string }) {
  const submission = useSubmission(id);
  const type = submission.data && isSubmitterView(submission.data) ? submission.data.view.typeId : undefined;
  const definition = useDefinition(type, submission.data && isSubmitterView(submission.data) ? submission.data.definitionVersion : undefined);
  const types = useTypes();
  usePageTitle('Your request');
  const reads = judgeReads([{ what: 'your request', query: submission }]);
  if (reads.state === 'loading') return <Loading what="your request" />;
  if (reads.state === 'gone' || reads.state === 'failed') return <LoadFailed what={reads.read.what} error={reads.read.query.error} onRetry={() => void reads.read.query.refetch()} />;
  if (!submission.data || !isSubmitterView(submission.data)) return <NotSubmitterView />;
  const typeLabel = types.data?.find((t) => t.id === type)?.label ?? type ?? '';
  // The same elements on every render, so a failed re-read adds the notice without rebuilding the page.
  return (
    <>
      <ReReadNotice failed={reads.failed} />
      <Detail submission={submission.data} definition={definition.data} definitionLoading={definition.isPending} typeLabel={typeLabel} />
    </>
  );
}

interface AnswerLine {
  id: QuestionId;
  label: string;
  text: string;
  note?: string | undefined;
}

/** A decision answer in words: a choice by its label, a date as "March 31, 2026", anything else as it is. */
function decisionText(value: AnswerValue, options: readonly { id: string; label: string }[] | undefined): string {
  if (typeof value === 'string') {
    const choice = options?.find((o) => o.id === value);
    if (choice) return choice.label;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
    return value;
  }
  return typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
}

function lines(def: PinnedDefinition, ids: readonly QuestionId[], answers: Readonly<Record<QuestionId, { value: AnswerValue; provenance?: string | undefined }>>): AnswerLine[] {
  const out: AnswerLine[] = [];
  for (const id of ids) {
    const q = def.questions.find((x) => x.id === id);
    const a = answers[id];
    if (q && a) out.push({ id, label: q.label, text: formatAnswer(q, a.value), note: a.provenance });
  }
  return out;
}

function Detail({ submission, definition, definitionLoading, typeLabel }: { submission: SubmitterSubmissionResponse; definition: PinnedDefinition | undefined; definitionLoading: boolean; typeLabel: string }) {
  const styles = useStyles();
  const navigate = useNavigate();
  const v = submission.view;
  const drafting = v.stage.id === 'draft';
  const round1 = definition?.views.find((x) => x.id === 'round1')?.questionIds ?? [];
  const mine = definition ? lines(definition, round1, v.answers) : [];
  const decisionIds = Object.keys(v.decision?.answers ?? {});
  const recorded = definition
    ? lines(
        definition,
        Object.keys(v.answers).filter((k) => !round1.includes(k) && !decisionIds.includes(k)),
        v.answers,
      )
    : [];
  // The server names each decision question and its choices, in the order to read them.
  const decision: AnswerLine[] = (v.decision?.fields ?? []).flatMap((f) => {
    const value = v.decision?.answers[f.id];
    return value === undefined ? [] : [{ id: f.id, label: f.label, text: decisionText(value, f.options) }];
  });
  const info = v.infoRequest;
  const last = v.history.at(-1);
  const [historyOpened, setHistoryOpened] = useState(false);
  const doors = useDoorsOverview(v.id);

  const rows: StatusRow[] = [];
  if (v.disqualification) {
    rows.push({ term: 'Where it is', detail: `Not going forward · ${formatWhen(v.disqualification.at)}` });
    rows.push({ term: 'Reason given', detail: v.disqualification.reason });
    rows.push({ term: 'What is next', detail: v.whatHappensNext });
  } else {
    rows.push({ term: 'Where it is', detail: v.stage.label });
    rows.push({ term: 'Who has it now', detail: holderOf(v, drafting) });
    rows.push({ term: 'What is next', detail: v.whatHappensNext });
  }
  if (last) rows.push({ term: 'Last change', detail: `${formatWhen(last.at)} · ${last.actor}: ${historyLabel(last.action, last.label)}${last.reason ? ` (“${last.reason}”)` : ''}` });

  const askedLines = (info?.askedQuestionIds ?? []).map((qid) => ({
    id: qid,
    label: definition?.questions.find((q) => q.id === qid)?.label ?? qid,
    to: `/submissions/${v.id}/edit?question=${encodeURIComponent(qid)}`,
  }));

  return (
    <div className={styles.page}>
      <AppLink to="/">‹ Your requests</AppLink>
      <div className={styles.stack}>
        <div className={styles.titleRow}>
          <Text as="h1" className={styles.title}>
            {v.title || 'Untitled idea'}
          </Text>
          <AppBadge variant={stageVariant(v.stage.id)}>{drafting ? 'Draft, not sent' : v.stage.label}</AppBadge>
        </div>
        {v.reference ? <Text className={styles.sub}>{`${v.reference} · ${typeLabel}`}</Text> : null}
        {drafting ? null : <AppSubmitterRequestExport view={v} definition={definition} typeLabel={typeLabel} />}
      </div>

      {info ? (
        <AppInfoRequestBanner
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
          requestName={v.reference ?? (v.title || 'your request')}
          overview={doors.data}
          definition={definition}
          requestAnswers={Object.fromEntries(Object.entries(v.answers).map(([k, a]) => [k, a.value]))}
        />
      ) : null}

      <AppStageStrip stages={stripItems(v.stageStrip)} label="Where this request is in the process" />

      {drafting ? (
        <div>
          <AppButton variant="primary" onClick={() => void navigate(`/submissions/${v.id}/edit`)}>
            Continue your draft
          </AppButton>
        </div>
      ) : null}

      <AppStatusBlock label="Where your request is" rows={rows} />
      {decision.length > 0 ? (
        <section aria-labelledby="decision-heading" className={styles.stack}>
          <Text as="h2" id="decision-heading" className={styles.label}>
            The decision
          </Text>
          <dl className={styles.list}>
            {decision.map((d) => (
              <div key={d.id} className={styles.row}>
                <dt className={styles.small}>{d.label}</dt>
                <dd className={mergeClasses(styles.value, styles.dd)}>
                  {d.text}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      {drafting && v.routing.length === 0 && v.domainReviews.length === 0 && (doors.data?.submitterItems ?? []).length === 0 ? null : (
        <AppDomainProgress routing={v.routing} reviews={v.domainReviews} items={doors.data?.submitterItems} />
      )}
      <Text>
        {!drafting && !info && !v.disqualification ? 'Nothing is needed from you right now. ' : ''}
        We do not send email. Anything we need from you appears under “Waiting for you” on the start page.
      </Text>

      <div className={styles.stack}>
        <AppDisclosure title="Your answers" count={mine.length}>
          {definitionLoading ? <Text>Loading your answers…</Text> : null}
          {!definitionLoading && mine.length === 0 ? <Text>You have not answered any questions yet.</Text> : null}
          <ul className={styles.list}>
            {mine.map((l) => (
              <li key={l.id} className={styles.row}>
                <span className={styles.label}>{l.label}</span>
                <span className={styles.value}>{l.text}</span>
                {l.note ? <span className={styles.small}>{l.note}</span> : null}
              </li>
            ))}
          </ul>
        </AppDisclosure>

        {recorded.length > 0 ? (
          <AppDisclosure title="What the intake team recorded" count={recorded.length}>
            <Text className={styles.small}>Written by the analyst, for the intake team.</Text>
            <ul className={styles.list}>
              {recorded.map((l) => (
                <li key={l.id} className={styles.row}>
                  <span className={styles.label}>{l.label}</span>
                  <span className={styles.value}>{l.text}</span>
                </li>
              ))}
            </ul>
          </AppDisclosure>
        ) : drafting || decision.length > 0 ? null : (
          <Text className={styles.small}>Nothing recorded by the intake team yet.</Text>
        )}

        {v.noScores ? null : (
          <AppDisclosure title="Scores" count={v.scores.length}>
            {v.scores.length === 0 ? (
              <Text>No confirmed score yet.</Text>
            ) : (
              <ul className={styles.list}>
                {v.scores.map((s) => (
                  <li key={s.domain} className={styles.row}>
                    <span className={styles.label}>{`${s.label}: ${s.score}${s.scaleMax !== undefined ? ` of ${s.scaleMax}` : ''}${s.rubricLabel ? ` (${s.rubricLabel})` : ''}`}</span>
                    <span className={styles.value}>{s.rationale}</span>
                    <span className={styles.value}>{`Confirmed by ${s.confirmedBy}`}</span>
                    {s.outdatedLabel ? <AppBadge variant="warning">{s.outdatedLabel}</AppBadge> : null}
                  </li>
                ))}
              </ul>
            )}
          </AppDisclosure>
        )}

        {v.noCommitteeSummary || v.committeeSummary === undefined ? null : (
          <AppDisclosure title="Summary for the committee">
            <Text className={styles.value}>{v.committeeSummary}</Text>
            {v.committeeSummaryOutdatedLabel ? <AppBadge variant="warning">{v.committeeSummaryOutdatedLabel}</AppBadge> : null}
          </AppDisclosure>
        )}

        <AppFilesDisclosure submissionId={v.id} requestName={v.reference ?? (v.title || 'your request')} initialCount={v.attachments.length} />

        <AppDisclosure title="History" count={v.history.length} onToggle={(open) => open && setHistoryOpened(true)}>
          {historyOpened ? <HistoryList id={v.id} /> : null}
        </AppDisclosure>
      </div>
    </div>
  );
}
