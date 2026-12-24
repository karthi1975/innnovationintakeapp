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
import { Checkbox, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Input, Text, makeStyles, tokens } from '@fluentui/react-components';
import type { ExplainResponse } from '@intake/shared/api/admin';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { CarryOverRow, DoorRequirement, ExternalFormRequirement, RequiredDocumentRequirement } from '@intake/shared/definitions/doors';
import type { AnswerValue, Condition, Definition } from '@intake/shared/definitions/types';
import { useState } from 'react';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppBadge, AppButton, AppDialog } from '../../common/index.ts';
import { border, pad, radius } from '../../common/styles.ts';
import { freshId } from '../conditionModel.ts';
import { CommitInput, CommitTextarea, SelectField } from '../controls.tsx';
import { ContactSlot } from './ContactFields.tsx';
import { AppSampleSetup } from '../../doors/AppSampleSetup.tsx';
import { EntityChecks, type Checks } from './EntityChecks.tsx';
import { SettingsEditor } from './SettingsEditor.tsx';
import { TemplateEditor } from './TemplateEditor.tsx';
import { activationBlocker, doorViewChoices, KIND_NAMES, linkProblem, undecidedOf } from './doorModel.ts';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  group: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  heading: { ...textStyle.heading },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  card: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), ...pad(density.pad.rowV, density.pad.rowH), backgroundColor: brand.white },
  list: { margin: 0, paddingLeft: density.pad.cardH, ...textStyle.body },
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
        {r.kind === 'externalForm' ? <ExternalKind r={r} definition={definition} set={set} /> : null}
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

type Setter = (fields: Record<string, unknown>, clear?: string[]) => Promise<boolean>;

function QuestionsKind({ r, definition, set }: { r: Extract<DoorRequirement, { kind: 'questions' }>; definition: Definition; set: Setter }) {
  const styles = useStyles();
  const views = doorViewChoices(definition, r.id, r.viewId);
  const view = definition.views.find((v) => v.id === r.viewId);
  const byId = new Map(definition.questions.map((q) => [q.id, q] as const));
  return (
    <>
      <SelectField
        label="Page of questions"
        hint="Only pages made of this IT domain's own questions are offered, and each page serves one requirement."
        value={views.some((v) => v.id === r.viewId) ? r.viewId : ''}
        placeholder="Choose a page"
        choices={views.map((v) => ({ value: v.id, label: v.title }))}
        onChange={(v) => v !== '' && void set({ viewId: v })}
      />
      {view ? (
        <>
          <p className={styles.note}>The page has {view.questionIds.length} questions. Edit their wording under Questions.</p>
          <ul className={styles.list} aria-label="Questions on this page">
            {view.questionIds.map((id) => (
              <li key={id}>{byId.get(id)?.label ?? 'A question that no longer exists'}</li>
            ))}
          </ul>
        </>
      ) : (
        <p className={styles.note}>No page is chosen yet.</p>
      )}
    </>
  );
}

function RequiredKind({ r, definition, set }: { r: RequiredDocumentRequirement; definition: Definition; set: Setter }) {
  const kinds = definition.documentKinds ?? [];
  const views = doorViewChoices(definition, r.id, r.resultViewId);
  return (
    <>
      <SelectField
        label="Kind of document"
        value={kinds.some((k) => k.id === r.documentKindId) ? r.documentKindId : ''}
        placeholder="Choose a kind of document"
        choices={kinds.map((k) => ({ value: k.id, label: k.label }))}
        onChange={(v) => v !== '' && void set({ documentKindId: v })}
        hint={kinds.length === 0 ? 'There are no document kinds yet. Add one under Document kinds.' : undefined}
      />
      <CommitInput
        label="Fewest files needed"
        hint="A whole number from 1 to 10."
        value={String(r.minFiles)}
        check={(t) => (/^\d+$/.test(t) && Number(t) >= 1 && Number(t) <= 10 ? null : 'Enter a whole number from 1 to 10.')}
        onCommit={(t) => void set({ minFiles: Number(t) })}
      />
      <SelectField
        label="Page that records the result"
        hint="Optional. Only pages made of this IT domain's own questions are offered."
        value={r.resultViewId !== undefined && views.some((v) => v.id === r.resultViewId) ? r.resultViewId : ''}
        placeholder="No page"
        choices={views.map((v) => ({ value: v.id, label: v.title }))}
        onChange={(v) => void (v === '' ? set({}, ['resultViewId']) : set({ resultViewId: v }))}
      />
    </>
  );
}

function ExternalKind({ r, definition, set }: { r: ExternalFormRequirement; definition: Definition; set: Setter }) {
  const styles = useStyles();
  const questions = definition.questions;
  const byId = new Map(questions.map((q) => [q.id, q] as const));
  const setStatuses = (statusOptions: ExternalFormRequirement['statusOptions'], completeStatusIds: string[]): void => void set({ statusOptions, completeStatusIds });
  const setRows = (carryOver: CarryOverRow[]): void => void set({ carryOver });
  const [rowText, setRowText] = useState('');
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
      <CommitInput label="What the reference is called" hint="For example, Request number." value={r.referenceLabel} check={(t) => (t === '' ? 'Say what the reference is called.' : null)} onCommit={(t) => void set({ referenceLabel: t })} />

      <div className={styles.group} role="group" aria-label="Statuses of the form">
        <Text as="h4" className={styles.heading}>
          Statuses of the form
        </Text>
        {r.statusOptions.map((o, i) => (
          <div key={o.id} className={styles.card}>
            <CommitInput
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
                onClick={r.statusOptions.length <= 1 ? undefined : () => setStatuses(r.statusOptions.filter((x) => x.id !== o.id), r.completeStatusIds.filter((x) => x !== o.id))}
              >
                Remove
              </AppButton>
              {r.statusOptions.length <= 1 ? <span className={styles.note}>A form needs at least one status.</span> : null}
            </div>
          </div>
        ))}
        {r.completeStatusIds.length === 0 ? <p role="status" className={styles.note}>Tick the status that means the form is complete.</p> : null}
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
          <div key={`${i}-${row.externalLabel}`} className={styles.card}>
            <CommitInput label={`Other form's question ${i + 1}`} value={row.externalLabel} check={(t) => (t === '' ? 'Write the other form’s question.' : null)} onCommit={(t) => setRows(r.carryOver.map((x, j) => (j === i ? { ...x, externalLabel: t } : x)))} />
            <ul className={styles.list} aria-label={`App answers shown for row ${i + 1}`}>
              {row.from.map((id) => (
                <li key={id}>
                  {byId.get(id)?.label ?? 'A question that no longer exists'}{' '}
                  <AppButton variant="ghost" aria-label={`Stop showing “${byId.get(id)?.label ?? id}” in row ${i + 1}`} onClick={() => setRows(r.carryOver.map((x, j) => (j === i ? { ...x, from: x.from.filter((f) => f !== id) } : x)))}>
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
            <CommitInput label={`Note for row ${i + 1}`} hint="Optional" value={row.note ?? ''} onCommit={(t) => setRows(r.carryOver.map((x, j) => (j === i ? (t === '' ? { externalLabel: x.externalLabel, from: x.from } : { ...x, note: t }) : x)))} />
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
                    setRowText('');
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
