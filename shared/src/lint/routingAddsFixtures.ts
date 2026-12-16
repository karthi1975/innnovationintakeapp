// Fixtures for the routing-adds rules (ARCH-ai-routing-adds 3.1). Test data only.
import type { Definition, DomainCriterion } from '../definitions/types.ts';
import type { LintRuleId } from './index.ts';

export interface RoutingAddsCase {
  name: string;
  rule: LintRuleId;
  mutate: (d: Definition) => void;
}

/** On the minimal definition: d1 is a pass-1 computed domain reading q.fact; d2 is manual. */
export const criterion = (over: Partial<DomainCriterion> = {}): DomainCriterion => ({ id: 'c.patient', domains: ['d1'], text: 'Patient data is involved.', short: 'Patient data is involved.', questionIds: ['q.fact'], ...over });

/** A valid routing-adds task for the minimal definition. */
export const addsTask = (d: Definition) => ({
  kind: 'routingAdds' as const,
  roles: [],
  stages: ['review'],
  sourceViewIds: [],
  runAfter: [d.workflow.transitions[0]!.id],
  maxItems: 2,
});

export const withValidAdds = (d: Definition): void => {
  d.routing.criteria = [criterion()];
  d.aiTasks.push(addsTask(d));
};

/** Criterion 0 is required by a second criterion, so it may carry evidence terms. */
export const withEvidence = (d: Definition): void => {
  withValidAdds(d);
  d.routing.criteria = [criterion({ evidenceTerms: ['patient'] }), criterion({ id: 'c.dep', requires: ['c.patient'] })];
};

const crit = (d: Definition, i = 0) => d.routing.criteria![i]!;
const task = (d: Definition) => d.aiTasks.find((t) => t.kind === 'routingAdds')!;

export const routingAddsCases: RoutingAddsCase[] = [
  { name: 'duplicate criterion id', rule: 'duplicate-id', mutate: (d) => { withValidAdds(d); d.routing.criteria!.push(criterion()); } },
  { name: 'unknown domain', rule: 'unknown-domain', mutate: (d) => { withValidAdds(d); crit(d).domains = ['d1', 'nowhere']; } },
  { name: 'unknown question', rule: 'unknown-question', mutate: (d) => { withValidAdds(d); crit(d).questionIds = ['q.nope']; } },
  { name: 'empty domains (routes nothing)', rule: 'routing-adds-criteria', mutate: (d) => { withValidAdds(d); d.routing.criteria!.push(criterion({ id: 'c.none', domains: [], questionIds: [] })); } },
  { name: 'repeated domain', rule: 'routing-adds-criteria', mutate: (d) => { withValidAdds(d); crit(d).domains = ['d1', 'd1']; } },
  { name: 'manual domain (Project Management style)', rule: 'routing-adds-criteria', mutate: (d) => { withValidAdds(d); crit(d).domains = ['d1', 'd2']; } },
  { name: 'pass-2 computed domain', rule: 'routing-adds-criteria', mutate: (d) => {
    withValidAdds(d);
    d.routing.rules[1] = { domain: 'd2', mode: 'computed', pass: 2, when: { gte: [{ fact: 'routing.count' }, 2] }, reason: 'Several domains.', reasonNotRouted: 'Few domains.', source: 'test' };
    crit(d).domains = ['d1', 'd2'];
  } },
  { name: 'text over 240 characters', rule: 'routing-adds-criteria', mutate: (d) => { withValidAdds(d); crit(d).text = 'x'.repeat(241); } },
  { name: 'short form over 90 characters', rule: 'routing-adds-criteria', mutate: (d) => { withValidAdds(d); crit(d).short = 'x'.repeat(91); } },
  { name: 'empty short form', rule: 'routing-adds-criteria', mutate: (d) => { withValidAdds(d); crit(d).short = ' '; } },
  { name: 'no short form while the task exists', rule: 'routing-adds-criteria', mutate: (d) => { withValidAdds(d); delete crit(d).short; } },
  { name: 'empty text', rule: 'routing-adds-criteria', mutate: (d) => { withValidAdds(d); crit(d).text = ''; } },
  { name: 'question its domain rule does not read', rule: 'routing-adds-criteria', mutate: (d) => { withValidAdds(d); crit(d).questionIds = ['q.flag']; } },
  { name: 'requires an unknown criterion', rule: 'routing-adds-criteria', mutate: (d) => { withValidAdds(d); crit(d).requires = ['c.nope']; } },
  { name: 'requires itself', rule: 'routing-adds-criteria', mutate: (d) => { withValidAdds(d); crit(d).requires = ['c.patient']; } },
  { name: 'requires in a cycle', rule: 'routing-adds-criteria', mutate: (d) => {
    withValidAdds(d);
    crit(d).requires = ['c.other'];
    d.routing.criteria!.push(criterion({ id: 'c.other', requires: ['c.patient'] }));
  } },
  { name: 'empty evidence terms list', rule: 'routing-adds-evidence-terms', mutate: (d) => { withEvidence(d); crit(d).evidenceTerms = []; } },
  { name: 'blank evidence term', rule: 'routing-adds-evidence-terms', mutate: (d) => { withEvidence(d); crit(d).evidenceTerms = ['patient', ' ']; } },
  { name: 'upper-case evidence term', rule: 'routing-adds-evidence-terms', mutate: (d) => { withEvidence(d); crit(d).evidenceTerms = ['Patient']; } },
  { name: 'repeated evidence term', rule: 'routing-adds-evidence-terms', mutate: (d) => { withEvidence(d); crit(d).evidenceTerms = ['patient', 'patient']; } },
  { name: 'more than 40 evidence terms', rule: 'routing-adds-evidence-terms', mutate: (d) => { withEvidence(d); crit(d).evidenceTerms = Array.from({ length: 41 }, (_, n) => `term ${n}`); } },
  { name: 'empty own evidence terms list', rule: 'routing-adds-evidence-terms', mutate: (d) => { withValidAdds(d); crit(d).ownEvidenceTerms = []; } },
  { name: 'upper-case own evidence term', rule: 'routing-adds-evidence-terms', mutate: (d) => { withValidAdds(d); crit(d).ownEvidenceTerms = ['Vendor']; } },
  { name: 'blank own evidence term', rule: 'routing-adds-evidence-terms', mutate: (d) => { withValidAdds(d); crit(d).ownEvidenceTerms = ['vendor', ' ']; } },
  { name: 'repeated own evidence term', rule: 'routing-adds-evidence-terms', mutate: (d) => { withValidAdds(d); crit(d).ownEvidenceTerms = ['vendor', 'vendor']; } },
  { name: 'more than 40 own evidence terms', rule: 'routing-adds-evidence-terms', mutate: (d) => { withValidAdds(d); crit(d).ownEvidenceTerms = Array.from({ length: 41 }, (_, n) => `term ${n}`); } },
  { name: 'repeated own counter term', rule: 'routing-adds-evidence-terms', mutate: (d) => { withValidAdds(d); crit(d).ownEvidenceTerms = ['vendor']; crit(d).ownCounterTerms = ['only us', 'only us']; } },
  { name: 'upper-case own counter term', rule: 'routing-adds-evidence-terms', mutate: (d) => { withValidAdds(d); crit(d).ownEvidenceTerms = ['vendor']; crit(d).ownCounterTerms = ['Only us']; } },
  { name: 'own counter terms without own evidence terms', rule: 'routing-adds-evidence-terms', mutate: (d) => { withValidAdds(d); crit(d).ownCounterTerms = ['only us']; } },
  { name: 'task with roles', rule: 'routing-adds-task', mutate: (d) => { withValidAdds(d); task(d).roles = ['ba']; } },
  { name: 'task with empty runAfter', rule: 'routing-adds-task', mutate: (d) => { withValidAdds(d); task(d).runAfter = []; } },
  { name: 'task without runAfter', rule: 'routing-adds-task', mutate: (d) => { withValidAdds(d); delete task(d).runAfter; } },
  { name: 'task runAfter unknown transition', rule: 'routing-adds-task', mutate: (d) => { withValidAdds(d); task(d).runAfter = ['nope']; } },
  { name: 'task without stages', rule: 'routing-adds-task', mutate: (d) => { withValidAdds(d); task(d).stages = []; } },
  { name: 'task maxItems 0', rule: 'routing-adds-task', mutate: (d) => { withValidAdds(d); task(d).maxItems = 0; } },
  { name: 'task maxItems 4', rule: 'routing-adds-task', mutate: (d) => { withValidAdds(d); task(d).maxItems = 4; } },
  { name: 'task without maxItems', rule: 'routing-adds-task', mutate: (d) => { withValidAdds(d); delete task(d).maxItems; } },
  { name: 'task with retrieval', rule: 'routing-adds-task', mutate: (d) => { withValidAdds(d); task(d).retrieval = { corpusId: 'requests', maxItems: 3 }; } },
  { name: 'pass-1 domain without a criterion', rule: 'routing-adds-task', mutate: (d) => { withValidAdds(d); d.routing.criteria = []; } },
  { name: 'task with no criteria at all', rule: 'routing-adds-task', mutate: (d) => { withValidAdds(d); delete d.routing.criteria; } },
];
