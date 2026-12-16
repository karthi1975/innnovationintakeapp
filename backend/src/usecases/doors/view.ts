// The door overview as a person reads it: each requirement's standing and what they may do with it.
import type { DoorActionState, DoorActionName, DoorRequirementView, DoorsOverview, DraftContextView, SnapshotSummary } from '@intake/shared/api/doors';
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import type { DocumentSnapshot } from '@intake/shared/engine/doors/index';
import { can, projectForSubmitter, submitterSeesOf, submitterStateReason, type PolicyAction, type PolicyContext } from '@intake/shared/policy/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { draftConfigOf, draftRequirementOf } from '../ai/doorDraftScope.ts';
import { audienceFor } from '../submissions/access.ts';
import { requirementQuestionIds, requirementViewIds } from './committed.ts';
import type { DoorScope } from './scope.ts';
import { policyRequirementFor, statusOf } from './scope.ts';
import { OWNER_CANNOT_READ, ownerAnswerView, ownerCannotRead, sharedQuestionIds } from './shared.ts';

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
  if (requirementViewIds(r).length > 0) {
    // Whether the door has the help set up decides if it is offered at all; who may ask and whether the requirement is workable decide if it is enabled.
    const may = ask('aiDoorDraft');
    const config = draftConfigOf(def, r);
    const setUp = config !== undefined && draftRequirementOf(def, config)?.id === r.id;
    // Not set up: the action is left out, so no screen shows a dead control (the route still refuses a request, NOT_CONFIGURED).
    if (setUp) out.aiDraft = may;
  }
  if (r.kind === 'externalForm') out.updateExternalForm = ask('updateExternalForm');
  if (r.kind === 'producedDocument') out.issue = ask('issueDocument');
  if (r.kind === 'requiredDocument') out.recordElsewhere = ask('recordElsewhere');
  // A reason is part of the waive action; the check here is about who and whether, so a placeholder stands in for it.
  const waive = ask('waiveRequirement', { reason: 'placeholder' });
  out.waive = waived ? { allowed: false, reasons: ['This requirement is already waived.'] } : waive;
  out.unwaive = waived ? waive : { allowed: false, reasons: waive.allowed ? ['This requirement is not waived.'] : waive.reasons };
  return out;
}

/** One requirement as the caller may read it: staff read all of it, the owner what `ownerRequirementView` leaves. */
export function requirementView(scope: DoorScope, actor: AuthContext, r: DoorRequirement): DoorRequirementView {
  return audienceFor(actor, scope.ws) === 'submitter' ? ownerRequirementView(scope, actor, r) : staffRequirementView(scope, actor, r);
}

function staffRequirementView(scope: DoorScope, actor: AuthContext, r: DoorRequirement): DoorRequirementView {
  const st = statusOf(scope, r);
  const prog = scope.state.progress.find((p) => p.requirementId === r.id);
  const latest = scope.state.snapshots.find((s) => s.requirementId === r.id);
  const shared = sharedQuestionIds(scope.def);
  const sharedIds = requirementQuestionIds(scope.def, r).filter((q) => shared.has(q));
  const viewId = r.kind === 'questions' ? r.viewId : undefined;
  const resultViewId = r.kind === 'requiredDocument' ? r.resultViewId : undefined;
  return {
    requirementId: r.id,
    domain: r.domain,
    kind: r.kind,
    label: r.label,
    purpose: r.purpose,
    ...(r.sampleSetup === true ? { sampleSetup: true as const } : {}),
    ...(r.sampleSetup === true && (r.openQuestions ?? []).length > 0 ? { openQuestions: [...(r.openQuestions ?? [])] } : {}),
    state: st.state,
    reason: st.reason,
    applicable: st.applicable,
    complete: st.complete,
    satisfied: st.satisfied,
    version: prog?.version ?? 0,
    ...(sharedIds.length > 0 ? { sharedQuestionIds: sharedIds } : {}),
    ...(r.kind === 'questions' && submitterSeesOf(r) !== 'statusAndContent' ? { answersFinalOnSave: true as const } : {}),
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

/**
 * What the owner reads of a requirement they are responsible for: its state in words and what they may do. Never a
 * waiver, a record kept elsewhere, an outside form's notes, a snapshot or a staff name; what `statusAndContent` adds is
 * in `submitterItems`, built by the shared projection, which is the one place that decides it.
 */
function ownerRequirementView(scope: DoorScope, actor: AuthContext, r: DoorRequirement): DoorRequirementView {
  const { waiver: _w, recordedElsewhere: _e, externalForm: _f, latestSnapshot: _s, answersFinalOnSave: _a, ...rest } = staffRequirementView(scope, actor, r);
  void [_w, _e, _f, _s, _a];
  // A shared requirement the owner may not read (lint refuses it; this is the fail-safe): they cannot answer it either.
  if (ownerCannotRead(scope.def, r)) for (const name of ['saveAnswers', 'aiDraft'] as const) if (rest.actions[name] !== undefined) rest.actions[name] = { allowed: false, reasons: [OWNER_CANNOT_READ] };
  const sees = submitterSeesOf(r);
  const reason = submitterStateReason(rest.state, rest.reason, sees);
  // The same words appear as the reason an action is refused ("Waived: ..."), so they are said the same way there.
  const actions = Object.fromEntries(
    Object.entries(rest.actions).map(([name, a]) => [name, { ...a, reasons: a.reasons.map((x) => (x === rest.reason ? reason : x)) }]),
  ) as DoorRequirementView['actions'];
  // What the owner typed themselves is theirs to read back. An entry staff wrote is read only under `statusAndContent`,
  // without who wrote it, and an outside form's notes are never part of it.
  const prog = scope.state.progress.find((p) => p.requirementId === r.id);
  const form = prog?.externalForm;
  const kept = prog?.recordedElsewhere;
  const own = (by: { oid: string }): boolean => by.oid === actor.oid;
  const formView: DoorRequirementView['externalForm'] | undefined =
    form === undefined ? undefined : own(form.by)
      ? { statusId: form.statusId, ...(form.reference !== undefined ? { reference: form.reference } : {}), ...(form.link !== undefined ? { link: form.link } : {}), ...(form.notes !== undefined ? { notes: form.notes } : {}), by: form.by.name, at: form.at }
      : sees === 'statusAndContent'
        ? { statusId: form.statusId, ...(form.reference !== undefined ? { reference: form.reference } : {}), ...(form.link !== undefined ? { link: form.link } : {}), at: form.at }
        : undefined;
  const keptView: DoorRequirementView['recordedElsewhere'] | undefined =
    kept === undefined ? undefined : own(kept.by) ? { location: kept.location, reason: kept.reason, by: kept.by.name, at: kept.at } : sees === 'statusAndContent' ? { location: kept.location, reason: kept.reason, at: kept.at } : undefined;
  return { ...rest, reason, actions, ...(formView ? { externalForm: formView } : {}), ...(keptView ? { recordedElsewhere: keptView } : {}) };
}

const inUse = (scope: DoorScope, r: DoorRequirement): boolean => statusOf(scope, r).state !== 'inactive';

/** GET /doors: what the caller may read. The caller has already passed `can('readDoors')`. */
export function buildOverview(scope: DoorScope, actor: AuthContext, contexts: ReadonlyMap<string, DraftContextView> = new Map()): DoorsOverview {
  const { def, ws, state } = scope;
  const reqs = (def.doorRequirements ?? []).filter((r) => inUse(scope, r));
  const audience = audienceFor(actor, ws);
  if (audience === 'staff') {
    return {
      submissionId: ws.id,
      audience,
      requirements: reqs.map((r) => {
        const draftContext = contexts.get(r.id);
        return { ...staffRequirementView(scope, actor, r), ...(draftContext ? { draftContext } : {}) };
      }),
      answers: state.answers.answers,
      answerRevs: state.answers.answerRevs,
      answersVersion: state.answers.version,
    };
  }
  // The owner: the requirements they are asked to do (with their working answers), plus what `submitterSees` allows.
  const mine = reqs.filter((r) => (r.settings.responsible ?? []).includes('submitter') && statusOf(scope, r).applicable);
  const { answers, answerRevs, answersVersion } = ownerAnswerView(scope);
  const projected = projectForSubmitter(def, actor, { submission: ws, history: [], attachments: [], doors: scope.input, doorOptions: scope.options });
  return {
    submissionId: ws.id,
    audience,
    requirements: mine.map((r) => ownerRequirementView(scope, actor, r)),
    answers,
    answerRevs,
    answersVersion,
    submitterItems: projected.ok ? (projected.view.doors ?? []) : [],
  };
}
