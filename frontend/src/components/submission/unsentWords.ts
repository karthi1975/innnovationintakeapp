/**
 * unsentWords: what was typed and had not reached the server when the form left the page. The words are kept here until the person says Done
 * (`UnsentWords`), by request. In memory only, never on the device (D-38), and in the query cache, which every sign-in gate empties when the person
 * changes (Switch person, sign out): the next person on the same open page never sees them.
 */
import { skipToken, useQuery, type QueryClient } from '@tanstack/react-query';

export interface UnsentWord {
  questionId: string;
  label: string;
  text: string;
}

/** The request was `sent` without them; or it moved on without a Send, and they were not `saved`. Both kinds together: `sent`, true of all of them. */
export interface UnsentWordsKept {
  why: 'sent' | 'saved';
  words: readonly UnsentWord[];
}

const KEY = (id: string) => ['unsentWords', id] as const;

export function keepUnsentWords(qc: QueryClient, id: string, words: readonly UnsentWord[], why: UnsentWordsKept['why'] = 'sent'): void {
  if (words.length === 0) return;
  // Added to what is there: the person has not said Done to those yet. The same words once.
  const before = qc.getQueryData<UnsentWordsKept | null>(KEY(id));
  const all = [...(before?.words ?? [])];
  for (const w of words) if (!all.some((x) => x.questionId === w.questionId && x.text === w.text)) all.push(w);
  // Never thrown away by time: only Done, or another person.
  qc.setQueryDefaults(KEY(id), { gcTime: Infinity, staleTime: Infinity });
  qc.setQueryData<UnsentWordsKept>(KEY(id), { why: before && before.why !== why ? 'sent' : why, words: all });
}

export function clearUnsentWords(qc: QueryClient, id: string): void {
  qc.setQueryData<UnsentWordsKept | null>(KEY(id), null);
}

export function useUnsentWords(id: string): UnsentWordsKept | null {
  return useQuery<UnsentWordsKept | null>({ queryKey: KEY(id), queryFn: skipToken, gcTime: Infinity, staleTime: Infinity }).data ?? null;
}
