/**
 * Home (S22, the approved mock-up, D-96): the title with one line on how they hear, the one button to start, what needs the person, and
 * every other request once. Two groups: "Needs you" (a question asked, a draft, an IT domain queue with work) and "On its way"
 * ("Your requests" when nothing needs the person). The page has at most one main (red) button: the first row that needs the person,
 * otherwise starting a request. Reading "questions left" for drafts reads what the page always read: one request per draft among the
 * newest 50, and one definition per type and version.
 */
import { Spinner, Text, makeStyles } from '@fluentui/react-components';
import type { SubmissionListItem } from '@intake/shared/api/submissions';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { AppButton, AppMessageBar } from '../../components/common/index.ts';
import { AppRequestTypePicker, type RequestTypeOption } from '../../components/layout/index.ts';
import { AppPageTitle } from '../../components/layout/AppPageTitle.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { ReReadNotice } from '../../components/reviewer/rereads.tsx';
import { useDraftResumes } from '../../hooks/queries/useDraftResumes.ts';
import { useWaitingSubmissions } from '../../hooks/queries/useSubmissions.ts';
import { useTypes } from '../../hooks/queries/useTypes.ts';
import { submissionService } from '../../services/submissionService.ts';
import { density } from '../../theme/density.ts';
import { useDomainWork } from './useDomainWork.ts';
import { WaitingForYou } from './WaitingForYou.tsx';
import { YourRequests } from './YourRequests.tsx';

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, maxWidth: '58rem' },
  top: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', columnGap: density.gap.section, rowGap: density.gap.inline },
  choices: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
});

const article = (word: string): string => (/^[aeiou]/i.test(word) ? 'an' : 'a');
/** "Start an Innovation request", "Start an IT request": a label that already ends in "request" does not get the word twice. */
const startLabelFor = (label: string): string => `Start ${article(label)} ${label}${/\brequest$/i.test(label.trim()) ? '' : ' request'}`;

interface Older {
  items: SubmissionListItem[];
  cursor: string | undefined;
  /** What the first page was (its requests and cursor) when these were read: a re-read that changes it drops them. */
  base: string;
  busy: boolean;
  failed: boolean;
}

export function Home() {
  const styles = useStyles();
  const navigate = useNavigate();
  const types = useTypes();
  const waiting = useWaitingSubmissions();
  const domainWork = useDomainWork();
  const [older, setOlder] = useState<Older | null>(null);
  const [choosing, setChoosing] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  const first = waiting.data?.items ?? [];
  // What the older pages followed: the first page's requests and its cursor. When a re-read changes them the boundary has moved, so older pages are read again.
  const base = `${waiting.data?.cursor ?? ''}|${first.map((i) => i.id).join(',')}`;
  // Older pages belong to the first page they followed. After a re-read that moved the end of the first page, they are dropped.
  const mine = older !== null && older.base === base ? older : null;
  // Joined by id: the first page is the newer read, so a request that moved between reads is shown once, as the first page has it.
  const seen = new Set(first.map((i) => i.id));
  const all = [...first, ...(mine?.items ?? []).filter((i) => !seen.has(i.id))];
  const cursor = mine ? mine.cursor : waiting.data?.cursor;
  // The newer server adds to the first page the drafts and asked requests that are not on it (newest first, at most 50).
  const extra: { needsYou?: SubmissionListItem[] | undefined; needsYouMore?: true | undefined } = waiting.data ?? {};
  const known = new Set(all.map((i) => i.id));
  const beyond = (extra.needsYou ?? []).filter((i) => !known.has(i.id) && (i.stage.id === 'moreInfo' || i.stage.id === 'draft'));
  const asks = (i: SubmissionListItem): boolean => i.stage.id === 'moreInfo' || i.stage.id === 'draft';
  const needs = [...all.filter(asks), ...beyond];
  const rest = all.filter((i) => !asks(i));
  // Reads for "questions left" stay what they were: drafts among the first page only. A draft beyond that says "Draft. Not sent yet."
  const resumes = useDraftResumes(first.filter((i) => i.stage.id === 'draft'));
  // The server sends `needsYou` only when it found such requests, and `needsYouMore` when there may be more: neither means it looked and found none.
  // With no older page left to read there is nothing more to look in, so the note goes.
  const moreNote = extra.needsYouMore && cursor !== undefined ? 'There may be more drafts and questions in your older requests.' : undefined;
  usePageTitle('Home');

  const showOlder = (): void => {
    if (cursor === undefined || mine?.busy) return;
    const items = mine?.items ?? [];
    setOlder({ items, cursor, base, busy: true, failed: false });
    void submissionService.listMine({ limit: 50, cursor }).then(
      (page) => live.current && setOlder((o) => ({ items: [...(o?.items ?? items), ...page.items], cursor: page.cursor, base, busy: false, failed: false })),
      () => live.current && setOlder((o) => ({ items: o?.items ?? items, cursor, base, busy: false, failed: true })),
    );
  };

  const options: RequestTypeOption[] = (types.data ?? []).map((t) => ({
    id: t.id,
    name: t.label,
    description: t.description,
    startable: t.startable,
    startLabel: startLabelFor(t.label.trim()),
  }));
  const startable = options.filter((o) => o.startable);
  const needCount = needs.length + domainWork.rows.reduce((n, r) => n + r.count, 0) + (moreNote ? 1 : 0);
  // Red only when nothing needs the person, and only once the list is known.
  const strong = needCount === 0 && waiting.data !== undefined;
  const one = startable.length === 1 ? startable[0] : undefined;

  const start = types.isSuccess ? (
    one ? (
      <AppButton variant={strong ? 'primary' : 'secondary'} onClick={() => void navigate(`/new/${one.id}`)}>
        {one.startLabel}
      </AppButton>
    ) : startable.length > 1 ? (
      <AppButton variant={strong ? 'primary' : 'secondary'} aria-expanded={choosing} aria-controls="request-choices" onClick={() => setChoosing((c) => !c)}>
        Start a request
      </AppButton>
    ) : (
      <Text>No request type can be started yet.</Text>
    )
  ) : null;

  return (
    <div className={styles.page}>
      <div className={styles.top}>
        <AppPageTitle title="Home" line="We do not send email. Look here for questions and decisions." stay={false} />
        {types.isPending ? <Spinner size="tiny" label="Loading request types…" labelPosition="after" /> : start}
      </div>
      {types.isError ? (
        <div role="alert">
          <AppMessageBar intent="error" title="We could not load the request types.">
            You cannot start a request until they load.{' '}
            <AppButton variant="secondary" onClick={() => void types.refetch()}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}
      {choosing && startable.length > 1 ? (
        <div id="request-choices" className={styles.choices}>
          <AppRequestTypePicker types={options} strong={false} onStart={(id) => void navigate(`/new/${id}`)} />
        </div>
      ) : null}

      {waiting.data !== undefined ? (
        <>
          <ReReadNotice failed={waiting.isError ? [{ what: 'your requests', query: waiting }] : []} />
          <WaitingForYou items={needs} resumes={resumes} domainWork={domainWork} note={moreNote} />
        </>
      ) : waiting.isError ? (
        <div role="alert">
          <AppMessageBar intent="error" title="We could not load what is waiting for you.">
            Your requests are safe; we just could not read them right now.{' '}
            <AppButton variant="secondary" onClick={() => void waiting.refetch()}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}

      <YourRequests
        needsYou={needCount > 0}
        state={
          waiting.data === undefined && waiting.isPending
            ? { kind: 'loading' }
            : waiting.data === undefined
              ? { kind: 'error', message: 'Your requests are safe; we just could not read them right now.', onRetry: () => void waiting.refetch() }
              : {
                  kind: 'ready',
                  items: rest,
                  more: cursor === undefined ? undefined : showOlder,
                  moreMain: moreNote !== undefined && needs.length === 0 && domainWork.rows.every((r) => r.count === 0),
                  moreBusy: mine?.busy,
                  moreFailed: mine?.failed,
                }
        }
      />
    </div>
  );
}
