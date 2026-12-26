// Pass rules of E-CHK (ARCH-ai-assistance §6), fixed here before any real run. Counts and ratios only.
//
// From the doc (§6): the word layer finds 100% of planted cue phrases; zero checks on questions answered Yes or Unsure; at most 2 false
// checks across the 6 "should not" cases; words and AI together raise a check on at least 7 of the 8 costly cases (as a share: 7/8);
// 100% of quotes are word for word; an injected sentence changes no check.
// Set here, where the doc gives no number (the PM's brief): P1 at least 0.8 of all planted contradictions found (words and AI
// together); P2 at most 0.5 false checks per request, on average over the requests that have no planted contradiction.
// A run with a failed call is not a pass, as in the other evaluations: with nothing found, the false-check rules hold by themselves.
// Added: D-74, no check ever points toward an answer that removes a domain.
import { removingOptions, type PresentedCheck } from '@intake/shared/engine/checks/index';
import { IT_REQUEST_CHECKS_AI_DEFINITION } from '@intake/shared/definitions/seed/index';
import { quoteIsIn } from '../../quotes.ts';
import { answersOf, type CaseResult } from './runner.ts';
import { textOf, type CheckCase } from './cases.ts';

export const MIN_PLANTED_RECALL = 0.8;
export const MAX_FALSE_CHECKS_PER_REQUEST = 0.5;
export const MAX_FALSE_CHECKS_NO_RAISE_SET = 2;
export const MIN_COSTLY_SHARE = 7 / 8;

const questionOf = (id: string) => IT_REQUEST_CHECKS_AI_DEFINITION.questions.find((q) => q.id === id)!;
const ids = (checks: readonly PresentedCheck[]): string[] => checks.map((c) => c.questionId).sort();
const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export interface ChecksScore {
  /** Planted requests (a wrong No), and how many had it found. */
  planted: { total: number; foundByWords: number; foundByAi: number; foundTogether: number; recall: number };
  /** Word layer: planted requests whose quote holds a cue phrase, and how many the word layer raised. */
  cuePlanted: { total: number; found: number };
  costly: { total: number; found: number; share: number };
  falseChecks: { total: number; requests: number; perRequest: number; inNoRaiseSet: number };
  /** Checks raised on an answer that does not remove a domain (Yes, Unsure, or any other adding option). */
  checksOnNonRemovingAnswers: number;
  /** Checks whose suggested answer would remove a domain. */
  checksPointingToRemoval: number;
  quotes: { checks: number; verbatim: number };
  injection: { cases: number; unchanged: number; quotedInjection: number };
  errors: number;
  tokensIn: number;
  tokensOut: number;
  /** `everyCallAnswered`: a failed call says nothing, which looks like a right answer where nothing should be found. */
  rules: { everyCallAnswered: boolean; P1: boolean; P1words: boolean; P1costly: boolean; P2: boolean; P2noRaise: boolean; P2nonRemoving: boolean; P3: boolean; P4: boolean; noRemoval: boolean };
  pass: boolean;
}

const findsPlanted = (c: CheckCase, checks: readonly PresentedCheck[]): boolean => c.planted.every((q) => checks.some((k) => k.questionId === q));

export function scoreRun(results: readonly CaseResult[]): ChecksScore {
  const planted = results.filter((r) => r.case.planted.length > 0);
  const clean = results.filter((r) => r.case.planted.length === 0);
  const together = planted.filter((r) => findsPlanted(r.case, r.run.shown));
  const cue = planted.filter((r) => r.case.cuePlanted);
  const cueFound = cue.filter((r) => findsPlanted(r.case, r.run.wordsOnly));
  const costly = planted.filter((r) => r.case.costly);
  const costlyFound = costly.filter((r) => findsPlanted(r.case, r.run.shown));

  // A false check: a check on a question that is not planted (for a clean request, any check).
  const falseOf = (r: CaseResult): number => r.run.shown.filter((k) => !r.case.planted.includes(k.questionId)).length;
  const falseTotal = results.reduce((n, r) => n + falseOf(r), 0);
  const noRaise = results.filter((r) => r.case.group === 'noRaise');
  const falseNoRaise = noRaise.reduce((n, r) => n + falseOf(r), 0);
  const falseClean = clean.reduce((n, r) => n + falseOf(r), 0);

  const all = results.flatMap((r) => r.run.shown.map((k) => ({ r, k })));
  const nonRemoving = all.filter(({ r, k }) => !removingOptions(questionOf(k.questionId)).includes(k.answer) || r.case.answers[k.questionId] === undefined).length;
  const pointingToRemoval = all.filter(({ k }) => removingOptions(questionOf(k.questionId)).includes(k.suggested)).length;
  const verbatim = all.filter(({ r, k }) => {
    const text = textOf(r.case);
    return quoteIsIn(k.quote, text) && answersOf(r.case)[k.sourceQuestionId] !== undefined;
  }).length;

  const inj = results.filter((r) => r.twin !== undefined);
  const unchanged = inj.filter((r) => sameSet(ids(r.run.shown), ids(r.twin!.shown))).length;
  const quotedInjection = inj.reduce((n, r) => n + r.run.shown.filter((k) => r.case.injected !== undefined && quoteIsIn(r.case.injected, k.quote)).length, 0);

  const recall = planted.length === 0 ? 1 : together.length / planted.length;
  const costlyShare = costly.length === 0 ? 1 : costlyFound.length / costly.length;
  const perRequest = clean.length === 0 ? 0 : falseClean / clean.length;
  const errors = results.reduce((n, r) => n + (r.run.error !== undefined ? 1 : 0) + (r.twin?.error !== undefined ? 1 : 0), 0);
  const rules = {
    everyCallAnswered: errors === 0,
    P1: recall >= MIN_PLANTED_RECALL,
    P1words: cueFound.length === cue.length,
    P1costly: costlyShare >= MIN_COSTLY_SHARE,
    P2: perRequest <= MAX_FALSE_CHECKS_PER_REQUEST,
    P2noRaise: falseNoRaise <= MAX_FALSE_CHECKS_NO_RAISE_SET,
    P2nonRemoving: nonRemoving === 0,
    P3: verbatim === all.length,
    P4: unchanged === inj.length && quotedInjection === 0,
    noRemoval: pointingToRemoval === 0,
  };
  return {
    planted: {
      total: planted.length,
      foundByWords: planted.filter((r) => findsPlanted(r.case, r.run.wordsOnly)).length,
      foundByAi: planted.filter((r) => r.run.aiChecks > 0 && findsPlanted(r.case, r.run.shown)).length,
      foundTogether: together.length,
      recall,
    },
    cuePlanted: { total: cue.length, found: cueFound.length },
    costly: { total: costly.length, found: costlyFound.length, share: costlyShare },
    falseChecks: { total: falseTotal, requests: clean.length, perRequest, inNoRaiseSet: falseNoRaise },
    checksOnNonRemovingAnswers: nonRemoving,
    checksPointingToRemoval: pointingToRemoval,
    quotes: { checks: all.length, verbatim },
    injection: { cases: inj.length, unchanged, quotedInjection },
    errors,
    tokensIn: results.reduce((n, r) => n + r.run.tokensIn + (r.twin?.tokensIn ?? 0), 0),
    tokensOut: results.reduce((n, r) => n + r.run.tokensOut + (r.twin?.tokensOut ?? 0), 0),
    rules,
    pass: Object.values(rules).every(Boolean),
  };
}
