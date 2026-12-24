/**
 * AppEvidenceLink: the control on an AI claim that shows the requester's own words (ARCH-evidence-desk ADR-E3, ADR-E4).
 *
 *   <AppEvidenceLink claimId={s.id} quote={s.quote} questionId={s.quoteQuestionId} label={s.quoteLabel} goneText="..." />
 *
 * Two panes: a button, "Show in the request" then "Shown in the request". One press calls `show()` on the EvidenceContext
 * and focus stays on the button. Moving the request pane, opening its group, marking and announcing belong to
 * AppRequestReader, not here. Both labels sit in one grid cell (the unused one hidden from everyone), so the button never
 * changes width and its neighbours never move.
 * One column: the same button is a disclosure (`aria-expanded`); the question and the answer, marked, open under it.
 *
 * What it draws, by where the words are (`locate`):
 *   here      the button, and "The same words are in N other answers." when other answers hold them too
 *   gone      `goneText` if given, else nothing (the card says it once; the wording depends on what the card can do)
 *   notShown  "These words are from an answer this page does not show.", no button
 *   no provider (either one): nothing at all, so the workspace and the request form work as they do today
 *
 * The place is worked out on every render, so a mark can never sit on text that has changed.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useId, useState } from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { density, mediaQuery, textStyle } from '../../theme/density.ts';
import { border as edge, surface, text as textColour } from '../../theme/semantic.ts';
import { AppButton } from '../common/AppButton.tsx';
import { border, pad, radius } from '../common/styles.ts';
import { AppMarkedText } from './AppMarkedText.tsx';
import { useEvidence } from './EvidenceContext.tsx';
import { useRequestText } from './RequestTextContext.tsx';

export interface AppEvidenceLinkProps {
  /** Identifies the claim, so its button can say "Shown". */
  claimId: string;
  quote: string;
  /** The question the server matched the quote in. Absent on drafts made before the id was stored. */
  questionId?: string | undefined;
  label?: string | undefined;
  /** Said instead of the button when the words are no longer in the request. */
  goneText?: string | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', rowGap: density.gap.tight, minWidth: 0 },
  both: { display: 'inline-grid', alignItems: 'center', justifyItems: 'center' },
  one: { gridArea: '1 / 1' },
  hidden: { visibility: 'hidden' },
  note: { ...textStyle.small, margin: 0, color: textColour.muted },
  words: {
    ...border(edge.quiet),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
    backgroundColor: surface.card,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.tight,
    alignSelf: 'stretch',
    minWidth: 0,
  },
  question: { ...textStyle.small, margin: 0, color: textColour.muted },
  answer: { ...textStyle.body, margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: density.width.measure, color: textColour.primary },
});

export const NOT_SHOWN_TEXT = 'These words are from an answer this page does not show.';
const others = (n: number): string => `The same words are in ${n} other ${n === 1 ? 'answer' : 'answers'}.`;

export function AppEvidenceLink({ claimId, quote, questionId, label, goneText }: AppEvidenceLinkProps) {
  const styles = useStyles();
  const evidence = useEvidence();
  const requestText = useRequestText();
  const twoPanes = useMediaQuery(mediaQuery.desk);
  const [open, setOpen] = useState(false);
  const wordsId = useId();
  if (evidence === null || requestText === null) return null;

  const place = requestText.locate({ quote, questionId, label });
  if (place.kind === 'gone') return goneText === undefined ? null : <p className={styles.note}>{goneText}</p>;
  if (place.kind === 'notShown') return <p className={styles.note}>{NOT_SHOWN_TEXT}</p>;

  const shown = twoPanes && evidence.active?.claimId === claimId;
  const name = `${shown ? 'Shown' : 'Show'} in the request: ${place.label}`;
  const press = (): void => {
    if (twoPanes) evidence.show({ claimId, quote, questionId: place.questionId, label: place.label });
    else setOpen((v) => !v);
  };

  return (
    <div className={styles.root}>
      {twoPanes ? (
        <AppButton variant="ghost" aria-label={name} onClick={press}>
          <span className={styles.both}>
            <span className={mergeClasses(styles.one, shown && styles.hidden)} aria-hidden={shown ? true : undefined}>Show in the request</span>
            <span className={mergeClasses(styles.one, !shown && styles.hidden)} aria-hidden={shown ? undefined : true}>Shown in the request</span>
          </span>
        </AppButton>
      ) : (
        <AppButton variant="ghost" aria-label={name} aria-expanded={open} aria-controls={open ? wordsId : undefined} onClick={press}>
          Show in the request
        </AppButton>
      )}
      {place.otherCount > 0 ? <p className={styles.note}>{others(place.otherCount)}</p> : null}
      {!twoPanes && open ? (
        <div className={styles.words} id={wordsId}>
          <p className={styles.question}>{place.label}</p>
          <p className={styles.answer}>
            <AppMarkedText text={place.text} range={place.range} on />
          </p>
        </div>
      ) : null}
    </div>
  );
}
