// Pure grouping of a view's visible questions into pages (paged) or sections (sectioned).
import type { Question, Section } from '@intake/shared/definitions/types';

/** `question`: one per page. `pageGroup`: consecutive questions that share a pageGroup are one page. */
export function pagedChunks(questions: readonly Question[], chunkBy: 'question' | 'pageGroup'): Question[][] {
  const chunks: Question[][] = [];
  for (const q of questions) {
    const last = chunks[chunks.length - 1];
    if (chunkBy === 'pageGroup' && q.pageGroup !== undefined && last?.[0]?.pageGroup === q.pageGroup) last.push(q);
    else chunks.push([q]);
  }
  return chunks;
}

export interface SectionGroup {
  section: Section;
  questions: Question[];
}

/** Sections in definition order that have at least one of these questions. */
export function sectionGroups(questions: readonly Question[], sections: readonly Section[]): SectionGroup[] {
  const ordered = [...sections].sort((a, b) => a.order - b.order);
  return ordered
    .map((section) => ({ section, questions: questions.filter((q) => q.sectionId === section.id) }))
    .filter((g) => g.questions.length > 0);
}

/** Split into runs of at most `size` (the "4 to 5 per visible chunk" rule). */
export function runsOf<T>(items: readonly T[], size: number): T[][] {
  const n = Math.max(1, size);
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += n) out.push(items.slice(i, i + n));
  return out;
}

/**
 * The short name of a step in the step bar, from the definition: the first question's label with the
 * "(optional)" and the closing punctuation taken off, cut at a word boundary. The whole label is `full`.
 */
export function stepName(chunk: readonly Question[], max = 28): { name: string; full: string } {
  const full = chunk[0]?.label ?? 'Questions';
  // The definition may give a short name (`shortLabel`); read it defensively so older definitions still work.
  const first = chunk[0];
  const short = first && 'shortLabel' in first && typeof first.shortLabel === 'string' ? first.shortLabel.trim() : '';
  if (short) return { name: short, full };
  const plain = full.replace(/\s*\((?:optional|required)\)\s*[.?]?\s*$/i, '').replace(/[\s.?:]+$/, '');
  if (plain.length <= max) return { name: plain, full };
  const cut = plain.slice(0, max + 1);
  const at = cut.lastIndexOf(' ');
  return { name: `${(at > 8 ? cut.slice(0, at) : plain.slice(0, max)).replace(/[\s,;:.-]+$/, '')}…`, full };
}

/**
 * The label a step shows in the step bar when it has room: the short name, and where `stepName` had to cut the
 * label (the "…"), the whole label instead, so a step is never written as half a question. The bar itself
 * decides whether the labels fit, and when they do not it writes the whole label of the current step.
 */
export function stepLabel(chunk: readonly Question[]): string {
  const { name, full } = stepName(chunk);
  return name.endsWith('…') ? full : name;
}
