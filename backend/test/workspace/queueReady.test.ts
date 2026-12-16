// The coordinator work queue says "Ready for governance" when every routed IT domain has signed off (UX-5, A9).
// Real use-cases over the in-memory table with the front-door seed (E2: nobody signed; E4: all three signed). Made-up data only.
import { describe, expect, it } from 'vitest';
import { buildTestDeps } from '../helpers/deps.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { frontDoorExample } from '../../src/local/seed/frontDoor/examples.ts';
import { listQueue } from '../../src/usecases/workspace/index.ts';
import { raiseMisrouteFlag } from '../../src/usecases/workspace/misroute.ts';

const person = (id: string) => {
  const p = PERSONAS.find((x) => x.id === id)!;
  return { ...p.auth, roles: [...p.auth.roles] };
};
const bea = person('bea-lin');
const READY = 'Every IT domain has signed off. Ready for governance.';

async function rows() {
  const rt = await buildTestDeps({ bootstrap: false });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  const items = (await listQueue(rt.deps, bea, 'itRequest', 'domainReview', {})).items;
  const by = (key: 'E2' | 'E3' | 'E4') => items.find((i) => i.title === frontDoorExample(key).title);
  return { rt, items, by };
}

describe('queue row for a request with the IT domains', () => {
  it('says Ready for governance when every routed domain has signed off (E4)', async () => {
    const { by } = await rows();
    expect(by('E4')?.attentionReason).toBe(READY);
  });

  it('still says Waiting for the domain reviewers when nobody (E2) or only some (E3) have signed', async () => {
    const { by } = await rows();
    expect(by('E2')?.attentionReason).toBe('Waiting for the domain reviewers');
    expect(by('E3')?.attentionReason).toBe('Waiting for the domain reviewers');
  });

  it('does not say Ready while a misroute flag is open', async () => {
    const { rt, by } = await rows();
    const e4 = by('E4')!;
    const flags = await rt.deps.submissionReader.listMisrouteFlags(e4.id);
    expect(flags.filter((f) => f.status === 'open')).toHaveLength(0);
    // Raise a flag through the stored item, as a reviewer's flag would be stored.
    const reviewer = person('reviewer-data');
    await raiseMisrouteFlag(rt.deps, reviewer, e4.id, 'data', { reason: 'This belongs with another group.' });
    const after = (await listQueue(rt.deps, bea, 'itRequest', 'domainReview', {})).items.find((i) => i.id === e4.id);
    expect(after?.attentionReason).not.toBe(READY);
  });
});
