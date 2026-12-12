/**
 * Import from library: the supplied instruments (EDW intake, Lean Business Case, required documents, the IRQ tracker,
 * guidance per IT domain) can be brought into the draft. The Admin chooses where each goes: as this IT domain's
 * requirement, or into one of the request's own pages as ordinary questions. Whatever arrives is switched off and
 * every setting is not decided; nothing is published.
 *
 * HCI: Constraints (only pages that exist are offered; an item already in the draft cannot be imported again, with
 * the reason), Tolerance (nothing goes live; it can be undone from Changes), Feedback (what was added, what was
 * already there, in words).
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { ImportLibraryResponse, ImportTarget } from '@intake/shared/api/admin';
import { entityKeyOf } from '@intake/shared/definitions/edits';
import { LIBRARY_ITEMS, type LibraryItem } from '@intake/shared/definitions/library/index';
import type { Definition } from '@intake/shared/definitions/types';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { adminService } from '../../../services/adminService.ts';
import { toApiFailure } from '../../../services/submissionService.ts';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppBadge, AppButton, AppMessageBar, AppRadioGroup } from '../../common/index.ts';
import { border, pad, radius } from '../../common/styles.ts';
import { SelectField } from '../controls.tsx';
import { requestViewChoices } from './doorModel.ts';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  item: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), ...pad(density.pad.rowV, density.pad.rowH), backgroundColor: brand.white },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
  name: { ...textStyle.labelDense },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
});

/** An item is in the draft when something it adds is already there. */
export function isInDraft(def: Definition, item: LibraryItem): boolean {
  return item.edits.some((e) => {
    if (e.op !== 'add') return false;
    const key = entityKeyOf(e);
    const at = key.indexOf(':');
    const id = key.slice(at + 1);
    switch (key.slice(0, at)) {
      case 'section': return def.sections.some((x) => x.id === id);
      case 'question': return def.questions.some((x) => x.id === id);
      case 'view': return def.views.some((x) => x.id === id);
      case 'doorRequirement': return (def.doorRequirements ?? []).some((x) => x.id === id);
      case 'documentKind': return (def.documentKinds ?? []).some((x) => x.id === id);
      case 'doorProfile': return (def.doorProfiles ?? []).some((x) => x.domain === id);
      default: return false;
    }
  });
}

const canGoToView = (item: LibraryItem): boolean => item.edits.some((e) => e.op === 'add' && e.collection === 'view');

export interface LibraryImportProps {
  typeId: string;
  definition: Definition;
  onImported: (res: ImportLibraryResponse) => void;
}

export function LibraryImport({ typeId, definition, onImported }: LibraryImportProps) {
  const styles = useStyles();
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: (v: { itemId: string; target: ImportTarget }) => adminService.importLibrary(typeId, v),
    onSuccess: (res, v) => {
      const label = LIBRARY_ITEMS.find((i) => i.id === v.itemId)?.label ?? v.itemId;
      const names = res.importedItemIds.map((id) => LIBRARY_ITEMS.find((i) => i.id === id)?.label ?? id);
      setDone(`Imported “${label}”${names.length > 1 ? ` (with ${names.filter((n) => n !== label).join(', ')})` : ''}. It is switched off and every setting is not decided.${res.alreadyPresentItemIds.length > 0 ? ' Some items it needs were already in the draft and were left alone.' : ''}`);
      onImported(res);
    },
    onSettled: () => setBusy(null),
  });

  return (
    <div className={styles.root}>
      <p className={styles.note}>Imported items start switched off with every setting not decided. Nothing is published.</p>
      <div role="status">{done ? <AppMessageBar intent="success" title={done} /> : null}</div>
      {run.isError ? (
        <div role="alert">
          <AppMessageBar intent="error" title="The import did not happen.">
            {toApiFailure(run.error).message}
          </AppMessageBar>
        </div>
      ) : null}
      <ul className={styles.list} aria-label="Library items">
        {LIBRARY_ITEMS.map((item) => (
          <Item key={item.id} item={item} definition={definition} busy={busy === item.id} onImport={(target) => {
            setBusy(item.id);
            setDone(null);
            run.mutate({ itemId: item.id, target });
          }} />
        ))}
      </ul>
    </div>
  );
}

function Item({ item, definition, busy, onImport }: { item: LibraryItem; definition: Definition; busy: boolean; onImport: (t: ImportTarget) => void }) {
  const styles = useStyles();
  const present = isInDraft(definition, item);
  const viewOk = canGoToView(item);
  const views = requestViewChoices(definition);
  const [where, setWhere] = useState<'door' | 'view'>('door');
  const [viewId, setViewId] = useState('');
  const chosenView = viewId !== '' ? viewId : (views[0]?.id ?? '');
  const blocked = present ? 'It is already in the draft.' : where === 'view' && chosenView === '' ? 'There is no page to put it in.' : null;
  const reasonId = `import-${item.id}-reason`;
  return (
    <li className={styles.item} aria-label={item.label}>
      <div className={styles.head}>
        <span className={styles.name}>{item.label}</span>
        {present ? <AppBadge variant="info">Already in the draft</AppBadge> : null}
      </div>
      <p className={styles.note}>{item.description}</p>
      {viewOk ? (
        <AppRadioGroup
          label={`Where should “${item.label}” go?`}
          value={where}
          options={[
            { value: 'door', label: 'As an IT domain’s requirement' },
            { value: 'view', label: 'Into a page of the request', hint: 'its questions become ordinary questions of the request' },
          ]}
          onChange={(v) => setWhere(v as 'door' | 'view')}
        />
      ) : (
        <p className={styles.note}>It goes in as an IT domain’s requirement. It has no questions to list on a page of the request.</p>
      )}
      {viewOk && where === 'view' ? <SelectField label={`Page for “${item.label}”`} value={chosenView} choices={views.map((v) => ({ value: v.id, label: v.title }))} onChange={setViewId} /> : null}
      <div className={styles.head}>
        <AppButton
          variant="secondary"
          aria-label={`Import ${item.label}`}
          aria-describedby={blocked ? reasonId : undefined}
          disabledFocusable={blocked !== null || busy}
          onClick={blocked !== null || busy ? undefined : () => onImport(where === 'door' || !viewOk ? { kind: 'door' } : { kind: 'view', viewId: chosenView })}
        >
          {busy ? 'Importing…' : 'Import'}
        </AppButton>
        {blocked ? (
          <span id={reasonId} className={styles.note}>
            {blocked}
          </span>
        ) : null}
      </div>
    </li>
  );
}
