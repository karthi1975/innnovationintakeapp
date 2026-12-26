/** AnswerOptions: the answers to choose from, of a question that has a list: their wording, their order, one more, one less. */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import type { Option } from '@intake/shared/definitions/types';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { freshId } from './conditionModel.ts';
import { CommitInput } from './controls.tsx';

const useStyles = makeStyles({
  group: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  heading: { ...textStyle.heading },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight, alignItems: 'center' },
  optionRow: {
    display: 'flex',
    flexWrap: 'wrap',
    columnGap: density.gap.inline,
    rowGap: density.gap.tight,
    alignItems: 'flex-end',
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
  },
  optionLabel: { flexGrow: 1, minWidth: density.width.term },
});

export interface AnswerOptionsProps {
  questionId: string;
  options: readonly Option[];
  onChange: (next: Option[]) => void;
}

export function AnswerOptions({ questionId, options, onChange }: AnswerOptionsProps) {
  const styles = useStyles();
  return (
    <div className={styles.group} role="group" aria-label="Answers to choose from">
      <Text as="h3" className={styles.heading}>
        Answers to choose from
      </Text>
      {options.map((o, i) => (
        <div key={o.id} className={styles.optionRow}>
          <div className={styles.optionLabel}>
            <CommitInput
              field={`answer ${o.id}`}
              label={`Answer ${i + 1}`}
              value={o.label}
              check={(t) => (t === '' ? 'An answer needs wording.' : null)}
              onCommit={(t) => onChange(options.map((x) => (x.id === o.id ? { ...x, label: t } : x)))}
            />
          </div>
          <AppButton variant="secondary" aria-label={`Move answer ${i + 1} up`} disabledFocusable={i === 0} onClick={i === 0 ? undefined : () => onChange(swap(options, i, i - 1))}>
            Up
          </AppButton>
          <AppButton
            variant="secondary"
            aria-label={`Move answer ${i + 1} down`}
            disabledFocusable={i === options.length - 1}
            onClick={i === options.length - 1 ? undefined : () => onChange(swap(options, i, i + 1))}
          >
            Down
          </AppButton>
          <AppButton variant="ghost" aria-label={`Remove answer ${i + 1}: ${o.label}`} onClick={() => onChange(options.filter((x) => x.id !== o.id))}>
            Remove
          </AppButton>
        </div>
      ))}
      <div className={styles.actions}>
        <AppButton
          variant="secondary"
          onClick={() => {
            const taken = new Set(options.map((x) => x.id));
            const label = `Answer ${options.length + 1}`;
            onChange([...options, { id: freshId('opt.', `${questionId} ${label}`, taken), label }]);
          }}
        >
          Add an answer
        </AppButton>
      </div>
    </div>
  );
}

function swap<T>(list: readonly T[], a: number, b: number): T[] {
  const next = [...list];
  [next[a], next[b]] = [next[b]!, next[a]!];
  return next;
}
