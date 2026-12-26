/**
 * SubmissionForm: one `paged` view of one request, wired to autosave. The only place that joins the
 * controlled renderer to the server (page -> query hook -> service -> client; the renderer itself does no
 * fetching). It owns:
 *   - autosave and its status in words (Saving… / Saved 10:42 / Not saved. Trying again… / Not saved + Try again);
 *   - saving before moving on (Continue, a step in the step bar), and "Save and finish later";
 *   - the "Keep theirs / Keep mine" dialog on a version conflict;
 *   - the leave-page warnings while anything is unsaved (D-38);
 *   - the AI suggestion cards, which never write an answer without the person's action (AI-1, AI-2).
 * The last step is `useSend`, inside `FormReadAgain`: when its answer is lost nothing more is written until the request was read.
 * A view that names its pages is drawn as a whole page by `PartsLayout` (its heading is the part's name): this gives it the pieces
 * (`FormPageContext`). Any other view has its heading, status and messages here, above the form.
 * The step shown can be owned by the caller (`page`, `onPageChange`) so it can live in the address (D-52).
 */
import { Text, makeStyles } from '@fluentui/react-components';
import type { SubmitterSubmissionResponse } from '@intake/shared/api/submissions';
import type { Question, QuestionId } from '@intake/shared/definitions/types';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useNavigate } from 'react-router';
import { useReadCurrentAnswers } from '../../hooks/queries/useSubmissions.ts';
import { useAutosave } from '../../hooks/useAutosave.ts';
import type { AiDecideInput, AiSuggestion } from '../../services/aiService.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppBadge, AppButton, AppSectionBoundary } from '../common/index.ts';
import type { AppBadgeVariant } from '../common/index.ts';
import { AppSaveStatus } from '../layout/AppSaveStatus.tsx';
import { FormPageContext, type FormPage } from '../layouts/FormPageContext.ts';
import { AppFormRenderer } from '../renderer/AppFormRenderer.tsx';
import type { FormDefinition } from '../renderer/types.ts';
import { CheckChangesProvider } from '../routing/CheckChangesProvider.tsx';
import { RoutingReviewContext } from '../routing/RoutingReviewContext.ts';
import type { RoutingPreviewDefinition } from '../routing/summarizeRouting.ts';
import { DecisionProblems } from './DecisionProblems.tsx';
import { FormReadAgain } from './FormReadAgain.tsx';
import { LeaveGuard } from './LeaveGuard.tsx';
import { SaveProblems } from './SaveProblems.tsx';
import { SendNotice } from './SendNotice.tsx';
import { answersOf } from './resume.ts';
import { useRoutingReview } from './useRoutingReview.ts';
import { SuggestionSlot } from './SuggestionSlot.tsx';
import { useSend, type FormFinish } from './useSend.ts';
import { useSuggestionDecisions } from './useSuggestionDecisions.ts';

export type { FormFinish } from './useSend.ts';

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
  /** What follows the questions (the files). In a form with named parts it stands before the buttons, else under the whole form. */
  after?: ReactNode;
  /** The domains and rules, when the answers route the request: the check page then changes answers in place. */
  preview?: RoutingPreviewDefinition | undefined;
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

/** Whether a view names its pages, so `PartsLayout` draws the whole page. */
export const namesItsParts = (definition: FormDefinition, viewId: string): boolean => {
  const layout = definition.views.find((v) => v.id === viewId)?.layout;
  return layout?.kind === 'paged' && Object.keys(layout.pageLabels ?? {}).length > 0;
};

export function SubmissionForm(props: SubmissionFormProps) {
  const onReadRef = useRef<() => void>(() => undefined);
  return (
    <FormReadAgain id={props.submission.view.id} onReadRef={onReadRef}>
      <Form {...props} onReadRef={onReadRef} />
    </FormReadAgain>
  );
}

function Form(props: SubmissionFormProps & { onReadRef: RefObject<() => void> }) {
  const {
    submission,
    definition,
    viewId,
    heading,
    titleQuestionId,
    finish,
    initialPage,
    page,
    onPageChange,
    homePath = '/',
    badge,
    note,
    modeSwitch,
    intro,
    after,
    preview,
    suggestions = [],
    reviewQuestionIds,
    onDecide,
    onReadRef,
  } = props;
  const styles = useStyles();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const readCurrent = useReadCurrentAnswers(submission.view.id);
  const auto = useAutosave({
    submissionId: submission.view.id,
    viewId,
    definition,
    initialAnswers: answersOf(submission.view.answers),
    initialVersion: submission.version,
    readCurrent,
  });
  const focusRef = useRef<{ id: QuestionId; from: Element | null } | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  // The heading shows the title once it is saved, not while it is being typed.
  const [savedTitle, setSavedTitle] = useState<string | undefined>(undefined);
  const typedTitle = titleQuestionId ? auto.answers[titleQuestionId] : undefined;
  const nowSaved = typeof typedTitle === 'string' ? typedTitle.trim() : '';
  if (titleQuestionId && auto.unsaved === 0 && nowSaved !== savedTitle) setSavedTitle(nowSaved);
  const shownHeading = titleQuestionId && savedTitle !== undefined ? savedTitle || 'Untitled request' : heading;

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
    return s && !reviewQuestionIds?.has(q.id) ? <SuggestionSlot question={q} suggestion={s} decide={decisions.decide} /> : null;
  };

  const sending = useSend({ submission, finish, auto, settleEdits: decisions.settleEdits });
  useEffect(() => {
    onReadRef.current = sending.onRead;
  });

  /** Saves what is typed, then goes there. `false`: it could not be saved, and the person is still here. */
  const leaveTo = async (to: string): Promise<boolean> => {
    if (!(await auto.flush())) return false;
    await decisions.settleEdits();
    void navigate(to);
    return true;
  };

  const status = auto.status;
  const { review, pending, total, meta } = useRoutingReview({ submissionId: submission.view.id, definition, ids: reviewQuestionIds, suggestions, auto, decisions });

  const badgeShown = badge ? <AppBadge variant={badge.variant}>{badge.text}</AppBadge> : null;
  const statusLine = (
    <>
      {status.kind === 'idle' ? <span className={styles.muted}>Your answers are saved as you go.</span> : <AppSaveStatus status={status} onRetry={auto.retry} />}
      {modeSwitch ? (
        <AppButton variant="ghost" onClick={() => void leaveTo(modeSwitch.to)}>
          {modeSwitch.label}
        </AppButton>
      ) : null}
      {pending > 0 ? <Text className={styles.muted}>{`${pending} of ${total} ${total === 1 ? 'suggestion' : 'suggestions'} still to check`}</Text> : null}
    </>
  );
  const introShown = intro ? <AppSectionBoundary what="This part of the page">{intro}</AppSectionBoundary> : null;
  const sendNotice = <SendNotice problem={sending.problem} reading={sending.reading} onReload={sending.reload} strong />;
  const decisionProblems = <DecisionProblems decisions={decisions} />;
  const parts: FormPage | null = namesItsParts(definition, viewId)
    ? {
        requestTitle: shownHeading,
        badge: badgeShown,
        status: statusLine,
        problems: (
          <>
            <SaveProblems auto={auto} />
            {decisionProblems}
          </>
        ),
        intro: introShown,
        after,
        sendNotice,
        saveFailed: status.kind === 'failed',
        retrySave: auto.retry,
        finishLater: () => leaveTo(homePath),
      }
    : null;
  return (
    <RoutingReviewContext.Provider value={review}>
      <FormPageContext.Provider value={parts}>
        <div ref={rootRef} className={parts ? undefined : styles.page}>
          {parts ? null : (
            <>
              <div className={styles.top}>
                <div className={styles.titleRow}>
                  <Text as="h1" className={styles.title}>
                    {shownHeading}
                  </Text>
                  {badgeShown}
                </div>
                {note ? <Text className={styles.muted}>{note}</Text> : null}
                <div className={styles.row}>{statusLine}</div>
              </div>
              {introShown}
              <SaveProblems auto={auto} />
              {sendNotice}
              {decisionProblems}
            </>
          )}

          <CheckChangesProvider
            preview={preview}
            definition={definition}
            viewId={viewId}
            answers={auto.answers}
            onChange={auto.change}
            onBlur={() => void auto.flush()}
            meta={meta}
            fieldErrors={auto.fieldErrors}
          >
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
              onSubmit={() => void sending.send()}
              submitLabel={finish.label}
              onSaveForLater={() => void leaveTo(homePath)}
              initialPage={initialPage}
              {...(page !== undefined ? { page } : {})}
              {...(onPageChange ? { onPageChange } : {})}
              suggestionSlot={suggestionSlot}
            />
          </CheckChangesProvider>

          <LeaveGuard auto={auto} />
        </div>
        {parts ? null : after}
      </FormPageContext.Provider>
    </RoutingReviewContext.Provider>
  );
}
