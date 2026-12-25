/** The words of one request in a list on Home: where it is and what is next, from the fields the list sends (every one optional). */
import type { SubmissionListItem } from '@intake/shared/api/submissions';
import { whereLine, type WhereInput, type WhereWords } from '../../components/submission/index.ts';
import type { DraftResume } from '../../hooks/queries/useDraftResumes.ts';

export const whereInputOf = (r: SubmissionListItem, resume?: DraftResume): WhereInput => {
  const p = r.progress;
  return {
    stageId: r.stage.id,
    stageLabel: r.stage.label,
    domains: p ? { total: p.signedOff + p.working + p.waiting + p.again, signedOff: p.signedOff } : undefined,
    governanceBody: r.governanceBody,
    decision: r.decision,
    asked: r.stage.id === 'moreInfo' ? { by: r.askedBy, questions: r.questionCount, at: r.stageEnteredAt } : undefined,
    left: resume?.left,
    movedAt: r.stageEnteredAt,
  };
};

export const whereOf = (r: SubmissionListItem, resume?: DraftResume, now?: Date): WhereWords => whereLine(whereInputOf(r, resume), now);
