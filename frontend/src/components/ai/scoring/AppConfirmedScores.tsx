/**
 * AppConfirmedScores: the confirmed score of each IT domain, read only, for the governance page. A draft is never
 * shown here (AI-3): a domain with only a draft says "no confirmed score yet". Each score is the number and the words,
 * with who confirmed it, and the SAMPLE label while its rubric is a sample (D-5, D-49).
 */
import { makeStyles } from '@fluentui/react-components';
import { useDomainScore } from '../../../hooks/queries/useAiStaff.ts';
import { density } from '../../../theme/density.ts';
import { AppPanel } from '../../reviewer/AppPanel.tsx';
import { AppConfirmedScore } from './AppConfirmedScore.tsx';

const useStyles = makeStyles({
  list: { margin: 0, paddingLeft: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  text: { margin: 0 },
});

function Row({ submissionId, domain, label }: { submissionId: string; domain: string; label: string }) {
  const styles = useStyles();
  const score = useDomainScore(submissionId, domain);
  if (score.isPending) return <li className={styles.text}>{`${label}: loading the score…`}</li>;
  if (score.isError) return <li className={styles.text}>{`${label}: the score could not be read right now. Nothing was changed.`}</li>;
  if (!score.data.rubric) return <li className={styles.text}>{`${label}: this kind of request is not scored by this domain.`}</li>;
  return <li>{score.data.confirmed ? <AppConfirmedScore confirmed={score.data.confirmed} rubric={score.data.rubric} domainLabel={label} /> : <p className={styles.text}>{`${label}: no confirmed score yet.`}</p>}</li>;
}

export function AppConfirmedScores({ submissionId, domains }: { submissionId: string; domains: readonly { id: string; label: string }[] }) {
  const styles = useStyles();
  return (
    <AppPanel title="Scores from each IT domain">
      {domains.length === 0 ? (
        <p className={styles.text}>No IT domain is scoring this request.</p>
      ) : (
        <ul className={styles.list} aria-label="Confirmed scores">
          {domains.map((d) => (
            <Row key={d.id} submissionId={submissionId} domain={d.id} label={d.label} />
          ))}
        </ul>
      )}
    </AppPanel>
  );
}
