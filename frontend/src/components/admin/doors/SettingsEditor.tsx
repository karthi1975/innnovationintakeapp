/**
 * The settings of one requirement, each one a decision the Director has not always made yet. A setting that is
 * undecided shows "Not decided" with its open-question number, in words and in a badge (never colour alone); its
 * picker starts with nothing chosen, because "not chosen" is not a choice. Pickers offer only what is valid: the
 * stages the requirement can be open in, the steps it can hold up, and so on. A decided setting can be put back to
 * "not decided". Nothing here is given a default.
 *
 * HCI: Perceptibility (undecided is stated, with where it is tracked), Constraints (only valid choices; a choice
 * that is not valid is shown with the reason), Tolerance (any decision can be taken back), Mapping (stage and step
 * names, never ids).
 */
import { Checkbox, Text, makeStyles } from '@fluentui/react-components';
import type { ExplainResponse } from '@intake/shared/api/admin';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { DoorRequirement, RequirementSettings, ResponsibleRole } from '@intake/shared/definitions/doors';
import type { AnswerValue, Condition, Definition } from '@intake/shared/definitions/types';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppBadge, AppButton, AppRadioGroup } from '../../common/index.ts';
import { AppConditionBuilder } from '../AppConditionBuilder.tsx';
import { useHadKept } from '../keptWords.ts';
import { useState, type ReactNode } from 'react';
import { notDecidedText, roleNames, SETTING_KEYS, SETTING_LABELS, settingNumbers, stageChoices, transitionChoices, type SettingKey } from './doorModel.ts';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  setting: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
  heading: { ...textStyle.labelDense, margin: 0 },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  list: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
});

export interface SettingsEditorProps {
  requirement: DoorRequirement;
  definition: Definition;
  send: (edit: DefinitionEdit) => Promise<boolean>;
  answers: Readonly<Record<string, AnswerValue | undefined>>;
  onAnswerChange: (id: string, value: AnswerValue | undefined) => void;
  explainOnServer: (condition: Condition, answers: Record<string, AnswerValue>) => Promise<ExplainResponse>;
}

export function SettingsEditor({ requirement: r, definition, send, answers, onAnswerChange, explainOnServer }: SettingsEditorProps) {
  const styles = useStyles();
  const begun = useHadKept('rule appliesWhen');
  const [whenMode, setWhenMode] = useState<'always' | 'when' | null>(begun ? 'when' : r.settings.appliesWhen === 'always' ? 'always' : r.settings.appliesWhen ? 'when' : null);
  const [prevId, setPrevId] = useState(r.id);
  if (prevId !== r.id) {
    setPrevId(r.id);
    setWhenMode(r.settings.appliesWhen === 'always' ? 'always' : r.settings.appliesWhen ? 'when' : null);
  }
  const s = r.settings;
  const names = roleNames(definition);
  const save = (key: keyof RequirementSettings, value: RequirementSettings[keyof RequirementSettings]): void =>
    void send({ op: 'update', collection: 'doorRequirement', id: r.id, set: { settings: { ...s, [key]: value } } });
  const saveRecorded = (value: boolean | null): void => void send({ op: 'update', collection: 'doorRequirement', id: r.id, set: { allowRecordedElsewhere: value } } as DefinitionEdit);

  const frame = (key: SettingKey, decided: boolean, body: ReactNode, undo: () => void) => {
    const label = SETTING_LABELS[key];
    return (
      <div key={key} className={styles.setting} role="group" aria-label={label}>
        <div className={styles.head}>
          <Text as="h4" className={styles.heading}>
            {label}
          </Text>
          {decided ? <AppBadge variant="success">Decided</AppBadge> : <AppBadge variant="warning">{notDecidedText(settingNumbers(r, key))}</AppBadge>}
          {decided ? (
            <AppButton variant="ghost" aria-label={`Mark "${label}" as not decided`} onClick={undo}>
              Mark as not decided
            </AppButton>
          ) : null}
        </div>
        {body}
      </div>
    );
  };

  const stages = stageChoices(definition, r);
  const openIn = s.openIn ?? [];
  const steps = transitionChoices(definition, s.openIn);
  const responsible = s.responsible ?? [];
  const toggle = <T extends string>(list: readonly T[], item: T, on: boolean): T[] => (on ? [...list, item] : list.filter((x) => x !== item));
  const requestQuestions = definition.questions.filter((q) => q.scope !== 'door');

  return (
    <div className={styles.root}>
      {SETTING_KEYS.map((key) => {
        switch (key) {
          case 'responsible':
            return frame(
              key,
              s.responsible !== null,
              <div className={styles.list}>
                <p className={styles.note}>Choose everyone who does the work. {responsible.length > 1 ? `${names[responsible[0]!]} is told first.` : 'The first one chosen is told first.'}</p>
                  {(['submitter', 'ba', 'reviewer'] as ResponsibleRole[]).map((role) => (
                    <Checkbox key={role} label={names[role]} checked={responsible.includes(role)} onChange={(_, d) => save('responsible', toggle(responsible, role, d.checked === true))} />
                  ))}
              </div>,
              () => save('responsible', null),
            );
          case 'openIn':
            return frame(
              key,
              s.openIn !== null,
              <div className={styles.list}>
                <p className={styles.note}>Choose the stages in which it can be worked on.</p>
                  {stages.map((st) => (
                    <Checkbox
                      key={st.id}
                      label={st.reason ? `${st.label} (not available: ${st.reason})` : st.label}
                      checked={openIn.includes(st.id)}
                      disabled={st.reason !== undefined && !openIn.includes(st.id)}
                      onChange={(_, d) => save('openIn', toggle(openIn, st.id, d.checked === true))}
                    />
                  ))}
              </div>,
              () => save('openIn', null),
            );
          case 'blocks': {
            const mode = s.blocks === null ? undefined : s.blocks.signOff || s.blocks.transitionIds.length > 0 ? 'blocks' : 'info';
            return frame(
              key,
              s.blocks !== null,
              <>
                <AppRadioGroup
                  label="Does it hold anything up?"
                  value={mode}
                  options={[
                    { value: 'info', label: 'No, it is for information only' },
                    { value: 'blocks', label: 'Yes, until it is complete or waived' },
                  ]}
                  onChange={(v) => save('blocks', v === 'info' ? { signOff: false, transitionIds: [] } : { signOff: true, transitionIds: s.blocks?.transitionIds ?? [] })}
                />
                {s.blocks && mode === 'blocks' ? (
                  <div className={styles.list}>
                    <Checkbox label="The IT domain's sign-off" checked={s.blocks.signOff} onChange={(_, d) => save('blocks', { ...s.blocks!, signOff: d.checked === true })} />
                    {s.openIn === null ? <p className={styles.note}>Decide "When it is open" first. The steps it can hold up depend on it.</p> : null}
                    {steps.map((t) => (
                      <Checkbox
                        key={t.id}
                        label={`The step "${t.label}"`}
                        checked={s.blocks!.transitionIds.includes(t.id)}
                        onChange={(_, d) => save('blocks', { ...s.blocks!, transitionIds: toggle(s.blocks!.transitionIds, t.id, d.checked === true) })}
                      />
                    ))}
                  </div>
                ) : null}
              </>,
              () => save('blocks', null),
            );
          }
          case 'appliesWhen':
            return frame(
              key,
              s.appliesWhen !== null,
              <>
                <AppRadioGroup
                  label="Does it always apply?"
                  value={whenMode ?? undefined}
                  options={[
                    { value: 'always', label: 'Always' },
                    { value: 'when', label: 'Only when…', hint: 'for example, only when there is a vendor' },
                  ]}
                  onChange={(v) => {
                    setWhenMode(v as 'always' | 'when');
                    if (v === 'always') save('appliesWhen', 'always');
                    else if (s.appliesWhen === 'always') save('appliesWhen', null);
                  }}
                />
                {whenMode === 'when' ? (
                  <AppConditionBuilder
                    field="appliesWhen"
                    label={`When ${r.label} applies`}
                    condition={s.appliesWhen !== null && s.appliesWhen !== 'always' ? s.appliesWhen : null}
                    allowed={requestQuestions}
                    everyQuestion={definition.questions}
                    scopeNote="Only questions of the request itself can be used, not answers given by an IT domain."
                    resultWords={{ yes: 'It would apply.', no: 'It would not apply.' }}
                    answers={answers}
                    onAnswerChange={onAnswerChange}
                    onChange={(c) => save('appliesWhen', c)}
                    explainOnServer={explainOnServer}
                  />
                ) : null}
              </>,
              () => {
                setWhenMode(null);
                save('appliesWhen', null);
              },
            );
          case 'submitterSees':
            return frame(
              key,
              s.submitterSees !== null,
              <AppRadioGroup
                label="What does the request owner see?"
                value={s.submitterSees ?? undefined}
                options={[
                  { value: 'nothing', label: 'Nothing' },
                  { value: 'status', label: 'Only whether it is done' },
                  { value: 'statusAndContent', label: 'What is done, and its content' },
                ]}
                onChange={(v) => save('submitterSees', v as 'nothing' | 'status' | 'statusAndContent')}
              />,
              () => save('submitterSees', null),
            );
        }
      })}
      {r.kind === 'requiredDocument'
        ? frame(
            'allowRecordedElsewhere',
            r.allowRecordedElsewhere !== null,
            <AppRadioGroup
              label="When uploads are off, may someone record where the document is kept?"
              value={r.allowRecordedElsewhere === null ? undefined : r.allowRecordedElsewhere ? 'yes' : 'no'}
              options={[
                { value: 'yes', label: 'Yes' },
                { value: 'no', label: 'No' },
              ]}
              onChange={(v) => saveRecorded(v === 'yes')}
            />,
            () => saveRecorded(null),
          )
        : null}
    </div>
  );
}
