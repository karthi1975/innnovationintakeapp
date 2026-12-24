// Transition requirements. Each returns plain-language reasons; an empty list means met.
import type { Requirement } from '../../definitions/types.ts';
import { viewComplete } from '../answers/complete.ts';
import { isAnswered } from '../answers/value.ts';
import { evaluate } from '../condition/evaluate.ts';
import { allRoutedSignedOff } from './signoff.ts';
import { domainLabel, effectiveOf, routingOf } from './state.ts';
import type { DoorsInput } from '../doors/types.ts';
import type { WorkflowEngineDef, WorkflowSubmission } from './types.ts';

export function unmetReasons(def: WorkflowEngineDef, sub: WorkflowSubmission, req: Requirement, doors?: DoorsInput): string[] {
  if ('viewComplete' in req) {
    if (!def.views.some((v) => v.id === req.viewComplete)) return [`The form "${req.viewComplete}" is missing from this definition.`];
    return viewComplete(def, req.viewComplete, sub.answers).missing.map((m) => m.message);
  }
  if ('routingDetermined' in req) {
    const routing = routingOf(def, sub);
    if (routing.routingDetermined) return [];
    const names = routing.pendingDomains.map((d) => domainLabel(def, d));
    // Once the IT domains are reviewing, a business analyst can no longer change routing; an administrator can.
    const late = def.workflow.stages.find((x) => x.id === sub.stage)?.signOffOpen === true ? ' An administrator can record the routing decision for it.' : '';
    return [`Routing is not settled yet. Still waiting on: ${names.join(', ')}.${late}`];
  }
  if ('minRoutedDomains' in req) {
    const n = routingOf(def, sub).routedDomains.length;
    return n >= req.minRoutedDomains ? [] : [`Route at least ${req.minRoutedDomains} ${req.minRoutedDomains === 1 ? 'domain' : 'domains'} before sending the request for review (now ${n}).`];
  }
  if ('allRoutedSignedOff' in req) return allRoutedSignedOff(def, sub, doors).reasons;
  if ('noOpenMisrouteFlags' in req) {
    return sub.misrouteFlags
      .filter((f) => f.status === 'open')
      .map((f) => `${domainLabel(def, f.domain)} flagged this request as misrouted and the flag is still open. Resolve it first.`);
  }
  if ('followUpsAnswered' in req) {
    return sub.followUps
      .filter((f) => f.status === 'sent' || f.status === 'answered')
      .filter((f) => !isAnswered(sub.answers[f.id]))
      .map((f) => `Answer the follow-up question "${f.label}", or say you can't answer it.`);
  }
  const facts = routingOf(def, sub).facts;
  return evaluate(req.condition, { answers: effectiveOf(def, sub), facts }) === true ? [] : [req.condition.label ?? 'A condition for this step is not met.'];
}
