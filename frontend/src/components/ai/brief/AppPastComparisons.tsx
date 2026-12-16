/**
 * AppPastComparisons: "Compared with past requests" (ARCH-ai-assistance 2.4 C4, screen S-A4). Notes the AI wrote about how past requests
 * this IT domain reviewed are like or unlike this one. They can be read and opened; they are never answers, never copied into one,
 * and nothing here is shown to the requester.
 *
 * Each note names the past request from `refs` (the requests this reader may open, checked by the server on every read). A note whose
 * request is not in `refs` is not shown at all, and nothing says it was left out. "Add to my sign-off note" hands the note's text to
 * the page; this component never signs off and never saves.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { Sparkle16Regular } from '@fluentui/react-icons';
import type { SimilarRequestSummary } from '@intake/shared/api/retrieval';
import { useState } from 'react';
import { brand, statusTint } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppButton, AppDisclosure, AppLink } from '../../common/index.ts';
import { border, pad, radius } from '../../common/styles.ts';
import { quoteLead } from '../quoteLead.ts';
import { ADDED_TEXT, ADD_LABEL } from './AppDomainBrief.tsx';

export interface ComparisonItem {
  id: string;
  /** The past request's id; it must be in `refs` for the note to show. */
  requestId: string;
  point: string;
  quoteHere?: string | undefined;
  quoteThere: string;
  /** The questions the quotes were found under (set by the server); shown beside each quote when present. */
  quoteHereLabel?: string | undefined;
  quoteThereLabel?: string | undefined;
}

export interface AppPastComparisonsProps {
  items: readonly ComparisonItem[];
  /** The past requests this reader may open (from the draft context). */
  refs: readonly SimilarRequestSummary[];
  /** Where "Open" goes for a past request id. */
  openTo: (requestId: string) => string;
  onAddToSignOffNote?: ((text: string) => void) | undefined;
}

const useStyles = makeStyles({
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
  name: {
    margin: 0,
    fontWeight: tokens.fontWeightSemibold,
    overflowWrap: 'anywhere',
  },
  text: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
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

const titleLine = (r: { reference: string; title: string }): string => (r.reference.trim() === '' ? r.title : `${r.reference} · ${r.title}`);
const nameOf = (r: { reference: string; title: string }): string => `${r.reference} ${r.title}`.trim();

export function AppPastComparisons({ items, refs, openTo, onAddToSignOffNote }: AppPastComparisonsProps) {
  const styles = useStyles();
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const byId = new Map(refs.map((r) => [r.id, r] as const));
  const shown = items.flatMap((c) => {
    const ref = byId.get(c.requestId);
    return ref ? [{ c, ref }] : [];
  });
  if (shown.length === 0) return null;
  return (
    <AppDisclosure title="Compared with past requests" count={shown.length}>
      <p className={styles.note}>Drafted by AI. Nobody has checked it. These notes are for reading and opening; they are not answers for this request. Only your team sees them.</p>
      <ul className={styles.list}>
        {shown.map(({ c, ref }) => {
          const name = nameOf(ref);
          return (
            <li key={c.id}>
              <div className={styles.card} role="group" aria-label={`AI comparison with ${name}`}>
                <p className={styles.label}>
                  <Sparkle16Regular aria-hidden />
                  <span>Drafted by AI, not checked</span>
                </p>
                <p className={styles.name}>{`${titleLine(ref)} (${ref.outcome ? `${ref.stageLabel}: ${ref.outcome}` : ref.stageLabel})`}</p>
                <p className={styles.text}>{c.point}</p>
                {c.quoteHere ? (
                  <p className={styles.quote}>
                    <strong>{quoteLead('This request', c.quoteHereLabel)}</strong>
                    <q>{c.quoteHere}</q>
                  </p>
                ) : null}
                <p className={styles.quote}>
                  <strong>{quoteLead('That request', c.quoteThereLabel)}</strong>
                  <q>{c.quoteThere}</q>
                </p>
                <div className={styles.actions}>
                  <AppLink to={openTo(ref.id)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${name} (opens in a new tab)`}>
                    Open
                  </AppLink>
                  {onAddToSignOffNote ? (
                    <AppButton
                      variant="secondary"
                      disabledFocusable={added.has(c.id)}
                      aria-label={`${ADD_LABEL}: comparison with ${name}`}
                      onClick={
                        added.has(c.id)
                          ? undefined
                          : () => {
                              onAddToSignOffNote(`Compared with ${titleLine(ref)}: ${c.point}`);
                              setAdded((prev) => new Set(prev).add(c.id));
                            }
                      }
                    >
                      {ADD_LABEL}
                    </AppButton>
                  ) : null}
                  <span className={styles.status} role="status" aria-live="polite">
                    {added.has(c.id) ? ADDED_TEXT : ''}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </AppDisclosure>
  );
}
