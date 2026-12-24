// Door engine (ARCH-door-requirements §4, ADR-D10, ADR-D12): which requirements apply to a request, what state each is
// in, what blocks a sign-off or a transition, and the per-door sign-off hash. Pure and total: no I/O, no clock, no throws.
import type { AnswerValue, DomainId } from '../../definitions/types.ts';
import type { DoorRequirement } from '../../definitions/doors.ts';
import { effectiveAnswers } from '../answers/effective.ts';
import { viewComplete } from '../answers/complete.ts';
import { sha256Hex } from '../answers/hash.ts';
import { canonical, isAnswered } from '../answers/value.ts';
import { evaluate, type Truth } from '../condition/evaluate.ts';
import { currentAnswersHash, domainLabel, routingOf } from '../workflow/state.ts';
import type { WorkflowSubmission } from '../workflow/types.ts';
import { documentSourceHash } from './document.ts';
import type { DocumentExtras, DocumentSnapshot, DoorsEngineDef, DoorsInput, GatingTarget, RequirementState, RequirementStatus, StateOptions } from './types.ts';

type Merged = Record<string, AnswerValue>;

/** Stored request answers merged with door answers (a request answer wins on a clash, which lint forbids). Hidden ones dropped. */
export function mergedEffective(def: DoorsEngineDef, sub: Pick<WorkflowSubmission, 'answers'>, doors: Pick<DoorsInput, 'doorAnswers'>): Merged {
  return effectiveAnswers(def, { ...doors.doorAnswers.answers, ...sub.answers });
}

export type Applicability = 'inactive' | 'notApplicable' | 'applies' | 'mayApply';

interface Ctx {
  def: DoorsEngineDef;
  sub: WorkflowSubmission;
  doors: DoorsInput;
  merged: Merged;
  stored: Record<string, AnswerValue>;
  facts: Record<string, number>;
  finalByDomain: Map<DomainId, boolean | null>;
}

function makeCtx(def: DoorsEngineDef, sub: WorkflowSubmission, doors: DoorsInput): Ctx {
  const routing = routingOf(def, sub);
  return {
    def,
    sub,
    doors,
    merged: mergedEffective(def, sub, doors),
    stored: { ...doors.doorAnswers.answers, ...sub.answers } as Record<string, AnswerValue>,
    facts: routing.facts,
    finalByDomain: new Map(routing.results.map((r) => [r.domain, r.final] as const)),
  };
}

const requirementsOf = (def: DoorsEngineDef): DoorRequirement[] => def.doorRequirements ?? [];

function applicabilityIn(c: Ctx, r: DoorRequirement): Applicability {
  if (r.status !== 'active') return 'inactive';
  // Before routing is determined, or when the door is not routed, nothing applies.
  if (c.finalByDomain.get(r.domain) !== true) return 'notApplicable';
  const when = r.settings.appliesWhen;
  // An undecided setting is never given a default by code; the linter refuses it on an active requirement. Fail safe: it applies.
  if (when === null || when === 'always') return 'applies';
  const t: Truth = evaluate(when, { answers: c.merged, facts: c.facts });
  return t === true ? 'applies' : t === false ? 'notApplicable' : 'mayApply';
}

/** Three-valued: a condition that evaluates to unknown gives `mayApply`, which counts as applicable for gating. */
export function applicability(def: DoorsEngineDef, sub: WorkflowSubmission, doors: DoorsInput, requirement: DoorRequirement): Applicability {
  return applicabilityIn(makeCtx(def, sub, doors), requirement);
}

const countsAsFile = (status: string): boolean => status === 'clean' || status === 'notScanned';
const latestSnapshot = (snaps: readonly DocumentSnapshot[], id: string): DocumentSnapshot | undefined =>
  snaps.filter((s) => s.requirementId === id).reduce<DocumentSnapshot | undefined>((best, s) => (best === undefined || s.seq > best.seq ? s : best), undefined);

function viewIsComplete(c: Ctx, viewId: string): boolean {
  if (!c.def.views.some((v) => v.id === viewId)) return false;
  return viewComplete(c.def, viewId, c.stored).complete;
}
function viewStarted(c: Ctx, viewId: string): boolean {
  const v = c.def.views.find((x) => x.id === viewId);
  return v !== undefined && v.questionIds.some((id) => isAnswered(c.merged[id]));
}

function defaultExtras(sub: WorkflowSubmission): DocumentExtras {
  const cs = sub.committeeSummary;
  return {
    title: sub.title,
    ...(sub.reference !== undefined ? { reference: sub.reference } : {}),
    ...(cs !== undefined && cs.confirmedBy !== undefined && cs.text.trim() !== '' ? { committeeSummary: cs.text } : {}),
  };
}

interface Progressed {
  complete: boolean;
  /** Not complete, and something has been done. */
  started: boolean;
  /** Something was saved, whether or not it is complete. */
  touched: boolean;
  outOfDate: boolean;
}

function progressOf(c: Ctx, r: DoorRequirement, opts: StateOptions): Progressed {
  const prog = c.doors.progress.find((p) => p.requirementId === r.id);
  switch (r.kind) {
    case 'questions': {
      const complete = viewIsComplete(c, r.viewId);
      return { complete, started: !complete && viewStarted(c, r.viewId), touched: viewStarted(c, r.viewId), outOfDate: false };
    }
    case 'producedDocument': {
      const snap = latestSnapshot(c.doors.snapshots, r.id);
      if (!snap) return { complete: false, started: false, touched: false, outOfDate: false };
      const committed = opts.committed ?? c.stored;
      const current = documentSourceHash(c.def, committed, opts.extras ?? defaultExtras(c.sub), r.template);
      const same = snap.sourceHash === current;
      return { complete: same, started: !same, touched: true, outOfDate: !same };
    }
    case 'requiredDocument': {
      const tagged = c.doors.taggedAttachments.filter((a) => a.documentKindId === r.documentKindId);
      const files = tagged.filter((a) => countsAsFile(a.status)).length;
      const enough = files >= Math.max(1, r.minFiles) || prog?.recordedElsewhere !== undefined;
      const resultOk = r.resultViewId === undefined || viewIsComplete(c, r.resultViewId);
      const complete = enough && resultOk;
      const started = tagged.length > 0 || prog?.recordedElsewhere !== undefined || (r.resultViewId !== undefined && viewStarted(c, r.resultViewId));
      return { complete, started: !complete && started, touched: started, outOfDate: false };
    }
    case 'externalForm': {
      const ef = prog?.externalForm;
      if (!ef) return { complete: false, started: false, touched: false, outOfDate: false };
      const complete = r.completeStatusIds.includes(ef.statusId);
      return { complete, started: !complete && ef.statusId !== r.statusOptions[0]?.id, touched: true, outOfDate: false };
    }
  }
}

function statusIn(c: Ctx, r: DoorRequirement, opts: StateOptions): RequirementStatus {
  const base = { requirementId: r.id, domain: r.domain };
  const a = applicabilityIn(c, r);
  if (a === 'inactive') return { ...base, state: 'inactive', applicable: false, complete: false, satisfied: false, reason: 'Not in use.', touched: false };
  if (a === 'notApplicable') return { ...base, state: 'notApplicable', applicable: false, complete: false, satisfied: false, reason: 'Not needed for this request.', touched: false };
  const p = progressOf(c, r, opts);
  const prog = c.doors.progress.find((x) => x.requirementId === r.id);
  const mk = (state: RequirementState, reason: string): RequirementStatus => ({
    ...base,
    state,
    applicable: true,
    complete: p.complete,
    satisfied: p.complete || prog?.waiver !== undefined,
    reason,
    touched: p.touched,
  });
  if (prog?.waiver !== undefined) return mk('waived', `Waived: ${prog.waiver.reason}`);
  if (a === 'mayApply') {
    const cond = r.settings.appliesWhen;
    const name = cond !== null && cond !== 'always' ? (cond.label ?? 'a condition') : 'a condition';
    return mk('mayApply', `May be needed: ${name} not answered yet`);
  }
  if (p.complete) return mk('complete', '');
  const open = r.settings.openIn;
  if (open === null || !open.includes(c.sub.stage)) {
    const first = open?.[0];
    const label = first === undefined ? undefined : (c.def.workflow.stages.find((s) => s.id === first)?.label ?? first);
    return mk('notOpenYet', label === undefined ? 'Not open at any stage yet' : `Opens at ${label}`);
  }
  if (p.outOfDate) {
    const snap = latestSnapshot(c.doors.snapshots, r.id);
    return mk('outOfDate', `Answers changed since version ${snap?.seq ?? 0} was issued`);
  }
  return p.started ? mk('inProgress', '') : mk('notStarted', '');
}

/** The standing of every requirement in the definition for this request. One entry per requirement, in definition order. */
export function requirementStates(def: DoorsEngineDef, sub: WorkflowSubmission, doors: DoorsInput, opts: StateOptions = {}): RequirementStatus[] {
  const c = makeCtx(def, sub, doors);
  return requirementsOf(def).map((r) => statusIn(c, r, opts));
}

// ── gating ──

/** What is still to do, in words: "HECVAT attached", "IRQ completed". */
function needPhrase(r: DoorRequirement, st: RequirementStatus): string {
  switch (r.kind) {
    case 'questions':
      return `${r.label} answered`;
    case 'producedDocument':
      return st.state === 'outOfDate' ? `${r.label} issued again` : `${r.label} issued`;
    case 'requiredDocument':
      return r.resultViewId === undefined ? `${r.label} attached` : `${r.label} attached and its result recorded`;
    case 'externalForm':
      return `${r.label} completed`;
  }
}

/**
 * Reasons something is blocked by door requirements, in plain words; [] when nothing blocks. One sentence per
 * target, e.g. "Security sign-off needs: HECVAT attached; IRQ completed". Only applicable (or may-apply) requirements
 * whose `blocks` name the target count, and a waiver or completion clears them.
 */
export function gatingReasons(def: DoorsEngineDef, sub: WorkflowSubmission, doors: DoorsInput, target: GatingTarget, opts: StateOptions = {}): string[] {
  const unmet = unmetOf(def, sub, doors, target, opts);
  if (unmet.length === 0) return [];
  const who = 'signOff' in target ? `${domainLabel(def, target.signOff)} sign-off` : (def.workflow.transitions.find((t) => t.id === target.transitionId)?.label ?? target.transitionId);
  return [`${who} needs: ${unmet.map((u) => u.phrase).join('; ')}`];
}

/**
 * The ids of the requirements `gatingReasons` names for this target, in the same order; [] when nothing blocks. Both read
 * the same walk, so the list can never name a requirement the sentence leaves out.
 */
export function unmetRequirementIds(def: DoorsEngineDef, sub: WorkflowSubmission, doors: DoorsInput, target: GatingTarget, opts: StateOptions = {}): string[] {
  return unmetOf(def, sub, doors, target, opts).map((u) => u.id);
}

function unmetOf(def: DoorsEngineDef, sub: WorkflowSubmission, doors: DoorsInput, target: GatingTarget, opts: StateOptions): { id: string; phrase: string }[] {
  const c = makeCtx(def, sub, doors);
  const need: { id: string; phrase: string }[] = [];
  for (const r of requirementsOf(def)) {
    const blocks = r.settings.blocks;
    if (blocks === null) continue;
    const hit = 'signOff' in target ? blocks.signOff && r.domain === target.signOff : blocks.transitionIds.includes(target.transitionId);
    if (!hit) continue;
    const st = statusIn(c, r, opts);
    if (st.applicable && !st.satisfied) need.push({ id: r.id, phrase: needPhrase(r, st) });
  }
  return need;
}

// ── sign-off hash ──

/**
 * Hash a door's sign-off is made against (ADR-D12). With no applicable requirement in the door it is exactly
 * `currentAnswersHash`, so no existing sign-off goes stale. Otherwise it also covers the effective answers of that
 * door's applicable requirement views, the ids of its tagged files that count (clean, or not scanned on a local
 * run), and the applicable requirement ids. Another door's requirements never enter it.
 */
export function doorSignOffHash(def: DoorsEngineDef, sub: WorkflowSubmission, doors: DoorsInput, domain: DomainId): string {
  const base = currentAnswersHash(def, sub);
  const c = makeCtx(def, sub, doors);
  const mine = requirementsOf(def)
    .filter((r) => r.domain === domain)
    .filter((r) => {
      const a = applicabilityIn(c, r);
      return a === 'applies' || a === 'mayApply';
    });
  if (mine.length === 0) return base;
  const questionIds = new Set<string>();
  const files = new Set<string>();
  for (const r of mine) {
    const viewId = r.kind === 'questions' ? r.viewId : r.kind === 'requiredDocument' ? r.resultViewId : undefined;
    const view = viewId === undefined ? undefined : def.views.find((v) => v.id === viewId);
    for (const id of view?.questionIds ?? []) questionIds.add(id);
    if (r.kind === 'requiredDocument') {
      for (const a of doors.taggedAttachments) if (a.documentKindId === r.documentKindId && countsAsFile(a.status)) files.add(a.id);
    }
  }
  const answers: Record<string, AnswerValue> = {};
  for (const id of [...questionIds].sort()) {
    const v = c.merged[id];
    if (v !== undefined) answers[id] = v;
  }
  return sha256Hex(canonical({ base, requirements: mine.map((r) => r.id).sort(), answers, files: [...files].sort() }));
}
