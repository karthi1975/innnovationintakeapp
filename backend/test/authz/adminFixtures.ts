// Request pieces the route sweep needs for the admin (definition editor) routes. Routes run in manifest order against
// one store, so the fixtures follow the draft's revision the way an editor would (only the admin's call changes it).
import type { Fixtures } from './routeSweep.ts';

const json = (o: unknown): string => JSON.stringify(o);

export interface AdminSweepWorld {
  revision: number;
}

const t = { typeId: 'innovation' };
export const adminFixtures: Fixtures<AdminSweepWorld> = {
  'admin.types.create': () => ({ body: json({ id: 'sweep-type', label: 'Sweep', description: 'd', referencePrefix: 'SWP' }) }),
  'admin.types.update': () => ({ pathParameters: { typeId: 'legal' }, body: json({ expectedVersion: 2, label: 'Legal request' }) }),
  'admin.draft.get': () => ({ pathParameters: t }),
  'admin.draft.open': () => ({ pathParameters: t }),
  'admin.draft.edit': (p, w) => {
    const base = w.revision;
    if (p === 'admin') w.revision += 1;
    return { pathParameters: t, body: json({ baseRevision: base, edit: { op: 'update', collection: 'question', id: 'basics.title', set: { help: 'Why we ask: sweep.' } } }) };
  },
  'admin.draft.lint': () => ({ pathParameters: t }),
  'admin.draft.diff': () => ({ pathParameters: t }),
  'admin.draft.explain': () => ({ pathParameters: t, body: json({ condition: { isTrue: { answer: 'basics.usesAI' } }, answers: { 'basics.usesAI': true } }) }),
  'admin.draft.routingTrial': () => ({ pathParameters: t }),
  'admin.draft.publish': (p, w) => {
    const base = w.revision;
    if (p === 'admin') w.revision += 1;
    return { pathParameters: t, body: json({ baseRevision: base, notes: 'sweep', acknowledgeWarnings: true }) };
  },
  'admin.draft.discard': () => ({ pathParameters: t }),
  'admin.draft.importLibrary': (p, w) => {
    if (p === 'admin') w.revision += 1;
    return { pathParameters: t, body: json({ itemId: 'door-shared', target: { kind: 'door' } }) };
  },
  'admin.versions.list': () => ({ pathParameters: t }),
  'admin.versions.get': () => ({ pathParameters: { ...t, version: '1' } }),
};

