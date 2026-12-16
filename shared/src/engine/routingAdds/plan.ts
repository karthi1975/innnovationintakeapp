// Confidence and the cap, decided by code (ARCH-ai-routing-adds 3.4, 3.5, ADR-RA6). Pure.
import type { DomainCriterion, DomainId, QuestionId } from '../../definitions/types.ts';

export type AddConfidence = 'strong' | 'plain';

/** A quote that survived verification. `sentenceKey` names its sentence (the caller's choice, e.g. `<questionId>#<index>`). */
export interface SurvivingQuote {
  quote: string;
  sentenceKey: string;
}

/** A verified add: one criterion, the domains it adds now, and its code-decided confidence. */
export interface ProposedAdd {
  criterionId: string;
  domains: DomainId[];
  confidence: AddConfidence;
}

export interface AddPlan {
  kept: ProposedAdd[];
  /** True when more adds than the cap were proposed, whether or not any strong ones were kept. */
  overCap: boolean;
}

/** Cue phrases of the questions a criterion stands for, without repeats, in question order given by the criterion. */
export function criterionCues(
  questions: readonly { id: QuestionId; cues?: { phrases: readonly string[] } | undefined }[],
  criterion: Pick<DomainCriterion, 'questionIds'>,
): string[] {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const out: string[] = [];
  for (const id of criterion.questionIds) {
    for (const p of byId.get(id)?.cues?.phrases ?? []) if (!out.includes(p)) out.push(p);
  }
  return out;
}

/**
 * strong: two or more quotes from different sentences, or one quote holding a cue phrase (case-insensitive).
 * plain: anything else. Never self-reported by the model.
 */
export function evidenceConfidence(quotes: readonly SurvivingQuote[], cuePhrases: readonly string[]): AddConfidence {
  if (new Set(quotes.map((q) => q.sentenceKey)).size >= 2) return 'strong';
  const cues = cuePhrases.map((c) => c.toLowerCase()).filter((c) => c.length > 0);
  if (quotes.some((q) => cues.some((c) => q.quote.toLowerCase().includes(c)))) return 'strong';
  return 'plain';
}

/**
 * The cap. At most `maxItems` adds: all kept. More: only the strong ones, if they fit; otherwise none.
 * A multi-domain add counts once. Input order is kept. Duplicate-domain handling is the verifier's job, before this.
 */
export function planAdds(proposed: readonly ProposedAdd[], maxItems: number): AddPlan {
  if (proposed.length <= maxItems) return { kept: [...proposed], overCap: false };
  const strong = proposed.filter((p) => p.confidence === 'strong');
  return { kept: strong.length <= maxItems ? strong : [], overCap: true };
}
