/**
 * AppConfirmedScore: a score a named reviewer confirmed, read only. It shows the number and the words together,
 * who confirmed it and when, whether they changed the AI's draft, the rubric's SAMPLE label when it has one, and
 * the reasons per criterion. It is the only form of a score the submitter ever reads.
 */
import { makeStyles } from '@fluentui/react-components';
import type { ConfirmedScoreView, ScoreRubricView } from '@intake/shared/api/ai';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppBadge } from '../../common/index.ts';
import { formatWhen } from '../../submission/format.ts';
import { scoreText, scoreWords } from './scoreWords.ts';

export interface AppConfirmedScoreProps {
  confirmed: ConfirmedScoreView;
  rubric?: ScoreRubricView | undefined;
  /** The domain, when the score is listed among others. */
  domainLabel?: string | undefined;
  /** Show the rubric's SAMPLE label beside the score. A screen that already shows the banner turns it off. */
  showSampleLabel?: boolean | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, minWidth: 0 },
  line: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  score: { ...textStyle.heading },
  text: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  small: { ...textStyle.small, color: brand.slateGray },
  list: { margin: 0, paddingLeft: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
});

export function AppConfirmedScore({ confirmed, rubric, domainLabel, showSampleLabel = true }: AppConfirmedScoreProps) {
  const styles = useStyles();
  const words = scoreWords(confirmed.score, rubric);
  return (
    <div className={styles.root}>
      <div className={styles.line}>
        <AppBadge variant="success">Confirmed</AppBadge>
        {domainLabel ? <span className={styles.score}>{domainLabel}</span> : null}
        <span className={styles.score}>{scoreText(confirmed.score, rubric)}</span>
        {words ? <span>{words}</span> : null}
        {confirmed.sampleLabel && showSampleLabel ? <AppBadge variant="warning">{confirmed.sampleLabel}</AppBadge> : null}
        {confirmed.outdatedLabel ? <AppBadge variant="warning">{confirmed.outdatedLabel}</AppBadge> : null}
      </div>
      <span className={styles.small}>{`Confirmed by ${confirmed.confirmedBy}${formatWhen(confirmed.confirmedAt) ? `, ${formatWhen(confirmed.confirmedAt)}` : ''}${confirmed.edited ? '. Edited by the reviewer from the AI draft' : ''}.`}</span>
      <p className={styles.text}>{confirmed.rationale}</p>
      {confirmed.criteria && confirmed.criteria.length > 0 ? (
        <ul className={styles.list} aria-label="Score by criterion">
          {confirmed.criteria.map((c) => (
            <li key={c.id}>
              <strong>{c.label}</strong>
              {`: ${scoreText(c.score, rubric)}. ${c.note}`}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
