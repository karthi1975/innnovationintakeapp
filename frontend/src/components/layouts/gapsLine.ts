/** "3 questions still need an answer." and, for an answer that is there but not right, "1 answer needs a change." */
import type { ErrorItem } from '../renderer/types.ts';

export function gapsLine(items: readonly Pick<ErrorItem, 'reason'>[]): string {
  const blank = items.filter((e) => e.reason === 'unanswered').length;
  const wrong = items.length - blank;
  return [
    blank > 0 ? `${blank} ${blank === 1 ? 'question still needs' : 'questions still need'} an answer.` : '',
    wrong > 0 ? `${wrong} ${wrong === 1 ? 'answer needs' : 'answers need'} a change.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}
