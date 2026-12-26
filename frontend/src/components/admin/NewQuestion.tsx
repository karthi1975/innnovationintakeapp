/**
 * NewQuestion: add a question by writing it and choosing its type and section. The identifier is made from the
 * words and is never typed or shown. The new question lands at the end of its section and is selected, so the
 * rest (answers, rules, help) is filled in with the normal editor.
 */
import { Field, Input, makeStyles } from '@fluentui/react-components';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import { FIELD_TYPES } from '@intake/shared/definitions/registries';
import type { Definition, FieldType, Question } from '@intake/shared/definitions/types';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { density } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { SelectField } from './controls.tsx';
import { freshId } from './conditionModel.ts';
import { TYPE_NAMES } from './answerTypes.ts';

/** A question being written, before it is added. The page keeps it, so looking at another item does not lose it. */
export interface QuestionInWriting {
  label: string;
  type: FieldType;
  sectionId: string;
}

export interface NewQuestionProps {
  definition: Definition;
  written: QuestionInWriting | null;
  onWrite: Dispatch<SetStateAction<QuestionInWriting | null>>;
  send: (edit: DefinitionEdit) => Promise<boolean>;
  /** Called once the add was saved: the new id, its words and the section it landed in (at the end of that section). */
  onCreated: (id: string, info: { label: string; sectionId: string }) => void;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
});

export function NewQuestion({ definition, written, onWrite, send, onCreated }: NewQuestionProps) {
  const styles = useStyles();
  const now: QuestionInWriting = written ?? {
    label: '',
    type: 'shortText',
    sectionId: definition.sections[0]?.id ?? '',
  };
  const { label, type, sectionId } = now;
  const [problem, setProblem] = useState<string | null>(null);

  const create = async (): Promise<void> => {
    const text = label.trim();
    if (text === '') {
      setProblem('Write the question first.');
      return;
    }
    if (sectionId === '') {
      setProblem('Choose a section.');
      return;
    }
    setProblem(null);
    const id = freshId(`${sectionId}.`, text, new Set(definition.questions.map((q) => q.id)));
    const item: Question = {
      id,
      sectionId,
      label: text,
      type,
      groups: [1],
      ...(type === 'table'
        ? {
            columns: [
              {
                id: 'col.column-1',
                label: 'Column 1',
                type: 'shortText' as const,
              },
            ],
            constraints: { maxRows: 10 },
          }
        : {}),
      ...(type === 'singleChoice' || type === 'multiChoice'
        ? {
            options: [
              { id: 'opt.first', label: 'First answer' },
              { id: 'opt.second', label: 'Second answer' },
            ],
          }
        : {}),
    };
    // After the last question of its section, so it appears where the person expects it.
    const last = definition.questions.map((q, i) => (q.sectionId === sectionId ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
    const ok = await send({
      op: 'add',
      collection: 'question',
      item,
      index: last + 1,
    });
    if (!ok) return;
    // The next question may have been begun while this one was being saved.
    onWrite((q) => (q?.label.trim() === text ? null : q));
    onCreated(id, { label: text, sectionId });
  };

  return (
    <div className={styles.root}>
      <Field
        label="Question"
        required
        hint="Write it as the person answering will read it."
        validationState={problem ? 'error' : 'none'}
        {...(problem ? { validationMessage: problem } : {})}
      >
        <Input value={label} onChange={(_, d) => onWrite({ ...now, label: d.value })} />
      </Field>
      <SelectField
        label="Answer type"
        value={type}
        choices={FIELD_TYPES.map((t) => ({ value: t, label: TYPE_NAMES[t] }))}
        onChange={(v) => onWrite({ ...now, type: v as FieldType })}
      />
      <SelectField
        label="Section"
        value={sectionId}
        choices={definition.sections.map((s) => ({
          value: s.id,
          label: s.title,
        }))}
        onChange={(v) => onWrite({ ...now, sectionId: v })}
      />
      <div>
        <AppButton variant="secondary" onClick={() => void create()}>
          Add this question
        </AppButton>
      </div>
    </div>
  );
}
