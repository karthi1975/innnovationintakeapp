/** IT domain review (`shared/src/api/review.ts`): the domain queue, the review page, assign, sign-off, withdraw, flag. */
import type {
  AssignReviewRequest,
  DomainQueueQuery,
  DomainQueueResponse,
  DomainReviewDetail,
  RaiseFlagRequest,
  RaiseFlagResponse,
  ReviewChangeResponse,
  SignOffRequest,
  WithdrawSignOffRequest,
} from '@intake/shared/api/review';
import { endpoints } from '../config/api.ts';
import { recordStep, reviewScope } from '../hooks/stepRecord.ts';
import { del, get, post, put } from './api.ts';

/** Records a reviewer's step with the review's version the server answered with, and passes the answer on. */
const stepped = (id: string, domain: string, res: ReviewChangeResponse): ReviewChangeResponse => {
  recordStep(id, res.review.version, reviewScope(domain));
  return res;
};

export const domainService = {
  queue: (typeId: string, domain: string, { status, cursor, limit }: DomainQueueQuery): Promise<DomainQueueResponse> =>
    get<DomainQueueResponse>(endpoints.domainQueue(typeId, domain), {
      params: { ...(status ? { status } : {}), ...(cursor ? { cursor } : {}), ...(limit ? { limit } : {}) },
    }),
  review: (id: string, domain: string): Promise<DomainReviewDetail> => get<DomainReviewDetail>(endpoints.review(id, domain)),
  assign: (id: string, domain: string, body: AssignReviewRequest): Promise<ReviewChangeResponse> => put<ReviewChangeResponse>(endpoints.reviewAssignee(id, domain), body),
  // The reviewer's own steps are recorded where the answer arrives (see hooks/stepRecord): the domain queue tells them from somebody else's change.
  signOff: async (id: string, domain: string, body: SignOffRequest): Promise<ReviewChangeResponse> => stepped(id, domain, await post<ReviewChangeResponse>(endpoints.reviewSignOff(id, domain), body)),
  withdraw: async (id: string, domain: string, body: WithdrawSignOffRequest): Promise<ReviewChangeResponse> => stepped(id, domain, await del<ReviewChangeResponse>(endpoints.reviewSignOff(id, domain), { data: body })),
  flag: (id: string, domain: string, body: RaiseFlagRequest): Promise<RaiseFlagResponse> => post<RaiseFlagResponse>(endpoints.reviewFlags(id, domain), body),
};
