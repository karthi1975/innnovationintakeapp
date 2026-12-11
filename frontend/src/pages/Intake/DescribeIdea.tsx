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
 * The bottom has the one primary action, "Check and send", then "Save and finish later".
 * HCI: Gulf of execution, Learned helplessness, Tolerance, Feedback, Memory and load (the quote is beside the answer).
 */
import { Text, makeStyles, mergeClasses } from '@fluentui/react-components';
import type { SubmitterSubmissionResponse } from '@intake/shared/api/submissions';
import { isAnswered, resolveVisibility, viewComplete } from '@intake/shared/engine/answers/index';
import type { Question } from '@intake/shared/definitions/types';
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { AppBadge, AppButton, AppLink, AppMessageBar } from '../../components/common/index.ts';
import { FieldEmphasisContext, RequirementTagContext } from '../../components/fields/AppFieldFrame.tsx';
import { PhiStatement, PhiStatementContext } from '../../components/fields/PhiCaption.tsx';
import { formatAnswer } from '../../components/fields/registry.ts';
import { TextAreaRowsContext, TextHighlightContext } from '../../components/fields/AppTextAreaField.tsx';
import { AppSaveStatus } from '../../components/layout/AppSaveStatus.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { AppFormRenderer } from '../../components/renderer/AppFormRenderer.tsx';
import type { FormDefinition } from '../../components/renderer/types.ts';
import { AppAiFormBar } from '../../components/submission/AppAiFormBar.tsx';
import { AppAiSuggestionCard } from '../../components/submission/AppAiSuggestionCard.tsx';
import { AppAiTaskStatus, type AppAiTaskState, answersOf, plural } from '../../components/submission/index.ts';
import { LeaveGuard } from '../../components/submission/LeaveGuard.tsx';
import { SaveProblems } from '../../components/submission/SaveProblems.tsx';
import { useSuggestionDecisions } from '../../components/submission/useSuggestionDecisions.ts';
import { AppQuestion } from '../../components/renderer/AppQuestion.tsx';
import { useAiJob, useAiSuggestions, useDecideSuggestion, useDecideSuggestions, useRequestPrefill } from '../../hooks/queries/useAiPrefill.ts';
import { useSubmission } from '../../hooks/queries/useSubmissions.ts';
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
  // Two columns on a wide screen: the idea, then the form. Stacked below that, the idea first.
  columns: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: density.gap.page,
    alignItems: 'start',
    [media.wide]: { gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 3fr)' },
  },
  panel: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  // The idea stays in view under the header while the long form scrolls (quote highlighting stays visible);
  // taller than the window, it scrolls inside itself.
  idea: {
    [media.wide]: {
      position: 'sticky',
      top: density.stickyTop,
      maxHeight: `calc(100vh - ${density.stickyTop} - ${density.gap.section})`,
      overflowY: 'auto',
    },
  },
  heading: { ...textStyle.heading },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.field, rowGap: density.gap.inline },
  reasons: { margin: 0, paddingLeft: density.gap.page },
});

export function DescribeIdea() {
  const { id = '' } = useParams();
  const submission = useSubmission(id);
  const type = submission.data && isSubmitterView(submission.data) ? submission.data.view.typeId : undefined;
  const definition = useDefinition(type, submission.data && isSubmitterView(submission.data) ? submission.data.definitionVersion : undefined);
  usePageTitle('Describe your idea');
  if (submission.isPending) return <Loading what="your request" />;
  if (submission.isError) return <LoadFailed what="your request" error={submission.error} onRetry={() => void submission.refetch()} />;
  if (!isSubmitterView(submission.data)) return <NotSubmitterView />;
  if (definition.isPending) return <Loading what="the questions" />;
  if (definition.isError) return <LoadFailed what="the questions" error={definition.error} onRetry={() => void definition.refetch()} />;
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

  const auto = useAutosave({
    submissionId: id,
    viewId: ROUND1,
    definition,
    initialAnswers: answersOf(submission.view.answers),
    initialVersion: submission.version,
  });

  // The form beside the idea is the same round-1 questions, all on one screen, without the idea box (it is on the left).
  const formDefinition = useMemo<FormDefinition>(
    () => ({
      ...definition,
      views: definition.views.map((v) =>
        v.id === ROUND1
          ? { ...v, questionIds: v.questionIds.filter((q) => q !== NARRATIVE_QUESTION_ID), layout: { kind: 'sectioned', chunkSize: 6, outline: 'side', context: [], density: 'compact', aiEntry: 'inline' } }
          : v,
      ),
    }),
    [definition],
  );

  const suggestions = useAiSuggestions(id);
  const decide = useDecideSuggestion(id);
  const decideMany = useDecideSuggestions(id);
  const decisions = useSuggestionDecisions({
    auto,
    definition,
    suggestions: suggestions.data ?? [],
    provenance: Object.fromEntries(Object.entries(submission.view.answers).map(([qid, a]) => [qid, a.provenance])),
    onDecide: (input) => decide.mutateAsync(input),
    onDecideMany: (input) => decideMany.mutateAsync(input),
    focusQuestion: (qid) => {
      const holder = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[data-question-id]') ?? []).find((el) => el.dataset['questionId'] === qid);
      requestAnimationFrame(() => holder?.querySelector<HTMLElement>('[data-field-control] :is(textarea, input, button, [tabindex="0"])')?.focus());
    },
    showWhenAnswered: true,
  });

  const request = useRequestPrefill(id);
  const [jobId, setJobId] = useState<string | undefined>(undefined);
  const job = useAiJob(id, jobId);
  const [saveProblem, setSaveProblem] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);

  const narrative = typeof auto.answers[NARRATIVE_QUESTION_ID] === 'string' ? auto.answers[NARRATIVE_QUESTION_ID] : '';
  const hasText = narrative.trim().length > 0;
  const pending = decisions.open.size;
  const drafted = (suggestions.data?.length ?? 0) > 0 || job.data?.state === 'done';

  // Progress and what stands in the way of Send come from the engine, never from a rule written here.
  const { visible, answers: effective } = resolveVisibility(definition, auto.answers);
  const formIds = (formDefinition.views.find((v) => v.id === ROUND1)?.questionIds ?? []).filter((q) => visible.has(q));
  const answered = formIds.filter((q) => isAnswered(effective[q])).length;
  const completeness = viewComplete(definition, ROUND1, auto.answers);
  const missing = completeness.missing.filter((m) => m.questionId !== NARRATIVE_QUESTION_ID);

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

  const task: AppAiTaskState = request.isPending
    ? { state: 'working' }
    : request.isError
      ? { state: 'failed', cause: aiFailureCause(request.error) }
      : jobId === undefined
        ? { state: 'notStarted' }
        : job.data?.state === 'failed'
          ? { state: 'failed', cause: job.data.cause }
          : job.data?.state === 'done' && !suggestions.isFetching
            ? { state: 'done', count: pending, found: suggestions.data?.length ?? 0 }
            : { state: 'working' };
  const busy = task.state === 'working';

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

  return (
    <div ref={rootRef} className={styles.page}>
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
          <AppButton variant="secondary" onClick={() => void decisions.decide(decisions.overwrite!, 'accept', true)}>
            Replace my answer
          </AppButton>{' '}
          <AppButton variant="ghost" onClick={decisions.dismissOverwrite}>
            Keep my answer
          </AppButton>
        </AppMessageBar>
      ) : null}

      <PhiStatementContext.Provider value={statementId}>
        <PhiStatement id={statementId} />
        <div className={styles.columns}>
          <section aria-labelledby={`${uid}-idea`} className={mergeClasses(styles.panel, styles.idea)}>
            <Text as="h2" id={`${uid}-idea`} className={styles.heading}>
              Your idea
            </Text>
            <TextHighlightContext.Provider value={highlight}>
              <TextAreaRowsContext.Provider value={12}>
                <FieldEmphasisContext.Provider value="normal">
                  {/* No "(optional)" here: "Draft answers with AI" waits for this text, so the tag would contradict the button. */}
                  <RequirementTagContext.Provider value={false}>
                    <AppQuestion
                      question={{ ...narrativeQuestion, label: 'Describe your idea in your own words', help: '' }}
                      value={auto.answers[NARRATIVE_QUESTION_ID]}
                      required={false}
                      phiWarning
                      onChange={(v) => auto.change(NARRATIVE_QUESTION_ID, v)}
                      onBlur={() => void auto.flush()}
                    />
                  </RequirementTagContext.Provider>
                </FieldEmphasisContext.Provider>
              </TextAreaRowsContext.Provider>
            </TextHighlightContext.Provider>

            <div className={styles.actions}>
              <AppButton variant="secondary" disabledFocusable={!hasText || busy} aria-describedby={`${uid}-draft-note`} onClick={() => void draft()}>
                {drafted ? 'Draft again with AI' : 'Draft answers with AI'}
              </AppButton>
            </div>
            <div id={`${uid}-draft-note`} className={styles.muted}>
              {!hasText ? 'Write something about your idea first, then AI can draft answers.' : draftNote}
            </div>
            <AppAiTaskStatus task={task} onTryAgain={() => void draft()} onManual={() => goTo(`/submissions/${id}/edit`)} manualLabel="Answer one question at a time" />
          </section>

          <section aria-labelledby={`${uid}-form`} className={styles.panel}>
            <Text as="h2" id={`${uid}-form`} className={styles.heading}>
              Your answers
            </Text>
            <AppAiFormBar answered={answered} total={formIds.length} pending={pending} busy={decisions.busy} onAcceptAll={() => void decisions.acceptAll()} result={decisions.acceptAllResult} />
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
              suggestionSlot={suggestionSlot}
            />
          </section>
        </div>
      </PhiStatementContext.Provider>

      <div className={styles.actions}>
        <AppButton variant="primary" disabledFocusable={missing.length > 0} onClick={checkAndSend}>
          Check and send
        </AppButton>
        <AppButton variant="ghost" onClick={() => void settle().then((ok) => ok && navigate('/'))}>
          Save and finish later
        </AppButton>
      </div>
      {missing.length > 0 ? (
        <div role="status">
          <Text>{`Check and send is unavailable until ${missing.length === 1 ? 'one question is' : `${missing.length} questions are`} answered correctly:`}</Text>
          <ul className={styles.reasons}>
            {missing.map((m) => (
              <li key={m.questionId}>{m.message}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <LeaveGuard auto={auto} />
    </div>
  );
}
