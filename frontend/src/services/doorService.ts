/**
 * The IT domain work API (`shared/src/api/doors.ts`): overview, door answers, the outside-form tracker, waive,
 * "kept outside the app", issuing the produced document, its versions, and the AI draft of door answers.
 * Failures are turned into a plain `ApiFailure` by `toApiFailure` (a 409 `CONFLICT` carries `currentAnswers`).
 */
import type { AiJobResponse, AiSuggestionsResponse, DecideDoorSuggestionRequest, DecideDoorSuggestionResponse, RequestAiJobResponse } from '@intake/shared/api/ai';
import type {
  DoorChangeResponse,
  DoorsOverview,
  IssueDocumentRequest,
  IssueDocumentResponse,
  RecordElsewhereRequest,
  SaveDoorAnswersRequest,
  SaveDoorAnswersResponse,
  SnapshotListResponse,
  SnapshotResponse,
  UpdateExternalFormRequest,
  WaiveRequirementRequest,
} from '@intake/shared/api/doors';
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import { endpoints } from '../config/api.ts';
import { del, get, patch, post, put } from './api.ts';

/** A door draft suggestion the person has not decided, or has. */
export interface DoorSuggestion {
  id: string;
  requirementId: string;
  questionId: QuestionId;
  value: AnswerValue;
  quote: string;
  status: 'pending' | 'accepted' | 'edited' | 'rejected';
  /** `doorDraft@2` only: a brief point or a comparison, not a drafted answer (it has no question and is never an answer). */
  kind?: 'brief' | 'comparison';
  /** Brief point: its text. `quote` is the words from this request. */
  text?: string;
  /** Comparison: the past request's id, the point, the words from this request (when given) and from that request. */
  requestId?: string;
  point?: string;
  quoteHere?: string;
  quoteThere?: string;
  /** The question each quote was found under (set by the server). */
  quoteLabel?: string;
  quoteHereLabel?: string;
  quoteThereLabel?: string;
  /**
   * The id of the question whose answer in THIS request the quote was found in (`quoteQuestionId` for a drafted answer or a brief
   * point, `quoteHereQuestionId` for a comparison's `quoteHere`). Absent on drafts made before it was stored. A past request's side
   * never has one.
   */
  quoteQuestionId?: string;
  quoteHereQuestionId?: string;
}

export const doorService = {
  overview: (id: string): Promise<DoorsOverview> => get<DoorsOverview>(endpoints.doors(id)),
  saveAnswers: (id: string, body: SaveDoorAnswersRequest): Promise<SaveDoorAnswersResponse> => patch<SaveDoorAnswersResponse>(endpoints.doorAnswers(id), body),
  updateExternalForm: (id: string, rid: string, body: UpdateExternalFormRequest): Promise<DoorChangeResponse> =>
    put<DoorChangeResponse>(endpoints.doorRequirement(id, rid, 'external-form'), body),
  waive: (id: string, rid: string, body: WaiveRequirementRequest): Promise<DoorChangeResponse> => post<DoorChangeResponse>(endpoints.doorRequirement(id, rid, 'waive'), body),
  unwaive: (id: string, rid: string, body: WaiveRequirementRequest): Promise<DoorChangeResponse> =>
    del<DoorChangeResponse>(endpoints.doorRequirement(id, rid, 'waive'), {
      data: body,
    }),
  recordElsewhere: (id: string, rid: string, body: RecordElsewhereRequest): Promise<DoorChangeResponse> =>
    post<DoorChangeResponse>(endpoints.doorRequirement(id, rid, 'recorded-elsewhere'), body),
  issue: (id: string, rid: string, body: IssueDocumentRequest): Promise<IssueDocumentResponse> => post<IssueDocumentResponse>(endpoints.doorRequirement(id, rid, 'issue'), body),
  snapshots: (id: string, rid: string): Promise<SnapshotListResponse> => get<SnapshotListResponse>(endpoints.doorRequirement(id, rid, 'snapshots')),
  snapshot: (id: string, rid: string, seq: number): Promise<SnapshotResponse> => get<SnapshotResponse>(endpoints.doorSnapshot(id, rid, seq)),
  /** 202: the job to poll with the generic AI job route. */
  requestAiDraft: (id: string, rid: string): Promise<RequestAiJobResponse> => post<RequestAiJobResponse>(endpoints.doorRequirement(id, rid, 'ai-draft'), {}, { harmless: true }),
  job: (id: string, jobId: string): Promise<AiJobResponse> => get<AiJobResponse>(endpoints.aiJob(id, jobId)),
  /** The door draft suggestions only (the generic list also holds the prefill ones). */
  draftSuggestions: async (id: string): Promise<DoorSuggestion[]> => {
    const res = await get<AiSuggestionsResponse>(endpoints.aiSuggestions(id));
    return res.items.flatMap((s): DoorSuggestion[] => {
      if (s.requirementId === undefined) return [];
      if (s.kind === 'brief') {
        return [
          {
            id: s.id,
            requirementId: s.requirementId,
            questionId: '',
            value: '',
            quote: s.quote,
            status: s.status,
            kind: 'brief',
            text: s.text ?? '',
            ...(s.quoteLabel !== undefined ? { quoteLabel: s.quoteLabel } : {}),
            ...(s.quoteQuestionId !== undefined ? { quoteQuestionId: s.quoteQuestionId } : {}),
          },
        ];
      }
      if (s.kind === 'comparison') {
        const here = s.quoteHere;
        return [
          {
            id: s.id,
            requirementId: s.requirementId,
            questionId: '',
            value: '',
            quote: '',
            status: s.status,
            kind: 'comparison',
            requestId: s.requestId ?? '',
            point: s.point ?? '',
            quoteThere: s.quoteThere ?? '',
            ...(here !== undefined && here !== '' ? { quoteHere: here } : {}),
            ...(s.quoteHereLabel !== undefined ? { quoteHereLabel: s.quoteHereLabel } : {}),
            ...(here !== undefined && here !== '' && s.quoteHereQuestionId !== undefined ? { quoteHereQuestionId: s.quoteHereQuestionId } : {}),
            ...(s.quoteThereLabel !== undefined ? { quoteThereLabel: s.quoteThereLabel } : {}),
          },
        ];
      }
      return [
        {
          id: s.id,
          requirementId: s.requirementId,
          questionId: s.questionId,
          value: s.editedValue ?? s.proposedValue,
          quote: s.quote,
          status: s.status,
          ...(s.quoteQuestionId !== undefined ? { quoteQuestionId: s.quoteQuestionId } : {}),
        },
      ];
    });
  },
  decideSuggestion: (id: string, rid: string, sid: string, body: DecideDoorSuggestionRequest): Promise<DecideDoorSuggestionResponse> =>
    post<DecideDoorSuggestionResponse>(endpoints.doorAiDecision(id, rid, sid), body),
};
