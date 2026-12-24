/**
 * AppDomainBrief and AppDraftContextLine (ARCH-ai-assistance 2.4 C4, screen S-A4): what the AI was given for a domain's draft, and the
 * brief of what in this request matters for the domain.
 *
 *  - The context line says in words what the draft was made from: this request and past requests the domain reviewed (with
 *    Open links to the ones this reader may open), or this request only and why (HAX G11, make clear why).
 *  - The brief is up to four points, each with the words of THIS request it rests on, labelled as AI-drafted and unchecked.
 *    A point is kept only by "Add to my sign-off note", which hands its text to the page; this component never signs off and
 *    never saves. "Dismiss" hides a point on this screen and, when the page gives `onDismiss`, keeps that choice.
 *  - Nothing here is shown to the requester, and a brief point is never an answer.
 * Colour is never the only signal: every state is words. Focus stays where the person was after "Add"; after "Dismiss" it moves
 * to the brief's heading so a keyboard user is not dropped to the top of the page.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { DraftContextView } from '@intake/shared/api/doors';
import type { ContextReason } from '@intake/shared/ports/ai';
import { Fragment, useId, useRef, useState } from 'react';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppButton, AppLink } from '../../common/index.ts';
import { AppEvidenceLink, useEvidence } from '../../evidence/index.ts';
import { AppAiDraft } from '../AppAiDraft.tsx';
import { quoteLead } from '../quoteLead.ts';
import {
  ADDED_WORDS,
  AddedStatus,
  AddToNoteButton,
  DRAFT_AGAIN,
  GoneNote,
  KEPT_STATE,
  READING,
  useWordsGone,
  WHO_READS_ADDABLE,
  WHO_READS_TEAM_ONLY,
} from './pointParts.tsx';

/** In plain words, why a draft used this request only. */
export const DIRECT_REASON_TEXT: Readonly<Record<Exclude<ContextReason, 'retrieval'>, string>> = {
  requesterTriggered: 'Past requests are only used when staff ask for the draft.',
  notEnabled: 'Past requests are not used for drafts in this IT domain.',
  notSetUp: 'Looking up past requests is not set up yet.',
  notTunedYet: 'Looking up past requests is not ready yet. The match settings have not been set.',
  notIndexedYet: 'This request has not been added to the search yet, so past requests could not be looked up.',
  noMatch: 'No past request was close enough to use.',
  notPermitted: 'No matching past request is one you may open, so none was used.',
  timeout: 'Looking up past requests took too long, so none was used.',
  failed: 'Looking up past requests did not work, so none was used.',
};

const useStyles = makeStyles({
  line: {
    ...textStyle.small,
    margin: 0,
    color: brand.slateGray,
    overflowWrap: 'anywhere',
  },
  refs: { display: 'inline', margin: 0, padding: 0, listStyleType: 'none' },
  ref: { display: 'inline' },
  section: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    minWidth: 0,
  },
  heading: {
    ...textStyle.labelDense,
    margin: 0,
    fontWeight: tokens.fontWeightSemibold,
    ':focus-visible': {
      outlineWidth: tokens.strokeWidthThicker,
      outlineStyle: 'solid',
      outlineColor: brand.red,
    },
  },
  note: { ...textStyle.small, margin: 0, color: brand.slateGray },
  list: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    margin: 0,
    padding: 0,
    listStyleType: 'none',
  },
});

/** "REF · Title", or just the title when the request has no reference. */
const titleLine = (r: { reference: string; title: string }): string => (r.reference.trim() === '' ? r.title : `${r.reference} · ${r.title}`);
const nameOf = (r: { reference: string; title: string }): string => `${r.reference} ${r.title}`.trim();

export interface AppDraftContextLineProps {
  context: DraftContextView;
  /** The IT domain's name, for example "Security". */
  domainLabel: string;
  /** Where "Open" goes for a past request id. */
  openTo: (requestId: string) => string;
  /** `desk`: also says how many AI points were left out, when there is a count (ARCH-evidence-desk ADR-E7). Off by default. */
  look?: 'desk' | undefined;
}

/** "2 AI points were left out because the words they quoted could not be found." The count is of that one reason only. */
const leftOutWords = (n: number): string =>
  n === 1 ? '1 AI point was left out because the words it quoted could not be found.' : `${n} AI points were left out because the words they quoted could not be found.`;

/**
 * What the AI was given. It never says how many past requests were used: the list holds only the ones this reader may open, so a
 * count would give away how many they may not.
 */
export function AppDraftContextLine({ context, domainLabel, openTo, look }: AppDraftContextLineProps) {
  const styles = useStyles();
  const left = look === 'desk' && context.leftOut !== undefined && context.leftOut > 0 ? <p className={styles.line}>{leftOutWords(context.leftOut)}</p> : null;
  if (context.mode === 'retrieval') {
    if (context.refs.length === 0) {
      return (
        <>
          <p className={styles.line}>{`Drafted from this request and past requests ${domainLabel} reviewed. You cannot open any of them, so none are listed.`}</p>
          {left}
        </>
      );
    }
    return (
      <>
        <p className={styles.line}>
          {`Drafted from this request and past requests ${domainLabel} reviewed. You can open: `}
          <span className={styles.refs}>
            {context.refs.map((r, i) => (
              <Fragment key={r.id}>
                <span className={styles.ref}>
                  {`${titleLine(r)} `}
                  <AppLink to={openTo(r.id)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${nameOf(r)} (opens in a new tab)`}>
                    Open
                  </AppLink>
                </span>
                {i < context.refs.length - 1 ? '; ' : '.'}
              </Fragment>
            ))}
          </span>
        </p>
        {left}
      </>
    );
  }
  const why = context.reason === 'retrieval' ? undefined : DIRECT_REASON_TEXT[context.reason];
  return (
    <>
      <p className={styles.line}>{`Drafted from this request only.${why ? ` ${why}` : ''}`}</p>
      {left}
    </>
  );
}

export interface BriefItem {
  id: string;
  text: string;
  /** Word for word from this request. */
  quote: string;
  /** The question the quote was found under (set by the server); shown beside the quote when present. */
  quoteLabel?: string | undefined;
  /** The question whose answer the server found the quote in. Absent on a draft made before it was stored. Says where to look first. */
  quoteQuestionId?: string | undefined;
}

export interface AppDomainBriefProps {
  items: readonly BriefItem[];
  /** Hands the point's text to the sign-off note. Absent when the sign-off note cannot be edited now: then there is no button. */
  onAddToSignOffNote?: ((text: string) => void) | undefined;
  /** Called with the point's id when it is dismissed, so the page can keep that choice. Without it, "Dismiss" hides the point on this screen only. */
  onDismiss?: ((id: string) => void) | undefined;
  /**
   * `desk`: each point also offers "Show in the request" (where the desk's providers are), says so when its words are no longer in the
   * request, and then cannot be added. Off by default: the cards are drawn the same, without either.
   */
  look?: 'desk' | undefined;
  /** `desk` only: asks for a new draft. Given where a draft may be made; a point whose words are gone then offers "Draft again". */
  onDraftAgain?: (() => void) | undefined;
}

interface PointProps {
  p: BriefItem;
  desk: boolean;
  added: boolean;
  /** The line that says who can read a point; absent when nothing can be added. */
  whoReadsId: string | undefined;
  onAdd: (() => void) | undefined;
  onDraftAgain: (() => void) | undefined;
  onDismiss: () => void;
}

function BriefPoint({ p, desk, added, whoReadsId, onAdd, onDraftAgain, onDismiss }: PointProps) {
  const goneId = `${useId()}-gone`;
  const gone = useWordsGone(desk, p.quote, p.quoteQuestionId, p.quoteLabel);
  const blocked = gone && !added;
  const common = {
    name: p.text,
    from: quoteLead('From this request', p.quoteLabel).trimEnd(),
    quote: <q>{p.quote}</q>,
    evidence: desk ? <AppEvidenceLink claimId={p.id} quote={p.quote} questionId={p.quoteQuestionId} label={p.quoteLabel} /> : undefined,
    reading: (
      <>
        <strong>{READING}</strong>
        {p.text}
      </>
    ),
    actions: (
      <>
        {blocked && onDraftAgain ? (
          <AppButton variant="secondary" onClick={onDraftAgain}>
            {DRAFT_AGAIN}
          </AppButton>
        ) : null}
        {onAdd ? <AddToNoteButton about={p.text} added={added} gone={gone} whoReadsId={whoReadsId} goneId={goneId} onAdd={onAdd} /> : null}
        <AppButton variant="ghost" aria-label={`Dismiss brief point: ${p.text}`} onClick={onDismiss}>
          Dismiss
        </AppButton>
        {blocked ? <GoneNote id={goneId} canAdd={onAdd !== undefined} /> : null}
        {onAdd ? <AddedStatus words={added ? ADDED_WORDS : ''} /> : null}
      </>
    ),
  };
  return added ? <AppAiDraft {...common} state="kept" keptWords={KEPT_STATE} /> : <AppAiDraft {...common} state="draft" />;
}

export function AppDomainBrief({ items, onAddToSignOffNote, onDismiss, look, onDraftAgain }: AppDomainBriefProps) {
  const styles = useStyles();
  const uid = useId();
  const evidence = useEvidence();
  const headingRef = useRef<HTMLParagraphElement>(null);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const shown = items.filter((i) => !dismissed.has(i.id));
  const desk = look === 'desk';
  const whoReadsId = onAddToSignOffNote ? `${uid}-who` : undefined;
  // On the desk a brief with no points is one short line: no heading, no note about who reads it, no second sentence.
  if (desk && items.length === 0) return <p className={styles.note}>The AI found no points for the brief.</p>;
  return (
    <section className={styles.section} aria-labelledby={`${uid}-h`}>
      <p id={`${uid}-h`} ref={headingRef} tabIndex={-1} className={styles.heading}>
        Brief
      </p>
      <p id={whoReadsId} className={styles.note}>
        {onAddToSignOffNote ? WHO_READS_ADDABLE : WHO_READS_TEAM_ONLY}
      </p>
      {items.length === 0 ? <p className={styles.note}>The AI had no points for the brief on this request.</p> : null}
      {items.length > 0 && shown.length === 0 ? <p className={styles.note}>You dismissed every point in the brief.</p> : null}
      {shown.length > 0 ? (
        <ul className={styles.list}>
          {shown.map((p) => (
            <li key={p.id}>
              <BriefPoint
                p={p}
                desk={desk}
                added={added.has(p.id)}
                whoReadsId={whoReadsId}
                onAdd={
                  onAddToSignOffNote
                    ? () => {
                        onAddToSignOffNote(p.text);
                        setAdded((prev) => new Set(prev).add(p.id));
                      }
                    : undefined
                }
                onDraftAgain={desk ? onDraftAgain : undefined}
                onDismiss={() => {
                  setDismissed((prev) => new Set(prev).add(p.id));
                  // A claim that is gone from the page cannot stay marked in the request.
                  if (evidence?.active?.claimId === p.id) evidence.clear();
                  onDismiss?.(p.id);
                  // After the card is gone, focus would fall to the page; send it to the heading of this list.
                  setTimeout(() => headingRef.current?.focus(), 0);
                }}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
