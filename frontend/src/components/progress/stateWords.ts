// The words of the five shapes (ARCH-all-screens ADR-S2), said the same on every screen. Pure: no data is read here.

/** The four states of a needed IT domain. An open flag is a mark on top of one of them, not a fifth state. */
export type StateName = 'signedOff' | 'working' | 'waiting' | 'again';

/** The shape of `DomainState` in the document (shared/src/api/workspace.ts, built by S1). Typed here so this part imports nothing from the engine. */
export interface DomainStateLike {
  domain: string;
  label: string;
  state: StateName;
  /** When it was asked, or signed off. */
  since: string;
  /** Coordinator and admin only. */
  assigneeName?: string | undefined;
  /** Coordinator and admin only. */
  flagged?: true | undefined;
}

export type DomainCounts = Record<StateName, number>;

/** How the counts are said, and the order the parts of a bar run in: done first, then what needs a look, then work in progress, then not started. */
export const STATE_ORDER: readonly StateName[] = ['signedOff', 'again', 'working', 'waiting'];
const COUNT_WORDS: Record<StateName, string> = { signedOff: 'signed off', working: 'working on it', waiting: 'waiting', again: 'to look at' };

/** "5 IT domains: 1 signed off, 1 working on it, 3 waiting". Empty when no domain is needed. */
export function countsSentence(counts: DomainCounts): string {
  const total = STATE_ORDER.reduce((n, s) => n + counts[s], 0);
  if (total === 0) return '';
  const order: StateName[] = ['signedOff', 'working', 'waiting', 'again'];
  const parts = order.filter((s) => counts[s] > 0).map((s) => `${counts[s]} ${COUNT_WORDS[s]}`);
  return `${total} IT ${total === 1 ? 'domain' : 'domains'}: ${parts.join(', ')}`;
}

const DAY = 864e5;
const daysBetween = (iso: string, now: Date): number => Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / DAY));
const age = (days: number): string => (days === 0 ? 'today' : `${days} ${days === 1 ? 'day' : 'days'}`);

/** "December 20", or "March 2, 2025" when it is not this year. UTC, so the same date reads the same everywhere. */
export function dateWords(iso: string, now: Date): string {
  const d = new Date(iso);
  const sameYear = d.getUTCFullYear() === now.getUTCFullYear();
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' });
}

export interface WordOptions {
  now?: Date;
  /** A requester is not told how long, nor about flags. */
  requester?: boolean;
}

/** What one domain's state says, with the days for staff. A requester gets the same words without the days. */
export function domainWord(d: DomainStateLike, { now = new Date(), requester = false }: WordOptions = {}): string {
  if (d.flagged && !requester) return 'Says it is not for them';
  const days = daysBetween(d.since, now);
  switch (d.state) {
    case 'signedOff':
      return `Signed off ${dateWords(d.since, now)}`;
    case 'again':
      return 'Needs another look';
    case 'working':
      return requester ? 'Working on it' : `Working on it, ${age(days)}`;
    case 'waiting':
      return requester ? `Asked ${days === 0 ? 'today' : `${age(days)} ago`}` : `Waiting, ${age(days)}`;
  }
}
