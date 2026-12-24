/**
 * Governance (`/submissions/:id/governance`, intake team only): the step after IT domain review. The analyst sends
 * the request to a governance body once every routed IT domain has signed off and no misroute flag is open, then
 * records what the body decided: body, decision (one of the four outcomes the definition lists, D-90) and date
 * (D-4, D-34). While anything is missing the screen says exactly who or what it waits for.
 *
 * HCI: Constraints and Learned helplessness ("Waiting for Security and Legal", never a silent dead button),
 * Tolerance (nothing is sent until the form is whole; a failed save says nothing was recorded), Gulf of
 * evaluation (after recording, the decision is shown back in words).
 */
import { Spinner, Text, makeStyles } from '@fluentui/react-components';
import type { ReviewPeerView } from '@intake/shared/api/review';
import type { TransitionAction } from '@intake/shared/api/submissions';
import { GOVERNANCE_BODY_QUESTION_ID, GOVERNANCE_DECISION_QUESTION_ID } from '@intake/shared/api/review';
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { isAnswered } from '@intake/shared/engine/answers/index';
import { useId, useState } from 'react';
import { useParams } from 'react-router';
import { AppConfirmedScores } from '../../components/ai/scoring/AppConfirmedScores.tsx';
import { AppCommitteeSummary } from '../../components/ai/summary/AppCommitteeSummary.tsx';
import type { SignOffState } from '../../components/ai/summary/AppInsights.tsx';
import { AppBadge, AppButton, AppLink, AppMessageBar, AppRadioGroup } from '../../components/common/index.ts';
import { AppDateField, toIso } from '../../components/fields/AppDateField.tsx';
import { fieldEntry } from '../../components/fields/registry.ts';
import { AppPageTitle } from '../../components/layout/AppPageTitle.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { useListedRequest } from '../../hooks/queries/useQueues.ts';
import { ListedTitle } from '../Workspace/ListedTitle.tsx';
import { AppAnswerList } from '../../components/reviewer/AppAnswerList.tsx';
import { AppPanel } from '../../components/reviewer/AppPanel.tsx';
import { AppReasons } from '../../components/reviewer/AppReasons.tsx';
import { NotAvailable } from '../../components/reviewer/NotAvailable.tsx';
import { judgeReads, ReReadNotice, type Read } from '../../components/reviewer/rereads.tsx';
import { AppPeerSignOffs, joinNames, ReviewFailed } from '../../components/signoff/index.ts';
import { useGovernanceActions, useReview } from '../../hooks/queries/useDomains.ts';
import { useStaffDefinition } from '../../hooks/queries/useQueues.ts';
import { isStaffResponse, useWorkspaceSubmission } from '../../hooks/queries/useWorkspace.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { density, textStyle } from '../../theme/density.ts';
import { typedDayWords } from '../../components/common/dates.ts';

const useStyles = makeStyles({
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, maxWidth: density.width.read },
  text: { margin: 0, overflowWrap: 'anywhere' },
  form: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, alignItems: 'flex-start' },
  field: { alignSelf: 'stretch' },
  action: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, alignItems: 'flex-start' },
});

/** "16 December 2026": a saved year-month-day in words. Empty for text that is not a date. */
const inWords = (iso: string): string => typedDayWords(iso, { locale: 'en-GB' });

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

function GovernanceFor({ id }: { id: string }) {
  const submission = useWorkspaceSubmission(id);
  const staffData = isStaffResponse(submission.data) ? submission.data : undefined;
  const definition = useStaffDefinition(staffData?.submission.typeId, staffData?.definitionVersion);
  // Any review gives the whole list of peers. The decision closes the reviews, so an open one is preferred but a
  // signed-off one (and then any) still shows who signed after the decision.
  const reviews = staffData?.submission.domainReviews ?? [];
  const reviewDomain = (reviews.find((r) => r.closedAt === undefined) ?? reviews.find((r) => r.status === 'signedOff') ?? reviews[0])?.domain;
  const review = useReview(id, reviewDomain);
  const back = `/submissions/${id}/workspace`;
  const reads = judgeReads([
    { what: 'this request', query: submission },
    ...(staffData !== undefined ? [{ what: 'the questions', query: definition }] : []),
    ...(reviewDomain !== undefined ? [{ what: 'the sign-offs', query: review }] : []),
  ]);
  const failedPage = (r: Read) => (
    <ReviewFailed what={r.what} error={r.query.error} onRetry={() => void r.query.refetch()} backTo={r.what === 'this request' ? '/' : back} backLabel={r.what === 'this request' ? 'Back to the work queue' : 'Back to the request'} />
  );
  if (reads.state === 'gone') return reads.status === 403 ? <NotAvailable /> : failedPage(reads.read);
  if (reads.state === 'failed') return failedPage(reads.read);
  if (reads.state === 'loading')
    return (
      <>
        <ListedTitle id={id} page="Governance" back={{ to: `/submissions/${id}/workspace`, label: 'Request' }} />
        <LoadingWords id={id} />
      </>
    );
  if (!staffData || !definition.data) return <NotAvailable />;
  // The same elements on every render, so a failed re-read adds the notice without rebuilding the page (what is typed stays).
  return (
    <>
      <ReReadNotice failed={reads.failed} />
      <Loaded id={id} data={staffData} definition={definition.data} peers={review.data?.peers ?? []} />
    </>
  );
}

type Loaded = {
  id: string;
  data: NonNullable<ReturnType<typeof useWorkspaceSubmission>['data']> & { audience: 'staff' };
  definition: NonNullable<ReturnType<typeof useStaffDefinition>['data']>;
  peers: readonly ReviewPeerView[];
};

function Loaded({ id, data, definition, peers }: Loaded) {
  const styles = useStyles();
  const uid = useId();
  const sub = data.submission;
  const act = useGovernanceActions(id);
  const requestName = sub.reference ?? (sub.title || 'this request');
  usePageTitle({ request: sub.reference, page: 'Governance' });
  const stage = definition.workflow.stages.find((s) => s.id === sub.stage);
  const questions = new Map(definition.questions.map((q) => [q.id, q] as const));
  const view = definition.views.find((v) => v.questionIds.includes(GOVERNANCE_DECISION_QUESTION_ID));
  const q = (qid: string): Question | undefined => questions.get(qid);
  const bodyQ = q(GOVERNANCE_BODY_QUESTION_ID);
  const decisionQ = q(GOVERNANCE_DECISION_QUESTION_ID);
  const dateQ = q('gov.date');
  const action = (tid: string): TransitionAction | undefined => data.actions.find((a) => a.transitionId === tid);

  // What the definition scores and summarises in this stage; only confirmed results are shown here.
  const scoring = definition.aiTasks.filter((t) => t.kind === 'domainScore');
  const scored = peers.filter((p) => scoring.some((t) => t.domains === undefined || t.domains.includes(p.domain))).map((p) => ({ id: p.domain, label: p.label }));
  const withSummary = definition.aiTasks.some((t) => t.kind === 'committeeSummary');
  const signoffStates: Record<string, SignOffState> = Object.fromEntries(
    peers.map((p) => [p.domain, p.status === 'signedOff' ? { label: 'Signed off', variant: 'success' } : p.status === 'needsReReview' ? { label: 'Needs another look', variant: 'warning' } : { label: 'Waiting', variant: 'neutral' }] as const),
  );
  const domainLabels: Record<string, string> = Object.fromEntries(peers.map((p) => [p.domain, p.label]));
  const waiting = peers.filter((p) => p.status !== 'signedOff');
  const openFlags = sub.misrouteFlags.filter((f) => f.status === 'open');
  const holds: string[] = [
    ...(waiting.length > 0 ? [`Waiting for ${joinNames(waiting.map((p) => p.label))}.`] : []),
    ...(openFlags.length > 0 ? [`${joinNames(openFlags.map((f) => f.domain).map((d) => peers.find((p) => p.domain === d)?.label ?? d))} ${openFlags.length === 1 ? 'was' : 'were'} flagged as misrouted. The analyst resolves the flag first.`] : []),
  ];

  const [problem, setProblem] = useState<string | null>(null);
  const [body, setBody] = useState<string | undefined>(typeof sub.answers[GOVERNANCE_BODY_QUESTION_ID] === 'string' ? (sub.answers[GOVERNANCE_BODY_QUESTION_ID] as string) : undefined);
  const [bodyError, setBodyError] = useState<string | undefined>();
  // The date starts as today (the person's own calendar day) and can be changed; nothing else is pre-filled. What is saved is what is
  // in the field when the person records the decision. A date saved earlier is kept as it was.
  const [today] = useState(() => toIso(new Date()));
  const [form, setForm] = useState<Record<string, AnswerValue | undefined>>(() => ({
    ...Object.fromEntries(['gov.body', 'gov.decision', 'gov.date'].map((k) => [k, sub.answers[k]])),
    'gov.date': isAnswered(sub.answers['gov.date']) ? sub.answers['gov.date'] : today,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<string | null>(null);

  const describe = (error: unknown): string => {
    const f = toApiFailure(error);
    if (f.code === 'CONFLICT') return 'This request changed since you opened it. Reload the page and try again. Nothing was recorded.';
    const fields = f.error?.fieldErrors ? Object.values(f.error.fieldErrors).flat().join(' ') : '';
    return f.error?.blockedBy?.length ? f.error.blockedBy.join(' ') : fields || f.message;
  };

  const sendTo = action('toGovernance');
  const send = async (): Promise<void> => {
    setProblem(null);
    setDone(null);
    if (body === undefined) {
      setBodyError('Choose which governance body decides.');
      return;
    }
    setBodyError(undefined);
    try {
      await act.send.mutateAsync({ transitionId: 'toGovernance', expectedVersion: data.version, governanceBodyId: body });
      // The body chosen here is where "Record the decision" starts; it can still be changed there. The outcome is never pre-chosen.
      setForm((f) => ({ ...f, 'gov.body': f['gov.body'] ?? body }));
      setDone(`${requestName} was sent to governance.`);
    } catch (error) {
      setProblem(describe(error));
    }
  };

  const record = action('recordDecision');
  // The server only sees SAVED answers, so before the click it asks to "Answer X" for the questions typed on this screen.
  // Those are this form's own checks (it names what is missing when pressed, then saves and records), not blockers.
  const formLabels = new Set([bodyQ, decisionQ, dateQ].flatMap((x) => (x ? [x.label] : [])));
  const isFormAnswerReason = (reason: string): boolean => {
    const m = /^Answer\s+["'\u201c](.+?)["'\u201d]\s+to continue\.?$/.exec(reason.trim());
    return m?.[1] !== undefined && formLabels.has(m[1]);
  };
  const recordReasons = (record?.reasons ?? []).filter((r) => !isFormAnswerReason(r));
  const recordBlocked = holds.length > 0 || (record?.allowed === false && (record.reasons.length === 0 || recordReasons.length > 0));
  const recordIt = async (): Promise<void> => {
    setProblem(null);
    setDone(null);
    const next: Record<string, string> = {};
    if (!isAnswered(form['gov.body'])) next['gov.body'] = 'Choose which governance body decided.';
    if (!isAnswered(form['gov.decision'])) next['gov.decision'] = 'Choose what was decided.';
    if (!isAnswered(form['gov.date'])) next['gov.date'] = 'Enter the date of the decision.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    try {
      const answers: Record<string, AnswerValue | null> = {
        'gov.body': form['gov.body'] as AnswerValue,
        'gov.decision': form['gov.decision'] as AnswerValue,
        'gov.date': form['gov.date'] as AnswerValue,
      };
      const saved = await act.save.mutateAsync({ viewId: view?.id ?? 'governanceDecision', answers, commit: true, expectedVersion: data.version });
      await act.record.mutateAsync({ transitionId: 'recordDecision', expectedVersion: saved.version });
      setDone(`The decision for ${requestName} was recorded. The submitter can now read it.`);
    } catch (error) {
      const said = describe(error);
      // The conflict sentence already says it; it is said once.
      setProblem(said.endsWith('Nothing was recorded.') ? said : `${said} Nothing was recorded.`);
    }
  };

  const setField = (qid: string, v: AnswerValue | undefined): void => {
    setForm((f) => ({ ...f, [qid]: v }));
    setErrors((e) => {
      const { [qid]: _gone, ...rest } = e;
      void _gone;
      return rest;
    });
  };
  const field = (question: Question | undefined, required: boolean) => {
    if (!question) return null;
    const { Control } = fieldEntry(question.type);
    return (
      <div key={question.id} className={styles.field}>
        <Control question={question} value={form[question.id]} onChange={(v) => setField(question.id, v)} required={required} error={errors[question.id]} phiWarning={false} />
      </div>
    );
  };

  const recorded = sub.stage === 'decided' || stage?.kind === 'terminal';
  const govQuestions = [bodyQ, decisionQ, dateQ].filter((x): x is Question => x !== undefined);
  const stageWord = stage?.label ?? sub.stage;

  return (
    <div className={styles.page}>
      <AppPageTitle
        title={sub.title || 'Untitled idea'}
        number={sub.reference}
        line="Governance"
        badge={<AppBadge variant={recorded ? 'success' : 'info'}>{stageWord}</AppBadge>}
        back={{ to: `/submissions/${id}/workspace`, label: 'Request' }}
        travelId={id}
        focus
        stay={false}
      />

      <div role="status" aria-live="polite">
        {done ? (
          <AppMessageBar intent="success" title={done} />
        ) : null}
      </div>
      {problem ? (
        <div role="alert">
          <AppMessageBar intent="error" title="That was not done.">
            {problem}
          </AppMessageBar>
        </div>
      ) : null}

      <AppPanel title="Where each IT domain stands">
        <AppPeerSignOffs peers={peers} empty="No IT domain is reviewing this request." />
        {sub.stage === 'domainReview' || sub.stage === 'governance' ? (
          holds.length > 0 ? (
            <AppMessageBar intent="warning" title="Governance is blocked.">
              <ul className={styles.text}>
                {holds.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
              {openFlags.length > 0 ? <AppLink to={`/submissions/${id}/workspace`}>Resolve the flag in the routing panel</AppLink> : null}
            </AppMessageBar>
          ) : (
            <Text>Every IT domain has signed off.</Text>
          )
        ) : null}
      </AppPanel>

      {scored.length > 0 ? <AppConfirmedScores submissionId={id} domains={scored} /> : null}
      {withSummary ? <AppCommitteeSummary governance decided={recorded} submissionId={id} requestName={requestName} signoff={signoffStates} labels={domainLabels} /> : null}

      {sub.stage === 'domainReview' ? (
        <div id="send">
        <AppPanel title="Send to governance" prominent>
          {bodyQ ? (
            <>
              <AppRadioGroup label="Which governance body decides?" options={(bodyQ.options ?? []).map((o) => ({ value: o.id, label: o.label }))} value={body} onChange={(v) => { setBody(v); setBodyError(undefined); }} />
              {bodyError ? (
                <p role="alert" className={styles.text}>
                  {bodyError}
                </p>
              ) : null}
            </>
          ) : null}
          <div className={styles.action}>
            <AppButton
              variant="primary"
              disabledFocusable={act.send.isPending || holds.length > 0 || sendTo?.allowed === false}
              aria-describedby={holds.length > 0 || sendTo?.allowed === false ? `${uid}-send` : undefined}
              onClick={act.send.isPending || holds.length > 0 || sendTo?.allowed === false ? undefined : () => void send()}
            >
              Send to governance
            </AppButton>
            {holds.length > 0 || sendTo?.allowed === false ? <AppReasons id={`${uid}-send`} reasons={holds.length > 0 ? holds : (sendTo?.reasons ?? [])} fold={5} lead="Not yet:" /> : null}
          </div>
        </AppPanel>
        </div>
      ) : null}

      {sub.stage === 'governance' ? (
        <div id="record">
        <AppPanel title="Record the decision" prominent>
          <div className={styles.form}>
            {field(bodyQ, true)}
            {field(decisionQ, true)}
            {dateQ ? (
              <div key={dateQ.id} className={styles.field}>
                <AppDateField question={dateQ} value={form[dateQ.id]} onChange={(v) => setField(dateQ.id, v)} required error={errors[dateQ.id]} phiWarning={false} formatHint="whenUnreadable" />
              </div>
            ) : null}
            {typeof form['gov.date'] === 'string' && inWords(form['gov.date']) !== '' ? (
              <Text className={styles.text} role="status">
                {form['gov.date'] === today ? `Today, ${inWords(today)}. Change it if the body decided on another day.` : inWords(form['gov.date'])}
              </Text>
            ) : null}
            <div className={styles.action}>
              <AppButton
                variant="primary"
                disabledFocusable={act.save.isPending || act.record.isPending || recordBlocked}
                aria-describedby={recordBlocked ? `${uid}-record` : undefined}
                onClick={act.save.isPending || act.record.isPending || recordBlocked ? undefined : () => void recordIt()}
              >
                {`Record decision for ${requestName}`}
              </AppButton>
              {recordBlocked ? <AppReasons id={`${uid}-record`} reasons={holds.length > 0 ? holds : recordReasons} fold={5} lead="Not yet:" /> : <Text>The submitter reads the decision as soon as you record it.</Text>}
            </div>
          </div>
        </AppPanel>
        </div>
      ) : null}

      {recorded ? (
        <AppPanel title="The decision">
          <AppAnswerList questions={govQuestions} answers={sub.answers} empty="No decision was recorded." />
        </AppPanel>
      ) : null}

      {sub.stage !== 'domainReview' && sub.stage !== 'governance' && !recorded ? <Text>{`This request is in “${stageWord}”. Governance opens after IT domain review.`}</Text> : null}
    </div>
  );
}
