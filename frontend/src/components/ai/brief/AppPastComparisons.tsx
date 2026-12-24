/**
 * AppPastComparisons: "Compared with past requests" (ARCH-ai-assistance 2.4 C4, screen S-A4). Notes the AI wrote about how past requests
 * this IT domain reviewed are like or unlike this one. They can be read and opened; they are never answers, never copied into one,
 * and nothing here is shown to the requester.
 *
 * Each note names the past request from `refs` (the requests this reader may open, checked by the server on every read). A note whose
 * request is not in `refs` is not shown at all, and nothing says it was left out. "Add to my sign-off note" hands the note's text to
 * the page; this component never signs off and never saves.
 *
 * The requester reads the sign-off note, so what is added never names the other request (D-93): "Compared with a past request: ...".
 * Only the words from THIS request can be shown in the request (`desk`); the other request's words never can.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { SimilarRequestSummary } from '@intake/shared/api/retrieval';
import { useId, useState } from 'react';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { text as textColour } from '../../../theme/semantic.ts';
import { AppButton, AppDisclosure, AppLink } from '../../common/index.ts';
import { AppEvidenceLink } from '../../evidence/index.ts';
import { AppAiDraft } from '../AppAiDraft.tsx';
import { quoteLead } from '../quoteLead.ts';
import {
  ADDED_COMPARISON_WORDS,
  AddedStatus,
  AddToNoteButton,
  COMPARED_NOTE_LEAD,
  DRAFT_AGAIN,
  GoneNote,
  KEPT_STATE,
  READING,
  useWordsGone,
  WHO_READS_COMPARISONS_ADDABLE,
  WHO_READS_COMPARISONS_TEAM_ONLY,
} from './pointParts.tsx';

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
  /** The question whose answer in THIS request `quoteHere` was found in. Absent on a draft made before it was stored. The other request's side has none. */
  quoteHereQuestionId?: string | undefined;
}

export interface AppPastComparisonsProps {
  items: readonly ComparisonItem[];
  /** The past requests this reader may open (from the draft context). */
  refs: readonly SimilarRequestSummary[];
  /** Where "Open" goes for a past request id. */
  openTo: (requestId: string) => string;
  onAddToSignOffNote?: ((text: string) => void) | undefined;
  /** `desk`: the words of this request can be shown in the request, and a note whose words are gone cannot be added. Off by default. */
  look?: 'desk' | undefined;
  /** `desk` only: asks for a new draft. Given where a draft may be made; a note whose words are gone then offers "Draft again". */
  onDraftAgain?: (() => void) | undefined;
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
  // The other request's words, in the same type as the first quote of the card (AppAiDraft draws that one).
  there: { ...textStyle.body, margin: 0, overflowWrap: 'anywhere', color: textColour.primary, fontWeight: tokens.fontWeightSemibold },
  lead: { fontWeight: tokens.fontWeightRegular },
});

const titleLine = (r: { reference: string; title: string }): string => (r.reference.trim() === '' ? r.title : `${r.reference} · ${r.title}`);
const nameOf = (r: { reference: string; title: string }): string => `${r.reference} ${r.title}`.trim();

interface CardProps {
  c: ComparisonItem;
  past: SimilarRequestSummary;
  openTo: (requestId: string) => string;
  desk: boolean;
  added: boolean;
  whoReadsId: string | undefined;
  onAdd: (() => void) | undefined;
  onDraftAgain: (() => void) | undefined;
}

function ComparisonCard({ c, past, openTo, desk, added, whoReadsId, onAdd, onDraftAgain }: CardProps) {
  const styles = useStyles();
  const goneId = `${useId()}-gone`;
  const name = nameOf(past);
  const hasHere = c.quoteHere !== undefined && c.quoteHere !== '';
  const gone = useWordsGone(desk && hasHere, c.quoteHere, c.quoteHereQuestionId, c.quoteHereLabel);
  const blocked = gone && !added;
  const there = (
    <>
      <span className={styles.lead}>{quoteLead('That request', c.quoteThereLabel)}</span>
      <q>{c.quoteThere}</q>
    </>
  );
  const common = {
    name: `comparison with ${name}`,
    from: `${titleLine(past)} (${past.outcome ? `${past.stageLabel}: ${past.outcome}` : past.stageLabel})`,
    // This request's words come first. Only they can be shown in the request: the other request's words are never opened here.
    quote: hasHere ? (
      <>
        <span className={styles.lead}>{quoteLead('This request', c.quoteHereLabel)}</span>
        <q>{c.quoteHere}</q>
      </>
    ) : (
      there
    ),
    evidence: hasHere ? (
      <>
        {desk && c.quoteHere !== undefined ? <AppEvidenceLink claimId={c.id} quote={c.quoteHere} questionId={c.quoteHereQuestionId} label={c.quoteHereLabel} /> : null}
        <p className={styles.there}>{there}</p>
      </>
    ) : undefined,
    reading: (
      <>
        <strong>{READING}</strong>
        {c.point}
      </>
    ),
    actions: (
      <>
        <AppLink to={openTo(past.id)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${name} (opens in a new tab)`}>
          Open
        </AppLink>
        {blocked && onDraftAgain ? (
          <AppButton variant="secondary" onClick={onDraftAgain}>
            {DRAFT_AGAIN}
          </AppButton>
        ) : null}
        {onAdd ? <AddToNoteButton about={`comparison with ${name}`} added={added} gone={gone} whoReadsId={whoReadsId} goneId={goneId} onAdd={onAdd} /> : null}
        {blocked ? <GoneNote id={goneId} canAdd={onAdd !== undefined} /> : null}
        {onAdd ? <AddedStatus words={added ? ADDED_COMPARISON_WORDS : ''} /> : null}
      </>
    ),
  };
  return added ? <AppAiDraft {...common} state="kept" keptWords={KEPT_STATE} /> : <AppAiDraft {...common} state="draft" />;
}

export function AppPastComparisons({ items, refs, openTo, onAddToSignOffNote, look, onDraftAgain }: AppPastComparisonsProps) {
  const styles = useStyles();
  const uid = useId();
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const byId = new Map(refs.map((r) => [r.id, r] as const));
  const shown = items.flatMap((c) => {
    const ref = byId.get(c.requestId);
    return ref ? [{ c, ref }] : [];
  });
  if (shown.length === 0) return null;
  const desk = look === 'desk';
  const whoReadsId = onAddToSignOffNote ? `${uid}-who` : undefined;
  return (
    <AppDisclosure title="Compared with past requests" count={shown.length}>
      <p id={whoReadsId} className={styles.note}>
        {onAddToSignOffNote ? WHO_READS_COMPARISONS_ADDABLE : WHO_READS_COMPARISONS_TEAM_ONLY}
      </p>
      <ul className={styles.list}>
        {shown.map(({ c, ref }) => (
          <li key={c.id}>
            <ComparisonCard
              c={c}
              past={ref}
              openTo={openTo}
              desk={desk}
              added={added.has(c.id)}
              whoReadsId={whoReadsId}
              onAdd={
                onAddToSignOffNote
                  ? () => {
                      // The requester reads the sign-off note: it never names the other request.
                      onAddToSignOffNote(`${COMPARED_NOTE_LEAD}${c.point}`);
                      setAdded((prev) => new Set(prev).add(c.id));
                    }
                  : undefined
              }
              onDraftAgain={desk ? onDraftAgain : undefined}
            />
          </li>
        ))}
      </ul>
    </AppDisclosure>
  );
}
