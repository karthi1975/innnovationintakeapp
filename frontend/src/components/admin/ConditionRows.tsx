/** ConditionRows: the rows and groups of a rule in the rule builder, every one chosen from lists. A row that is not finished says what is missing. */
import { Checkbox, Input, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { Question } from '@intake/shared/definitions/types';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { GROUP_MODE_TEXT, emptyGroup, emptyLeaf, operatorsFor, type GroupMode, type GroupRow, type LeafRow, type RowNode } from './conditionModel.ts';
import { SelectField } from './controls.tsx';

const useStyles = makeStyles({
  group: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
    backgroundColor: brand.white,
  },
  nested: { backgroundColor: brand.background },
  row: { display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1.4fr) minmax(0, 1.6fr) auto', columnGap: density.gap.inline, alignItems: 'start' },
  rowProblem: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight },
  options: { display: 'flex', flexDirection: 'column' },
});

const MODES = Object.entries(GROUP_MODE_TEXT).map(([value, label]) => ({ value, label }));

export interface ConditionRowsProps {
  rows: GroupRow;
  byId: ReadonlyMap<string, Question>;
  /** The questions a row may read. */
  allowed: readonly Question[];
  /** Derived facts a routing rule may read (id to words). */
  facts: ReadonlyMap<string, string>;
  /** What is missing, by the key of the row. */
  problems: ReadonlyMap<string, string>;
  update: (key: string, change: (n: RowNode) => RowNode) => void;
  removeRow: (key: string) => void;
}

export function ConditionRows({ rows, byId, allowed, facts: factMap, problems, update, removeRow }: ConditionRowsProps) {
  const styles = useStyles();
  const allowedIds = new Set(allowed.map((q) => q.id));
  const addTo = (key: string, node: RowNode): void => update(key, (n) => (n.kind === 'group' ? { ...n, children: [...n.children, node] } : n));

  const leafControls = (row: LeafRow) => {
    const q = row.fact ? undefined : byId.get(row.ref);
    const ops = q ? operatorsFor(q) : [];
    const op = ops.find((o) => o.id === row.op);
    const kind = row.fact ? 'number' : op?.value;
    const numberOps = [
      { id: 'gt', label: 'is more than' },
      { id: 'gte', label: 'is at least' },
      { id: 'lt', label: 'is less than' },
      { id: 'lte', label: 'is at most' },
      { id: 'eq', label: 'is exactly' },
    ];
    const choices = [...allowed.map((x) => ({ value: x.id, label: x.label })), ...[...factMap].map(([id, text]) => ({ value: `fact:${id}`, label: text }))];
    const selectedValue = row.ref === '' ? '' : row.fact ? `fact:${row.ref}` : row.ref;
    // A question already in the rule that is no longer offered stays visible so it can be changed.
    const withCurrent = row.ref !== '' && !row.fact && !allowedIds.has(row.ref) && byId.has(row.ref) ? [{ value: row.ref, label: byId.get(row.ref)!.label }, ...choices] : choices;
    return (
      <div className={styles.row}>
        <SelectField
          label="Question"
          hideLabel
          value={selectedValue}
          placeholder="Choose a question"
          choices={withCurrent}
          onChange={(v) =>
            update(row.key, () => (v.startsWith('fact:') ? { ...row, ref: v.slice(5), fact: true, op: 'gt', value: '' } : { ...row, ref: v, fact: false, op: '', value: '' }))
          }
        />
        <SelectField
          label="How to compare"
          hideLabel
          value={row.op}
          placeholder="Choose how"
          choices={row.fact ? numberOps.map((o) => ({ value: o.id, label: o.label })) : ops.map((o) => ({ value: o.id, label: o.label }))}
          onChange={(v) => update(row.key, () => ({ ...row, op: v, value: '' }))}
          disabled={row.ref === ''}
        />
        {kind === 'option' && q?.options ? (
          <SelectField
            label="Answer"
            hideLabel
            value={row.value}
            placeholder="Choose an answer"
            choices={q.options.map((o) => ({ value: o.id, label: o.label }))}
            onChange={(v) => update(row.key, () => ({ ...row, value: v }))}
          />
        ) : kind === 'options' && q?.options ? (
          <div role="group" aria-label="Answers" className={styles.options}>
            {q.options.map((o) => (
              <Checkbox
                key={o.id}
                label={o.label}
                checked={row.value.split('\n').includes(o.id)}
                onChange={(_, d) =>
                  update(row.key, () => ({
                    ...row,
                    value: (d.checked ? [...row.value.split('\n').filter(Boolean), o.id] : row.value.split('\n').filter((x) => x && x !== o.id)).join('\n'),
                  }))
                }
              />
            ))}
          </div>
        ) : kind === 'number' || kind === 'text' || kind === 'date' ? (
          <Input
            aria-label="Value"
            type={kind === 'number' ? 'number' : kind === 'date' ? 'date' : 'text'}
            value={row.value}
            onChange={(_, d) => update(row.key, () => ({ ...row, value: d.value }))}
          />
        ) : (
          <span />
        )}
        <AppButton variant="ghost" aria-label={`Remove this condition`} onClick={() => removeRow(row.key)}>
          Remove
        </AppButton>
      </div>
    );
  };

  const renderGroup = (g: GroupRow, depth: number) => (
    <div key={g.key} className={mergeClasses(styles.group, depth > 0 && styles.nested)} role="group" aria-label={depth === 0 ? 'Conditions' : 'Group of conditions'}>
      <SelectField label="Combine with" value={g.mode} choices={MODES} onChange={(v) => update(g.key, (n) => (n.kind === 'group' ? { ...n, mode: v as GroupMode } : n))} />
      {g.children.map((c) => (
        <div key={c.key}>
          {c.kind === 'leaf' ? leafControls(c) : renderGroup(c, depth + 1)}
          {c.kind === 'leaf' && problems.has(c.key) ? <p className={styles.rowProblem}>Not finished: {problems.get(c.key)}</p> : null}
          {c.kind === 'group' && depth + 1 > 0 ? (
            <AppButton variant="ghost" aria-label="Remove this group" onClick={() => removeRow(c.key)}>
              Remove group
            </AppButton>
          ) : null}
        </div>
      ))}
      {g.children.length === 0 ? <p className={styles.rowProblem}>No conditions yet.</p> : null}
      <div className={styles.actions}>
        <AppButton variant="secondary" onClick={() => addTo(g.key, emptyLeaf())}>
          Add a condition
        </AppButton>
        {depth === 0 ? (
          <AppButton variant="secondary" onClick={() => addTo(g.key, emptyGroup('any'))}>
            Add a group
          </AppButton>
        ) : null}
      </div>
    </div>
  );

  return renderGroup(rows, 0);
}
