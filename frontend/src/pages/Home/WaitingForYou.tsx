/**
 * WaitingForYou: what needs the signed-in person, worked out from the state of their requests so it cannot
 * be dismissed or lost (DESIGN-intake-ux 6.10). A submitter's items: a question from the intake team, and a
 * draft that has not been sent. One action per item, named for the task, with the title on every row. The
 * actions are secondary: the one primary action on Home is starting a request (D-55).
 */
import { Spinner, Text, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { SubmissionListItem } from '@intake/shared/api/submissions';
import { useNavigate } from 'react-router';
import { AppButton } from '../../components/common/index.ts';
import { border, pad, radius } from '../../components/common/styles.ts';
import { formatWhen } from '../../components/submission/index.ts';
import type { DraftResume } from '../../hooks/queries/useDraftResumes.ts';
import { brand, statusTint } from '../../theme/colors.ts';
import { density, media, textStyle } from '../../theme/density.ts';

const useStyles = makeStyles({
  region: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  heading: { ...textStyle.heading },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  item: {
    display: 'flex',
    // One line from 720 wide: the text, then the action at the right. Below that the action wraps under the text.
    flexWrap: 'wrap',
    [media.notNarrow]: { flexWrap: 'nowrap' },
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: density.gap.section,
    rowGap: density.gap.tight,
    minHeight: density.size.row,
    boxSizing: 'border-box',
    ...border(statusTint.warning.border),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.gap.tight, density.pad.rowH),
    backgroundColor: statusTint.warning.background,
    color: statusTint.warning.foreground,
    ...textStyle.body,
  },
  draft: { ...border(brand.saltFlat), backgroundColor: brand.white, color: brand.bodyText },
  text: {
    display: 'block',
    minWidth: 0,
    [media.notNarrow]: { flexGrow: 1, whiteSpace: 'nowrap', overflowX: 'hidden', textOverflow: 'ellipsis' },
  },
  action: { flexShrink: 0 },
  title: { fontWeight: tokens.fontWeightSemibold },
  muted: { color: brand.slateGray },
});

/** Review work waiting in the person's IT domain queues: one row per domain with work. `loading` and `error` never read as "nothing". */
export interface DomainWork {
  state: 'loading' | 'error' | 'ready';
  rows: readonly { domain: string; label: string; count: number }[];
}

export function WaitingForYou({ items, resumes, domainWork = { state: 'ready', rows: [] } }: { items: readonly SubmissionListItem[]; resumes: ReadonlyMap<string, DraftResume>; domainWork?: DomainWork }) {
  const styles = useStyles();
  const navigate = useNavigate();
  const asked = items.filter((i) => i.stage.id === 'moreInfo');
  const drafts = items.filter((i) => i.stage.id === 'draft');
  const waiting = [...asked, ...drafts];
  const reviewRows = domainWork.rows.filter((r) => r.count > 0);
  const total = waiting.length + reviewRows.length;
  return (
    <section aria-labelledby="waiting-heading" className={styles.region}>
      <Text as="h2" id="waiting-heading" className={styles.heading}>
        Waiting for you
      </Text>
      {total === 0 && domainWork.state === 'ready' ? <Text>Nothing is waiting for you.</Text> : null}
      {total === 0 && domainWork.state === 'loading' ? <Spinner size="tiny" label="Checking your review queues…" labelPosition="after" /> : null}
      {domainWork.state === 'error' ? <Text role="alert">We could not check your review queues just now.</Text> : null}
      {total > 0 ? (
        <ul className={styles.list}>
          {reviewRows.map((r) => {
            const text = `${r.count} ${r.count === 1 ? 'request is' : 'requests are'} waiting for ${r.label} review`;
            return (
              <li key={`review-${r.domain}`} className={styles.item}>
                <div className={styles.text} title={text}>
                  <span className={styles.title}>{text}</span>
                </div>
                <AppButton variant="secondary" className={styles.action} onClick={() => void navigate(`/domains?domain=${encodeURIComponent(r.domain)}`)}>
                  {`Open the ${r.label} queue`}
                </AppButton>
              </li>
            );
          })}
          {asked.map((i) => (
            <li key={i.id} className={styles.item}>
              <div className={styles.text} title={`${`${i.reference ?? ''} ${i.title || 'Untitled idea'}`.trim()} ${`You have been asked questions · ${formatWhen(i.updatedAt)}`}`}>
                <span className={styles.title}>{`${i.reference ?? ''} ${i.title || 'Untitled idea'}`.trim()}</span>{' '}
                <span>{`You have been asked questions · ${formatWhen(i.updatedAt)}`}</span>
              </div>
              <AppButton variant="secondary" className={styles.action} aria-label={`Answer the questions: ${i.title || 'Untitled idea'}`} onClick={() => void navigate(`/submissions/${i.id}/respond`)}>
                Answer the questions
              </AppButton>
            </li>
          ))}
          {drafts.map((i) => {
            const r = resumes.get(i.id);
            const draftNote = r?.atCheck ? 'Draft, not sent. Ready to check and send.' : r?.stoppedAt ? `Draft, not sent. Stopped at: ${r.stoppedAt}` : 'Draft, not sent.';
            return (
              <li key={i.id} className={mergeClasses(styles.item, styles.draft)}>
                <div className={styles.text} title={`${i.title || 'Untitled idea'} ${draftNote}`}>
                  <span className={styles.title}>{i.title || 'Untitled idea'}</span>{' '}
                  <span className={styles.muted}>{draftNote}</span>
                </div>
                <AppButton variant="secondary" className={styles.action} aria-label={`Continue: ${i.title || 'Untitled idea'}`} onClick={() => void navigate(`/submissions/${i.id}/edit`)}>
                  Continue
                </AppButton>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
