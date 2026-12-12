// Pure guide model for the guided AI intake list (ARCH-guided-ai-intake 5.2). No React and no question ids:
// everything comes from the questions passed in and the facts the page computes from the engine.
import type { Question } from '@intake/shared/definitions/types';
import { collectRefs } from '@intake/shared/engine/condition/index';

/** What the page knows about one question (engine plus open suggestions). */
export interface Facts {
  /** Has a non-empty answer. */
  answered: boolean;
  /** An open AI suggestion is waiting, whether or not the person typed an answer. */
  suggestion: boolean;
  /** Required now (the engine's `isRequired`). */
  required: boolean;
  /** Answered, but the engine's validation fails. */
  invalid: boolean;
}

export type GuideStatus = 'needsAnswer' | 'toCheck' | 'needsFix' | 'answered' | 'optional';

export interface GuideItem {
  id: string;
  question: Question;
  status: GuideStatus;
  /** Id of the listed question whose answer reveals this one, when it is listed. */
  parentId?: string;
  /** True when it is listed under a parent (its condition reads that parent). */
  revealed: boolean;
}

export interface GuideCounts {
  answered: number;
  toCheck: number;
  /** Questions that still need the person: unanswered required ones and answered-but-invalid ones. */
  needed: number;
}

export interface Guide {
  items: GuideItem[];
  /** First question that needs an answer, needs a fix or has a suggestion to check; none when done. */
  nextId?: string;
  counts: GuideCounts;
  /** Nothing needs the person and at least one question is listed. Optional questions never block. */
  allDone: boolean;
}

const EMPTY: Facts = { answered: false, suggestion: false, required: false, invalid: false };

/** R2. A suggestion to check wins over the other states, since checking it settles them. */
export function statusOf(facts: Facts): GuideStatus {
  if (facts.suggestion) return 'toCheck';
  if (facts.answered) return facts.invalid ? 'needsFix' : 'answered';
  return facts.required ? 'needsAnswer' : 'optional';
}

/** R5: only an answered, valid question without a suggestion may fold to one line. */
export function canFold(status: GuideStatus): boolean {
  return status === 'answered';
}

const needsPerson = (s: GuideStatus): boolean => s === 'needsAnswer' || s === 'toCheck' || s === 'needsFix';

/** The first listed question whose condition reads another listed question (found from the condition, never by id). */
function parentOf(q: Question, listed: ReadonlySet<string>): string | undefined {
  if (q.visibleWhen === undefined) return undefined;
  for (const ref of collectRefs(q.visibleWhen)) {
    if ('answer' in ref && ref.answer !== q.id && listed.has(ref.answer)) return ref.answer;
  }
  return undefined;
}

/**
 * R1 to R3. `questions` are the visible questions in the view's order. A revealed question is listed directly
 * after its parent (after the parent's earlier revealed questions, in view order); the rest keep view order.
 */
export function buildGuide(questions: readonly Question[], facts: Readonly<Record<string, Facts | undefined>>): Guide {
  const listed = new Set(questions.map((q) => q.id));
  const parents = new Map<string, string>();
  const kids = new Map<string, Question[]>();
  for (const q of questions) {
    const p = parentOf(q, listed);
    if (p === undefined) continue;
    parents.set(q.id, p);
    kids.set(p, [...(kids.get(p) ?? []), q]);
  }
  const items: GuideItem[] = [];
  const seen = new Set<string>();
  const place = (q: Question): void => {
    if (seen.has(q.id)) return;
    seen.add(q.id);
    const parentId = parents.get(q.id);
    items.push({ id: q.id, question: q, status: statusOf(facts[q.id] ?? EMPTY), revealed: parentId !== undefined, ...(parentId !== undefined ? { parentId } : {}) });
    for (const k of kids.get(q.id) ?? []) place(k);
  };
  for (const q of questions) if (!parents.has(q.id)) place(q);
  // A cycle of conditions has no root; keep those questions rather than lose them.
  for (const q of questions) place(q);

  const counts: GuideCounts = { answered: 0, toCheck: 0, needed: 0 };
  for (const i of items) {
    if (i.status === 'answered') counts.answered += 1;
    else if (i.status === 'toCheck') counts.toCheck += 1;
    else if (i.status === 'needsAnswer' || i.status === 'needsFix') counts.needed += 1;
  }
  const next = items.find((i) => needsPerson(i.status));
  return { items, ...(next ? { nextId: next.id } : {}), counts, allDone: items.length > 0 && next === undefined };
}

/**
 * R5, R6. The folded set after a settle point: every foldable question is folded, which also closes a question
 * the person opened with Change. A settle that comes while the cursor is in the list is deferred (the same set
 * is returned) unless it is Go to next question.
 */
export function settleFolds(current: ReadonlySet<string>, guide: Guide, opts: { cursorInList: boolean; goToNext?: boolean }): ReadonlySet<string> {
  if (opts.cursorInList && opts.goToNext !== true) return current;
  return new Set(guide.items.filter((i) => canFold(i.status)).map((i) => i.id));
}

/** Change: open one folded question until the next settle. */
export function unfold(current: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(current);
  next.delete(id);
  return next;
}
