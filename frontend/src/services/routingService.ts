/** Routing for one request: the preview, a decision or override for a domain, and confirming it. */
import type { ConfirmRoutingRequest, ConfirmRoutingResponse, RoutingAddRequest, RoutingChangeResponse, RoutingClearRequest, RoutingDecideRequest, RoutingPreview } from '@intake/shared/api/workspace';
import { endpoints } from '../config/api.ts';
import { del, get, post, put } from './api.ts';

export const routingService = {
  preview: (id: string): Promise<RoutingPreview> => get<RoutingPreview>(endpoints.routing(id)),
  decide: (id: string, domain: string, body: RoutingDecideRequest): Promise<RoutingChangeResponse> => put<RoutingChangeResponse>(endpoints.routingDomain(id, domain), body),
  /** Adds one or several domains with one reason (one history entry each). */
  add: (id: string, body: RoutingAddRequest): Promise<RoutingChangeResponse> => post<RoutingChangeResponse>(endpoints.routingAdd(id), body),
  /** DELETE with a JSON body: the reason for removing the override or decision. */
  clear: (id: string, domain: string, body: RoutingClearRequest): Promise<RoutingChangeResponse> => del<RoutingChangeResponse>(endpoints.routingDomain(id, domain), { data: body }),
  confirm: (id: string, body: ConfirmRoutingRequest): Promise<ConfirmRoutingResponse> => post<ConfirmRoutingResponse>(endpoints.routingConfirm(id), body),
};
