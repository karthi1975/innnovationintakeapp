/**
 * Governance (`/submissions/:id/governance`, intake team only): where the decision is recorded and read. This file reads the request, its
 * pinned definition and the IT domains' sign-offs and decides what to show: loading, "not available", a failed read, the coordinator's page
 * (a request still in IT domain review is sent there: "Send to governance" lives only on that page), a short sentence for an earlier stage,
 * or the desk. It also holds the choices made, ABOVE the desk, so Reload (which starts the desk again) never loses one.
 *
 * Whether a request is "still in domain review" is decided only from a read made since this page opened (`useWorkspaceSubmission` never
 * shows a copy cached before), so a stage cached before "Send to governance" cannot send the person back.
 *
 * HCI: Constraints and Learned helplessness (what is missing is said by name), Tolerance (a failure says whether anything was recorded;
 * every choice is kept), Gulf of evaluation (after recording, the decision is read back in words).
 */
import { Spinner } from '@fluentui/react-components';
import type { StaffSubmissionResponse } from '@intake/shared/api/submissions';
import type { AnswerValue, Definition } from '@intake/shared/definitions/types';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useParams } from 'react-router';
import { AppLink } from '../../components/common/index.ts';
import { viewQuestions, governanceViewId } from '../../components/governance/index.ts';
import { AppPageTitle } from '../../components/layout/AppPageTitle.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { UnsavedGuard } from '../../components/layout/unsaved/index.ts';
import { toIso } from '../../components/fields/AppDateField.tsx';
import { readFresh, ReadAgainContext } from '../../components/reviewer/answerLost.ts';
import { PageDoubtBanner } from '../../components/reviewer/LostNotice.tsx';
import { judgeReads, NotAvailable, ReReadNotice, StepWords, StepWordsContext, type Read } from '../../components/reviewer/index.ts';
import { GOVERNANCE_BODY_QUESTION_ID } from '@intake/shared/api/review';
import { ReviewFailed } from '../../components/signoff/index.ts';
import { useDoorsOverview } from '../../hooks/queries/useDoors.ts';
import { useReview } from '../../hooks/queries/useDomains.ts';
import { useListedRequest, useStaffDefinition } from '../../hooks/queries/useQueues.ts';
import { useSeenVersion } from '../../hooks/useSeenVersion.ts';
import { isStaffResponse, useWorkspaceSubmission, WORKSPACE_SUBMISSION_KEY } from '../../hooks/queries/useWorkspace.ts';
import { installWriteGate } from '../../services/writeGate.ts';
import { ListedTitle } from '../Workspace/ListedTitle.tsx';
import { DecidedNotice } from './DecidedNotice.tsx';
import { GovernanceDesk } from './GovernanceDesk.tsx';
import type { Choices } from './useDecisionDesk.ts';
import { mergeSaved, ownSaved, setChoice, startOf, type DeskStart } from './savedMerge.ts';

/** One request at a time: moving to another request starts a fresh page, so the choices made do not carry over. */
export function Governance() {
  const { id = '' } = useParams();
  return <GovernanceFor key={id} id={id} />;
}

/** With the title already drawn from a list, the words alone say it is loading (a spinner is a loop); without one, the spinner. */
function LoadingWords({ id }: { id: string }) {
  const listed = useListedRequest(id);
  return listed ? <div role="status">Loading governance…</div> : <Spinner label="Loading governance…" labelPosition="after" />;
}

/**
 * What the form starts as: only the saved body, and the date as today. The server keeps the old outcome and date when a request is
 * reopened, so none of them is ever the starting choice (D-34): the outcome is chosen again every time.
 */
function startingChoices(definition: Definition, answers: Readonly<Record<string, AnswerValue | undefined>>, today: string): Choices {
  const out: Choices = {};
  for (const q of viewQuestions(definition, governanceViewId(definition))) out[q.id] = undefined;
  if (GOVERNANCE_BODY_QUESTION_ID in out) out[GOVERNANCE_BODY_QUESTION_ID] = answers[GOVERNANCE_BODY_QUESTION_ID];
  if ('gov.date' in out) out['gov.date'] = today;
  return out;
}

function GovernanceFor({ id }: { id: string }) {
  const qc = useQueryClient();
  const submission = useWorkspaceSubmission(id);
  const staffData = isStaffResponse(submission.data) ? submission.data : undefined;
  const seen = useSeenVersion(staffData?.version, id); // what a write is conditional on: the version this person saw, not the newest read
  const definition = useStaffDefinition(staffData?.submission.typeId, staffData?.definitionVersion);
  // Any review gives the whole list of peers. The decision closes the reviews, so an open one is preferred but a
  // signed-off one (and then any) still shows who signed after the decision.
  const reviews = staffData?.submission.domainReviews ?? [];
  const reviewDomain = (reviews.find((r) => r.closedAt === undefined) ?? reviews.find((r) => r.status === 'signedOff') ?? reviews[0])?.domain;
  const review = useReview(id, reviewDomain);
  const doors = useDoorsOverview(id);
  const [reloads, setReloads] = useState(0);
  const [done, setDone] = useState<{ kind: 'recorded' | 'reopened'; text: string } | null>(null);
  // A step whose answer was lost: it may or may not have been taken. Held here, above the desk, until a fresh read (Reload) clears it.
  const [unconfirmed, setUnconfirmed] = useState<'record' | 'reopen' | null>(null);
  const [attempted, setAttempted] = useState(false);
  // The page's doubt: from a write whose answer was lost (any step or panel on it) until the page was read again. No write leaves meanwhile.
  const [doubt, setDoubt] = useState(false);
  const doubtNow = useRef(false);
  // Lost writes, counted: a read that began before the last one proves nothing about it and never ends the doubt (nor is shared with a later Reload).
  const losses = useRef(0);
  const readStartedAt = useRef(-1);
  const [notices, setNotices] = useState(0);
  const addNotice = useCallback(() => {
    setNotices((n) => n + 1);
    return () => setNotices((n) => n - 1);
  }, []);
  const hold = (): void => {
    losses.current += 1;
    doubtNow.current = true;
    setDoubt(true);
  };
  useEffect(() => {
    doubtNow.current = doubt;
  }, [doubt]);
  useEffect(
    () =>
      installWriteGate({
        inDoubt: () => doubtNow.current,
        lost: hold,
      }),
    [],
  );
  // The read made after Reload: until one has succeeded, an unconfirmed step stays unconfirmed.
  const [read, setRead] = useState<'idle' | 'reading' | 'failed'>('idle');
  // When the read that settles an unconfirmed step was made: it counts only once the page shows data at least that new (see `fresh`).
  const [readAt, setReadAt] = useState<number | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  const [words] = useState(() => new StepWords());
  const [today, setToday] = useState(() => toIso(new Date()));
  const [openedOn, setOpenedOn] = useState(() => toIso(new Date()));
  const [dateSet, setDateSet] = useState(false);
  const [start, setStart] = useState<DeskStart | null>(null);
  // Only the WORDS follow the real day (focus, the tab shown, every render). The date in the field is never changed by the page after it was shown.
  const real = toIso(new Date());
  if (real !== today) setToday(real);
  useEffect(() => {
    const look = (): void => setToday(toIso(new Date()));
    window.addEventListener('focus', look);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.removeEventListener('focus', look);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  const back = `/submissions/${id}/workspace`;
  const reads = judgeReads([
    { what: 'this request', query: submission },
    ...(staffData !== undefined ? [{ what: 'the questions', query: definition }] : []),
    ...(reviewDomain !== undefined ? [{ what: 'the sign-offs', query: review }] : []),
  ]);
  const failedPage = (r: Read) => (
    <ReviewFailed
      what={r.what}
      error={r.query.error}
      onRetry={() => void r.query.refetch()}
      backTo={r.what === 'this request' ? '/' : back}
      backLabel={r.what === 'this request' ? 'Back to the work queue' : 'Back to the request'}
    />
  );
  if (reads.state === 'gone') return reads.status === 403 ? <NotAvailable /> : failedPage(reads.read);
  if (reads.state === 'failed') return failedPage(reads.read);
  if (reads.state === 'loading')
    return (
      <>
        <ListedTitle id={id} page="Governance" back={{ to: back, label: 'Request' }} />
        <LoadingWords id={id} />
      </>
    );
  if (!staffData || !definition.data) return <NotAvailable />;
  const sub = staffData.submission;
  // Still in IT domain review: "Send to governance" is on the coordinator's page. `replace`, so Back does not return to a page that bounces.
  if (sub.stage === 'domainReview') return <Navigate to={back} replace />;

  // The choices start when the request arrives in governance (from the first read made since; the date is the real day, nothing left over, what is shown is seen).
  if (sub.stage !== 'governance' && start !== null) setStart(null);
  else if (sub.stage === 'governance' && start === null) {
    setStart(startOf(startingChoices(definition.data, sub.answers, real), sub.answers));
    seen.own(staffData.version);
    setOpenedOn(real);
    setDateSet(false);
    setDone(null);
    setAttempted(false);
    setUnconfirmed(null);
    setRead('idle');
    setReadAt(null);
  }
  const values = start?.values ?? {};
  if (sub.stage === 'governance' && !wasOpen) setWasOpen(true);
  const reload = (): Promise<boolean> => {
    const started = losses.current;
    if (read === 'reading' && readStartedAt.current === started) return Promise.resolve(false); // one read at a time: pressed twice, the first is still going
    readStartedAt.current = started;
    setReloads((n) => n + 1);
    setRead('reading');
    setReadAt(null);
    void qc.invalidateQueries({ queryKey: ['review', id] });
    // The same reading as everywhere: offline, or a read that failed, leaves the doubt (see `readFresh`).
    return readFresh(qc, [WORKSPACE_SUBMISSION_KEY(id)]).then(
      (at) => {
        if (losses.current !== started) {
          if (readStartedAt.current === started) setRead('idle');
          return false;
        } // began before a later lost write: it does not count, and a newer Reload speaks for itself
        setReadAt(at);
        return true;
      },
      () => {
        if (readStartedAt.current === started) setRead(losses.current === started ? 'failed' : 'idle');
        return false;
      },
    );
  };
  // Unconfirmed ends together with the fresh data being shown, never before: a read that has answered but is not drawn yet changes nothing.
  const fresh = readAt !== null && submission.dataUpdatedAt >= readAt;
  const stillUnconfirmed = fresh ? null : unconfirmed;
  const shownRead = fresh ? 'idle' : read;
  // Once the fresh data is drawn the matter is settled for good: it does not come back at a later Reload.
  // The read itself is finished whether or not anything was in doubt: a Reload from the "blocked" notice must not leave "reading" behind (the next press would be ignored).
  if (fresh) {
    if (staffData) seen.own(staffData.version); // a read they asked for (Reload) is one they now see
    setStart((s) => (s === null ? s : mergeSaved(s, sub.answers, dateSet, definition.data))); // what a colleague saved meanwhile
    if (unconfirmed !== null || doubt) {
      setDoubt(false);
      setUnconfirmed(null);
    }
    setRead('idle');
    setReadAt(null);
  }
  const doneText = done !== null && (done.kind === 'recorded') === (sub.stage === 'decided') ? done.text : null;
  const colleague = sub.stage === 'decided' && wasOpen && doneText === null;
  const refreshAfterRefusal = (): void => {
    void qc.invalidateQueries({ queryKey: ['review', id] });
    void submission.refetch();
    void doors.refetch();
  };
  const governing = sub.stage === 'governance' || sub.stage === 'decided';
  return (
    <ReadAgainContext.Provider value={{ page: true, doubt, state: shownRead, run: reload, markLost: hold, notices, addNotice }}>
      <StepWordsContext.Provider value={words}>
        <UnsavedGuard>
          <PageDoubtBanner />
          <ReReadNotice failed={reads.failed} />
          {colleague ? <DecidedNotice id={id} attempted={attempted} /> : null}
          {governing ? (
            <GovernanceDesk
              key={`${sub.stage}:${reloads}`}
              id={id}
              data={staffData}
              seen={seen}
              definition={definition.data}
              peers={review.data?.peers ?? []}
              doors={doors.data?.requirements ?? []}
              doorAnswers={doors.data?.answers ?? {}}
              doorsState={doors.isError ? 'failed' : doors.data === undefined ? 'loading' : 'ready'}
              onRetryDoors={() => void doors.refetch()}
              values={values}
              baseline={start?.baseline ?? {}}
              notes={start?.notes ?? []}
              onSaved={(sent) => setStart((s) => (s === null ? s : ownSaved(s, sent)))}
              today={today}
              prefilledOn={dateSet ? undefined : openedOn}
              setValue={(qid, v) => {
                if (qid === 'gov.date') setDateSet(true);
                setStart((s) => (s === null ? s : setChoice(s, qid, v)));
              }}
              done={doneText}
              onDone={(kind, text) => setDone({ kind, text })}
              onReload={() => void reload()}
              unconfirmed={stillUnconfirmed}
              read={shownRead}
              onUnconfirmed={(kind) => {
                hold();
                setReadAt(null);
                setRead('idle');
                setUnconfirmed(kind);
              }}
              onAttempt={() => setAttempted(true)}
              onRefresh={refreshAfterRefusal}
            />
          ) : (
            <Earlier id={id} data={staffData} definition={definition.data} done={doneText} />
          )}
        </UnsavedGuard>
      </StepWordsContext.Provider>
    </ReadAgainContext.Provider>
  );
}

/** A request that has not reached governance (or was taken back): one sentence, and the way to the request. */
function Earlier({ id, data, definition, done }: { id: string; data: StaffSubmissionResponse; definition: Definition; done: string | null }) {
  const sub = data.submission;
  const stage = definition.workflow.stages.find((s) => s.id === sub.stage);
  const final = stage?.kind === 'terminal';
  usePageTitle({ request: sub.reference, page: 'Governance' });
  return (
    <>
      <AppPageTitle
        title={sub.title || 'Untitled idea'}
        number={sub.reference}
        line="Governance"
        back={{ to: `/submissions/${id}/workspace`, label: 'Request' }}
        travelId={id}
        focus
        stay={false}
      />
      {done !== null ? <div role="status">{done}</div> : null}
      <p>
        {final ? `This request is in “${stage?.label ?? sub.stage}”.` : `This request is in “${stage?.label ?? sub.stage}”. Governance opens after IT domain review.`}{' '}
        <AppLink to={`/submissions/${id}/workspace`}>Go to the request</AppLink>
      </p>
    </>
  );
}
