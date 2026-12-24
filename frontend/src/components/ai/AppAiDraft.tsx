/**
 * AppAiDraft: the one look and reading order of unchecked AI text (ARCH-evidence-desk ADR-E2).
 *
 * A dotted 2 px edge on a pale cool grey, and the words "AI draft, not checked", mean the AI wrote this and nobody has
 * checked it. A solid edge on white, and the words the caller gives, mean a person has kept it. The requester's own words
 * (`quote`) always come before the AI's `reading`: the evidence first, then what the AI made of it.
 *
 * It owns the look and the order. It does not own what the claim says, what the buttons do, or where the words are found.
 * It draws no icon: the edge and the words say it, so the meaning never depends on a picture or a colour.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { border, pad, radius } from '../common/styles.ts';
import { density, textStyle } from '../../theme/density.ts';
import { ai, surface, text } from '../../theme/semantic.ts';

const useStyles = makeStyles({
  card: {
    ...border(ai.edge, tokens.strokeWidthThick, 'dotted'),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
    backgroundColor: ai.surface,
    color: text.ai,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.tight,
    minWidth: 0,
  },
  kept: {
    ...border(ai.edge, tokens.strokeWidthThick, 'solid'),
    backgroundColor: surface.card,
  },
  state: { ...textStyle.small, margin: 0, fontWeight: tokens.fontWeightSemibold },
  from: { ...textStyle.small, margin: 0 },
  quote: { ...textStyle.body, margin: 0, color: text.primary, fontWeight: tokens.fontWeightSemibold, overflowWrap: 'anywhere' },
  reading: { ...textStyle.body, margin: 0, overflowWrap: 'anywhere' },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight, paddingTop: density.gap.inline },
});

interface Common {
  /** What the AI wrote this about (a domain or a question): it names the group for a screen reader. */
  name: string;
  /** "From this request, for 'Question':" and the like. Optional. */
  from?: ReactNode;
  /** The requester's own words that the claim rests on. Always shown before the reading. Absent when the claim is only the AI's sentence (its words are drawn elsewhere). */
  quote?: ReactNode;
  /** The control that shows the words in the request, and the words opened in place. Sits between the quote and the reading. */
  evidence?: ReactNode;
  /** The AI's reading. */
  reading: ReactNode;
  /** Buttons for what a person may do with it. */
  actions?: ReactNode;
  className?: string;
}

/** The two ways to say "unchecked". A closed list, so no caller can write words that hide it. */
export type UncheckedWords = 'AI draft, not checked' | 'Written by AI, not checked';

export type AppAiDraftProps =
  | (Common & {
      state: 'draft';
      keptWords?: never;
      /** Default "AI draft, not checked". "Written by AI, not checked" is for the AI's own sentence about a request (its group name follows). */
      stateWords?: UncheckedWords;
    })
  | (Common & {
      state: 'kept';
      stateWords?: never;
      /** What to say once a person has kept it, for example "Added to your sign-off note". */
      keptWords: string;
    });

export function AppAiDraft(props: AppAiDraftProps) {
  const styles = useStyles();
  const { name, from, quote, evidence, reading, actions, className } = props;
  const kept = props.state === 'kept';
  const words: UncheckedWords = props.state === 'draft' && props.stateWords !== undefined ? props.stateWords : 'AI draft, not checked';
  const lead = words === 'Written by AI, not checked' && !kept ? 'Written by AI' : 'AI draft';
  return (
    <div role="group" aria-label={`${lead} for: ${name}`} data-ai-state={props.state} className={mergeClasses(styles.card, kept && styles.kept, className)}>
      <p className={styles.state}>{kept ? props.keptWords : words}</p>
      {from !== undefined ? <p className={styles.from}>{from}</p> : null}
      {quote !== undefined ? <p className={styles.quote}>{quote}</p> : null}
      {evidence}
      <p className={styles.reading}>{reading}</p>
      {actions !== undefined ? <div className={styles.actions}>{actions}</div> : null}
    </div>
  );
}
