// The only place that builds responses (ARCH "Handler pipeline" step 5).
import { ERROR_STATUS, type ApiErrorBody, type ErrorCode } from '@intake/shared/api/common';
import type { DomainErrorExtras } from './domainError.ts';
import type { HttpResult } from './types.ts';

const HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } as const;

function json(statusCode: number, body: unknown): HttpResult {
  return { statusCode, headers: { ...HEADERS }, body: JSON.stringify(body) };
}

export const ok = (body: unknown): HttpResult => json(200, body);
export const created = (body: unknown): HttpResult => json(201, body);
export const accepted = (body: unknown): HttpResult => json(202, body);

export function errorResponse(code: ErrorCode, message: string, extras: DomainErrorExtras = {}): HttpResult {
  const body: ApiErrorBody = { error: { code, message, ...extras } };
  return json(ERROR_STATUS[code], body);
}

export const badRequest = (message: string, fieldErrors?: DomainErrorExtras['fieldErrors']): HttpResult =>
  errorResponse('VALIDATION', message, fieldErrors ? { fieldErrors } : {});
export const unauthorized = (message = 'Sign in to continue.'): HttpResult => errorResponse('UNAUTHENTICATED', message);
export const forbidden = (message = "You don't have access to do this."): HttpResult => errorResponse('FORBIDDEN', message);
export const notFound = (message = 'That was not found.'): HttpResult => errorResponse('NOT_FOUND', message);
export const conflict = (message: string, extras: DomainErrorExtras = {}): HttpResult => errorResponse('CONFLICT', message, extras);
export const payloadTooLarge = (message: string): HttpResult => errorResponse('PAYLOAD_TOO_LARGE', message);
export const unsupportedMediaType = (message: string): HttpResult => errorResponse('UNSUPPORTED_MEDIA_TYPE', message);
export const unprocessable = (message: string): HttpResult => errorResponse('UNPROCESSABLE', message);
export const serviceUnavailable = (message = 'This is temporarily unavailable. Try again shortly.'): HttpResult =>
  errorResponse('SERVICE_UNAVAILABLE', message);
export const serverError = (): HttpResult => errorResponse('INTERNAL', 'Something went wrong on our side. Try again.');
