// Retrieval and cue rules (ARCH-ai-assistance section 4.1, ADR-A4, ADR-A8, ADR-A11).
import type { Question } from '../definitions/types.ts';
import { computeRouting } from '../engine/routing/route.ts';
import { tokenize } from '../engine/text/index.ts';
import type { LintContext } from './context.ts';

const TEXT_TYPES: readonly string[] = ['shortText', 'longText'];

/** Same test as `mayReachModel` in backend/src/ai/sourceText.ts (shared cannot import the backend). */
const mayReachModel = (q: Pick<Question, 'aiExcluded' | 'type'>): boolean => q.aiExcluded !== true && q.type !== 'person' && q.type !== 'approvedSponsor';

/** The stored value for an option id: a yesNo question stores true/false, a choice question the option id. */
function answerFor(q: Question, optionId: string): { value: string | boolean } | undefined {
  if (q.type === 'yesNo') return optionId === 'yes' ? { value: true } : optionId === 'no' ? { value: false } : undefined;
  if (q.type === 'singleChoice') return (q.options ?? []).some((o) => o.id === optionId) ? { value: optionId } : undefined;
  return undefined;
}

const anyRouted = (ctx: LintContext, answers: Record<string, string | boolean>): boolean =>
  computeRouting(ctx.def, { answers }).results.some((r) => r.final === true);

const routesAlone = (ctx: LintContext, q: Question, value: string | boolean): boolean => anyRouted(ctx, { [q.id]: value });

/** Some rules need a second answer (e.g. "a new agreement" and "outside the existing service"): try each one other answer. */
function routesWithOneOther(ctx: LintContext, q: Question, value: string | boolean): boolean {
  for (const other of ctx.def.questions) {
    if (other.id === q.id) continue;
    const options = other.type === 'yesNo' ? ['yes', 'no'] : other.type === 'singleChoice' ? (other.options ?? []).map((o) => o.id) : [];
    for (const id of options) {
      const a = answerFor(other, id);
      if (a && anyRouted(ctx, { [q.id]: value, [other.id]: a.value })) return true;
    }
  }
  return false;
}

export function lintRetrieval(ctx: LintContext): void {
  const { def } = ctx;

  (def.retrieval?.corpora ?? []).forEach((c, i) => {
    const entity = { kind: 'retrieval corpus', id: c.id };
    (c.questionIds ?? []).forEach((id, j) => {
      const path = `retrieval.corpora[${i}].questionIds[${j}]`;
      const q = ctx.questions.get(id);
      if (!q) {
        ctx.report('unknown-question', `The retrieval corpus "${c.id}" indexes question "${id}", which does not exist.`, path, entity);
      } else if (!TEXT_TYPES.includes(q.type)) {
        ctx.report('retrieval-question-allowed', `The retrieval corpus "${c.id}" indexes ${ctx.describeQuestion(id)}, which is not a text question. Only short and long text answers can be indexed.`, path, entity);
      } else if (!mayReachModel(q)) {
        ctx.report('retrieval-question-allowed', `The retrieval corpus "${c.id}" indexes ${ctx.describeQuestion(id)}, which must never reach an AI model. Remove it from the corpus.`, path, entity);
      }
    });
  });

  def.aiTasks.forEach((t, i) => {
    if (t.retrieval && t.roles.includes('submitter')) {
      ctx.report(
        'retrieval-task-not-submitter',
        `The AI task "${t.kind}" can be run by a requester and also draws on past requests (corpus "${t.retrieval.corpusId}"). A requester must never get anything drawn from another person's request. Remove the retrieval or the submitter role.`,
        `aiTasks[${i}].retrieval`,
        { kind: 'AI task', id: String(t.kind) },
      );
    }
  });

  def.aiTasks.forEach((t, i) => {
    if (t.version !== undefined && t.kind !== 'doorDraft') {
      ctx.report('ai-task-version-valid', `The AI task "${t.kind}" asks for version ${t.version}, which only the IT domain draft ("doorDraft") has. Remove the version.`, `aiTasks[${i}].version`, { kind: 'AI task', id: String(t.kind) });
    }
  });

  def.aiTasks.forEach((t, i) => {
    if (t.insights !== undefined && t.kind !== 'committeeSummary') {
      ctx.report('ai-task-insights-valid', `The AI task "${t.kind}" asks for combined insights, which only the committee summary ("committeeSummary") has. Remove "insights".`, `aiTasks[${i}].insights`, { kind: 'AI task', id: String(t.kind) });
    }
  });

  const marked = def.questions.map((q, i) => ({ q, i })).filter((x) => x.q.decisionOutcome === true);
  marked.forEach(({ q, i }, n) => {
    const entity = { kind: 'question', id: q.id };
    if (q.type !== 'singleChoice') {
      ctx.report('outcome-question-valid', `${ctx.describeQuestion(q.id)} is marked as the decision outcome but is not a single-choice question. The outcome is shown as the label of the chosen option.`, `questions[${i}].decisionOutcome`, entity);
    } else if (n > 0) {
      ctx.report('outcome-question-valid', `${ctx.describeQuestion(q.id)} is marked as the decision outcome, but ${ctx.describeQuestion(marked[0]!.q.id)} already is. Only one question can state the decision.`, `questions[${i}].decisionOutcome`, entity);
    }
  });

  def.questions.forEach((q, i) => {
    if (!q.cues) return;
    const path = `questions[${i}].cues`;
    const entity = { kind: 'question', id: q.id };
    const name = ctx.describeQuestion(q.id);
    q.cues.phrases.forEach((phrase, j) => {
      if (tokenize(phrase).length < 2) {
        ctx.report('cue-phrase-too-short', `The cue phrase "${phrase}" on ${name} is a single word. A single word fires too often; use a phrase of at least two words.`, `${path}.phrases[${j}]`, entity);
      }
    });
    const suggested = answerFor(q, q.cues.suggests);
    if (!suggested) {
      ctx.report('cue-suggests-routing', `The cue phrases on ${name} suggest "${q.cues.suggests}", which is not an answer to that question. Cues work on single-choice and yes/no questions only.`, `${path}.suggests`, entity);
      return;
    }
    const routes = (value: string | boolean): boolean => routesAlone(ctx, q, value) || routesWithOneOther(ctx, q, value);
    if (!routes(suggested.value)) {
      ctx.report('cue-suggests-routing', `The cue phrases on ${name} suggest "${q.cues.suggests}", but that answer does not route to any domain, alone or with one other answer. A cue is only useful when the suggested answer changes where the request goes.`, `${path}.suggests`, entity);
    }
    const others = (q.type === 'yesNo' ? ['yes', 'no'] : (q.options ?? []).map((o) => o.id)).filter((id) => id !== q.cues!.suggests);
    // An answer can be challenged when it routes nothing on its own (the others unanswered).
    const checkable = others.filter((id) => {
      const a = answerFor(q, id);
      return a !== undefined && !routesAlone(ctx, q, a.value);
    });
    if (checkable.length === 0) {
      ctx.report('cue-suggests-routing', `Every other answer to ${name} also routes to a domain, so a cue has no answer to challenge. Remove the cues or change the routing rule.`, path, entity);
    }
  });
}
