export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// `/api/local/controls`: GET (read), PUT (set one switch), DELETE (turn all off). Needs a persona.
import type { Authenticator } from '@intake/shared/ports/index';
import type { LocalStatusDto } from '@intake/shared/api/localControls';
import { z } from 'zod';
import { errorResponse } from '../../http/responses.ts';
import type { HandlerDeps, HttpResult } from '../../http/types.ts';
import type { SeedProfile } from '../config.ts';
import { PERSONAS } from '../personas.ts';
import { resolvePaths } from '../seed/paths/catalog.ts';
import { resolveFrontDoorPaths } from '../seed/paths/frontDoorCatalog.ts';
import { CONTROL_IDS, isControlId, isControlValue, type LocalControls } from './state.ts';

export const CONTROLS_PATH = '/api/local/controls';

const setBody = z.object({ switch: z.string(), value: z.string() }).strict();

const json = (body: unknown): HttpResult => ({
  statusCode: 200,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  body: JSON.stringify(body),
});

/** Returns null when the path is not the controls path (the caller carries on). */
export async function handleControlsRequest(
  controls: LocalControls,
  authenticator: Authenticator,
  method: string,
  pathname: string,
  headers: Record<string, string | undefined>,
  readBody: () => Promise<string | 'too-large'>,
): Promise<HttpResult | null> {
  if (pathname !== CONTROLS_PATH) return null;
  if (method !== 'GET' && method !== 'PUT' && method !== 'DELETE') return errorResponse('NOT_FOUND', 'That method is not available here.');
  if (!(await authenticator.authenticate({ headers }))) return errorResponse('UNAUTHENTICATED', 'Choose a person to act as first.');
  if (method === 'DELETE') controls.reset();
  if (method === 'PUT') {
    const raw = await readBody();
    let parsed: unknown;
    try {
      parsed = raw === 'too-large' ? undefined : JSON.parse(raw);
    } catch {
      parsed = undefined;
    }
    const body = setBody.safeParse(parsed);
    if (!body.success) return errorResponse('VALIDATION', 'Send {"switch": "...", "value": "..."}.');
    if (!isControlId(body.data.switch)) return errorResponse('VALIDATION', `Unknown switch. Use one of: ${CONTROL_IDS.join(', ')}.`);
    const id = body.data.switch;
    if (!isControlValue(id, body.data.value)) return errorResponse('VALIDATION', `"${body.data.value}" is not a value of "${id}".`);
    controls.set(id, body.data.value);
  }
  return json(controls.snapshot());
}

export const STATUS_PATH = '/api/local/status';

/**
 * `GET /api/local/status`: whether the AI key was found (a yes or no, never the key) and whether the sample set-up is on.
 * Needs a persona. Returns null when the path is not the status path. Local only: not in the route manifest.
 */
export async function handleStatusRequest(
  deps: Pick<HandlerDeps, 'authenticator' | 'definitions'>,
  aiKeyFound: boolean,
  method: string,
  pathname: string,
  headers: Record<string, string | undefined>,
): Promise<HttpResult | null> {
  if (pathname !== STATUS_PATH) return null;
  if (method !== 'GET') return errorResponse('NOT_FOUND', 'That method is not available here.');
  if (!(await deps.authenticator.authenticate({ headers }))) return errorResponse('UNAUTHENTICATED', 'Choose a person to act as first.');
  const published = await deps.definitions.getPublished('innovation');
  const sampleSetup = (published?.doorRequirements ?? []).some((r) => r.sampleSetup === true);
  const body: LocalStatusDto = { aiKeyFound, sampleSetup, ...(sampleSetup && published ? { sampleSetupVersion: published.version } : {}) };
  return json(body);
}

export const PATHS_PATH = '/api/local/paths';

/**
 * `GET /api/local/paths`: the path catalog with each sample request resolved to its id (ARCH-local-mock 2.4). Under `frontDoor` it is the short list F01 to F10; under `classic`, P01 to P68. Needs a persona.
 * Returns null when the path is not the paths path (the caller carries on). Local only: not in the route manifest.
 */
export async function handlePathsRequest(
  deps: Pick<HandlerDeps, 'authenticator' | 'submissionReader'>,
  profile: SeedProfile,
  method: string,
  pathname: string,
  headers: Record<string, string | undefined>,
): Promise<HttpResult | null> {
  if (pathname !== PATHS_PATH) return null;
  if (method !== 'GET') return errorResponse('NOT_FOUND', 'That method is not available here.');
  if (!(await deps.authenticator.authenticate({ headers }))) return errorResponse('UNAUTHENTICATED', 'Choose a person to act as first.');
  return json(profile === 'frontDoor' ? await resolveFrontDoorPaths(deps, PERSONAS) : await resolvePaths(deps, PERSONAS));
}
