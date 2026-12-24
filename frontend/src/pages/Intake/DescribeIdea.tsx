/**
 * DescribeIdea (`/submissions/:id/describe`): AI intake on one screen (D-53). The person's own words on the
 * left, the whole round-1 form on the right, live: when the AI has drafted, each suggestion appears under its
 * question with the proposed value, the words it came from, and "Use", "Edit" and "Dismiss". Nothing is filled
 * in without a click (AI-1, AI-2); "Accept all" fills every pending suggestion in one step but never replaces
 * an answer the person typed. Focusing a suggestion marks its words in the idea text.
 *
 * A follow-up question (D-54) shows under its parent when the parent is Yes, and its suggestion appears with it.
 * When the AI cannot be used the page says why, offers Try again and "Answer one question at a time", and keeps
 * what was typed (D-23, AI-5). There is no simulated AI here.
 * Under `media.twoPane` the page is a column as tall as the window: "Your idea" and "Your answers" each scroll on
 * their own, and the answers pane has a fixed summary above the list and a fixed "Check and send" below it
 * (`AppTwoPane`). The list is `GuidedLayout`: a guide line names the next question, answered ones fold at settle
 * points. Narrower or shorter, it is one column and nothing scrolls inside anything (ARCH-guided-ai-intake 5).
 * HCI: Gulf of execution, Learned helplessness, Tolerance, Feedback, Memory and load (the quote is beside the answer).
 */
import { Text, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { SubmitterSubmissionResponse } from '@intake/shared/api/submissions';
import { isAnswered, resolveVisibility, viewComplete } from '@intake/shared/engine/answers/index';
import type { Question } from '@intake/shared/definitions/types';
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { AppBadge, AppButton, AppLink, AppMessageBar } from '../../components/common/index.ts';
import { FieldEmphasisContext, RequirementTagContext } from '../../components/fields/AppFieldFrame.tsx';
import { PhiStatement, PhiStatementContext } from '../../components/fields/PhiCaption.tsx';
import { formatAnswer } from '../../components/fields/registry.ts';
import { TextAreaRowsContext, TextHighlightContext } from '../../components/fields/AppTextAreaField.tsx';
import { AppSaveStatus } from '../../components/layout/AppSaveStatus.tsx';
import { AppTwoPane } from '../../components/layout/AppTwoPane.tsx';
import { GuidedLayout, GuidedLayoutContext } from '../../components/layouts/GuidedLayout.tsx';
import { buildGuide, type Facts } from '../../components/layouts/guide.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { reviewQuestionIds } from '../../components/routing/index.ts';
import { AppFormRenderer, useSponsorFacts } from '../../components/renderer/AppFormRenderer.tsx';
import type { FormDefinition } from '../../components/renderer/types.ts';
import { AppAiFormBar } from '../../components/submission/AppAiFormBar.tsx';
import { AppAiSuggestionCard } from '../../components/submission/AppAiSuggestionCard.tsx';
import { AppAiTaskStatus, AppDraftHint, AppSendBar, type AppAiTaskState, answersOf, plural } from '../../components/submission/index.ts';
import { LeaveGuard } from '../../components/submission/LeaveGuard.tsx';
import { SaveProblems } from '../../components/submission/SaveProblems.tsx';
import { useSuggestionDecisions } from '../../components/submission/useSuggestionDecisions.ts';
import { AppQuestion } from '../../components/renderer/AppQuestion.tsx';
import { useAiJob, useAiSuggestions, useDecideSuggestion, useDecideSuggestions, useRequestPrefill } from '../../hooks/queries/useAiPrefill.ts';
import { useReadCurrentAnswers, useSubmission } from '../../hooks/queries/useSubmissions.ts';
import { useDefinition } from '../../hooks/queries/useTypes.ts';
import { useAutosave } from '../../hooks/useAutosave.ts';
import { aiFailureCause } from '../../services/aiService.ts';
import type { PinnedDefinition } from '../../services/typesService.ts';
import { brand } from '../../theme/colors.ts';
import { density, media, textStyle } from '../../theme/density.ts';
import { isSubmitterView, Loading, LoadFailed, NotSubmitterView } from './pageState.tsx';

export const NARRATIVE_QUESTION_ID = 'basics.ideaNarrative';
const ROUND1 = 'round1';

const useStyles = makeStyles({
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  titleRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
  title: { ...textStyle.pageTitle },
  top: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: density.gap.section, rowGap: density.gap.tight },
  statusLine: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.section, rowGap: density.gap.tight },
  muted: { color: brand.slateGray },
  intro: { color: brand.slateGray, margin: 0 },
  // Two panes: the page is a column as tall as the window, and AppTwoPane fills what the title and notices leave.
  // One column below that: the page grows with its content.
  fillPage: { [media.twoPane]: { height: density.fill } },
  panel: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  example: { ...textStyle.small },
  exampleSummary: { cursor: 'pointer', color: tokens.colorBrandForegroundLink, width: 'fit-content' },
  exampleBody: { marginTop: tokens.spacingVerticalXS, color: tokens.colorNeutralForeground2, whiteSpace: 'pre-line' },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.field, rowGap: density.gap.inline },
});

export function DescribeIdea() {
  const { id = '' } = useParams();
  // One page per request: nothing typed here is carried over when the address moves to another request (W9).
  return <DescribeIdeaPage key={id} id={id} />;
}

function DescribeIdeaPage({ id }: { id: string }) {
  const submission = useSubmission(id);
  const type = submission.data && isSubmitterView(submission.data) ? submission.data.view.typeId : undefined;
  const definition = useDefinition(type, submission.data && isSubmitterView(submission.data) ? submission.data.definitionVersion : undefined);
  usePageTitle('Describe your idea');
  // A failed re-read with the request already on screen is not "could not load": the page keeps what is typed (W1).
  if (submission.data === undefined) return submission.isError ? <LoadFailed what="your request" error={submission.error} onRetry={() => void submission.refetch()} /> : <Loading what="your request" />;
  if (!isSubmitterView(submission.data)) return <NotSubmitterView />;
  if (definition.data === undefined) return definition.isError ? <LoadFailed what="the questions" error={definition.error} onRetry={() => void definition.refetch()} /> : <Loading what="the questions" />;
  return <DescribeIdeaLoaded submission={submission.data} definition={definition.data} />;
}

function DescribeIdeaLoaded({ submission, definition }: { submission: SubmitterSubmissionResponse; definition: PinnedDefinition }) {
  const styles = useStyles();
  const navigate = useNavigate();
  const uid = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const id = submission.view.id;
  const narrativeQuestion = definition.questions.find((q) => q.id === NARRATIVE_QUESTION_ID);
  const editable = submission.editableViewIds.includes(ROUND1);

  const readCurrent = useReadCurrentAnswers(id);
  const [openRequest, setOpenRequest] = useState<{ id: string; n: number; from: Element | null } | undefined>(undefined);
  const auto = useAutosave({
    submissionId: id,
    viewId: ROUND1,
    definition,
    initialAnswers: answersOf(submission.view.answers),
    initialVersion: submission.version,
    readCurrent,
  });

  // The form beside the idea is the same round-1 questions in the view's own order, without the idea box (it is on the left).
  const formDefinition = useMemo<FormDefinition>(
    () => ({
      ...definition,
      views: definition.views.map((v) =>
        v.id === ROUND1
          ? { ...v, questionIds: v.questionIds.filter((q) => q !== NARRATIVE_QUESTION_ID) }
          : v,
      ),
    }),
    [definition],
  );

  const suggestions = useAiSuggestions(id);
  const decide = useDecideSuggestion(id);
  const decideMany = useDecideSuggestions(id);
  /** Puts the cursor in a question's field (after a press only: a reason link, Use, Edit). */
  function focusQuestion(qid: string): void {
    // The box may be folded to one line (it was answered when the page opened): open it first.
    const from = document.activeElement;
    setOpenRequest((r) => ({ id: qid, n: (r?.n ?? 0) + 1, from }));
    const holder = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[data-question-id]') ?? []).find((el) => el.dataset['questionId'] === qid);
    requestAnimationFrame(() => {
      // The person may have put the cursor somewhere else since: it stays there.
      const now = document.activeElement;
      if (now !== from && now !== document.body && now !== null) return;
      holder?.querySelector<HTMLElement>('[data-field-control] :is(textarea, input, button, [tabindex="0"])')?.focus();
    });
  }
  const decisions = useSuggestionDecisions({
    auto,
    definition,
    suggestions: suggestions.data ?? [],
    provenance: Object.fromEntries(Object.entries(submission.view.answers).map(([qid, a]) => [qid, a.provenance])),
    onDecide: (input) => decide.mutateAsync(input),
    onDecideMany: (input) => decideMany.mutateAsync(input),
    focusQuestion,
    showWhenAnswered: true,
  });

  const request = useRequestPrefill(id);
  const [jobId, setJobId] = useState<string | undefined>(undefined);
  const job = useAiJob(id, jobId);
  const [saveProblem, setSaveProblem] = useState(false);
  // "Not saved yet" is true only until the next successful save (M14); a conflict keeps it, its own dialog is showing.
  if (saveProblem && auto.status.kind === 'saved' && auto.unsaved === 0) setSaveProblem(false);
  const [highlight, setHighlight] = useState<string | null>(null);

  const narrative = typeof auto.answers[NARRATIVE_QUESTION_ID] === 'string' ? auto.answers[NARRATIVE_QUESTION_ID] : '';
  const hasText = narrative.trim().length > 0;
  const pending = decisions.open.size;
  const drafted = (suggestions.data?.length ?? 0) > 0 || job.data?.state === 'done';

  // Progress and what stands in the way of Send come from the engine, never from a rule written here.
  const { visible, answers: effective } = resolveVisibility(definition, auto.answers);
  const formIds = (formDefinition.views.find((v) => v.id === ROUND1)?.questionIds ?? []).filter((q) => visible.has(q));
  const answered = formIds.filter((q) => isAnswered(effective[q])).length;
  // The approved list is judged only while the request is a draft; without the facts nothing is blocked.
  const sponsorFacts = useSponsorFacts(submission.view.stage.id === 'draft');
  const completeness = viewComplete(definition, ROUND1, auto.answers, sponsorFacts ? { sponsors: sponsorFacts } : {});
  const missing = completeness.missing.filter((m) => m.questionId !== NARRATIVE_QUESTION_ID);

  // The same facts the list uses (guide.ts), so the counts in the header, the hint and the status always agree with it.
  const missingIds = new Set(missing.map((m) => m.questionId));
  const formQuestions = formIds.flatMap((q) => definition.questions.filter((x) => x.id === q));
  const facts: Record<string, Facts> = {};
  for (const q of formQuestions) {
    const isAnsweredNow = isAnswered(effective[q.id]);
    facts[q.id] = {
      answered: isAnsweredNow,
      suggestion: decisions.meta[q.id]?.suggestion !== undefined,
      required: missingIds.has(q.id) && !isAnsweredNow,
      invalid: missingIds.has(q.id) && isAnsweredNow,
    };
  }
  const guide = buildGuide(formQuestions, facts);
  const needed = guide.counts.needed;
  const toCheckIds = new Set(guide.items.filter((i) => i.status === 'toCheck').map((i) => i.id));
  // The footer names each missing question in the view's order, by its short name.
  const sendMissing = formQuestions
    .filter((q) => missingIds.has(q.id))
    .map((q) => ({ id: q.id, name: q.shortLabel ?? q.label, needsFix: isAnswered(effective[q.id]), toCheck: toCheckIds.has(q.id) }));

  const draft = async (): Promise<void> => {
    setSaveProblem(false);
    setJobId(undefined);
    request.reset();
    if (!(await auto.flush())) {
      setSaveProblem(true);
      return;
    }
    request.mutate(narrative, { onSuccess: (r) => setJobId(r.jobId) });
  };

  // The draft is "done" once its suggestions have been read after the job finished. Reading them again later (every
  // Use or Dismiss refreshes the list) is not a new draft: it must not show "Working…" or fold the list (M1).
  const [readAfterJob, setReadAfterJob] = useState<string | undefined>(undefined);
  if (jobId !== undefined && job.data?.state === 'done' && !suggestions.isFetching && readAfterJob !== jobId) setReadAfterJob(jobId);
  const draftRead = jobId !== undefined && readAfterJob === jobId;
  const task: AppAiTaskState = request.isPending
    ? { state: 'working' }
    : request.isError
      ? { state: 'failed', cause: aiFailureCause(request.error) }
      : jobId === undefined
        ? { state: 'notStarted' }
        : job.data?.state === 'failed'
          ? { state: 'failed', cause: job.data.cause }
          : draftRead
            ? { state: 'done', count: pending, found: suggestions.data?.length ?? 0 }
            : { state: 'working' };
  const busy = task.state === 'working';

  // Settle points (R5): a draft finished, Accept all finished. Raised during render so the list sees the new
  // suggestions in the same pass; it never moves focus.
  const [settleKey, setSettleKey] = useState(0);
  const [wasDone, setWasDone] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const draftDone = task.state === 'done';
  if (draftDone !== wasDone) {
    setWasDone(draftDone);
    if (draftDone) setSettleKey((k) => k + 1);
  }
  if (decisions.acceptAllResult !== lastResult) {
    setLastResult(decisions.acceptAllResult);
    if (decisions.acceptAllResult) setSettleKey((k) => k + 1);
  }

  /** Saves what is typed and records edits to suggestions before the person leaves this screen. */
  const settle = async (): Promise<boolean> => {
    if (!(await auto.flush())) {
      setSaveProblem(true);
      return false;
    }
    await decisions.settleEdits();
    return true;
  };
  const goTo = (to: string): void => {
    void settle().then((ok) => {
      if (ok) void navigate(to);
    });
  };

  if (!narrativeQuestion || !editable) {
    return (
      <AppMessageBar intent="info" title={editable ? 'Describing your idea is not part of this form.' : 'This request can no longer be edited here.'}>
        <AppLink to={editable ? `/submissions/${id}/edit` : `/submissions/${id}`}>{editable ? 'Answer the questions' : 'Open this request'}</AppLink>
      </AppMessageBar>
    );
  }

  // A form with routing questions takes its AI suggestions one at a time in the questions, never with "Accept all" here.
  if (reviewQuestionIds(definition).size > 0) return <Navigate to={`/submissions/${id}/edit`} replace />;

  const checkAndSend = (): void => {
    if (missing.length === 0) goTo(`/submissions/${id}/review`);
  };

  const suggestionSlot = (q: Question): ReactNode => {
    const s = decisions.open.get(q.id);
    const question = definition.questions.find((x) => x.id === q.id);
    if (!s || !question) return null;
    return (
      <AppAiSuggestionCard
        questionLabel={question.label}
        text={formatAnswer(question, s.value)}
        quote={s.quote}
        hint={false}
        onUse={() => void decisions.decide(s, 'accept')}
        onEdit={() => void decisions.decide(s, 'edit')}
        onReject={() => void decisions.decide(s, 'reject')}
        onHighlight={(on) => setHighlight(on ? s.quote : null)}
      />
    );
  };

  const status = auto.status;
  const statementId = `${uid}-phi`;
  const draftNote =
    pending > 0 ? `Drafting again replaces the ${plural(pending, 'suggestion')} you have not checked yet. Answers already filled in stay.` : null;


  const ideaPane = (
    <TextHighlightContext.Provider value={highlight}>
      <TextAreaRowsContext.Provider value={12}>
        <FieldEmphasisContext.Provider value="normal">
          {/* No "(optional)" here: "Draft answers with AI" waits for this text, so the tag would contradict the button. */}
          <RequirementTagContext.Provider value={false}>
            <div className={styles.panel}>
              <AppQuestion
                question={{ ...narrativeQuestion, label: 'Describe your idea in your own words', help: '' }}
                value={auto.answers[NARRATIVE_QUESTION_ID]}
                required={false}
                phiWarning
                onChange={(v) => auto.change(NARRATIVE_QUESTION_ID, v)}
                onBlur={() => void auto.flush()}
              />
              {narrativeQuestion.help ? (
                <details className={styles.example}>
                  <summary className={styles.exampleSummary}>Why we ask, and an example</summary>
                  <div className={styles.exampleBody}>{narrativeQuestion.help}</div>
                </details>
              ) : null}
              <div className={styles.actions}>
                <AppButton variant="secondary" disabledFocusable={!hasText || busy} aria-describedby={`${uid}-draft-note`} onClick={() => void draft()}>
                  {drafted ? 'Draft again with AI' : 'Draft answers with AI'}
                </AppButton>
              </div>
              <div id={`${uid}-draft-note`} className={styles.muted}>
                {!hasText ? 'Write something about your idea first, then AI can draft answers.' : draftNote}
              </div>
              {task.state === 'failed' ? null : <AppDraftHint drafted={drafted} needed={needed} />}
              <AppAiTaskStatus task={task} needed={needed} onTryAgain={() => void draft()} onManual={() => goTo(`/submissions/${id}/edit`)} manualLabel="Answer one question at a time" />
            </div>
          </RequirementTagContext.Provider>
        </FieldEmphasisContext.Provider>
      </TextAreaRowsContext.Provider>
    </TextHighlightContext.Provider>
  );

  return (
    <div ref={rootRef} className={mergeClasses(styles.page, styles.fillPage)}>
      <div className={styles.top}>
        <div className={styles.titleRow}>
          <Text as="h1" className={styles.title}>
            Describe your idea
          </Text>
          <AppBadge variant="neutral">Draft, not sent</AppBadge>
        </div>
        <div className={styles.statusLine}>
          {status.kind === 'idle' ? <span className={styles.muted}>Your answers are saved as you go.</span> : <AppSaveStatus status={status} onRetry={auto.retry} />}
          <AppButton variant="ghost" onClick={() => goTo(`/submissions/${id}/edit`)}>
            Answer one question at a time
          </AppButton>
        </div>
      </div>
      <Text as="p" className={styles.intro}>
        Write your idea in your own words, then let AI draft answers. Check each suggestion before you use it.
      </Text>

      <SaveProblems auto={auto} />
      {saveProblem ? (
        <div role="alert">
          <AppMessageBar intent="error" title="Your answers are not saved yet.">
            Nothing was lost and nothing was sent. Use Try again beside the save status, then continue.
          </AppMessageBar>
        </div>
      ) : null}
      {decisions.problem ? <AppMessageBar intent="warning" title={decisions.problem} /> : null}
      {decisions.overwrite ? (
        <AppMessageBar intent="warning" title="Replace your answer with the suggestion?">
          You already answered this question. The suggestion is used only if you agree.{' '}
          <AppButton variant="secondary" onClick={() => void decisions.confirmOverwrite()}>
            Replace my answer
          </AppButton>{' '}
          <AppButton variant="ghost" onClick={decisions.dismissOverwrite}>
            Keep my answer
          </AppButton>
        </AppMessageBar>
      ) : null}

      <PhiStatementContext.Provider value={statementId}>
        <PhiStatement id={statementId} />
        <GuidedLayoutContext.Provider value={{ settleKey, openRequest }}>
          <AppTwoPane
            startHeading="Your idea"
            startBody={ideaPane}
            endHeading="Your answers"
            endHeader={
              <AppAiFormBar
                answered={answered}
                total={formIds.length}
                pending={pending}
                needed={needed}
                busy={decisions.busy}
                onAcceptAll={() => void decisions.acceptAll()}
                result={decisions.acceptAllResult}
              />
            }
            endBody={
              <AppFormRenderer
                definition={formDefinition}
                viewId={ROUND1}
                answers={auto.answers}
                fieldErrors={auto.fieldErrors}
                meta={decisions.meta}
                conflicts={auto.conflicts}
                onResolveConflict={auto.resolveConflict}
                onChange={auto.change}
                onBlur={() => void auto.flush()}
                embedded
                {...(sponsorFacts ? { sponsorFacts } : {})}
                layout={GuidedLayout}
                suggestionSlot={suggestionSlot}
              />
            }
            endFooter={
              <AppSendBar
                missing={sendMissing}
                onCheckAndSend={checkAndSend}
                onSaveLater={() => void settle().then((ok) => ok && navigate('/'))}
                onGoTo={focusQuestion}
              />
            }
          />
        </GuidedLayoutContext.Provider>
      </PhiStatementContext.Provider>

      <LeaveGuard auto={auto} />
    </div>
  );
}
