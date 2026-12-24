// The words of the work list, worked out from the data alone (ARCH-all-screens Screens 1). Pure: nothing is read here.
// A row never says "late": no time limit was agreed, so a wait is said with its length and nothing more.
import type { DomainState, WorkItem } from '@intake/shared/api/workspace';
import type { DomainCounts, StateName } from '../progress/index.ts';

const DAY = 864e5;

/** "today", "1 day", "5 days": whole days since the oldest open wait began. */
export function daysWords(since: string, now: Date): string {
  const days = Math.max(0, Math.floor((now.getTime() - Date.parse(since)) / DAY));
  return days === 0 ? 'today' : `${days} ${days === 1 ? 'day' : 'days'}`;
}

/** "Security", "Security and Legal", "Security and 2 others": the domains that have not signed off, in the order the server gave. */
export function openDomains(domains: readonly Pick<DomainState, 'label' | 'state'>[] | undefined): string {
  const open = (domains ?? []).filter((d) => d.state !== 'signedOff').map((d) => d.label);
  if (open.length === 0) return 'the IT domains';
  const [first, second] = open as [string, ...string[]];
  if (open.length === 1) return first;
  if (open.length === 2) return `${first} and ${second ?? ''}`;
  return `${first} and ${open.length - 1} others`;
}

/** Why a request is on the list, with no time: what the coordinator is to do, or who has it. */
export function whyWords(item: WorkItem): string {
  const why = item.why;
  switch (why.kind) {
    case 'conflict':
      return 'The answer and the text disagree';
    case 'flag':
      return `${why.label} says it is not for them`;
    case 'chooseReviewers':
      return why.answered ? `${item.submitterName} answered. Choose who reviews it` : 'Choose who reviews it';
    case 'assessment':
      return 'Being assessed';
    case 'chooseBody':
      return 'All signed off. Choose who decides';
    case 'waitingDomains':
      return `Waiting for ${openDomains(item.domains)}`;
    case 'waitingRequester':
      return `Waiting for ${item.submitterName}`;
    case 'waitingGovernance':
      return `Waiting for ${why.body}`;
  }
}

/** The line under a title: "Waiting for Security and 2 others, 5 days" for a wait, the plain reason for a step that is the coordinator's. */
export function waitWords(item: WorkItem, now: Date = new Date()): string {
  const words = whyWords(item);
  return item.group === 'waiting' ? `${words}, ${daysWords(item.since, now)}` : words;
}

/** The counts the bars draw. */
export function countsOf(domains: readonly { state: StateName }[] | undefined): DomainCounts {
  const counts: DomainCounts = { signedOff: 0, working: 0, waiting: 0, again: 0 };
  for (const d of domains ?? []) counts[d.state] += 1;
  return counts;
}

/** The two groups, each in the order the server gave (oldest wait first). */
export function groupsOf(items: readonly WorkItem[]): { needsYou: WorkItem[]; waiting: WorkItem[] } {
  return { needsYou: items.filter((i) => i.group === 'needsYou'), waiting: items.filter((i) => i.group === 'waiting') };
}

/** One page of a group is 25 rows (D-52). */
export const GROUP_PAGE = 25;

/** A work item as a row of the list: the words under its title are worked out here, from the data alone. */
export interface WorkRow {
  id: string;
  title: string;
  reference?: string | undefined;
  domains?: readonly DomainState[] | undefined;
  words: string;
  holder?: string | undefined;
  item: WorkItem;
}

/** The two groups of the coordinator's work list, ready for `AppQueueBoard` and `AppQueueBlocks`. */
/** `mine`: the list is only this person's own, so an empty group says "None of yours ...", which is what is true of it. */
export function workGroups(items: readonly WorkItem[], now: Date = new Date(), mine = false): { key: string; title: string; none: string; rows: WorkRow[] }[] {
  const row = (item: WorkItem): WorkRow => ({ id: item.id, title: item.title, reference: item.reference, domains: item.domains, words: waitWords(item, now), holder: !item.assignedToMe && item.assignee ? item.assignee.name : undefined, item });
  const groups = groupsOf(items);
  return [
    { key: 'needsYou', title: 'Needs you', none: mine ? 'None of yours needs you right now.' : 'Nothing needs you right now.', rows: groups.needsYou.map(row) },
    { key: 'waiting', title: 'Waiting on others', none: mine ? 'None of yours waits for others.' : 'Nothing is waiting on others.', rows: groups.waiting.map(row) },
  ];
}
