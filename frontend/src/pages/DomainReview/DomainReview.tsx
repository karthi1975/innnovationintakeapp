/**
 * DomainReview (`/submissions/:id/domains/:domain`, for the reviewer of that IT domain): one request, read by
 * one domain. Top to bottom: why this domain was asked (D-48) with "Flag as misrouted" beside it, the request's answers
 * read-only, files, past requests, what this domain needs (its requirements), then the sign-off and the other domains' progress.
 * Other domains' sign-offs are text, never controls. A sign-off that is blocked says why in the server's words.
 *
 * HCI: Gulf of evaluation (the state of each review in words), Constraints (blocked actions explain themselves),
 * Affordances (only this domain's own control is a control), Tolerance (withdraw with a reason; a flag is a
 * message, not a dead end), Synthesizability (a stale sign-off says the answers changed).
 */
import { Spinner, Text, makeStyles } from '@fluentui/react-components';
import type { DomainReviewDetail } from '@intake/shared/api/review';
import type { AnswerValue, Definition, Question } from '@intake/shared/definitions/types';
import { isAnswered } from '@intake/shared/engine/answers/index';
import { useState } from 'react';
import { useParams } from 'react-router';
import { AppFilesDisclosure } from '../../components/attachments/index.ts';
import { AppBadge, AppButton, AppDisclosure, AppLink, AppMessageBar } from '../../components/common/index.ts';
import { AppDraftAnalysis } from '../../components/ai/scoring/AppDraftAnalysis.tsx';
import { AppDoorChecklist, DoorWork } from '../../components/doors/index.ts';
import { AppFlagMisrouted } from '../../components/flags/index.ts';
import { AppAiAddedReason } from '../../components/routing/index.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { AppAnswerList } from '../../components/reviewer/AppAnswerList.tsx';
import { AppPanel } from '../../components/reviewer/AppPanel.tsx';
import { NotAvailable } from '../../components/reviewer/NotAvailable.tsx';
import { judgeReads, ReReadNotice, type Read } from '../../components/reviewer/rereads.tsx';
import { AppSimilarRequests, retrievalApplies } from '../../components/similar/index.ts';
import { AppPeerSignOffs, AppSignOffField, REVIEW_STATUS, ReviewFailed, whenText } from '../../components/signoff/index.ts';
import { useDoorsOverview } from '../../hooks/queries/useDoors.ts';
import { useReview, useReviewActions } from '../../hooks/queries/useDomains.ts';
import { useMe } from '../../hooks/queries/useMe.ts';
import { useStaffDefinition } from '../../hooks/queries/useQueues.ts';
import { isStaffResponse, useWorkspaceSubmission } from '../../hooks/queries/useWorkspace.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { density, textStyle } from '../../theme/density.ts';

/** The label is always words, never colour alone. */
const TRIGGER_LABEL = { needed: 'Needed', toCheck: 'To check', alsoNeeded: 'Also needed', changedByHand: 'Changed by hand', addedByAi: 'Added automatically by AI' } as const;

const useStyles = makeStyles({
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, maxWidth: density.width.read },
  titleRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
  title: { ...textStyle.pageTitle },
  text: { margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
});

/** The requester's page calls the answers "Your request"; the reviewer reads someone else's, so here it is "The request" (UX-6). */
const readerTitle = (title: string): string => (title === 'Your request' ? 'The request' : title);

/** One review at a time: moving to another request or domain starts a fresh page, so the sign-off note and what was read do not carry over. */
export function DomainReview() {
  const { id = '', domain = '' } = useParams();
  return <DomainReviewFor key={`${id}:${domain}`} id={id} domain={domain} />;
}

function DomainReviewFor({ id, domain }: { id: string; domain: string }) {
  const review = useReview(id, domain);
  const submission = useWorkspaceSubmission(id);
  const staffData = isStaffResponse(submission.data) ? submission.data : undefined;
  const definition = useStaffDefinition(staffData?.submission.typeId, staffData?.definitionVersion);
  const back = '/domains';
  const reads = judgeReads([
    { what: 'this review', query: review },
    { what: 'this request', query: submission },
    ...(staffData !== undefined ? [{ what: 'the questions', query: definition }] : []),
  ]);
  const failedPage = (r: Read) => <ReviewFailed what={r.what} error={r.query.error} onRetry={() => void r.query.refetch()} backTo={back} backLabel="Back to the domain queue" />;
  if (reads.state === 'gone') return reads.status === 403 ? <NotAvailable /> : failedPage(reads.read);
  if (reads.state === 'failed') return failedPage(reads.read);
  if (reads.state === 'loading') return <Spinner label="Loading the review…" labelPosition="after" />;
  if (!staffData || !definition.data || !review.data) return <NotAvailable />;
  // The same elements on every render, so a failed re-read adds the notice without rebuilding the page (what is typed stays).
  return (
    <>
      <ReReadNotice failed={reads.failed} />
      <Loaded id={id} domain={domain} detail={review.data} answers={staffData.submission.answers} definition={definition.data} />
    </>
  );
}

function Loaded({ id, domain, detail, answers, definition }: { id: string; domain: string; detail: DomainReviewDetail; answers: Record<string, AnswerValue>; definition: Definition }) {
  const styles = useStyles();
  const me = useMe();
  const act = useReviewActions(id, domain);
  const doors = useDoorsOverview(id);
  // Text kept from the AI brief with "Add to my sign-off note"; the sign-off box appends it. Nothing is signed or saved by it.
  const [addedNote, setAddedNote] = useState<{ seq: number; text: string } | undefined>();
  const requestName = detail.reference ?? (detail.title || 'this request');
  usePageTitle(`${detail.domainLabel} review: ${requestName}`);
  const state = REVIEW_STATUS[detail.status];
  const peers = detail.peers.filter((p) => p.domain !== detail.domain);
  const requirements = detail.requirements ?? [];
  const answered = (q: Question): boolean => q.scope !== 'door' && isAnswered(answers[q.id]);
  // A question that several views show (the earlier answers repeat in later views) is read once, where it first appears.
  const seen = new Set<string>();
  const views = definition.views
    .map((v) => ({
      view: v,
      questions: v.questionIds.flatMap((qid) => {
        const q = definition.questions.find((x) => x.id === qid);
        if (!q || !answered(q) || seen.has(qid)) return [];
        seen.add(qid);
        return [q];
      }),
    }))
    .filter((v) => v.questions.length > 0);

  const describeError = (error: unknown): string => {
    const f = toApiFailure(error);
    if (f.code === 'CONFLICT') {
      void act.reread();
      return 'This review changed since you opened it. It was read again; look at it and try again.';
    }
    if (f.error?.blockedBy?.length) {
      void act.reread();
      return f.error.blockedBy.join(' ');
    }
    return f.message;
  };

  const mine = doors.data ? { ...doors.data, requirements: doors.data.requirements.filter((r) => r.domain === detail.domain) } : undefined;
  // The definition says whether this domain is scored at this stage.
  const scores = definition.aiTasks.some((t) => t.kind === 'domainScore' && t.stages.includes(detail.stage.id) && (t.domains === undefined || t.domains.includes(detail.domain)));
  const signedOff = detail.status === 'signedOff';
  // Once signed, the page shows the signed state: what blocked a sign-off no longer matters.
  const blocked = detail.actions.signOff.allowed || signedOff ? [] : detail.actions.signOff.reasons;
  // The note box is there and editable while the domain's work is open and unsigned, even while sign-off is blocked (the Sign off
  // button stays blocked); what is typed stays in the box until sign-off.
  const noteOpen = !detail.closed && !signedOff;

  return (
    <div className={styles.page}>
      <AppLink to="/domains">‹ Domain queue</AppLink>
      <div className={styles.stack}>
        <div className={styles.titleRow}>
          <Text as="h1" className={styles.title}>
            {`${detail.reference ? `${detail.reference} ` : ''}${detail.title || 'Untitled idea'}`}
          </Text>
          <AppBadge variant={state.variant}>{state.word}</AppBadge>
        </div>
        <Text>{`${detail.domainLabel} review · ${detail.stage.label}${whenText(detail.openedAt) ? ` · asked on ${whenText(detail.openedAt)}` : ''}`}</Text>
      </div>

      <AppPanel title={`Why ${detail.domainLabel} was asked`}>
        {detail.routedKind ? (
          <div>
            <AppBadge variant="neutral">{TRIGGER_LABEL[detail.routedKind]}</AppBadge>
          </div>
        ) : null}
        {/* An AI add: the evidence, then the AI's one sentence (marked), then the criterion, all here, no click. The fixed reason would only repeat the badge. */}
        {detail.routedKind === 'addedByAi' && detail.aiAdded ? (
          <AppAiAddedReason evidence={detail.aiAdded.evidence} inference={detail.aiAdded.inference} criterionShort={detail.aiAdded.criterionShort} />
        ) : (
          <p className={styles.text}>{detail.routedReason || 'No reason was recorded for this routing.'}</p>
        )}
        {signedOff && !detail.assignee ? null : (
          <div className={styles.titleRow}>
            {/* The first save or the sign-off takes an unassigned review (D-77), so the line says who has it as soon as that happens. */}
            <Text role="status">{detail.assignee ? `Assigned to ${detail.assignedToMe ? 'you' : detail.assignee.name}.` : 'Nobody has taken this review yet.'}</Text>
            {detail.assignedToMe || signedOff ? null : (
              <AppButton
                variant="secondary"
                aria-label={`Assign ${requestName} to me`}
                disabledFocusable={!detail.actions.assignToMe.allowed || act.assign.isPending}
                onClick={
                  detail.actions.assignToMe.allowed && me.data
                    ? () => act.assign.mutate({ oid: me.data.oid, expectedVersion: detail.version }, { onError: (e) => void describeError(e) })
                    : undefined
                }
              >
                Assign to me
              </AppButton>
            )}
          </div>
        )}
        {act.assign.isError ? (
          <div role="alert">
            <AppMessageBar intent="error" title="It was not assigned to you.">
              Nothing changed. The review was read again.
            </AppMessageBar>
          </div>
        ) : null}
        <AppFlagMisrouted
          domainLabel={detail.domainLabel}
          requestName={requestName}
          flags={detail.flags}
          action={detail.actions.flagMisrouted}
          handler={definition.workflow.routingConfirmation === 'none' ? 'intake coordinator' : 'business analyst'}
          describeError={describeError}
          onFlag={async (reason) => {
            await act.flag.mutateAsync({ reason });
          }}
        />
      </AppPanel>

      <AppPanel title="The request">
        {views.length === 0 ? <span>Nothing has been answered yet.</span> : null}
        {views.map(({ view, questions }) => (
          <AppDisclosure key={view.id} title={readerTitle(view.title)} count={questions.length}>
            <AppAnswerList questions={questions} answers={answers} />
          </AppDisclosure>
        ))}
      </AppPanel>

      <AppFilesDisclosure submissionId={id} requestName={requestName} audienceNote="The submitter will see this file." />

      {retrievalApplies(definition, detail.domain) ? <AppSimilarRequests submissionId={id} domain={{ id: detail.domain, label: detail.domainLabel }} /> : null}

      {requirements.length > 0 ? (
        <AppPanel title={`What ${detail.domainLabel} needs`}>
          {mine && mine.requirements.length > 0 ? (
            <DoorWork
              submissionId={id}
              requestName={requestName}
              overview={mine}
              definition={definition}
              requestAnswers={answers}
              extras={{ title: detail.title, ...(detail.reference ? { reference: detail.reference } : {}) }}
              reference={detail.reference}
              requestTitle={detail.title}
              sample={definition.rubrics.some((r) => r.status === 'sample')}
              phiWarning={me.data?.capabilities.phiWarning ?? true}
              blockedReasons={blocked}
              headingLevel={3}
              workStartsOpen={!signedOff}
              domainLabel={detail.domainLabel}
              {...(noteOpen ? { onAddToSignOffNote: (text: string) => setAddedNote((prev) => ({ seq: (prev?.seq ?? 0) + 1, text })) } : {})}
            />
          ) : (
            <AppDoorChecklist requirements={requirements} requestName={requestName} blockedReasons={blocked} headingLevel={3} />
          )}
        </AppPanel>
      ) : null}

      {scores ? <AppDraftAnalysis submissionId={id} domain={detail.domain} requestName={requestName} /> : null}

      <AppPanel title="Your sign-off" prominent>
        <AppSignOffField
          domainLabel={detail.domainLabel}
          requestName={requestName}
          status={detail.status}
          closed={detail.closed}
          signedOff={detail.signedOff}
          withdrawal={detail.withdrawal}
          signOff={detail.actions.signOff}
          withdraw={detail.actions.withdrawSignOff}
          describeError={describeError}
          addedNote={addedNote}
          onSignOff={async (comment) => {
            await act.signOff.mutateAsync({ comment, expectedVersion: detail.version });
          }}
          onWithdraw={async (reason) => {
            await act.withdraw.mutateAsync({ reason, expectedVersion: detail.version });
          }}
        />
      </AppPanel>

      <AppPanel title="Other IT domains" aside={<span>Read only</span>}>
        <AppPeerSignOffs peers={peers} />
      </AppPanel>
    </div>
  );
}
