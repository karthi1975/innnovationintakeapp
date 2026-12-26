import type { Definition, Question, QuestionId } from '../definitions/types.ts';
import { FIXED_ROLES } from '../definitions/registries.ts';
import { evaluationOrder } from '../engine/answers/effective.ts';
import { LINT_RULES, type LintRuleId } from './rules.ts';
import type { LintEntity, LintIssue, LintOptions } from './types.ts';

export interface LintContext {
  def: Definition;
  opts: LintOptions;
  issues: LintIssue[];
  report(rule: LintRuleId, message: string, path: string, entity?: LintEntity): void;
  /** First occurrence wins when ids are duplicated. */
  questions: Map<QuestionId, Question>;
  /** The order the engine works the answers out in: what a condition may read is judged by this. */
  engineOrder: Map<QuestionId, number>;
  /** Reading order: section order, then position in the list. */
  questionOrder: Map<QuestionId, number>;
  sectionIds: Set<string>;
  viewIds: Set<string>;
  stageIds: Set<string>;
  domainIds: Set<string>;
  factIds: Set<string>;
  rubricIds: Set<string>;
  inView: Set<QuestionId>;
  isValidRole(role: unknown): boolean;
  describeQuestion(id: string): string;
}

export function createContext(def: Definition, opts: LintOptions): LintContext {
  const issues: LintIssue[] = [];
  const sectionOrder = new Map<string, number>();
  for (const s of def.sections) if (!sectionOrder.has(s.id)) sectionOrder.set(s.id, s.order);

  const questions = new Map<QuestionId, Question>();
  for (const q of def.questions) if (!questions.has(q.id)) questions.set(q.id, q);

  const ranked = def.questions
    .map((q, index) => ({ q, index, section: sectionOrder.get(q.sectionId) ?? Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => a.section - b.section || a.index - b.index);
  const questionOrder = new Map<QuestionId, number>();
  ranked.forEach(({ q }, i) => {
    if (!questionOrder.has(q.id)) questionOrder.set(q.id, i);
  });
  const engineOrder = new Map<QuestionId, number>();
  evaluationOrder(def).forEach((q, i) => {
    if (!engineOrder.has(q.id)) engineOrder.set(q.id, i);
  });

  const domainIds = new Set(def.domains.map((d) => d.id));
  const ctx: LintContext = {
    def,
    opts,
    issues,
    report(rule, message, path, entity) {
      const issue: LintIssue = { rule, severity: LINT_RULES[rule].severity, message, path };
      if (entity) issue.entity = entity;
      issues.push(issue);
    },
    questions,
    engineOrder,
    questionOrder,
    sectionIds: new Set(def.sections.map((s) => s.id)),
    viewIds: new Set(def.views.map((v) => v.id)),
    stageIds: new Set(def.workflow.stages.map((s) => s.id)),
    domainIds,
    factIds: new Set(def.routing.derivedFacts.map((f) => f.id)),
    rubricIds: new Set(def.rubrics.map((r) => r.id)),
    inView: new Set(def.views.flatMap((v) => v.questionIds)),
    isValidRole(role) {
      if (typeof role !== 'string') return false;
      if ((FIXED_ROLES as readonly string[]).includes(role)) return true;
      return role.startsWith('domain:') && domainIds.has(role.slice('domain:'.length));
    },
    describeQuestion(id) {
      const q = questions.get(id);
      return q ? `"${q.label}" (${id})` : `"${id}"`;
    },
  };
  return ctx;
}
