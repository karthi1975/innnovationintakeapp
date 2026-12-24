/**
 * AskedNote: while the requester has been asked for more information, the work pane says who asked, when, and the message, as the approved
 * mock-up has it ("Bea Lin asked"). It reads the staff history (the message is the reason of the request-more-information step); when the
 * history holds no such step it draws nothing rather than guess.
 */
import { makeStyles } from '@fluentui/react-components';
import { dayWords } from '../../components/common/dates.ts';
import { useSubmissionHistory } from '../../hooks/queries/useSubmissions.ts';
import { density, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';

const useStyles = makeStyles({
  box: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  heading: { ...textStyle.heading, margin: 0 },
  when: { ...textStyle.small, margin: 0, color: text.muted },
  message: { ...textStyle.body, margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
});

export function AskedNote({ id }: { id: string }) {
  const styles = useStyles();
  const history = useSubmissionHistory(id, undefined, true);
  if (history.data?.audience !== 'staff') return null;
  const ask = [...history.data.items].reverse().find((e) => e.action === 'requestInfo' && e.reason);
  if (!ask) return null;
  return (
    <section className={styles.box} aria-label="What was asked">
      <h2 className={styles.heading}>{`${ask.actor.name} asked`}</h2>
      <p className={styles.when}>{dayWords(ask.at)}</p>
      <p className={styles.message}>{ask.reason}</p>
    </section>
  );
}
