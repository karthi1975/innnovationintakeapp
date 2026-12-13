// The text the staff tasks (domainScore, committeeSummary, followUps) work from, and the rules for what may reach the model.
//
// A source is a list of SECTIONS, each a tag and the lines of one kind of text. Today there is one, `answers`: the request's own
// answers, one "question: answer" line each. A later task adds a `documents` section (D-59, domainScore only) by appending another
// section to the same list: building the prompt, wrapping the untrusted text and verifying quotes all work over the list.
//
// Never sent: an answer to a question marked `aiExcluded`, an answer to a person question, anything that names the submitter, a
// file. A quote the model gives is kept only when it is found word for word in ONE line of a section (its source answer).
import type { AnswerValue, Definition, Question } from '@intake/shared/definitions/types';
import { effectiveAnswers, isAnswered } from '@intake/shared/engine/answers/index';
import { formatAnswerText } from '@intake/shared/engine/doors/index';
import type { StoredFollowUp } from '@intake/shared/engine/workflow/index';
import { normalizeText, quoteIsIn } from './quotes.ts';

/** Longest source sent (characters), the same bound as a prefill narrative. Whole answers are kept, never cut in half. */
export const MAX_SOURCE_LENGTH = 20000;

/** Longest quote kept (characters). The prompts ask for less; this bounds what is stored and shown. */
export const MAX_EVIDENCE_QUOTE_LENGTH = 400;

/** Longest quote kept from a document (characters). */
export const MAX_DOCUMENT_QUOTE_LENGTH = 300;

export interface SourceLine {
  /** What a person recognises it by: the question's label. */
  label: string;
  text: string;
  /** `documents` lines only: which document block it belongs to (D1, D2, ...), the kind's label, and where in the file it is. */
  ref?: string;
  kind?: string;
  locator?: string;
}

export interface SourceSection {
  /** The delimiter the prompt wraps this text in. The model is told that text inside it is data, never instructions. */
  tag: 'answers' | 'documents';
  lines: SourceLine[];
}

/** May a question's text or answer reach the model at all? Never for `aiExcluded` and never for a person. */
export const mayReachModel = (q: Pick<Question, 'aiExcluded' | 'type'>): boolean => q.aiExcluded !== true && q.type !== 'person' && q.type !== 'approvedSponsor';

const lineText = (l: SourceLine): string => `${l.label}: ${l.text}`;

/**
 * The request's answers to the questions of `viewIds`, in form order, then the follow-ups the submitter has answered. Hidden
 * (not shown) questions are left out, as everywhere an answer is read. `answers` are the working values of the request.
 */
export function answersSection(
  def: Pick<Definition, 'questions' | 'views'>,
  answers: Readonly<Record<string, AnswerValue | undefined>>,
  followUps: readonly StoredFollowUp[],
  viewIds: readonly string[],
): SourceSection {
  const effective = effectiveAnswers(def, answers);
  const byId = new Map(def.questions.map((q) => [q.id, q]));
  const lines: SourceLine[] = [];
  const seen = new Set<string>();
  let size = 0;
  const add = (line: SourceLine): boolean => {
    const length = lineText(line).length + 1;
    if (size + length > MAX_SOURCE_LENGTH) return false;
    lines.push(line);
    size += length;
    return true;
  };
  outer: for (const viewId of viewIds) {
    for (const id of def.views.find((v) => v.id === viewId)?.questionIds ?? []) {
      const q = byId.get(id);
      if (!q || seen.has(id) || q.scope === 'door' || !mayReachModel(q)) continue;
      seen.add(id);
      const text = formatAnswerText(q, effective[id]);
      if (text === '') continue;
      if (!add({ label: q.label, text })) break outer;
    }
  }
  for (const f of followUps) {
    if (f.status !== 'sent' && f.status !== 'answered') continue;
    const value = answers[f.id];
    if (!isAnswered(value)) continue;
    const text = formatAnswerText({ type: f.type, options: f.options ? f.options.map((o) => ({ id: o.id, label: o.label })) : undefined }, value);
    if (text === '') continue;
    if (!add({ label: f.label, text })) break;
  }
  return { tag: 'answers', lines };
}

/** The sections as the prompt shows them: each wrapped in its tag, with a closing tag inside the text made harmless. */
export function renderSections(sections: readonly SourceSection[]): string {
  const close = (tag: string): RegExp => new RegExp(`</?${tag}>`, 'gi');
  // Inside a document block, text that looks like a block marker is made harmless, so a file cannot end its own block.
  const markers = /<<<|>>>/g;
  const render = (s: SourceSection): string => {
    if (s.tag !== 'documents') return s.lines.map((l) => lineText(l).replace(close(s.tag), ' ')).join('\n');
    const blocks: string[] = [];
    for (const ref of [...new Set(s.lines.map((l) => l.ref ?? 'D?'))]) {
      const lines = s.lines.filter((l) => (l.ref ?? 'D?') === ref);
      const kind = (lines[0]?.kind ?? 'document').replace(markers, ' ').replace(/\s+/g, '_');
      blocks.push(`<<<DOCUMENT ref=${ref} kind=${kind}>>>\n${lines.map((l) => l.text.replace(close(s.tag), ' ').replace(markers, ' ')).join('\n')}\n<<<END DOCUMENT ${ref}>>>`);
    }
    return blocks.join('\n');
  };
  return sections.map((s) => `<${s.tag}>\n${render(s)}\n</${s.tag}>`).join('\n\n');
}

export const hasSource = (sections: readonly SourceSection[]): boolean => sections.some((s) => s.lines.length > 0);

/**
 * The line a quote was copied from, or undefined when the quote is not found word for word (whitespace and case aside) in any one
 * line. A quote that is too long, or that only fits across two answers, is not found.
 */
export function findQuote(sections: readonly SourceSection[], quote: string): { tag: SourceSection['tag']; line: SourceLine } | undefined {
  if (quote.length > MAX_EVIDENCE_QUOTE_LENGTH) return undefined;
  for (const s of sections) {
    for (const line of s.lines) {
      // A document's lines are matched on their own text only (the label is ours, not the file's), and a quote from one is at most 300 characters.
      if (s.tag === 'documents') {
        if (quote.length <= MAX_DOCUMENT_QUOTE_LENGTH && quoteIsIn(quote, line.text)) return { tag: s.tag, line };
        continue;
      }
      if (quoteIsIn(quote, lineText(line)) || quoteIsIn(quote, line.text)) return { tag: s.tag, line };
    }
  }
  return undefined;
}

/** The same text compared the way quotes are: for "is this question already asked". */
export const sameWords = (a: string, b: string): boolean => normalizeText(a) === normalizeText(b);
