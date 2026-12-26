// API envelope types (ARCH "Handler pipeline" step 5 and "API surface"). Pure types: the server
// and the browser both import them, so a body can never drift from what the client parses.

/** Every error code the API can return. The HTTP status is a function of the code. */
export type ErrorCode =
  | 'UNAUTHENTICATED' // 401
  | 'FORBIDDEN' // 403 policy.can
  | 'NOT_FOUND' // 404
  | 'VALIDATION' // 400 envelope or field validation, carries fieldErrors
  | 'WRONG_ROLE' // 403 a wrong role is always 403; the codes below (evaluateTransition) are 409
  | 'WRONG_STAGE'
  | 'REQUIREMENT_UNMET'
  | 'REASON_REQUIRED'
  | 'CONFLICT' // 409 stale version, carries currentVersion
  | 'DUPLICATE' // 409 the thing is already there (a library item imported twice)
  | 'DUPLICATE_EMAIL' // 409 another approved sponsor already has that email (the message names them)
  | 'RUBRIC_NOT_APPROVED' // 409
  | 'JOB_ALREADY_RUNNING' // 409
  | 'NOT_CONFIGURED' // 409 the request type has no AI help of that kind set up for this door (doorDraft)
  | 'WOULD_OVERWRITE' // 409 accepting an AI suggestion over an answer the person typed, without `replaceExisting` (AI-2)
  | 'TYPE_NOT_AVAILABLE' // 409 the request type has no published version yet
  | 'CHECKS_UNANSWERED' // 409 Send while a check before Send is neither kept nor fixed (ARCH-ai-assistance 2.2)
  | 'QUESTION_CHANGED' // 409 the question the reply was written for is no longer the open one (`answersAskAt`)
  | 'PAYLOAD_TOO_LARGE' // 413
  | 'UNSUPPORTED_MEDIA_TYPE' // 415
  | 'UNPROCESSABLE' // 422
  | 'SERVICE_UNAVAILABLE' // 503
  | 'INTERNAL'; // 500

/** Per-question validation messages, keyed by question id. */
export type FieldErrors = Record<string, string[]>;

/** The error body: `{error:{code, message, fieldErrors?, blockedBy?, currentVersion?, entity?}}`. */
export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    fieldErrors?: FieldErrors;
    /** Why a transition is not allowed (from evaluateTransition `reasons`). */
    blockedBy?: string[];
    /** The server's current version when a write was stale. */
    currentVersion?: number;
    /**
     * On a stale answer save: the server's current value (null = no answer) for each question the
     * caller sent whose value differs, so the UI can offer "Keep theirs / Keep mine".
     */
    currentAnswers?: Record<string, unknown>;
    /** Which entity conflicted, e.g. 'submission' or 'definition'. */
    entity?: string;
  };
}

/** One page of a cursor-paged list. The cursor is opaque; pass it back unchanged. */
export interface PagedResponse<T> {
  items: T[];
  /** Absent on the last page. */
  cursor?: string;
}

/** A page plus how many items the whole list has, for "Showing 1-10 of 37" (D-52). */
export interface CountedPagedResponse<T> extends PagedResponse<T> {
  /** Items the caller can reach by paging to the end; equal to the sum of every page's `items`. */
  total: number;
}

/** Every paged route accepts a `limit` of 1 to this many items (D-52). */
export const MAX_PAGE_LIMIT = 50;

/** Query-string shape shared by every paged route. */
export interface PageQuery {
  cursor?: string;
  limit?: number;
}

/** Discriminated result for client code that prefers a value to an exception. */
export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; body: ApiErrorBody };

/** Maps each code to its HTTP status, once, for the server helpers and the client. */
export const ERROR_STATUS: Readonly<Record<ErrorCode, number>> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 400,
  WRONG_ROLE: 403,
  WRONG_STAGE: 409,
  REQUIREMENT_UNMET: 409,
  REASON_REQUIRED: 409,
  CONFLICT: 409,
  DUPLICATE: 409,
  DUPLICATE_EMAIL: 409,
  RUBRIC_NOT_APPROVED: 409,
  JOB_ALREADY_RUNNING: 409,
  NOT_CONFIGURED: 409,
  WOULD_OVERWRITE: 409,
  TYPE_NOT_AVAILABLE: 409,
  CHECKS_UNANSWERED: 409,
  QUESTION_CHANGED: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  UNPROCESSABLE: 422,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL: 500,
};
