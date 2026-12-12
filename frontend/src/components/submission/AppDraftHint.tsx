/**
 * AppDraftHint: the one sentence under the idea box that says what AI needs (feedforward, DESIGN-intake-ux).
 * Before the first draft it says what AI does; after a draft that left gaps it says how to get more. After a draft
 * that left none it shows nothing. The page hides it when the draft failed (the failure message replaces it).
 */
import { makeStyles } from '@fluentui/react-components';
import { brand } from '../../theme/colors.ts';
import { textStyle } from '../../theme/density.ts';

export interface AppDraftHintProps {
  /** A draft has finished at least once. */
  drafted: boolean;
  /** Questions still needing the person's own answer. */
  needed: number;
  id?: string | undefined;
}

const useStyles = makeStyles({ hint: { ...textStyle.body, color: brand.slateGray } });

export const HINT_BEFORE_DRAFT =
  'AI drafts an answer only when your description covers it. The questions it tries to answer are under “Your answers”; the more your description covers, the fewer you answer yourself.';
export const HINT_AFTER_DRAFT = 'To have AI draft more, add to your description and draft again, or answer the rest under “Your answers”.';

export function AppDraftHint({ drafted, needed, id }: AppDraftHintProps) {
  const styles = useStyles();
  if (drafted && needed <= 0) return null;
  return (
    <div id={id} className={styles.hint}>
      {drafted ? HINT_AFTER_DRAFT : HINT_BEFORE_DRAFT}
    </div>
  );
}
