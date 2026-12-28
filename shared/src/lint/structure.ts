import type { Question } from '../definitions/types.ts';
import { CHOICE_FIELD_TYPES, LAYOUT_KINDS, isFieldType } from '../definitions/registries.ts';
import { checkCondition, neverTrue } from './conditions.ts';
import type { LintContext } from './context.ts';

export const RESERVED_ID_PREFIX = 'fu.';

/** Reports every id that appears more than once in `items`. */
function checkUnique(ctx: LintContext, kind: string, collection: string, items: readonly { id: string }[]): void {
  const seen = new Map<string, number>();
  items.forEach((item, i) => {
    const first = seen.get(item.id);
    if (first === undefined) seen.set(item.id, i);
    else ctx.report('duplicate-id', `Two ${kind}s share the id "${item.id}". Every ${kind} needs its own id.`, `${collection}[${i}].id`, { kind, id: item.id });
  });
}

export function lintStructure(ctx: LintContext): void {
  const { def } = ctx;
  checkUnique(ctx, 'section', 'sections', def.sections);
  checkUnique(ctx, 'question', 'questions', def.questions);
  checkUnique(ctx, 'view', 'views', def.views);
  checkUnique(ctx, 'domain', 'domains', def.domains);
  checkUnique(ctx, 'stage', 'workflow.stages', def.workflow.stages);
  checkUnique(ctx, 'transition', 'workflow.transitions', def.workflow.transitions);
  checkUnique(ctx, 'rubric', 'rubrics', def.rubrics);
  checkUnique(ctx, 'derived fact', 'routing.derivedFacts', def.routing.derivedFacts);
  checkUnique(ctx, 'routing example', 'routing.examples', def.routing.examples);
  def.questions.forEach((q, i) => {
    if (q.options) checkUnique(ctx, 'option', `questions[${i}].options`, q.options);
  });

  def.questions.forEach((q, i) => lintQuestion(ctx, q, `questions[${i}]`));
  def.views.forEach((v, i) => lintView(ctx, v, `views[${i}]`));
}

function lintQuestion(ctx: LintContext, q: Question, path: string): void {
  const entity = { kind: 'question', id: q.id };
  if (q.id.startsWith(RESERVED_ID_PREFIX)) {
    ctx.report('reserved-id-prefix', `The id "${q.id}" starts with "${RESERVED_ID_PREFIX}", which is reserved for follow-up questions asked on a single request. Choose another id.`, `${path}.id`, entity);
  }
  if (!ctx.sectionIds.has(q.sectionId)) {
    ctx.report('unknown-section', `${ctx.describeQuestion(q.id)} is in section "${q.sectionId}", which does not exist.`, `${path}.sectionId`, entity);
  }
  if (!isFieldType(q.type)) {
    ctx.report('unknown-field-type', `${ctx.describeQuestion(q.id)} has the type "${String(q.type)}", which the app does not support.`, `${path}.type`, entity);
  } else {
    const isChoice = (CHOICE_FIELD_TYPES as readonly string[]).includes(q.type);
    if (isChoice && (!q.options || q.options.length === 0)) {
      ctx.report('options-mismatch', `${ctx.describeQuestion(q.id)} is a choice question but has no options.`, `${path}.options`, entity);
    } else if (!isChoice && q.options) {
      ctx.report('options-mismatch', `${ctx.describeQuestion(q.id)} is a "${q.type}" question and cannot have options.`, `${path}.options`, entity);
    }
  }
  if (q.visibleWhen) checkCondition(ctx, q.visibleWhen, { kind: 'question', ownerId: q.id }, `${path}.visibleWhen`, entity);
  if (typeof q.required === 'object' && q.required !== null) {
    checkCondition(ctx, q.required, { kind: 'question', ownerId: q.id, decides: 'required' }, `${path}.required`, entity);
  }
  if (q.required && (!ctx.inView.has(q.id) || (q.visibleWhen && neverTrue(q.visibleWhen)))) {
    const why = !ctx.inView.has(q.id) ? 'it is on no page' : 'its visibility condition can never be true';
    ctx.report('required-never-visible', `${ctx.describeQuestion(q.id)} is required, but ${why}, so nobody could ever answer it.`, `${path}.required`, entity);
  }
  if (q.carryForward) lintCarryForward(ctx, q, path, entity);
}

function lintCarryForward(ctx: LintContext, q: Question, path: string, entity: { kind: string; id: string }): void {
  const cf = q.carryForward;
  if (!cf) return;
  const from = ctx.questions.get(cf.from);
  const at = `${path}.carryForward`;
  if (!from) {
    ctx.report('unknown-question', `${ctx.describeQuestion(q.id)} carries an answer forward from "${cf.from}", which does not exist.`, `${at}.from`, entity);
    return;
  }
  if (cf.from === q.id) {
    ctx.report('carry-forward-incompatible', `${ctx.describeQuestion(q.id)} cannot carry forward from itself.`, `${at}.from`, entity);
    return;
  }
  if (cf.map === 'identity' && from.type !== q.type) {
    ctx.report('carry-forward-incompatible', `${ctx.describeQuestion(q.id)} copies ${ctx.describeQuestion(cf.from)} as is, but one is "${q.type}" and the other "${from.type}". Use a mapping.`, `${at}.map`, entity);
  } else if (cf.map === 'toYesNoDescribe' && !((from.type === 'yesNo' || from.type === 'singleChoice') && q.type === 'yesNoDescribe')) {
    ctx.report('carry-forward-incompatible', `"toYesNoDescribe" copies a yes/no (or single choice) question into a yes/no-with-description question, but ${ctx.describeQuestion(cf.from)} is "${from.type}" and ${ctx.describeQuestion(q.id)} is "${q.type}".`, `${at}.map`, entity);
  } else if (typeof cf.map === 'string' && cf.map !== 'identity' && cf.map !== 'toYesNoDescribe') {
    ctx.report('carry-forward-incompatible', `"${String(cf.map)}" is not a carry-forward mapping the app knows.`, `${at}.map`, entity);
  }
  if (cf.describeFrom !== undefined) lintDescribeFrom(ctx, q, cf.describeFrom, cf.map, at, entity);
}

/** `describeFrom` (D-54) feeds the description of a yes/no-with-description question from a text question. */
function lintDescribeFrom(ctx: LintContext, q: Question, describeFrom: string, map: unknown, at: string, entity: { kind: string; id: string }): void {
  const text = ctx.questions.get(describeFrom);
  if (!text) {
    ctx.report('unknown-question', `${ctx.describeQuestion(q.id)} takes its description from "${describeFrom}", which does not exist.`, `${at}.describeFrom`, entity);
    return;
  }
  if (map !== 'toYesNoDescribe') {
    ctx.report('carry-forward-incompatible', `${ctx.describeQuestion(q.id)} takes a description from ${ctx.describeQuestion(describeFrom)}, which only works with the "toYesNoDescribe" mapping.`, `${at}.describeFrom`, entity);
  } else if (text.type !== 'shortText' && text.type !== 'longText') {
    ctx.report('carry-forward-incompatible', `${ctx.describeQuestion(q.id)} takes its description from ${ctx.describeQuestion(describeFrom)}, which is "${text.type}". A description comes from a short or long text question.`, `${at}.describeFrom`, entity);
  }
}

function lintView(ctx: LintContext, v: import('../definitions/types.ts').View, path: string): void {
  const entity = { kind: 'view', id: v.id };
  if (v.questionIds.length === 0) {
    ctx.report('empty-view', `The page "${v.title}" (${v.id}) has no questions. Add a question or remove the page.`, `${path}.questionIds`, entity);
  }
  const seen = new Set<string>();
  v.questionIds.forEach((id, i) => {
    if (!ctx.questions.has(id)) ctx.report('unknown-question', `The view "${v.title}" lists question "${id}", which does not exist.`, `${path}.questionIds[${i}]`, entity);
    if (seen.has(id)) ctx.report('duplicate-id', `The view "${v.title}" lists question "${id}" more than once.`, `${path}.questionIds[${i}]`, entity);
    seen.add(id);
  });
  v.contextViewIds?.forEach((id, i) => {
    if (!ctx.viewIds.has(id)) ctx.report('unknown-view', `The view "${v.title}" shows earlier answers from view "${id}", which does not exist.`, `${path}.contextViewIds[${i}]`, entity);
  });
  if (!(LAYOUT_KINDS as readonly string[]).includes(v.layout.kind)) {
    ctx.report('unknown-layout-kind', `The view "${v.title}" uses the layout "${String(v.layout.kind)}", which the app does not support.`, `${path}.layout.kind`, entity);
  }
}
