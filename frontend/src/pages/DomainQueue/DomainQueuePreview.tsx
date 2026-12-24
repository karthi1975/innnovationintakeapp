/**
 * The preview beside the domain queue (from 1024 x 660): what the reviewer needs to decide whether to open it, and no more. Why this IT
 * domain was asked (the words the row already holds), where every IT domain stands (names and states only: the server never sends a
 * reviewer another domain's flag or who has it), and the two longest answers. The dock under it has the one strong step, "Open the
 * review", and a quiet "Assign to me" that says so in place with Undo.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { DomainQueueItem } from '@intake/shared/api/review';
import type { MouseEvent, ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { AppButton } from '../../components/common/AppButton.tsx';
import { AppDoneNote } from '../../components/common/AppDoneNote.tsx';
import { border, radius } from '../../components/common/styles.ts';
import { AppDomainStates } from '../../components/progress/index.ts';
import { useStaffDefinition } from '../../hooks/queries/useQueues.ts';
import { useSubmission } from '../../hooks/queries/useSubmissions.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';

const useStyles = makeStyles({
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  title: { ...textStyle.heading, margin: 0, overflowWrap: 'anywhere', color: text.primary },
  number: { color: text.muted, fontWeight: tokens.fontWeightRegular },
  small: { ...textStyle.small, color: text.muted, margin: 0 },
  fact: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, margin: 0 },
  term: { ...textStyle.small, color: text.muted, margin: 0 },
  words: { ...textStyle.body, color: text.primary, margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', maxWidth: density.width.measure },
  dock: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.inline },
  open: {
    ...textStyle.body,
    display: 'inline-flex',
    alignItems: 'center',
    boxSizing: 'border-box',
    fontWeight: tokens.fontWeightSemibold,
    minHeight: density.size.control,
    minWidth: density.size.target,
    paddingInline: density.pad.controlH,
    ...border(brand.red),
    ...radius(tokens.borderRadiusMedium),
    color: brand.white,
    backgroundColor: brand.red,
    textDecorationLine: 'none',
    ':hover': { color: brand.white, backgroundColor: brand.redDark },
    ':active': { color: brand.white, backgroundColor: brand.redDarker },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.slateGray, outlineOffset: tokens.strokeWidthThick },
  },
});

export const reviewHref = (item: Pick<DomainQueueItem, 'id' | 'domain'>): string => `/submissions/${item.id}/domains/${item.domain}`;

export const sinceWords = (days: number): string => (days <= 0 ? 'today' : days === 1 ? '1 day' : `${days} days`);

/** The first two answers that are real sentences (a text of 6 words or more), in the order of the definition, with their short labels. Chosen by the answer, never by a field type. Read only for the request that is selected. */
function useWhatItIsFor(item: DomainQueueItem): { label: string; text: string }[] {
  const request = useSubmission(item.id);
  const record = request.data?.audience === 'staff' ? request.data.submission : undefined;
  const definition = useStaffDefinition(item.typeId, record?.definitionVersion);
  if (record === undefined || definition.data === undefined) return [];
  return definition.data.questions
    .flatMap((q) => {
      const answer = record.answers[q.id];
      return typeof answer === 'string' && answer.trim().split(/\s+/).length >= 6 ? [{ label: q.shortLabel ?? q.label, text: answer }] : [];
    })
    .slice(0, 2);
}

export interface DomainQueuePreviewProps {
  item: DomainQueueItem;
  /** Moment 1: receives the element that holds the title's words, returns it wrapped. Starts no movement. */
  wrapTitle?: ((title: ReactElement<{ className?: string | undefined }>) => ReactNode) | undefined;
}

export function DomainQueuePreview({ item, wrapTitle }: DomainQueuePreviewProps) {
  const styles = useStyles();
  const facts = useWhatItIsFor(item);
  const asked = item.ageDays <= 0 ? 'asked today' : `asked ${sinceWords(item.ageDays)} ago`;
  return (
    <div className={styles.stack}>
      <div className={styles.stack}>
        <h3 className={styles.title}>
          {item.reference ? <span className={styles.number}>{item.reference} </span> : null}
          {wrapTitle ? wrapTitle(<span>{item.title || 'Untitled idea'}</span>) : (item.title || 'Untitled idea')}
        </h3>
        <p className={styles.small}>{`${item.submitterName}, ${asked}`}</p>
      </div>
      <dl className={mergeClasses(styles.fact)}>
        <dt className={styles.term}>Asked because of</dt>
        <dd className={styles.words}>{item.routedReason || 'No reason recorded'}</dd>
      </dl>
      {item.domains && item.domains.length > 0 ? <AppDomainStates domains={item.domains} you={item.domain} /> : null}
      {facts.map((f) => (
        <dl key={f.label} className={styles.fact}>
          <dt className={styles.term}>{f.label}</dt>
          <dd className={styles.words}>{f.text}</dd>
        </dl>
      ))}
    </div>
  );
}

export interface DomainQueueDockProps {
  item: DomainQueueItem;
  /** Set once this person took it from here: says so beside the button, with Undo. */
  done?: { text: string; undo?: { label: string; onUndo: () => void } | undefined } | undefined;
  busy: boolean;
  onAssign: () => void;
  /** A plain press on "Open the review" goes here (so the title can travel) instead of following the link; a press with a modifier key still follows it. */
  onOpen?: ((href: string) => void) | undefined;
}

export function DomainQueueDock({ item, done, busy, onAssign, onOpen }: DomainQueueDockProps) {
  const styles = useStyles();
  const finished = item.reviewStatus === 'signedOff';
  return (
    <div className={styles.dock}>
      <Link
        to={reviewHref(item)}
        className={styles.open}
        onClick={
          onOpen
            ? (e: MouseEvent<HTMLAnchorElement>) => {
                if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                onOpen(reviewHref(item));
              }
            : undefined
        }
      >
        {finished ? 'Read the review' : 'Open the review'}
      </Link>
      {done ? (
        <AppDoneNote text={done.text} undo={done.undo} />
      ) : item.assignedToMe || finished ? null : (
        <AppButton variant="ghost" disabledFocusable={busy} onClick={busy ? undefined : onAssign}>
          {item.assignee ? `Take over from ${item.assignee.name}` : 'Assign to me'}
        </AppButton>
      )}
    </div>
  );
}

