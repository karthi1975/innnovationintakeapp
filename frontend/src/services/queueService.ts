/** The work queue and assignment (`GET /api/queues/{typeId}/stages/{stage}` and `.../work`, `PUT /api/submissions/{id}/assignee`). */
import type { AssignRequest, AssignResponse, QueueResponse, WorkListResponse } from '@intake/shared/api/workspace';
import { endpoints } from '../config/api.ts';
import { get, put } from './api.ts';

export interface QueuePageParams {
  limit: number;
  cursor?: string | undefined;
  assignedToMe?: boolean | undefined;
}

export const queueService = {
  /** One page of one stage, oldest first. `total` is what the stage holds for this caller. */
  list: (typeId: string, stage: string, { limit, cursor, assignedToMe }: QueuePageParams): Promise<QueueResponse> =>
    get<QueueResponse>(endpoints.queue(typeId, stage), { params: { limit, ...(cursor ? { cursor } : {}), ...(assignedToMe ? { assignedToMe: true } : {}) } }),
  /**
   * Every open request of a type, grouped by who is to act, oldest wait first, at most 200 (`GET /api/queues/{typeId}/work`). The route is
   * written here because `config/api.ts` does not list it yet. A server without it answers 404.
   */
  work: (typeId: string, assignedToMe: boolean): Promise<WorkListResponse> =>
    get<WorkListResponse>(`/queues/${encodeURIComponent(typeId)}/work`, { params: assignedToMe ? { assignedToMe: true } : {} }),
  assign: (id: string, body: AssignRequest): Promise<AssignResponse> => put<AssignResponse>(endpoints.assignee(id), body),
};
