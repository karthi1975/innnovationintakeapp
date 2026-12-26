/**
 * AppFormRenderer: renders a view of a definition. CONTROLLED: it receives the definition, the view
 * id, the stored answers, field errors, per-question meta and callbacks. It does no fetching and no
 * saving, and it keeps no answers (not in memory beyond the props, never on the device: D-38).
 *
 * What it owns: which questions are visible (`resolveVisibility` from shared/), the layout chosen by
 * `view.layout.kind`, the reveal/kept notices (Dyn-1, Dyn-2), the error summary and the conflict
 * dialog. What it does not own: how any field type looks (the field registry) or how a layout
 * arranges pages (the layout registry).
 */
import { makeStyles } from '@fluentui/react-components';
import type { AnswerValue, Question, QuestionId } from '@intake/shared/definitions/types';
import { isAnswered, isCannotAnswer, isFollowUpId, isRequired, resolveVisibility, viewComplete } from '@intake/shared/engine/answers/index';
import type { SponsorFacts } from '@intake/shared/engine/answers/sponsor';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { useApprovedSponsors } from '../../hooks/queries/useSponsors.ts';
import { createContext, useContext, useId, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { FieldAsidePlacementContext } from '../fields/AppFieldFrame.tsx';
import { useSponsorContext } from '../fields/SponsorContext.tsx';
import { formatAnswer } from '../fields/registry.ts';
import { LAYOUT_REGISTRY } from '../layouts/registry.ts';
import { AI_ACCEPTED_NOTE, AI_EDITED_NOTE } from './aiNotes.ts';
import { AppConflictDialog } from './AppConflictDialog.tsx';
import { AppQuestion } from './AppQuestion.tsx';
import { AppRevealNotice } from './AppRevealNotice.tsx';
import { ContextAnswers } from './ContextAnswers.tsx';
import type { CheckRow, ContextRow, ErrorItem, FormConflict, FormDefinition, LayoutContext, QuestionMeta, SectionStatus } from './types.ts';

/**
 * The approved-list facts for forms that sit below a page which owns the stage (a draft). A page wraps its form in
 * this provider when it cannot pass the `sponsorFacts` prop itself; the prop wins when both are given.
 */
export const SponsorFactsContext = createContext<SponsorFacts | undefined>(undefined);

/**
 * The approved-list facts a form needs, or undefined. Undefined (so nothing is blocked, the server still checks) when
 * the request is not a draft (a reply to an analyst never blocks on a sponsor), or when the list could not be loaded.
 */
export function useSponsorFacts(drafting: boolean): SponsorFacts | undefined {
  const { source, directoryForTesting } = useSponsorContext();
  const list = useApprovedSponsors(source, drafting);
  if (!drafting || !list.data) return undefined;
  return { activeIds: list.data.items.map((i) => i.id), directoryAllowed: directoryForTesting };
}

export interface AppFormRendererProps {
  definition: FormDefinition;
  viewId: string;
  /** Stored answers. Hidden answers stay here; the renderer just does not show or count them. */
  answers: AnswerMap;
  /** Errors the caller knows about (for example from the server), by question id. */
  fieldErrors?: Readonly<Record<QuestionId, string>>;
  /** Suggested / carried-forward / read-only state per question. */
  meta?: Readonly<Record<QuestionId, QuestionMeta | undefined>>;
  /** Derived routing facts for conditions, when the caller has them. */
  facts?: Readonly<Record<string, string | number | boolean | undefined>>;
  /** The patient-details warning flag (O-5). On by default; turning it off needs approval upstream. */
  phiWarning?: boolean;
  /** A save found a newer answer from someone else: the "Keep theirs / Keep mine" dialog. */
  conflicts?: Readonly<Record<QuestionId, FormConflict>>;
  onChange: (questionId: QuestionId, value: AnswerValue | undefined) => void;
  /** A field lost focus: the caller may save (commit) here. */
  onBlur?: (questionId: QuestionId) => void;
  /** The person confirmed a carried-forward value. */
  onConfirmCarried?: (questionId: QuestionId, value: AnswerValue) => void;
  onResolveConflict?: (questionId: QuestionId, keep: 'theirs' | 'mine') => void;
  /** Send (paged check page) or Finish (sectioned). The layout validates first. */
  onSubmit?: () => void;
  submitLabel?: string;
  onSaveForLater?: () => void;
  /** Called with the new page index when a `paged` view changes page. */
  onPageChange?: (index: number) => void;
  initialPage?: number;
  /** `paged`: the page shown, when the caller owns it. */
  page?: number;
  /** `sectioned`: only the questions (the AI intake page puts the form beside the person's own words). */
  embedded?: boolean;
  /**
   * The form speaks once, for the domain review desk (ARCH-evidence-desk ADR-E9): the first section's title is kept for screen
   * readers but not drawn, section intros are left out, earlier answers come after the questions under "Earlier answers
   * (read only)", and a draft stands under its box. "Do not enter patient details." stays under every text box. Off by default:
   * nothing changes without it.
   */
  plain?: boolean;
  /** `paged`: called after a page validates and before moving on; resolve `false` to stay (e.g. a save failed). */
  beforeContinue?: (questionIds: readonly QuestionId[]) => Promise<boolean>;
  /** T20 puts the suggestion card here. */
  suggestionSlot?: (question: Question) => ReactNode;
  /** Under each field: something that belongs to that one question (for staff, who can see the answer). */
  questionFooter?: (question: Question) => ReactNode;
  /** What the approved list says now (ARCH-approved-sponsors 3.6). Absent: no sponsor is judged. */
  sponsorFacts?: SponsorFacts;
  /** A layout supplied by the caller, used instead of the one the view's `layout.kind` names. It gets the same `LayoutContext`. */
  layout?: ComponentType<{ ctx: LayoutContext }>;
}

const useStyles = makeStyles({ root: { minWidth: 0 } });

interface Snapshot {
  key: string;
  ids: string[];
  /** Questions revealed and not yet answered (the "New question" cue). */
  revealed: string[];
  /** Labels shown in the notice for the last change. */
  added: string[];
  kept: string[];
}

export function AppFormRenderer(props: AppFormRendererProps) {
  const {
    definition,
    viewId,
    answers,
    fieldErrors = {},
    meta = {},
    facts,
    phiWarning = true,
    conflicts,
    onChange,
    onBlur,
    onConfirmCarried,
    onResolveConflict,
    onSubmit,
    submitLabel,
    onSaveForLater,
    onPageChange,
    initialPage,
    page,
    embedded,
    plain,
    beforeContinue,
    suggestionSlot,
    questionFooter,
    layout,
    sponsorFacts,
  } = props;
  const styles = useStyles();
  const uid = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [attempted, setAttempted] = useState<ReadonlySet<QuestionId>>(new Set());
  const [touched, setTouched] = useState<ReadonlySet<QuestionId>>(new Set());

  const view = definition.views.find((v) => v.id === viewId);
  const inheritedSponsors = useContext(SponsorFactsContext);
  const sponsors = sponsorFacts ?? inheritedSponsors;
  const opts = { ...(facts ? { facts } : {}), ...(sponsors ? { sponsors } : {}) };
  const { visible, answers: effective } = resolveVisibility(definition, answers, opts);
  const byId = new Map(definition.questions.map((q) => [q.id, q] as const));
  const viewQuestions = (view?.questionIds ?? []).map((id) => byId.get(id)).filter((q): q is Question => q !== undefined);
  const questions = viewQuestions.filter((q) => visible.has(q.id));
  const ids = questions.map((q) => q.id);

  // Dyn-1 / Dyn-2: compare this render's visible set with the last one. Set during render so the
  // notice is in the same commit as the answer that caused it. A question this form does not ask any more (a new round) is not "kept".
  const key = `${viewId}|${ids.join('|')}`;
  const [snap, setSnap] = useState<Snapshot>({ key, ids, revealed: [], added: [], kept: [] });
  if (snap.key !== key) {
    const sameView = snap.key.split('|')[0] === viewId;
    const before = new Set(snap.ids);
    const now = new Set(ids);
    const added = sameView ? ids.filter((id) => !before.has(id)) : [];
    const hidden = sameView ? snap.ids.filter((id) => !now.has(id) && view?.questionIds.includes(id) && isAnswered(answers[id])) : [];
    setSnap({
      key,
      ids,
      revealed: sameView ? [...snap.revealed.filter((id) => now.has(id)), ...added] : [],
      added: added.map((id) => byId.get(id)?.label ?? id),
      kept: hidden.map((id) => byId.get(id)?.label ?? id),
    });
  }
  const clearNotice = (): void => {
    if (snap.added.length > 0 || snap.kept.length > 0) setSnap({ ...snap, added: [], kept: [] });
  };

  const missingItems = new Map<QuestionId, ErrorItem & { reason: 'unanswered' | 'invalid'; immediate: boolean }>();
  if (view) {
    for (const m of viewComplete(definition, viewId, answers, opts).missing) {
      if (meta[m.questionId]?.readOnly) continue;
      if (isFollowUpId(m.questionId) && isCannotAnswer(effective[m.questionId])) continue;
      missingItems.set(m.questionId, { questionId: m.questionId, label: m.label, message: m.message, reason: m.reason, immediate: m.immediate === true });
    }
  }

  const errorOf = (q: Question): string | undefined => {
    const external = fieldErrors[q.id];
    if (external) return external;
    const m = missingItems.get(q.id);
    if (!m) return undefined;
    if (attempted.has(q.id)) return m.message;
    if (m.reason === 'invalid' && touched.has(q.id)) return m.message;
    // A problem with an answer already chosen (the approved-list rule) is said as soon as the step is shown.
    if (m.immediate) return m.message;
    return undefined;
  };
  const errorsFor = (list: readonly QuestionId[]): ErrorItem[] =>
    list.flatMap((id) => {
      const q = byId.get(id);
      const message = q && visible.has(id) ? errorOf(q) : undefined;
      return q && message ? [{ questionId: id, label: q.label, message }] : [];
    });
  const attempt = (list: readonly QuestionId[]): ErrorItem[] => {
    setAttempted((prev) => new Set([...prev, ...list]));
    return list.flatMap((id) => {
      const q = byId.get(id);
      const message = q ? (fieldErrors[id] ?? missingItems.get(id)?.message) : undefined;
      return q && message ? [{ questionId: id, label: q.label, message }] : [];
    });
  };

  const focusQuestion = (id: QuestionId): void => {
    const root = rootRef.current;
    if (!root) return;
    const holder = Array.from(root.querySelectorAll<HTMLElement>('[data-question-id]')).find((el) => el.dataset['questionId'] === id);
    const target = holder?.querySelector<HTMLElement>('[data-field-control] :is(input, textarea, button, [role="combobox"], [tabindex="0"])');
    (target ?? holder)?.focus();
    holder?.scrollIntoView?.({ block: 'center' });
  };

  const statusOf = (list: readonly QuestionId[]): SectionStatus => {
    let answered = 0;
    let requiredMissing = 0;
    for (const id of list) {
      const q = byId.get(id);
      if (!q) continue;
      if (isAnswered(effective[id])) answered += 1;
      else if (isRequired(q, effective, opts)) requiredMissing += 1;
    }
    return { answered, total: list.length, requiredMissing };
  };

  const rowOf = (q: Question): CheckRow => {
    const value = effective[q.id];
    const m = meta[q.id];
    const answered = isAnswered(value);
    const note =
      m?.carried?.status === 'confirmed'
        ? 'Carried from your earlier answer'
        : answered && (m?.origin === 'ai' || m?.origin === 'aiEdited')
          ? (m.originLabel ?? (m.origin === 'ai' ? AI_ACCEPTED_NOTE : AI_EDITED_NOTE))
          : undefined;
    return { questionId: q.id, label: q.label, display: answered ? formatAnswer(q, value) : 'Not answered', answered, note, suggestionPending: !answered && m?.suggestion !== undefined, hasSuggestion: m?.suggestion !== undefined };
  };
  const contextIds = new Set<string>();
  const contextRows: CheckRow[] = [];
  for (const cv of view?.contextViewIds ?? []) {
    for (const id of definition.views.find((v) => v.id === cv)?.questionIds ?? []) {
      const q = byId.get(id);
      if (q && visible.has(id) && isAnswered(effective[id]) && !contextIds.has(id) && !(view?.questionIds ?? []).includes(id)) {
        contextIds.add(id);
        contextRows.push(rowOf(q));
      }
    }
  }

  // Answers with the same meaning as a question of this view: shown read only, with where they came from.
  const sectionTitle = new Map(definition.sections.map((s) => [s.id, s.title] as const));
  const contextAnswers: ContextRow[] = [];
  for (const id of view?.contextQuestionIds ?? []) {
    const q = byId.get(id);
    if (!q || (view?.questionIds ?? []).includes(id) || contextAnswers.some((r) => r.questionId === id)) continue;
    if (!isAnswered(effective[id])) continue;
    const where = sectionTitle.get(q.sectionId);
    contextAnswers.push({ questionId: id, label: q.label, display: formatAnswer(q, effective[id]), source: where ? `Answered earlier, in "${where}"` : 'Answered earlier in this request' });
  }

  const reasonFor = (q: Question): string => (q.visibleWhen?.label ? `Shown because: ${q.visibleWhen.label}.` : 'Shown because of an earlier answer.');
  const revealed = new Set(snap.revealed.filter((id) => !isAnswered(effective[id])));

  const renderQuestion = (q: Question): ReactNode => (
    <AppQuestion
      key={q.id}
      question={q}
      value={effective[q.id]}
      required={isRequired(q, effective, opts)}
      error={errorOf(q)}
      meta={meta[q.id]}
      revealedReason={revealed.has(q.id) ? reasonFor(q) : undefined}
      phiWarning={phiWarning}
      anchorId={`${uid}-q-${q.id}`}
      onChange={(v) => onChange(q.id, v)}
      onBlur={() => {
        setTouched((prev) => new Set([...prev, q.id]));
        onBlur?.(q.id);
      }}
      onConfirmCarried={(v) => onConfirmCarried?.(q.id, v)}
      suggestionSlot={suggestionSlot?.(q)}
      footer={questionFooter?.(q)}
    />
  );

  if (!view) {
    return <div role="alert">{`This form view ("${viewId}") is not available. Tell the intake team.`}</div>;
  }

  const ctx: LayoutContext = {
    view,
    questions,
    sections: definition.sections,
    phiWarning,
    renderQuestion,
    attempt,
    errorsFor,
    missing: () => Array.from(missingItems.values()).map(({ questionId, label, message, reason }) => ({ questionId, label, message, reason })),
    statusOf,
    focusQuestion,
    checkRows: questions.map(rowOf),
    answers: effective,
    contextRows,
    notice: <AppRevealNotice added={snap.added} kept={snap.kept} />,
    clearNotice,
    onSubmit,
    submitLabel,
    onSaveForLater,
    onPageChange,
    initialPage,
    page,
    embedded,
    plain,
    beforeContinue,
  };
  const Layout = layout ?? LAYOUT_REGISTRY[view.layout.kind];
  const firstConflict = conflicts ? Object.keys(conflicts)[0] : undefined;
  const conflict = firstConflict ? conflicts?.[firstConflict] : undefined;
  const conflictQuestion = firstConflict ? byId.get(firstConflict) : undefined;

  return (
    <div ref={rootRef} className={styles.root}>
      {plain ? null : <ContextAnswers rows={contextAnswers} />}
      <FieldAsidePlacementContext.Provider value={plain ? 'below' : 'above'}>
        <Layout ctx={ctx} />
      </FieldAsidePlacementContext.Provider>
      {plain ? <ContextAnswers rows={contextAnswers} plain /> : null}
      {firstConflict && conflict && conflictQuestion ? (
        <AppConflictDialog
          open
          label={conflictQuestion.label}
          theirs={formatAnswer(conflictQuestion, conflict.theirs)}
          mine={formatAnswer(conflictQuestion, conflict.mine)}
          onKeepTheirs={() => onResolveConflict?.(firstConflict, 'theirs')}
          onKeepMine={() => onResolveConflict?.(firstConflict, 'mine')}
        />
      ) : null}
    </div>
  );
}
