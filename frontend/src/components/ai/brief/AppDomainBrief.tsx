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
import { quoteLead } from '../quoteLead.ts';
import { makeStyles, tokens } from '@fluentui/react-components';
import { Sparkle16Regular } from '@fluentui/react-icons';
import type { DraftContextView } from '@intake/shared/api/doors';
import type { ContextReason } from '@intake/shared/ports/ai';
import { Fragment, useId, useRef, useState } from 'react';
import { brand, statusTint } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppButton, AppLink } from '../../common/index.ts';
import { border, pad, radius } from '../../common/styles.ts';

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

export const ADDED_TEXT = 'Added to your sign-off note.';
export const ADD_LABEL = 'Add to my sign-off note';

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
  card: {
    ...textStyle.body,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    backgroundColor: statusTint.info.background,
    color: statusTint.info.foreground,
    ...border(statusTint.info.border),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
  },
  label: {
    ...textStyle.labelDense,
    display: 'flex',
    alignItems: 'center',
    columnGap: density.gap.tight,
    margin: 0,
  },
  text: {
    margin: 0,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    fontWeight: tokens.fontWeightSemibold,
  },
  quote: { ...textStyle.small, margin: 0, overflowWrap: 'anywhere' },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.inline,
    rowGap: density.gap.inline,
  },
  status: { ...textStyle.small },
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
}

/**
 * What the AI was given. It never says how many past requests were used: the list holds only the ones this reader may open, so a
 * count would give away how many they may not.
 */
export function AppDraftContextLine({ context, domainLabel, openTo }: AppDraftContextLineProps) {
  const styles = useStyles();
  if (context.mode === 'retrieval') {
    if (context.refs.length === 0) {
      return <p className={styles.line}>{`Drafted from this request and past requests ${domainLabel} reviewed. You cannot open any of them, so none are listed.`}</p>;
    }
    return (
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
    );
  }
  const why = context.reason === 'retrieval' ? undefined : DIRECT_REASON_TEXT[context.reason];
  return <p className={styles.line}>{`Drafted from this request only.${why ? ` ${why}` : ''}`}</p>;
}

export interface BriefItem {
  id: string;
  text: string;
  /** Word for word from this request. */
  quote: string;
  /** The question the quote was found under (set by the server); shown beside the quote when present. */
  quoteLabel?: string | undefined;
}

export interface AppDomainBriefProps {
  items: readonly BriefItem[];
  /** Hands the point's text to the sign-off note. Absent when the sign-off note cannot be edited now: then there is no button. */
  onAddToSignOffNote?: ((text: string) => void) | undefined;
  /** Called with the point's id when it is dismissed, so the page can keep that choice. Without it, "Dismiss" hides the point on this screen only. */
  onDismiss?: ((id: string) => void) | undefined;
}

export function AppDomainBrief({ items, onAddToSignOffNote, onDismiss }: AppDomainBriefProps) {
  const styles = useStyles();
  const uid = useId();
  const headingRef = useRef<HTMLParagraphElement>(null);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const shown = items.filter((i) => !dismissed.has(i.id));
  return (
    <section className={styles.section} aria-labelledby={`${uid}-h`}>
      <p id={`${uid}-h`} ref={headingRef} tabIndex={-1} className={styles.heading}>
        Brief
      </p>
      <p className={styles.note}>Drafted by AI from this request. Nobody has checked it. Only your team sees it; the person who made the request does not.</p>
      {items.length === 0 ? <p className={styles.note}>The AI had no points for the brief on this request.</p> : null}
      {items.length > 0 && shown.length === 0 ? <p className={styles.note}>You dismissed every point in the brief.</p> : null}
      {shown.length > 0 ? (
        <ul className={styles.list}>
          {shown.map((p) => (
            <li key={p.id}>
              <div className={styles.card} role="group" aria-label={`AI brief point: ${p.text}`}>
                <p className={styles.label}>
                  <Sparkle16Regular aria-hidden />
                  <span>Drafted by AI, not checked</span>
                </p>
                <p className={styles.text}>{p.text}</p>
                <p className={styles.quote}>
                  <strong>{quoteLead('From this request', p.quoteLabel)}</strong>
                  <q>{p.quote}</q>
                </p>
                <div className={styles.actions}>
                  {onAddToSignOffNote ? (
                    <AppButton
                      variant="secondary"
                      disabledFocusable={added.has(p.id)}
                      aria-label={`${ADD_LABEL}: ${p.text}`}
                      onClick={
                        added.has(p.id)
                          ? undefined
                          : () => {
                              onAddToSignOffNote(p.text);
                              setAdded((prev) => new Set(prev).add(p.id));
                            }
                      }
                    >
                      {ADD_LABEL}
                    </AppButton>
                  ) : null}
                  <AppButton
                    variant="ghost"
                    aria-label={`Dismiss brief point: ${p.text}`}
                    onClick={() => {
                      setDismissed((prev) => new Set(prev).add(p.id));
                      onDismiss?.(p.id);
                      // After the card is gone, focus would fall to the page; send it to the heading of this list.
                      setTimeout(() => headingRef.current?.focus(), 0);
                    }}
                  >
                    Dismiss
                  </AppButton>
                  <span className={styles.status} role="status" aria-live="polite">
                    {added.has(p.id) ? ADDED_TEXT : ''}
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
