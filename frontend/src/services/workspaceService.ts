/** The analyst's workspace for one request: the view, carried-forward confirmation, undo and misroute flags. */
import type {
  ConfirmCarriedRequest,
  ConfirmCarriedResponse,
  DismissKeptCheckResponse,
  ResolveFlagRequest,
  ResolveFlagResponse,
  UndoRequest,
  UndoResponse,
  WorkspaceView,
} from '@intake/shared/api/workspace';
import { endpoints } from '../config/api.ts';
import { get, post, put } from './api.ts';

export const workspaceService = {
  get: (id: string): Promise<WorkspaceView> => get<WorkspaceView>(endpoints.workspace(id)),
  confirmCarried: (id: string, body: ConfirmCarriedRequest): Promise<ConfirmCarriedResponse> => post<ConfirmCarriedResponse>(endpoints.carriedConfirm(id), body),
  undo: (id: string, body: UndoRequest): Promise<UndoResponse> => post<UndoResponse>(endpoints.undo(id), body),
  dismissKeptCheck: (id: string, questionId: string): Promise<DismissKeptCheckResponse> => post<DismissKeptCheckResponse>(endpoints.keptCheckDismiss(id, questionId), undefined, { harmless: true }),
  resolveFlag: (id: string, flagId: string, body: ResolveFlagRequest): Promise<ResolveFlagResponse> => put<ResolveFlagResponse>(endpoints.misrouteFlag(id, flagId), body),
};
