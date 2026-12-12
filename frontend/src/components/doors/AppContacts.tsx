/**
 * AppContacts: who to ask, as mailto links. Nothing is invented: with no contact set it says "Contact not set yet"
 * (HCI Learned helplessness: say what is missing).
 */
import { makeStyles } from '@fluentui/react-components';
import type { Contact } from '@intake/shared/definitions/doors';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';

export interface AppContactsProps {
  /** e.g. "Form owner". Shown before each contact that has no role of its own. */
  label?: string | undefined;
  contacts: readonly (Contact | null | undefined)[];
}

const useStyles = makeStyles({
  list: {
    margin: 0,
    paddingLeft: 0,
    listStyleType: 'none',
    display: 'flex',
    flexWrap: 'wrap',
    columnGap: density.gap.section,
    rowGap: density.gap.tight,
  },
  link: { color: brand.red, fontWeight: 600, textDecorationLine: 'underline' },
  muted: { ...textStyle.body, color: brand.slateGray },
});

export function AppContacts({ label, contacts }: AppContactsProps) {
  const styles = useStyles();
  const set = contacts.filter((c): c is Contact => c !== null && c !== undefined);
  if (set.length === 0) return <span className={styles.muted}>{label ? `${label}: ` : ''}Contact not set yet</span>;
  return (
    <ul className={styles.list} aria-label={label ?? 'Contacts'}>
      {set.map((c) => {
        const who = c.role ?? label;
        return (
          <li key={c.email}>
            {who ? `${who}: ` : ''}
            <a className={styles.link} href={`mailto:${c.email}`}>
              {c.name}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
