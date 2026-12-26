/**
 * Document kinds: the kinds of file an IT domain can ask for (for example the vendor's security workbook). One kind
 * may serve several IT domains, so one upload satisfies all of them. Accepted file types come from the fixed list;
 * the link to a blank copy must be https:// or an app-relative /templates/ path, and is checked beside the box.
 *
 * HCI: Constraints (file types and the AI reading choice come from lists; a kind in use cannot be removed, with the
 * reason in words), Feedback (the link is checked as you leave the box, checks sit beside the kind), Mapping (the
 * requirements that use the kind are named).
 */
import { Checkbox, Field, Input, Text, makeStyles } from '@fluentui/react-components';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { DocumentKind } from '@intake/shared/definitions/doors';
import { DOCUMENT_EXTRACTORS } from '@intake/shared/definitions/registries';
import type { Definition } from '@intake/shared/definitions/types';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppButton } from '../../common/index.ts';
import { freshId } from '../conditionModel.ts';
import { CommitInput, CommitTextarea, SelectField } from '../controls.tsx';
import { useKeptAdd } from '../useKeptAdd.ts';
import { ContactSlot } from './ContactFields.tsx';
import { EntityChecks, type Checks } from './EntityChecks.tsx';
import { EXTENSIONS, EXTRACTOR_NAMES, linkProblem } from './doorModel.ts';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  group: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  heading: { ...textStyle.heading },
  row: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
});

export interface DocumentKindEditorProps {
  kind: DocumentKind;
  definition: Definition;
  send: (edit: DefinitionEdit) => Promise<boolean>;
  checks: Checks;
  onRemoved: () => void;
}

export function DocumentKindEditor({ kind: k, definition, send, checks, onRemoved }: DocumentKindEditorProps) {
  const styles = useStyles();
  const users = (definition.doorRequirements ?? []).filter((r) => r.kind === 'requiredDocument' && r.documentKindId === k.id);
  const set = (fields: Partial<Omit<DocumentKind, 'id'>>): void => void send({ op: 'update', collection: 'documentKind', id: k.id, set: fields });
  return (
    <div className={styles.root}>
      <div className={styles.group}>
        <CommitInput label="Name of the kind of document" required value={k.label} check={(t) => (t === '' ? 'A kind of document needs a name.' : null)} onCommit={(t) => set({ label: t })} />
        <CommitTextarea label="What it is" rows={2} value={k.description} onCommit={(t) => set({ description: t })} />
        <div role="group" aria-label="Accepted file types">
          <p className={styles.note}>Accepted file types. Choose at least one.</p>
            <div className={styles.row}>
              {EXTENSIONS.map((ext) => (
                <Checkbox
                  key={ext}
                  label={ext.toUpperCase()}
                  checked={k.acceptedExtensions.includes(ext)}
                  onChange={(_, d) => set({ acceptedExtensions: EXTENSIONS.filter((e) => (e === ext ? d.checked === true : k.acceptedExtensions.includes(e))) })}
                />
              ))}
            </div>
          {k.acceptedExtensions.length === 0 ? <p role="status" className={styles.note}>No file type is chosen, so nothing could be attached.</p> : null}
        </div>
        <CommitInput
          label="Link to a blank copy"
          hint="Optional. It must start with https:// or /templates/."
          value={k.templateUrl ?? ''}
          check={(t) => linkProblem(t, true)}
          onCommit={(t) => set({ templateUrl: t === '' ? null : t })}
        />
        <SelectField label="May AI read it?" value={k.extractor} choices={DOCUMENT_EXTRACTORS.map((e) => ({ value: e, label: EXTRACTOR_NAMES[e] }))} onChange={(v) => set({ extractor: v as DocumentKind['extractor'] })} />
      </div>
      <div className={styles.group}>
        <Text as="h3" className={styles.heading}>
          Who to ask
        </Text>
        <ContactSlot label="Contact for this document" value={k.contact} onChange={(c) => set({ contact: c })} />
      </div>
      <div className={styles.group} role="group" aria-label="Checks for this document kind">
        <Text as="h3" className={styles.heading}>
          Checks
        </Text>
        <EntityChecks checks={checks} kind="documentKind" id={k.id} label={`“${k.label}”`} />
      </div>
      <div className={styles.group}>
        <Text as="h3" className={styles.heading}>
          Used by
        </Text>
        {users.length === 0 ? <p className={styles.note}>No requirement uses it yet.</p> : <ul>{users.map((u) => <li key={u.id}>{u.label}</li>)}</ul>}
        <div className={styles.row}>
          <AppButton
            variant="secondary"
            aria-describedby={users.length > 0 ? 'kind-in-use' : undefined}
            disabledFocusable={users.length > 0}
            onClick={users.length > 0 ? undefined : () => void send({ op: 'remove', collection: 'documentKind', id: k.id }).then((ok) => ok && onRemoved())}
          >
            Remove this kind of document
          </AppButton>
        </div>
        {users.length > 0 ? (
          <p id="kind-in-use" className={styles.note}>
            It is used by {users.length === 1 ? 'a requirement' : `${users.length} requirements`}. Change them first, then remove it.
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function DocumentKindsList({ definition, send, onSelect }: { definition: Definition; send: DocumentKindEditorProps['send']; onSelect: (id: string) => void }) {
  const styles = useStyles();
  const kinds = definition.documentKinds ?? [];
  const { value, change, added } = useKeptAdd<{ name: string; problem: string | null }>('document kind', { name: '', problem: null });
  const { name, problem } = value;
  const setProblem = (words: string | null): void => change({ name, problem: words });
  const add = async (): Promise<void> => {
    const label = name.trim();
    if (label === '') return setProblem('Name the kind of document.');
    setProblem(null);
    const id = freshId('', label, new Set(kinds.map((x) => x.id)));
    if (await send({ op: 'add', collection: 'documentKind', item: { id, label, description: '', acceptedExtensions: ['pdf'], templateUrl: null, extractor: 'none', contact: null } })) {
      added({ name: '', problem: null }, value);
      onSelect(id);
    }
  };
  return (
    <div className={styles.root}>
      <p className={styles.note}>{kinds.length === 0 ? 'There are no kinds of document yet. Add one, or import some from the library.' : `${kinds.length} ${kinds.length === 1 ? 'kind' : 'kinds'} of document. Choose one in the list on the left to edit it.`}</p>
      <div className={styles.group} role="group" aria-label="Add a kind of document">
        <Field label="Name of the new kind of document" hint="It starts as a PDF that AI never reads. Change both after adding." validationState={problem ? 'error' : 'none'} {...(problem ? { validationMessage: problem } : {})}>
          <Input value={name} onChange={(_, d) => change({ name: d.value, problem })} />
        </Field>
        <div>
          <AppButton variant="secondary" onClick={() => void add()}>
            Add a kind of document
          </AppButton>
        </div>
      </div>
    </div>
  );
}
