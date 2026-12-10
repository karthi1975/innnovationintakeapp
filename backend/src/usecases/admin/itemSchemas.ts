// Shape of each editable entity. The editor sends whole entities or partial changes; after an edit is applied the
// resulting entity is checked here, so a stored definition always has the shape the engines and the linter expect.
// What is allowed to MEAN (references, orders, weights) is the linter's job, not this file's.
import { z } from 'zod';
import { AI_TASK_KINDS, FIELD_TYPES, RUBRIC_STATUSES, STAGE_KINDS, TRANSITION_EFFECTS, TRANSITION_REASONS } from '@intake/shared/definitions/registries';
import type { EditCollection } from '@intake/shared/definitions/edits';

const id = z.string().trim().min(1).max(120);
const short = z.string().max(300);
const text = z.string().max(5000);
const role = z.string().min(1).max(120);
const condition = z.custom<Record<string, unknown>>((v) => typeof v === 'object' && v !== null && !Array.isArray(v), 'A condition must be an object such as {"isTrue": {"answer": "q.id"}}.');
const literal = z.union([z.string(), z.number(), z.boolean()]);
const flags = z.record(z.string(), z.boolean());

const section = z.strictObject({ id, title: short.min(1), intro: text.optional(), order: z.number().int().min(0) });
const option = z.strictObject({ id, label: short.min(1), allowsOtherText: z.boolean().optional() });
const question = z.strictObject({
  id,
  sectionId: id,
  label: text.min(1),
  /** For the form's step bar: at most 24 characters (the linter also reports a longer one in an older draft). */
  shortLabel: z.string().min(1).max(24).optional(),
  help: text.optional(),
  caption: text.optional(),
  type: z.enum(FIELD_TYPES),
  options: z.array(option).max(200).optional(),
  groups: z.array(z.number().int()).max(10),
  required: z.union([z.boolean(), condition]).optional(),
  visibleWhen: condition.optional(),
  constraints: z.strictObject({ min: z.number().optional(), max: z.number().optional(), maxLength: z.number().int().optional(), unit: short.optional() }).optional(),
  pageGroup: short.optional(),
  carryForward: z
    .strictObject({
      from: id,
      map: z.union([z.enum(['identity', 'toYesNoDescribe']), z.array(z.strictObject({ when: literal, value: z.unknown() })).max(100)]),
      describeFrom: id.optional(),
    })
    .optional(),
  source: text.optional(),
});
const layout = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('paged'), chunkBy: z.enum(['question', 'pageGroup']), outline: z.literal('stepLabel'), aiEntry: z.enum(['none', 'freeText']) }),
  z.strictObject({
    kind: z.literal('sectioned'),
    chunkSize: z.number().int().min(1).max(100),
    outline: z.literal('side'),
    context: z.array(z.enum(['earlierAnswers', 'routing'])).max(2),
    density: z.enum(['comfortable', 'compact']),
    aiEntry: z.enum(['none', 'inline']),
  }),
]);
const view = z.strictObject({ id, title: short.min(1), questionIds: z.array(id).max(500), contextViewIds: z.array(id).max(50).optional(), layout });
const domain = z.strictObject({ id, label: short.min(1) });
const routingRule = z.union([
  z.strictObject({ domain: id, mode: z.literal('computed'), pass: z.union([z.literal(1), z.literal(2)]), when: condition, reason: text, reasonNotRouted: text, source: text }),
  z.strictObject({ domain: id, mode: z.literal('manual'), pass: z.literal(1), factIds: z.array(id).max(50), notice: text, source: text }),
]);
const routingExample = z.strictObject({
  id,
  label: short.min(1),
  answers: z.record(z.string(), z.unknown()),
  manualDecisions: flags.optional(),
  overrides: flags.optional(),
  expectRouted: z.array(id).max(50),
  expectUndetermined: z.array(id).max(50).optional(),
});
const derivedFact = z.strictObject({ id, kind: z.literal('countRoutedDomains'), pass: z.literal(1) });
const stage = z.strictObject({
  id,
  label: short.min(1),
  kind: z.enum(STAGE_KINDS),
  owner: role,
  whatHappensNext: text,
  editable: z.array(z.strictObject({ viewId: id, roles: z.array(role).max(50) })).max(50),
  signOffOpen: z.boolean().optional(),
  queue: z.boolean(),
});
const requirement = z.union([
  z.strictObject({ viewComplete: id }),
  z.strictObject({ routingDetermined: z.literal(true) }),
  z.strictObject({ minRoutedDomains: z.number().int().min(0).max(100) }),
  z.strictObject({ allRoutedSignedOff: z.literal(true) }),
  z.strictObject({ noOpenMisrouteFlags: z.literal(true) }),
  z.strictObject({ followUpsAnswered: z.literal(true) }),
  z.strictObject({ condition }),
]);
const transition = z.strictObject({
  id,
  label: short.min(1),
  from: z.array(id).max(50),
  to: z.union([id, z.strictObject({ previous: z.literal(true) })]),
  roles: z.array(role).max(50),
  requires: z.array(requirement).max(50),
  reason: z.enum(TRANSITION_REASONS),
  reasonVisibleToSubmitter: z.boolean(),
  undoable: z.boolean(),
  confirm: text.optional(),
  effects: z.array(z.enum(TRANSITION_EFFECTS)).max(10).optional(),
});
const rubric = z.strictObject({
  id,
  domain: id,
  status: z.enum(RUBRIC_STATUSES),
  scale: z.strictObject({ min: z.number(), max: z.number(), anchors: z.record(z.string(), text) }),
  criteria: z.array(z.strictObject({ id, label: short, guidance: text, weight: z.number().min(0).max(1), evidenceQuestionIds: z.array(id).max(100) })).max(50),
});
const aiTask = z.strictObject({
  kind: z.enum(AI_TASK_KINDS),
  roles: z.array(role).max(50),
  stages: z.array(id).max(50),
  targetViewId: id.optional(),
  sourceViewIds: z.array(id).max(50),
  rubricId: id.optional(),
  maxItems: z.number().int().min(1).max(100).optional(),
});

export const ITEM_SCHEMAS: Readonly<Record<EditCollection, z.ZodType>> = { section, question, view, domain, routingRule, routingExample, derivedFact, stage, transition, rubric, aiTask };

/** One plain line per problem, e.g. `label: Too small: expected string to have >=1 characters`. */
export function schemaMessages(error: z.ZodError): string[] {
  return error.issues.map((i) => (i.path.length > 0 ? `${i.path.join('.')}: ${i.message}` : i.message));
}
