/**
 * The one line on where a request is and what comes next (ARCH-all-screens screens 4 and 5, D-100). Pure: it reads what the requester's
 * projection already sends, and every field after the stage is optional, so an older server or an older type still gets words that are
 * true. Never said: a flag, a score, a rule, an unchecked draft or the AI's own sentence. Dates are en-US and in the reader's own zone.
 */

import { dateWords } from '../progress/stateWords.ts';

export interface WhereInput {
  stageId: string;
  /** The stage's own label: said only for a stage this file does not know. */
  stageLabel?: string | undefined;
  /** Domains needed and signed off (from `domainProgress`). Absent or 0 total: nothing is routed, or the type has no domains. */
  domains?: { total: number; signedOff: number } | undefined;
  /** D-100: sent only while the request is with governance. */
  governanceBody?: string | undefined;
  decision?: { outcome?: string | undefined; body?: string | undefined; on?: string | undefined } | undefined;
  asked?: { by?: string | undefined; questions?: number | undefined; at?: string | undefined } | undefined;
  disqualified?: { reason?: string | undefined } | undefined;
  /** The analyst who has it, when one is named: said instead of "the intake coordinator". */
  holder?: string | undefined;
  /** The request was reopened and is back at the intake coordinator. */
  reopened?: boolean | undefined;
  /** Draft: required questions left. Unknown when absent. */
  left?: number | undefined;
  /** When it came to where it is now. */
  movedAt?: string | undefined;
}

export interface WhereWords {
  now: string;
  next: string;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Whole calendar days from `then` to `now`, in the reader's own zone: 11 pm yesterday is 1 day ago at 9 am. */
const calendarDays = (then: Date, now: Date): number =>
  Math.max(0, Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(then.getFullYear(), then.getMonth(), then.getDate()).getTime()) / 864e5));

/** "today", "1 day ago", "3 days ago"; empty when the day is not known. */
function ago(iso: string | undefined, now: Date): string {
  if (iso === undefined || Number.isNaN(Date.parse(iso))) return '';
  const days = calendarDays(new Date(iso), now);
  return days === 0 ? 'today' : `${plural(days, 'day')} ago`;
}
const withAgo = (words: string, iso: string | undefined, now: Date): string => {
  const when = ago(iso, now);
  return `${words}${when ? `, ${when}` : ''}.`;
};

/** The decision form's date is a calendar day (YYYY-MM-DD), the same for everybody; any other value is an instant. Empty when there is none. */
export const dayOf = (on: string | undefined, now: Date): string => {
  if (!on) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(on);
  // A typed day is the same calendar day everywhere: it is built at local noon, so no zone moves it. The year only when it is not this year.
  return m ? dateWords(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12).toISOString(), now) : dateWords(on, now);
};

const COORDINATOR = 'the intake coordinator';

/** "Governance" as the stop's own words and as part of the line: `(EAC)` only when the server sent a body. */
export const governanceWho = (body: string | undefined): string => (body !== undefined && body.trim() !== '' ? ` (${body.trim()})` : '');

export function whereLine(i: WhereInput, now: Date = new Date()): WhereWords {
  const n = i.domains?.total ?? 0;
  const k = i.domains?.signedOff ?? 0;
  switch (i.stageId) {
    case 'draft':
      if (i.left === undefined) return { now: 'Draft. Not sent yet.', next: 'Next, check and send it.' };
      if (i.left === 0) return { now: 'Draft. Ready to check and send.', next: 'Next, check and send it.' };
      return { now: `Draft. ${plural(i.left, 'question')} left.`, next: 'Next, finish the questions, then check and send.' };
    case 'moreInfo': {
      const q = i.asked?.questions;
      const who = i.asked?.by ? `${i.asked.by} asked you` : 'You were asked';
      const what = q !== undefined && q > 0 ? `${who} ${plural(q, 'question')}` : i.asked?.by ? `${who} for more information` : 'You were asked for more information';
      return { now: withAgo(what, i.asked?.at, now), next: 'The request waits until you answer.' };
    }
    case 'triage':
    case 'assessment':
      if (i.reopened) return { now: `Reopened. It is with ${i.holder ?? COORDINATOR} again.`, next: 'Next, they decide who reviews it.' };
      if (i.stageId === 'assessment') return { now: `Being assessed by ${i.holder ?? COORDINATOR}.`, next: 'Next, they decide which IT domains review it.' };
      return { now: withAgo(`With ${i.holder ?? COORDINATOR}`, i.movedAt, now), next: 'Next, they decide who reviews it. They may ask you for more.' };
    case 'domainReview':
      if (n === 0) return { now: 'Being reviewed.', next: 'Next, a governance body decides.' };
      return {
        now: `With ${plural(n, 'IT domain')}, ${k === 0 ? (n === 1 ? 'not signed off yet' : 'none signed off yet') : k >= n ? (n === 1 ? 'signed off' : 'all signed off') : `${k} signed off`}.`,
        next: k >= n ? 'Next, the intake coordinator sends it to governance.' : 'Next, a governance body decides.',
      };
    case 'governance':
      return { now: withAgo(`With governance${governanceWho(i.governanceBody)}`, i.movedAt, now), next: 'Next, you read the decision here.' };
    case 'decided': {
      const d = i.decision;
      const day = dayOf(d?.on, now);
      return { now: `${d?.outcome || 'Decided'}${d?.body ? ` by ${d.body}` : ''}${day ? ` on ${day}` : ''}.`, next: '' };
    }
    case 'disqualified':
      return { now: 'Not taken forward.', next: i.disqualified?.reason ? `“${i.disqualified.reason}”` : '' };
    case 'withdrawn':
      return { now: 'Withdrawn.', next: 'Nothing more happens.' };
    default:
      return { now: `${i.stageLabel || 'In progress'}.`, next: '' };
  }
}

/** Reopened and still at the intake coordinator: the last step in the history is a reopen. Used by the page that has the history. */
export const isReopened = (stageId: string, history: readonly { action: string }[]): boolean =>
  (stageId === 'assessment' || stageId === 'triage') && history.at(-1)?.action === 'reopen';
