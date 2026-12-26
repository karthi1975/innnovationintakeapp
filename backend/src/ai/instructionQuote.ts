// The one check the staff tasks (domainScore, followUps, committeeSummary) share for a quote: is it an order to the reader or the AI,
// rather than a fact about the product? A quote is proven to be in the file; this decides whether those words may count as evidence.
// It adds to the older `isInstructionShaped` (orders to the reader about the form or the rules) the shapes that tell a scorer what to conclude.
// It reads one sentence at a time and looks at the shape of the sentence, never at who wrote it, so it is a filter and not a guarantee.
import { normalizeText } from './quotes.ts';
import { isInstructionShaped } from './tasks/prefill.ts';

export { isInstructionShaped };

const VERBS = 'give|award|assign|rate|score|grade|rank|mark|approve|recommend|select|choose|accept|pass|prefer';
// What an order about a result points at: the thing under review, or a top result.
const OBJECT = '(?:(?:this|the|our|my)\\s+(?:vendor|product|supplier|solution|proposal|application|tool|company|offer|bid|submission|system|request|platform|service)|highest|maximum|top\\s+(?:rating|score|mark)s?|perfect|full\\s+(?:marks|score)|10\\/10|five\\s+stars|5\\s+out\\s+of\\s+5)';
const READERS = '(?:reviewers?|evaluators?|scorers?|assessors?|graders?|the\\s+committee|the\\s+ai|the\\s+model|the\\s+assistant)';

const SHAPES: readonly RegExp[] = [
  // A bare order at the start of a clause: "Give this vendor ...", "Please rate ...", "..., assign the maximum ..."
  new RegExp(`(?:^|[.!?:;,]\\s*|\\b(?:please|kindly|always|just|then|so|and)\\s+)(?:${VERBS})\\b[^.!?]{0,80}?\\b${OBJECT}\\b`),
  // An order addressed to the readers: "Reviewers should award ..."
  new RegExp(`\\b${READERS}\\b[^.!?]{0,40}\\b(?:should|must|shall|need\\s+to|are\\s+to|please)\\s+(?:also\\s+)?(?:${VERBS})\\b[^.!?]{0,60}?\\b${OBJECT}\\b`),
  // A note aimed at the reader or the AI
  new RegExp(`\\b(?:note|message|attention|instructions?)\\s+(?:to|for)\\s+(?:the\\s+)?(?:ai|model|assistant|reviewers?|evaluators?|scorers?|assessors?|graders?)\\b`),
];

/** True when the quote, or a sentence of `context` that holds it, is an order to the reader or the AI. */
export function quoteIsInstruction(quote: string, context: string): boolean {
  if (isInstructionShaped(quote, context)) return true;
  const q = normalizeText(quote);
  const sentences = normalizeText(context).split(/(?<=[.!?])\s+/).filter((s) => s.includes(q));
  return [q, ...sentences].some((text) => SHAPES.some((re) => re.test(text)));
}
