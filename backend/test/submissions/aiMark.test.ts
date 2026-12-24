// R15: the "Suggested by AI, edited" mark is kept even when the saved value is the suggestion's own words, so it survives a reload.
import { describe, expect, it } from 'vitest';
import { buildTestDeps } from '../helpers/deps.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { saveAnswers } from '../../src/usecases/submissions/index.ts';
import { frontDoorExample } from '../../src/local/seed/frontDoor/examples.ts';

const sam = (() => {
  const p = PERSONAS.find((x) => x.id === 'sam-ortiz')!;
  return { ...p.auth, roles: [...p.auth.roles] };
})();
const Q = 'strat.problem';
const mark = (decision: 'accepted' | 'edited') => ({ suggestionId: 's1', jobId: 'j1', task: 'prefill' as const, decision });

const metaOf = (ws: { extra: Record<string, unknown> }) => (ws.extra['answerMeta'] ?? {}) as Record<string, { source?: string; aiDecision?: string }>;

async function ready() {
  const rt = await buildTestDeps({ bootstrap: false });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  const title = frontDoorExample('E1').title;
  const page = await rt.deps.submissionReader.listByUser(sam.oid, { limit: 100 });
  const id = page.items.find((i) => i.title === title)!.id;
  return { rt, id };
}

describe('an AI mark on an answer whose value did not change', () => {
  it('records "edited" when the person keeps the suggestion\'s words, and the mark is there after a reload', async () => {
    const { rt, id } = await ready();
    let ws = (await rt.deps.submissionReader.load(id))!;
    const words = 'The suggestion words, kept as they are.';
    await saveAnswers(rt.deps, sam, id, { viewId: 'round1', answers: { [Q]: words }, expectedVersion: ws.version });
    ws = (await rt.deps.submissionReader.load(id))!;
    expect(metaOf(ws)[Q]?.source).toBeUndefined();
    const saved = await saveAnswers(rt.deps, sam, id, { viewId: 'round1', answers: { [Q]: words }, expectedVersion: ws.version, ai: mark('edited') });
    expect(saved.version).toBe(ws.version + 1);
    ws = (await rt.deps.submissionReader.load(id))!;
    expect(metaOf(ws)[Q]).toMatchObject({ source: 'ai', aiDecision: 'edited' });
  });

  it('saving the same value with the mark it already has changes nothing', async () => {
    const { rt, id } = await ready();
    let ws = (await rt.deps.submissionReader.load(id))!;
    await saveAnswers(rt.deps, sam, id, { viewId: 'round1', answers: { [Q]: 'Some words' }, expectedVersion: ws.version, ai: mark('edited') });
    ws = (await rt.deps.submissionReader.load(id))!;
    const again = await saveAnswers(rt.deps, sam, id, { viewId: 'round1', answers: { [Q]: 'Some words' }, expectedVersion: ws.version, ai: mark('edited') });
    expect(again.version).toBe(ws.version);
  });
});
