/** EditorHead: the name of the type, where the draft stands, and "Version history", which opens the newest versions in place (with a way to all of them). */
import { Text, makeStyles } from '@fluentui/react-components';
import { useState } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { VersionsBox } from './VersionsBox.tsx';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: density.gap.section, rowGap: density.gap.tight },
  title: { ...textStyle.pageTitle },
  sub: { ...textStyle.body, margin: 0, color: brand.slateGray },
});

export function EditorHead({ typeId, label, basedOn, changes }: { typeId: string; label: string; basedOn: number | null | undefined; changes: number }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.root}>
      <div className={styles.head}>
        <div>
          <Text as="h1" className={styles.title}>
            {label}
          </Text>
          <p className={styles.sub}>
            {basedOn ? `Draft from version ${basedOn}` : 'Draft, nothing published yet'} · {changes} {changes === 1 ? 'change' : 'changes'}
          </p>
        </div>
        <AppButton variant="ghost" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          Version history
        </AppButton>
      </div>
      {open ? <VersionsBox typeId={typeId} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
