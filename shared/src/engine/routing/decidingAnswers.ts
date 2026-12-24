// "Why is this IT domain here?", worked out once from the definition and the answers (ARCH-all-screens ADR-S3).
// Pure. It holds no access rule: the caller decides who may read the answers, and only passes ones that reader already has.
import type { AnswerValue, DomainId, QuestionId } from '../../definitions/types.ts';
import { UNKNOWN, type ExplainLeaf } from '../condition/evaluate.ts';
import { formatValue, labelMapsOf } from './reasons.ts';
import { computeRouting } from './route.ts';
import type { RoutingDecision, RoutingDefinitionView } from './types.ts';

export interface DecidingAnswer {
  questionId: QuestionId;
  /** The question's own label. */
  label: string;
  /** The answer as a person reads it: "Yes", an option's label, a number. */
  answer: string;
}

export interface DomainDeciders {
  domain: DomainId;
  label: string;
  /**
   * `rule`: a rule routed it, so `answers` (and `byCount`) say why. `person` or `ai`: it was added or kept by a decision, which no rule
   * explains; `answers` is empty and the screen shows the stored reason or quote instead.
   */
  by: 'rule' | 'person' | 'ai';
  /** The answers whose conditions decided the rule, in the order the rule reads them, once each. */
  answers: DecidingAnswer[];
  /** Project Management and the like: routed because enough other domains were. Names those domains. */
  byCount?: { domains: { domain: DomainId; label: string }[] };
}

/**
 * For every domain that is routed now, why. A domain that is not routed, or whose rule is undecided (an answer is missing), is not in the
 * list: an unanswered rule is never shown as a reason. `decisions` are the hand decisions and overrides stored on the request; without them
 * every routed domain is read as routed by its rule. Reads the answers as they are now, like the routing preview.
 */
export function decidingAnswers(
  def: RoutingDefinitionView,
  answers: Readonly<Record<QuestionId, AnswerValue | undefined>>,
  decisions: { manualDecisions?: Readonly<Record<DomainId, RoutingDecision | undefined>>; overrides?: Readonly<Record<DomainId, RoutingDecision | undefined>> } = {},
): DomainDeciders[] {
  const result = computeRouting(def, { answers, ...decisions });
  const { labels, optionLabels } = labelMapsOf(def);
  const out: DomainDeciders[] = [];
  for (const r of result.results) {
    if (r.final !== true) continue;
    const decision = r.override ?? r.manualDecision;
    if (decision !== undefined) {
      out.push({ domain: r.domain, label: r.domainLabel, by: decision.source === 'ai' ? 'ai' : 'person', answers: [] });
      continue;
    }
    const said: DecidingAnswer[] = [];
    let counted = false;
    for (const leaf of r.trace) {
      if (leaf.result === UNKNOWN) continue;
      const ref = leaf.ref as { answer?: unknown; fact?: unknown } | undefined;
      if (typeof ref?.fact === 'string') {
        if (leaf.result === true) counted = true;
        continue;
      }
      const id = typeof ref?.answer === 'string' ? ref.answer : undefined;
      if (id === undefined || !labels.has(id) || said.some((a) => a.questionId === id) || !hasAnswer(leaf)) continue;
      said.push({ questionId: id, label: labels.get(id) as string, answer: formatValue(leaf.actual, optionLabels.get(id)) });
    }
    const row: DomainDeciders = { domain: r.domain, label: r.domainLabel, by: 'rule', answers: said };
    if (counted) {
      row.byCount = { domains: result.results.filter((o) => o.pass === 1 && o.domain !== r.domain && o.final === true).map((o) => ({ domain: o.domain, label: o.domainLabel })) };
    }
    out.push(row);
  }
  return out;
}

/** A leaf with nothing answered has no answer to show. */
const hasAnswer = (leaf: ExplainLeaf): boolean => leaf.actual !== undefined && leaf.actual !== null;
