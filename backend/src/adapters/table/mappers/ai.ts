// Items for AI jobs, the per-(submission, task) lock and suggestions (ARCH "Data model"):
//   job         SUB#<id> / AIJOB#<ulid>
//   lock        SUB#<id> / AILOCK#<task>[#<domain>]   (+ ttl, epoch seconds)
//   suggestion  SUB#<id> / AISUG#<jobUlid>#<nnn>
// None of them is in a GSI. A suggestion id is `<jobUlid>-<nnn>` (no '#', so it can sit in a URL path).
import type { AiDecision, AiJob, AiSuggestion } from '@intake/shared/ports/ai';
import type { AiTaskKind, DomainId } from '@intake/shared/definitions/types';
import type { ItemKey, TableItem } from '../ItemTable.ts';
import { pad3, parseSuggestionId, suggestionId } from '../../../ai/suggestionIds.ts';
import { brand, type MappedItem } from './brand.ts';
import { keys } from './keys.ts';

export const AI_JOB_PREFIX = 'AIJOB#';
export const AI_SUGGESTION_PREFIX = 'AISUG#';

export { parseSuggestionId, suggestionId };

export const aiKeys = {
  job: (submissionId: string, jobId: string): ItemKey => ({ pk: keys.submissionPk(submissionId), sk: `${AI_JOB_PREFIX}${jobId}` }),
  lock: (submissionId: string, task: AiTaskKind, domain: DomainId | undefined): ItemKey => ({
    pk: keys.submissionPk(submissionId),
    sk: `AILOCK#${task}${domain !== undefined ? `#${domain}` : ''}`,
  }),
  suggestion: (submissionId: string, jobId: string, n: number): ItemKey => ({ pk: keys.submissionPk(submissionId), sk: `${AI_SUGGESTION_PREFIX}${jobId}#${pad3(n)}` }),
};

const strip = <T extends Record<string, unknown>>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export function aiJobItem(job: AiJob): MappedItem<'aiJob'> {
  return brand('aiJob', { ...aiKeys.job(job.submissionId, job.id), ...strip({ ...job }) }, {});
}

export function aiJobFromItem(item: TableItem): AiJob {
  const { pk: _pk, sk: _sk, entity: _e, ...rest } = item;
  void _pk;
  void _sk;
  void _e;
  return rest as unknown as AiJob;
}

export function aiLockItem(submissionId: string, task: AiTaskKind, domain: DomainId | undefined, expiresAtEpochSeconds: number, owner: string): MappedItem<'aiLock'> {
  return brand('aiLock', { ...aiKeys.lock(submissionId, task, domain), ttl: expiresAtEpochSeconds, owner }, {});
}

export function aiSuggestionItem(s: AiSuggestion): MappedItem<'aiSuggestion'> {
  const parsed = parseSuggestionId(s.id);
  if (!parsed || parsed.jobId !== s.jobId) throw new Error('suggestion id does not match its job');
  const status = s.decision !== undefined ? 'decided' : s.supersededByJobId !== undefined ? 'superseded' : 'pending';
  return brand('aiSuggestion', { ...aiKeys.suggestion(s.submissionId, s.jobId, parsed.n), ...strip({ ...s }), status }, {});
}

export function aiSuggestionFromItem(item: TableItem): AiSuggestion {
  const { pk: _pk, sk: _sk, entity: _e, status: _s, ...rest } = item;
  void _pk;
  void _sk;
  void _e;
  void _s;
  return rest as unknown as AiSuggestion;
}

export type { AiDecision };
