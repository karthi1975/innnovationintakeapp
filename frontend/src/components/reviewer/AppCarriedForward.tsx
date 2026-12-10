/**
 * AppCarriedForward: values proposed from an earlier answer, shown as proposals with where they came from
 * (D-13, D-32). Nothing is the analyst's answer until it is confirmed: one at a time, or all of them at once
 * after reading them here. Confirming stores the value and shows it to the submitter (D-41), so that is said
 * where the button is.
 */
import { makeStyles } from '@fluentui/react-components';
import type { CarriedItem } from '@intake/shared/api/workspace';
import type { Question } from '@intake/shared/definitions/types';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppBadge, AppButton, AppDisclosure } from '../common/index.ts';
import { formatAnswer } from '../fields/registry.ts';
import { AppPanel } from './AppPanel.tsx';

export interface AppCarriedForwardProps {
  items: readonly CarriedItem[];
  /** For the plain-text reading of values. */
  questions: readonly Question[];
  busy: boolean;
  onConfirm: (items: readonly CarriedItem[]) => void;
}

const useStyles = makeStyles({
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  item: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', columnGap: density.gap.section, rowGap: density.gap.tight, alignItems: 'start' },
  text: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, minWidth: 0 },
  label: { ...textStyle.labelDense },
  muted: { ...textStyle.small, color: brand.slateGray },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.section, rowGap: density.gap.tight },
  value: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
});

export const isOpen = (c: CarriedItem): boolean => c.status !== 'confirmed';

export function AppCarriedForward({ items, questions, busy, onConfirm }: AppCarriedForwardProps) {
  const styles = useStyles();
  const byId = new Map(questions.map((q) => [q.id, q] as const));
  const read = (id: string, value: unknown): string => {
    const q = byId.get(id);
    if (value === undefined) return 'No answer';
    return q ? formatAnswer(q, value as never) || 'No answer' : typeof value === 'string' ? value : JSON.stringify(value);
  };
  const open = items.filter(isOpen);
  const done = items.filter((c) => !isOpen(c));
  if (items.length === 0) return null;

  return (
    <AppPanel
      title="Carried forward from the submitter"
      aside={open.length > 0 ? <span className={styles.muted}>{`${open.length} to confirm`}</span> : <span className={styles.muted}>All confirmed</span>}
    >
      {open.length > 0 ? (
        <>
          <span className={styles.muted}>These are proposals, not answers yet. Read each, then confirm it. Confirming shows the answer to the submitter.</span>
          <ul className={styles.list}>
            {open.map((c) => (
              <li key={c.targetId} className={styles.item}>
                <div className={styles.text}>
                  <span className={styles.label}>{c.targetLabel}</span>
                  <span className={styles.value}>{`Proposed: ${read(c.targetId, c.suggested)}`}</span>
                  <span className={styles.muted}>{`From the submitter's answer to "${c.sourceLabel}": ${read(c.sourceId, c.sourceValue)}`}</span>
                  <span className={styles.muted}>
                    {c.status === 'sourceChanged' ? 'The submitter changed their answer after you confirmed this. Confirm again to accept the change.' : c.note}
                  </span>
                </div>
                <div>
                  <AppBadge variant={c.status === 'sourceChanged' ? 'warning' : 'info'}>{c.status === 'sourceChanged' ? 'Source changed' : 'To confirm'}</AppBadge>{' '}
                  <AppButton variant="secondary" aria-label={`Confirm: ${c.targetLabel}`} disabledFocusable={busy} onClick={busy ? undefined : () => onConfirm([c])}>
                    Confirm
                  </AppButton>
                </div>
              </li>
            ))}
          </ul>
          {open.length > 1 ? (
            <div>
              <AppButton variant="secondary" disabledFocusable={busy} onClick={busy ? undefined : () => onConfirm(open)}>
                {`Confirm all ${open.length}`}
              </AppButton>
            </div>
          ) : null}
        </>
      ) : null}
      {done.length > 0 ? (
        <AppDisclosure title="Confirmed" count={done.length}>
          <ul className={styles.list}>
            {done.map((c) => (
              <li key={c.targetId} className={styles.text}>
                <span className={styles.label}>{c.targetLabel}</span>
                <span className={styles.muted}>{`Confirmed${c.confirmed ? ` by ${c.confirmed.by}` : ''}. From "${c.sourceLabel}".`}</span>
              </li>
            ))}
          </ul>
        </AppDisclosure>
      ) : null}
    </AppPanel>
  );
}
