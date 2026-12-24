// `toHandler(route, deps)`: the only request pipeline (ARCH "Handler pipeline").
//   1 authenticate (null => 401)   2 role gate from the manifest (=> 403)   3 shared `can()` for
//   actions that need no loaded record (=> 403 / 409)   4 Zod envelope (=> 400)   5 one use-case
//   6 DomainError / ConflictError mapped to a response   7 anything else => metadata-only log + 500.
import type { ZodType } from 'zod';
import { ConflictError } from '@intake/shared/ports/errors';
import { safeId, type MetadataEvent } from '@intake/shared/ports/logger';
import { can } from '@intake/shared/policy/index';
import type { FieldErrors } from '@intake/shared/api/common';
import { InvalidCursorError } from '../adapters/table/ItemTable.ts';
import { DomainError } from './domainError.ts';
import { badRequest, conflict, errorResponse, forbidden, serverError, unauthorized } from './responses.ts';
import { findManifestEntry, type ManifestEntry } from './routes.manifest.ts';
import type { HandlerDeps, HttpEvent, HttpResult, Route } from './types.ts';

const CONFLICT_ENTITIES = ['submission', 'definition', 'attachment', 'aiJob', 'catalog', 'sponsor', 'setting'] as const;
type ConflictEntity = (typeof CONFLICT_ENTITIES)[number];

function lowerCase(headers: HttpEvent['headers']): Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
}

function toFieldErrors(issues: readonly { path: PropertyKey[]; message: string }[]): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : '_';
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

type Parsed = { ok: true; value: unknown } | { ok: false; result: HttpResult };

function parseWith(schema: ZodType | undefined, value: unknown, what: string): Parsed {
  if (!schema) return { ok: true, value: undefined };
  const r = schema.safeParse(value);
  if (r.success) return { ok: true, value: r.data };
  return { ok: false, result: badRequest(`Check the ${what} and try again.`, toFieldErrors(r.error.issues)) };
}

function parseBody(schema: ZodType | undefined, raw: string | null | undefined): Parsed {
  if (!schema) return { ok: true, value: undefined };
  let value: unknown;
  if (raw !== undefined && raw !== null && raw !== '') {
    try {
      value = JSON.parse(raw);
    } catch {
      return { ok: false, result: badRequest('The request body is not valid JSON.') };
    }
  }
  return parseWith(schema, value, 'details you sent');
}

function logRequest(deps: HandlerDeps, entry: ManifestEntry, status: number, started: number): void {
  const latencyMs = Math.max(0, Date.parse(deps.clock.now()) - started);
  deps.logger.info({ kind: 'request', route: safeId(entry.id), status, latencyMs });
}

export function toHandler(
  route: Route,
  deps: HandlerDeps,
  entry: ManifestEntry = findManifestEntry(route.id),
): (event: HttpEvent) => Promise<HttpResult> {
  if (entry.id !== route.id) throw new Error(`manifest entry "${entry.id}" does not match route "${route.id}"`);
  const routeId = safeId(entry.id);

  const finish = (result: HttpResult, started: number): HttpResult => {
    logRequest(deps, entry, result.statusCode, started);
    return result;
  };

  return async (event) => {
    const started = Date.parse(deps.clock.now());
    try {
      const actor = await deps.authenticator.authenticate({ headers: lowerCase(event.headers) });
      if (!actor) return finish(unauthorized(), started);
      // The system actor (`system:ai`) is never a caller: nobody may pose as it, whatever roles the token carries (ADR-RA3).
      if (actor.oid.startsWith('system:')) return finish(unauthorized(), started);

      if (entry.auth !== 'any' && !entry.auth.some((r) => actor.roles.includes(r))) return finish(forbidden(), started);

      if (entry.authorize === 'pipeline') {
        const decision = can(entry.action, actor);
        if (!decision.allowed) {
          const code = decision.code;
          const message = decision.reasons[0] ?? "You don't have access to do this.";
          return finish(errorResponse(code, message, code === 'FORBIDDEN' || code === 'UNAUTHENTICATED' ? {} : { blockedBy: decision.reasons }), started);
        }
      }

      const params = parseWith(route.schema?.params, event.pathParameters ?? {}, 'address');
      if (!params.ok) return finish(params.result, started);
      const query = parseWith(route.schema?.query, event.queryStringParameters ?? {}, 'filters');
      if (!query.ok) return finish(query.result, started);
      const body = parseBody(route.schema?.body, event.body);
      if (!body.ok) return finish(body.result, started);

      return finish(await route.run({ actor, deps, input: { params: params.value, query: query.value, body: body.value } }), started);
    } catch (error) {
      return finish(mapError(error, deps, routeId), started);
    }
  };
}

function mapError(error: unknown, deps: HandlerDeps, routeId: ReturnType<typeof safeId>): HttpResult {
  if (error instanceof DomainError) {
    if (error.code === 'CONFLICT') deps.logger.warn(conflictEvent(routeId, error.extras.entity));
    return errorResponse(error.code, error.message, error.extras);
  }
  if (error instanceof InvalidCursorError) return errorResponse('VALIDATION', 'That page link is not valid. Go back to the first page and try again.');
  if (error instanceof ConflictError) {
    deps.logger.warn(conflictEvent(routeId, undefined));
    return conflict('This was changed by someone else. Reload and try again.', error.currentVersion === undefined ? {} : { currentVersion: error.currentVersion });
  }
  // Never log the message: it may carry item content. Only the error class name, sanitised.
  const raw = error instanceof Error ? error.name : 'Error';
  let errName;
  try {
    errName = safeId(raw);
  } catch {
    errName = safeId('Error');
  }
  const event: MetadataEvent = { kind: 'error', route: routeId, code: 'INTERNAL', errName };
  try {
    deps.logger.error(event);
  } catch {
    /* logging never throws */
  }
  return serverError();
}

function conflictEvent(route: ReturnType<typeof safeId>, entity: string | undefined): MetadataEvent {
  const known = (CONFLICT_ENTITIES as readonly string[]).includes(entity ?? '') ? (entity as ConflictEntity) : 'submission';
  return { kind: 'conflict', route, entity: known };
}
