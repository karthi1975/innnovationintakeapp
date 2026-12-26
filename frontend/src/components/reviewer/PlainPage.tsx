/**
 * PlainPage: a page with nothing to do on it but go back (ARCH-all-screens 8): one heading, one line, one way back.
 * The way back is "/", which opens the start page of the person's own role (`pages/Landing.tsx`): the work queue, the Domain queue or
 * Home. So the words are true for everyone, also while who the person is is still being read or cannot be read.
 */
import { makeStyles } from '@fluentui/react-components';
import { density } from '../../theme/density.ts';
import { AppButtonLink } from '../common/AppButtonLink.tsx';
import { AppPageTitle } from '../layout/AppPageTitle.tsx';
import { usePageTitle } from '../layout/usePageTitle.ts';

export interface PlainPageProps {
  title: string;
  line: string;
  /** What the browser tab says before the product's name. */
  tabTitle: string;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', rowGap: density.gap.section, maxWidth: density.width.read, minWidth: 0 },
});

export function PlainPage({ title, line, tabTitle }: PlainPageProps) {
  const styles = useStyles();
  usePageTitle(tabTitle);
  return (
    <div className={styles.root}>
      <AppPageTitle title={title} line={line} stay={false} />
      <AppButtonLink to="/" variant="primary">
        Go to your start page
      </AppButtonLink>
    </div>
  );
}
