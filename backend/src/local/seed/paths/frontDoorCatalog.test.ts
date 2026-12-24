import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import type { LocalPathsDto } from '@intake/shared/api/localControls';
import { buildTestDeps } from '../../../../test/helpers/deps.ts';
import { createLocalServer, listen } from '../../server.ts';
import { PERSONAS, personaListing, personasFor } from '../../personas.ts';
import { frontDoorExample } from '../frontDoor/examples.ts';
import { runSeed } from '../index.ts';
import { FRONT_DOOR_PATH_CATALOG, resolveFrontDoorPaths } from './frontDoorCatalog.ts';

const seeded = async () => {
  const rt = await buildTestDeps({ bootstrap: false });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  return rt;
};

const EXPECTED = ['F01', 'F02', 'F03', 'F04', 'F05', 'F06', 'F07', 'F08', 'F09', 'F10'];

describe('front-door personas', () => {
  it('lists the 13 people of §7.5 with the new hints, ids unchanged', () => {
    const list = personaListing('frontDoor');
    expect(list.map((p) => p.id)).toEqual([
      'sam-ortiz', 'jamie-doe', 'bea-lin',
      'reviewer-security', 'reviewer-compliance', 'reviewer-legal', 'reviewer-architecture', 'reviewer-data', 'reviewer-applications-portfolio', 'reviewer-innovation', 'reviewer-ai', 'reviewer-project-management',
      'ada-park',
    ]);
    expect(list.find((p) => p.id === 'bea-lin')?.hint).toBe('Intake coordinator: handles exceptions, sends requests to governance, records the decision');
    expect(list.find((p) => p.id === 'reviewer-data')?.hint).toBe('Data team: answers and signs off');
    expect(list.find((p) => p.id === 'reviewer-applications-portfolio')?.hint).toBe('Applications / Portfolio team: answers and signs off');
    expect(list.filter((p) => p.roles.some((r) => r.startsWith('domain:')))).toHaveLength(9);
    for (const p of personasFor('frontDoor')) expect(PERSONAS.find((x) => x.id === p.id)!.auth).toEqual(p.auth);
  });

  it('classic lists every persona with its old hint', () => {
    expect(personaListing('classic')).toEqual(personaListing());
    expect(personaListing()).toHaveLength(PERSONAS.length);
    expect(personaListing().find((p) => p.id === 'bea-lin')?.hint).toBe('business analyst');
  });
});

describe('front-door path catalog F01 to F10', () => {
  it('is in flow order', () => {
    expect(FRONT_DOOR_PATH_CATALOG.map((p) => p.id)).toEqual(EXPECTED);
  });

  it('resolves every path to the right persona, request (title and stage) and screen', async () => {
    const rt = await seeded();
    const { items } = await resolveFrontDoorPaths(rt.deps, PERSONAS);
    expect(items.map((i) => i.id)).toEqual(EXPECTED);
    const by = (id: string) => items.find((i) => i.id === id)!;
    const stageOf = async (link: string) => {
      const id = /^\/submissions\/([^/]+)/.exec(link)![1]!;
      return (await rt.deps.submissionReader.load(id))!;
    };
    const cases: Array<[string, string, string | null, string | null, string]> = [
      // id, persona, example, expected stage, link pattern
      ['F01', 'sam-ortiz', null, null, '/new/itRequest'],
      ['F02', 'sam-ortiz', 'E1', 'draft', '/edit'],
      ['F03', 'sam-ortiz', 'E2', 'domainReview', ''],
      ['F04', 'reviewer-data', 'E2', 'domainReview', '/domains/data'],
      ['F05', 'reviewer-legal', 'E2', 'domainReview', '/domains/legal'],
      ['F06', 'reviewer-architecture', 'E3', 'domainReview', '/domains/architecture'],
      ['F07', 'bea-lin', 'E4', 'domainReview', '/workspace'],
      ['F08', 'ada-park', 'E4', 'domainReview', '/governance'],
      ['F09', 'sam-ortiz', 'E5', 'decided', ''],
      ['F10', 'bea-lin', 'E6', 'triage', '/workspace'],
    ];
    for (const [id, persona, example, stage, suffix] of cases) {
      const item = by(id);
      expect(item.persona.id, id).toBe(persona);
      expect(item.persona.name, id).toBe(PERSONAS.find((p) => p.id === persona)!.auth.name);
      if (example === null) {
        expect(item.link).toBe(suffix);
        expect(item.requestTitle).toBeUndefined();
        continue;
      }
      const spec = frontDoorExample(example as 'E1');
      expect(item.requestTitle, id).toBe(spec.title);
      const ws = await stageOf(item.link);
      expect(ws.answers['basics.title'], id).toBe(spec.title);
      expect(ws.stage, id).toBe(stage);
      expect(ws.submitter.oid, id).toBe(PERSONAS.find((p) => p.id === spec.owner)!.auth.oid);
      expect(item.link, id).toMatch(new RegExp(`^/submissions/[^/]+${suffix}$`));
    }
    // A domain person opens a request their domain is routed on.
    for (const [id, domain] of [['F04', 'data'], ['F05', 'legal'], ['F06', 'architecture']] as const) {
      const ws = await stageOf(by(id).link);
      expect(ws.domainReviews.map((r) => r.domain), id).toContain(domain);
    }
  });

  it('GET /api/local/paths and /api/local/personas follow the server profile; classic is today\'s lists', async () => {
    const rt = await seeded();
    for (const profile of ['frontDoor', 'classic'] as const) {
      const server = createLocalServer({ deps: rt.deps, port: 0, profile });
      await listen(server, 0);
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      try {
        const h = { 'X-Local-Persona': 'sam-ortiz' };
        const paths = (await (await fetch(`${base}/api/local/paths`, { headers: h })).json()) as LocalPathsDto;
        const people = (await (await fetch(`${base}/api/local/personas`)).json()) as { items: { id: string }[] };
        if (profile === 'frontDoor') {
          expect(paths.items.map((i) => i.id)).toEqual(EXPECTED);
          expect(people.items).toHaveLength(13);
        } else {
          expect(paths.items.every((i) => i.id.startsWith('P'))).toBe(true);
          expect(people.items).toHaveLength(PERSONAS.length);
        }
      } finally {
        await new Promise((r) => server.close(r));
      }
    }
  });
});
