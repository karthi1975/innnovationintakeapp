// Attention and dashboard read ports.
import type { DomainId, StageId, TypeId } from '../definitions/types.ts';
import type { DomainReviewStatus, IsoTimestamp, SubmissionSummary } from './models.ts';

/** `USER#<oid>` or `ROLE#<role>`: the key a GSI5 item is filed under. */
export type AttentionTarget = `USER#${string}` | `ROLE#${string}`;

export interface AttentionPrincipal {
  oid: string;
  /** Role strings such as 'ba', 'admin', 'domain:security'. */
  roles: string[];
}

export interface AttentionItem {
  target: AttentionTarget;
  /** What kind of thing waits, e.g. 'draft', 'infoRequest', 'domainReview', 'flag'. */
  kind: string;
  submissionId?: string;
  typeId?: TypeId;
  since: IsoTimestamp;
  title: string;
}

/**
 * What is waiting for a person.
 *
 * Contract: one `Query GSI5` per target of the principal (their user key, plus role keys for each
 * role held), results merged oldest first. `count` uses a COUNT query and never loads items. The
 * result depends only on the principal's own targets; it can never include another person's.
 */
export interface AttentionReader {
  list(principal: AttentionPrincipal): Promise<AttentionItem[]>;
  count(principal: AttentionPrincipal): Promise<number>;
}

export interface StageCount {
  stage: StageId;
  count: number;
}

/**
 * Dashboard numbers.
 *
 * Contract: counts are exact (COUNT queries, never samples). `ageing` lists the items in one open
 * stage oldest first so the caller can compute days in stage. `recentActivity` is newest first
 * and capped at `limit`.
 */
export interface DashboardReader {
  stageCounts(typeId: TypeId, stages: StageId[]): Promise<StageCount[]>;
  domainCount(typeId: TypeId, domain: DomainId, status: DomainReviewStatus): Promise<number>;
  ageing(typeId: TypeId, stage: StageId, limit: number): Promise<SubmissionSummary[]>;
  recentActivity(typeId: TypeId, month: string, limit: number): Promise<{ at: IsoTimestamp; submissionId: string; action: string }[]>;
}
