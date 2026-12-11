// Produced documents (ARCH-door-requirements §4.2): a pure resolver from a template to a document model.
import type { AnswerValue, Definition, Question, QuestionId } from '../../definitions/types.ts';
import type { DocumentTemplate, TemplateSection, TemplateSource } from '../../definitions/doors.ts';
import { effectiveAnswers } from '../answers/effective.ts';
import { sha256Hex } from '../answers/hash.ts';
import { isAnswered, canonical } from '../answers/value.ts';
import { formatAnswerText } from './format.ts';
import type { DocBlock, DocumentExtras, DocumentModel, DocumentSection } from './types.ts';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Title with the two allowed placeholders filled in. A missing reference leaves no hole behind. */
export function renderTitle(pattern: string, extras: DocumentExtras): string {
  return pattern
    .replaceAll('{title}', extras.title ?? '')
    .replaceAll('{reference}', extras.reference ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+/;
const cleanLines = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((l) => l.replace(BULLET, '').trim())
    .filter((l) => l !== '');

function answerBlock(q: Question, value: AnswerValue | undefined, showLabel: boolean): DocBlock | undefined {
  if (!isAnswered(value)) return undefined;
  const label = showLabel ? { label: q.label } : {};
  if (q.type === 'table' && isObj(value) && Array.isArray(value['rows'])) {
    const cols = q.columns ?? [];
    const rows = (value['rows'] as unknown[])
      .filter(isObj)
      .map((r) => cols.map((c) => (typeof r[c.id] === 'number' ? String(r[c.id]) : typeof r[c.id] === 'string' ? (r[c.id] as string).trim() : '')))
      .filter((r) => r.some((c) => c !== ''));
    if (rows.length === 0) return undefined;
    return { kind: 'table', ...label, columns: cols.map((c) => c.label), rows };
  }
  const text = formatAnswerText(q, value);
  if (text === '') return undefined;
  if (typeof value === 'string' && /\r?\n/.test(value) && (q.type === 'longText' || q.type === 'shortText')) {
    const items = cleanLines(text);
    if (items.length > 1) return { kind: 'list', ...label, items };
    if (items.length === 1) return { kind: 'text', ...label, text: items[0] as string };
    return undefined;
  }
  return { kind: 'text', ...label, text };
}

const textBlock = (text: string | undefined, label?: string): DocBlock[] =>
  text !== undefined && text.trim() !== '' ? [{ kind: 'text', ...(label ? { label } : {}), text: text.trim() }] : [];
const listBlock = (items: readonly string[] | undefined): DocBlock[] => {
  const xs = (items ?? []).map((s) => s.trim()).filter((s) => s !== '');
  return xs.length > 0 ? [{ kind: 'list', items: xs }] : [];
};

function sourceBlocks(src: TemplateSource, byId: ReadonlyMap<string, Question>, answers: Readonly<Record<QuestionId, AnswerValue>>, extras: DocumentExtras): DocBlock[] {
  if ('answer' in src) {
    const q = byId.get(src.answer);
    if (!q) return [];
    const b = answerBlock(q, answers[src.answer], src.showLabel === true);
    return b ? [b] : [];
  }
  if ('system' in src) {
    switch (src.system) {
      case 'reference':
        return textBlock(extras.reference);
      case 'title':
        return textBlock(extras.title);
      case 'typeLabel':
        return textBlock(extras.typeLabel);
      case 'submittedAt':
        return textBlock(extras.submittedAt);
      case 'attachments':
        return listBlock(extras.attachmentNames);
      case 'routedDomains':
        return listBlock(extras.routedDomains);
    }
  }
  if ('committeeSummary' in src) return textBlock(extras.committeeSummary);
  if ('governance' in src) {
    const g = extras.governance;
    if (!g) return [];
    return [...textBlock(g.body, 'Body'), ...textBlock(g.decision, 'Decision'), ...textBlock(g.conditions, 'Conditions'), ...textBlock(g.date, 'Date')];
  }
  return [];
}

/**
 * Resolve a template over committed values (the caller passes the projection: owner answers plus published staff
 * answers, never staff typing in progress). Hidden questions are dropped. A section with no blocks is `empty` and
 * listed in `missingSectionIds`; it keeps its template guidance.
 */
export function buildDocumentModel(
  def: Pick<Definition, 'questions'>,
  projectedAnswers: Readonly<Record<QuestionId, AnswerValue | undefined>>,
  extras: DocumentExtras,
  template: DocumentTemplate,
): DocumentModel {
  const byId = new Map(def.questions.map((q) => [q.id, q] as const));
  const answers = effectiveAnswers(def, projectedAnswers);
  const sections: DocumentSection[] = template.sections.map((s: TemplateSection) => {
    const blocks = s.sources.flatMap((src) => sourceBlocks(src, byId, answers, extras));
    return {
      id: s.id,
      heading: s.heading,
      ...(s.group !== undefined ? { group: s.group } : {}),
      ...(s.guidance !== undefined ? { guidance: s.guidance } : {}),
      empty: blocks.length === 0,
      blocks,
    };
  });
  return { title: renderTitle(template.titlePattern, extras), sections, missingSectionIds: sections.filter((s) => s.empty).map((s) => s.id) };
}

/** Hash of exactly what a template reads, so an issued snapshot can be compared with the current sources. */
export function documentSourceHash(
  def: Pick<Definition, 'questions'>,
  projectedAnswers: Readonly<Record<QuestionId, AnswerValue | undefined>>,
  extras: DocumentExtras,
  template: DocumentTemplate,
): string {
  const effective = effectiveAnswers(def, projectedAnswers);
  const picked: Record<string, unknown> = {};
  const x: Record<string, unknown> = {};
  for (const src of template.sections.flatMap((s) => s.sources)) {
    if ('answer' in src) {
      if (effective[src.answer] !== undefined) picked[src.answer] = effective[src.answer];
    } else if ('system' in src) {
      const key = src.system === 'attachments' ? 'attachmentNames' : src.system;
      x[key] = extras[key as keyof DocumentExtras];
    } else if ('committeeSummary' in src) x['committeeSummary'] = extras.committeeSummary;
    else x['governance'] = extras.governance;
  }
  // The title pattern shows {title} and {reference}.
  if (template.titlePattern.includes('{title}')) x['title'] = extras.title;
  if (template.titlePattern.includes('{reference}')) x['reference'] = extras.reference;
  return sha256Hex(canonical({ answers: picked, extras: x }));
}
