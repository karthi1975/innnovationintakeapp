/**
 * AskedNote: while the requester has been asked for more information, the work pane says who asked, when, and the message, as the approved
 * mock-up has it ("Bea Lin asked"). It reads the staff history (the message is the reason of the request-more-information step); when the
 * history holds no such step it draws nothing rather than guess.
 */
import { makeStyles } from '@fluentui/react-components';
import { dayWords } from '../../components/common/dates.ts';
import { useQuery } from '@tanstack/react-query';
import type { HistoryEvent } from '@intake/shared/ports/models';
import { HISTORY_PAGE_SIZE, SUBMISSION_HISTORY_QUERY_KEY } from '../../hooks/queries/useSubmissions.ts';
import { submissionService } from '../../services/submissionService.ts';
import { density, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';

const useStyles = makeStyles({
  box: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  heading: { ...textStyle.heading, margin: 0 },
  when: { ...textStyle.small, margin: 0, color: text.muted },
  message: { ...textStyle.body, margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
});

/** The history is oldest first, a page at a time: read on until it ends, at most this many pages. */
const MAX_PAGES = 10;

/** The newest ask, or `tooLong` when the history is longer than the pages read (never an older ask in that case). */
async function newestAsk(id: string): Promise<{ ask: HistoryEvent | null; tooLong: boolean }> {
  let cursor: string | undefined;
  let ask: HistoryEvent | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const res = await submissionService.history(id, { limit: HISTORY_PAGE_SIZE, cursor });
    if (res.audience !== 'staff') return { ask: null, tooLong: false };
    for (const e of res.items) if (e.action === 'requestInfo' && e.reason) ask = e;
    if (res.cursor === undefined) return { ask, tooLong: false };
    cursor = res.cursor;
  }
  return { ask: null, tooLong: true };
}

export function AskedNote({ id }: { id: string }) {
  const styles = useStyles();
  const found = useQuery({ queryKey: [...SUBMISSION_HISTORY_QUERY_KEY(id), 'newest-ask'] as const, queryFn: () => newestAsk(id), staleTime: 15_000 });
  if (found.data === undefined) return null;
  if (found.data.tooLong) return <p className={styles.when}>See Details, History for what was asked.</p>;
  const ask = found.data.ask;
  if (!ask) return null;
  return (
    <section className={styles.box} aria-label="What was asked">
      <h2 className={styles.heading}>{`${ask.actor.name} asked`}</h2>
      <p className={styles.when}>{dayWords(ask.at)}</p>
      <p className={styles.message}>{ask.reason}</p>
    </section>
  );
}
