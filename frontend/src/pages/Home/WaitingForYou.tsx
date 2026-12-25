/**
 * NeedsYou (file WaitingForYou): what needs the signed-in person, worked out from the state of their requests so it cannot
 * be dismissed or lost (DESIGN-intake-ux 6.10). A submitter's items: a question from the intake team, and a
 * draft that has not been sent; a reviewer's: the IT domain queues with work. One action per item, named for the task,
 * with the title on every row. The first row's action is the page's one main button (S22); starting a request is main
 * only when nothing here needs the person. Each request is in this list or in "On its way", never both.
 */
import { Spinner, Text, makeStyles } from '@fluentui/react-components';
import type { SubmissionListItem } from '@intake/shared/api/submissions';
import { useNavigate } from 'react-router';
import { AppButton } from '../../components/common/index.ts';
import type { DraftResume } from '../../hooks/queries/useDraftResumes.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';
import { HomeRow } from './HomeRow.tsx';
import { whereOf } from './rowWords.ts';

const useStyles = makeStyles({
  region: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  heading: { ...textStyle.heading },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' },
  // The words "Nothing is waiting for you." are for a screen reader: the page's own line and the heading say the rest.
  unseen: { ...visuallyHidden },
  note: { ...textStyle.small, color: brand.slateGray },
});

/** Review work waiting in the person's IT domain queues: one row per domain with work. `loading` and `error` never read as "nothing". */
export interface DomainWork {
  state: 'loading' | 'error' | 'ready';
  rows: readonly { domain: string; label: string; count: number }[];
}

export function WaitingForYou({
  items,
  resumes,
  domainWork = { state: 'ready', rows: [] },
  note,
}: {
  items: readonly SubmissionListItem[];
  resumes: ReadonlyMap<string, DraftResume>;
  domainWork?: DomainWork;
  /** What is not known about requests that have not been read, or that there are more. */
  note?: string | undefined;
}) {
  const styles = useStyles();
  const navigate = useNavigate();
  const asked = items.filter((i) => i.stage.id === 'moreInfo');
  const drafts = items.filter((i) => i.stage.id === 'draft');
  const reviewRows = domainWork.rows.filter((r) => r.count > 0);
  const total = asked.length + drafts.length + reviewRows.length;
  // The first row of the list is the one main (red) button of the page.
  const main = (index: number) => (index === 0 ? 'primary' : 'secondary');
  const answerWords = (i: SubmissionListItem) => (i.questionCount ? `Answer ${i.questionCount} ${i.questionCount === 1 ? 'question' : 'questions'}` : 'Answer');
  if (total === 0 && domainWork.state === 'ready' && !note) return <p className={styles.unseen}>Nothing is waiting for you.</p>;
  return (
    <section aria-labelledby="waiting-heading" className={styles.region}>
      <Text as="h2" id="waiting-heading" className={styles.heading}>
        Needs you
      </Text>
      {total === 0 && domainWork.state === 'loading' ? <Spinner size="tiny" label="Checking your review queues…" labelPosition="after" /> : null}
      {note ? <Text className={styles.note}>{note}</Text> : null}
      {domainWork.state === 'error' ? <Text role="alert">We could not check your review queues just now.</Text> : null}
      {total > 0 ? (
        <ul className={styles.list}>
          {asked.map((i, n) => {
            const name = i.title || 'Untitled idea';
            return (
              <HomeRow
                key={i.id}
                title={name}
                small={[whereOf(i).now, i.reference].filter(Boolean).join(' ')}
                action={
                  <AppButton variant={main(n)} aria-label={`${answerWords(i)}: ${name}`} onClick={() => void navigate(`/submissions/${i.id}/respond`)}>
                    {answerWords(i)}
                  </AppButton>
                }
              />
            );
          })}
          {reviewRows.map((r, n) => (
            <HomeRow
              key={`review-${r.domain}`}
              title={`${r.count} ${r.count === 1 ? 'request is' : 'requests are'} waiting for ${r.label} review`}
              small="Review queue."
              action={
                <AppButton variant={main(asked.length + n)} onClick={() => void navigate(`/domains?domain=${encodeURIComponent(r.domain)}`)}>
                  {`Open the ${r.label} queue`}
                </AppButton>
              }
            />
          ))}
          {drafts.map((i, n) => {
            const name = i.title || 'Untitled idea';
            return (
              <HomeRow
                key={i.id}
                title={name}
                small={whereOf(i, resumes.get(i.id)).now}
                action={
                  <AppButton variant={main(asked.length + reviewRows.length + n)} aria-label={`Continue: ${name}`} onClick={() => void navigate(`/submissions/${i.id}/edit`)}>
                    Continue
                  </AppButton>
                }
              />
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
