/**
 * SponsorRow: one calm line for an approved sponsor: the name, the title and department, the work email, who changed it and when, whether it is
 * Active or Inactive in words, and two quiet buttons: Edit, and "Make inactive" / "Make active" that acts at once.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { AdminSponsorDto } from '@intake/shared/api/sponsors';
import { AppBadge, AppButton } from '../../components/common/index.ts';
import { formatDay } from '../../components/admin/sponsors/SponsorForm.tsx';
import { brand } from '../../theme/colors.ts';
import { density, media, textStyle } from '../../theme/density.ts';

const useStyles = makeStyles({
  // The columns line up from 720 wide: the lines of text, the status, then Edit beside the switch. Below that everything stands in one column,
  // with Edit and the switch still side by side.
  row: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: `${tokens.spacingVerticalXS} ${density.gap.section}`,
    alignItems: 'center',
    boxSizing: 'border-box',
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    [media.notNarrow]: { gridTemplateColumns: 'minmax(0, 1fr) 9rem 15rem' },
  },
  text: { minWidth: 0, display: 'flex', flexDirection: 'column' },
  title: { ...textStyle.body, margin: 0, overflowWrap: 'anywhere' },
  small: { ...textStyle.small, margin: 0, color: brand.slateGray, overflowWrap: 'anywhere' },
  line: { display: 'block' },
  badges: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.tight, rowGap: density.gap.tight },
  // Both words ('Make inactive', 'Make active') take the same room, so Edit stands in the same place on every line.
  switch: { minWidth: '8.5rem' },
  actions: { display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center', columnGap: density.gap.inline },
});

export function SponsorRow({ sponsor: s, busy, onEdit, onSwitch }: { sponsor: AdminSponsorDto; busy: boolean; onEdit: () => void; onSwitch: () => void }) {
  const styles = useStyles();
  const word = s.active ? 'Make inactive' : 'Make active';
  return (
    <li className={styles.row}>
      <div className={styles.text}>
        <p className={styles.title}>{s.name}</p>
        <p className={styles.small}>
          <span className={styles.line}>
            <span>{s.title}</span> · <span>{s.department}</span>
          </span>
          <span className={styles.line}>{s.email}</span>
          <span className={styles.line}>{`Changed ${formatDay(s.updatedAt)} by ${s.updatedByName}`}</span>
        </p>
      </div>
      <span className={styles.badges}>
        <AppBadge variant={s.active ? 'success' : 'neutral'}>{s.active ? 'Active' : 'Inactive'}</AppBadge>
        {s.sample ? (
          <AppBadge variant="info" title="Made-up sample data for local testing.">
            Sample
          </AppBadge>
        ) : null}
      </span>
      <span className={styles.actions}>
        <AppButton variant="secondary" aria-label={`Edit ${s.name}`} onClick={onEdit}>
          Edit
        </AppButton>
        <AppButton variant="ghost" className={styles.switch} data-sponsor-switch={s.id} aria-label={`${word}: ${s.name}`} disabledFocusable={busy} onClick={onSwitch}>
          {word}
        </AppButton>
      </span>
    </li>
  );
}
