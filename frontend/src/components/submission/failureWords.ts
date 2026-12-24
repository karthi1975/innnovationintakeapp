import { AI_ERROR_MESSAGES, type AiJobErrorCode } from '@intake/shared/api/ai';

/** What each cause says on the desk, in at most 8 words, said once beside "Nothing was drafted." (the server's full sentence is for other screens). */
const SHORT: Readonly<Record<AiJobErrorCode, string>> = {
  not_configured: 'AI help is not set up here.',
  timeout: 'The AI service took too long.',
  rate_limited: 'The AI service is busy. Wait a minute.',
  unavailable: 'The AI service did not answer.',
  invalid_output: 'The AI sent back something unusable.',
};

const firstSentence = (text: string): string => /^[^.!?]*[.!?]?/.exec(text.trim())?.[0].trim() ?? '';
const words = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/**
 * One short, true sentence for a failed draft's cause: a known cause of the AI service by its short words; any other cause by its first
 * sentence when that has at most 8 words; otherwise the plain fact that the draft could not be made.
 */
export function shortCause(cause: string): string {
  const lead = firstSentence(cause);
  for (const code of Object.keys(AI_ERROR_MESSAGES) as AiJobErrorCode[]) {
    if (firstSentence(AI_ERROR_MESSAGES[code]) === lead) return SHORT[code];
  }
  return lead !== '' && words(lead) <= 8 ? lead : 'The draft could not be made.';
}
