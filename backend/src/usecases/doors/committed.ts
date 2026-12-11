// What a produced document and the "out of date" check read: committed values only (ARCH-door-requirements section 4.2).
// The owner's answers count as they are; staff typing counts once it is published (D-41), and so does a door answer
// typed by staff. A door question answered only by the owner is read directly, like the owner's own request answers.
import type { AnswerValue, Definition, QuestionId } from '@intake/shared/definitions/types';
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import { formatAnswerText, type DocumentExtras, type DoorAnswersState } from '@intake/shared/engine/doors/index';
import { GOVERNANCE_BODY_QUESTION_ID, GOVERNANCE_CONDITIONS_QUESTION_ID, GOVERNANCE_DECISION_QUESTION_ID } from '@intake/shared/api/review';
import { routingOf } from '@intake/shared/engine/workflow/state';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { HistoryEvent } from '@intake/shared/ports/models';

/** The views whose door questions a requirement asks: its own view, and the result view of a required document. */
export function requirementViewIds(r: DoorRequirement): string[] {
  if (r.kind === 'questions') return [r.viewId];
  if (r.kind === 'requiredDocument' && r.resultViewId !== undefined) return [r.resultViewId];
  return [];
}

/** The door-scoped questions a requirement asks. */
export function requirementQuestionIds(def: Pick<Definition, 'views' | 'questions'>, r: DoorRequirement): QuestionId[] {
  const door = new Set(def.questions.filter((q) => q.scope === 'door').map((q) => q.id));
  return requirementViewIds(r).flatMap((vid) => def.views.find((v) => v.id === vid)?.questionIds ?? []).filter((id) => door.has(id));
}

export function committedAnswers(def: Definition, ws: WorkflowSubmission, door: Pick<DoorAnswersState, 'answers' | 'visibleAnswers'>): Record<QuestionId, AnswerValue> {
  const stages = def.workflow.stages;
  const submitterViews = new Set(stages.flatMap((s) => s.editable.filter((e) => e.roles.includes('submitter')).map((e) => e.viewId)));
  const submitterQuestions = new Set(def.views.filter((v) => submitterViews.has(v.id)).flatMap((v) => v.questionIds));
  const out: Record<QuestionId, AnswerValue> = {};
  const reqs = def.doorRequirements ?? [];
  for (const q of def.questions) {
    let v: AnswerValue | undefined;
    if (q.scope === 'door') {
      const asking = reqs.filter((r) => requirementQuestionIds(def, r).includes(q.id));
      const ownerOnly = asking.length > 0 && asking.every((r) => r.settings.responsible?.length === 1 && r.settings.responsible[0] === 'submitter');
      v = ownerOnly ? door.answers[q.id] : door.visibleAnswers[q.id]?.value;
    } else {
      v = submitterQuestions.has(q.id) ? ws.answers[q.id] : ws.visibleAnswers[q.id]?.value;
    }
    if (v !== undefined && v !== null) out[q.id] = v;
  }
  return out;
}

export interface ExtrasInput {
  def: Definition;
  ws: WorkflowSubmission;
  committed: Record<QuestionId, AnswerValue>;
  typeLabel: string | undefined;
  /** Oldest first. Only needed when a template reads the submission date or the decision. */
  history: readonly HistoryEvent[];
}

const day = (iso: string): string => iso.slice(0, 10);

export function documentExtras(input: ExtrasInput): DocumentExtras {
  const { def, ws, committed, typeLabel, history } = input;
  const text = (id: string): string | undefined => {
    const q = def.questions.find((x) => x.id === id);
    const v = committed[id];
    if (!q || v === undefined) return undefined;
    const t = formatAnswerText(q, v);
    return t === '' ? undefined : t;
  };
  const submitted = history.find((e) => e.action === 'submit');
  const decided = history.find((e) => e.action === 'recordDecision');
  const decision = text(GOVERNANCE_DECISION_QUESTION_ID);
  const body = text(GOVERNANCE_BODY_QUESTION_ID);
  const conditions = text(GOVERNANCE_CONDITIONS_QUESTION_ID);
  const cs = ws.committeeSummary;
  const routed = routingOf(def, ws).routedDomains.map((d) => def.domains.find((x) => x.id === d)?.label ?? d);
  return {
    title: ws.title,
    ...(ws.reference !== undefined ? { reference: ws.reference } : {}),
    ...(typeLabel !== undefined ? { typeLabel } : {}),
    ...(submitted ? { submittedAt: day(submitted.at) } : {}),
    ...(cs !== undefined && cs.confirmedBy !== undefined && cs.text.trim() !== '' ? { committeeSummary: cs.text } : {}),
    ...(decision !== undefined ? { governance: { ...(body !== undefined ? { body } : {}), decision, ...(conditions !== undefined ? { conditions } : {}), ...(decided ? { date: day(decided.at) } : {}) } } : {}),
    attachmentNames: [],
    routedDomains: routed,
  };
}
