/**
 * DomainReview (`/submissions/:id/domains/:domain`, for the reviewer of that IT domain): one request, read by
 * one domain, on the review desk (ARCH-evidence-desk T18). From 1024 x 660 the request (with its files and past requests) is on the left and
 * the work on the right, each scrolling on its own, with the sign-off fixed under the work; narrower or shorter it is one column in the same
 * order. The work pane says, top to bottom: why this domain was asked (with Assign to me and the flag in one row), what the domain needs
 * (its questions, then the AI brief and past comparisons below them), the draft score, and the other domains' progress.
 * Other domains' sign-offs are text, never controls. A sign-off that is blocked says why: "Answer the question above." when that is the
 * whole reason and it is one set of questions saved final, else in the server's words.
 *
 * The tree never changes shape with the window, the evidence, the AI or loading: `DoorWork` and `AppSignOffField` are always drawn at the
 * same place, so a box someone is typing in is never rebuilt (ADR-E5).
 *
 * HCI: Gulf of evaluation (the state of each review in words), Constraints (blocked actions explain themselves),
 * Affordances (only this domain's own control is a control), Tolerance (withdraw with a reason; a flag is a
 * message, not a dead end), Synthesizability (a stale sign-off says the answers changed).
 */
import { Spinner, Text, makeStyles, tokens } from '@fluentui/react-components';
import type { DomainReviewDetail, ReviewPeerView } from '@intake/shared/api/review';
import type { AnswerValue, Definition, Question } from '@intake/shared/definitions/types';
import { isAnswered, isRequired, resolveVisibility } from '@intake/shared/engine/answers/index';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { TextAreaRowsContext } from '../../components/fields/AppTextAreaField.tsx';
import { AppFilesDisclosure } from '../../components/attachments/index.ts';
import { AppBadge, AppButton, AppDisclosure, AppMessageBar, AppSectionBoundary } from '../../components/common/index.ts';
import { AppDraftAnalysis } from '../../components/ai/scoring/AppDraftAnalysis.tsx';
import { AppDoorChecklist, DoorWork } from '../../components/doors/index.ts';
import { STATE_WORDS } from '../../components/doors/doorWords.ts';
import { AppFlagMisrouted } from '../../components/flags/index.ts';
import { AppAiAddedReason } from '../../components/routing/index.ts';
import { AppPageTitle } from '../../components/layout/AppPageTitle.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { AppDomainBars, AppStateMark, type DomainCounts, type StateName } from '../../components/progress/index.ts';
import { AppRequestReader, EvidenceProvider, RequestTextProvider, requestAnswers } from '../../components/evidence/index.ts';
import { AppReviewDesk } from '../../components/layout/index.ts';
import { AppPanel } from '../../components/reviewer/AppPanel.tsx';
import { NotAvailable } from '../../components/reviewer/NotAvailable.tsx';
import { judgeReads, ReReadNotice, type Read } from '../../components/reviewer/rereads.tsx';
import { AppSimilarRequests, retrievalApplies } from '../../components/similar/index.ts';
import { AppPeerSignOffs, AppSignOffField, REVIEW_STATUS, ReviewFailed, whenText } from '../../components/signoff/index.ts';
import { useDoorsOverview } from '../../hooks/queries/useDoors.ts';
import { REVIEW_KEY, useReview, useReviewActions } from '../../hooks/queries/useDomains.ts';
import { useMe } from '../../hooks/queries/useMe.ts';
import { useListedRequest, useStaffDefinition } from '../../hooks/queries/useQueues.ts';
import { isStaffResponse, useWorkspaceSubmission, WORKSPACE_SUBMISSION_KEY } from '../../hooks/queries/useWorkspace.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { density, media, textStyle } from '../../theme/density.ts';
import { UnsavedGuard } from '../../components/layout/unsaved/index.ts';
import { isAnswerLost } from '../../components/reviewer/answerLost.ts';
import { ReadAgainProvider } from '../../components/reviewer/ReadAgainProvider.tsx';
import { KeepSize } from './KeepSize.tsx';
import { ListedReviewTitle } from './ListedReviewTitle.tsx';
import { useBackToList } from '../../hooks/useBackToList.ts';
import { reviewScope } from '../../hooks/stepRecord.ts';
import { useSeenVersion, type SeenVersion } from '../../hooks/useSeenVersion.ts';
import { useQueryClient } from '@tanstack/react-query';

/** The label is always words, never colour alone. */
const TRIGGER_LABEL = { needed: 'Needed', toCheck: 'To check', alsoNeeded: 'Also needed', changedByHand: 'Changed by hand', addedByAi: 'Added automatically by AI' } as const;

const useStyles = makeStyles({
  // In two panes the page is exactly as tall as the window under the header, and the desk (the last child, with `fill`) takes what the title leaves.
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, [media.desk]: { height: density.fill } },
  work: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, minWidth: 0 },
  why: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, alignItems: 'flex-start' },
  // One row from 720 wide; on a phone one under the other, each button starting at the text's own left edge.
  people: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.inline,
    rowGap: density.gap.tight,
    alignSelf: 'stretch',
    [media.narrow]: { flexDirection: 'column', alignItems: 'flex-start' },
  },
  pullNarrow: { [media.narrow]: { marginLeft: `calc(-1 * (${density.pad.controlH} + ${tokens.strokeWidthThin}))` } },
  whyList: { margin: 0, paddingLeft: density.pad.cardH, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  requestSide: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  badges: { display: 'inline-flex', alignItems: 'center', columnGap: density.gap.inline },
  text: { margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
});

/** The first box to fill is two lines high when empty (it grows with what is typed), so the whole of it is in view when the page opens. */
const DESK_BOX_ROWS = 2;

/** A reason this short is said in the open; a longer one is folded, whole (ADR-E9). */
const REASON_OPEN_MAX = 160;

/** The requester's page is named "Your request"; the reviewer reads someone else's, so here it is "About the request" (UX-6). The pane around it is "The request". */
const readerTitle = (title: string): string => (title === 'Your request' ? 'About the request' : title);

/**
 * While the review reads. With its title already drawn from a list, the words alone say so (a spinner is a loop, and the title that
 * arrived is the sign that the page is on its way); without a title (a link opened from outside) the spinner stays.
 */
function Reading({ id, domain }: { id: string; domain: string }) {
  const listed = useListedRequest(id);
  if (!listed) return <Spinner label="Loading the review…" labelPosition="after" />;
  // The words stand where the due line will stand, so the page below does not move when the review arrives.
  return <ListedReviewTitle id={id} domain={domain} line={<span role="status">Loading the review…</span>} />;
}

/** The four states of the bar, from a review's own status. */
const barState = (status: ReviewPeerView['status'], working: boolean): StateName =>
  status === 'signedOff' ? 'signedOff' : status === 'stale' || status === 'needsReReview' ? 'again' : working ? 'working' : 'waiting';

/** One review at a time: moving to another request or domain starts a fresh page, so the sign-off note and what was read do not carry over. */
export function DomainReview() {
  const { id = '', domain = '' } = useParams();
  return <DomainReviewFor key={`${id}:${domain}`} id={id} domain={domain} />;
}

function DomainReviewFor({ id, domain }: { id: string; domain: string }) {
  const review = useReview(id, domain);
  const submission = useWorkspaceSubmission(id);
  const qc = useQueryClient();
  const seenVersion = useSeenVersion(review.data?.version, id, reviewScope(domain)); // what a write is conditional on: the version this reviewer saw
  // A Reload after a lost answer must read the review and the request (and not be trapped by any other panel that cannot be read).
  const readKeys = useMemo(() => [REVIEW_KEY(id, domain), WORKSPACE_SUBMISSION_KEY(id)], [id, domain]);
  const staffData = isStaffResponse(submission.data) ? submission.data : undefined;
  const definition = useStaffDefinition(staffData?.submission.typeId, staffData?.definitionVersion);
  const back = '/domains';
  const reads = judgeReads([{ what: 'this review', query: review }, { what: 'this request', query: submission }, ...(staffData !== undefined ? [{ what: 'the questions', query: definition }] : [])]);
  const failedPage = (r: Read) => <ReviewFailed what={r.what} error={r.query.error} onRetry={() => void r.query.refetch()} backTo={back} backLabel="Back to the domain queue" />;
  if (reads.state === 'gone') return reads.status === 403 ? <NotAvailable /> : failedPage(reads.read);
  if (reads.state === 'failed') return failedPage(reads.read);
  if (reads.state === 'loading') return <Reading id={id} domain={domain} />;
  if (!staffData || !definition.data || !review.data) return <NotAvailable />;
  // The same elements on every render, so a failed re-read adds the notice without rebuilding the page (what is typed stays).
  return (
    <ReadAgainProvider keys={readKeys} after={() => seenVersion.own(qc.getQueryData<DomainReviewDetail>(REVIEW_KEY(id, domain))?.version ?? seenVersion.get())}>
      <ReReadNotice failed={reads.failed} />
      <Loaded id={id} domain={domain} seen={seenVersion} detail={review.data} answers={staffData.submission.answers} definition={definition.data} />
    </ReadAgainProvider>
  );
}

function Loaded({ id, domain, seen: seenVersion, detail, answers, definition }: { id: string; seen: SeenVersion; domain: string; detail: DomainReviewDetail; answers: Record<string, AnswerValue>; definition: Definition }) {
  const styles = useStyles();
  const me = useMe();
  const act = useReviewActions(id, domain);
  const qc = useQueryClient();
  const doors = useDoorsOverview(id);
  // Text kept from the AI brief with "Add to my sign-off note"; the sign-off box appends it. Nothing is signed or saved by it.
  const [addedNote, setAddedNote] = useState<{ seq: number; text: string } | undefined>();
  // A review a colleague holds can be taken over, and cannot be given back: no Undo is offered.
  const [tookFrom, setTookFrom] = useState<string | null>(null);
  const takeWords = detail.assignee && !detail.assignedToMe ? `Take over from ${detail.assignee.name}` : 'Assign to me';
  const requestName = detail.reference ?? (detail.title || 'this request');
  usePageTitle({ request: detail.reference, page: `${detail.domainLabel} review` });
  const backToDomains = useBackToList(id, '/domains', reviewScope(domain));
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
  const groups = views.map(({ view, questions }) => ({ id: view.id, title: view.title, questions }));
  // The words of every question the request pane shows, in reading order, for finding what a claim quotes.
  const shown = views.flatMap((v) => v.questions);
  const shownKey = shown.map((q) => q.id).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `shown` is rebuilt every render; its ids (`shownKey`) say when it really changed
  const found = useMemo(() => requestAnswers(shown, answers), [shownKey, answers]);
  // The request is already on the left, so the door's view does not repeat it in an "Earlier answers" fold.
  const deskDefinition = useMemo(
    () => ({
      ...definition,
      views: definition.views.map((v) =>
        v.layout.kind === 'sectioned' && v.layout.context.includes('earlierAnswers') ? { ...v, layout: { ...v.layout, context: v.layout.context.filter((c) => c !== 'earlierAnswers') } } : v,
      ),
    }),
    [definition],
  );

  /** The server's reason in plain words (no side effect). */
  const reasonOf = (error: unknown): string => {
    const f = toApiFailure(error);
    if (f.code === 'CONFLICT') return 'This review changed since you opened it. It was read again; look at it and try again.';
    return f.error?.blockedBy?.length ? f.error.blockedBy.join(' ') : f.message;
  };
  // After a refusal the review is read again; once that read is drawn, what the reviewer sees is what the next write is conditional on
  // (one refusal, then the retry goes through). A read that failed changes nothing: the old version stays, and the page offers to read again.
  const readAgainAndFollow = async (follow: boolean): Promise<void> => {
    await act.reread();
    if (!follow) return; // a blocked sign-off is not a changed review: read again so the reasons are current, but the version seen stays
    const state = qc.getQueryState<DomainReviewDetail>(REVIEW_KEY(id, domain));
    if (state?.status === 'success' && state.data) seenVersion.own(state.data.version);
  };
  const describeError = (error: unknown): string => {
    const f = toApiFailure(error);
    if (f.code === 'CONFLICT' || f.error?.blockedBy?.length) void readAgainAndFollow(f.code === 'CONFLICT');
    return reasonOf(error);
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
  const blockedWords = blockedWordsFor(detail, definition, { ...answers, ...(doors.data?.answers ?? {}) });
  const reasonLines = detail.routedReasons && detail.routedReasons.length >= 2 ? detail.routedReasons : undefined;
  // Several rules always share one line, "Read the reasons (3)"; one reason is read in the open unless it is long.
  const reasonLong = reasonLines !== undefined || (detail.routedReason ?? '').length > REASON_OPEN_MAX;
  // The state of the one requirement, on the heading's line, unless the sign-off line already says the same ("Not started" beside
  // "First, answer the question above."). The checklist keeps its own copy, out of sight, for a screen reader.
  const lone = mine?.requirements.length === 1 ? mine.requirements[0] : undefined;
  const loneWord = lone ? STATE_WORDS[lone.state] : undefined;
  const sayState = lone !== undefined && loneWord !== undefined && !(blockedWords !== undefined && (lone.state === 'notStarted' || lone.state === 'inProgress'));
  const stateAside =
    sayState && loneWord ? (
      <span aria-hidden>
        <AppBadge variant={loneWord.variant}>{loneWord.label}</AppBadge>
      </span>
    ) : undefined;
  const noticed = peers.filter(needsNotice);
  // Moment 3's picture: one part of the bar for each IT domain of this request, this review's own part first among equals. When this
  // domain signs off its part fills and the tick beside the state is drawn.
  const ownState = barState(detail.status, mine?.requirements.some((r) => r.state === 'inProgress') === true);
  const counts = [ownState, ...peers.map((p) => barState(p.status, false))].reduce<DomainCounts>((n, st) => ({ ...n, [st]: n[st] + 1 }), { signedOff: 0, again: 0, working: 0, waiting: 0 });

  return (
    <UnsavedGuard>
    <RequestTextProvider answers={found}>
      <EvidenceProvider>
        <div className={styles.page}>
          <AppPageTitle
            title={detail.title || 'Untitled idea'}
            number={detail.reference}
            badge={
              <span className={styles.badges}>
                {/* The tick stands here only once this domain has signed off; until then the place is left out (it is drawn, moment 3, when it turns). */}
                <span hidden={ownState !== 'signedOff'}>
                  <AppStateMark state={ownState === 'signedOff' ? 'signedOff' : 'waiting'} />
                </span>
                <AppBadge variant={state.variant}>{state.word}</AppBadge>
                <AppDomainBars counts={counts} />
              </span>
            }
            line={`${detail.domainLabel} review${whenText(detail.openedAt) ? ` · asked on ${whenText(detail.openedAt)}` : ''}`}
            back={{ to: '/domains', label: 'Domain queue', onClick: backToDomains }}
            travelId={id}
            focus
          />

          <AppReviewDesk
            fill
            sheet
            workHeadingUnseen
            requestHeading="The request"
            requestBody={
              <div className={styles.requestSide}>
                <AppSectionBoundary what="The request">
                  <AppRequestReader groups={groups} answers={answers} titleFor={readerTitle} heading="The request" />
                </AppSectionBoundary>
                <AppFilesDisclosure submissionId={id} requestName={requestName} audienceNote="The submitter will see this file." />
                {retrievalApplies(definition, detail.domain) ? <AppSimilarRequests submissionId={id} domain={{ id: detail.domain, label: detail.domainLabel }} /> : null}
              </div>
            }
            workHeading={`${detail.domainLabel} review`}
            workBody={
              <TextAreaRowsContext.Provider value={DESK_BOX_ROWS}>
                <div className={styles.work}>
                  <AppPanel
                    flat
                    title={`Why ${detail.domainLabel} was asked`}
                    headingLevel={2}
                    aside={detail.routedKind ? <AppBadge variant="neutral">{TRIGGER_LABEL[detail.routedKind]}</AppBadge> : undefined}
                  >
                    <div className={styles.why}>
                      {/* An AI add: the first quote, then the fold with the AI's reading and the rule. The fixed reason would only repeat the badge. */}
                      {detail.routedKind === 'addedByAi' && detail.aiAdded ? (
                        <AppSectionBoundary what="The reason">
                          <AppAiAddedReason look="desk" evidence={detail.aiAdded.evidence} inference={detail.aiAdded.inference} criterionShort={detail.aiAdded.criterionShort} />
                        </AppSectionBoundary>
                      ) : reasonLong ? (
                        <AppDisclosure quiet moves title={reasonLines ? `Read the reasons (${reasonLines.length})` : 'Read the reason'}>
                          {reasonLines ? (
                            <ul className={styles.whyList}>
                              {reasonLines.map((line) => (
                                <li key={line} className={styles.text}>
                                  {line}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className={styles.text}>{detail.routedReason}</p>
                          )}
                        </AppDisclosure>
                      ) : (
                        <p className={styles.text}>{detail.routedReason || 'No reason was recorded for this routing.'}</p>
                      )}
                      {signedOff && !detail.assignee ? null : (
                        <div className={styles.people}>
                          {/* The first save or the sign-off takes an unassigned review (D-77), so the line says who has it as soon as that happens. */}
                          <Text role="status">{tookFrom && detail.assignedToMe ? `Taken over from ${tookFrom}.` : detail.assignee ? `Assigned to ${detail.assignedToMe ? 'you' : detail.assignee.name}.` : 'Not assigned.'}</Text>
                          {detail.assignedToMe || signedOff ? null : (
                            <AppButton
                              className={styles.pullNarrow}
                              variant="ghost"
                              aria-label={`${takeWords}, ${requestName}`}
                              disabledFocusable={!detail.actions.assignToMe.allowed || act.assign.isPending}
                              onClick={
                                detail.actions.assignToMe.allowed && me.data
                                  ? () => {
                                      const from = detail.assignee && !detail.assignedToMe ? detail.assignee.name : null;
                                      act.assign.mutate({ oid: me.data.oid, expectedVersion: seenVersion.get() }, { onSuccess: (r) => { seenVersion.own(r.review.version); setTookFrom(from); }, onError: (e) => void describeError(e) });
                                    }
                                  : undefined
                              }
                            >
                              {takeWords}
                            </AppButton>
                          )}
                          <AppFlagMisrouted
                            compact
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
                        </div>
                      )}
                      {/* A lost answer is said by the page (it may have been done); only a refusal says it was not, with the server's reason. */}
                      {act.assign.isError && !isAnswerLost(act.assign.error) ? (
                        <div role="alert">
                          <AppMessageBar intent="error" title={detail.assignee && !detail.assignedToMe ? 'It was not taken over.' : 'It was not assigned to you.'}>
                            {reasonOf(act.assign.error)}
                          </AppMessageBar>
                        </div>
                      ) : null}
                    </div>
                  </AppPanel>

                  {requirements.length > 0 ? (
                    <AppPanel flat title={`What ${detail.domainLabel} needs`} headingLevel={2} aside={stateAside}>
                      {mine && mine.requirements.length > 0 ? (
                        <DoorWork
                          look="desk"
                          submissionId={id}
                          requestName={requestName}
                          overview={mine}
                          definition={deskDefinition}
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
                        <AppDoorChecklist flat requirements={requirements} requestName={requestName} blockedReasons={blocked} headingLevel={3} />
                      )}
                    </AppPanel>
                  ) : null}

                  {scores ? <AppDraftAnalysis submissionId={id} domain={detail.domain} requestName={requestName} look="desk" /> : null}

                  <AppPanel flat title="Other IT domains" headingLevel={2}>
                    <div className={styles.why}>
                      <p className={styles.text}>{peerLine(peers)}</p>
                      {noticed.length > 0 ? <p className={styles.text}>{noticed.map((p) => `${p.label} ${noticeWord(p)}`).join('. ')}.</p> : null}
                      {peers.length > 0 ? (
                        <AppDisclosure quiet moves title="Names and states">
                          <AppPeerSignOffs peers={peers} />
                        </AppDisclosure>
                      ) : null}
                    </div>
                  </AppPanel>
                </div>
              </TextAreaRowsContext.Provider>
            }
            signOff={
              <AppPanel flat title="Your sign-off" headingLevel={2}>
                <KeepSize held={signedOff}>
                  <AppSignOffField
                    compact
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
                    actorName={me.data?.name}
                    {...(blockedWords ? { blockedWords } : {})}
                    onSignOff={async (comment) => {
                      seenVersion.own((await act.signOff.mutateAsync({ comment, expectedVersion: seenVersion.get() })).review.version);
                    }}
                    onWithdraw={async (reason) => {
                      seenVersion.own((await act.withdraw.mutateAsync({ reason, expectedVersion: seenVersion.get() })).review.version);
                    }}
                  />
                </KeepSize>
              </AppPanel>
            }
          />
        </div>
      </EvidenceProvider>
    </RequestTextProvider>
    </UnsavedGuard>
  );
}

/** One line for the other domains: how many, and how many are signed off. Their names and states are one press away. */
function peerLine(peers: readonly ReviewPeerView[]): string {
  const n = peers.length;
  if (n === 0) return 'No other IT domain is reviewing this request.';
  const done = peers.filter((p) => p.status === 'signedOff').length;
  if (done === 0) return n === 1 ? '1 other, not signed off yet' : `${n} others, none signed off yet`;
  if (done === n) return n === 1 ? '1 other, signed off' : `All ${n} others signed off`;
  return `${done} of ${n} others signed off`;
}

/** A domain that needs a look from the reader is named in the open: the AI added it and it is still waiting, or its sign-off needs another look. */
const needsNotice = (p: ReviewPeerView): boolean => p.status === 'stale' || p.status === 'needsReReview' || (p.addedByAi === true && p.status !== 'signedOff');
const noticeWord = (p: ReviewPeerView): string =>
  p.status === 'stale' || p.status === 'needsReReview' ? 'needs another look' : 'was added by AI and is waiting for review';

/**
 * "Answer the question above." (ADR-E9) replaces the server's "Security sign-off needs: Security questions answered" only when that is
 * the whole reason: the server names exactly one unmet requirement, it is the domain's only requirement, its kind is questions, and its
 * answers are final when saved. In every other case, and with an older server, the server's own sentence is shown (returns undefined).
 */
function blockedWordsFor(detail: DomainReviewDetail, definition: Definition, answers: Record<string, AnswerValue>): readonly string[] | undefined {
  const unmet = detail.actions.signOff.unmetRequirementIds;
  const only = detail.requirements?.length === 1 ? detail.requirements[0] : undefined;
  if (!only || unmet?.length !== 1 || unmet[0] !== only.requirementId || only.kind !== 'questions' || only.answersFinalOnSave !== true) return undefined;
  const ids = definition.views.find((v) => v.id === only.viewId)?.questionIds ?? [];
  if (ids.length <= 1) return ['Answer the question above.'];
  // The words say what is required right now: a question that is required by a condition counts when the condition holds with the answers
  // as they stand, and one that is not shown counts for nothing (the same rule the form draws "(required)" by).
  const { visible, answers: effective } = resolveVisibility(definition, answers);
  const required = ids.filter((qid) => {
    const q = definition.questions.find((x) => x.id === qid);
    return q !== undefined && visible.has(qid) && isRequired(q, effective);
  }).length;
  return [required === 0 ? 'Answer the questions above.' : required === 1 ? 'Answer the question above.' : 'Answer the required questions above.'];
}
