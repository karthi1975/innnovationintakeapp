/** Words kept for a request are added to the ones already there, until Done. */
import { QueryClient } from '@tanstack/react-query';
import { expect, it } from 'vitest';
import { clearUnsentWords, keepUnsentWords } from './unsentWords.ts';

const word = (text: string) => ({ questionId: 'q', label: 'Reply', text });

it('adds to what is kept, the same words once, and starts empty after Done', () => {
  const qc = new QueryClient();
  const kept = () => qc.getQueryData(['unsentWords', 'm1']);
  keepUnsentWords(qc, 'm1', [word('First words')], 'saved');
  keepUnsentWords(qc, 'm1', [word('First words'), word('Second words')], 'saved');
  expect(kept()).toEqual({ why: 'saved', words: [word('First words'), word('Second words')] });
  // Not saved is also not sent: the one sentence stays true of all of them.
  keepUnsentWords(qc, 'm1', [word('Third words')], 'sent');
  expect(kept()).toEqual({ why: 'sent', words: [word('First words'), word('Second words'), word('Third words')] });
  clearUnsentWords(qc, 'm1');
  keepUnsentWords(qc, 'm1', [word('Fourth words')], 'saved');
  expect(kept()).toEqual({ why: 'saved', words: [word('Fourth words')] });
});
