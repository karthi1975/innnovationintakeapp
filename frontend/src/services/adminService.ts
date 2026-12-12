/** The admin API (T15): the catalog of request types, one draft per type, edits, checks, publish, versions. */
import type {
  AdminLintResponse,
  AdminTypesResponse,
  CreateTypeRequest,
  DefinitionUpgradeRequest,
  DefinitionUpgradeResponse,
  CreateTypeResponse,
  DraftDiffResponse,
  DraftResponse,
  EditRequest,
  ImportLibraryRequest,
  ImportLibraryResponse,
  EditResponse,
  ExplainRequest,
  ExplainResponse,
  OpenDraftResponse,
  PublishRequest,
  PublishResponse,
  UpdateTypeRequest,
  UpdateTypeResponse,
  VersionDetailResponse,
  VersionsResponse,
} from '@intake/shared/api/admin';
import { endpoints } from '../config/api.ts';
import { get, post, put } from './api.ts';

export const adminService = {
  listTypes: (): Promise<AdminTypesResponse> => get<AdminTypesResponse>(endpoints.adminTypes()),
  createType: (body: CreateTypeRequest): Promise<CreateTypeResponse> => post<CreateTypeResponse>(endpoints.adminTypes(), body),
  updateType: (typeId: string, body: UpdateTypeRequest): Promise<UpdateTypeResponse> => put<UpdateTypeResponse>(endpoints.adminType(typeId), body),
  getDraft: (typeId: string): Promise<DraftResponse> => get<DraftResponse>(endpoints.adminDraft(typeId)),
  openDraft: (typeId: string): Promise<OpenDraftResponse> => post<OpenDraftResponse>(endpoints.adminDraft(typeId)),
  edit: (typeId: string, body: EditRequest): Promise<EditResponse> => post<EditResponse>(endpoints.adminDraftEdits(typeId), body),
  lint: (typeId: string): Promise<AdminLintResponse> => post<AdminLintResponse>(endpoints.adminDraftLint(typeId)),
  diff: (typeId: string): Promise<DraftDiffResponse> => get<DraftDiffResponse>(endpoints.adminDraftDiff(typeId)),
  importLibrary: (typeId: string, body: ImportLibraryRequest): Promise<ImportLibraryResponse> => post<ImportLibraryResponse>(`${endpoints.adminDraft(typeId)}/import-library`, body),
  explain: (typeId: string, body: ExplainRequest): Promise<ExplainResponse> => post<ExplainResponse>(endpoints.adminDraftExplain(typeId), body),
  publish: (typeId: string, body: PublishRequest): Promise<PublishResponse> => post<PublishResponse>(endpoints.adminDraftPublish(typeId), body),
  discard: (typeId: string): Promise<DraftResponse> => post<DraftResponse>(endpoints.adminDraftDiscard(typeId)),
  versions: (typeId: string): Promise<VersionsResponse> => get<VersionsResponse>(endpoints.adminVersions(typeId)),
  moveToVersion: (submissionId: string, body: DefinitionUpgradeRequest): Promise<DefinitionUpgradeResponse> => post<DefinitionUpgradeResponse>(endpoints.adminDefinitionUpgrade(submissionId), body),
  version: (typeId: string, version: number): Promise<VersionDetailResponse> => get<VersionDetailResponse>(endpoints.adminVersion(typeId, version)),
};
