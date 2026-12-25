/**
 * What an answer changed on the check page does, worked out from the answers alone (ARCH-all-screens screen 6, ADR-S3). Pure: the
 * shared engine runs on the answers a person has now and on the ones they had before the change, exactly as the server runs it at Send
 * (`computeRouting` over `effectiveAnswers`). It says only what the rules say; what staff or AI may add later is not known here.
 */
import type { AnswerValue, DomainId, QuestionId } from '@intake/shared/definitions/types';
import { effectiveAnswers, isAnswered, resolveVisibility, sameValue, viewComplete } from '@intake/shared/engine/answers/index';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { decidingAnswers } from '@intake/shared/engine/routing/index';
import type { ErrorItem, FormDefinition } from '../renderer/types.ts';
import { formatAnswer } from '../fields/registry.ts';
import { joinNames } from './AppAddDomains.tsx';
import { summarizeRouting, type RoutingPreviewDefinition, type RoutingSummaryData } from './summarizeRouting.ts';

/** One answer that brings a domain in: "Hosted by the University: No". */
export interface WhereAnswer {
  questionId: QuestionId;
  /** The question's short name. */
  label: string;
  answer: string;
}

/** One IT domain the request goes to, and why. */
export interface WhereRow {
  domain: DomainId;
  label: string;
  /** The answers that decided it. */
  answers: WhereAnswer[];
  /** Set when it joins because of how many other domains there are (Project Management). */
  others?: number;
  /** It is no longer needed; it stays in its place only while its answer is still being changed there. */
  leaving?: true;
}

export interface WhereItGoes {
  rows: WhereRow[];
  summary: RoutingSummaryData;
  /** Every domain of the definition, in the order of its rules. Rows keep this order, so a line that joins or leaves moves no other. */
  order: DomainId[];
  /** How many IT domains the server will route; undefined while a missing answer leaves one undecided. */
  domainCount: number | undefined;
}

type Labelled = { id: string; label: string; shortLabel?: string | undefined };
export const shortName = (q: Labelled): string => q.shortLabel ?? q.label;

export function answerWords(def: Pick<FormDefinition, 'questions'>, id: QuestionId, value: AnswerValue | undefined): string {
  const q = def.questions.find((x) => x.id === id);
  return q && isAnswered(value) ? formatAnswer(q, value) : 'Not answered';
}

/** Where a request with these stored answers goes. A hidden question's answer never counts. */
export function whereItGoes(preview: RoutingPreviewDefinition, stored: AnswerMap): WhereItGoes {
  const answers = effectiveAnswers(preview, stored);
  const summary = summarizeRouting(preview, answers);
  const byId = new Map(preview.questions.map((q) => [q.id, q] as const));
  const rows = decidingAnswers(preview, answers).map((d): WhereRow => {
    const said = d.answers.map((a) => ({
      questionId: a.questionId,
      label: shortName(byId.get(a.questionId) ?? { id: a.questionId, label: a.label }),
      answer: answerWords(preview, a.questionId, answers[a.questionId]),
    }));
    return { domain: d.domain, label: d.label, answers: said, ...(d.byCount ? { others: d.byCount.domains.length } : {}) };
  });
  return { rows, summary, order: preview.routing.rules.map((r) => r.domain), domainCount: summary.determined ? summary.routedCount : undefined };
}

/** The domains a change brings in and drops. A domain that waits for a missing answer is in neither. */
export function domainChange(before: WhereItGoes, now: WhereItGoes): { joins: string[]; leaves: string[] } {
  const had = new Set(before.rows.map((r) => r.domain));
  const decidedNo = new Set(now.summary.notNeeded.map((n) => n.domain));
  return { joins: now.rows.filter((r) => !had.has(r.domain)).map((r) => r.label), leaves: before.rows.filter((r) => decidedNo.has(r.domain)).map((r) => r.label) };
}

/** "Now also Legal. No longer Data." Empty when it cannot be said yet: a question the change opened is still to be answered. */
export function changeWords({ joins, leaves }: { joins: readonly string[]; leaves: readonly string[] }, waiting: number): string {
  const words = [joins.length > 0 ? `Now also ${joinNames(joins)}.` : '', leaves.length > 0 ? `No longer ${joinNames(leaves)}.` : ''].filter(Boolean).join(' ');
  if (words !== '') return words;
  return waiting > 0 ? '' : 'It goes to the same places.';
}

/** The questions of the form that these answers show and the earlier ones did not, still without an answer, in the form's order. */
export function openedBy(def: FormDefinition, viewId: string, before: AnswerMap, now: AnswerMap, already: readonly QuestionId[] = []): QuestionId[] {
  const was = resolveVisibility(def, before).visible;
  const { visible } = resolveVisibility(def, now);
  const ids = def.views.find((v) => v.id === viewId)?.questionIds ?? [];
  return ids.filter((id) => visible.has(id) && !was.has(id) && (already.includes(id) || !isAnswered(now[id])));
}

/** Which of these questions Send still waits for (required and blank, or not valid). */
export function stillMissing(def: FormDefinition, viewId: string, answers: AnswerMap, ids: readonly QuestionId[]): ErrorItem[] {
  return viewComplete(def, viewId, answers)
    .missing.filter((m) => ids.includes(m.questionId))
    .map((m) => ({ questionId: m.questionId, label: m.label, message: m.message, reason: m.reason }));
}

/** What Undo writes: every question changed since, back to the answer it had. */
export function undoOf(before: AnswerMap, now: AnswerMap, changed: readonly QuestionId[]): [QuestionId, AnswerValue | undefined][] {
  return changed.filter((id) => !sameValue(before[id], now[id])).map((id) => [id, before[id]]);
}

/** The place an answer is being changed: the domain it stands under, and its line there. */
export interface Pin {
  domain: DomainId;
  label: string;
  questionId: QuestionId;
  /** Where the line stood when it was opened. */
  lineIndex: number;
}

/** The rows, with the line that is being changed kept in its place although its answer no longer brings the domain in. */
export function keepPinned({ rows, order }: Pick<WhereItGoes, 'rows' | 'order'>, pin: Pin | undefined, line: WhereAnswer | undefined): WhereRow[] {
  if (!pin || !line) return [...rows];
  const at = rows.findIndex((r) => r.domain === pin.domain);
  const row = rows[at];
  if (!row) {
    const gone: WhereRow = { domain: pin.domain, label: pin.label, answers: [line], leaving: true };
    return [...rows, gone].sort((a, b) => order.indexOf(a.domain) - order.indexOf(b.domain));
  }
  if (row.answers.some((a) => a.questionId === pin.questionId)) return [...rows];
  const answers = [...row.answers];
  answers.splice(Math.min(pin.lineIndex, answers.length), 0, line);
  return rows.map((r, i) => (i === at ? { ...row, answers } : r));
}
