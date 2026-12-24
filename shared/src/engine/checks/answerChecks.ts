// C2 Check before Send: the word layer (ARCH-ai-assistance §2.2). A pure, deterministic function: no AI, no network.
//
// "Did I answer No to something my own description says?" A check fires only when the requester answered the option that
// removes a domain (default `no`, or the question's `ai.negativeOptions`) AND their own text holds one of the question's cue
// phrases (`Question.cues`, data). Never on Yes or Unsure; a check never points toward an answer that removes a domain (D-74).
// Nothing here is keyed on a question id of any one definition.

import type { AnswerValue, Definition, OptionId, Question, QuestionId } from '../../definitions/types.ts';
import { effectiveAnswers } from '../answers/effective.ts';
import { normalize, stem, STOPWORDS, tokenize } from '../text/index.ts';

/** At most this many checks are returned (L2.4: few chunks). */
export const MAX_ANSWER_CHECKS = 3;

/** How many words before a cue phrase are searched for a negation word. */
export const NEGATION_WINDOW = 5;

/** Words that may stand between a cue phrase and a negator that follows it ("Patient data IS NOT used", "will never be"). */
const AUXILIARIES: ReadonlySet<string> = new Set(['is', 'are', 'was', 'were', 'be', 'been', 'will', 'would', 'does', 'do', 'did', 'can', 'could', 'should', 'may', 'might', 'has', 'have', 'had']);

/** True when a negator follows the phrase straight away, after at most two auxiliary words, in the same clause ("data is not used"). */
function negatedAfter(words: readonly string[], from: number): boolean {
  for (let i = from; i < words.length && i < from + 3; i++) {
    const w = words[i]!;
    if (NEGATORS.has(w)) return true;
    if (!AUXILIARIES.has(w)) return false;
  }
  return false;
}

/** Stands for a clause boundary (colon, "but", "however", "although") in the word list; never part of a phrase. */
const CLAUSE_BREAK = 'xclausebreakx';
/** Stands for a comma, semicolon or line break. */
const LIST_BREAK = 'xlistbreakx';
/** Stands for a bracket. */
const BRACKET = 'xbracketx';
const isBreak = (w: string | undefined): boolean => w === CLAUSE_BREAK || w === LIST_BREAK || w === BRACKET;
const isSeparator = (w: string | undefined): boolean => w === LIST_BREAK || w === BRACKET || w === 'or' || w === 'and' || w === 'nor';

/** The words before a phrase (at most NEGATION_WINDOW, in its clause, no break between) as [from, start). `stopAtAnd` ends the reach at "and". */
function windowFrom(words: readonly string[], start: number, stopAtAnd: boolean): number {
  let from = start;
  while (from > 0 && start - from < NEGATION_WINDOW && !isBreak(words[from - 1]) && !(stopAtAnd && words[from - 1] === 'and')) from--;
  return from;
}

// WHY TWO NEGATION FUNCTIONS. Whether a cue phrase sits in a negated clause is asked by two callers whose safe mistakes are opposite.
// The requester's check before Send (`surelyNegated`) may only stay quiet when the negation is certain: a wrong check is one extra
// question, a missed one lets a wrong "No" through, so in doubt the phrase is NOT negated and the check is raised. It has NO list
// exception on purpose: a short list ("No A, B or C is stored") and a new clause of up to four words ("Staff have no tool, they email
// A or B") look the same without a list of verbs, and a missed mention is worse than an extra question, so a true list raises too.
// The AI evidence rule (`possiblyNegated`, behind `unnegatedTermIn`) may only accept a quote that is certainly a real statement: an
// accepted quote can add a domain, so in doubt the phrase IS negated and the quote is refused. It is the union of the original window
// rule, the any-earlier-item list rule, the plain-list rule and `surelyNegated`, so it never accepts what the other would refuse. The
// plain-list rule lives only here: it can only make that caller stricter.

/**
 * The original rule: a negator up to NEGATION_WINDOW words before the phrase in the same clause (a comma, bracket, colon or "but"
 * ends it; "or" and "and" do not), or straight after it ("data is not used").
 */
function negatedByWindow(words: readonly string[], start: number, end: number): boolean {
  return words.slice(windowFrom(words, start, false), start).some((w) => NEGATORS.has(w)) || negatedAfter(words, end + 1);
}

/** The loose list rule: any of the (up to 4) short items before the phrase's own item, across commas, "or" and "and", holds a negator. */
function negatedByEarlierItem(words: readonly string[], start: number): boolean {
  const ITEMS = 4;
  const ITEM_WORDS = 6;
  let i = start - 1;
  while (i >= 0 && !isSeparator(words[i]) && words[i] !== CLAUSE_BREAK) i--; // the phrase's own item
  for (let n = 0; n < ITEMS && i >= 0 && words[i] !== CLAUSE_BREAK; n++) {
    while (i >= 0 && isSeparator(words[i])) i--;
    let count = 0;
    let negator = false;
    while (i >= 0 && !isSeparator(words[i]) && words[i] !== CLAUSE_BREAK && count < ITEM_WORDS) {
      if (NEGATORS.has(words[i]!)) negator = true;
      i--;
      count++;
    }
    if (negator) return true;
    if (count >= ITEM_WORDS) return false;
  }
  return false;
}

const LIST_VERBS: ReadonlySet<string> = new Set(['use', 'store', 'collect', 'need', 'include', 'contain', 'send', 'share']);
const LIST_ITEM_WORDS = 4;

/** Where the items of a list start when a list-heading negation sits at words[p]: after "no", "without", "not any", "do(es) not <verb>". */
function listStartAfter(words: readonly string[], p: number): number {
  const w = words[p];
  if (w === 'no' || w === 'without') return p + 1;
  if (w === 'not' && words[p + 1] === 'any') return p + 2;
  if (w === 'not' && (words[p - 1] === 'do' || words[p - 1] === 'does') && LIST_VERBS.has(words[p + 1] ?? '')) return p + 2;
  return -1;
}

/**
 * A plain list headed directly by the negator: "No A, B or C", "without A, B or C", "does not use A, B or C". Items are at most 4 words
 * (the last may carry a short tail: "C is stored"), separated by commas, with "or"/"nor" before the last item. "And" never makes a negated
 * list, and a bracket inside ends it. The list runs to the end of the clause.
 */
function negatedByPlainList(words: readonly string[], start: number): boolean {
  let from = start;
  while (from > 0 && words[from - 1] !== CLAUSE_BREAK && words[from - 1] !== BRACKET) from--;
  let to = start;
  while (to < words.length && words[to] !== CLAUSE_BREAK && words[to] !== BRACKET) to++;
  for (let p = from; p < start; p++) {
    const first = listStartAfter(words, p);
    if (first < 0 || first > start) continue;
    const items: { w: number; viaOr: boolean; at: number }[] = [];
    let ok = true;
    let sepOr = false;
    let open = false;
    for (let i = first; i < to && ok; i++) {
      const w = words[i]!;
      if (w === 'and') ok = false;
      else if (w === LIST_BREAK || w === 'or' || w === 'nor') {
        open = false;
        if (w !== LIST_BREAK) sepOr = true;
      } else {
        if (!open) {
          items.push({ w: 0, viaOr: sepOr, at: i });
          open = true;
          sepOr = false;
        }
        items[items.length - 1]!.w++;
      }
    }
    if (!ok || items.length < 2 || !items[items.length - 1]!.viaOr || items.some((it) => it.w > LIST_ITEM_WORDS)) continue;
    const mine = items.findIndex((it, k) => it.at <= start && (k === items.length - 1 || items[k + 1]!.at > start));
    if (mine >= 0) return true;
  }
  return false;
}

/** The requester's check: true only when the phrase is surely negated (rule (a): a negator in the short window or straight after). In doubt: false, so the check is raised. */
function surelyNegated(words: readonly string[], start: number, end: number): boolean {
  return words.slice(windowFrom(words, start, true), start).some((w) => NEGATORS.has(w)) || negatedAfter(words, end + 1);
}

/** The AI evidence rule: true when the phrase is possibly negated. In doubt: true, so the quote is refused. */
function possiblyNegated(words: readonly string[], start: number, end: number): boolean {
  return negatedByWindow(words, start, end) || negatedByEarlierItem(words, start) || negatedByPlainList(words, start) || surelyNegated(words, start, end);
}

export interface AnswerCheck {
  /** The routing question the requester answered. */
  readonly questionId: QuestionId;
  /** The requester's answer (an option id, e.g. 'no'). */
  readonly answer: OptionId;
  /** What the cue points toward (the cue's `suggests`, e.g. 'yes'). */
  readonly suggested: OptionId;
  /** The cue phrase that matched, as written in the definition. */
  readonly phrase: string;
  /** The sentence of the requester's own text holding the phrase, word for word (a substring of that answer). */
  readonly quote: string;
  /** The text question the quote comes from. */
  readonly sourceQuestionId: QuestionId;
  /**
   * Always false for a check the word layer raises: a phrase inside a negated clause ("no", "not", "never", "without", ... just before it,
   * or right after it in the same clause) raises nothing (QA M1). Kept so records and screens written before that still read.
   */
  readonly negatedNearby: boolean;
}

const NEGATORS: ReadonlySet<string> = new Set(['no', 'not', 'never', 'without', 'none', 'nor', 'neither', 'cannot', 'nothing', 'non']);

const TEXT_TYPES: ReadonlySet<string> = new Set(['shortText', 'longText']);

/** The requester's own text questions: request scope, text type, never an excluded one. */
function isSearchedText(q: Question): boolean {
  return TEXT_TYPES.has(q.type) && q.scope !== 'door' && q.aiExcluded !== true;
}

/** The option id an answer stands for, for the two single-choice shapes; undefined otherwise. */
export function answerOptionId(q: Question, value: AnswerValue | undefined): OptionId | undefined {
  if (q.type === 'yesNo') return typeof value === 'boolean' ? (value ? 'yes' : 'no') : undefined;
  if (q.type === 'singleChoice') return typeof value === 'string' && value !== '' ? value : undefined;
  return undefined;
}

/** The options of a question that remove a domain: the question's `ai.negativeOptions`, else only `no`. */
export const removingOptions = (q: Pick<Question, 'ai'>): readonly OptionId[] => q.ai?.negativeOptions ?? ['no'];

/**
 * The requester's own text answers, in question order, as the word layer reads them (hidden questions left out, blank answers
 * left out). The AI layer reads the same list, so a quote found by either is a substring of one of these answers.
 */
export function descriptionTexts(
  def: Pick<Definition, 'questions'>,
  answers: Readonly<Record<string, AnswerValue | undefined>>,
): { questionId: QuestionId; text: string }[] {
  const clean: Record<string, AnswerValue> = {};
  for (const [k, v] of Object.entries(answers)) if (v !== undefined && v !== null) clean[k] = v;
  const effective = effectiveAnswers(def, clean);
  const texts: { questionId: QuestionId; text: string }[] = [];
  for (const q of def.questions) {
    const v = effective[q.id];
    if (isSearchedText(q) && typeof v === 'string' && v.trim() !== '') texts.push({ questionId: q.id, text: v });
  }
  return texts;
}

/** Split into sentences, keeping each as the exact substring of the text (trimmed). */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/[\r\n]+/)) {
    for (const part of line.split(/(?<=[.!?]+)\s+/u)) {
      const s = part.trim();
      if (/[\p{L}\p{N}]/u.test(s)) out.push(s);
    }
  }
  return out;
}

interface Stemmed { readonly stem: string; readonly wordIndex: number }

function sentenceWords(sentence: string): { words: string[]; tokens: Stemmed[] } {
  const words = normalize(sentence.replace(/[\r\n]+/g, ','))
    .replace(/n't\b/g, ' not')
    .replace(/[,;]/g, ` ${LIST_BREAK} `)
    .replace(/[()]/g, ` ${BRACKET} `)
    .replace(/:|\b(?:but|however|although|though)\b/g, ` ${CLAUSE_BREAK} `)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== '');
  const tokens: Stemmed[] = [];
  words.forEach((w, wordIndex) => {
    if (!isBreak(w) && !STOPWORDS.has(w)) tokens.push({ stem: stem(w), wordIndex });
  });
  return { words, tokens };
}

interface Hit { readonly phrase: string; readonly length: number; readonly negated: boolean }

/**
 * The best cue phrase found in a sentence (most tokens; ties: earlier in the cue list), or undefined. A phrase can occur more than
 * once ("We will not store names, but nurses can see patient names"): every occurrence is judged and one outside a negated clause
 * wins over one inside it, so a later plain mention is never hidden by an earlier negated one.
 */
function matchInSentence(sentence: string, phrases: readonly { phrase: string; stems: string[] }[]): Hit | undefined {
  const { words, tokens } = sentenceWords(sentence);
  let best: Hit | undefined;
  for (const { phrase, stems } of phrases) {
    let found: Hit | undefined;
    for (let i = 0; i + stems.length <= tokens.length; i++) {
      if (!stems.every((s, k) => tokens[i + k]!.stem === s)) continue;
      const start = tokens[i]!.wordIndex;
      const end = tokens[i + stems.length - 1]!.wordIndex;
      const negated = surelyNegated(words, start, end);
      if (found === undefined || (found.negated && !negated)) found = { phrase, length: stems.length, negated };
      if (!negated) break;
    }
    if (found === undefined) continue;
    const better = best === undefined || (best.negated && !found.negated) || (best.negated === found.negated && found.length > best.length);
    if (better) best = found;
  }
  return best;
}

/**
 * The first of `terms` (plain words or phrases, matched whole-word and case-insensitive, plural -s ignored) that `sentence` holds outside a
 * negated clause, by the same negation rule as the checks above ("no", "not", "never", "without"... just before it or right after it).
 * Undefined when none does. Used for the evidence terms of a criterion (`DomainCriterion.evidenceTerms`).
 */
export function unnegatedTermIn(sentence: string, terms: readonly string[]): string | undefined {
  const { words, tokens } = sentenceWords(sentence);
  for (const term of terms) {
    const stems = tokenize(term);
    if (stems.length === 0) continue;
    // Every occurrence is judged: one outside a negated clause is enough.
    for (let i = 0; i + stems.length <= tokens.length; i++) {
      if (!stems.every((s, k) => tokens[i + k]!.stem === s)) continue;
      const start = tokens[i]!.wordIndex;
      const end = tokens[i + stems.length - 1]!.wordIndex;
      if (!possiblyNegated(words, start, end)) return term;
    }
  }
  return undefined;
}

/**
 * The contradictions between the requester's routing answers and their own text, in question order, at most 3.
 * `answers` are the working answers (hidden questions are ignored, as everywhere an answer is read).
 */
export function answerChecks(
  def: Pick<Definition, 'questions'>,
  answers: Readonly<Record<string, AnswerValue | undefined>>,
): AnswerCheck[] {
  const clean: Record<string, AnswerValue> = {};
  for (const [k, v] of Object.entries(answers)) if (v !== undefined && v !== null) clean[k] = v;
  const effective = effectiveAnswers(def, clean);

  const texts = descriptionTexts(def, answers);
  if (texts.length === 0) return [];
  const sentences = texts.flatMap((t) => splitSentences(t.text).map((quote) => ({ questionId: t.questionId, quote })));

  const out: AnswerCheck[] = [];
  for (const q of def.questions) {
    if (out.length >= MAX_ANSWER_CHECKS) break;
    const cues = q.cues;
    if (!cues || cues.phrases.length === 0) continue;
    const answer = answerOptionId(q, effective[q.id]);
    if (answer === undefined) continue;
    const removing = removingOptions(q);
    if (!removing.includes(answer) || removing.includes(cues.suggests) || answer === cues.suggests) continue;

    const phrases = cues.phrases
      .map((phrase) => ({ phrase, stems: tokenize(phrase) }))
      .filter((p) => p.stems.length > 0);
    for (const s of sentences) {
      const hit = matchInSentence(s.quote, phrases);
      // A phrase in a negated clause says the thing will not happen: it is no sign that the answer is wrong (QA M1).
      if (!hit || hit.negated) continue;
      out.push({
        questionId: q.id, answer, suggested: cues.suggests, phrase: hit.phrase,
        quote: s.quote, sourceQuestionId: s.questionId, negatedNearby: false,
      });
      break;
    }
  }
  return out;
}
