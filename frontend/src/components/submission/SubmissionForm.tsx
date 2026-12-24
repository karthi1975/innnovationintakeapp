/**
 * SubmissionForm: one `paged` view of one request, wired to autosave. The only place that joins the
 * controlled renderer to the server (page -> query hook -> service -> client; the renderer itself does no
 * fetching). It owns:
 *   - autosave and its status in words (Saving… / Saved 10:42 / Not saved. Trying again… / Not saved + Try again);
 *   - saving before moving on (Continue, a step in the step bar), and "Save and finish later";
 *   - the "Keep theirs / Keep mine" dialog on a version conflict;
 *   - the leave-page warnings while anything is unsaved (D-38);
 *   - the AI suggestion cards, which never write an answer without the person's action (AI-1, AI-2).
 * The step shown can be owned by the caller (`page`, `onPageChange`) so it can live in the address (D-52).
 */
import { Text, makeStyles } from '@fluentui/react-components';
import type { SubmitterSubmissionResponse, TransitionResponse } from '@intake/shared/api/submissions';
import type { Question, QuestionId } from '@intake/shared/definitions/types';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useReadCurrentAnswers, useTransition } from '../../hooks/queries/useSubmissions.ts';
import { useAutosave } from '../../hooks/useAutosave.ts';
import type { AiDecideInput, AiSuggestion } from '../../services/aiService.ts';
import { checksUnansweredMessage, toApiFailure, type KeptCheck } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppBadge, AppButton, AppMessageBar, AppSectionBoundary } from '../common/index.ts';
import type { AppBadgeVariant } from '../common/index.ts';
import { formatAnswer } from '../fields/registry.ts';
import { AppSaveStatus } from '../layout/AppSaveStatus.tsx';
import { AppFormRenderer } from '../renderer/AppFormRenderer.tsx';
import { reviewItems, REVIEW_NARRATIVE_QUESTION_ID, RoutingReviewContext, type RoutingReview } from '../routing/RoutingReviewContext.ts';
import type { FormDefinition } from '../renderer/types.ts';
import { AppAiSuggestionCard } from './AppAiSuggestionCard.tsx';
import { LeaveGuard } from './LeaveGuard.tsx';
import { SaveProblems } from './SaveProblems.tsx';
import { answersOf } from './resume.ts';
import { useSuggestionDecisions } from './useSuggestionDecisions.ts';

export type FormFinish =
  /** Send: runs a workflow step (`submit`, `respondInfo`). */
  | {
      kind: 'transition';
      transitionId: string;
      label: string;
      onDone: (res: TransitionResponse) => void;
      /** The checks the requester chose to keep, for these answers (C2); sent with the transition when there are any. */
      keptChecks?: ((answers: AnswerMap) => KeptCheck[]) | undefined;
    }
  /** Done: nothing to send; return to where the person came from (editing while a question is open). */
  | { kind: 'return'; label: string; onDone: () => void };

export interface SubmissionFormProps {
  submission: SubmitterSubmissionResponse;
  definition: FormDefinition;
  viewId: string;
  heading: string;
  /** The question whose saved answer is the request's title: the heading follows it as soon as it is saved. */
  titleQuestionId?: QuestionId;
  finish: FormFinish;
  /** First page shown when the caller does not own the page: a page index (past the last page is the check page). */
  initialPage: number;
  /** The page shown, when the caller owns it (the step in the address). */
  page?: number;
  /** Called with the new page index when the person moves. */
  onPageChange?: (index: number) => void;
  /** Saving and finishing later goes here. */
  homePath?: string;
  /** The state of the request as a badge next to the title, for example "Draft, not sent". */
  badge?: { text: string; variant: AppBadgeVariant };
  /** One line under the heading that says what this is about (not the state). */
  note?: ReactNode;
  /** The way into the other mode: saves what is typed, then goes there, so the answers are kept. */
  modeSwitch?: { label: string; to: string } | undefined;
  /** A block above the form that stays on every page (the analyst's message). */
  intro?: ReactNode;
  suggestions?: readonly AiSuggestion[];
  /**
   * Questions whose suggestions are decided in one block (`RoutingReviewContext`, IR-10), one at a time, and not under the
   * question. Absent or empty: every suggestion is a card under its question, as before.
   */
  reviewQuestionIds?: ReadonlySet<QuestionId> | undefined;
  /** Records a decision. Accept and edit also write the answer on the server and answer with the new version. */
  onDecide?: (input: Omit<AiDecideInput, 'submissionId'>) => Promise<{ version: number | undefined }>;
}

const useStyles = makeStyles({
  // One column: the heading, the status line and the question share the same width.
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, maxWidth: density.width.form },
  top: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  titleRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
  title: { ...textStyle.pageTitle },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.section, rowGap: density.gap.tight },
  muted: { color: brand.slateGray },
});

export function SubmissionForm(props: SubmissionFormProps) {
  const { submission, definition, viewId, heading, titleQuestionId, finish, initialPage, page, onPageChange, homePath = '/', badge, note, modeSwitch, intro, suggestions = [], reviewQuestionIds, onDecide } = props;
  const styles = useStyles();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const transition = useTransition(submission.view.id);
  const readCurrent = useReadCurrentAnswers(submission.view.id);
  const auto = useAutosave({
    submissionId: submission.view.id,
    viewId,
    definition,
    initialAnswers: answersOf(submission.view.answers),
    initialVersion: submission.version,
    readCurrent,
  });
  const [sendError, setSendError] = useState<string | null>(null);
  const focusRef = useRef<{ id: QuestionId; from: Element | null } | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  // The heading shows the title once it is saved, not while it is being typed.
  const [savedTitle, setSavedTitle] = useState<string | undefined>(undefined);
  const typedTitle = titleQuestionId ? auto.answers[titleQuestionId] : undefined;
  const nowSaved = typeof typedTitle === 'string' ? typedTitle.trim() : '';
  if (titleQuestionId && auto.unsaved === 0 && nowSaved !== savedTitle) setSavedTitle(nowSaved);
  const shownHeading = titleQuestionId && savedTitle !== undefined ? savedTitle || 'Untitled request' : heading;
  const sending = useRef(false);

  const provenance = Object.fromEntries(Object.entries(submission.view.answers).map(([id, a]) => [id, a.provenance]));
  const decisions = useSuggestionDecisions({
    auto,
    definition,
    suggestions,
    provenance,
    onDecide,
    focusQuestion: (id) => {
      // A reviewed question is decided in the block, which keeps the person where they are.
      if (reviewQuestionIds?.has(id)) return;
      focusRef.current = { id, from: document.activeElement };
      setFocusTick((t) => t + 1);
    },
  });

  useEffect(() => {
    const request = focusRef.current;
    if (!request) return;
    focusRef.current = null;
    const { id, from } = request;
    // The person may have put the cursor somewhere else while this was on its way: it stays there.
    const now = document.activeElement;
    if (now !== from && now !== document.body && now !== null) return;
    const holder = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[data-question-id]') ?? []).find((el) => el.dataset['questionId'] === id);
    holder?.querySelector<HTMLElement>('[data-field-control] :is(textarea, input, button, [tabindex="0"])')?.focus();
  }, [focusTick]);

  const suggestionSlot = (q: Question): ReactNode => {
    const s = decisions.open.get(q.id);
    if (!s || reviewQuestionIds?.has(q.id)) return null;
    return (
      <AppSectionBoundary what="The suggestion">
        <AppAiSuggestionCard
          questionLabel={q.label}
          text={formatAnswer(q, s.value)}
          quote={s.quote}
          onUse={() => void decisions.decide(s, 'accept')}
          onEdit={() => void decisions.decide(s, 'edit')}
          onReject={() => void decisions.decide(s, 'reject')}
        />
      </AppSectionBoundary>
    );
  };

  const send = async (): Promise<void> => {
    if (sending.current) return;
    sending.current = true;
    setSendError(null);
    try {
      const saved = await auto.flush();
      if (saved) await decisions.settleEdits();
      if (!saved) {
        setSendError('Your answers are not all saved yet, so nothing was sent. Try again when the page says Saved.');
        return;
      }
      if (finish.kind === 'return') {
        finish.onDone();
        return;
      }
      try {
        const kept = finish.keptChecks?.(auto.answers) ?? [];
        const res = await transition.mutateAsync({ transitionId: finish.transitionId, expectedVersion: auto.version(), ...(kept.length > 0 ? { keptChecks: kept } : {}) });
        finish.onDone(res);
      } catch (error) {
        const f = toApiFailure(error);
        setSendError(checksUnansweredMessage(f) ?? (f.error?.blockedBy?.length ? f.error.blockedBy.join(' ') : f.message));
      }
    } finally {
      sending.current = false;
    }
  };

  const saveForLater = async (): Promise<void> => {
    if (await auto.flush()) {
      await decisions.settleEdits();
      void navigate(homePath);
    }
  };

  const switchMode = async (to: string): Promise<void> => {
    if (await auto.flush()) {
      await decisions.settleEdits();
      void navigate(to);
    }
  };

  const status = auto.status;
  // The routing questions are counted in their own block, and carry no "Suggested by AI, not saved" note under the question.
  const reviewing = reviewQuestionIds !== undefined && reviewQuestionIds.size > 0;
  const items = reviewing
    ? reviewItems({ definition, ids: reviewQuestionIds, suggestions, open: decisions.open, answers: auto.answers })
    : [];
  const review: RoutingReview | null = reviewing
    ? {
        submissionId: submission.view.id,
        items,
        pending: items.filter((i) => i.state === 'pending').length,
        narrative: typeof auto.answers[REVIEW_NARRATIVE_QUESTION_ID] === 'string' ? auto.answers[REVIEW_NARRATIVE_QUESTION_ID] : '',
        confirm: (item) => decisions.decide(item.suggestion, 'accept'),
        change: async (item, value) => {
          if (item.state === 'pending') await decisions.decide(item.suggestion, 'edit');
          auto.change(item.question.id, value);
        },
        saveFirst: () => auto.flush(),
      }
    : null;
  const pending = [...decisions.open.keys()].filter((id) => !reviewQuestionIds?.has(id)).length;
  const total = decisions.total - items.length;
  const meta = reviewing
    ? Object.fromEntries(
        Object.entries(decisions.meta).map(([id, m]) => {
          if (!m || !reviewQuestionIds.has(id)) return [id, m];
          const { suggestion: _suggestion, ...rest } = m;
          void _suggestion;
          return [id, rest];
        }),
      )
    : decisions.meta;
  return (
    <RoutingReviewContext.Provider value={review}>
    <div ref={rootRef} className={styles.page}>
      <div className={styles.top}>
        <div className={styles.titleRow}>
          <Text as="h1" className={styles.title}>
            {shownHeading}
          </Text>
          {badge ? <AppBadge variant={badge.variant}>{badge.text}</AppBadge> : null}
        </div>
        {note ? <Text className={styles.muted}>{note}</Text> : null}
        <div className={styles.row}>
          {status.kind === 'idle' ? <span className={styles.muted}>Your answers are saved as you go.</span> : <AppSaveStatus status={status} onRetry={auto.retry} />}
          {modeSwitch ? (
            <AppButton variant="ghost" onClick={() => void switchMode(modeSwitch.to)}>
              {modeSwitch.label}
            </AppButton>
          ) : null}
          {pending > 0 ? <Text className={styles.muted}>{`${pending} of ${total} ${total === 1 ? 'suggestion' : 'suggestions'} still to check`}</Text> : null}
        </div>
      </div>

      {intro ? <AppSectionBoundary what="This part of the page">{intro}</AppSectionBoundary> : null}

      <SaveProblems auto={auto} />
      {sendError ? (
        <AppMessageBar intent="error" title="Your request was not sent.">
          {sendError}
        </AppMessageBar>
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

      <AppFormRenderer
        definition={definition}
        viewId={viewId}
        answers={auto.answers}
        fieldErrors={auto.fieldErrors}
        meta={meta}
        conflicts={auto.conflicts}
        onResolveConflict={auto.resolveConflict}
        onChange={auto.change}
        onBlur={() => void auto.flush()}
        beforeContinue={async () => {
          const ok = await auto.flush();
          if (ok) await decisions.settleEdits();
          return ok;
        }}
        onSubmit={() => void send()}
        submitLabel={finish.label}
        onSaveForLater={() => void saveForLater()}
        initialPage={initialPage}
        {...(page !== undefined ? { page } : {})}
        {...(onPageChange ? { onPageChange } : {})}
        suggestionSlot={suggestionSlot}
      />

      <LeaveGuard auto={auto} />
    </div>
    </RoutingReviewContext.Provider>
  );
}
