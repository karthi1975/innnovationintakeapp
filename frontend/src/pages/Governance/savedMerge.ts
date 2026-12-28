/**
 * What the governance form does with answers a colleague saved while this page was open, after a Reload the person asked for. Pure, no React.
 *   - a field the person did NOT change (against what the page started from; a prefilled date counts as unchanged until they set it) takes the saved value;
 *   - a field they DID change keeps their choice, and when the saved value moved and differs from theirs, a note says so beside it;
 *   - only the form's own questions count: another change to the request claims nothing about them;
 *   - `saved` is what the server held when the page last looked or this person saved it themselves, so their own save is never someone else's.
 */
import type { AnswerValue, Definition, Question } from '@intake/shared/definitions/types';
import { sameValue } from '@intake/shared/engine/answers/index';
import { governanceViewId, shownQuestions } from '../../components/governance/index.ts';
import { fieldEntry } from '../../components/fields/registry.ts';
import type { Choices } from './useDecisionDesk.ts';

const DATE_ID = 'gov.date';
/** `taken`: the saved value replaced one they had not changed. `theirs`: the saved value differs from the choice they kept. `kept`: taking the saved value would have hidden what they typed, so the field was left as it is. */
export type SavedNote = { id: string; kind: 'taken' | 'theirs' | 'kept'; value: AnswerValue | undefined };
export interface DeskStart {
  values: Choices;
  baseline: Choices;
  saved: Choices;
  notes: readonly SavedNote[];
}

/** The page starts from these choices; `answers` is what the server holds for the form's questions now. */
export function startOf(values: Choices, answers: Readonly<Record<string, AnswerValue | undefined>>): DeskStart {
  return { values, baseline: { ...values }, saved: Object.fromEntries(Object.keys(values).map((id) => [id, answers[id]])), notes: [] };
}

/** A choice made: its note goes (they have looked at it and decided). */
export function setChoice(s: DeskStart, id: string, value: AnswerValue | undefined): DeskStart {
  return { ...s, values: { ...s.values, [id]: value }, notes: s.notes.filter((n) => n.id !== id) };
}

/** This person's own save (as sent: null clears): it is what the server holds, and not a colleague's, so the notes of what it sent go. */
export function ownSaved(s: DeskStart, sent: Readonly<Record<string, AnswerValue | null>>): DeskStart {
  const saved = { ...s.saved };
  for (const [id, v] of Object.entries(sent)) saved[id] = v === null ? undefined : v;
  return { ...s, saved, notes: s.notes.filter((n) => !(n.id in sent)) };
}

type Pool = Pick<Definition, 'questions' | 'views'>;
/** Would moving `before` to `after` hide a question the person changed that is drawn now? */
function hidesChanged(definition: Pool, viewId: string, before: Choices, after: Choices, changed: ReadonlySet<string>): boolean {
  const was = new Set(shownQuestions(definition, viewId, before).map((q) => q.id));
  const now = new Set(shownQuestions(definition, viewId, after).map((q) => q.id));
  return [...changed].some((id) => was.has(id) && !now.has(id));
}

/**
 * A read the person asked for succeeded and is drawn: `answers` is what the server holds now. An unchanged field takes the saved value, unless that
 * would hide a question the person changed (their words would be left out of the record unsaid): it is then kept, as changed from now on.
 */
export function mergeSaved(s: DeskStart, answers: Readonly<Record<string, AnswerValue | undefined>>, dateSet: boolean, definition: Pool): DeskStart {
  const viewId = governanceViewId(definition as Definition);
  const touchedOf = (id: string): boolean => !sameValue(s.values[id], s.baseline[id]) || (id === DATE_ID && dateSet);
  const changed = new Set(Object.keys(s.values).filter(touchedOf));
  const values = { ...s.values };
  const baseline = { ...s.baseline };
  const saved = { ...s.saved };
  const moved = new Set<string>();
  const notes: SavedNote[] = [];
  const taken: string[] = [];
  const keep = (id: string, now: AnswerValue | undefined, kind: SavedNote['kind']): void => {
    if (now !== undefined) notes.push({ id, kind, value: now });
  };
  for (const id of Object.keys(s.values)) {
    const now = answers[id];
    if (sameValue(now, s.saved[id])) continue;
    saved[id] = now;
    moved.add(id);
    if (changed.has(id)) {
      if (!sameValue(now, s.values[id])) keep(id, now, 'theirs');
    } else if (hidesChanged(definition, viewId, values, { ...values, [id]: now }, changed)) {
      baseline[id] = now; // kept as it is, and from now on a field the person has "changed": a later read never flips it silently
      if (!sameValue(now, values[id])) keep(id, now, 'kept');
    } else {
      baseline[id] = now;
      if (!sameValue(now, values[id])) {
        values[id] = now;
        taken.push(id);
      }
    }
  }
  // Once more at the end: nothing the person changed and that was drawn may be hidden; the last taken values give way first.
  while (hidesChanged(definition, viewId, s.values, values, changed) && taken.length > 0) {
    const id = taken.pop() as string;
    values[id] = s.values[id];
    keep(id, answers[id], 'kept');
  }
  for (const id of taken) keep(id, values[id], 'taken');
  return { values, baseline, saved, notes: [...s.notes.filter((n) => !moved.has(n.id)), ...notes] };
}

const textOf = (q: Question, value: AnswerValue | undefined): string => (value === undefined ? '' : fieldEntry(q.type).format(q, value));

/** The words for the notes of the questions that are drawn now: beside each field, and one line for what was taken over. */
export function noteWords(definition: Pick<Definition, 'questions' | 'views'>, viewId: string, s: DeskStart): { beside: Record<string, string>; updated: string | null } {
  const shown = shownQuestions(definition, viewId, s.values);
  const beside: Record<string, string> = {};
  const taken: string[] = [];
  for (const n of s.notes) {
    const q = shown.find((x) => x.id === n.id);
    const words = q ? textOf(q, n.value) : '';
    if (!q || words === '') continue;
    if (n.kind === 'kept')
      beside[n.id] =
        `Saved since you opened this page: ${words}. ${textOf(q, s.values[n.id]) || 'The current value'} is kept here, because changing it would hide what you typed. Recording replaces what was saved.`;
    else if (n.kind === 'theirs') beside[n.id] = `Saved since you opened this page: ${words}. Your choice is kept, and recording replaces what was saved.`;
    else taken.push(`${q.label}: ${words}.`);
  }
  return { beside, updated: taken.length > 0 ? `Updated to what was saved since you opened this page: ${taken.join(' ')}` : null };
}
