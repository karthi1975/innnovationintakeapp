/**
 * "Earlier questions": the rounds of "ask for more information" before the open one, each with who asked, the question and the person's own
 * reply (D-101). One quiet fold, closed, drawn only when there is one. The request page and the reply page say it the same way.
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import type { EarlierInfo } from '@intake/shared/policy/project';
import { AppDisclosure } from '../../components/common/index.ts';
import { dayWords } from '../../components/common/dates.ts';
import { density, textStyle } from '../../theme/density.ts';

const useStyles = makeStyles({
  list: { margin: 0, paddingLeft: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  row: { display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalXXS },
  value: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  small: { ...textStyle.small, color: tokens.colorNeutralForeground2 },
});

const on = (lead: string, iso: string | undefined): string => [lead, dayWords(iso) || undefined].filter(Boolean).join(' on ');

export function EarlierQuestions({ rounds }: { rounds: readonly EarlierInfo[] | undefined }) {
  const styles = useStyles();
  if (!rounds || rounds.length === 0) return null;
  return (
    <AppDisclosure quiet plain title="Earlier questions" count={rounds.length}>
      <ul className={styles.list}>
        {rounds.map((r, i) => (
          <li key={`${r.askedAt ?? ''}-${i}`} className={styles.row}>
            <Text className={styles.small}>{on(r.askedBy ? `${r.askedBy} asked` : 'Asked', r.askedAt)}</Text>
            <span className={styles.value}>{r.question}</span>
            <Text className={styles.small}>{r.reply === undefined ? 'No reply was given.' : on('Your reply', r.repliedAt)}</Text>
            {r.reply === undefined ? null : <span className={styles.value}>{r.reply}</span>}
          </li>
        ))}
      </ul>
    </AppDisclosure>
  );
}
