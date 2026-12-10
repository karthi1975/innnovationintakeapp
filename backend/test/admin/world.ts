// A small world for the admin API tests: people, a way to build a minimal second request type through the HTTP routes only.
import type { Definition } from '@intake/shared/definitions/types';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { AuthContext } from '@intake/shared/ports/models';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { apiFor, PEOPLE, type ApiResult } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';

const person = (id: string, name: string, roles: string[]): AuthContext => ({ oid: `oid-${id}`, email: `${id}@example.test`, name, roles });

export const PEOPLE_ADMIN: Record<string, AuthContext> = {
  ...PEOPLE,
  ada2: person('ada2', 'Ari Admin', ['admin']),
  mo: person('mo', 'Mo Tanaka', ['domain:security', 'domain:compliance']),
};

export interface AdminWorld {
  rt: TestRuntime;
  call: ReturnType<typeof apiFor>;
}

export async function makeAdminWorld(table?: ItemTable): Promise<AdminWorld> {
  const rt = await buildTestDeps({ people: PEOPLE_ADMIN, table: table ?? new MemoryItemTable() });
  return { rt, call: apiFor(rt.deps) };
}

export const ok = <T extends ApiResult>(r: T, status = 200): T => {
  if (r.status !== status) throw new Error(`expected ${status}, got ${r.status}: ${JSON.stringify(r.body)}`);
  return r;
};

/** The edits that turn an empty definition into the smallest one that lints clean and can be submitted. */
export function minimalEdits(): DefinitionEdit[] {
  return [
    { op: 'add', collection: 'section', item: { id: 's1', title: 'About the request', order: 1 } },
    { op: 'add', collection: 'question', item: { id: 'q.title', sectionId: 's1', label: 'What is the request called?', type: 'shortText', groups: [1], required: true } },
    { op: 'add', collection: 'question', item: { id: 'q.urgent', sectionId: 's1', label: 'Is it urgent?', type: 'yesNo', groups: [1] } },
    {
      op: 'add',
      collection: 'view',
      item: { id: 'v1', title: 'Your request', questionIds: ['q.title', 'q.urgent'], layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } },
    },
    { op: 'add', collection: 'stage', item: { id: 'draft', label: 'Draft', kind: 'draft', owner: 'submitter', whatHappensNext: 'Submit it when ready.', editable: [{ viewId: 'v1', roles: ['submitter'] }], queue: false } },
    { op: 'add', collection: 'stage', item: { id: 'received', label: 'Received', kind: 'terminal', owner: 'ba', whatHappensNext: 'A analyst will contact you.', editable: [], queue: true } },
    {
      op: 'add',
      collection: 'transition',
      item: { id: 'submit', label: 'Submit', from: ['draft'], to: 'received', roles: ['submitter'], requires: [{ viewComplete: 'v1' }], reason: 'none', reasonVisibleToSubmitter: true, undoable: false, effects: ['assignReference'] },
    },
    { op: 'setInitialStage', stageId: 'draft' },
  ];
}

/** Creates a type and applies `minimalEdits` as `who`, tracking the revision. Returns the final revision. */
export async function buildMinimalType(w: AdminWorld, typeId: string, prefix: string, who = 'ada'): Promise<number> {
  ok(await w.call('admin.types.create', who, { body: { id: typeId, label: 'Facilities', description: 'Requests to Facilities.', referencePrefix: prefix } }), 201);
  let revision = 0;
  for (const edit of minimalEdits()) {
    const r = ok(await w.call('admin.draft.edit', who, { params: { typeId }, body: { baseRevision: revision, edit } }));
    revision = r.body.draft.revision;
  }
  return revision;
}

export type { Definition };
