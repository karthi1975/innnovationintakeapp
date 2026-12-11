// The door overview as a person reads it: each requirement's standing and what they may do with it.
import type { DoorActionState, DoorActionName, DoorRequirementView, DoorsOverview, SnapshotSummary } from '@intake/shared/api/doors';
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import type { DocumentSnapshot } from '@intake/shared/engine/doors/index';
import { can, projectForSubmitter, type PolicyAction, type PolicyContext } from '@intake/shared/policy/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { audienceFor } from '../submissions/access.ts';
import { requirementQuestionIds, requirementViewIds } from './committed.ts';
import type { DoorScope } from './scope.ts';
import { policyRequirementFor, statusOf } from './scope.ts';

export function snapshotSummary(s: DocumentSnapshot): SnapshotSummary {
  return {
    requirementId: s.requirementId,
    seq: s.seq,
    issuedBy: s.issuedBy.name,
    issuedAt: s.issuedAt,
    definitionVersion: s.definitionVersion,
    sourceHash: s.sourceHash,
    missingSectionIds: s.model.missingSectionIds,
  };
}

const verdict = (d: ReturnType<typeof can>): DoorActionState => (d.allowed ? { allowed: true, reasons: [] } : { allowed: false, reasons: d.reasons });

function actionsOf(scope: DoorScope, actor: AuthContext, r: DoorRequirement): DoorRequirementView['actions'] {
  const { def, ws } = scope;
  const requirement = policyRequirementFor(scope, r);
  const base: PolicyContext = { def, submission: ws, requirement };
  const ask = (action: PolicyAction, extra: Partial<PolicyContext> = {}): DoorActionState => verdict(can(action, actor, { ...base, ...extra }));
  const out: Partial<Record<DoorActionName, DoorActionState>> = {};
  const waived = statusOf(scope, r).state === 'waived';
  if (requirementViewIds(r).length > 0) out.saveAnswers = ask('saveDoorAnswers');
  if (r.kind === 'externalForm') out.updateExternalForm = ask('updateExternalForm');
  if (r.kind === 'producedDocument') out.issue = ask('issueDocument');
  if (r.kind === 'requiredDocument') out.recordElsewhere = ask('recordElsewhere');
  // A reason is part of the waive action; the check here is about who and whether, so a placeholder stands in for it.
  const waive = ask('waiveRequirement', { reason: 'placeholder' });
  out.waive = waived ? { allowed: false, reasons: ['This requirement is already waived.'] } : waive;
  out.unwaive = waived ? waive : { allowed: false, reasons: waive.allowed ? ['This requirement is not waived.'] : waive.reasons };
  return out;
}

export function requirementView(scope: DoorScope, actor: AuthContext, r: DoorRequirement): DoorRequirementView {
  const st = statusOf(scope, r);
  const prog = scope.state.progress.find((p) => p.requirementId === r.id);
  const latest = scope.state.snapshots.find((s) => s.requirementId === r.id);
  const viewId = r.kind === 'questions' ? r.viewId : undefined;
  const resultViewId = r.kind === 'requiredDocument' ? r.resultViewId : undefined;
  return {
    requirementId: r.id,
    domain: r.domain,
    kind: r.kind,
    label: r.label,
    purpose: r.purpose,
    state: st.state,
    reason: st.reason,
    applicable: st.applicable,
    complete: st.complete,
    satisfied: st.satisfied,
    version: prog?.version ?? 0,
    ...(viewId !== undefined ? { viewId } : {}),
    ...(resultViewId !== undefined ? { resultViewId } : {}),
    ...(prog?.waiver ? { waiver: { reason: prog.waiver.reason, by: prog.waiver.by.name, at: prog.waiver.at } } : {}),
    ...(prog?.recordedElsewhere ? { recordedElsewhere: { location: prog.recordedElsewhere.location, reason: prog.recordedElsewhere.reason, by: prog.recordedElsewhere.by.name, at: prog.recordedElsewhere.at } } : {}),
    ...(prog?.externalForm
      ? {
          externalForm: {
            statusId: prog.externalForm.statusId,
            ...(prog.externalForm.reference !== undefined ? { reference: prog.externalForm.reference } : {}),
            ...(prog.externalForm.link !== undefined ? { link: prog.externalForm.link } : {}),
            ...(prog.externalForm.notes !== undefined ? { notes: prog.externalForm.notes } : {}),
            by: prog.externalForm.by.name,
            at: prog.externalForm.at,
          },
        }
      : {}),
    ...(latest ? { latestSnapshot: snapshotSummary(latest) } : {}),
    actions: actionsOf(scope, actor, r),
  };
}

const inUse = (scope: DoorScope, r: DoorRequirement): boolean => statusOf(scope, r).state !== 'inactive';

/** GET /doors: what the caller may read. The caller has already passed `can('readDoors')`. */
export function buildOverview(scope: DoorScope, actor: AuthContext): DoorsOverview {
  const { def, ws, state } = scope;
  const reqs = (def.doorRequirements ?? []).filter((r) => inUse(scope, r));
  const audience = audienceFor(actor, ws);
  if (audience === 'staff') {
    return {
      submissionId: ws.id,
      audience,
      requirements: reqs.map((r) => requirementView(scope, actor, r)),
      answers: state.answers.answers,
      answerRevs: state.answers.answerRevs,
      answersVersion: state.answers.version,
    };
  }
  // The owner: the requirements they are asked to do (with their working answers), plus what `submitterSees` allows.
  const mine = reqs.filter((r) => (r.settings.responsible ?? []).includes('submitter') && statusOf(scope, r).applicable);
  const ids = new Set<QuestionId>(mine.flatMap((r) => requirementQuestionIds(def, r)));
  const answers: Record<QuestionId, AnswerValue> = {};
  const answerRevs: Record<QuestionId, number> = {};
  for (const id of ids) {
    const v = state.answers.answers[id];
    if (v !== undefined) answers[id] = v;
    const rev = state.answers.answerRevs[id];
    if (rev !== undefined) answerRevs[id] = rev;
  }
  const projected = projectForSubmitter(def, actor, { submission: ws, history: [], attachments: [], doors: scope.input, doorOptions: scope.options });
  return {
    submissionId: ws.id,
    audience,
    requirements: mine.map((r) => requirementView(scope, actor, r)),
    answers,
    answerRevs,
    answersVersion: state.answers.version,
    submitterItems: projected.ok ? (projected.view.doors ?? []) : [],
  };
}
