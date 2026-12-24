/**
 * The pieces a brief point and a comparison share (ARCH-evidence-desk ADR-E10, T12): the words, whether the quoted words are
 * still in the request, and the three small controls in a card's button row. The cards themselves are `AppAiDraft`.
 *
 * Who can read what is said in words, beside the button, and never only by colour:
 *   - above the brief and the comparisons: who sees a point, and that adding one to the sign-off note lets the requester read it;
 *   - after Add: that the person who made the request can read the comment once it is signed off (a comparison: check it first);
 *   - words gone: the one sentence, tied to the Add button with `aria-describedby`.
 */
import { makeStyles } from '@fluentui/react-components';
import { textStyle } from '../../../theme/density.ts';
import { AppButton } from '../../common/index.ts';
import { useRequestText } from '../../evidence/index.ts';

export const ADD_LABEL = 'Add to my sign-off note';
/** What an added card says in place of "AI draft, not checked": a person has kept it. */
export const KEPT_STATE = 'Added to your sign-off note';
export const READING = "AI's reading: ";
export const DRAFT_AGAIN = 'Draft again';

/** Above the brief. Where nothing can be added it is what it was before: the team only. */
export const WHO_READS_ADDABLE = 'Drafted by AI from this request. Nobody has checked it. Only your team sees it, unless you add a point to your sign-off note.';
export const WHO_READS_TEAM_ONLY = 'Drafted by AI from this request. Nobody has checked it. Only your team sees it; the person who made the request does not.';
/** Above the comparisons, the same two. */
export const WHO_READS_COMPARISONS_ADDABLE = 'Drafted by AI. Nobody has checked it. These notes are for reading and opening; they are not answers for this request. Only your team sees them, unless you add one to your sign-off note.';
export const WHO_READS_COMPARISONS_TEAM_ONLY = 'Drafted by AI. Nobody has checked it. These notes are for reading and opening; they are not answers for this request. Only your team sees them.';

/** Beside the button, just after Add. */
export const ADDED_WORDS = 'Added. The person who made the request can read your comment once you sign off.';
/** A comparison is about another request, and the AI's sentence can hold details of it. */
export const ADDED_COMPARISON_WORDS = 'Added. Check it before you sign: it is about another request, and the person who made this one can read your comment.';

/** The quoted words are no longer in the request. With an Add button the sentence says why that button is unavailable. */
export const GONE_CANNOT_ADD = 'These words are no longer in the request, so this point cannot be added.';
export const GONE_WORDS = 'These words are no longer in the request.';

/** What "Compared with" writes into the sign-off note. The requester reads that note, so it never names the other request. */
export const COMPARED_NOTE_LEAD = 'Compared with a past request: ';

/**
 * Whether the words a point quotes are no longer anywhere in the request as the page shows it. It can only know inside the desk's
 * providers and with the desk look on; anywhere else nothing is ever "gone", so the coordinator page and the request form are as they were.
 */
export function useWordsGone(on: boolean, quote: string | undefined, questionId: string | undefined, label: string | undefined): boolean {
  const request = useRequestText();
  if (!on || request === null || quote === undefined || quote === '') return false;
  return request.locate({ quote, questionId, label }).kind === 'gone';
}

const useStyles = makeStyles({
  small: { ...textStyle.small, margin: 0, minWidth: 0, overflowWrap: 'anywhere' },
});

export interface AddToNoteButtonProps {
  /** After "Add to my sign-off note: ", for a screen reader: what is being added. */
  about: string;
  added: boolean;
  gone: boolean;
  /** The line that says who can read a point; the button points to it. Absent when there is no such line. */
  whoReadsId: string | undefined;
  /** The sentence that says the words are gone; the button points to it instead while they are. */
  goneId: string;
  onAdd: () => void;
}

/** Unavailable once added (it never repeats) and while the words are gone, and in both cases still reachable by keyboard. */
export function AddToNoteButton({ about, added, gone, whoReadsId, goneId, onAdd }: AddToNoteButtonProps) {
  const unavailable = added || gone;
  return (
    <AppButton
      variant="secondary"
      disabledFocusable={unavailable}
      aria-label={`${ADD_LABEL}: ${about}`}
      aria-describedby={gone && !added ? goneId : whoReadsId}
      onClick={unavailable ? undefined : onAdd}
    >
      {ADD_LABEL}
    </AppButton>
  );
}

/** The one sentence per card about gone words. */
export function GoneNote({ id, canAdd }: { id: string; canAdd: boolean }) {
  const styles = useStyles();
  return (
    <span id={id} className={styles.small}>
      {canAdd ? GONE_CANNOT_ADD : GONE_WORDS}
    </span>
  );
}

/** A polite line that stays in the page, empty, so what is said after Add is announced. */
export function AddedStatus({ words }: { words: string }) {
  const styles = useStyles();
  return (
    <span role="status" aria-live="polite" className={styles.small}>
      {words}
    </span>
  );
}
