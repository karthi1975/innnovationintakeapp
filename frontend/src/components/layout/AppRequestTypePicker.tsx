/**
 * AppRequestTypePicker: the start zone of the home page. An available type is a compact card with one Start
 * button. The types that cannot be started yet are one quiet line each, with "Not available yet." and, once for
 * the group, why; never disabled buttons, so keyboard and screen-reader users can read the reason (HCI
 * Constraints, Equity).
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppBadge } from '../common/AppBadge.tsx';
import { AppButton } from '../common/AppButton.tsx';
import { AppCard } from '../common/AppCard.tsx';
import { withArticle } from './article.ts';

export interface RequestTypeOption {
  id: string;
  name: string;
  description: string;
  startable: boolean;
  /** One short line under the description, for example "7 questions". Shown only when present. */
  detail?: string;
  /** A "what to do instead" line an Admin entered; shown only when present. */
  untilThen?: string;
  /** The Start button's words when they should not be "Start an <name>". */
  startLabel?: string;
}

export interface AppRequestTypePickerProps {
  types: readonly RequestTypeOption[];
  onStart: (typeId: string) => void;
  /** Default true: the first available type's button is the page's one main button. `false` when something else on the page needs the person more. */
  strong?: boolean;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  muted: { ...textStyle.small, color: brand.slateGray },
  other: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  heading: { ...textStyle.labelDense, margin: 0, color: brand.slateGray },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, ...textStyle.body },
  name: { fontWeight: tokens.fontWeightSemibold },
  actions: { display: 'flex', columnGap: density.gap.field },
});

export function AppRequestTypePicker({ types, onStart, strong = true }: AppRequestTypePickerProps) {
  const styles = useStyles();
  const available = types.filter((t) => t.startable);
  const unavailable = types.filter((t) => !t.startable);
  return (
    <div className={styles.root}>
      {available.map((t, i) => (
        <AppCard key={t.id} title={t.name} headingLevel={3} prominent={available.length === 1}>
          {t.description ? <Text>{t.description}</Text> : null}
          {t.detail ? <Text className={styles.muted}>{t.detail}</Text> : null}
          <div className={styles.actions}>
            <AppButton variant={strong && i === 0 ? 'primary' : 'secondary'} onClick={() => onStart(t.id)}>
              {t.startLabel ?? `Start ${withArticle(t.name)}`}
            </AppButton>
          </div>
        </AppCard>
      ))}
      {unavailable.length > 0 ? (
        <section aria-labelledby="other-request-types" className={styles.other}>
          <Text as="h3" id="other-request-types" className={styles.heading}>
            Other request types
          </Text>
          <ul className={styles.list}>
            {unavailable.map((t) => (
              <li key={t.id} className={styles.row}>
                <span className={styles.name}>{t.name}</span>
                <AppBadge variant="neutral">Not available yet.</AppBadge>
                {t.untilThen ? <span>{`Until then: ${t.untilThen}`}</span> : null}
              </li>
            ))}
          </ul>
          <Text className={styles.muted}>{unavailable.length === 1 ? 'Its questions have not been added.' : 'Their questions have not been added.'}</Text>
        </section>
      ) : null}
    </div>
  );
}
