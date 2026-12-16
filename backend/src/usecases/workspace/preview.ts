// Builds the routing preview and the workspace pieces from the engines' output. Nothing is decided here.
import type { AiDecisionView, CarriedItem, MisrouteFlagView, RoutingConfirmationView, RoutingDecisionView, RoutingDomainRow, RoutingPreview } from '@intake/shared/api/workspace';
import type { Definition } from '@intake/shared/definitions/types';
import { carriedValues, effectiveAnswers } from '@intake/shared/engine/answers/index';
import type { AiDecisionProvenance, DomainRoutingResult, RoutingDecision } from '@intake/shared/engine/routing/index';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { can } from '@intake/shared/policy/index';
import type { MisrouteFlagRecord } from '@intake/shared/ports/flags';
import type { AuthContext } from '@intake/shared/ports/models';
import { confirmationState, currentRouting, routingQuestionIds, shownCriterion, type ConfirmationState } from './routingState.ts';

const decisionView = (def: Pick<Definition, 'routing'>, d: RoutingDecision): RoutingDecisionView => ({
  routed: d.routed,
  reason: d.reason,
  ...(d.by !== undefined ? { by: d.by } : {}),
  ...(d.at !== undefined ? { at: d.at } : {}),
  ...(d.source === 'ai' ? { source: 'ai' as const } : {}),
  // Staff read the short form; the long text is for the model and stays out of every view.
  ...(d.ai !== undefined ? { ai: aiView(def, d.ai) } : {}),
});

function aiView(def: Pick<Definition, 'routing'>, ai: AiDecisionProvenance): AiDecisionView {
  const { criterionText: _long, criterionShort: _short, ...rest } = ai;
  void _long;
  void _short;
  return { ...rest, criterionShort: shownCriterion(def, ai) };
}

function rowOf(def: Pick<Definition, 'routing'>, r: DomainRoutingResult): RoutingDomainRow {
  return {
    domain: r.domain,
    label: r.domainLabel,
    mode: r.mode,
    pass: r.pass,
    computed: r.computed,
    computedReason: r.reason,
    routed: r.final,
    reason: r.finalReason,
    missingFacts: r.missingFacts,
    factLabels: r.factLabels,
    ...(r.notice !== undefined ? { notice: r.notice } : {}),
    ...(r.manualDecision ? { manualDecision: decisionView(def, r.manualDecision) } : {}),
    ...(r.override ? { override: decisionView(def, r.override) } : {}),
  };
}

/** Carried-forward proposals and confirmations on the request, with the labels and the view each belongs to. */
export function carriedItems(def: Definition, ws: Pick<WorkflowSubmission, 'answers' | 'answerMeta'>): CarriedItem[] {
  const label = (id: string): string => def.questions.find((q) => q.id === id)?.label ?? id;
  const effective = effectiveAnswers(def, ws.answers);
  return carriedValues(def, ws.answers, ws.answerMeta ?? {}).map((c): CarriedItem => {
    const meta = ws.answerMeta?.[c.targetId];
    const source = effective[c.sourceId];
    const confirmed = c.status !== 'suggested' && meta?.source === 'carriedConfirmed';
    return {
      targetId: c.targetId,
      targetLabel: label(c.targetId),
      viewId: def.views.find((v) => v.questionIds.includes(c.targetId))?.id ?? '',
      sourceId: c.sourceId,
      sourceLabel: label(c.sourceId),
      ...(source !== undefined ? { sourceValue: source } : {}),
      status: c.status,
      ...(c.suggested !== undefined ? { suggested: c.suggested } : {}),
      note: c.note,
      ...(confirmed ? { confirmed: { by: meta?.confirmedBy ?? '', at: meta?.confirmedAt ?? '', ...(meta?.carriedFrom !== undefined ? { carriedFrom: meta.carriedFrom } : {}) } } : {}),
    };
  });
}

export function buildRoutingPreview(def: Definition, ws: WorkflowSubmission, actor: AuthContext): RoutingPreview {
  const routing = currentRouting(def, ws);
  const label = (id: string): string => def.domains.find((d) => d.id === id)?.label ?? id;
  const needsNoConfirmation = def.workflow.routingConfirmation === 'none';
  const state: ConfirmationState = needsNoConfirmation ? { state: 'confirmed', reasons: [] } : confirmationState(def, ws);
  const confirmation: RoutingConfirmationView = { state: state.state, ...(state.by !== undefined ? { by: state.by } : {}), ...(state.at !== undefined ? { at: state.at } : {}), reasons: state.reasons };
  const routingIds = new Set(routingQuestionIds(def));
  // A placeholder reason: here only the role and the stage matter, the real reason comes with the change.
  const may = can('routingOverride', actor, { def, submission: ws, reason: 'placeholder' });
  const mayAdd = can('routingAdd', actor, { def, submission: ws, reason: 'placeholder' });
  return {
    version: ws.version,
    stage: ws.stage,
    rows: routing.results.map((r) => rowOf(def, r)),
    routedDomains: routing.routedDomains,
    pending: routing.pendingDomains.map((domain) => ({ domain, label: label(domain) })),
    determined: routing.routingDetermined,
    facts: routing.facts,
    confirmation,
    ...(needsNoConfirmation ? { confirmationNeeded: false as const } : {}),
    carriedFacts: carriedItems(def, ws).filter((c) => routingIds.has(c.targetId)),
    canChange: may.allowed,
    canAdd: mayAdd.allowed,
    ...(may.allowed
      ? {}
      : {
          changeBlockedReason: mayAdd.allowed
            ? 'While the IT domains review it you can add an IT domain, but not take one off. A reviewer who thinks a domain does not belong flags it, and you decide.'
            : (may.reasons[0] ?? "You can't change routing now."),
        }),
  };
}

export function flagView(def: Pick<Definition, 'domains'>, f: MisrouteFlagRecord): MisrouteFlagView {
  return {
    id: f.id,
    domain: f.domain,
    domainLabel: def.domains.find((d) => d.id === f.domain)?.label ?? f.domain,
    reason: f.reason,
    by: f.by,
    at: f.at,
    status: f.status,
    ...(f.resolution ? { resolution: f.resolution } : {}),
  };
}
