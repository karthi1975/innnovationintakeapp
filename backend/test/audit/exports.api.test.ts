import { beforeEach, describe, expect, it } from 'vitest';
import { EXPORT_HISTORY_ACTION } from '@intake/shared/api/audit';
import { makeWorld, submitRequest, type World } from '../workspace/world.ts';

let w: World;
let id: string;
beforeEach(async () => {
  w = await makeWorld();
  id = (await submitRequest(w, 'sam')).id;
});
const post = (who: string | undefined, body: unknown) => w.call('audit.exports', who as string, { body });
const staffLines = async () => (await w.rt.deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === EXPORT_HISTORY_ACTION);

describe('POST /api/audit/exports', () => {
  it('records who, which request, scope and format, and never content', async () => {
    const r = await post('sam', { scope: 'request', format: 'pdf', submissionId: id });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ auditId: expect.any(String), at: expect.any(String) });
    const [line] = await staffLines();
    expect(line).toMatchObject({ submissionId: id, visibility: 'staff', actor: { oid: 'oid-sam', name: 'Sam Ortiz' }, detail: { scope: 'request', format: 'pdf' } });
    expect(Object.keys(line!.detail!).sort()).toEqual(['format', 'scope']);
  });

  it('a BA, an admin and the owner may record; a document scope is recorded as such', async () => {
    for (const who of ['bea', 'ada', 'sam']) expect((await post(who, { scope: 'document', format: 'pdf', submissionId: id })).status, who).toBe(201);
    expect((await staffLines()).map((e) => e.detail)).toEqual([{ scope: 'document', format: 'pdf' }, { scope: 'document', format: 'pdf' }, { scope: 'document', format: 'pdf' }]);
  });

  it('401 without a sign-in; 403 for someone who cannot read the request, and nothing is recorded', async () => {
    expect((await post(undefined, { scope: 'request', format: 'pdf', submissionId: id })).status).toBe(401);
    for (const who of ['jamie', 'lena']) expect((await post(who, { scope: 'request', format: 'pdf', submissionId: id })).status, who).toBe(403);
    expect(await staffLines()).toEqual([]);
  });

  it('404 for a request that does not exist; 400 for a bad scope, format or missing id', async () => {
    expect((await post('bea', { scope: 'request', format: 'pdf', submissionId: 'NOPE' })).status).toBe(404);
    for (const body of [{ scope: 'queue', format: 'pdf', submissionId: id }, { scope: 'request', format: 'doc', submissionId: id }, { scope: 'request', format: 'pdf' }]) {
      expect((await post('bea', body)).status).toBe(400);
    }
  });
});
