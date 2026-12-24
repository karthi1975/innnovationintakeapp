// AI ports (ARCH "AI job design": AiJobStore / SuggestionStore / JobQueue / LlmClient).
import type { AiTaskKind, DomainId } from '../definitions/types.ts';
import type { AiErrorCode } from './errors.ts';
import type { IsoTimestamp } from './models.ts';

/**
 * A system task runs on the same job runner (lock, queue, states, deadline, metadata log) but is not an AI task kind: it is not
 * configurable in a definition, produces no suggestion and writes no history event (ADR-A7). `indexRequest` writes the similar-request
 * index entry of one sent request.
 */
export type SystemTaskKind = 'indexRequest';

/** What a job record, a lock and a queue message name: an AI task kind or a system task. */
export type AiJobTask = AiTaskKind | SystemTaskKind;

/** A job of an AI task kind: what suggestions, staff views and the job API deal with (a system task has none of these). */
export type AiTaskJob = AiJob & { task: AiTaskKind };

/** Narrows a job to an AI task job (false for a system task such as `indexRequest`). */
export const isAiTaskJob = (job: AiJob): job is AiTaskJob => job.task !== 'indexRequest';

/**
 * One past request put in a prompt as context (ADR-A4, ARCH 2.4 step 3): its id, reference and title, the decision when decided, and
 * the labelled parts of it the prompt may carry (indexed requester text; the asking domain's own door answers and sign-off). Never
 * another domain's answers, the sponsor, a person field or an attachment. Handed to a task as `input.past`; never stored on a
 * suggestion, and kept on a job only until it ends (like `inputText`).
 */
export interface PastContext {
  requestId: string;
  reference: string;
  title: string;
  outcome?: string;
  sections: { id: string; label: string; text: string }[];
}

/** Which context a job used (ADR-A4): past requests, or the request's own text only. */
export type ContextMode = 'retrieval' | 'direct';

/**
 * Why a job used the context it did. `retrieval` is the only reason for mode `retrieval`; the others are for `direct`:
 * `requesterTriggered` (a requester never gets retrieval), `notEnabled` (the door's AI task has no `retrieval`), `notSetUp` (no index,
 * no requests corpus, or the corpus is not for this domain), `notTunedYet` (thresholds unset), `notIndexedYet` (this request is not
 * indexed), `noMatch` (nothing passed the gate for this asker), `notPermitted`, `timeout`, `failed`.
 */
export type ContextReason = 'retrieval' | 'requesterTriggered' | 'notEnabled' | 'notSetUp' | 'notTunedYet' | 'notIndexedYet' | 'noMatch' | 'notPermitted' | 'timeout' | 'failed';

export type AiJobStatus = 'queued' | 'running' | 'succeeded' | 'failed';

/** Job item (`SUB#id / AIJOB#ulid`). */
export interface AiJob {
  id: string;
  submissionId: string;
  /** An AI task kind or a system task (`indexRequest`). */
  task: AiJobTask;
  domain?: DomainId;
  status: AiJobStatus;
  requestedBy: string;
  createdAt: IsoTimestamp;
  /** When a worker moved the job to `running`. A job's age is counted from here once it runs, so one that waited long in the queue is not taken for lost while it works. Absent on jobs saved before it existed. */
  startedAt?: IsoTimestamp;
  finishedAt?: IsoTimestamp;
  errorCode?: AiErrorCode;
  /** Numbers and ids only: model, promptVersion, tokens, dropped, latencyMs. */
  model?: string;
  promptVersion?: string;
  tokensIn?: number;
  tokensOut?: number;
  dropped?: number;
  /** Door draft: how many points were left out because the words they quoted were not found (the `quote` drop reason only; `dropped` counts every reason). Absent when 0 and on jobs saved before it existed. */
  leftOut?: number;
  latencyMs?: number;
  /**
   * The text the job works on (prefill: the submitter's narrative), kept only while the job is queued
   * or running. The worker replaces the item without it when the job ends.
   */
  inputText?: string;
  /**
   * Door draft: the same text as `inputText`, one entry per answered question with our question label kept apart from the requester's
   * answer, so a quote can be checked against the answer alone. Kept and removed with `inputText`. Absent on a job queued before this
   * existed (or of another task): the job then runs on `inputText` as flat text, as it always did.
   */
  inputLines?: { label: string; text: string; /** The question this answer belongs to (ADR-E3). Absent on a job queued before it existed. */ questionId?: string }[];
  /**
   * Ids of the past requests (submission ids) whose text was put in this job's prompt (ADR-A4, ADR-A9). Absent = direct inference,
   * the request's own text only. Ids only, never text; each reader's access is checked again when they are shown.
   */
  contextRefs?: string[];
  /** Door draft: which context was used and why (ids and words only). Absent on a job of another task. */
  contextMode?: ContextMode;
  contextReason?: ContextReason;
  /** The past requests' text for the prompt, kept only while the job is queued or running (removed with `inputText` when it ends). */
  pastContext?: PastContext[];
}

/** What a person did with a suggestion. `accepted` is true for accept and edit. */
export interface AiDecision {
  by: string;
  at: IsoTimestamp;
  accepted: boolean;
  /** Absent on items written before the three outcomes were recorded. */
  outcome?: 'accepted' | 'edited' | 'rejected';
  /** The person's own value for an `edited` outcome. */
  editedValue?: unknown;
}

/** Suggestion item (`SUB#id / AISUG#jobUlid#n`). */
export interface AiSuggestion {
  id: string;
  submissionId: string;
  jobId: string;
  task: AiTaskKind;
  /** Task-specific payload, validated by the worker before it is stored. */
  payload: unknown;
  /** Whether every quoted evidence string was found in the source answer. */
  verified: boolean;
  decision?: AiDecision;
  /** Set when a newer job replaced this one while it was still pending. */
  supersededByJobId?: string;
  /** Same ids as the job's `contextRefs`, kept on the suggestion so a reader can be shown only the refs they may open. */
  contextRefs?: string[];
}

/**
 * Job records and the per-(submission, task[, domain]) lock.
 *
 * Contract: `acquireLock` returns false while an unexpired lock exists and true otherwise; the
 * decision compares the stored expiry with `nowEpochSeconds` itself (it never relies on TTL
 * deletion) and two concurrent callers cannot both get true. `releaseLock` of a lock not held
 * succeeds. `lockOwner` reads who holds it (strongly consistent; null when free or expired). `updateJob` replaces the job item only while its stored status is `expectedStatus` (a repeat delivery or a
 * late worker gets `ConflictError`, never overwrites a newer state). A lock names its `owner` (the job id): `releaseLock`
 * frees it only for that owner, so a worker whose lock expired cannot free the lock a newer job took.
 */
export interface AiJobStore {
  createJob(job: AiJob): Promise<void>;
  getJob(submissionId: string, jobId: string): Promise<AiJob | null>;
  /** Every job of one request (one key-condition query), oldest first. */
  listJobs(submissionId: string): Promise<AiJob[]>;
  updateJob(job: AiJob, expectedStatus: AiJobStatus): Promise<void>;
  acquireLock(submissionId: string, task: AiJobTask, domain: DomainId | undefined, ttlSeconds: number, nowEpochSeconds: number, owner: string): Promise<boolean>;
  releaseLock(submissionId: string, task: AiJobTask, domain: DomainId | undefined, owner: string): Promise<void>;
  /** The owner (job id) of the lock, or null when there is none or it has expired by `nowEpochSeconds` (the same test as `acquireLock`). */
  lockOwner(submissionId: string, task: AiJobTask, domain: DomainId | undefined, nowEpochSeconds: number): Promise<string | null>;
}

/**
 * Suggestions produced by a job, and the BA's decisions on them.
 *
 * Contract: `putMany` is idempotent per suggestion id. `list` returns suggestions in creation
 * order. `decide` records one decision and fails with `ConflictError` if one already exists or the
 * suggestion was superseded. `supersedePending` returns how many it changed.
 */
export interface SuggestionStore {
  putMany(suggestions: AiSuggestion[]): Promise<void>;
  list(submissionId: string): Promise<AiSuggestion[]>;
  decide(submissionId: string, suggestionId: string, decision: AiDecision): Promise<AiSuggestion>;
  /**
   * Marks the pending suggestions of `task` (not of `exceptJobId`) as replaced. Decided ones are left alone.
   * With `scope`, only suggestions whose payload names that scope: a door requirement (`payload.requirementId`, a door draft
   * belongs to one requirement) or a review domain (`payload.domain`, a domain score belongs to one domain).
   */
  supersedePending(submissionId: string, task: AiTaskKind, exceptJobId: string, scope?: string): Promise<number>;
  /** Takes back the still pending suggestions of one job (it ended failed after writing them): they are marked replaced by that job itself. Decided ones stay. Returns how many changed. */
  retractJob(submissionId: string, jobId: string): Promise<number>;
}

/**
 * Hands a job to the worker.
 *
 * Contract: `enqueue` resolves once the message is accepted (not once the job ran). Delivery is
 * at-least-once, so the worker must tolerate a repeat of the same `jobId`.
 */
export interface JobQueue {
  enqueue(message: { submissionId: string; jobId: string }): Promise<void>;
}

export interface LlmMessage {
  role: 'system' | 'user';
  content: string;
}

export interface LlmRequest {
  task: AiTaskKind;
  /** e.g. 'prefill@1'. */
  promptVersion: string;
  messages: LlmMessage[];
  jsonSchema: Record<string, unknown>;
  mode: 'json_schema' | 'json_object';
  /** Per-task deadline (ADR-R10). Absent = the client's own default. A time-out is retried when this is given. */
  deadline?: { attemptMs: number; retries: number };
  /** A model for this request (the task's model setting resolved to a name). The client sends it only if it is one of its two configured names; any other name fails `not_configured`. Absent = the client's default model. */
  model?: string;
  /** Cap on the reply's tokens for this request. Absent = the client's own limit. */
  maxOutputTokens?: number;
}

export interface LlmResponse {
  /** Parsed JSON; the caller validates it. */
  json: unknown;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
  latencyMs: number;
}

/**
 * The language model.
 *
 * Contract: `generate` resolves with parsed JSON or throws `LlmError` carrying one `AiErrorCode`
 * (`not_configured` when no key is set). It never logs, and its errors never contain prompt or
 * answer text. A mock exists only in automated tests; the local run uses the real endpoint.
 */
export interface LlmClient {
  generate(request: LlmRequest): Promise<LlmResponse>;
}
