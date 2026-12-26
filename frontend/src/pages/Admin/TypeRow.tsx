/**
 * TypeRow: one calm line for a request type: its name and code, what is published, how many changes the draft has and who last changed it,
 * and one way in ("Edit the draft" when a draft is open, else "Edit"). A type with no version yet says "Not ready yet." Nothing here can make a type inactive (D-102).
 */
import { makeStyles } from '@fluentui/react-components';
import type { AdminTypeSummary } from '@intake/shared/api/admin';
import { AppLink } from '../../components/common/index.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { HomeRow } from '../Home/HomeRow.tsx';

const useStyles = makeStyles({
  strong: { fontWeight: 600 },
  line: { display: 'block' },
  quiet: { display: 'block', color: brand.slateGray },
  links: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.section, rowGap: density.gap.tight, ...textStyle.body },
});

/** "Version 3 is published. A draft has 1 change." (the count is unknown for a moment while it is read). */
export function typeWords(t: AdminTypeSummary, changes: number | undefined): string {
  if (t.publishedVersion === null) return 'Not ready yet.';
  const published = `Version ${t.publishedVersion} is published.`;
  if (!t.hasUnpublishedChanges) return published;
  if (changes === undefined) return `${published} A draft is open.`;
  return `${published} A draft has ${changes} ${changes === 1 ? 'change' : 'changes'}.`;
}

export function TypeRow({ type, by, changes }: { type: AdminTypeSummary; by: string | undefined; changes: number | undefined }) {
  const styles = useStyles();
  return (
    <HomeRow
      title={
        <>
          <span className={styles.strong}>{type.label}</span> <span className={styles.quiet}>{type.referencePrefix}</span>
        </>
      }
      small={
        <>
          <span className={styles.line}>{typeWords(type, changes)}</span>
          {type.hasUnpublishedChanges && by ? <span className={styles.line}>Last changed by {by}</span> : null}
          <span className={styles.line}>{type.codeLocked ? 'Code locked: requests have been sent.' : 'The code can change until the first request is sent.'}</span>
        </>
      }
      action={
        <span className={styles.links}>
          <AppLink to={`/admin/types/${type.id}`} aria-label={type.hasUnpublishedChanges ? `Edit the draft: ${type.label}` : `Edit ${type.label}`}>
            {type.hasUnpublishedChanges ? 'Edit the draft' : 'Edit'}
          </AppLink>
          {type.publishedVersion !== null ? (
            <AppLink to={`/admin/types/${type.id}/versions`} aria-label={`Version history of ${type.label}`}>
              History
            </AppLink>
          ) : null}
        </span>
      }
    />
  );
}
