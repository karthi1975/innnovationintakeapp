// GET /api/submissions?scope=mine: the signed-in person's own requests, newest first.
//
// The index gives the row. What a row says beyond that (counts, the decision, the governance body) comes from the submitter projection
// of the request, so a row never holds more than the request page. Reads per row, by stage: a draft and a request that ended without a
// decision cost none; an open one is loaded, with its domain work once reviews have started; governance and decided also read the history.
import type { ListMineQuery, MySubmissionsResponse, SubmissionListItem } from '@intake/shared/api/submissions';
import type { Definition } from '@intake/shared/definitions/types';
import { projectForSubmitter } from '@intake/shared/policy/index';
import { isDecidedStage, isGovernanceStage, requesterListFields, waitsOnOwner, type RequesterListFields } from '@intake/shared/policy/requesterFields';
import type { AuthContext, SubmissionSummary } from '@intake/shared/ports/models';
import { stageLabel } from './access.ts';
import { loadAllHistory, loadDoorScopeFor, type DoorAwareDeps } from './response.ts';
import { toWorkflowSubmission } from './workflowSubmission.ts';

/** The most requests read at the same time. */
const READ_AT_ONCE = 20;
/** The most requests sent in `needsYou`. */
const NEEDS_YOU_MAX = 50;
/** How far the search for `needsYou` goes: 2,000 requests, by index rows only. Stopping there is said (`needsYouMore`). */
const WALK_PAGE = 200;
const WALK_MAX_PAGES = 10;

async function extraFields(deps: DoorAwareDeps, actor: AuthContext, def: Definition, s: SubmissionSummary): Promise<RequesterListFields> {
  const open = def.workflow.stages.find((x) => x.id === s.stage)?.kind === 'active';
  const decided = isDecidedStage(def, s.stage);
  if (!open && !decided) return {};
  const agg = await deps.submissionReader.load(s.id);
  // The index can be a moment behind the request: a row never mixes one stage's name with another stage's facts.
  if (agg === null || agg.stage !== s.stage || agg.definitionVersion !== s.definitionVersion) return {};
  // Flags are not read: an open one is never the requester's to know, and no field here depends on one.
  const ws = toWorkflowSubmission(agg, []);
  const [doors, history] = await Promise.all([
    open && ws.domainReviews.length > 0 ? loadDoorScopeFor(deps, { agg, ws, def, flags: [] }) : undefined,
    decided || isGovernanceStage(def, s.stage) ? loadAllHistory(deps, s.id, false) : [],
  ]);
  const projected = projectForSubmitter(def, actor, { submission: ws, history, attachments: [], doors: doors?.input, doorOptions: doors?.options });
  return projected.ok ? requesterListFields(def, projected.view) : {};
}

export async function listMine(deps: DoorAwareDeps, actor: AuthContext, query: ListMineQuery): Promise<MySubmissionsResponse> {
  const [page, total] = await Promise.all([
    deps.submissionReader.listByUser(actor.oid, {
      ...(query.cursor ? { cursor: query.cursor } : {}),
      ...(query.limit !== undefined ? { limit: query.limit } : {}),
    }),
    deps.submissionReader.countByUser(actor.oid),
  ]);
  const defs = new Map<string, Promise<Definition | null>>();
  const defFor = (typeId: string, version: number): Promise<Definition | null> => {
    const key = `${typeId}@${version}`;
    if (!defs.has(key)) defs.set(key, deps.definitions.getPublished(typeId, version));
    return defs.get(key) as Promise<Definition | null>;
  };
  /** Beyond the first page, newest first: what waits on the caller. The index is by the last change, so an old question is found only by reading on. */
  const waiting = async (): Promise<{ found: SubmissionSummary[]; more: boolean }> => {
    const found: SubmissionSummary[] = [];
    let cursor = query.cursor === undefined && total > page.items.length ? page.cursor : undefined;
    const seen = new Set(page.items.map((s) => s.id));
    for (let i = 0; cursor !== undefined && i < WALK_MAX_PAGES; i += 1) {
      const next = await deps.submissionReader.listByUser(actor.oid, { cursor, limit: WALK_PAGE });
      for (const s of next.items) {
        const def = await defFor(s.typeId, s.definitionVersion);
        if (seen.has(s.id) || !waitsOnOwner(def?.workflow.stages.find((x) => x.id === s.stage))) continue;
        if (found.length === NEEDS_YOU_MAX) return { found, more: true };
        seen.add(s.id);
        found.push(s);
      }
      cursor = next.cursor;
    }
    return { found, more: cursor !== undefined };
  };
  const rowOf = async (s: SubmissionSummary): Promise<SubmissionListItem> => {
    const def = await defFor(s.typeId, s.definitionVersion);
    return {
      id: s.id,
      typeId: s.typeId,
      ...(s.reference !== undefined ? { reference: s.reference } : {}),
      title: s.title,
      stage: { id: s.stage, label: def ? stageLabel(def, s.stage) : s.stage },
      ...(s.assigneeName !== undefined ? { assigneeName: s.assigneeName } : {}),
      stageEnteredAt: s.stageEnteredAt,
      updatedAt: s.updatedAt,
      definitionVersion: s.definitionVersion,
      ...(def ? await extraFields(deps, actor, def, s) : {}),
    };
  };
  const { found, more } = await waiting();
  const rows: SubmissionListItem[] = [];
  const all = [...page.items, ...found];
  for (let i = 0; i < all.length; i += READ_AT_ONCE) rows.push(...(await Promise.all(all.slice(i, i + READ_AT_ONCE).map(rowOf))));
  const needsYou = rows.slice(page.items.length);
  return {
    items: rows.slice(0, page.items.length),
    total,
    ...(page.cursor ? { cursor: page.cursor } : {}),
    ...(needsYou.length > 0 ? { needsYou } : {}),
    ...(more ? { needsYouMore: true as const } : {}),
  };
}
