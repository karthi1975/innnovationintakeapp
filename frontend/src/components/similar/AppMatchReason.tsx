/**
 * AppMatchReason: why one past request is shown (HCI dynamic rule 5: every result shows its reason). A "Matched by"
 * line in words, then the evidence: the shared phrases, the shared uncommon words, or the two excerpts for a match
 * in meaning. There is no score: nothing here is a number or a bar.
 */
import { makeStyles } from '@fluentui/react-components';
import type { SimilarExplanation, SimilarMatchedBy } from '@intake/shared/api/retrieval';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';

export const MATCHED_BY: Readonly<Record<SimilarMatchedBy, string>> = {
  words: 'Matched on the same words',
  meaning: 'Matched on similar meaning (AI)',
  wordsAndMeaning: 'Matched on the same words and similar meaning (AI)',
};

const quoted = (items: readonly string[]): string => items.map((t) => `“${t}”`).join(', ');

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, minWidth: 0 },
  by: { margin: 0, ...textStyle.small, color: brand.slateGray },
  text: { margin: 0, overflowWrap: 'anywhere' },
  excerpts: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, margin: 0 },
});

export interface AppMatchReasonProps {
  matchedBy: SimilarMatchedBy;
  explanation: SimilarExplanation;
  /** Opt in: the "Matched on ..." line is left out, because the list around it already says it once. Absent: drawn as always. */
  omitBy?: boolean | undefined;
}

export function AppMatchReason({ matchedBy, explanation, omitBy }: AppMatchReasonProps) {
  const styles = useStyles();
  return (
    <div className={styles.root}>
      {omitBy === true ? null : <p className={styles.by}>{MATCHED_BY[matchedBy]}</p>}
      {explanation.kind === 'phrases' ? <p className={styles.text}>{`Shared: ${quoted(explanation.phrases)}`}</p> : null}
      {explanation.kind === 'rareWords' ? <p className={styles.text}>{`Shared uncommon words: ${quoted(explanation.words)}`}</p> : null}
      {explanation.kind === 'meaning' ? (
        <>
          <p className={styles.text}>{explanation.label}</p>
          <p className={styles.text}>{`This request: “${explanation.subjectExcerpt}”`}</p>
          <p className={styles.text}>{`That one: “${explanation.otherExcerpt}”`}</p>
        </>
      ) : null}
    </div>
  );
}
