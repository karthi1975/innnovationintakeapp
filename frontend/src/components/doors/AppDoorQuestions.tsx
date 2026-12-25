/**
 * AppDoorQuestions: the questions an IT domain asks on a request (ARCH-door-requirements 4.1). The same renderer
 * and frame as every other form (Consistency): a submitter gets one question per page, staff the sectioned layout,
 * as the view says. Earlier answers with the same meaning are shown read only with where they came from.
 *
 * Saving is per question: on leaving a box the answer is saved with the revision the person saw, so two people
 * answering different questions never clash. When someone else changed the same question, the existing
 * "Keep theirs / Keep mine" dialog opens. Staff answers stay private to the team until "Mark answered" (D-41) where the
 * owner may read the content (`submitterSees: 'statusAndContent'`); where the owner can never read it, a save is final
 * and there is no "Mark answered" (`answersFinalOnSave`). Staff answers stay private as well, except
 * on a question the owner and staff both answer (`sharedQuestionIds`, even inside a staff-only requirement): that is saved
 * for both at once (D-60), so it is never marked answered.
 * AI drafts (when the IT domain has them set up) appear as suggestions to Use, Edit or Dismiss, only under a
 * question the person has not answered, and never replace typed text (AI-1 to AI-5).
 */
import type { DecideDoorSuggestionRequest, DecideDoorSuggestionResponse } from '@intake/shared/api/ai';
import type { DoorRequirementView, DoorsOverview, SaveDoorAnswersRequest, SaveDoorAnswersResponse } from '@intake/shared/api/doors';
import type { AnswerValue, Question, QuestionId } from '@intake/shared/definitions/types';
import { isAnswered, sameValue } from '@intake/shared/engine/answers/index';
import { makeStyles, tokens } from '@fluentui/react-components';
import { FREE_TEXT_FIELD_TYPES } from '@intake/shared/definitions/registries';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DoorSuggestion } from '../../services/doorService.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { density } from '../../theme/density.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { useUnsaved } from '../layout/unsaved/index.ts';
import { formatAnswer } from '../fields/registry.ts';
import { PHI_CAPTION } from '../fields/PhiCaption.tsx';
import { AppFormRenderer } from '../renderer/AppFormRenderer.tsx';
import type { FormConflict, FormDefinition, QuestionMeta } from '../renderer/types.ts';
import { isAnswerLost, LOST_TEXT, usePanelDoubt } from '../reviewer/answerLost.ts';
import { PanelProblem } from '../reviewer/LostNotice.tsx';
import { AppAiSuggestionCard } from '../submission/AppAiSuggestionCard.tsx';
import { AppAiTaskStatus, type AppAiTaskState } from '../submission/AppAiTaskStatus.tsx';
import { whyNot } from './doorWords.ts';

export interface DoorAiProps {
  suggestions: readonly DoorSuggestion[];
  task: AppAiTaskState;
  onRequest: () => void;
  onDecide: (suggestionId: string, body: DecideDoorSuggestionRequest) => Promise<DecideDoorSuggestionResponse>;
}

export interface AppDoorQuestionsProps {
  requirement: DoorRequirementView;
  definition: FormDefinition;
  viewId: string;
  /** Request answers (for the earlier answers shown) and the door answers as this person works with them. */
  answers: Readonly<Record<QuestionId, AnswerValue>>;
  answerRevs: Readonly<Record<QuestionId, number>>;
  audience: 'staff' | 'submitter';
  onSave: (body: Omit<SaveDoorAnswersRequest, 'requirementId'>) => Promise<SaveDoorAnswersResponse>;
  /** Read the overview again (after a conflict) and return it. */
  onReload: () => Promise<DoorsOverview | undefined>;
  ai?: DoorAiProps | undefined;
  facts?: Readonly<Record<string, string | number | boolean | undefined>> | undefined;
  phiWarning?: boolean | undefined;
  /**
   * `desk`, the review desk's quiet look (ARCH-evidence-desk T13): the AI button and its status in one row, a drafted answer in the one AI look
   * with "Show in the request", the quiet frame (`AppFormRenderer plain`) and "Saved when you leave the box." Saving is not touched.
   * Off by default: the coordinator page draws what it drew before.
   */
  look?: 'desk' | undefined;
}

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
    minWidth: 0,
  },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    // What sits beside the button starts at the button's top, so the first line of a failure (it runs to several lines) is on the button's own line.
    alignItems: 'flex-start',
    columnGap: density.gap.inline,
    rowGap: density.gap.inline,
  },
  // A quiet button that starts a line is set back by its own padding and edge, so its words line up with the text above and below it.
  pull: { marginLeft: `calc(-1 * (${density.pad.controlH} + ${tokens.strokeWidthThin}))` },
});

/** On the desk, one box: what saving does and who reads it is said in one line under the box, which is also the box's description. */
export const SAVED_WORDS = 'Saved when you leave the box. Only staff can read it.';

type Local = Record<QuestionId, AnswerValue | undefined>;

export function AppDoorQuestions({ requirement, definition, viewId, answers, answerRevs, audience, onSave, onReload, ai, facts, phiWarning, look }: AppDoorQuestionsProps) {
  const styles = useStyles();
  const desk = look === 'desk';
  const [local, setLocal] = useState<Local>({});
  const dirty = useRef(new Set<QuestionId>());
  /** What the person has typed in each question now (the value a save in flight is compared with when it ends). */
  const typed = useRef<Record<QuestionId, AnswerValue | undefined>>({});
  /** Questions whose last save failed: every later save sends them again until none is left. */
  const failed = useRef(new Set<QuestionId>());
  /** The save that is running or last ran: the next one waits for it. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const revs = useRef<Record<QuestionId, number>>({ ...answerRevs });
  const [conflicts, setConflicts] = useState<Record<QuestionId, FormConflict>>({});
  const [problem, setProblem] = useState<string | null>(null);
  // In doubt about an earlier write the page sends nothing: typed answers stay here, count as not saved, and are saved when the page was read again.
  const doubt = usePanelDoubt(problem);
  const wasDoubt = useRef(false);
  const [marked, setMarked] = useState(false);
  /** The question whose "Keep mine" could not read the latest answers: the problem message then offers Try again for it. */
  const [retryMine, setRetryMine] = useState<QuestionId | null>(null);
  const [handled, setHandled] = useState<ReadonlySet<string>>(new Set());
  // The refs above do not draw: typing and every save that ends say it again, so the page learns that what was typed is saved (or that a save failed).
  const [unsaved, setUnsaved] = useState(false);
  // An answer typed and not saved yet, or one whose save failed, is lost by leaving (ADR-S7). Saved answers do not warn.
  useUnsaved('answer', unsaved);

  // When the server's answers change (a reload), what is saved is shown from the server again; unsaved typing stays.
  // An unsaved question keeps the revision its text was written against, so a colleague's change to it is a conflict
  // the person decides, not something the next save silently replaces.
  useEffect(() => {
    const next: Record<QuestionId, number> = { ...answerRevs };
    for (const id of dirty.current) {
      const kept = revs.current[id];
      if (kept === undefined) delete next[id];
      else next[id] = kept;
    }
    revs.current = next;
    setLocal((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => dirty.current.has(id))));
  }, [answers, answerRevs]);

  const view = definition.views.find((v) => v.id === viewId);
  const byId = new Map(definition.questions.map((q) => [q.id, q] as const));
  const merged: Record<QuestionId, AnswerValue> = { ...answers };
  for (const [id, v] of Object.entries(local)) {
    if (v === undefined) delete merged[id];
    else merged[id] = v;
  }
  const viewIds = view?.questionIds ?? [];
  const sharedIds = new Set(requirement.sharedQuestionIds ?? []);
  /** Where the owner can never read this requirement, a save is final: there is nothing to hold back and no "Mark answered" (set by the server from `submitterSees`). */
  const finalOnSave = requirement.answersFinalOnSave === true;
  /** The questions staff keep private until marked answered. */
  const layeredIds = finalOnSave ? [] : viewIds.filter((id) => !sharedIds.has(id));
  const disabledWhy = whyNot('saveAnswers', requirement.actions.saveAnswers);
  const canSave = requirement.actions.saveAnswers?.allowed === true;
  // Desk, one text box, final on save: the line under the box says "Saved when you leave the box. Only staff can read it. Do not enter patient
  // details." in one place. It is the question's own caption, so it is directly under the box and is the box's accessible description
  // (the last sentence stays there), and neither the separate note nor a second caption is drawn.
  const phiOn = phiWarning ?? true;
  const oneLine =
    desk &&
    audience === 'staff' &&
    canSave &&
    finalOnSave &&
    viewIds.length === 1 &&
    viewIds.every((id) => {
      const q = byId.get(id);
      return q !== undefined && (FREE_TEXT_FIELD_TYPES as readonly string[]).includes(q.type);
    });
  const shownDefinition = useMemo(
    () =>
      oneLine
        ? { ...definition, questions: definition.questions.map((q) => (viewIds.includes(q.id) ? { ...q, caption: [q.caption, SAVED_WORDS, phiOn ? PHI_CAPTION : ''].filter(Boolean).join(' ') } : q)) }
        : definition,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `viewIds` is rebuilt every render; its content is `viewId` and `definition`, both listed
    [definition, oneLine, phiOn, viewId],
  );

  /**
   * Saves go one after another: a second one starts only when the first has ended, and works out what to send then, with the
   * revisions that first one returned. So a person cannot conflict with themselves by leaving a box twice quickly.
   */
  const save = (ids: readonly QuestionId[], commit: boolean): Promise<boolean> => {
    const run = queue.current.then(() => saveNow(ids, commit));
    const drawn = (): void => setUnsaved(dirty.current.size > 0 || failed.current.size > 0);
    void run.then(drawn, drawn);
    queue.current = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
  const takeRev = (id: QuestionId, from: Readonly<Record<QuestionId, number>>): void => {
    const rev = from[id];
    if (rev !== undefined) revs.current = { ...revs.current, [id]: rev };
  };
  /** The value of a question as the person has it now (typed text first), not as it was when the save was asked for. */
  const valueNow = (id: QuestionId): AnswerValue | undefined => (dirty.current.has(id) && id in typed.current ? typed.current[id] : merged[id]);

  const saveNow = async (ids: readonly QuestionId[], commit: boolean): Promise<boolean> => {
    // The ones asked for, and the ones that failed before (a question waiting on a conflict decision is not sent again behind its dialog).
    const wanted = new Set([...ids, ...[...failed.current].filter((id) => !(id in conflicts))]);
    const send = [...wanted].filter((id) => dirty.current.has(id) || (commit && ids.includes(id) && !sharedIds.has(id)));
    if (send.length === 0) return true;
    const sentValues: Record<QuestionId, AnswerValue | null> = Object.fromEntries(send.map((id) => [id, valueNow(id) ?? null]));
    const body = {
      answers: sentValues,
      baseRevs: Object.fromEntries(send.map((id) => [id, revs.current[id] ?? 0])),
      ...(audience === 'staff' && commit ? { commit: true } : {}),
    };
    try {
      const res = await onSave(body);
      // Only the revisions of the questions this save sent: the response carries every question's, and one with unsaved text
      // (or one whose new value is not shown yet) must keep the revision its text, or what is shown, is based on.
      for (const id of send) takeRev(id, res.answerRevs);
      for (const id of send) {
        failed.current.delete(id);
        // Text typed while this save ran is not saved yet: it stays unsaved.
        const sent = sentValues[id] ?? undefined;
        const now = id in typed.current ? typed.current[id] : sent;
        if (sameValue(now, sent)) dirty.current.delete(id);
      }
      if (failed.current.size === 0) {
        setProblem(null);
        setRetryMine(null);
      }
      return true;
    } catch (error) {
      const f = toApiFailure(error);
      const current = f.code === 'CONFLICT' ? f.error?.currentAnswers : undefined;
      if (current) {
        setConflicts((prev) => ({
          ...prev,
          ...Object.fromEntries(
            Object.entries(current).map(([id, theirs]) => [
              id,
              {
                theirs: (theirs ?? undefined) as AnswerValue | undefined,
                mine: valueNow(id),
              },
            ]),
          ),
        }));
      } else {
        for (const id of send) failed.current.add(id);
        setProblem(isAnswerLost(error) ? `We could not tell whether your answer was saved. ${LOST_TEXT}` : `Your answer was not saved. ${f.message}`);
      }
      return false;
    }
  };

  useEffect(() => {
    if (wasDoubt.current && !doubt && (failed.current.size > 0 || dirty.current.size > 0)) void save([...failed.current], false);
    wasDoubt.current = doubt;
  });

  const resolve = async (id: QuestionId, keep: 'theirs' | 'mine'): Promise<void> => {
    const theirs = conflicts[id]?.theirs;
    setConflicts((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== id)));
    if (keep === 'theirs') {
      dirty.current.delete(id);
      failed.current.delete(id);
      setLocal((prev) => ({ ...prev, [id]: theirs }));
      await onReload().catch(() => undefined);
      return;
    }
    let fresh: Awaited<ReturnType<typeof onReload>>;
    try {
      fresh = await onReload();
    } catch {
      // The answers could not be read again, so the revision to save against is not known: the text is not saved, and the person is told.
      dirty.current.add(id);
      setRetryMine(id);
      setProblem('Your text is not saved yet. We could not read the latest answers to compare with them.');
      return;
    }
    setRetryMine(null);
    // The revision of this question only: the others are taken, with their shown values, when the answers are read again.
    if (fresh) takeRev(id, fresh.answerRevs);
    dirty.current.add(id);
    await save([id], false);
  };

  const decide = async (s: DoorSuggestion, decision: 'accept' | 'edit' | 'reject'): Promise<void> => {
    if (!ai || doubt) return; // in doubt about an earlier write nothing is sent: Use waits for the Reload
    setProblem(null);
    try {
      const body: DecideDoorSuggestionRequest = {
        decision,
        baseRev: revs.current[s.questionId] ?? 0,
        ...(decision === 'edit' ? { editedValue: s.value } : {}),
      };
      const res = await ai.onDecide(s.id, body);
      setHandled((prev) => new Set(prev).add(s.id));
      if (decision !== 'reject') {
        if (dirty.current.has(s.questionId)) {
          // Typed while the draft was being used: the typing is kept and the person chooses (it keeps the revision it was written against).
          setConflicts((prev) => ({ ...prev, [s.questionId]: { theirs: s.value, mine: typed.current[s.questionId] } }));
        } else {
          takeRev(s.questionId, res.answerRevs);
          setLocal((prev) => ({ ...prev, [s.questionId]: s.value }));
        }
      } else if (!dirty.current.has(s.questionId)) {
        takeRev(s.questionId, res.answerRevs);
      }
    } catch (error) {
      const f = toApiFailure(error);
      setProblem(f.code === 'WOULD_OVERWRITE' ? 'That question already has an answer, so the suggestion was not used.' : isAnswerLost(error) ? `We could not tell whether it was done. ${LOST_TEXT}` : `That did not work. ${f.message}`);
    }
  };

  const aiState = requirement.actions.aiDraft;
  /** A draft waiting for a decision, only under a question with no answer: typed text is never replaced. */
  const openSuggestion = (id: QuestionId): DoorSuggestion | undefined => {
    const s = ai?.suggestions.find((x) => x.requirementId === requirement.requirementId && x.questionId === id && x.status === 'pending' && !handled.has(x.id));
    return s && !isAnswered(merged[id]) ? s : undefined;
  };
  const suggestionSlot = (q: Question) => {
    const s = openSuggestion(q.id);
    if (!s) return null;
    return (
      <AppAiSuggestionCard
        questionLabel={q.label}
        text={formatAnswer(q, s.value)}
        quote={s.quote}
        {...(desk
          ? {
              look: 'desk' as const,
              claimId: s.id,
              quoteQuestionId: s.quoteQuestionId,
              sourceLabel: s.quoteQuestionId !== undefined ? byId.get(s.quoteQuestionId)?.label : undefined,
              onDraftAgain: aiState?.allowed === true ? ai?.onRequest : undefined,
            }
          : {})}
        onUse={() => void decide(s, 'accept')}
        onEdit={() => void decide(s, 'edit')}
        onReject={() => void decide(s, 'reject')}
      />
    );
  };

  const meta: Record<QuestionId, QuestionMeta> = {};
  for (const id of viewIds) {
    const q = byId.get(id);
    const s = openSuggestion(id);
    meta[id] = {
      ...(canSave
        ? {}
        : {
            readOnly: {
              reason: disabledWhy ?? 'You cannot change these answers now.',
            },
          }),
      ...(q && s ? { suggestion: { text: formatAnswer(q, s.value) } } : {}),
    };
  }
  const aiWhy = whyNot('aiDraft', aiState);
  const markAnswered = async (): Promise<void> => {
    const ok = await save(
      layeredIds.filter((id) => isAnswered(merged[id])),
      true,
    );
    setMarked(ok);
  };

  return (
    <div className={styles.root}>
      {disabledWhy ? <p style={{ margin: 0 }}>{disabledWhy}</p> : null}
      {ai && aiState ? (
        <div className={styles.actions}>
          <AppButton className={desk ? styles.pull : undefined} variant={desk ? 'ghost' : 'secondary'} disabledFocusable={!aiState.allowed || ai.task.state === 'working'} onClick={ai.onRequest}>
            Draft answers with AI
          </AppButton>
          {aiWhy ? <span>{aiWhy}</span> : null}
          {/* One row: the button and what it is doing. */}
          {desk ? <AppAiTaskStatus task={ai.task} onTryAgain={ai.onRequest} inline /> : null}
        </div>
      ) : null}
      {ai && !(desk && aiState) ? <AppAiTaskStatus task={ai.task} onTryAgain={ai.onRequest} /> : null}
      {doubt ? <PanelProblem problem={problem} notDone="Not saved." intent="error" what="saved" onClear={() => setProblem(null)} /> : problem ? (
        <div role="alert">
          <AppMessageBar intent="error" title="Not saved.">
            {problem}
            {retryMine !== null ? (
              <>
                {' '}
                <AppButton variant="secondary" onClick={() => void resolve(retryMine, 'mine')}>
                  Try again
                </AppButton>
              </>
            ) : null}
          </AppMessageBar>
        </div>
      ) : null}
      <AppFormRenderer
        definition={shownDefinition}
        viewId={viewId}
        answers={merged}
        {...(facts ? { facts } : {})}
        phiWarning={oneLine ? false : phiOn}
        meta={meta}
        onSubmit={() => void save(viewIds, false)}
        submitLabel="Save answers"
        conflicts={conflicts}
        onResolveConflict={(id, keep) => void resolve(id, keep)}
        onChange={(id, value) => {
          if (!canSave) return;
          dirty.current.add(id);
          setUnsaved(true);
          typed.current[id] = value;
          setMarked(false);
          setLocal((prev) => ({ ...prev, [id]: value }));
        }}
        onBlur={(id) => void save([id], false)}
        beforeContinue={(ids) => save(ids, false)}
        suggestionSlot={suggestionSlot}
        {...(audience === 'staff' ? { embedded: true } : {})}
        {...(desk ? { plain: true } : {})}
      />
      {audience === 'staff' && canSave && finalOnSave && !oneLine ? <p style={{ margin: 0 }}>{desk ? 'Saved when you leave the box.' : 'Saved as you go.'} Only staff can read these answers.</p> : null}
      {audience === 'staff' && canSave && !finalOnSave && sharedIds.size > 0 ? (
        <p style={{ margin: 0 }}>{layeredIds.length === 0 ? 'Answers on this requirement are' : 'Answers to some of these questions are'} shared with the person who made the request as soon as they are saved.</p>
      ) : null}
      {audience === 'staff' && canSave && layeredIds.length > 0 ? (
        <div className={styles.actions}>
          <AppButton variant="secondary" onClick={() => void markAnswered()}>
            Mark answered
          </AppButton>
          <span role="status" aria-live="polite">
            {marked ? 'Marked answered. The submitter can now see these answers.' : 'Your answers are private to the team until you mark them answered.'}
          </span>
        </div>
      ) : null}
    </div>
  );
}
