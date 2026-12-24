/**
 * ChangesPane: what the draft changes against the published version, in plain language, grouped as added, changed
 * and removed. Each change has "Go to it" and, where one edit can put the item back as it was, "Undo this change".
 *
 * HCI: Synthesizability (the whole difference is one list), Tolerance (any change can be undone before publishing),
 * Feedback (the sentence says which item and what about it).
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { Definition } from '@intake/shared/definitions/types';
import type { DefinitionDiff, DiffEntry } from '@intake/shared/engine/diff/index';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { entryLabel, entrySentence, selectionForEntry, type Selection } from './editorModel.ts';
import { inverseEdit } from './undo.ts';

export interface ChangesPaneProps {
  diff: DefinitionDiff | undefined;
  loading: boolean;
  failed: boolean;
  comparedTo: number | null | undefined;
  published: Definition | undefined;
  draft: Definition;
  onGo: (s: Selection) => void;
  onUndo: (edit: DefinitionEdit) => void;
  onRetry: () => void;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  heading: { ...textStyle.heading },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  item: { ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), ...pad(density.pad.rowV, density.pad.rowH), backgroundColor: brand.white, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, alignItems: 'flex-start', ...textStyle.body },
  actions: { display: 'flex', columnGap: density.gap.inline, flexWrap: 'wrap' },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
});

export function ChangesPane({ diff, loading, failed, comparedTo, published, draft, onGo, onUndo, onRetry }: ChangesPaneProps) {
  const styles = useStyles();
  if (failed) {
    return (
      <div role="alert" className={styles.root}>
        <p>The list of changes could not be read.</p>
        <div>
          <AppButton variant="secondary" onClick={onRetry}>
            Try again
          </AppButton>
        </div>
      </div>
    );
  }
  if (!diff) return <p role="status">{loading ? 'Reading the changes…' : 'No changes to show.'}</p>;
  const groups: { change: DiffEntry['change']; title: string }[] = [
    { change: 'added', title: 'Added' },
    { change: 'changed', title: 'Changed' },
    { change: 'removed', title: 'Removed' },
  ];
  return (
    <div className={styles.root}>
      <p role="status" aria-live="polite" className={styles.note}>
        {diff.isEmpty ? `No changes yet${comparedTo ? ` compared with version ${comparedTo}` : ''}.` : `${diff.entries.length} ${diff.entries.length === 1 ? 'change' : 'changes'} compared with ${comparedTo ? `version ${comparedTo}` : 'nothing published'}.`}
      </p>
      {groups.map((g) => {
        const entries = diff.entries.filter((e) => e.change === g.change);
        if (entries.length === 0) return null;
        return (
          <div key={g.change}>
            <Text as="h3" className={styles.heading}>
              {g.title} ({entries.length})
            </Text>
            <ul className={styles.list} aria-label={g.title}>
              {entries.map((e) => {
                const to = selectionForEntry(e);
                const undo = inverseEdit(e, published, draft);
                return (
                  <li key={`${e.kind}-${e.id}-${e.parentId ?? ''}-${e.change}`} className={styles.item}>
                    <span>{entrySentence(e, draft.domains)}</span>
                    <div className={styles.actions}>
                      {to ? (
                        <AppButton variant="secondary" aria-label={`Go to it, ${entryLabel(e, draft.domains)}`} onClick={() => onGo(to)}>
                          Go to it
                        </AppButton>
                      ) : null}
                      {undo ? (
                        <AppButton variant="secondary" aria-label={`Undo this change, ${entryLabel(e, draft.domains)}`} onClick={() => onUndo(undo)}>
                          Undo this change
                        </AppButton>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
