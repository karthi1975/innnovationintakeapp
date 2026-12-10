// GET /api/submissions?scope=mine: the signed-in person's own requests, newest first.
import type { ListMineQuery, MySubmissionsResponse } from '@intake/shared/api/submissions';
import type { Definition } from '@intake/shared/definitions/types';
import type { AuthContext } from '@intake/shared/ports/models';
import { stageLabel } from './access.ts';
import type { SubmissionDeps } from './deps.ts';

export async function listMine(deps: SubmissionDeps, actor: AuthContext, query: ListMineQuery): Promise<MySubmissionsResponse> {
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
  const items = await Promise.all(
    page.items.map(async (s) => {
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
      };
    }),
  );
  return { items, total, ...(page.cursor ? { cursor: page.cursor } : {}) };
}
