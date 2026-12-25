/**
 * AppDomainFacts: what is behind an IT domain's name. Why it is needed, who has it, what it said. Every word comes from the record
 * (the rule's deciding answers from `decidingAnswers`, a person's stored reason, the stored quote), never from AI. The one thing AI
 * wrote, its reading of an AI add, stands inside `AppAiDraft`, and only staff are given it.
 *
 * The two audiences have two data types. `RequesterDomainFacts` forbids (with `never`) every field only staff receive, so a staff
 * object cannot be passed to the requester's box: the compiler refuses it (ARCH-all-screens ADR-S2, ADR-S3).
 */
import { makeStyles } from '@fluentui/react-components';
import type { DecidingAnswer } from '@intake/shared/engine/routing/index';
import type { ReactNode } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import { AppAiDraft } from '../ai/AppAiDraft.tsx';
import { AppInlineButton } from '../common/AppInlineButton.tsx';
import { dayWords } from '../common/dates.ts';
import { AppStateMark } from '../progress/AppStateMark.tsx';
import { domainWord, type DomainStateLike } from '../progress/stateWords.ts';

/** What a press on a reason gives the page, so it can mark that answer, or those words, in the request. */
export type DomainReasonRef = { kind: 'answer'; questionId: string } | { kind: 'quote'; quote: string };

interface Added {
  person?: string | undefined;
  at?: string | undefined;
  reason?: string | undefined;
}
type Rule = {
  by: 'rule';
  answers: readonly DecidingAnswer[];
  byCount?: { domains: readonly { domain: string; label: string }[] };
};
type Person = { by: 'person' } & Added;

export type StaffWhy = Rule | Person | { by: 'ai'; quote?: string | undefined; reading?: string | undefined };
/** The requester sees the quote of an AI add, never the AI's reading of it. */
export type RequesterWhy = (Rule & { reading?: never }) | (Person & { reading?: never }) | { by: 'ai'; quote?: string | undefined; reading?: never };

export interface StaffDomainFacts {
  audience: 'staff';
  label: string;
  /** From `decidingAnswers`, or from the stored decision. Absent: the record has nothing to say. */
  why?: StaffWhy | undefined;
  state: DomainStateLike;
  /** The request has not been sent to the IT domains: nothing is waiting yet, so no state and no days are said. */
  notSent?: true | undefined;
  /** Who flagged it as not theirs, when it is flagged. */
  flaggedBy?: string | undefined;
  /** When it is signed off: who, what it said, and the answers it gave. */
  signOff?:
    | {
        by?: string | undefined;
        comment?: string | undefined;
        said?: readonly { question: string; answer: string }[] | undefined;
      }
    | undefined;
}

export interface RequesterDomainFacts {
  audience: 'requester';
  label: string;
  why?: RequesterWhy | undefined;
  /** No "who has it" and no flag: a requester is never given them. */
  state: {
    domain: string;
    label: string;
    state: DomainStateLike['state'];
    since: string;
    assigneeName?: never;
    flagged?: never;
  };
  notSent?: never;
  flaggedBy?: never;
  signOff?: never;
  /** What the requester may read of the sign-off: the comment, and why a sign-off was withdrawn. */
  note?: { comment?: string | undefined; withdrawn?: string | undefined } | undefined;
}

export type DomainFactsData = StaffDomainFacts | RequesterDomainFacts;

export interface AppDomainFactsProps {
  facts: DomainFactsData;
  /** The reader's clock. Tests and screens that fix "today". */
  now?: Date | undefined;
  /** A press on a reason. Without it the reasons are plain words. */
  onReason?: ((ref: DomainReasonRef) => void) | undefined;
}

const useStyles = makeStyles({
  list: { display: 'grid', rowGap: density.gap.field, margin: 0 },
  term: { ...textStyle.small, color: text.muted, margin: 0 },
  detail: {
    ...textStyle.body,
    color: text.primary,
    margin: 0,
    display: 'grid',
    rowGap: density.gap.tight,
    overflowWrap: 'anywhere',
  },
  press: { justifySelf: 'start', textAlign: 'start' },
  state: {
    display: 'flex',
    alignItems: 'center',
    columnGap: density.gap.inline,
  },
});

const NOT_SAID = 'The record does not say why it was asked.';

export function AppDomainFacts({ facts, now = new Date(), onReason }: AppDomainFactsProps) {
  const styles = useStyles();
  const requester = facts.audience === 'requester';
  const pair = (term: ReactNode, detail: ReactNode, key: string) => (
    <div key={key}>
      <dt className={styles.term}>{term}</dt>
      <dd className={styles.detail}>{detail}</dd>
    </div>
  );
  const said = (words: string, ref: DomainReasonRef) =>
    onReason === undefined ? (
      words
    ) : (
      <AppInlineButton className={styles.press} onClick={() => onReason(ref)}>
        {words}
      </AppInlineButton>
    );

  const why = facts.why;
  const rows: ReactNode[] = [];
  if (why === undefined || (why.by === 'rule' && why.answers.length === 0 && (why.byCount?.domains.length ?? 0) === 0)) {
    rows.push(pair('Why', NOT_SAID, 'why'));
  } else if (why.by === 'rule') {
    const others = why.byCount?.domains ?? [];
    rows.push(
      pair(
        requester ? 'Asked because you answered' : 'Asked because of',
        <>
          {why.answers.map((a) => (
            <span key={a.questionId}>
              {said(`${a.label}: ${a.answer}`, {
                kind: 'answer',
                questionId: a.questionId,
              })}
            </span>
          ))}
          {others.length > 0 ? <span>{`${others.length} other IT domains are involved: ${others.map((o) => o.label).join(', ')}.`}</span> : null}
        </>,
        'why',
      ),
    );
  } else if (why.by === 'person') {
    const when = why.at === undefined ? '' : `, ${dayWords(why.at, { now })}`;
    rows.push(pair(`Added by ${why.person ?? 'a person'}${when}`, why.reason === undefined || why.reason === '' ? 'No reason was recorded.' : `\u201C${why.reason}\u201D`, 'why'));
  } else {
    const lead = requester ? 'Added automatically by AI. Your request says' : 'Added automatically by AI. The request says';
    const quote = why.quote === undefined ? 'No words from the request were kept.' : said(`\u201C${why.quote}\u201D`, { kind: 'quote', quote: why.quote });
    const draft = why.reading !== undefined && facts.audience === 'staff' ? <AppAiDraft state="draft" name={facts.label} reading={why.reading} /> : null;
    rows.push(
      pair(
        lead,
        <>
          {quote}
          {draft}
        </>,
        'why',
      ),
    );
  }

  if (facts.audience === 'requester' && facts.note?.comment) rows.push(pair('Comment', `\u201C${facts.note.comment}\u201D`, 'comment'));
  if (facts.audience === 'requester' && facts.note?.withdrawn) rows.push(pair('Sign-off withdrawn', facts.note.withdrawn, 'withdrawn'));
  const s = facts.state;
  const notSent = facts.audience === 'staff' && facts.notSent === true;
  const word = notSent ? 'Not sent yet' : domainWord(s, { now, requester });
  if (facts.audience === 'staff' && s.state === 'signedOff' && facts.signOff !== undefined) {
    const o = facts.signOff;
    rows.push(
      pair(
        `Signed off${o.by === undefined ? '' : ` by ${o.by}`}, ${dayWords(s.since, { now })}`,
        o.comment === undefined || o.comment === '' ? 'No comment.' : `\u201C${o.comment}\u201D`,
        'signed',
      ),
    );
    (o.said ?? []).forEach((a, i) => rows.push(pair(a.question, a.answer, `said-${i}-${a.question}`)));
  } else {
    const staffLine =
      facts.audience !== 'staff' || s.state === 'signedOff' || notSent
        ? null
        : s.flagged === true
          ? `${facts.flaggedBy ?? 'A reviewer'} says it is not for them.`
          : s.assigneeName !== undefined
            ? `${s.assigneeName} has it.`
            : 'Nobody has taken it yet.';
    rows.push(
      pair(
        'Now',
        <>
          <span className={styles.state}>
            <AppStateMark state={s.state} flagged={facts.audience === 'staff' && s.flagged === true} />
            <span>{word}</span>
          </span>
          {staffLine === null ? null : <span>{staffLine}</span>}
        </>,
        'now',
      ),
    );
  }
  return <dl className={styles.list}>{rows}</dl>;
}
