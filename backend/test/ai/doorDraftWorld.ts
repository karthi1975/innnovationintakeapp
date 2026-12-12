// A world for the doorDraft tests: the door test type with one more door (Security's "draft" checklist), a request in domain
// review whose answers carry marker text, and the scripted model. Everything is synthetic.
import type { AiTaskConfig, Definition, Question, View } from '@intake/shared/definitions/types';
import { secQuestions } from '@intake/shared/engine/workflow/doorsFixture';
import type { LlmClient, LlmRequest } from '@intake/shared/ports/index';
import { apiFor } from '../helpers/api.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { doorDefinition, makeDoorRequest, PEOPLE_DOORS, publishDoorType, TYPE_ID } from '../contracts/doors.world.ts';
import { FakeLlmClient } from '../fakes/llm/FakeLlmClient.ts';

export const REQUIREMENT = 'security.draft';
export const SRC_MARKER = 'SRCMARK-77a1';
export const SECRET_MARKER = 'EXCLMARK-31bc';
export const PERSON_MARKER = 'PERSMARK-90de';
export const MODEL_MARKER = 'MODELMARK-5e2f';

export const SOURCE_PLAIN = `The tool reminds patients by text message the day before a visit ${SRC_MARKER}.`;
export const PLAIN_LABEL = 'What will the tool do?';

const rq = (id: string, type: Question['type'], label: string, extra: Partial<Question> = {}): Question => ({ id, sectionId: 's1', label, type, groups: [1], required: false, ...extra });
const dq = (id: string, type: Question['type'], label: string, extra: Partial<Question> = {}): Question => rq(id, type, label, { scope: 'door', ...extra });
const view = (id: string, questionIds: string[]): View => ({ id, title: id, questionIds, layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } }) as unknown as View;

export const Q = { summary: 'dd.summary', urgent: 'dd.urgent', hidden: 'dd.hidden', who: 'dd.who' } as const;

export function draftDefinition(withConfig = true, withLegal = false): Definition {
  const base = doorDefinition();
  const later = { ...secQuestions({ responsible: ['reviewer', 'ba'], openIn: ['governance'] }), id: 'security.draftLater', label: 'Draft later', viewId: 'door.draft' };
  const def: Definition = {
    ...base,
    questions: [
      ...base.questions,
      rq('req.plain', 'longText', PLAIN_LABEL),
      rq('req.secret', 'longText', 'Private notes about the team', { aiExcluded: true }),
      rq('req.person', 'person', 'Who sponsors it?'),
      rq('req.urgent', 'yesNo', 'Is it urgent?'),
      dq(Q.summary, 'longText', 'Summarise the security impact'),
      dq(Q.urgent, 'yesNo', 'Does it need a fast review?'),
      dq(Q.hidden, 'longText', 'Private door question', { aiExcluded: true }),
      dq(Q.who, 'person', 'Who owns the risk?'),
    ],
    // The request questions sit on the owner's own form, so their answers count as committed.
    views: [...base.views.map((v) => (v.id === 'round1' ? { ...v, questionIds: [...v.questionIds, 'req.plain', 'req.secret', 'req.person', 'req.urgent'] } : v)), view('door.draft', [Q.summary, Q.urgent, Q.hidden, Q.who])],
    doorRequirements: [...(base.doorRequirements ?? []), { ...secQuestions({ responsible: ['reviewer', 'ba'], submitterSees: 'status' }), id: REQUIREMENT, label: 'Security draft', viewId: 'door.draft' }, later],
    aiTasks: withConfig
      ? [
          ...base.aiTasks,
          { kind: 'doorDraft', roles: ['ba'], stages: ['domainReview'], sourceViewIds: [], targetViewId: 'door.draft', domains: ['security'] } satisfies AiTaskConfig,
          ...(withLegal ? [{ kind: 'doorDraft', roles: ['ba'], stages: ['domainReview'], sourceViewIds: [], targetViewId: 'door.legal', domains: ['legal'] } satisfies AiTaskConfig] : []),
        ]
      : base.aiTasks,
  };
  return def;
}

type Pick = { value: unknown; quote: string };
/** A model answer: every key null unless given. The keys are the schema's own (q1..), so the test reads them from the request. */
export const answerFor = (request: LlmRequest, picks: Record<string, Pick | undefined>): Record<string, Pick | null> => {
  const keys = Object.keys(request.jsonSchema['properties'] as object);
  const user = request.messages.find((m) => m.role === 'user')?.content ?? '';
  const keyOf = (label: string): string => keys.find((k) => new RegExp(`^${k} \\(.*\\): ${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm').test(user)) ?? `missing:${label}`;
  const out: Record<string, Pick | null> = Object.fromEntries(keys.map((k) => [k, null]));
  for (const [label, pick] of Object.entries(picks)) if (pick) out[keyOf(label)] = pick;
  return out;
};

export const goodDraft = (request: LlmRequest): unknown =>
  answerFor(request, {
    'Summarise the security impact': { value: 'Text reminders to patients', quote: 'reminds patients by text message' },
    'Does it need a fast review?': { value: true, quote: 'Is it urgent?: Yes' },
  });

export async function doorDraftWorld(opts: { llm?: LlmClient; withConfig?: boolean; withLegal?: boolean; respond?: (r: LlmRequest, n: number) => unknown; answers?: Record<string, unknown>; mutate?: (d: Definition) => void; visibleAnswers?: Record<string, { value: unknown; publishedAt: string; by: string }> } = {}) {
  const fake = new FakeLlmClient(opts.respond ?? goodDraft);
  const rt = await buildTestDeps({ people: PEOPLE_DOORS, llm: opts.llm ?? fake });
  const def = draftDefinition(opts.withConfig ?? true, opts.withLegal ?? false);
  opts.mutate?.(def);
  await publishDoorType(rt, def);
  const agg = await makeDoorRequest(rt, undefined, {
    answers: {
      'basics.title': 'A door request',
      'basics.usesAI': true,
      'basics.involvesPHI': true,
      'req.plain': SOURCE_PLAIN,
      'req.secret': `Private note ${SECRET_MARKER}`,
      'req.person': { displayName: `Pat ${PERSON_MARKER}`, manual: true },
      'req.urgent': true,
      ...(opts.answers ?? {}),
    } as never,
    ...(opts.visibleAnswers ? { extra: { visibleAnswers: opts.visibleAnswers } } : {}),
  });
  const call = apiFor(rt.deps);
  const draft = (who: string | undefined, rid = REQUIREMENT) => call('doors.aiDraft', who, { params: { id: agg.id, rid } });
  const decide = (who: string | undefined, sid: string, body: Record<string, unknown>, rid = REQUIREMENT) =>
    call('doors.aiDecide', who, { params: { id: agg.id, rid, sid }, body });
  const suggestions = async (who = 'dana') => (await call('ai.listSuggestions', who, { params: { id: agg.id } })).body.items as { id: string; questionId: string; status: string; quote: string; requirementId?: string; proposedValue: unknown }[];
  const run = async (who = 'dana') => {
    const r = await draft(who);
    await rt.queue.idle();
    return r;
  };
  const doorState = () => rt.deps.doors.load(agg.id);
  return { rt, fake, call, id: agg.id, draft, decide, suggestions, run, doorState, typeId: TYPE_ID };
}
