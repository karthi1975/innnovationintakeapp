// What the command bar offers, worked out from lists the person may already read. Pure: nothing is read, written or remembered here.
// Four groups, always in this order (ARCH-all-screens §8, ADR-S12): "On this request", "You can do now", "Requests", "Pages".
import type { DomainQueueItem } from '@intake/shared/api/review';
import type { WorkItem } from '@intake/shared/api/workspace';
import { whyWords } from '../queue/waitWords.ts';
import { nextStep } from '../queue/nextStep.ts';

export const GROUPS = ['On this request', 'You can do now', 'Requests', 'Pages'] as const;
export type CommandGroup = (typeof GROUPS)[number];

/** How many of each group show before anything is typed, and when words are typed. */
const SHOWN_AT_REST: Record<CommandGroup, number> = { 'On this request': 3, 'You can do now': 4, Requests: 5, Pages: 6 };
const SHOWN_TYPING = 12;

/** What choosing an entry does: go to a page, assign (the one write), or look a whole reference number up. */
export type CommandDo =
  | { kind: 'go'; href: string }
  | { kind: 'assign'; source: 'work'; item: WorkItem }
  | { kind: 'assign'; source: 'review'; item: DomainQueueItem }
  | { kind: 'lookup'; reference: string };

export interface Command {
  id: string;
  group: CommandGroup;
  label: string;
  /** The reference number and the reason, in small words after the label. */
  note: string;
  /** Hidden until something is typed: Requests, and "Assign to me" (a step of its own that is never the first thing offered: `startOf`). */
  quiet?: true;
  does: CommandDo;
}

export interface Page {
  to: string;
  label: string;
}

export interface Sources {
  work: readonly WorkItem[];
  reviews: readonly DomainQueueItem[];
  pages: readonly Page[];
  /** The request the person is on, when the address names one. */
  here?: string | undefined;
  /** The IT domain whose review the person is on, when the address names one. */
  hereDomain?: string | undefined;
  /** The name of each IT domain, said on the rows of a reviewer of more than one. */
  domainLabels?: ReadonlyMap<string, string> | undefined;
}

const refOf = (i: { reference?: string | undefined; title: string }): string => i.reference ?? '';
const nameOf = (i: { reference?: string | undefined; title: string }): string => i.title || refOf(i) || 'Untitled request';
export const reviewHref = (i: Pick<DomainQueueItem, 'id' | 'domain'>): string => `/submissions/${i.id}/domains/${i.domain}`;
/** A request somebody else has says so, as the review page does when it offers to take it over. */
const heldBy = (i: { assignee?: { name: string } | undefined; assignedToMe: boolean }): string => (i.assignee && !i.assignedToMe ? `Now with ${i.assignee.name}` : '');
const joined = (...parts: string[]): string => parts.filter((p) => p !== '').join(' · ');

export function buildCommands({ work, reviews, pages, here, hereDomain, domainLabels }: Sources): Command[] {
  const out: Command[] = [];
  // A reviewer of two domains sees one request twice: the rows say which domain each is for.
  const many = new Set(reviews.map((r) => r.domain)).size > 1;
  const inDomain = (r: DomainQueueItem): string => (many ? ` (${domainLabels?.get(r.domain) ?? r.domain})` : '');
  const listed = new Set<string>();
  const group = (id: string, base: CommandGroup): CommandGroup => (here === id ? 'On this request' : base);

  // The one "Assign to me" of the open page: of the request on a request page, of that domain's review on a review page. Any other stands among the requests.
  const ownsPage = (item: WorkItem | DomainQueueItem): boolean =>
    here === item.id && ('domain' in item ? item.domain : undefined) === hereDomain;

  for (const item of work) {
    const step = nextStep(item);
    const mine = item.group === 'needsYou';
    if (mine)
      out.push({
        id: `step:${item.id}`,
        group: group(item.id, 'You can do now'),
        label: `${step.label}: ${nameOf(item)}`,
        note: refOf(item),
        does: { kind: 'go', href: step.href },
      });
    if (!item.assignedToMe)
      out.push({
        id: `assign:${item.id}`,
        group: ownsPage(item) ? 'On this request' : 'Requests',
        label: `Assign to me: ${nameOf(item)}`,
        note: joined(refOf(item), heldBy(item)),
        quiet: true,
        does: { kind: 'assign', source: 'work', item },
      });
    out.push({ id: `request:${item.id}`, group: group(item.id, 'Requests'), label: nameOf(item), note: joined(refOf(item), whyWords(item)), quiet: true, does: { kind: 'go', href: step.href } });
  }
  for (const item of reviews) {
    const again = item.reviewStatus !== 'awaiting';
    out.push({
      id: `review:${item.id}:${item.domain}`,
      group: group(item.id, 'You can do now'),
      label: `${again ? 'Look again' : 'Open the review'}: ${nameOf(item)}${inDomain(item)}`,
      note: refOf(item),
      does: { kind: 'go', href: reviewHref(item) },
    });
    if (!item.assignedToMe)
      out.push({
        id: `assignReview:${item.id}:${item.domain}`,
        group: ownsPage(item) ? 'On this request' : 'Requests',
        label: `Assign to me: ${nameOf(item)}${inDomain(item)}`,
        note: joined(refOf(item), heldBy(item)),
        quiet: true,
        does: { kind: 'assign', source: 'review', item },
      });
    // A request that is on both lists is one row: the coordinator's step wins.
    if (!work.some((w) => w.id === item.id) && !listed.has(item.id)) {
      listed.add(item.id);
      out.push({
        id: `request:${item.id}`,
        group: group(item.id, 'Requests'),
        label: nameOf(item),
        note: joined(refOf(item), item.submitterName),
        quiet: true,
        does: { kind: 'go', href: reviewHref(item) },
      });
    }
  }
  for (const p of pages) out.push({ id: `page:${p.to}`, group: 'Pages', label: p.label, note: '', does: { kind: 'go', href: p.to } });
  return out;
}

/** A whole reference number as the server reads it: type code, year, sequence; typed in any case. */
const REFERENCE = /^[A-Za-z]{2,4}-\d{4}-\d{4,}$/;

/** The words typed, each of which must be somewhere in an entry's label or note (any order, any case). */
const wordsOf = (typed: string): string[] => typed.toLowerCase().split(/\s+/).filter(Boolean);

export interface Shown {
  group: CommandGroup;
  items: Command[];
  /** More matched than are shown (only while words are typed). */
  cut?: true;
}

export const CUT_WORDS = `Showing the first ${SHOWN_TYPING}. Type more to narrow it.`;

/** The entries to show for what is typed: filtered, in the order of the groups, with the group's limit. Empty groups are left out. */
export function showCommands(all: readonly Command[], typed: string, lookup = true): Shown[] {
  const words = wordsOf(typed);
  let list = all.filter((c) => words.every((w) => `${c.label} ${c.note}`.toLowerCase().includes(w)));
  const trimmed = typed.trim();
  // A whole reference number that no list holds is asked of the server, which checks the right to read it.
  // (Not while the lists are still being read: they may hold it.)
  if (lookup && REFERENCE.test(trimmed) && !all.some((c) => c.note.toLowerCase().split(' · ').includes(trimmed.toLowerCase()))) {
    const reference = trimmed.toUpperCase();
    list = [...list, { id: `lookup:${reference}`, group: 'Requests', label: `Open ${reference}`, note: 'Look it up', does: { kind: 'lookup', reference } }];
  }
  // "Assign to me" stands last in its group, after the open request's own rows or after every request that matches: opening one comes before taking it.
  const first = (c: Command): number => (c.does.kind === 'assign' ? 1 : 0);
  return GROUPS.map((g): Shown => {
    const all = list.filter((c) => c.group === g && (words.length > 0 || c.quiet !== true)).sort((a, b) => first(a) - first(b));
    const limit = words.length > 0 ? SHOWN_TYPING : SHOWN_AT_REST[g];
    return { group: g, items: all.slice(0, limit), ...(words.length > 0 && all.length > limit ? { cut: true as const } : {}) };
  }).filter((s) => s.items.length > 0);
}

/** The words of the row "Assign to me: …" itself: typed alone, they name no request. */
const ASSIGN_WORDS = ['assign', 'to', 'me:'];

/**
 * The entry that Enter means before the person moves: the first one that is not "Assign to me" (the one write). That one only when the word
 * "assign" is typed and it is clear which request is meant: the open one, or the only one that matches when every list was read whole (`complete`).
 * Otherwise nothing is chosen, and the person moves to the one they mean. `onRequest`: a request is open (the address says so, also while it is
 * in no list yet). The word alone then means that one, never another: with no "Assign to me" of its own nothing is chosen until a title is typed.
 */
export function startOf(flat: readonly Command[], typed: string, complete: boolean, onRequest = false): Command | undefined {
  const opens = flat.find((c) => c.does.kind !== 'assign');
  if (!typed.toLowerCase().includes('assign') || (opens && opens === flat[0])) return opens;
  const takes = flat.filter((c) => c.does.kind === 'assign');
  const here = takes.filter((c) => c.group === 'On this request');
  if (here.length === 1) return here[0];
  if (onRequest && wordsOf(typed).every((w) => ASSIGN_WORDS.some((a) => a.startsWith(w)))) return opens;
  return opens ?? (complete && takes.length === 1 ? takes[0] : undefined);
}

/** The words said politely after every change: the count, or that nothing matches. */
export function countWords(n: number, typed: string): string {
  if (n > 0) return `${n} ${n === 1 ? 'result' : 'results'}`;
  return typed.trim() === '' ? 'Nothing to show' : 'Nothing matches';
}
