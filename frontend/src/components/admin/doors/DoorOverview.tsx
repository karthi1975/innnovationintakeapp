/**
 * One IT domain's page: its guidance and contacts, then the list of what it needs (each with on/off in words, the
 * number of undecided settings, and the checks beside it), and a form to add a requirement. A new requirement
 * starts switched off with every setting undecided.
 *
 * HCI: Discoverability (every requirement is listed with its state), Perceptibility (state in words), Feedback
 * (checks beside each requirement and a count above), Constraints (a kind that cannot be added yet says why).
 */
import { Field, Input, Text, Textarea, makeStyles, tokens } from '@fluentui/react-components';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { DoorProfile } from '@intake/shared/definitions/doors';
import type { Definition } from '@intake/shared/definitions/types';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppBadge, AppButton } from '../../common/index.ts';
import { border, pad, radius } from '../../common/styles.ts';
import { AppSampleSetup } from '../../doors/AppSampleSetup.tsx';
import { CommitTextarea, SelectField } from '../controls.tsx';
import { useKeptAdd } from '../useKeptAdd.ts';
import type { Selection } from '../editorModel.ts';
import { ContactList } from './ContactFields.tsx';
import { EntityChecks, issuesOf, type Checks } from './EntityChecks.tsx';
import { doorViewChoices, KIND_NAMES, newRequirement, undecidedOf, type RequirementKind } from './doorModel.ts';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  group: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  heading: { ...textStyle.heading },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  item: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), ...pad(density.pad.rowV, density.pad.rowH), backgroundColor: brand.white, ...textStyle.body },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
});

export interface DoorOverviewProps {
  domain: string;
  definition: Definition;
  send: (edit: DefinitionEdit) => Promise<boolean>;
  checks: Checks;
  onSelect: (s: Selection) => void;
}

export function DoorOverview({ domain, definition, send, checks, onSelect }: DoorOverviewProps) {
  const styles = useStyles();
  const label = definition.domains.find((d) => d.id === domain)?.label ?? domain;
  const profile = (definition.doorProfiles ?? []).find((p) => p.domain === domain);
  const reqs = (definition.doorRequirements ?? []).filter((r) => r.domain === domain);
  const updateProfile = (set: Partial<Omit<DoorProfile, 'domain'>>): void => void send({ op: 'update', collection: 'doorProfile', id: domain, set });
  const problems = reqs.reduce((n, r) => n + issuesOf(checks, 'doorRequirement', r.id).length, 0);

  return (
    <div className={styles.root}>
      <div className={styles.group} role="group" aria-label={`Guidance and contacts for ${label}`}>
        <Text as="h3" className={styles.heading}>
          Guidance and contacts
        </Text>
        {profile ? (
          <>
            {profile.sampleSetup === true ? <AppSampleSetup openQuestions={profile.openQuestions} /> : null}
            {profile.sampleSetup === true ? <EntityChecks checks={checks} kind="doorProfile" id={domain} label={`guidance and contacts of ${label}`} /> : null}
            <CommitTextarea label={`Guidance for ${label}`} hint="One short paragraph at the top of this IT domain's checklist." value={profile.guidance} onCommit={(t) => updateProfile({ guidance: t })} />
            <ContactList label={`Contact for ${label}`} contacts={profile.contacts} onChange={(contacts) => updateProfile({ contacts })} />
          </>
        ) : (
          <>
            <p className={styles.note}>{label} has no guidance or contacts yet. Contact not set yet.</p>
            <div>
              <AppButton variant="secondary" onClick={() => void send({ op: 'add', collection: 'doorProfile', item: { domain, guidance: '', contacts: [] } })}>
                Add guidance and contacts for {label}
              </AppButton>
            </div>
          </>
        )}
      </div>

      <div className={styles.group}>
        <Text as="h3" className={styles.heading}>
          What {label} needs ({reqs.length})
        </Text>
        <p role="status" className={styles.note}>
          {problems === 0 ? `No problems found in what ${label} needs.` : `${problems} ${problems === 1 ? 'problem' : 'problems'} found in what ${label} needs. Each is listed under its requirement.`}
        </p>
        {reqs.length === 0 ? <p className={styles.note}>{label} needs nothing yet. Add a requirement below, or import one from the library.</p> : null}
        <ul className={styles.list} aria-label={`Requirements of ${label}`}>
          {reqs.map((r) => {
            const open = undecidedOf(r).length;
            const mine = issuesOf(checks, 'doorRequirement', r.id);
            return (
              <li key={r.id} className={styles.item}>
                <div className={styles.row}>
                  <strong>{r.label}</strong>
                  <AppBadge variant={r.status === 'active' ? 'success' : 'neutral'}>{r.status === 'active' ? 'Switched on' : 'Switched off'}</AppBadge>
                  <span className={styles.note}>
                    {KIND_NAMES[r.kind]} · {open === 0 ? 'Every setting decided' : `${open} not decided`}
                  </span>
                  {r.sampleSetup === true ? <AppSampleSetup compact /> : null}
                  <AppButton variant="secondary" aria-label={`Edit, ${r.label}`} onClick={() => onSelect({ area: 'doorRequirement', id: r.id })}>
                    Edit
                  </AppButton>
                </div>
                {mine.length > 0 ? (
                  <ul className={styles.list} aria-label={`Checks for ${r.label}`}>
                    {mine.map(({ severity, issue }, n) => (
                      <li key={`${issue.rule}-${n}`}>
                        <strong>{severity}:</strong> {issue.message}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
        <AddRequirement domain={domain} label={label} definition={definition} send={send} onAdded={(id) => onSelect({ area: 'doorRequirement', id })} />
        <div>
          <AppButton variant="secondary" onClick={() => onSelect({ area: 'library', id: domain })}>
            Import from library
          </AppButton>
        </div>
      </div>
    </div>
  );
}

interface BegunRequirement {
  kind: RequirementKind;
  name: string;
  purpose: string;
  viewId: string;
  documentKindId: string;
  problem: string | null;
}
const NOTHING_BEGUN: BegunRequirement = { kind: 'questions', name: '', purpose: '', viewId: '', documentKindId: '', problem: null };

function AddRequirement({ domain, label, definition, send, onAdded }: { domain: string; label: string; definition: Definition; send: DoorOverviewProps['send']; onAdded: (id: string) => void }) {
  const styles = useStyles();
  const { value, change, added } = useKeptAdd<BegunRequirement>('requirement', NOTHING_BEGUN);
  const { kind, name, purpose, problem } = value;
  const setProblem = (words: string | null): void => change({ ...value, problem: words });
  const views = doorViewChoices(definition, undefined, undefined);
  const kinds = definition.documentKinds ?? [];
  // A page or a kind of document chosen before may be gone by now.
  const viewId = views.some((v) => v.id === value.viewId) ? value.viewId : '';
  const documentKindId = kinds.some((k) => k.id === value.documentKindId) ? value.documentKindId : '';
  const missing =
    kind === 'questions' && views.length === 0
      ? 'No page of this IT domain’s own questions is free. Import one from the library first.'
      : kind === 'requiredDocument' && kinds.length === 0
        ? 'There are no document kinds yet. Add one under Document kinds first.'
        : null;
  const add = async (): Promise<void> => {
    if (name.trim() === '') return setProblem('Name the requirement.');
    if (purpose.trim() === '' || purpose.trim().length > 400) return setProblem('Say why this IT domain needs it, in up to 400 characters.');
    const item = newRequirement(definition, { kind, domain, label: name.trim(), purpose: purpose.trim(), viewId: viewId || views[0]?.id, documentKindId: documentKindId || kinds[0]?.id });
    if (!item) return setProblem(missing ?? 'Choose what it uses.');
    setProblem(null);
    if (await send({ op: 'add', collection: 'doorRequirement', item })) {
      added({ ...value, name: '', purpose: '', problem: null }, value);
      onAdded(item.id);
    }
  };
  return (
    <div className={styles.item} role="group" aria-label={`Add a requirement to ${label}`}>
      <Text as="h4" className={styles.heading}>
        Add a requirement
      </Text>
      <SelectField label="Kind" value={kind} choices={(Object.keys(KIND_NAMES) as RequirementKind[]).map((k) => ({ value: k, label: KIND_NAMES[k] }))} onChange={(v) => change({ ...value, kind: v as RequirementKind })} />
      <Field label="Name of the requirement">
        <Input value={name} onChange={(_, d) => change({ ...value, name: d.value })} />
      </Field>
      <Field label="Why this IT domain needs it" hint="Up to 400 characters.">
        <Textarea value={purpose} rows={2} resize="vertical" onChange={(_, d) => change({ ...value, purpose: d.value })} />
      </Field>
      {kind === 'questions' && views.length > 0 ? <SelectField label="Page of questions" value={viewId || views[0]!.id} choices={views.map((v) => ({ value: v.id, label: v.title }))} onChange={(v) => change({ ...value, viewId: v })} /> : null}
      {kind === 'requiredDocument' && kinds.length > 0 ? <SelectField label="Kind of document" value={documentKindId || kinds[0]!.id} choices={kinds.map((k) => ({ value: k.id, label: k.label }))} onChange={(v) => change({ ...value, documentKindId: v })} /> : null}
      {missing ? <p className={styles.note}>{missing}</p> : <p className={styles.note}>It starts switched off, with every setting not decided.</p>}
      {problem ? <p role="alert">{problem}</p> : null}
      <div>
        <AppButton variant="secondary" disabledFocusable={missing !== null} onClick={missing !== null ? undefined : () => void add()}>
          Add requirement
        </AppButton>
      </div>
    </div>
  );
}
