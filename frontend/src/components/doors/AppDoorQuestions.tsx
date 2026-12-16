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
import { isAnswered } from '@intake/shared/engine/answers/index';
import { makeStyles } from '@fluentui/react-components';
import { useEffect, useRef, useState } from 'react';
import type { DoorSuggestion } from '../../services/doorService.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { density } from '../../theme/density.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { formatAnswer } from '../fields/registry.ts';
import { AppFormRenderer } from '../renderer/AppFormRenderer.tsx';
import type { FormConflict, FormDefinition, QuestionMeta } from '../renderer/types.ts';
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
    alignItems: 'center',
    columnGap: density.gap.inline,
    rowGap: density.gap.inline,
  },
});

type Local = Record<QuestionId, AnswerValue | undefined>;

export function AppDoorQuestions({ requirement, definition, viewId, answers, answerRevs, audience, onSave, onReload, ai, facts, phiWarning }: AppDoorQuestionsProps) {
  const styles = useStyles();
  const [local, setLocal] = useState<Local>({});
  const dirty = useRef(new Set<QuestionId>());
  const revs = useRef<Record<QuestionId, number>>({ ...answerRevs });
  const [conflicts, setConflicts] = useState<Record<QuestionId, FormConflict>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [marked, setMarked] = useState(false);
  const [handled, setHandled] = useState<ReadonlySet<string>>(new Set());

  // When the server's answers change (a reload), what is saved is shown from the server again; unsaved typing stays.
  useEffect(() => {
    revs.current = { ...answerRevs };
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

  const save = async (ids: readonly QuestionId[], commit: boolean): Promise<boolean> => {
    const send = ids.filter((id) => dirty.current.has(id) || (commit && !sharedIds.has(id)));
    if (send.length === 0) return true;
    setProblem(null);
    const body = {
      answers: Object.fromEntries(send.map((id) => [id, merged[id] ?? null])),
      baseRevs: Object.fromEntries(send.map((id) => [id, revs.current[id] ?? 0])),
      ...(audience === 'staff' && commit ? { commit: true } : {}),
    };
    try {
      const res = await onSave(body);
      revs.current = { ...revs.current, ...res.answerRevs };
      for (const id of send) dirty.current.delete(id);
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
                mine: merged[id],
              },
            ]),
          ),
        }));
      } else {
        setProblem(`Your answer was not saved. ${f.message}`);
      }
      return false;
    }
  };

  const resolve = async (id: QuestionId, keep: 'theirs' | 'mine'): Promise<void> => {
    const theirs = conflicts[id]?.theirs;
    setConflicts((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== id)));
    if (keep === 'theirs') {
      dirty.current.delete(id);
      setLocal((prev) => ({ ...prev, [id]: theirs }));
      await onReload();
      return;
    }
    const fresh = await onReload();
    if (fresh) revs.current = { ...fresh.answerRevs };
    dirty.current.add(id);
    await save([id], false);
  };

  const decide = async (s: DoorSuggestion, decision: 'accept' | 'edit' | 'reject'): Promise<void> => {
    if (!ai) return;
    setProblem(null);
    try {
      const body: DecideDoorSuggestionRequest = {
        decision,
        baseRev: revs.current[s.questionId] ?? 0,
        ...(decision === 'edit' ? { editedValue: s.value } : {}),
      };
      const res = await ai.onDecide(s.id, body);
      revs.current = { ...revs.current, ...res.answerRevs };
      setHandled((prev) => new Set(prev).add(s.id));
      if (decision !== 'reject') setLocal((prev) => ({ ...prev, [s.questionId]: s.value }));
    } catch (error) {
      const f = toApiFailure(error);
      setProblem(f.code === 'WOULD_OVERWRITE' ? 'That question already has an answer, so the suggestion was not used.' : `That did not work. ${f.message}`);
    }
  };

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
  const aiState = requirement.actions.aiDraft;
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
          <AppButton variant="secondary" disabledFocusable={!aiState.allowed || ai.task.state === 'working'} onClick={ai.onRequest}>
            Draft answers with AI
          </AppButton>
          {aiWhy ? <span>{aiWhy}</span> : null}
        </div>
      ) : null}
      {ai ? <AppAiTaskStatus task={ai.task} onTryAgain={ai.onRequest} /> : null}
      {problem ? (
        <div role="alert">
          <AppMessageBar intent="error" title="Not saved.">
            {problem}
          </AppMessageBar>
        </div>
      ) : null}
      <AppFormRenderer
        definition={definition}
        viewId={viewId}
        answers={merged}
        {...(facts ? { facts } : {})}
        phiWarning={phiWarning ?? true}
        meta={meta}
        onSubmit={() => void save(viewIds, false)}
        submitLabel="Save answers"
        conflicts={conflicts}
        onResolveConflict={(id, keep) => void resolve(id, keep)}
        onChange={(id, value) => {
          if (!canSave) return;
          dirty.current.add(id);
          setMarked(false);
          setLocal((prev) => ({ ...prev, [id]: value }));
        }}
        onBlur={(id) => void save([id], false)}
        beforeContinue={(ids) => save(ids, false)}
        suggestionSlot={suggestionSlot}
        {...(audience === 'staff' ? { embedded: true } : {})}
      />
      {audience === 'staff' && canSave && finalOnSave ? <p style={{ margin: 0 }}>Saved as you go. Only staff can read these answers.</p> : null}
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
