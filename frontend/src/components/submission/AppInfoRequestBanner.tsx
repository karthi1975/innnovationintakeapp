/**
 * AppInfoRequestBanner: "You have been asked N questions" (DESIGN-intake-ux 6.4, 6.15). Shown above
 * everything else on the request page and on home. It names who asked, quotes the message, lists the
 * questions the analyst asked about and links to each (Value-sensitive design, Gulf of execution).
 */
import { Text, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { statusTint } from '../../theme/colors.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';
import { AppButton, AppLink } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { formatWhen, plural } from './format.ts';

export interface AskedQuestion {
  id: string;
  label: string;
  /** Where "change this answer" goes. */
  to: string;
}

export interface EarlierAnswer {
  id: string;
  label: string;
  /** The answer in words ("You said: I can't answer this." is made here). */
  answer: string;
}

export interface AppInfoRequestBannerProps {
  askedBy: string;
  at: string;
  message: string;
  /** Round 1 questions the analyst wants looked at again. */
  asked: readonly AskedQuestion[];
  /** How many follow-up questions were also sent. */
  followUps: number;
  /** Questions answered for an earlier request for information: shown read-only, never asked again. */
  answeredEarlier?: readonly EarlierAnswer[] | undefined;
  /** The button that opens the reply; omit on the reply page itself. */
  onAnswer?: (() => void) | undefined;
  /** Opt in, for the page whose own line already says who asked and how many: no tint and no frame, and the heading is only for a screen reader. */
  quiet?: boolean | undefined;
}

const useStyles = makeStyles({
  box: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    ...textStyle.body,
    backgroundColor: statusTint.warning.background,
    color: statusTint.warning.foreground,
    ...border(statusTint.warning.border),
    ...radius(tokens.borderRadiusLarge),
    ...pad(density.pad.cardV, density.pad.cardH),
  },
  quietBox: { backgroundColor: 'transparent', color: 'inherit', ...border('transparent', '0'), paddingLeft: '0', paddingRight: '0' },
  unseen: { ...visuallyHidden },
  head: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: density.gap.section },
  title: { ...textStyle.heading },
  quote: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  list: { margin: 0, paddingLeft: density.gap.page },
  earlier: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  earlierHead: { ...textStyle.heading, margin: 0 },
  earlierLabel: { fontWeight: tokens.fontWeightSemibold },
});

export function AppInfoRequestBanner({ askedBy, at, message, asked, followUps, answeredEarlier, onAnswer, quiet }: AppInfoRequestBannerProps) {
  const styles = useStyles();
  const asking = asked.length + followUps;
  const count = Math.max(asking, 1);
  return (
    <section className={mergeClasses(styles.box, quiet && styles.quietBox)} aria-labelledby="info-request-title">
      <div className={mergeClasses(styles.head, quiet && styles.unseen)}>
        <h2 id="info-request-title" className={styles.title}>
          {`You have been asked ${plural(count, 'question')}`}
        </h2>
        <Text>{`${askedBy}, ${formatWhen(at)}`}</Text>
      </div>
      <p className={styles.quote}>{`“${message}”`}</p>
      {asked.length > 0 ? (
        <>
          <Text>The analyst asked you to look again at:</Text>
          <ul className={styles.list}>
            {asked.map((q) => (
              <li key={q.id}>
                <AppLink to={q.to}>{q.label}</AppLink>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {answeredEarlier && answeredEarlier.length > 0 ? (
        <section className={styles.earlier} aria-labelledby="answered-earlier-title">
          <h3 id="answered-earlier-title" className={styles.earlierHead}>
            Answered earlier
          </h3>
          <Text>You answered these before. They are not asked again.</Text>
          <ul className={styles.list}>
            {answeredEarlier.map((q) => (
              <li key={q.id}>
                <span className={styles.earlierLabel}>{q.label}</span>
                <br />
                <span>{q.answer}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {onAnswer ? (
        <div>
          <AppButton variant="primary" onClick={onAnswer}>
            {asking > 0 ? `Answer ${plural(asking, 'question')}` : 'Answer'}
          </AppButton>
        </div>
      ) : null}
    </section>
  );
}
