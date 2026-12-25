/** Similar past requests, for staff only (ARCH-ai-assistance 2.3). Page -> hook -> this service -> the one client. */
import type { NotSimilarRequest, NotSimilarResponse, SimilarResponse } from '@intake/shared/api/retrieval';
import { endpoints } from '../config/api.ts';
import { get, post } from './api.ts';

export const similarService = {
  /** The coordinator list, or one domain's list when `domain` is given. */
  list: (id: string, domain?: string) => get<SimilarResponse>(domain ? endpoints.similarForDomain(id, domain) : endpoints.similar(id)),
  notSimilar: (id: string, otherId: string, domain?: string) => post<NotSimilarResponse>(endpoints.notSimilar(id, otherId), body(domain), { harmless: true }),
  undo: (id: string, otherId: string, domain?: string) => post<NotSimilarResponse>(endpoints.notSimilarUndo(id, otherId), body(domain), { harmless: true }),
};

function body(domain?: string): NotSimilarRequest {
  return domain ? { domain } : {};
}
