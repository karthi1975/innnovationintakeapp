// Composes a domain request type's definition from shared pieces (ARCH-domain-request-types §4.2). Pure and data driven:
// one composer, and one `DomainTypeSpec` per type (see `domainTypes.ts`). No wording is copied; every question is reused
// by id from the pool below. Adding a type is adding a spec; this file does not change.
import type { AnswerValue, Definition, DomainRouting, Question, QuestionId, RoutingExample, Section, View } from '../types.ts';
import { LIBRARY_ITEMS } from '../library/index.ts';
import { BASICS_QUESTIONS, FACT_QUESTIONS, GOVERNANCE_QUESTIONS, INFO_QUESTIONS, SECTIONS } from './added.ts';
import { BANK_QUESTIONS } from './bank.ts';
import { DOMAINS, ROUTING } from './routing.ts';
import { GOVERNANCE_VIEW_ID, INFO_RESPONSE_VIEW_ID, ROUND1_VIEW_ID, ROUND2_VIEW_ID, VIEWS } from './views.ts';
import { domainWorkflow } from './workflow.ts';

/** The library items whose questions a domain type may reuse. */
const POOL_LIBRARY_ITEMS = ['door-shared', 'edw-intake', 'lbc-fields', 'security-irq-questions'] as const;

export interface DomainTypeSpec {
  typeId: string;
  /** The one domain the type routes to (EDW uses `data`). */
  domainId: string;
  /** The page the requester fills in, in order. */
  round1: readonly QuestionId[];
  /** The page the business analyst fills in during triage, in order. */
  round2: readonly QuestionId[];
  /** Answers to the domain rule's facts: one set that routes the domain, one that does not. */
  exampleAnswers: { met: Record<QuestionId, AnswerValue>; notMet: Record<QuestionId, AnswerValue> };
}

interface Pool {
  questions: Map<QuestionId, Question>;
  sections: Map<string, Section>;
}

const buildPool = (): Pool => {
  const questions = new Map<QuestionId, Question>();
  const sections = new Map<string, Section>(SECTIONS.map((s) => [s.id, s]));
  for (const q of [...BASICS_QUESTIONS, ...BANK_QUESTIONS, ...FACT_QUESTIONS, ...INFO_QUESTIONS, ...GOVERNANCE_QUESTIONS]) questions.set(q.id, q);
  for (const item of LIBRARY_ITEMS.filter((i) => (POOL_LIBRARY_ITEMS as readonly string[]).includes(i.id))) {
    for (const e of item.edits) {
      if (e.op !== 'add') continue;
      // Same as a view import in the admin use-cases: a door question becomes a request question.
      if (e.collection === 'question') questions.set(e.item.id, { ...e.item, scope: 'request' });
      else if (e.collection === 'section') sections.set(e.item.id, e.item);
    }
  }
  return { questions, sections };
};

const POOL = buildPool();

/** The ids of every question the composer can reuse. */
export const poolQuestionIds = (): string[] => [...POOL.questions.keys()];

/** The question as the pool holds it (a door question already has `scope: 'request'`). */
export const poolQuestion = (id: QuestionId): Question | undefined => {
  const q = POOL.questions.get(id);
  return q ? structuredClone(q) : undefined;
};

const mentions = (value: unknown, id: string): boolean => JSON.stringify(value).includes(`"${id}"`);

export function composeDomainDefinition(spec: DomainTypeSpec): Definition {
  const fixedIds = [...INFO_QUESTIONS, ...GOVERNANCE_QUESTIONS].map((q) => q.id);
  // Global order: first appearance in round 1, then round 2, then the information response and the governance decision.
  const ids = [...new Set([...spec.round1, ...spec.round2, ...fixedIds])];
  const inType = new Set(ids);

  const questions = ids.map((id): Question => {
    const found = POOL.questions.get(id);
    if (!found) throw new Error(`Domain type "${spec.typeId}" uses the question "${id}", which is in no question pool.`);
    const q = structuredClone(found);
    // A carry-forward whose source is not in this type has nothing to copy from.
    if (q.carryForward && !inType.has(q.carryForward.from)) delete q.carryForward;
    else if (q.carryForward?.describeFrom !== undefined && !inType.has(q.carryForward.describeFrom)) delete q.carryForward.describeFrom;
    return q;
  });

  const sectionIds = [...new Set(questions.map((q) => q.sectionId))];
  const sections = sectionIds.map((id, i): Section => {
    const s = POOL.sections.get(id);
    if (!s) throw new Error(`Domain type "${spec.typeId}" uses the section "${id}", which is in no pool.`);
    return { ...s, order: i + 1 };
  });

  const baseView = (id: string): View => {
    const v = VIEWS.find((x) => x.id === id);
    if (!v) throw new Error(`The view "${id}" is missing from the Innovation views.`);
    return structuredClone(v);
  };
  const views: View[] = [
    { ...baseView(ROUND1_VIEW_ID), questionIds: [...spec.round1] },
    { ...baseView(ROUND2_VIEW_ID), questionIds: [...spec.round2], contextViewIds: [ROUND1_VIEW_ID] },
    baseView(INFO_RESPONSE_VIEW_ID),
    baseView(GOVERNANCE_VIEW_ID),
  ];
  // A type with no `prefill` AI task has no AI way in: the free-text entry copied from Innovation's round 1 is switched off.
  for (const v of views) if (v.layout.kind === 'paged' && v.layout.aiEntry === 'freeText') v.layout = { ...v.layout, aiEntry: 'none' };
  // The governance view shows earlier rounds; a round that this type does not have is left out.
  const viewIds = new Set(views.map((v) => v.id));
  for (const v of views) if (v.contextViewIds) v.contextViewIds = v.contextViewIds.filter((id) => viewIds.has(id));

  const domain = DOMAINS.find((d) => d.id === spec.domainId);
  if (!domain) throw new Error(`Domain type "${spec.typeId}" routes to "${spec.domainId}", which is not a domain.`);
  const rules = structuredClone(ROUTING.rules.filter((r): r is DomainRouting => r.domain === spec.domainId));
  const rule = rules[0];
  if (!rule) throw new Error(`Domain "${spec.domainId}" has no routing rule.`);
  const derivedFacts = structuredClone(ROUTING.derivedFacts.filter((f) => mentions(rule, f.id)));

  const example = (suffix: string, label: string, answers: Record<QuestionId, AnswerValue>, routed: boolean): RoutingExample => ({
    id: `${spec.domainId}-${suffix}`,
    label,
    answers: structuredClone(answers),
    expectRouted: routed ? [spec.domainId] : [],
  });
  const examples: RoutingExample[] = [
    example('routed', `Rule met: ${domain.label} is routed`, spec.exampleAnswers.met, true),
    example('not-routed', `Rule not met: ${domain.label} is not routed`, spec.exampleAnswers.notMet, false),
  ];

  return {
    typeId: spec.typeId,
    version: 1,
    sections,
    questions,
    views,
    domains: [structuredClone(domain)],
    routing: { rules, derivedFacts, examples },
    workflow: domainWorkflow(),
    rubrics: [],
    aiTasks: [],
  };
}
