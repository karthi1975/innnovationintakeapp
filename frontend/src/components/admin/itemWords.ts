// An edited item in its own words for the conflict bar (the question's text, the page's title, the rule's domain), and the server's sentence about
// who changed it with a normal local time. The id of an item is said only when nothing else names it.
import { editedItem, ID_FIELD, type EditCollection } from '@intake/shared/definitions/edits';
import type { Definition } from '@intake/shared/definitions/types';

const KIND: Record<string, string> = {
  question: 'question',
  section: 'section',
  view: 'page',
  domain: 'IT domain',
  routingRule: 'routing rule',
  routingExample: 'routing example',
  derivedFact: 'fact',
  stage: 'stage',
  transition: 'step',
  rubric: 'scoring guide',
  aiTask: 'AI task',
  doorRequirement: 'IT domain requirement',
  documentKind: 'document kind',
  doorProfile: 'IT domain profile',
};
/** Items that are named by their IT domain: the rule and the profile of one domain. */
const BY_DOMAIN = new Set(['routingRule', 'doorProfile']);
const FIELDS = ['label', 'shortLabel', 'title', 'name'] as const;

export function itemWords(definition: Definition, key: string): string {
  if (key === 'workflow') return 'the workflow';
  const at = key.indexOf(':');
  if (at < 0) return key;
  const kind = key.slice(0, at);
  const id = key.slice(at + 1);
  const words = KIND[kind] ?? kind;
  if (kind === 'aiTask') return 'an AI task';
  if (BY_DOMAIN.has(kind)) {
    const label = definition.domains?.find((d) => d.id === id)?.label;
    return `the ${words} for ${label ?? id}`;
  }
  let item: Record<string, unknown> | null = null;
  try {
    item = (kind in ID_FIELD ? editedItem(definition, kind as EditCollection, id) : null) as Record<string, unknown> | null;
  } catch {
    // a draft that cannot be read here: the id says which
  }
  const named = item ? FIELDS.map((f) => item[f]).find((v): v is string => typeof v === 'string' && v.trim() !== '') : undefined;
  if (kind === 'derivedFact' && named === undefined) return 'a fact worked out from the answers';
  const shown = named ?? id;
  const room = 80 - `the ${words} “”`.length;
  return `the ${words} “${shown.length > room ? `${shown.slice(0, room - 1).trimEnd()}…` : shown}”`;
}

/** The server's sentence for a change somebody else made after this person opened the item, with the time as people say it, and without the id. */
export function conflictWords(message: string, self: string | undefined): string {
  const m = /^(.+?) changed .+? at (\d{4}-\d{2}-\d{2}T[\d:.]+Z), after you opened it\./.exec(message);
  if (!m) return message;
  const by = m[1]!;
  if (by === 'You' || (self !== undefined && by === self)) return 'You changed it in another window.';
  const when = new Date(m[2]!).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' });
  return `${by} changed it on ${when}, after you opened it.`;
}

/** Who changed the item and when, from the server's sentence. `own`: this person, in another window. Null when the sentence does not say. */
export function whoChanged(message: string): { own: boolean; by: string; when: string } | null {
  const m = /^(.+?) changed .+? at (\d{4}-\d{2}-\d{2}T[\d:.]+Z), after you opened it\./.exec(message);
  if (!m) return null;
  return { own: m[1] === 'You', by: m[1]!, when: new Date(m[2]!).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' }) };
}
