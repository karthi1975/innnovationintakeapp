/**
 * AppNeededFromYou: the submitter's card for IT domain work on their request. It says what is needed, by which IT
 * domain and why (Gulf of evaluation, Value-sensitive design), with the questions to answer one per page. Anything
 * the setting `submitterSees` lets them read is listed with its state in words. The card is not drawn at all when
 * there is nothing to show.
 */
import { makeStyles } from '@fluentui/react-components';
import type { DoorsOverview } from '@intake/shared/api/doors';
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import { density, textStyle } from '../../theme/density.ts';
import { AppBadge, AppCard } from '../common/index.ts';
import { DoorWork, type DoorWorkProps } from './DoorWork.tsx';
import { STATE_WORDS } from './doorWords.ts';

export interface AppNeededFromYouProps {
  submissionId: string;
  requestName: string;
  overview: DoorsOverview;
  definition: DoorWorkProps['definition'] | undefined;
  requestAnswers: Readonly<Record<QuestionId, AnswerValue>>;
}

const useStyles = makeStyles({
  list: {
    margin: 0,
    paddingLeft: 0,
    listStyleType: 'none',
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    ...textStyle.body,
  },
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.inline,
    rowGap: density.gap.tight,
  },
  h: { margin: 0, ...textStyle.labelDense },
});

export function AppNeededFromYou({ submissionId, requestName, overview, definition, requestAnswers }: AppNeededFromYouProps) {
  const styles = useStyles();
  const items = overview.submitterItems ?? [];
  const needed = overview.requirements;
  if (needed.length === 0 && items.length === 0) return null;
  return (
    <AppCard title={needed.length > 0 ? 'Needed from you' : 'What the IT domains are doing'} prominent={needed.length > 0}>
      {needed.length > 0 ? (
        <>
          <p style={{ margin: 0 }}>These IT domains need something from you before they can finish.</p>
          {definition ? (
            <DoorWork submissionId={submissionId} requestName={requestName} overview={overview} definition={definition} requestAnswers={requestAnswers} headingLevel={3} />
          ) : (
            <p style={{ margin: 0 }}>Loading the questions…</p>
          )}
        </>
      ) : null}
      {items.length > 0 ? (
        <>
          {needed.length > 0 ? <p className={styles.h}>What the IT domains are doing</p> : null}
          <ul className={styles.list}>
            {items.map((i) => (
              <li key={i.requirementId}>
                <span className={styles.row}>
                  <strong>{i.label}</strong>
                  <AppBadge variant={STATE_WORDS[i.state].variant}>{STATE_WORDS[i.state].label}</AppBadge>
                </span>
                {i.reason ? <div>{i.reason}</div> : null}
                {i.content?.externalForm ? (
                  <div>{`Status: ${i.content.externalForm.status}${i.content.externalForm.reference ? `, reference ${i.content.externalForm.reference}` : ''}`}</div>
                ) : null}
                {i.content?.document ? <div>{`Document: version ${i.content.document.seq} issued.`}</div> : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </AppCard>
  );
}
