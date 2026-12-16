/**
 * AppNeededFromYou: the submitter's card for IT domain work on their request. It says what is needed, by which IT
 * domain and why (Gulf of evaluation, Value-sensitive design), with the questions to answer one per page. Work the
 * person only watches (`submitterSees`) is not here: it is a row of the one IT domains list, `AppDomainProgress`. The card
 * is not drawn at all when nothing is needed from the person.
 */
import type { DoorsOverview } from '@intake/shared/api/doors';
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import { AppCard } from '../common/index.ts';
import { DoorWork, type DoorWorkProps } from './DoorWork.tsx';

export interface AppNeededFromYouProps {
  submissionId: string;
  requestName: string;
  overview: DoorsOverview;
  definition: DoorWorkProps['definition'] | undefined;
  requestAnswers: Readonly<Record<QuestionId, AnswerValue>>;
}

export function AppNeededFromYou({ submissionId, requestName, overview, definition, requestAnswers }: AppNeededFromYouProps) {
  if (overview.requirements.length === 0) return null;
  return (
    <AppCard title="Needed from you" prominent>
      <p style={{ margin: 0 }}>These IT domains need something from you before they can finish.</p>
      {definition ? (
        <DoorWork submissionId={submissionId} requestName={requestName} overview={overview} definition={definition} requestAnswers={requestAnswers} headingLevel={3} />
      ) : (
        <p style={{ margin: 0 }}>Loading the questions…</p>
      )}
    </AppCard>
  );
}
