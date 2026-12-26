/**
 * CheckOtherAnswers: the answers that do not stand under "Where it goes", by part, with their short names (S28). A chosen answer stands beside
 * its name, words stand under it. One "Change" for each part goes to its step, and Continue there comes back. On a phone it is a closed fold.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { Question } from '@intake/shared/definitions/types';
import { useId } from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { density, mediaQuery, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import { AppButton, AppDisclosure } from '../common/index.ts';
import type { CheckRow } from '../renderer/types.ts';
import { shortName } from '../routing/checkChange.ts';

const TITLE = 'Your other answers';

const useStyles = makeStyles({
  root: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, minWidth: 0 },
  heading: { ...textStyle.heading, margin: 0 },
  group: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  head: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', columnGap: density.gap.inline },
  part: { ...textStyle.labelDense, margin: 0 },
  list: { margin: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  beside: { display: 'flex', justifyContent: 'space-between', columnGap: density.gap.section },
  name: { color: text.muted, minWidth: 0 },
  value: { margin: 0, minWidth: 0, overflowWrap: 'anywhere' },
  note: { ...textStyle.small, display: 'block', color: tokens.colorNeutralForeground2 },
});

/** Answers of a word or two: they stand beside the name. */
const SHORT: ReadonlySet<Question['type']> = new Set(['yesNo', 'singleChoice', 'number', 'date', 'money', 'moneyRange']);

export interface CheckOtherAnswersProps {
  parts: readonly { name: string; questions: readonly Question[] }[];
  rows: readonly CheckRow[];
  /** Answers that already stand on this page. */
  shown: ReadonlySet<string>;
  onChange: (questionId: string) => void;
}

export function CheckOtherAnswers({ parts, rows, shown, onChange }: CheckOtherAnswersProps) {
  const styles = useStyles();
  const uid = useId();
  const phone = useMediaQuery(mediaQuery.narrow);
  const byId = new Map(rows.map((r) => [r.questionId, r] as const));
  const groups = parts
    .map((p) => ({ name: p.name, items: p.questions.flatMap((q) => (byId.has(q.id) && !shown.has(q.id) ? [{ q, row: byId.get(q.id)! }] : [])) }))
    .filter((g) => g.items.length > 0);
  if (groups.length === 0) return null;
  const list = groups.map((g) => (
    <div key={g.name} className={styles.group}>
      <div className={styles.head}>
        <h3 className={styles.part}>{g.name}</h3>
        <AppButton variant="ghost" aria-label={`Change: ${g.name}`} onClick={() => onChange(g.items[0]!.q.id)}>
          Change
        </AppButton>
      </div>
      <dl className={styles.list}>
        {g.items.map(({ q, row }) => (
          <div key={q.id} className={SHORT.has(q.type) || !row.answered ? styles.beside : undefined}>
            <dt className={styles.name}>{shortName(q)}</dt>
            <dd className={mergeClasses(styles.value, row.answered ? undefined : styles.name)}>
              {row.display}
              {row.note ? <span className={styles.note}>{row.note}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  ));
  return phone ? (
    <AppDisclosure title={TITLE}>
      <div className={styles.root}>{list}</div>
    </AppDisclosure>
  ) : (
    <section aria-labelledby={uid} className={styles.root}>
      <h2 id={uid} className={styles.heading}>
        {TITLE}
      </h2>
      {list}
    </section>
  );
}
