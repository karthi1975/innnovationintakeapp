/** "Answered earlier": follow-up questions answered for an earlier request, read-only and never asked again. One closed fold, only when there are any. */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { SubmitterSubmissionResponse } from '@intake/shared/api/submissions';
import { AppDisclosure } from '../../components/common/index.ts';
import { density } from '../../theme/density.ts';

type EarlierFollowUp = NonNullable<SubmitterSubmissionResponse['view']['infoRequest']>['answeredEarlier'][number];

const useStyles = makeStyles({
  list: { margin: 0, paddingLeft: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  row: { display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalXXS },
  label: { fontWeight: tokens.fontWeightSemibold },
});

/** What was answered, in words. */
export function earlierAnswerText(f: EarlierFollowUp): string {
  const a = f.answer;
  if (a === undefined || a === null) return 'No answer was given.';
  if (typeof a === 'object' && 'cannotAnswer' in a) return "You said: I can't answer this.";
  if (typeof a === 'boolean') return a ? 'Yes' : 'No';
  if (typeof a === 'string') return f.options?.find((o) => o.id === a)?.label ?? a;
  return String(a);
}

export function AnsweredEarlier({ items }: { items: readonly EarlierFollowUp[] }) {
  const styles = useStyles();
  if (items.length === 0) return null;
  return (
    <AppDisclosure quiet plain title="Answered earlier" count={items.length}>
      <ul className={styles.list}>
        {items.map((f) => (
          <li key={f.id} className={styles.row}>
            <span className={styles.label}>{f.label}</span>
            <span>{earlierAnswerText(f)}</span>
          </li>
        ))}
      </ul>
    </AppDisclosure>
  );
}
