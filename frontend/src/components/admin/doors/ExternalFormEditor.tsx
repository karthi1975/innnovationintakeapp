/** ExternalFormEditor: a form in another system. Its link and contacts, the statuses it can have, and the answers a person copies across. */
import { Checkbox, Field, Input, Text, makeStyles, tokens } from '@fluentui/react-components';
import type { CarryOverRow, ExternalFormRequirement } from '@intake/shared/definitions/doors';
import type { Definition } from '@intake/shared/definitions/types';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppButton } from '../../common/index.ts';
import { border, pad, radius } from '../../common/styles.ts';
import { freshId } from '../conditionModel.ts';
import { CommitInput, SelectField } from '../controls.tsx';
import { useKeptAdd } from '../useKeptAdd.ts';
import { ContactSlot } from './ContactFields.tsx';
import { linkProblem } from './doorModel.ts';
import type { Setter } from './RequirementKinds.tsx';

const useStyles = makeStyles({
  group: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  heading: { ...textStyle.heading },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  card: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
    backgroundColor: brand.white,
  },
  list: { margin: 0, paddingLeft: density.pad.cardH, ...textStyle.body },
});

/** The rows have no ids: a row is told by its words (and, for the same words twice, by which of them it is), so it stays itself when one above it goes. */
const keysOf = (rows: readonly CarryOverRow[]): string[] => rows.map((x, i) => `${rows.slice(0, i).filter((y) => y.externalLabel === x.externalLabel).length} ${x.externalLabel}`);

export function ExternalFormEditor({ r, definition, set }: { r: ExternalFormRequirement; definition: Definition; set: Setter }) {
  const styles = useStyles();
  const questions = definition.questions;
  const byId = new Map(questions.map((q) => [q.id, q] as const));
  const setStatuses = (statusOptions: ExternalFormRequirement['statusOptions'], completeStatusIds: string[]): void => void set({ statusOptions, completeStatusIds });
  const setRows = (carryOver: CarryOverRow[]): void => void set({ carryOver });
  const { value: rowText, change: setRowText, added } = useKeptAdd('row', '');
  const rowKeys = keysOf(r.carryOver);
  return (
    <>
      <CommitInput label="The other system" hint="For example, the name of the portal." value={r.system} onCommit={(t) => void set({ system: t })} />
      <CommitInput label="Office that owns the form" hint="The office, not a person." value={r.formOwner} onCommit={(t) => void set({ formOwner: t })} />
      <ContactSlot label="Form owner contact" value={r.ownerContact} onChange={(c) => void set({ ownerContact: c })} />
      <ContactSlot label="Form help contact" value={r.helpContact} onChange={(c) => void set({ helpContact: c })} />
      <CommitInput
        label="Link to the form"
        hint={r.formUrl === null ? 'Not set yet. It must start with https://.' : 'It must start with https://.'}
        value={r.formUrl ?? ''}
        check={(t) => linkProblem(t)}
        onCommit={(t) => void set({ formUrl: t === '' ? null : t })}
      />
      <CommitInput
        label="What the reference is called"
        hint="For example, Request number."
        value={r.referenceLabel}
        check={(t) => (t === '' ? 'Say what the reference is called.' : null)}
        onCommit={(t) => void set({ referenceLabel: t })}
      />

      <div className={styles.group} role="group" aria-label="Statuses of the form">
        <Text as="h4" className={styles.heading}>
          Statuses of the form
        </Text>
        {r.statusOptions.map((o, i) => (
          <div key={o.id} className={styles.card}>
            <CommitInput
              field={`status ${o.id}`}
              label={`Status ${i + 1}`}
              value={o.label}
              check={(t) => (t === '' ? 'A status needs a name.' : null)}
              onCommit={(t) =>
                setStatuses(
                  r.statusOptions.map((x) => (x.id === o.id ? { ...x, label: t } : x)),
                  r.completeStatusIds,
                )
              }
            />
            <Checkbox
              label={`${o.label || `Status ${i + 1}`} means the form is complete`}
              checked={r.completeStatusIds.includes(o.id)}
              onChange={(_, d) => setStatuses(r.statusOptions, d.checked === true ? [...r.completeStatusIds, o.id] : r.completeStatusIds.filter((x) => x !== o.id))}
            />
            <div className={styles.row}>
              <AppButton
                variant="ghost"
                aria-label={`Remove status ${i + 1}: ${o.label}`}
                disabledFocusable={r.statusOptions.length <= 1}
                onClick={
                  r.statusOptions.length <= 1
                    ? undefined
                    : () =>
                        setStatuses(
                          r.statusOptions.filter((x) => x.id !== o.id),
                          r.completeStatusIds.filter((x) => x !== o.id),
                        )
                }
              >
                Remove
              </AppButton>
              {r.statusOptions.length <= 1 ? <span className={styles.note}>A form needs at least one status.</span> : null}
            </div>
          </div>
        ))}
        {r.completeStatusIds.length === 0 ? (
          <p role="status" className={styles.note}>
            Tick the status that means the form is complete.
          </p>
        ) : null}
        <div>
          <AppButton
            variant="secondary"
            onClick={() => {
              const label = `Status ${r.statusOptions.length + 1}`;
              setStatuses([...r.statusOptions, { id: freshId('st.', label, new Set(r.statusOptions.map((x) => x.id))), label }], r.completeStatusIds);
            }}
          >
            Add a status
          </AppButton>
        </div>
      </div>

      <div className={styles.group} role="group" aria-label="Answers to copy across">
        <Text as="h4" className={styles.heading}>
          Answers to copy across
        </Text>
        <p className={styles.note}>Each row sets the other form's wording beside the answers the app already holds.</p>
        {r.carryOver.map((row, i) => (
          <div key={rowKeys[i]} className={styles.card}>
            <CommitInput
              field={`row ${rowKeys[i]}`}
              label={`Other form's question ${i + 1}`}
              value={row.externalLabel}
              check={(t) => (t === '' ? 'Write the other form’s question.' : null)}
              onCommit={(t) => setRows(r.carryOver.map((x, j) => (j === i ? { ...x, externalLabel: t } : x)))}
            />
            <ul className={styles.list} aria-label={`App answers shown for row ${i + 1}`}>
              {row.from.map((id) => (
                <li key={id}>
                  {byId.get(id)?.label ?? 'A question that no longer exists'}{' '}
                  <AppButton
                    variant="ghost"
                    aria-label={`Stop showing “${byId.get(id)?.label ?? id}” in row ${i + 1}`}
                    onClick={() => setRows(r.carryOver.map((x, j) => (j === i ? { ...x, from: x.from.filter((f) => f !== id) } : x)))}
                  >
                    Remove
                  </AppButton>
                </li>
              ))}
            </ul>
            <SelectField
              label={`Add an answer to row ${i + 1}`}
              value=""
              placeholder="Choose a question"
              choices={questions.filter((q) => !row.from.includes(q.id)).map((q) => ({ value: q.id, label: q.label }))}
              onChange={(v) => v !== '' && setRows(r.carryOver.map((x, j) => (j === i ? { ...x, from: [...x.from, v] } : x)))}
            />
            <CommitInput
              label={`Note for row ${i + 1}`}
              hint="Optional"
              value={row.note ?? ''}
              onCommit={(t) => setRows(r.carryOver.map((x, j) => (j === i ? (t === '' ? { externalLabel: x.externalLabel, from: x.from } : { ...x, note: t }) : x)))}
            />
            <div>
              <AppButton variant="ghost" aria-label={`Remove row ${i + 1}: ${row.externalLabel}`} onClick={() => setRows(r.carryOver.filter((_, j) => j !== i))}>
                Remove row
              </AppButton>
            </div>
          </div>
        ))}
        <div className={styles.row}>
          <Field label="Other form's question for a new row">
            <Input value={rowText} onChange={(_, d) => setRowText(d.value)} />
          </Field>
          <AppButton
            variant="secondary"
            disabledFocusable={rowText.trim() === ''}
            onClick={
              rowText.trim() === ''
                ? undefined
                : () => {
                    setRows([...r.carryOver, { externalLabel: rowText.trim(), from: [] }]);
                    added('');
                  }
            }
          >
            Add a row
          </AppButton>
        </div>
      </div>
    </>
  );
}
