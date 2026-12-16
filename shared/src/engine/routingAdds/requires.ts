// Criterion prerequisites (`DomainCriterion.requires`), decided by code. Pure.
// An add that names a criterion with `requires` is valid only if each required criterion is established, either by the request's own
// routing answers, by a surviving, verified add for it in the same reply, or by the dependent add's own verified words (the required
// criterion's `evidenceTerms`, outside a negated clause). In that order. When the dependent routes every domain of the required one
// (its domains include all of them) the two arrive as ONE add toward the cap: the dependent replaces the required one.
import { unnegatedTermIn } from '../checks/answerChecks.ts';
import type { AnswerValue, DomainCriterion, DomainId } from '../../definitions/types.ts';

/** True when any of the criterion's questions is answered yes or unsure in `answers` (pass the effective answers: hidden answers do not count). */
export function establishedByAnswers(criterion: Pick<DomainCriterion, 'questionIds'>, answers: Readonly<Record<string, AnswerValue | undefined>>): boolean {
  return criterion.questionIds.some((id) => {
    const v = answers[id];
    return v === 'yes' || v === 'unsure';
  });
}

/** A verified add as far as prerequisites go: the criterion and the domains it adds now. */
export interface PrerequisiteItem {
  criterionId: string;
  domains: readonly DomainId[];
  /** The add's surviving quotes and the sentences they sit in (already past the negation check of the quote itself); the evidence terms are looked for here. */
  evidenceTexts?: readonly string[];
}

/** How a prerequisite was met: the answers, a co-arriving verified add, or the dependent add's own words. */
export type PrerequisiteBy = 'answers' | 'add' | 'evidence';

/** True when one of `texts` holds one of the criterion's `evidenceTerms` outside a negated clause. */
export function establishedByEvidence(criterion: Pick<DomainCriterion, 'evidenceTerms'>, texts: readonly string[] | undefined): boolean {
  const terms = criterion.evidenceTerms;
  if (!terms || terms.length === 0 || !texts) return false;
  return texts.some((t) => unnegatedTermIn(t, terms) !== undefined);
}

export interface PrerequisiteResult<T extends PrerequisiteItem> {
  /** Items to go on with, in input order. */
  kept: T[];
  /** Items whose prerequisite is met by neither the answers nor another surviving add (drop reason `prerequisite`). */
  unmet: T[];
  /** Items folded into a dependent that routes all their domains: they no longer count (no drop is reported). */
  replaced: T[];
  /** For each kept or replaced item whose criterion requires something: the weakest way its prerequisites were met (evidence over add over answers). */
  by: Map<T, PrerequisiteBy>;
}

/**
 * Judges `items` (verified adds of one reply) against the criteria's `requires`.
 * Validity is settled together, so a chain (A requires B requires C) holds only when C is established by the answers or in the reply.
 * Then each valid dependent replaces the valid required items whose domains it includes in full.
 */
export function resolvePrerequisites<T extends PrerequisiteItem>(
  items: readonly T[],
  criteria: readonly Pick<DomainCriterion, 'id' | 'questionIds' | 'requires' | 'evidenceTerms'>[],
  answers: Readonly<Record<string, AnswerValue | undefined>>,
): PrerequisiteResult<T> {
  const byId = new Map(criteria.map((c) => [c.id, c]));
  const established = (id: string): boolean => {
    const c = byId.get(id);
    return c !== undefined && establishedByAnswers(c, answers);
  };
  // How each required criterion is met for one item, in order: answers, a co-arriving add (`present`), the item's own evidence.
  const how = (item: T, r: string, present: ReadonlySet<string>): PrerequisiteBy | undefined => {
    if (established(r)) return 'answers';
    if (present.has(r)) return 'add';
    const c = byId.get(r);
    return c !== undefined && establishedByEvidence(c, item.evidenceTexts) ? 'evidence' : undefined;
  };
  let valid = [...items];
  // Drop until stable: removing an item can break another that required it.
  for (;;) {
    const present = new Set(valid.map((i) => i.criterionId));
    const next = valid.filter((i) => (byId.get(i.criterionId)?.requires ?? []).every((r) => how(i, r, present) !== undefined));
    if (next.length === valid.length) break;
    valid = next;
  }
  const finalPresent = new Set(valid.map((i) => i.criterionId));
  const by = new Map<T, PrerequisiteBy>();
  const rank: Record<PrerequisiteBy, number> = { answers: 0, add: 1, evidence: 2 };
  for (const i of valid) {
    const reqs = byId.get(i.criterionId)?.requires ?? [];
    if (reqs.length === 0) continue;
    let weakest: PrerequisiteBy = 'answers';
    for (const r of reqs) {
      const h = how(i, r, finalPresent);
      if (h !== undefined && rank[h] > rank[weakest]) weakest = h;
    }
    by.set(i, weakest);
  }
  const keptSet = new Set<T>(valid);
  const unmet = items.filter((i) => !keptSet.has(i));

  const replaced = new Set<T>();
  for (const dep of valid) {
    for (const r of byId.get(dep.criterionId)?.requires ?? []) {
      for (const req of valid) {
        if (req.criterionId !== r || req === dep) continue;
        if (req.domains.every((d) => dep.domains.includes(d))) replaced.add(req);
      }
    }
  }
  return { kept: valid.filter((i) => !replaced.has(i)), unmet, replaced: valid.filter((i) => replaced.has(i)), by };
}

/** One surviving quote and the sentence it sits in. */
export interface QuoteInSentence {
  quote: string;
  sentence: string;
}

const plain = (t: string): string => ` ${t.toLowerCase().replace(/n't\b/g, ' not').split(/[^\p{L}\p{N}]+/u).filter((w) => w !== '').join(' ')} `;

/**
 * True when the criterion needs no evidence of its own (no `ownEvidenceTerms`), or one surviving quote, or the sentence it sits in, holds one of
 * the `ownEvidenceTerms` outside a negated clause while that sentence holds none of the `ownCounterTerms` (whole words, as written).
 */
export function hasOwnEvidence(criterion: Pick<DomainCriterion, 'ownEvidenceTerms' | 'ownCounterTerms'>, items: readonly QuoteInSentence[]): boolean {
  const terms = criterion.ownEvidenceTerms;
  if (!terms || terms.length === 0) return true;
  const counters = (criterion.ownCounterTerms ?? []).map((c) => plain(c)).filter((c) => c.trim() !== '');
  return items.some(({ quote, sentence }) => {
    const s = plain(sentence);
    if (counters.some((c) => s.includes(c))) return false;
    return unnegatedTermIn(quote, terms) !== undefined || unnegatedTermIn(sentence, terms) !== undefined;
  });
}
