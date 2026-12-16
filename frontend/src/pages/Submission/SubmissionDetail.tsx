/**
 * SubmissionDetail (`/submissions/:id`): the submitter's request page (DESIGN-intake-ux 6.4).
 * Top to bottom: any question waiting for the person (above everything), the stage strip, the status block
 * (where it is, who has it, what is next, last change), then progressive disclosure for the rest. Every
 * disclosure carries a count and is closed on arrival; an empty one says so in words.
 * HCI: Gulf of evaluation, Perceptibility (stage, owner, next step always visible), Synthesizability
 * (history), Value-sensitive design (decision and reasons shown), Simplicity (details are one click away).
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
import { AppInfoRequestBanner, AppStatusBlock, formatWhen, stripItems, type StatusRow } from '../../components/submission/index.ts';
import { AppNeededFromYou, historyLabel } from '../../components/doors/index.ts';
import { useDoorsOverview } from '../../hooks/queries/useDoors.ts';
import { useSubmission } from '../../hooks/queries/useSubmissions.ts';
import { useDefinition, useTypes } from '../../hooks/queries/useTypes.ts';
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

export function SubmissionDetail() {
  const { id = '' } = useParams();
  const submission = useSubmission(id);
  const type = submission.data && isSubmitterView(submission.data) ? submission.data.view.typeId : undefined;
  const definition = useDefinition(type, submission.data && isSubmitterView(submission.data) ? submission.data.definitionVersion : undefined);
  const types = useTypes();
  usePageTitle('Your request');
  if (submission.isPending) return <Loading what="your request" />;
  if (submission.isError) return <LoadFailed what="your request" error={submission.error} onRetry={() => void submission.refetch()} />;
  if (!isSubmitterView(submission.data)) return <NotSubmitterView />;
  const typeLabel = types.data?.find((t) => t.id === type)?.label ?? type ?? '';
  return <Detail submission={submission.data} definition={definition.data} definitionLoading={definition.isPending} typeLabel={typeLabel} />;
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
    rows.push({ term: 'Who has it now', detail: drafting || info ? 'You' : (v.assignee?.name ?? 'The intake team') });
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
          <AppBadge variant={drafting ? 'neutral' : v.stage.id === 'moreInfo' ? 'warning' : 'info'}>{drafting ? 'Draft, not sent' : v.stage.label}</AppBadge>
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

        <AppDisclosure title="What the intake team recorded" count={recorded.length}>
          {recorded.length === 0 ? (
            <Text>Nothing yet. You see each answer here once the analyst has finished writing it.</Text>
          ) : (
            <>
              <Text className={styles.small}>Written by the analyst, for the intake team.</Text>
              <ul className={styles.list}>
                {recorded.map((l) => (
                  <li key={l.id} className={styles.row}>
                    <span className={styles.label}>{l.label}</span>
                    <span className={styles.value}>{l.text}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </AppDisclosure>

        <AppDisclosure title="Which IT domains are involved, and why" count={v.routing.filter((r) => r.routed).length}>
          {v.routing.length === 0 ? (
            <Text>Not decided yet. Each domain and the reason will be listed here.</Text>
          ) : (
            <ul className={styles.list}>
              {v.routing.map((r) => (
                <li key={r.domain} className={styles.row}>
                  <span className={styles.inline}>
                    <span className={styles.label}>{r.label}</span>
                    <AppBadge variant={r.routed ? 'info' : 'neutral'}>{r.routed ? 'Involved' : 'Not involved'}</AppBadge>
                  </span>
                  <span className={styles.value}>{r.reason}</span>
                </li>
              ))}
            </ul>
          )}
        </AppDisclosure>

        <AppDisclosure title="Domain sign-offs" count={v.domainReviews.filter((r) => r.status === 'signedOff').length} defaultOpen={v.domainReviews.some((r) => r.comment !== undefined || r.withdrawalReason !== undefined)}>
          {v.domainReviews.length === 0 ? (
            <Text>No domain is reviewing this request yet.</Text>
          ) : (
            <ul className={styles.list}>
              {v.domainReviews.map((r) => (
                <li key={r.domain} className={styles.row}>
                  <span className={styles.inline}>
                    <span className={styles.label}>{r.label}</span>
                    <AppBadge variant={r.status === 'signedOff' ? 'success' : r.status === 'needsReReview' ? 'warning' : 'neutral'}>
                      {r.status === 'signedOff' ? 'Signed' : r.status === 'needsReReview' ? 'Needs another look' : 'Waiting'}
                    </AppBadge>
                  </span>
                  {r.reviewer ? <span>{`${r.reviewer}${r.signedOffAt ? `, ${formatWhen(r.signedOffAt)}` : ''}`}</span> : null}
                  {r.comment ? <span className={styles.value}>{`“${r.comment}”`}</span> : null}
                  {r.withdrawalReason ? <span className={styles.value}>{`Withdrawn: ${r.withdrawalReason}`}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </AppDisclosure>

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

        {v.noCommitteeSummary ? null : (
          <AppDisclosure title="Summary for the committee" note={v.committeeSummary ? undefined : 'not written yet'}>
            <Text className={styles.value}>{v.committeeSummary ?? 'It has not been written yet.'}</Text>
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
