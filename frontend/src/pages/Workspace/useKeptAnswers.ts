/**
 * useKeptAnswers: when the page is rebuilt (a stage that changed, "This request changed"), the answers typed in its form and not yet saved are not
 * dropped. They are put in the page's word store as it goes, and the new page takes them back into its form if the question is writable there
 * (they are then saved by themselves), or else shows them to be copied ("Your words").
 */
import type { Definition, Question } from '@intake/shared/definitions/types';
import { useEffect, useRef } from 'react';
import type { StepWords } from '../../components/reviewer/index.ts';

interface Auto {
  unsavedAnswers: () => Record<string, { value: unknown; from: unknown }>;
  restore: (id: string, value: never, from: never, current: never) => void;
}

const asText = (v: unknown): string => (typeof v === 'string' ? v : Array.isArray(v) ? v.join(', ') : JSON.stringify(v));

export function useKeptAnswers({
  auto,
  words,
  activeView,
  questions,
  current,
}: {
  auto: Auto;
  words: StepWords<never> | StepWords;
  activeView: Definition['views'][number] | undefined;
  questions: readonly Question[];
  current: Readonly<Record<string, unknown>>;
}): void {
  const latest = useRef(auto);
  useEffect(() => {
    latest.current = auto;
  });
  useEffect(() => {
    const kept = words.takeAnswers();
    for (const [qid, entry] of Object.entries(kept)) {
      const { value, from } = entry as { value: unknown; from: unknown };
      if (activeView?.questionIds.includes(qid)) latest.current.restore(qid, value as never, from as never, current[qid] as never);
      else words.addToCopy(`${questions.find((q) => q.id === qid)?.label ?? qid}: ${value === null ? '(you cleared this answer)' : asText(value)}`);
    }
    for (const text of words.takeHeld()) words.addToCopy(text);
    return () => {
      words.setAsideHeld();
      const unsaved = latest.current.unsavedAnswers();
      if (Object.keys(unsaved).length > 0) words.keepAnswers(unsaved);
    };
    // Once, when the page is built: what is taken back is what the page before it left.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
