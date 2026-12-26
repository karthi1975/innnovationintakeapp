/** VersionsBox: the newest five published versions (who, when, the note), and a way to all of them. Read only. */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import { useVersions } from '../../hooks/queries/useAdmin.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppLink } from '../common/index.ts';
import { dayWords } from '../common/dates.ts';
import { border, pad, radius } from '../common/styles.ts';

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.cardV, density.pad.cardH),
    backgroundColor: brand.white,
  },
  heading: { ...textStyle.heading, margin: 0 },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  line: { ...textStyle.body, margin: 0 },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.section },
  quiet: { ...textStyle.small, margin: 0, color: brand.slateGray },
});

export const VERSIONS_SHOWN = 5;

export function VersionsBox({ typeId, onClose }: { typeId: string; onClose: () => void }) {
  const styles = useStyles();
  const versions = useVersions(typeId);
  const items = (versions.data?.items ?? []).slice(0, VERSIONS_SHOWN);
  return (
    <section className={styles.root} aria-labelledby="versions-box-h">
      <Text as="h2" id="versions-box-h" className={styles.heading}>
        Versions
      </Text>
      {versions.isError ? <p className={styles.quiet}>The versions could not be read.</p> : null}
      {versions.data && items.length === 0 ? <p className={styles.quiet}>Nothing is published yet.</p> : null}
      {items.length > 0 ? (
        <ul className={styles.list}>
          {items.map((v) => (
            <li key={v.version}>
              <p className={styles.line}>{`Version ${v.version}${v.isLatest ? ', the one new requests use' : ''}`}</p>
              <p className={styles.quiet}>{`${v.publishedBy}, ${dayWords(v.publishedAt)}`}</p>
              <p className={styles.quiet}>{v.notes.trim() === '' ? 'No note.' : v.notes}</p>
            </li>
          ))}
        </ul>
      ) : null}
      <div className={styles.actions}>
        <AppLink to={`/admin/types/${typeId}/versions`}>All versions</AppLink>
        <AppButton variant="ghost" onClick={onClose}>
          Close
        </AppButton>
      </div>
    </section>
  );
}
