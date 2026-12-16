// Shapes shared by the pipeline, the local server and (later) the Lambda entry points. `HttpEvent`
// is a structural subset of the API Gateway proxy event, so a real event can be passed unchanged.
import type { ZodType } from 'zod';
import type { AttachmentConfig } from '@intake/shared/api/attachments';
import type { Capabilities } from '@intake/shared/api/me';
import type { DocumentTextExtractor } from '@intake/shared/ports/documents';
import type {
  AiJobStore,
  AttachmentStore,
  AttentionReader,
  Authenticator,
  AuthContext,
  BlobStore,
  Clock,
  DefinitionProvider,
  DefinitionStore,
  DoorStore,
  IdGenerator,
  JobQueue,
  LlmClient,
  MalwareScanner,
  MetadataLogger,
  SubmissionReader,
  SubmissionWriter,
  SuggestionStore,
} from '@intake/shared/ports/index';
import type { SettingsStore, SponsorStore } from '@intake/shared/ports/sponsors';
import type { RetrievalOptions } from '../usecases/retrieval/deps.ts';

export interface HttpEvent {
  httpMethod: string;
  path: string;
  headers: Readonly<Record<string, string | undefined>>;
  queryStringParameters?: Readonly<Record<string, string | undefined>> | null;
  pathParameters?: Readonly<Record<string, string | undefined>> | null;
  body?: string | null;
}

export interface HttpResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

/** Everything a route may use. Lambda and the local server differ only in what they pass here. */
export interface HandlerDeps {
  authenticator: Authenticator;
  logger: MetadataLogger;
  clock: Clock;
  ids: IdGenerator;
  definitions: DefinitionProvider;
  definitionStore: DefinitionStore;
  submissionReader: SubmissionReader;
  submissionWriter: SubmissionWriter;
  attention: AttentionReader;
  /** Door answers, requirement progress and document snapshots (ARCH-door-requirements section 3.6). */
  doors: DoorStore;
  capabilities: Capabilities;
  /** Attachment metadata and bytes (ARCH ADR-13), with the limits and whether files are virus-scanned. */
  attachments: AttachmentStore;
  blobs: BlobStore;
  /** Checks files for malware when `attachmentConfig.scanning` is `'external'` (a local sample check; in the cloud the scanner reports back by itself). */
  scanner?: MalwareScanner;
  attachmentConfig: AttachmentConfig;
  /** Turns a file into bounded text for scoring (D-59). Optional: without it no file is read. */
  documentExtractor?: DocumentTextExtractor;
  /** AI (ARCH "AI job design"). The model is the real endpoint, or a client that fails `not_configured`. */
  aiJobs: AiJobStore;
  aiSuggestions: SuggestionStore;
  jobQueue: JobQueue;
  llm: LlmClient;
  /** Structured-output mode, chosen by configuration (ADR-8), never switched at run time. */
  aiResponseFormat: 'json_schema' | 'json_object';
  /** The second configured model (OPENAI_ALTERNATE_MODEL), for a task whose `modelSetting` is `alternate`. Absent = none. */
  alternateModel?: string;
  /** The approved-sponsor list and the intake contact (ARCH-approved-sponsors 3.1): reference data for the whole app. */
  sponsors: SponsorStore;
  settings: SettingsStore;
  /** Similar-request index (ARCH-ai-assistance ADR-A7). Absent: nothing is indexed. */
  retrieval?: RetrievalOptions;
}

export interface RouteContext<P = undefined, Q = undefined, B = undefined> {
  actor: AuthContext;
  deps: HandlerDeps;
  input: { params: P; query: Q; body: B };
}

/**
 * A route: validation schemas and one use-case call. Method, path, role gate and policy action
 * come from the manifest entry with the same `id`, so there is one list of routes.
 */
export interface Route {
  /** Matches `ManifestEntry.id`; also the `route` field of the metadata logs. */
  id: string;
  schema?: { params?: ZodType; query?: ZodType; body?: ZodType };
  run(ctx: RouteContext<unknown, unknown, unknown>): Promise<HttpResult>;
}

/** Typed constructor: the schemas fix the input types seen by `run`. */
export function defineRoute<P = undefined, Q = undefined, B = undefined>(route: {
  id: string;
  schema?: { params?: ZodType<P>; query?: ZodType<Q>; body?: ZodType<B> };
  run(ctx: RouteContext<P, Q, B>): Promise<HttpResult>;
}): Route {
  return route as unknown as Route;
}
