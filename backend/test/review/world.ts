// A world for the review tests: the workspace world plus a reviewer for each routed domain, on any table (the in-memory
// one, or DynamoDB Local), and helpers that put a request into domain review through the real routes.
import type { AuthContext } from '@intake/shared/ports/models';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { apiFor, type ApiResult } from '../helpers/api.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { PEOPLE_WS, readyForDomains, SpyTable, transition, versionOf, ok, type World } from '../workspace/world.ts';

const person = (id: string, name: string, roles: string[]): AuthContext => ({ oid: `oid-${id}`, email: `${id}@example.test`, name, roles });

export const PEOPLE_RV: Record<string, AuthContext> = {
  ...PEOPLE_WS,
  rae: person('rae', 'Rae Kim', ['domain:ai']),
  lee: person('lee', 'Lee Ortiz', ['domain:projectManagement']),
  cal: person('cal', 'Cal Reyes', ['domain:compliance']),
};

/** Who signs for which domain. `mo` also holds Security, as a second Security reviewer. */
export const REVIEWER_OF: Record<string, string> = { security: 'dana', ai: 'rae', projectManagement: 'lee', compliance: 'cal', legal: 'lena' };

export async function makeReviewWorld(table?: ItemTable): Promise<World> {
  const spy = new SpyTable(table ?? new MemoryItemTable());
  const rt = await buildTestDeps({ people: PEOPLE_RV, table: spy });
  const def = (await rt.deps.definitions.getPublished('innovation'))!;
  return { rt, spy, call: apiFor(rt.deps), def };
}

/** A request in domain review, routed to Security and AI (and Project Management when its rule says so). */
export async function inReview(w: World, facts: Record<string, string | number | boolean> = {}): Promise<string> {
  const id = await readyForDomains(w, { facts: { 'fact.existingServiceScope': false, 'fact.usesAI': true, 'fact.estimatedHours': 10, ...facts } });
  ok(await transition(w, id, 'bea', 'sendToDomains'));
  return id;
}

export const reviewsOf = async (w: World, id: string) => (await w.rt.deps.submissionReader.load(id))!.domainReviews;
export const reviewVersion = async (w: World, id: string, domain: string): Promise<number> => ((await reviewsOf(w, id)).find((r) => r.domain === domain)!.version ?? 0);

export async function signOff(w: World, id: string, domain: string, who = REVIEWER_OF[domain]!, comment: string | null = `${domain} is fine.`): Promise<ApiResult> {
  return w.call('review.signOff', who, { params: { id, domain }, body: { ...(comment !== null ? { comment } : {}), expectedVersion: await reviewVersion(w, id, domain) } });
}

export async function signAll(w: World, id: string): Promise<string[]> {
  const domains = (await reviewsOf(w, id)).map((r) => r.domain);
  for (const d of domains) ok(await signOff(w, id, d));
  return domains;
}

/** To governance with the given body (DEC by default; `null` sends none). */
export async function toGovernance(w: World, id: string, who = 'bea', governanceBodyId: string | null = 'dec'): Promise<ApiResult> {
  return w.call('submissions.transition', who, { params: { id }, body: { transitionId: 'toGovernance', expectedVersion: await versionOf(w, id), ...(governanceBodyId !== null ? { governanceBodyId } : {}) } });
}

export async function saveDecision(w: World, id: string, answers: Record<string, string | null>, who = 'bea'): Promise<ApiResult> {
  return w.call('submissions.saveAnswers', who, { params: { id }, body: { viewId: 'governanceDecision', answers, expectedVersion: await versionOf(w, id) } });
}
