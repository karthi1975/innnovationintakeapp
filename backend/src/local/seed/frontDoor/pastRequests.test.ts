// IR-A9: the seven made-up past requests (ARCH-ai-assistance 2.3). Fakes only: no network, no embedding or AI endpoint.
import { describe, expect, it } from 'vitest';
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import { computeRouting } from '@intake/shared/engine/routing/index';
import { sharedPhrases } from '@intake/shared/engine/text/index';
import type { RequestIndexEntry } from '@intake/shared/ports/index';
import { TableRetrievalIndex } from '../../../adapters/table/repositories/TableRetrievalIndex.ts';
import { rebuildIndex, requestCorpusKey, requestsCorpusOf } from '../../../usecases/retrieval/index.ts';
import { FakeEmbeddingClient } from '../../../../test/fakes/llm/FakeEmbeddingClient.ts';
import { buildTestDeps } from '../../../../test/helpers/deps.ts';
import { PAST_REQUESTER, PERSONAS, personaListing } from '../../personas.ts';
import { similarRequests } from '../../../usecases/retrieval/index.ts';
import { outcomeOf } from '../../../usecases/retrieval/similarRequests.ts';
import { runSeed } from '../index.ts';
import { FRONT_DOOR_EXAMPLES, type ExampleKey } from './examples.ts';
import { PAST_REQUESTS, pastClockStart, pastRequest, type PastKey } from './pastRequests.ts';

const seeded = async (opts: { embed?: boolean } = {}) => {
  const rt = await buildTestDeps({ bootstrap: false });
  const index = new TableRetrievalIndex<RequestIndexEntry>(rt.table);
  const embeddings = new FakeEmbeddingClient();
  rt.deps.retrieval = { index, embeddings, embed: opts.embed ?? false };
  const report = await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  await rt.queue.idle();
  return { rt, deps: rt.deps, index, embeddings, report };
};

/** What the index holds after the seed: every sent example (E1 is a draft and has no reference) and every past request, withdrawn ones included. */
const INDEXED_COUNT = FRONT_DOOR_EXAMPLES.filter((e) => e.reference !== null).length + PAST_REQUESTS.length;

const corpusDef = IT_REQUEST_DEFINITION;
const corpus = requestsCorpusOf(corpusDef)!;

async function ownedBy(deps: Awaited<ReturnType<typeof seeded>>['deps'], oid: string) {
  const page = await deps.submissionReader.listByUser(oid, { limit: 100 });
  return Promise.all(page.items.map(async (i) => (await deps.submissionReader.load(i.id))!));
}

async function pastOf(deps: Awaited<ReturnType<typeof seeded>>['deps'], key: PastKey) {
  const spec = pastRequest(key);
  const ws = (await ownedBy(deps, PAST_REQUESTER.auth.oid)).find((w) => w.answers['basics.title'] === spec.title)!;
  return { spec, ws };
}

async function exampleOf(deps: Awaited<ReturnType<typeof seeded>>['deps'], key: ExampleKey) {
  const spec = FRONT_DOOR_EXAMPLES.find((e) => e.key === key)!;
  for (const p of PERSONAS) {
    const found = (await ownedBy(deps, p.auth.oid)).find((w) => w.answers['basics.title'] === spec.title);
    if (found) return found;
  }
  throw new Error(`no example ${key}`);
}

/** The requester's own words in the indexed questions, without the question labels every request shares. */
const textOf = (answers: Record<string, unknown>): string =>
  (corpus.questionIds ?? []).map((id) => answers[id]).filter((v): v is string => typeof v === 'string').join('\n');

describe('past requests of the front-door seed (IR-A9)', () => {
  it('adds seven past requests, owned by the past requester alone, each decided or withdrawn', async () => {
    const { deps, report } = await seeded();
    expect(report.pastRequests).toBe(7);
    const mine = await ownedBy(deps, PAST_REQUESTER.auth.oid);
    expect(mine).toHaveLength(7);
    expect(new Set(mine.map((w) => w.submitter.oid))).toEqual(new Set([PAST_REQUESTER.auth.oid]));
    for (const spec of PAST_REQUESTS) {
      const { ws } = await pastOf(deps, spec.key);
      expect(ws.typeId, spec.key).toBe('itRequest');
      expect(ws.stage, spec.key).toBe(spec.stage);
      expect(['decided', 'withdrawn']).toContain(ws.stage);
    }
    expect(PAST_REQUESTS.map((p) => p.key)).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7']);
  });

  it('keeps the examples as they were: references ITR-2026-0001 to 0008, states, and 13 people in the picker', async () => {
    const { deps } = await seeded();
    for (const spec of FRONT_DOOR_EXAMPLES) {
      const ws = await exampleOf(deps, spec.key);
      expect(ws.stage, spec.key).toBe(spec.stage);
      expect(ws.reference ?? null, spec.key).toBe(spec.reference);
    }
    // The past requests are numbered in the year before, so the next request sent still gets the next number after the examples.
    for (const spec of PAST_REQUESTS.filter((p) => p.stage === 'decided')) expect((await pastOf(deps, spec.key)).ws.reference, spec.key).toMatch(/^ITR-2025-000\d$/);
    expect(personaListing('frontDoor')).toHaveLength(13);
    expect(personaListing('frontDoor').some((p) => p.id === PAST_REQUESTER.id)).toBe(false);
    expect(PERSONAS.some((p) => p.id === PAST_REQUESTER.id)).toBe(false);
    expect(pastClockStart('2026-03-01T00:00:00.000Z').slice(0, 4)).toBe('2025');
  });

  it('routes each one to the domains stored on it, and the rules give the same domains', async () => {
    const { deps } = await seeded();
    for (const spec of PAST_REQUESTS) {
      const { ws } = await pastOf(deps, spec.key);
      const computed = computeRouting(corpusDef, { answers: ws.answers as never }).results.filter((r) => r.final === true).map((r) => r.domain).sort();
      expect(computed, `${spec.key} by the rules`).toEqual([...spec.routed].sort());
      expect(ws.domainReviews.map((r) => r.domain).sort(), `${spec.key} stored`).toEqual([...spec.routed].sort());
      expect(ws.domainReviews.every((r) => r.status === 'signedOff'), spec.key).toBe(true);
    }
  });

  it('P2 is signed by Security, Compliance, Architecture and Legal (medication handling is a safety question, D-81)', async () => {
    const { deps } = await seeded();
    const { ws } = await pastOf(deps, 'P2');
    const signed = ws.domainReviews.filter((r) => r.status === 'signedOff').map((r) => r.domain);
    expect(signed).toEqual(expect.arrayContaining(['security', 'compliance', 'architecture', 'legal']));
    expect(ws.domainReviews.find((r) => r.domain === 'security')?.comment).toBeTruthy();
  });

  it('routes P3 and P4 on patient and personal information (D-80): P3 adds Legal because the reference lab sees it, P4 does not', () => {
    expect(pastRequest('P3').routed).toEqual(['security', 'compliance', 'legal', 'architecture', 'data', 'applications', 'projectManagement']);
    expect(pastRequest('P4').routed).toEqual(['security', 'compliance', 'data', 'ai', 'projectManagement']);
    expect(pastRequest('P4').routed).not.toContain('legal');
  });

  it('P6 is withdrawn with nothing routed, P1 to P5 and P7 are decided', async () => {
    const { deps } = await seeded();
    expect((await pastOf(deps, 'P6')).ws.domainReviews).toEqual([]);
    expect(PAST_REQUESTS.filter((p) => p.stage === 'withdrawn').map((p) => p.key)).toEqual(['P6']);
    expect((await pastOf(deps, 'P2')).ws.answers['gov.decision']).toBe('approved');
    expect((await pastOf(deps, 'P1')).ws.answers['gov.decision']).toBe('approved');
  });

  it('P7 (paired with no example) was decided "Needs further investigation", and no past request has conditions text (D-90)', async () => {
    const { deps } = await seeded();
    expect(pastRequest('P7').decision).toBe('furtherInvestigation');
    expect((await pastOf(deps, 'P7')).ws.answers['gov.decision']).toBe('furtherInvestigation');
    expect((await pastOf(deps, 'P7')).ws.stage).toBe('decided');
    for (const spec of PAST_REQUESTS.filter((p) => p.stage === 'decided')) expect((await pastOf(deps, spec.key)).ws.answers['gov.conditions'], spec.key).toBeUndefined();
  });
});

describe('what the seed writes into the similar-request index (words only, no AI)', () => {
  it('holds one entry for each sent or withdrawn request, with terms and no vector, and calls no embedding endpoint', async () => {
    const { deps, index, embeddings, report } = await seeded();
    const entries = (await index.loadCorpus(requestCorpusKey('itRequest'))).entries;
    // E2 to E9 (E1 is a draft) and P1 to P7.
    expect(INDEXED_COUNT).toBe(15);
    expect(entries).toHaveLength(INDEXED_COUNT);
    expect(report.indexed).toBe(INDEXED_COUNT);
    for (const e of entries) {
      expect(Object.keys(e.terms).length, e.id).toBeGreaterThan(0);
      expect(e.vector, e.id).toBeUndefined();
    }
    expect(embeddings.requests).toHaveLength(0);
    const p2 = await pastOf(deps, 'P2');
    const entry = entries.find((e) => e.id === p2.ws.id)!;
    expect(entry.access.domains).toContain('security');
    expect(entry.access.domains).toContain('legal');
    expect(entry.stage).toBe('decided');
  });

  it('is repeatable: a second seed adds nothing and the index stays the same size', async () => {
    const { rt, index, deps } = await seeded();
    const before = (await index.loadCorpus(requestCorpusKey('itRequest'))).entries.length;
    const again = await runSeed(deps, undefined, { profile: 'frontDoor' });
    await rt.queue.idle();
    expect(again).toMatchObject({ freshStore: false, scenarios: [], pastRequests: 0 });
    expect((await index.loadCorpus(requestCorpusKey('itRequest'))).entries).toHaveLength(before);
    expect(await ownedBy(deps, PAST_REQUESTER.auth.oid)).toHaveLength(7);
  });

  it('writes nothing to the index when similar-request search is not wired', async () => {
    const rt = await buildTestDeps({ bootstrap: false });
    const report = await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
    expect(report.indexed).toBeUndefined();
    expect(report.pastRequests).toBe(7);
  });

  it('with embeddings on, a rebuild asks the fake for one vector per request (and only then)', async () => {
    const { rt, index, embeddings } = await seeded();
    rt.deps.retrieval = { index, embeddings, embed: true };
    const admin = PERSONAS.find((p) => p.id === 'ada-park')!.auth;
    const result = await rebuildIndex(rt.deps, admin, 'itRequest');
    expect(result).toMatchObject({ indexed: INDEXED_COUNT, wordsOnly: 0, removed: 0 });
    expect(embeddings.requests).toHaveLength(INDEXED_COUNT);
    expect((await index.loadCorpus(requestCorpusKey('itRequest'))).entries.every((e) => e.vector !== undefined)).toBe(true);
  });
});

describe('the demo of ARCH-ai-assistance 2.3: who shares words with whom', () => {
  it('E1 and P1 share the phrase "badge printers"', async () => {
    const { deps } = await seeded();
    const e1 = textOf((await exampleOf(deps, 'E1')).answers);
    const p1 = textOf((await pastOf(deps, 'P1')).ws.answers);
    expect(sharedPhrases(e1, p1).map((p) => p.text.toLowerCase())).toContain('badge printers');
  });

  it.each([['E2', 'P2'], ['E3', 'P3'], ['E5', 'P5'], ['E6', 'P6']] as const)('%s and %s share at least one phrase', async (e, p) => {
    const { deps } = await seeded();
    const a = textOf((await exampleOf(deps, e)).answers);
    const b = textOf((await pastOf(deps, p)).ws.answers);
    expect(sharedPhrases(a, b).length).toBeGreaterThan(0);
  });

  it('E4 and P4 share no phrase: they match by meaning only', async () => {
    const { deps } = await seeded();
    const a = textOf((await exampleOf(deps, 'E4')).answers);
    const b = textOf((await pastOf(deps, 'P4')).ws.answers);
    expect(sharedPhrases(a, b)).toEqual([]);
  });

  it('P7 shares no phrase with any example, and no phrase with any other past request', async () => {
    const { deps } = await seeded();
    const p7 = textOf((await pastOf(deps, 'P7')).ws.answers);
    for (const e of FRONT_DOOR_EXAMPLES) expect(sharedPhrases(p7, textOf((await exampleOf(deps, e.key)).answers)), e.key).toEqual([]);
    for (const p of PAST_REQUESTS.filter((x) => x.key !== 'P7')) expect(sharedPhrases(p7, textOf((await pastOf(deps, p.key)).ws.answers)), p.key).toEqual([]);
  });

  it('the indexed text never holds the sponsor or any door answer', async () => {
    const { deps } = await seeded();
    const { ws } = await pastOf(deps, 'P2');
    const text = textOf(ws.answers);
    expect(text).not.toContain('Marcus');
    expect(text).not.toContain('Sample answer from');
  });
});

describe('the Similar requests list for the coordinator, through the use-case (words only)', () => {
  const coordinator = PERSONAS.find((p) => p.id === 'bea-lin')!.auth;
  const listFor = async (key: ExampleKey) => {
    const { deps } = await seeded();
    const subject = await exampleOf(deps, key);
    const res = await similarRequests(deps, coordinator, subject.id, { kind: 'staff' }, { thresholds: { tauWords: 0.05, tauMeaning: null } });
    return { deps, subject, res };
  };
  const phrasesOf = (item: { explanation: { kind: string; phrases?: string[] } }) => (item.explanation.kind === 'phrases' ? item.explanation.phrases ?? [] : []);

  it('E2 finds P2 and names its outcome as the decision, not the governance body', async () => {
    const { deps, res } = await listFor('E2');
    expect(res.state).toBe('ok');
    const p2 = await pastOf(deps, 'P2');
    const item = res.items.find((i) => i.id === p2.ws.id)!;
    expect(p2.ws.answers['gov.body']).toBeDefined();
    expect(item.outcome).toBe('Approved');
    expect(item.outcome).not.toBe('EAC');
  });

  it('shows shared phrases as the words E-side wrote them: a stretch of this request, at most 8 words, no repeats, at most 3', async () => {
    const { deps, subject, res } = await listFor('E2');
    expect(res.items.length).toBeGreaterThan(0);
    const mine = textOf(subject.answers).replace(/\s+/g, ' ').toLowerCase();
    for (const item of res.items) {
      const phrases = phrasesOf(item);
      expect(phrases.length).toBeLessThanOrEqual(3);
      expect(new Set(phrases.map((p) => p.toLowerCase())).size).toBe(phrases.length);
      for (const p of phrases) {
        expect(p.replace(/…$/, '').split(' ').length).toBeLessThanOrEqual(8);
        expect(mine.includes(p.replace(/…$/, '').toLowerCase()), p).toBe(true);
      }
    }
    expect(deps).toBeDefined();
  });

  it('E6 finds P6, which has no reference, and the shared phrase is "survey tool" in E6 own words', async () => {
    const { deps, subject, res } = await listFor('E6');
    const p6 = await pastOf(deps, 'P6');
    const item = res.items.find((i) => i.id === p6.ws.id)!;
    expect(item.reference).toBe('');
    expect(phrasesOf(item).join(' | ').toLowerCase()).toContain('survey tool');
    // P6 is reworded: no long copy of E6 any more.
    for (const p of phrasesOf(item)) expect(p.replace(/…$/, '').split(' ').length, p).toBeLessThanOrEqual(5);
    expect(textOf(subject.answers)).not.toBe(textOf(p6.ws.answers));
  });

  it('shows no outcome when the definition marks no decision question', async () => {
    const { deps } = await seeded();
    const p2 = await pastOf(deps, 'P2');
    const def = structuredClone(IT_REQUEST_DEFINITION);
    const withMarker = { ws: p2.ws, def } as unknown as Parameters<typeof outcomeOf>[0];
    expect(outcomeOf(withMarker)).toBe('Approved');
    for (const q of def.questions) delete q.decisionOutcome;
    expect(outcomeOf(withMarker)).toBeUndefined();
  });
});
