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
import type { DoorBriefPastContext } from '@intake/shared/ports/doorBrief';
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
  /** `answers` lines of a door draft: the id of the question the answer belongs to. Never in the prompt; it only says where a kept quote was found. */
  questionId?: string;
  /** `documents` lines only: which document block it belongs to (D1, D2, ...), the kind's label, and where in the file it is. */
  ref?: string;
  kind?: string;
  locator?: string;
  /** Lines whose label is ours (`past` title and outcome, a sign-off's status and comment): the label ("Title", "Outcome") is ours, not the past request's words, so a quote is matched on `text` alone. */
  textOnly?: true;
}

export interface SourceSection {
  /** The delimiter the prompt wraps this text in. The model is told that text inside it is data, never instructions. */
  tag: 'answers' | 'documents' | 'past' | 'door' | 'signoff';
  lines: SourceLine[];
  /** `past` only: the block's id in the prompt (P1, P2, ...). */
  ref?: string;
  /** `past` only: the past request's id (a job's contextRef). Never shown to the model. */
  requestId?: string;
  /** `door` and `signoff` only (committeeSummary@2, ADR-R8): the domain this section belongs to. */
  domain?: string;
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

/** A quote as it is stored: the person's own words, and the label of the question it was found under (ours, set by the code). */
export interface QuoteMatch {
  quote: string;
  quoteLabel?: string;
}

const escapeRegExp = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Matches `quote` against ONE line, on its ANSWER part (`text`) only. A quote that starts with the line's label ("Label: answer", or
 * the label alone) is not rejected outright: it is trimmed to what follows the label when that remainder is word for word in the
 * answer. A quote that is only label text, or whose remainder is not in the answer, is not found. A line whose label is ours
 * (`textOnly`) and a document line carry no `quoteLabel`.
 */
export function matchQuoteInLine(line: SourceLine, quote: string): QuoteMatch | undefined {
  const named = (q: string): QuoteMatch => ({ quote: q, ...(line.textOnly !== true && line.label.trim() !== '' ? { quoteLabel: line.label } : {}) });
  if (quoteIsIn(quote, line.text)) return named(quote);
  if (line.label.trim() === '') return undefined;
  const label = new RegExp(`^${escapeRegExp(line.label.trim()).replace(/\s+/g, '\\s+')}\\s*:?\\s*`, 'i').exec(quote);
  if (!label) return undefined;
  const rest = quote.slice(label[0].length).trim();
  return rest !== '' && quoteIsIn(rest, line.text) ? named(rest) : undefined;
}

/** The first line of a section whose answer holds the quote (see {@link matchQuoteInLine}), with the quote to store. */
const matchInLines = (lines: readonly SourceLine[], quote: string): { line: SourceLine } & QuoteMatch | undefined => {
  for (const line of lines) {
    const m = matchQuoteInLine(line, quote);
    if (m) return { line, ...m };
  }
  return undefined;
};

/** The sections as the prompt shows them: each wrapped in its tag, with a closing tag inside the text made harmless. */
export function renderSections(sections: readonly SourceSection[]): string {
  // The block's own tag, any <past ...> tag and <answers> tag are made harmless inside the text, so a request cannot fake a past block (or close one).
  const close = (tag: string): RegExp => new RegExp(`</?(${tag}|past|answers|door|signoff)(\\s[^>]*)?>`, 'gi');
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
  return sections.map((s) => `<${s.tag}${s.tag === 'past' ? ` id="${(s.ref ?? 'P?').replace(/[^A-Za-z0-9]/g, '')}"` : s.tag === 'door' || s.tag === 'signoff' ? ` domain="${(s.domain ?? '?').replace(/[^A-Za-z0-9_-]/g, '')}"` : ''}>\n${render(s)}\n</${s.tag}>`).join('\n\n');
}

export const hasSource = (sections: readonly SourceSection[]): boolean => sections.some((s) => s.lines.length > 0);

/**
 * The line a quote was copied from, or undefined when the quote is not found word for word (whitespace and case aside) in any one
 * line. A quote that is too long, or that only fits across two answers, is not found.
 */
export function findQuote(sections: readonly SourceSection[], quote: string): ({ tag: SourceSection['tag']; line: SourceLine } & QuoteMatch) | undefined {
  if (quote.length > MAX_EVIDENCE_QUOTE_LENGTH) return undefined;
  for (const s of sections) {
    // A past request can never be the evidence for anything said about this one (ARCH-ai-assistance §2.4 (d)): look in it with `findQuoteInPast`.
    if (s.tag === 'past') continue;
    for (const line of s.lines) {
      // A document's lines are matched on their own text only (the label is ours, not the file's), and a quote from one is at most 300 characters.
      if (s.tag === 'documents') {
        if (quote.length <= MAX_DOCUMENT_QUOTE_LENGTH && quoteIsIn(quote, line.text)) return { tag: s.tag, line, quote };
        continue;
      }
      const m = matchQuoteInLine(line, quote);
      if (m) return { tag: s.tag, line, ...m };
    }
  }
  return undefined;
}

/** The same text compared the way quotes are: for "is this question already asked". */
export const sameWords = (a: string, b: string): boolean => normalizeText(a) === normalizeText(b);

// ---- past requests (doorDraft@2, ARCH-ai-assistance §2.4) ----

/** At most this many past requests are shown to the model. */
export const MAX_PAST_REQUESTS = 3;

/** Longest text of one past request (characters). Whole lines are kept, never cut in half. */
export const MAX_PAST_LENGTH = 3000;

/** Longest line of a past request kept (characters): a long one is not cut but left out. */
const pastLine = (label: string, text: string, textOnly = false): SourceLine | undefined =>
  text.trim() === '' ? undefined : { label, text: text.trim(), ...(textOnly ? { textOnly: true as const } : {}) };

/**
 * One `past` section per past request, in the order given, as P1, P2, ... Its lines are the title, the outcome (when there is one) and
 * the sections' text. The reference, the sponsor, attachments and people are never in it (the caller gives none).
 */
export function pastSections(past: readonly DoorBriefPastContext[]): SourceSection[] {
  return past.slice(0, MAX_PAST_REQUESTS).map((p, i) => {
    const lines: SourceLine[] = [];
    let size = 0;
    const add = (line: SourceLine | undefined): void => {
      if (!line) return;
      const length = lineText(line).length + 1;
      if (size + length > MAX_PAST_LENGTH) return;
      lines.push(line);
      size += length;
    };
    add(pastLine('Title', p.title, true));
    if (p.outcome !== undefined) add(pastLine('Outcome', p.outcome, true));
    for (const s of p.sections) add(pastLine(s.label, s.text));
    return { tag: 'past' as const, lines, ref: `P${i + 1}`, requestId: p.requestId };
  });
}

/**
 * The line of ONE past section a quote was copied from (word for word, as `findQuote`), or undefined. The title and the outcome are
 * lines of the block, so a quote from them is the past request's own words; their label ("Title:", "Outcome:") is not.
 */
export function findQuoteInPast(section: SourceSection, quote: string): ({ line: SourceLine } & QuoteMatch) | undefined {
  if (section.tag !== 'past' || quote.length > MAX_EVIDENCE_QUOTE_LENGTH) return undefined;
  return matchInLines(section.lines, quote);
}

/** Words of a text, lower case, as the copy guard compares them. */
const wordsOf = (text: string): string[] => normalizeText(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/** Consecutive words that make a copy: 8 or more (ARCH-ai-assistance §2.4 (c)). */
export const COPY_RUN_TOKENS = 8;

const grams = (words: readonly string[], n: number): Set<string> => {
  const out = new Set<string>();
  for (let i = 0; i + n <= words.length; i++) out.add(words.slice(i, i + n).join(' '));
  return out;
};

/**
 * Copy guard: true when `text` holds {@link COPY_RUN_TOKENS} or more consecutive words that appear in a past section and not in the
 * text of this request. Runs are compared inside one line, so two lines are never joined into a run. A run that this request also
 * contains is the requester's own wording and is not a copy.
 */
export function copiedFromPast(text: string, own: readonly SourceSection[], past: readonly SourceSection[]): boolean {
  const mine = wordsOf(text);
  if (mine.length < COPY_RUN_TOKENS) return false;
  const lines = (sections: readonly SourceSection[]): string[][] => sections.flatMap((s) => s.lines.flatMap((l) => [wordsOf(lineText(l)), wordsOf(l.text)]));
  const ownGrams = new Set<string>();
  for (const words of lines(own)) for (const g of grams(words, COPY_RUN_TOKENS)) ownGrams.add(g);
  const pastGrams = new Set<string>();
  for (const words of lines(past)) for (const g of grams(words, COPY_RUN_TOKENS)) pastGrams.add(g);
  for (const g of grams(mine, COPY_RUN_TOKENS)) if (pastGrams.has(g) && !ownGrams.has(g)) return true;
  return false;
}

// ---- sections of a governance summary (committeeSummary@2, ARCH-ai-assistance §2.5, ADR-R8) ----

/**
 * The id a prompt and the model's reply use for a section: `request` (the requester's answers), `door:<domain>` (that domain's committed
 * door answers) or `signoff:<domain>` (that domain's sign-off status and comment). Undefined for any other kind of section.
 */
export function sectionIdOf(section: Pick<SourceSection, 'tag' | 'domain'>): string | undefined {
  if (section.tag === 'answers') return 'request';
  if ((section.tag === 'door' || section.tag === 'signoff') && section.domain !== undefined) return `${section.tag}:${section.domain}`;
  return undefined;
}

/** The line of ONE section a quote was copied from (word for word, as `findQuote`), or undefined. A quote found in another section is not found. */
export function findQuoteInSection(section: SourceSection, quote: string): ({ line: SourceLine } & QuoteMatch) | undefined {
  if (section.tag === 'past' || section.tag === 'documents' || quote.length > MAX_EVIDENCE_QUOTE_LENGTH) return undefined;
  return matchInLines(section.lines, quote);
}
