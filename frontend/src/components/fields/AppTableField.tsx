/**
 * table: Field frame + a small grid of text and number cells, one row per entry, up to `constraints.maxRows`.
 * Every cell is named "Row n, <column>" for assistive technology; rows are added and removed with real buttons
 * (reachable by keyboard); removing a row that has content asks first (HCI Tolerance). The count shows
 * "n of max rows" (HCI Constraints). Free text, so the frame shows the patient-details caption.
 */
import { DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Input, Textarea, makeStyles, tokens } from '@fluentui/react-components';
import type { Question, TableColumn } from '@intake/shared/definitions/types';
import { useEffect, useRef, useState } from 'react';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';
import { AppButton, AppDialog } from '../common/index.ts';
import { AppFieldFrame } from './AppFieldFrame.tsx';
import type { FieldControlProps } from './types.ts';
import { asTable } from './values.ts';

type Row = Record<string, string | number>;

const DEFAULT_MAX_ROWS = 10;
const NUMBER_COLUMNS: ReadonlySet<string> = new Set(['number']);
const LONG_COLUMNS: ReadonlySet<string> = new Set(['longText']);

const maxRowsOf = (q: Question): number => Math.min(q.constraints?.maxRows ?? DEFAULT_MAX_ROWS, 20);

export const formatTable = (q: Question, value: unknown): string => {
  const rows = asTable(value)?.rows ?? [];
  const cols = q.columns ?? [];
  return rows
    .map((r) => cols.filter((c) => r[c.id] !== undefined && r[c.id] !== '').map((c) => `${c.label}: ${String(r[c.id])}`).join(', '))
    .filter((line) => line !== '')
    .join('\n');
};

const rowHasContent = (r: Row): boolean => Object.values(r).some((c) => (typeof c === 'string' ? c.trim() !== '' : true));

const useStyles = makeStyles({
  wrap: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  scroll: { overflowX: 'auto' },
  table: { borderCollapse: 'collapse', width: '100%' },
  th: { ...textStyle.labelDense, textAlign: 'start', paddingBottom: density.gap.tight, paddingRight: density.gap.inline },
  td: { verticalAlign: 'top', paddingBottom: density.gap.tight, paddingRight: density.gap.inline },
  cell: { width: '100%' },
  footer: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.field },
  count: { ...textStyle.small, color: tokens.colorNeutralForeground2 },
  hidden: { ...visuallyHidden },
  empty: { ...textStyle.body, color: tokens.colorNeutralForeground2, margin: 0 },
});

function NumberCell({ label, value, onChange, onBlur, id, readOnly }: { readOnly: boolean; label: string; value: number | undefined; onChange: (n: number | undefined) => void; onBlur: (() => void) | undefined; id: string }) {
  const parse = (t: string): number | undefined => {
    if (t.trim() === '') return undefined;
    const n = Number(t);
    return Number.isFinite(n) ? n : undefined;
  };
  const [text, setText] = useState(value === undefined ? '' : String(value));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (parse(text) !== value) setText(value === undefined ? '' : String(value));
  }
  return (
    <Input
      id={id}
      aria-label={label}
      type="number"
      inputMode="decimal"
      readOnly={readOnly || undefined}
      value={text}
      style={{ width: '100%' }}
      onChange={(_, d) => {
        setText(d.value);
        onChange(parse(d.value));
      }}
      onBlur={onBlur}
    />
  );
}

export function AppTableField({ question, value, onChange, onBlur, required, error, phiWarning, status, anchorId }: FieldControlProps) {
  const styles = useStyles();
  const columns: TableColumn[] = question.columns ?? [];
  const rows: Row[] = asTable(value)?.rows ?? [];
  const max = maxRowsOf(question);
  const full = rows.length >= max;

  const [confirmIndex, setConfirmIndex] = useState<number | null>(null);
  const focusRow = useRef<number | null>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLTableSectionElement>(null);

  // After a row is added, the cursor goes to its first cell.
  useEffect(() => {
    if (focusRow.current === null) return;
    bodyRef.current?.querySelectorAll('tr')[focusRow.current]?.querySelector<HTMLElement>('input, textarea')?.focus();
    focusRow.current = null;
  });

  const emit = (next: Row[]): void => onChange(next.length === 0 ? undefined : { rows: next });

  const setCell = (i: number, col: TableColumn, cell: string | number | undefined): void => {
    emit(
      rows.map((r, at) => {
        if (at !== i) return r;
        const copy: Row = { ...r };
        if (cell === undefined || cell === '') delete copy[col.id];
        else copy[col.id] = cell;
        return copy;
      }),
    );
  };

  const add = (): void => {
    if (full) return;
    emit([...rows, {}]);
    focusRow.current = rows.length;
  };

  const remove = (i: number): void => {
    emit(rows.filter((_, at) => at !== i));
    setConfirmIndex(null);
    footerRef.current?.querySelector('button')?.focus();
  };

  return (
    <AppFieldFrame question={question} required={required} error={error} phiCaption={phiWarning} status={status} anchorId={anchorId} grouped>
      {(a) => (
        <div role="group" aria-labelledby={a.labelId} aria-describedby={a.describedBy} className={styles.wrap}>
          {rows.length === 0 ? (
            <p className={styles.empty}>No rows yet. Use Add row to start.</p>
          ) : (
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    {columns.map((c) => (
                      <th key={c.id} scope="col" className={styles.th}>
                        {c.label}
                      </th>
                    ))}
                    <th scope="col" className={styles.th}>
                      <span className={styles.hidden}>Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody ref={bodyRef}>
                  {rows.map((row, i) => (
                    <tr key={i}>
                      {columns.map((c) => {
                        const label = `Row ${i + 1}, ${c.label}`;
                        const cellId = `${a.id}-${i}-${c.id}`;
                        const cell = row[c.id];
                        return (
                          <td key={c.id} className={styles.td}>
                            {NUMBER_COLUMNS.has(c.type) ? (
                              <NumberCell readOnly={a.readOnly} id={cellId} label={label} value={typeof cell === 'number' ? cell : undefined} onChange={(n) => setCell(i, c, n)} onBlur={onBlur} />
                            ) : LONG_COLUMNS.has(c.type) ? (
                              <Textarea
                                id={cellId}
                                aria-label={label}
                                readOnly={a.readOnly || undefined}
                                rows={2}
                                resize="vertical"
                                className={styles.cell}
                                style={{ width: '100%' }}
                                value={typeof cell === 'string' ? cell : ''}
                                onChange={(_, d) => setCell(i, c, d.value)}
                                onBlur={onBlur}
                              />
                            ) : (
                              <Input
                                id={cellId}
                                aria-label={label}
                                readOnly={a.readOnly || undefined}
                                style={{ width: '100%' }}
                                value={typeof cell === 'string' ? cell : ''}
                                onChange={(_, d) => setCell(i, c, d.value)}
                                onBlur={onBlur}
                              />
                            )}
                          </td>
                        );
                      })}
                      <td className={styles.td}>
                        <AppButton
                          variant="secondary"
                          disabledFocusable={a.readOnly}
                          aria-label={`Remove row ${i + 1}`}
                          onClick={() => (rowHasContent(row) ? setConfirmIndex(i) : remove(i))}
                        >
                          Remove
                        </AppButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div ref={footerRef} className={styles.footer}>
            <AppButton variant="secondary" disabledFocusable={full || a.readOnly} onClick={add}>
              Add row
            </AppButton>
            <span className={styles.count} aria-live="polite">
              {rows.length} of {max} rows{full ? '. Remove a row to add another.' : ''}
            </span>
          </div>
          {confirmIndex !== null ? (
            <AppDialog open modalType="alert">
              <DialogSurface>
                <DialogBody>
                  <DialogTitle>{`Remove row ${confirmIndex + 1}?`}</DialogTitle>
                  <DialogContent>What you typed in this row will be lost.</DialogContent>
                  <DialogActions>
                    <AppButton variant="secondary" onClick={() => setConfirmIndex(null)}>
                      Keep row
                    </AppButton>
                    <AppButton variant="danger" onClick={() => remove(confirmIndex)}>
                      {`Remove row ${confirmIndex + 1}`}
                    </AppButton>
                  </DialogActions>
                </DialogBody>
              </DialogSurface>
            </AppDialog>
          ) : null}
        </div>
      )}
    </AppFieldFrame>
  );
}
