/**
 * ContextAnswers: earlier answers with the same meaning as a question this view would otherwise ask again
 * (`view.contextQuestionIds`). They are text, never inputs, and each says where it came from (HCI Memory and load,
 * Mapping). A question not answered is left out: there is nothing to show.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { border, pad, radius } from '../common/styles.ts';
import type { ContextRow } from './types.ts';

const useStyles = makeStyles({
  root: {
    ...textStyle.body,
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
    marginBottom: density.gap.field,
    minWidth: 0,
  },
  title: { ...textStyle.labelDense, margin: 0 },
  list: {
    margin: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
  },
  row: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  value: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  source: { ...textStyle.small, color: brand.slateGray },
});

export function ContextAnswers({ rows }: { rows: readonly ContextRow[] }) {
  const styles = useStyles();
  if (rows.length === 0) return null;
  return (
    <section className={styles.root} aria-label="From your request">
      <h2 className={styles.title}>From your request (read only)</h2>
      <dl className={styles.list}>
        {rows.map((r) => (
          <div key={r.questionId} className={styles.row}>
            <dt>{r.label}</dt>
            <dd className={styles.value}>{r.display}</dd>
            <dd className={styles.source}>{r.source}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
