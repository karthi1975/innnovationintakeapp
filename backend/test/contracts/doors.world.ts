// A world for the door tests: a small request type with door requirements of all four kinds, a request in domain review
// routed to Security and Legal, and the people who touch it. The Innovation seed has no door requirements; this type
// ('doortest') is published into the same store only for these tests.
import type { Definition, Question, View } from '@intake/shared/definitions/types';
import type { DoorRequirement, RequiredDocumentRequirement } from '@intake/shared/definitions/doors';
import { def as workflowBase } from '@intake/shared/engine/workflow/fixture';
import { legalDoc, mkDef, reqSettings, secIrq, secQuestions } from '@intake/shared/engine/workflow/doorsFixture';
import type { AuthContext, SubmissionAggregate } from '@intake/shared/ports/models';
import { makeAggregate } from '../helpers/aggregates.ts';
import { apiFor, PEOPLE } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';
import type { ItemTable, TransactOp } from '../../src/adapters/table/ItemTable.ts';

export const TYPE_ID = 'doortest';

const person = (id: string, name: string, roles: string[]): AuthContext => ({ oid: `oid-${id}`, email: `${id}@example.test`, name, roles });

export const PEOPLE_DOORS: Record<string, AuthContext> = {
  ...PEOPLE,
  /** A second Security reviewer (two reviewers of one domain saving at the same time). */
  dev: person('dev', 'Dev Rao', ['domain:security']),
  /** A reviewer of a domain this request is not routed to. */
  rae: person('rae', 'Rae Kim', ['domain:ai']),
};

const dq = (id: string, type: Question['type'], extra: Partial<Question> = {}): Question => ({ id, sectionId: 's1', label: `Door ${id}`, type, groups: [1], required: false, scope: 'door', ...extra });
const view = (id: string, questionIds: string[]): View => ({ id, title: id, questionIds, layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } }) as unknown as View;

const common = (id: string, domain: string, label: string) => ({ id, domain, label, purpose: 'Because.', status: 'active' as const, contact: null, source: 'test' });
const askAll = { responsible: ['submitter', 'ba', 'reviewer'] as ('submitter' | 'ba' | 'reviewer')[], submitterSees: 'statusAndContent' as const };

const questionsReq = (id: string, domain: string, viewId: string, settings: Parameters<typeof reqSettings>[0] = {}): DoorRequirement => ({
  ...common(id, domain, `Questions ${id}`),
  settings: reqSettings({ responsible: ['reviewer', 'ba'], ...settings }),
  kind: 'questions',
  viewId,
});

const docTemplate = {
  titlePattern: 'Review of {title}',
  sections: [
    { id: 'sec-answer', heading: 'Security answer', guidance: 'Answer the security question.', sources: [{ answer: 'door.sec' }] },
    { id: 'sec-title', heading: 'Title', sources: [{ system: 'title' as const }] },
  ],
};

const producedReq = (id: string, settings: Parameters<typeof reqSettings>[0] = {}): DoorRequirement => ({
  ...common(id, 'security', `Document ${id}`),
  settings: reqSettings({ responsible: ['reviewer', 'ba'], ...settings }),
  kind: 'producedDocument',
  template: docTemplate,
});

export function doorRequirements(): DoorRequirement[] {
  const irq = secIrq({ responsible: ['reviewer', 'ba'], blocks: { signOff: false, transitionIds: ['toGovernance'] } });
  const doc: RequiredDocumentRequirement = { ...(legalDoc({ responsible: ['reviewer', 'ba'] }) as RequiredDocumentRequirement), allowRecordedElsewhere: true };
  return [
    // Security's own questions (reviewer or BA), with the fixture view of two questions.
    secQuestions({ responsible: ['reviewer', 'ba'], submitterSees: 'status' }),
    // The owner's questions only.
    questionsReq('security.own', 'security', 'door.own', { responsible: ['submitter'], submitterSees: 'statusAndContent' }),
    questionsReq('legal.q', 'legal', 'door.legal'),
    // Not needed for this request (its condition is false), and not open until governance.
    questionsReq('security.never', 'security', 'door.never', { appliesWhen: { eq: [{ answer: 'basics.usesAI' }, false] } }),
    questionsReq('security.later', 'security', 'door.later', { openIn: ['governance'], submitterSees: 'nothing' }),
    irq,
    { ...irq, id: 'security.irqLater', label: 'IRQ later', settings: { ...irq.settings, openIn: ['governance'] } },
    doc,
    { ...doc, id: 'legal.noElsewhere', label: 'Contract (no fallback)', allowRecordedElsewhere: false },
    producedReq('security.doc', { submitterSees: 'statusAndContent' }),
    // For the route sweep: every role that can act is responsible, so each persona's cell is decided by the policy alone.
    questionsReq('security.all', 'security', 'door.all', askAll),
    { ...secIrq({ ...askAll }), id: 'security.irqAll', label: 'IRQ for all' },
    { ...(legalDoc({ ...askAll }) as RequiredDocumentRequirement), id: 'security.docAll', domain: 'security', label: 'Document for all', allowRecordedElsewhere: true },
    producedReq('security.docAll2', { ...askAll }),
  ];
}

export function doorDefinition(): Definition {
  const base = mkDef(doorRequirements());
  const extra = [dq('door.own', 'longText'), dq('door.legal', 'longText'), dq('door.never', 'longText'), dq('door.later', 'longText', { required: true }), dq('door.all', 'longText')];
  return {
    ...workflowBase,
    ...base,
    typeId: TYPE_ID,
    // door.sec is required by the fixture; the tests that need an unfinished view rely on that.
    questions: [...base.questions, ...extra],
    views: [...base.views, view('door.own', ['door.own']), view('door.legal', ['door.legal']), view('door.never', ['door.never']), view('door.later', ['door.later']), view('door.all', ['door.all'])],
  };
}

/** Publishes the door test type next to the seeded ones. */
export async function publishDoorType(rt: TestRuntime, def: Definition = doorDefinition()): Promise<void> {
  await rt.deps.definitionStore.putCatalogEntry({ id: TYPE_ID, label: 'Door test', description: 'Test type with door requirements.', referencePrefix: 'DT', order: 99, publishedVersion: null, version: 1 }, null);
  await rt.deps.definitionStore.publish(TYPE_ID, def, null, 'Door tests.', 'system:test');
}

/** A request in domain review owned by `ownerOid`, routed to Security and Legal, with both reviews open. */
export async function makeDoorRequest(rt: TestRuntime, ownerOid = PEOPLE_DOORS['sam']!.oid, over: Partial<SubmissionAggregate> = {}): Promise<SubmissionAggregate> {
  const agg = makeAggregate({
    typeId: TYPE_ID,
    definitionVersion: 1,
    stage: 'domainReview',
    previousStage: 'assessment',
    submitter: { oid: ownerOid, name: 'Sam Ortiz', email: 'sam@example.test' },
    title: 'A door request',
    answers: { 'basics.title': 'A door request', 'basics.usesAI': true, 'basics.involvesPHI': true },
    domainReviews: [
      { domain: 'security', status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z' },
      { domain: 'legal', status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z' },
    ],
    ...over,
  });
  await rt.deps.submissionWriter.create(agg, []);
  return agg;
}

export interface DoorWorld {
  rt: TestRuntime;
  call: ReturnType<typeof apiFor>;
  id: string;
  /** Counts the transactions the table was asked to run (a retried save shows up as extra ones). */
  transacts: () => number;
  /** Runs before each transaction (once at a time, never inside itself): lets a test make another writer win the race. */
  hook: { fn?: ((ops: readonly TransactOp[]) => Promise<void>) | undefined; busy: boolean };
}

export async function makeDoorWorld(table?: ItemTable): Promise<DoorWorld> {
  let transacts = 0;
  const hook: DoorWorld['hook'] = { busy: false };
  const { MemoryItemTable } = await import('../fakes/memoryItemTable.ts');
  const inner = table ?? new MemoryItemTable();
  const counting: ItemTable = {
    get: (k, o) => inner.get(k, o),
    query: (a) => inner.query(a),
    count: (a) => inner.count(a),
    transact: async (ops) => {
      transacts += 1;
      if (hook.fn && !hook.busy) {
        hook.busy = true;
        try {
          await hook.fn(ops);
        } finally {
          hook.busy = false;
        }
      }
      return inner.transact(ops);
    },
    increment: (k, a, b) => inner.increment(k, a, b),
  };
  const rt = await buildTestDeps({ people: PEOPLE_DOORS, table: counting });
  await publishDoorType(rt);
  const agg = await makeDoorRequest(rt);
  return { rt, call: apiFor(rt.deps), id: agg.id, transacts: () => transacts, hook };
}
