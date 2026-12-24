/**
 * QuestionEditor: one question, as the admin sees it: wording, short name, answer type, answers, whether it is
 * required, why we ask, section, groups, and the show/hide rule. Every change is ONE typed edit sent at once with the
 * revision the editor last saw (`send`). Removing a question first says what depends on it.
 *
 * HCI: Mapping (the admin writes in the submitter's words; ids are never shown or typed), Constraints (only valid
 * answer types, operators and options are offered; a short name over 24 characters is refused beside the box),
 * Tolerance (removal says what depends on the question and names it on the button), Feedback (the saved or refused
 * state is in the page's save line; a refused edit says why).
 */
import { Checkbox, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Text, makeStyles, tokens } from '@fluentui/react-components';
import type { ExplainResponse } from '@intake/shared/api/admin';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import { FIELD_TYPES } from '@intake/shared/definitions/registries';
import type { AnswerValue, Condition, Definition, FieldType, Option, Question } from '@intake/shared/definitions/types';
import { collectRefs } from '@intake/shared/engine/condition/index';
import { useState } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppDialog, AppRadioGroup } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { AppConditionBuilder } from './AppConditionBuilder.tsx';
import { CommitInput, CommitTextarea, SelectField } from './controls.tsx';
import { earlierThan, freshId, describeCondition } from './conditionModel.ts';
import { TableColumnsEditor } from './doors/TableColumnsEditor.tsx';

/** Plain names for the answer types (the admin never sees the type ids). */
export const TYPE_NAMES: Readonly<Record<FieldType, string>> = {
  shortText: 'Short text',
  longText: 'Long text',
  number: 'Number',
  money: 'Money (US dollars)',
  date: 'Date',
  singleChoice: 'Choose one',
  multiChoice: 'Choose any',
  yesNo: 'Yes or No',
  yesNoDescribe: 'Yes or No, then describe',
  person: 'A person',
  approvedSponsor: 'Approved sponsor (from the list)',
  moneyRange: 'Money range (US dollars)',
  table: 'Table',
};

/** Types whose answers come from a list the admin writes. */
const HAS_OPTIONS: Readonly<Record<FieldType, boolean>> = {
  shortText: false, longText: false, number: false, money: false, date: false, singleChoice: true, multiChoice: true, yesNo: false, yesNoDescribe: false, person: false, approvedSponsor: false, moneyRange: false, table: false,
};

const SHORT_LABEL_MAX = 24;

export interface QuestionEditorProps {
  question: Question;
  definition: Definition;
  send: (edit: DefinitionEdit) => Promise<boolean>;
  onSelectQuestion: (id: string | null) => void;
  answers: Readonly<Record<string, AnswerValue | undefined>>;
  onAnswerChange: (id: string, value: AnswerValue | undefined) => void;
  explainOnServer: (condition: Condition, answers: Record<string, AnswerValue>) => Promise<ExplainResponse>;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  group: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  heading: { ...textStyle.heading },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight, alignItems: 'center' },
  optionRow: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight, alignItems: 'flex-end', ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), ...pad(density.pad.rowV, density.pad.rowH) },
  optionLabel: { flexGrow: 1, minWidth: density.width.term },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  list: { margin: 0, paddingLeft: density.pad.cardH, ...textStyle.body },
  small: { width: density.width.shortInput },
});

/** What else in the definition reads or lists this question, in words. */
export function dependentsOf(def: Definition, id: string): string[] {
  const out: string[] = [];
  const reads = (c: Condition | boolean | undefined): boolean => typeof c === 'object' && c !== null && collectRefs(c).some((r) => 'answer' in r && r.answer === id);
  for (const q of def.questions) {
    if (q.id === id) continue;
    if (reads(q.visibleWhen)) out.push(`The question “${q.label}” is shown only depending on this answer.`);
    if (reads(q.required)) out.push(`The question “${q.label}” is required depending on this answer.`);
    if (q.carryForward?.from === id) out.push(`The question “${q.label}” is filled from this answer.`);
  }
  for (const v of def.views) if (v.questionIds.includes(id)) out.push(`It is on the page “${v.title}”.`);
  const labelOf = (domain: string): string => def.domains.find((d) => d.id === domain)?.label ?? domain;
  for (const r of def.routing.rules) if (r.mode === 'computed' && reads(r.when)) out.push(`The routing rule for ${labelOf(r.domain)} reads this answer.`);
  for (const r of def.routing.rules) if (r.mode === 'manual' && r.factIds.includes(id)) out.push(`The routing rule for ${labelOf(r.domain)} shows this answer to the analyst.`);
  for (const rb of def.rubrics) for (const c of rb.criteria) if (c.evidenceQuestionIds.includes(id)) out.push(`The rubric criterion “${c.label}” uses it as evidence.`);
  for (const t of def.workflow.transitions) for (const r of t.requires) if ('condition' in r && reads(r.condition)) out.push(`The step “${t.label}” has a requirement that reads this answer.`);
  return out;
}

export function QuestionEditor({ question: q, definition, send, onSelectQuestion, answers, onAnswerChange, explainOnServer }: QuestionEditorProps) {
  const styles = useStyles();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [requiredWhen, setRequiredWhen] = useState(typeof q.required === 'object');
  const [prevId, setPrevId] = useState(q.id);
  if (prevId !== q.id) {
    setPrevId(q.id);
    setRequiredWhen(typeof q.required === 'object');
  }

  const questions = definition.questions;
  const byIdMap = new Map(questions.map((x) => [x.id, x] as const));
  const earlier = earlierThan(questions, q.id);
  const set = (fields: Partial<Question>, clear?: string[]): Promise<boolean> => send({ op: 'update', collection: 'question', id: q.id, set: fields, ...(clear ? { clear } : {}) });
  const optionsHere = HAS_OPTIONS[q.type];
  const options = q.options ?? [];
  const index = questions.findIndex((x) => x.id === q.id);
  const sameSection = questions.filter((x) => x.sectionId === q.sectionId);
  const posInSection = sameSection.findIndex((x) => x.id === q.id);

  const setOptions = (next: Option[]): Promise<boolean> => set({ options: next });
  const requiredMode = typeof q.required === 'object' || requiredWhen ? 'when' : q.required === true ? 'always' : 'never';
  const dependents = dependentsOf(definition, q.id);

  const defaultOptions = (): Option[] => [{ id: freshId('opt.', 'first answer', new Set()), label: 'First answer' }, { id: freshId('opt.', 'second answer', new Set()), label: 'Second answer' }];
  const changeType = (type: FieldType): Promise<boolean> => {
    if (type === q.type) return Promise.resolve(true);
    if (q.columns !== undefined && type !== 'table') {
      // Leaving a table: its columns and row limit go with it; limits that are not about rows stay.
      const { maxRows, ...rest } = q.constraints ?? {};
      const keeps = Object.keys(rest).length > 0;
      const clear = ['columns', ...(maxRows !== undefined && !keeps ? ['constraints'] : [])];
      const answers = HAS_OPTIONS[type] ? { options: defaultOptions() } : {};
      return set({ type, ...(maxRows !== undefined && keeps ? { constraints: rest } : {}), ...answers }, clear);
    }
    if (type === 'table') {
      return set({ type, columns: [{ id: 'col.column-1', label: 'Column 1', type: 'shortText' }], constraints: { ...q.constraints, maxRows: q.constraints?.maxRows ?? 10 } }, q.options ? ['options'] : undefined);
    }
    if (HAS_OPTIONS[type]) {
      return set({ type, options: options.length > 0 ? options : defaultOptions() });
    }
    return set({ type }, q.options ? ['options'] : undefined);
  };

  const duplicate = (): void => {
    const taken = new Set(questions.map((x) => x.id));
    const label = `${q.label} (copy)`;
    const id = freshId(`${q.sectionId}.`, label, taken);
    const copy: Question = { ...structuredClone(q), id, label };
    delete copy.shortLabel;
    void send({ op: 'add', collection: 'question', item: copy, index: index + 1 }).then((ok) => ok && onSelectQuestion(id));
  };

  const move = (to: number): void => void send({ op: 'move', collection: 'question', id: q.id, toIndex: to });
  const upTo = posInSection > 0 ? questions.findIndex((x) => x.id === sameSection[posInSection - 1]!.id) : -1;
  const downTo = posInSection < sameSection.length - 1 ? questions.findIndex((x) => x.id === sameSection[posInSection + 1]!.id) : -1;

  return (
    <div className={styles.root}>
      <div className={styles.group}>
        <CommitInput
          label="Question"
          required
          hint="Write it as the person answering will read it."
          value={q.label}
          check={(t) => (t === '' ? 'A question needs wording.' : null)}
          onCommit={(t) => void set({ label: t })}
        />
        <CommitInput
          label="Short name"
          hint={`Up to ${SHORT_LABEL_MAX} characters. Shown in the step bar.`}
          value={q.shortLabel ?? ''}
          check={(t) => (t.length > SHORT_LABEL_MAX ? `Up to ${SHORT_LABEL_MAX} characters. This is ${t.length}.` : null)}
          onCommit={(t) => void (t === '' ? set({}, ['shortLabel']) : set({ shortLabel: t }))}
        />
        <SelectField label="Answer type" value={q.type} choices={FIELD_TYPES.map((t) => ({ value: t, label: TYPE_NAMES[t] }))} onChange={(v) => void changeType(v as FieldType)} />
      </div>

      {q.columns ? (
        <TableColumnsEditor
          columns={q.columns}
          maxRows={q.constraints?.maxRows}
          onColumns={(columns) => void set({ columns })}
          onMaxRows={(maxRows) => void set({ constraints: { ...q.constraints, maxRows } })}
        />
      ) : null}

      {optionsHere ? (
        <div className={styles.group} role="group" aria-label="Answers to choose from">
          <Text as="h3" className={styles.heading}>
            Answers to choose from
          </Text>
          {options.map((o, i) => (
            <div key={o.id} className={styles.optionRow}>
              <div className={styles.optionLabel}>
                <CommitInput
                  label={`Answer ${i + 1}`}
                  value={o.label}
                  check={(t) => (t === '' ? 'An answer needs wording.' : null)}
                  onCommit={(t) => void setOptions(options.map((x) => (x.id === o.id ? { ...x, label: t } : x)))}
                />
              </div>
              <AppButton variant="secondary" aria-label={`Move answer ${i + 1} up`} disabledFocusable={i === 0} onClick={i === 0 ? undefined : () => void setOptions(swap(options, i, i - 1))}>
                Up
              </AppButton>
              <AppButton variant="secondary" aria-label={`Move answer ${i + 1} down`} disabledFocusable={i === options.length - 1} onClick={i === options.length - 1 ? undefined : () => void setOptions(swap(options, i, i + 1))}>
                Down
              </AppButton>
              <AppButton variant="ghost" aria-label={`Remove answer ${i + 1}: ${o.label}`} onClick={() => void setOptions(options.filter((x) => x.id !== o.id))}>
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
                void setOptions([...options, { id: freshId('opt.', `${q.id} ${label}`, taken), label }]);
              }}
            >
              Add an answer
            </AppButton>
          </div>
        </div>
      ) : null}

      <div className={styles.group} role="group" aria-label="Required or not">
        <AppRadioGroup
          label="Must it be answered?"
          value={requiredMode}
          options={[
            { value: 'always', label: 'Always' },
            { value: 'never', label: 'Never' },
            { value: 'when', label: 'Only when…', hint: 'It is required only in some cases that you describe below.' },
          ]}
          onChange={(v) => {
            if (v === 'when') setRequiredWhen(true);
            else {
              setRequiredWhen(false);
              void send({ op: 'setRequired', questionId: q.id, required: v === 'always' });
            }
          }}
        />
        {requiredMode === 'when' ? (
          <AppConditionBuilder
            label="Required rule"
            condition={typeof q.required === 'object' ? q.required : null}
            allowed={earlier}
            everyQuestion={questions}
            scopeNote="Only questions before this one can be used."
            resultWords={{ yes: 'The question would be required.', no: 'The question would not be required.' }}
            answers={answers}
            onAnswerChange={onAnswerChange}
            onChange={(c) => void send({ op: 'setRequired', questionId: q.id, required: c ?? false })}
            explainOnServer={explainOnServer}
          />
        ) : null}
      </div>

      <div className={styles.group}>
        <CommitTextarea
          label="Why we ask, and an example"
          hint="Shown to the person under “Why we ask”."
          value={q.help ?? ''}
          onCommit={(t) => void (t === '' ? set({}, ['help']) : set({ help: t }))}
        />
        <CommitInput label="Note under the question" hint="One short line that is always visible." value={q.caption ?? ''} onCommit={(t) => void (t === '' ? set({}, ['caption']) : set({ caption: t }))} />
        <SelectField label="Section" value={q.sectionId} choices={definition.sections.map((s) => ({ value: s.id, label: s.title }))} onChange={(v) => void set({ sectionId: v })} />
        <div role="group" aria-label="Source groups">
          <Field label="Source groups" hint="The groups of the source document this question belongs to.">
            <div className={styles.actions}>
              {[1, 2, 3].map((g) => (
                <Checkbox
                  key={g}
                  label={`Group ${g}`}
                  checked={q.groups.includes(g)}
                  onChange={(_, d) => void set({ groups: (d.checked ? [...q.groups, g] : q.groups.filter((x) => x !== g)).sort() })}
                />
              ))}
            </div>
          </Field>
        </div>
      </div>

      <div className={styles.group} role="group" aria-label="Who answers and what AI may read">
        <Text as="h3" className={styles.heading}>
          Who answers and what AI may read
        </Text>
        <SelectField
          label="Where is it answered?"
          hint="A question of an IT domain is answered by that IT domain only and kept apart from the request's answers."
          value={q.scope === 'door' ? 'door' : 'request'}
          choices={[
            { value: 'request', label: 'The request (shared by everyone)' },
            { value: 'door', label: 'An IT domain (kept apart)' },
          ]}
          onChange={(v) => void (v === 'door' ? set({ scope: 'door' }) : set({}, ['scope']))}
        />
        <Checkbox
          label="AI must never read the answer"
          checked={q.aiExcluded === true}
          onChange={(_, d) => void (d.checked === true ? set({ aiExcluded: true }) : set({}, ['aiExcluded']))}
        />
        <p className={styles.note}>{q.aiExcluded === true ? 'AI will not read this answer. Switch it off if AI may read it.' : 'Use it for answers that name people.'}</p>
      </div>

      <div className={styles.group} role="group" aria-label="Show or hide this question">
        <Text as="h3" className={styles.heading}>
          Show or hide
        </Text>
        {q.visibleWhen === undefined ? (
          <p className={styles.note}>This question is always shown. To show it only in some cases, add a rule.</p>
        ) : (
          <p className={styles.note}>Shown only when {describeCondition(q.visibleWhen, { questions: byIdMap })}.</p>
        )}
        <AppConditionBuilder
          key={q.id}
          label="Show or hide rule"
          condition={q.visibleWhen ?? null}
          allowed={earlier}
          everyQuestion={questions}
          scopeNote={earlier.length === 0 ? 'No question comes before this one, so there is nothing to base a rule on.' : 'Only questions before this one can be used.'}
          resultWords={{ yes: 'The question would be shown.', no: 'The question would be hidden.' }}
          withReason
          removable={q.visibleWhen !== undefined}
          answers={answers}
          onAnswerChange={onAnswerChange}
          onChange={(c) => void send({ op: 'setVisibleWhen', questionId: q.id, condition: c })}
          explainOnServer={explainOnServer}
        />
      </div>

      <div className={styles.group} role="group" aria-label="Arrange this question">
        <Text as="h3" className={styles.heading}>
          Arrange
        </Text>
        <div className={styles.actions}>
          <AppButton variant="secondary" disabledFocusable={upTo < 0} onClick={upTo < 0 ? undefined : () => move(upTo)}>
            Move up
          </AppButton>
          <AppButton variant="secondary" disabledFocusable={downTo < 0} onClick={downTo < 0 ? undefined : () => move(downTo)}>
            Move down
          </AppButton>
          <div className={styles.small}>
            <SelectField
              label={`Position of this question in the section`}
              hideLabel
              value={String(posInSection)}
              choices={sameSection.map((x, i) => ({ value: String(i), label: `Position ${i + 1} of ${sameSection.length}` }))}
              onChange={(v) => {
                const target = sameSection[Number(v)];
                if (target) move(questions.findIndex((x) => x.id === target.id));
              }}
            />
          </div>
          <AppButton variant="secondary" onClick={duplicate}>
            Duplicate
          </AppButton>
          <AppButton variant="secondary" onClick={() => setConfirmRemove(true)}>
            Remove this question…
          </AppButton>
        </div>
      </div>

      {confirmRemove ? (
        <AppDialog open modalType="alert" onOpenChange={(_, d) => !d.open && setConfirmRemove(false)}>
          <DialogSurface>
            <DialogBody>
              <DialogTitle>Remove “{q.label}”?</DialogTitle>
              <DialogContent>
                {dependents.length === 0 ? (
                  <p>Nothing else depends on this question.</p>
                ) : (
                  <>
                    <p>This is used elsewhere. Removing it leaves these without it, and the checks will say what to fix:</p>
                    <ul className={styles.list}>
                      {dependents.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  </>
                )}
                <p className={styles.note}>Requests already started keep their version. Undo it from Changes until you publish.</p>
              </DialogContent>
              <DialogActions>
                <AppButton variant="secondary" onClick={() => setConfirmRemove(false)}>
                  Keep it
                </AppButton>
                <AppButton
                  variant="danger"
                  onClick={() => {
                    setConfirmRemove(false);
                    void send({ op: 'remove', collection: 'question', id: q.id }).then((ok) => ok && onSelectQuestion(null));
                  }}
                >
                  Remove “{q.label}”
                </AppButton>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </AppDialog>
      ) : null}
    </div>
  );
}

function swap<T>(list: readonly T[], a: number, b: number): T[] {
  const next = [...list];
  [next[a], next[b]] = [next[b]!, next[a]!];
  return next;
}

