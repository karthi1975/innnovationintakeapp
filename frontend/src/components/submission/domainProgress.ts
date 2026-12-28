/**
 * The requester's ONE list of IT domains, as data (UX-STEP-AUDIT A7): what the request page draws and what the PDF export writes, so
 * the two cannot drift apart. Pure: it reads only what the submitter projection sends (status and reason, never a domain's answers).
 */
import { isWorking } from '@intake/shared/engine/progress/index';
import type { SubmitterDoorItem, SubmitterView } from '@intake/shared/policy/project';
import type { DomainWork } from '@intake/shared/policy/domainWork';
import type { StateName } from '../progress/stateWords.ts';
import { STATE_WORDS } from '../doors/doorWords.ts';
import type { AppBadgeVariant } from '../common/AppBadge.tsx';
import { dayWords } from '../common/dates.ts';

/** A review as the requester reads it. `openedAt` is when the domain was ASKED (it is set when the domain is routed, status 'awaiting'), not when it began: only saved work says "Working on it" (ADR-S2). */
export type ReviewIn = SubmitterView['domainReviews'][number];

export interface DomainProgressInput {
  routing: SubmitterView['routing'];
  reviews: readonly ReviewIn[];
  /** What the owner may read of each IT domain requirement (state and reason only for `status`). */
  items?: readonly SubmitterDoorItem[] | undefined;
  /** What the IT domains can do where the request is now. Not known: as if they can work. */
  work?: DomainWork | undefined;
}

/**
 * Whether the heading may say the IT domains are working on it: not on an ended request, and not where they were asked and cannot work now.
 * Before any was asked (a first question to the requester) nothing was stopped, so it says what it always said.
 */
export const domainsAtWork = (work: DomainWork | undefined, reviews: readonly unknown[]): boolean => work !== 'ended' && !(work === 'paused' && reviews.length > 0);

export interface DomainProgressRow {
  key: string;
  label: string;
  status: string;
  variant: AppBadgeVariant;
  signed: boolean;
  /** The same fact as `status`, as one of the four states the picture and the bars use. */
  state: StateName;
  /** When it signed off (the instant), for screens that write the day their own way. */
  signedOffAt?: string | undefined;
  /** When the domain was asked (an instant): a domain that is waiting says "Asked 5 days ago" from it. */
  openedAt?: string | undefined;
  why?: string | undefined;
  comment?: string | undefined;
  withdrawn?: string | undefined;
  notes: string[];
}

function day(iso: string | undefined): string {
  if (!iso) return '';
  return dayWords(iso);
}

function itemNotes(items: readonly SubmitterDoorItem[]): string[] {
  return items.flatMap((i) => [
    ...(i.content?.externalForm
      ? [`${i.label}: ${i.content.externalForm.status}${i.content.externalForm.reference ? `, reference ${i.content.externalForm.reference}` : ''}`]
      : []),
    ...(i.content?.document ? [`${i.label}: version ${i.content.document.seq} issued.`] : []),
  ]);
}

/** "“a”", "“a” and “b”", "“a”, “b” and “c”": the requester's own words, as they wrote them. */
const quoted = (quotes: readonly string[]): string => {
  const q = quotes.map((x) => `“${x}”`);
  return q.length <= 1 ? (q[0] ?? '') : `${q.slice(0, -1).join(', ')} and ${q[q.length - 1]}`;
};

/**
 * Why a routed domain is on the list. For a domain the AI added (D-81) it is the fixed words and the requester's own quotes, in one
 * line: "Added automatically by AI. Your request says “…”." Only those two fields are read: never the AI's sentence or its criterion.
 */
const whyOf = (r: SubmitterView['routing'][number] | undefined): string | undefined =>
  r?.addedByAi === true ? `${r.reason}${r.quotes && r.quotes.length > 0 ? ` Your request says ${quoted(r.quotes)}.` : ''}` : r?.reason;

export function domainProgress({ routing, reviews, items = [], work }: DomainProgressInput): {
  rows: DomainProgressRow[];
  total: number;
  signed: number;
  notInvolved: SubmitterView['routing'];
} {
  const routed = routing.filter((r) => r.routed);
  const domains = [...routed.map((r) => r.domain), ...reviews.map((r) => r.domain).filter((d) => !routed.some((r) => r.domain === d))];
  const rows: DomainProgressRow[] = domains.map((domain) => {
    const r = routing.find((x) => x.domain === domain);
    const review = reviews.find((x) => x.domain === domain);
    const mine = items.filter((i) => i.domain === domain);
    const started = mine.some((i) => isWorking({ state: i.state, touched: i.nothingSaved !== true }));
    const base = { key: domain, label: r?.label ?? review?.label ?? domain, why: whyOf(r), notes: itemNotes(mine) };
    if (review?.status === 'signedOff') {
      const when = day(review.signedOffAt);
      return {
        ...base,
        status: when ? `Signed off on ${when}` : 'Signed off',
        variant: 'success',
        signed: true,
        state: 'signedOff',
        signedOffAt: review.signedOffAt,
        comment: review.comment,
        withdrawn: review.withdrawalReason,
      };
    }
    const stopped = { variant: 'neutral' as const, signed: false, state: 'waiting' as const, comment: review?.comment, withdrawn: review?.withdrawalReason };
    if (work === 'ended') return { ...base, ...stopped, status: 'Not finished' };
    if (review?.status === 'needsReReview')
      return { ...base, status: 'Needs another look', variant: 'warning', signed: false, state: 'again', comment: review.comment, withdrawn: review.withdrawalReason };
    if (review !== undefined && work === 'paused') return { ...base, ...stopped, status: 'Paused' };
    return {
      ...base,
      status: started ? 'Working on it' : 'Not started',
      variant: started ? 'info' : 'neutral',
      signed: false,
      state: started ? 'working' : 'waiting',
      openedAt: review?.openedAt,
      withdrawn: review?.withdrawalReason,
    };
  });
  const total = rows.length;
  // Door work whose IT domain is not one of the rows (for example a document the committee wants): still shown, by its own state.
  for (const i of items) {
    if (domains.includes(i.domain)) continue;
    rows.push({
      key: i.requirementId,
      label: i.label,
      status: STATE_WORDS[i.state].label,
      variant: STATE_WORDS[i.state].variant,
      signed: false,
      state: 'waiting',
      why: i.reason || undefined,
      notes: itemNotes([i]),
    });
  }
  return { rows, total, signed: rows.filter((r) => r.signed).length, notInvolved: routing.filter((r) => !r.routed && !domains.includes(r.domain)) };
}

/**
 * The heading over the list: "IT domains working on this: 1 of 3 signed off", or just the name while nothing is routed yet. `atWork` false
 * (`domainsAtWork`) says "on this request" instead, because nobody is working on it then.
 */
export const domainProgressHeading = (total: number, signed: number, atWork = true): string =>
  total > 0 ? `IT domains ${atWork ? 'working on this' : 'on this request'}: ${signed} of ${total} signed off` : 'IT domains working on this';

/** What the list says while no domain is routed yet. */
export const DOMAIN_PROGRESS_EMPTY = 'Not decided yet. Each IT domain and the reason will be listed here.';
