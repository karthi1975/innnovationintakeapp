/**
 * One requirement of an IT domain, edited. Top to bottom: what it is and why the IT domain needs it, whether it is
 * switched on (disabled, with the reason in words, while any setting is undecided), the checks that concern it, who
 * to ask, the settings, and the editor of its kind (questions, produced document with its template, required
 * document, form in another system). Every change is ONE typed edit of this requirement.
 *
 * HCI: Constraints (switching on is refused in words, pickers offer only valid pages and kinds), Perceptibility
 * (on or off and the undecided count are text), Feedback (checks beside the entity), Tolerance (a new requirement
 * starts off; removing names it), Documentation (the purpose is required).
 */
import { DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Text, makeStyles } from '@fluentui/react-components';
import type { ExplainResponse } from '@intake/shared/api/admin';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import type { AnswerValue, Condition, Definition } from '@intake/shared/definitions/types';
import { useState } from 'react';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppBadge, AppButton, AppDialog } from '../../common/index.ts';
import { CommitInput, CommitTextarea } from '../controls.tsx';
import { ContactSlot } from './ContactFields.tsx';
import { AppSampleSetup } from '../../doors/AppSampleSetup.tsx';
import { EntityChecks, type Checks } from './EntityChecks.tsx';
import { ExternalFormEditor } from './ExternalFormEditor.tsx';
import { QuestionsKind, RequiredKind } from './RequirementKinds.tsx';
import { SettingsEditor } from './SettingsEditor.tsx';
import { TemplateEditor } from './TemplateEditor.tsx';
import { activationBlocker, KIND_NAMES, undecidedOf } from './doorModel.ts';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  group: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  heading: { ...textStyle.heading },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
});

export interface RequirementEditorProps {
  requirement: DoorRequirement;
  definition: Definition;
  send: (edit: DefinitionEdit) => Promise<boolean>;
  checks: Checks;
  answers: Readonly<Record<string, AnswerValue | undefined>>;
  onAnswerChange: (id: string, value: AnswerValue | undefined) => void;
  explainOnServer: (condition: Condition, answers: Record<string, AnswerValue>) => Promise<ExplainResponse>;
  onRemoved: () => void;
}

export function RequirementEditor({ requirement: r, definition, send, checks, answers, onAnswerChange, explainOnServer, onRemoved }: RequirementEditorProps) {
  const styles = useStyles();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const set = (fields: Record<string, unknown>, clear?: string[]): Promise<boolean> => send({ op: 'update', collection: 'doorRequirement', id: r.id, set: fields, ...(clear ? { clear } : {}) } as DefinitionEdit);
  const domainLabel = definition.domains.find((d) => d.id === r.domain)?.label ?? r.domain;
  const blocker = activationBlocker(r);
  const open = undecidedOf(r).length;
  const on = r.status === 'active';

  return (
    <div className={styles.root}>
      <div className={styles.group}>
        {r.sampleSetup === true ? <AppSampleSetup openQuestions={r.openQuestions} /> : null}
        <p className={styles.note}>
          {KIND_NAMES[r.kind]} · IT domain: {domainLabel} · Source: {r.source}
        </p>
        <CommitInput label="Name of the requirement" required value={r.label} check={(t) => (t === '' ? 'A requirement needs a name.' : null)} onCommit={(t) => void set({ label: t })} />
        <CommitTextarea
          label="Why this IT domain needs it"
          required
          hint="Shown to whoever does the work. 1 to 400 characters."
          value={r.purpose}
          check={(t) => (t === '' ? 'Say why the IT domain needs it.' : t.length > 400 ? `Up to 400 characters. This is ${t.length}.` : null)}
          onCommit={(t) => void set({ purpose: t })}
        />
      </div>

      <div className={styles.group} role="group" aria-label="Switched on or off">
        <Text as="h3" className={styles.heading}>
          Switched on or off
        </Text>
        <div className={styles.row}>
          <AppBadge variant={on ? 'success' : 'neutral'}>{on ? 'Switched on' : 'Switched off'}</AppBadge>
          <AppButton
            variant={on ? 'secondary' : 'primary'}
            aria-describedby={!on && blocker ? 'activate-reason' : undefined}
            disabledFocusable={!on && blocker !== null}
            onClick={!on && blocker !== null ? undefined : () => void set({ status: on ? 'inactive' : 'active' })}
          >
            {on ? 'Switch off' : 'Switch on'}
          </AppButton>
        </div>
        {!on && blocker ? (
          <p id="activate-reason" className={styles.note}>
            {blocker}
          </p>
        ) : (
          <p className={styles.note}>{on ? 'It is in use for new requests that reach this IT domain.' : 'Every setting is decided. You can switch it on.'}</p>
        )}
        <p className={styles.note}>{open === 0 ? 'Every setting is decided.' : `${open} ${open === 1 ? 'setting is' : 'settings are'} not decided.`}</p>
      </div>

      <div className={styles.group} role="group" aria-label="Checks for this requirement">
        <Text as="h3" className={styles.heading}>
          Checks
        </Text>
        <EntityChecks checks={checks} kind="doorRequirement" id={r.id} label={`“${r.label}”`} />
      </div>

      <div className={styles.group}>
        <Text as="h3" className={styles.heading}>
          Who to ask
        </Text>
        <ContactSlot label="Contact for this requirement" value={r.contact} onChange={(c) => void (c === null ? set({ contact: null }) : set({ contact: c }))} />
      </div>

      <div className={styles.group}>
        <Text as="h3" className={styles.heading}>
          Settings
        </Text>
        <SettingsEditor requirement={r} definition={definition} send={send} answers={answers} onAnswerChange={onAnswerChange} explainOnServer={explainOnServer} />
      </div>

      <div className={styles.group}>
        <Text as="h3" className={styles.heading}>
          {KIND_NAMES[r.kind]}
        </Text>
        {r.kind === 'questions' ? <QuestionsKind r={r} definition={definition} set={set} /> : null}
        {r.kind === 'producedDocument' ? <TemplateEditor template={r.template} questions={definition.questions} onChange={(template) => void set({ template })} /> : null}
        {r.kind === 'requiredDocument' ? <RequiredKind r={r} definition={definition} set={set} /> : null}
        {r.kind === 'externalForm' ? <ExternalFormEditor r={r} definition={definition} set={set} /> : null}
      </div>

      <div className={styles.group}>
        <AppButton variant="secondary" onClick={() => setConfirmRemove(true)}>
          Remove this requirement…
        </AppButton>
      </div>
      {confirmRemove ? (
        <AppDialog open modalType="alert" onOpenChange={(_, d) => !d.open && setConfirmRemove(false)}>
          <DialogSurface>
            <DialogBody>
              <DialogTitle>Remove “{r.label}”?</DialogTitle>
              <DialogContent>
                <p>It is taken out of {domainLabel}. Requests already started keep their version. Undo it from Changes until you publish.</p>
              </DialogContent>
              <DialogActions>
                <AppButton variant="secondary" onClick={() => setConfirmRemove(false)}>
                  Keep it
                </AppButton>
                <AppButton
                  variant="danger"
                  onClick={() => {
                    setConfirmRemove(false);
                    void send({ op: 'remove', collection: 'doorRequirement', id: r.id }).then((ok) => ok && onRemoved());
                  }}
                >
                  Remove “{r.label}”
                </AppButton>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </AppDialog>
      ) : null}
    </div>
  );
}
