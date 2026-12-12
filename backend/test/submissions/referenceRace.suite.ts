// Reference numbers under concurrent submits (QA re-run 2, M2): a submit that loses a race must not burn a number, so the
// numbers stored are consecutive with none missing. One suite, run on the in-memory table and on DynamoDB Local.
import { expect, it } from 'vitest';
import type { apiFor } from '../helpers/api.ts';
import { ROUND1_COMPLETE } from '../helpers/api.ts';

type Call = ReturnType<typeof apiFor>;

export function referenceRaceTests(getCall: () => Call, getFindId: () => (reference: string) => Promise<string | null>): void {
  const WHO = ['sam', 'jamie'];
  const draftFilled = async (call: Call, who: string): Promise<{ who: string; id: string; version: number }> => {
    const d = await call('submissions.create', who, { body: { typeId: 'innovation' } });
    const id = d.body.view.id as string;
    const s = await call('submissions.saveAnswers', who, { params: { id }, body: { viewId: 'round1', answers: ROUND1_COMPLETE, expectedVersion: 1 } });
    expect(s.status).toBe(200);
    return { who, id, version: s.body.version };
  };
  const submit = (call: Call, d: { who: string; id: string; version: number }) => call('submissions.transition', d.who, { params: { id: d.id }, body: { transitionId: 'submit', expectedVersion: d.version } });
  const seq = (reference: string): number => Number(reference.slice(-4));

  it('N parallel submits of one draft take exactly one number, and the next request gets the number after it', async () => {
    const call = getCall();
    const one = await draftFilled(call, 'sam');
    const rs = await Promise.all(Array.from({ length: 6 }, () => submit(call, one)));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409, 409]);
    const first = seq(rs.find((r) => r.status === 200)!.body.reference);
    const next = await submit(call, await draftFilled(call, 'jamie'));
    expect(seq(next.body.reference)).toBe(first + 1);
  });

  it('parallel submits of several drafts, each submitted several times at once, give consecutive numbers with none missing', async () => {
    const call = getCall();
    const base = seq((await submit(call, await draftFilled(call, 'sam'))).body.reference);
    const drafts = await Promise.all(Array.from({ length: 5 }, (_, i) => draftFilled(call, WHO[i % 2]!)));
    const rs = await Promise.all(drafts.flatMap((d) => [submit(call, d), submit(call, d), submit(call, d)]));
    const won = rs.filter((r) => r.status === 200);
    expect(won).toHaveLength(5);
    expect(rs.filter((r) => r.status !== 200 && r.status !== 409)).toEqual([]);
    expect(won.map((r) => seq(r.body.reference)).sort((a, b) => a - b)).toEqual([base + 1, base + 2, base + 3, base + 4, base + 5]);
    const after = await submit(call, await draftFilled(call, 'sam'));
    expect(seq(after.body.reference)).toBe(base + 6);
    for (const r of won) expect(await getFindId()(r.body.reference)).not.toBeNull();
  });
}
