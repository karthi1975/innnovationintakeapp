/**
 * Columns and row limit of a table question: one to six columns, each with a name and a kind of answer (short text,
 * long text or a number), and the most rows a person may add (1 to 20). Controls are disabled with the reason beside
 * them at the limits, never silently.
 *
 * HCI: Constraints (1 to 6 columns, 1 to 20 rows, said as "3 of 6 columns"), Feedback (a bad row limit is refused
 * beside the box), Equity (every control names its column).
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import type { TableColumn } from '@intake/shared/definitions/types';
import { TABLE_COLUMN_TYPES } from '@intake/shared/definitions/registries';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppButton } from '../../common/index.ts';
import { border, pad, radius } from '../../common/styles.ts';
import { freshId } from '../conditionModel.ts';
import { CommitInput, SelectField } from '../controls.tsx';

export const MAX_COLUMNS = 6;
export const MAX_ROWS = 20;
const COLUMN_TYPE_NAMES: Readonly<Record<TableColumn['type'], string>> = { shortText: 'Short text', longText: 'Long text', number: 'Number' };

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  heading: { ...textStyle.heading },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: density.gap.inline, rowGap: density.gap.tight, ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), ...pad(density.pad.rowV, density.pad.rowH) },
  grow: { flexGrow: 1, minWidth: density.width.term },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
});

export interface TableColumnsEditorProps {
  columns: readonly TableColumn[];
  maxRows: number | undefined;
  onColumns: (next: TableColumn[]) => void;
  onMaxRows: (rows: number) => void;
}

export function TableColumnsEditor({ columns, maxRows, onColumns, onMaxRows }: TableColumnsEditorProps) {
  const styles = useStyles();
  const patch = (id: string, fields: Partial<TableColumn>, clear?: 'maxLength'): void =>
    onColumns(
      columns.map((c) => {
        if (c.id !== id) return c;
        const copy: TableColumn = { ...c, ...fields };
        if (clear) delete copy[clear];
        return copy;
      }),
    );
  const swap = (a: number, b: number): void => {
    const next = [...columns];
    [next[a], next[b]] = [next[b]!, next[a]!];
    onColumns(next);
  };
  const full = columns.length >= MAX_COLUMNS;
  return (
    <div className={styles.root} role="group" aria-label="Columns of the table">
      <Text as="h3" className={styles.heading}>
        Columns of the table
      </Text>
      {columns.map((c, i) => (
        <div key={c.id} className={styles.row}>
          <div className={styles.grow}>
            <CommitInput field={`column ${c.id}`} label={`Column ${i + 1}`} value={c.label} check={(t) => (t === '' ? 'A column needs a name.' : null)} onCommit={(t) => patch(c.id, { label: t })} />
          </div>
          <SelectField
            label={`Answer in column ${i + 1}`}
            value={c.type}
            choices={TABLE_COLUMN_TYPES.map((t) => ({ value: t, label: COLUMN_TYPE_NAMES[t] }))}
            onChange={(v) => patch(c.id, { type: v as TableColumn['type'] }, v === 'number' ? 'maxLength' : undefined)}
          />
          <AppButton variant="secondary" aria-label={`Move column ${i + 1} up`} disabledFocusable={i === 0} onClick={i === 0 ? undefined : () => swap(i, i - 1)}>
            Up
          </AppButton>
          <AppButton variant="secondary" aria-label={`Move column ${i + 1} down`} disabledFocusable={i === columns.length - 1} onClick={i === columns.length - 1 ? undefined : () => swap(i, i + 1)}>
            Down
          </AppButton>
          <AppButton variant="ghost" aria-label={`Remove column ${i + 1}: ${c.label}`} disabledFocusable={columns.length <= 1} onClick={columns.length <= 1 ? undefined : () => onColumns(columns.filter((x) => x.id !== c.id))}>
            Remove
          </AppButton>
        </div>
      ))}
      <div className={styles.actions}>
        <AppButton
          variant="secondary"
          disabledFocusable={full}
          onClick={
            full
              ? undefined
              : () => {
                  const label = `Column ${columns.length + 1}`;
                  onColumns([...columns, { id: freshId('col.', label, new Set(columns.map((x) => x.id))), label, type: 'shortText' }]);
                }
          }
        >
          Add a column
        </AppButton>
        <span className={styles.note} role="status">
          {columns.length} of {MAX_COLUMNS} columns{columns.length <= 1 ? '. A table needs at least one.' : full ? '. That is the most.' : '.'}
        </span>
      </div>
      <CommitInput
        label="Most rows a person may add"
        hint={`A whole number from 1 to ${MAX_ROWS}.`}
        value={maxRows === undefined ? '' : String(maxRows)}
        check={(t) => (/^\d+$/.test(t) && Number(t) >= 1 && Number(t) <= MAX_ROWS ? null : `Enter a whole number from 1 to ${MAX_ROWS}.`)}
        onCommit={(t) => onMaxRows(Number(t))}
      />
    </div>
  );
}
