// An admin's edit is checked as the whole entity it leaves behind, so an entity the app ships must itself pass that check:
// otherwise the smallest change to it is refused.
import { describe, expect, it } from 'vitest';
import type { EditCollection } from '@intake/shared/definitions/edits';
import { DOMAIN_TYPE_DEFINITIONS, INNOVATION_DEFINITION, IT_REQUEST_DEFINITION, itRequestVariant } from '@intake/shared/definitions/seed/index';
import type { Definition } from '@intake/shared/definitions/types';
import type { DomainError } from '../../http/domainError.ts';
import { checkEdited } from './draft.ts';
import { ITEM_SCHEMAS } from './itemSchemas.ts';

const suggesting = itRequestVariant({ ai: true, brief: true, insights: true });
const checking = itRequestVariant({ checksAi: true, brief: true, insights: true, routingAdds: true });
const shipped: [string, Definition][] = [
  ['the innovation type', INNOVATION_DEFINITION],
  ['the front door', IT_REQUEST_DEFINITION],
  ['the front door with suggested answers, brief and insights', suggesting],
  ['the front door with checks, brief, insights and routing adds', checking],
  ...DOMAIN_TYPE_DEFINITIONS.map((d): [string, Definition] => [`the type ${d.typeId}`, d]),
];

function idsIn(def: Definition): [EditCollection, string][] {
  const ids = (collection: EditCollection, list: readonly { id: string }[] = []): [EditCollection, string][] => list.map((x) => [collection, x.id]);
  return [
    ...ids('section', def.sections),
    ...ids('question', def.questions),
    ...ids('view', def.views),
    ...ids('domain', def.domains),
    ...def.routing.rules.map((r): [EditCollection, string] => ['routingRule', r.domain]),
    ...ids('routingExample', def.routing.examples),
    ...ids('derivedFact', def.routing.derivedFacts),
    ...ids('stage', def.workflow.stages),
    ...ids('transition', def.workflow.transitions),
    ...ids('rubric', def.rubrics),
    ...def.aiTasks.map((t): [EditCollection, string] => ['aiTask', t.kind]),
    ...ids('doorRequirement', def.doorRequirements),
    ...ids('documentKind', def.documentKinds),
    ...(def.doorProfiles ?? []).map((p): [EditCollection, string] => ['doorProfile', p.domain]),
  ];
}

const refusal = (def: Definition, collection: EditCollection, id: string): string[] => {
  try {
    checkEdited({ op: 'update', collection, id, set: {} } as never, def, `${collection}:${id}`);
    return [];
  } catch (error) {
    return [`${collection} ${id}: ${JSON.stringify((error as DomainError).extras?.fieldErrors ?? String(error))}`];
  }
};

describe('every shipped entity can be edited', () => {
  it.each(shipped)('%s', (_name, def) => {
    expect(idsIn(def).flatMap(([collection, id]) => refusal(def, collection, id))).toEqual([]);
  });
});

describe('the newer fields are still checked', () => {
  const itemOf = (list: readonly { id: string }[], id: string) => structuredClone(list.find((x) => x.id === id)) as unknown as Record<string, unknown>;
  const passes = (collection: EditCollection, item: unknown) => ITEM_SCHEMAS[collection].safeParse(item).success;

  it('refuses a misspelled or wrongly shaped cue, AI hint, page note or AI task setting', () => {
    const q = itemOf(IT_REQUEST_DEFINITION.questions, 'route.usesAI');
    expect(passes('question', q)).toBe(true);
    expect(passes('question', { ...q, cues: { phrases: 'one phrase', suggests: 'yes' } })).toBe(false);
    expect(passes('question', { ...q, ai: { hnt: 'x' } })).toBe(false);
    const v = itemOf(IT_REQUEST_DEFINITION.views, 'round1');
    expect(passes('view', { ...v, layout: { ...(v['layout'] as object), pageNotes: { basics: 3 } } })).toBe(false);
    const task = { ...suggesting.aiTasks.find((t) => t.kind === 'prefill') };
    expect(passes('aiTask', { ...task, deadline: { attemptMs: 'long', retries: 1 } })).toBe(false);
    expect(passes('aiTask', { ...task, output: 'everything' })).toBe(false);
  });

  it('checks a condition inside a branch of a step like one on the step itself', () => {
    const def = structuredClone(IT_REQUEST_DEFINITION);
    const submit = def.workflow.transitions.find((t) => t.id === 'submit')!;
    submit.branches![0]!.requires.push({ condition: { isTrue: { answer: 'no.such.question' } } });
    expect(refusal(def, 'transition', 'submit').join()).toContain('no.such.question');
  });
});
