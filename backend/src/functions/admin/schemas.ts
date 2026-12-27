// Request envelopes for the admin routes (the pipeline turns a failure into 400 + fieldErrors). The shape of the
// entities inside an edit is checked by the use-case, after the edit is applied (usecases/admin/itemSchemas.ts).
import { z } from 'zod';
import { EDIT_COLLECTIONS } from '@intake/shared/definitions/edits';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';

export const typeParams = z.object({ typeId: z.string().min(1).max(64) });
export const versionParams = z.object({
  typeId: z.string().min(1).max(64),
  version: z
    .string()
    .regex(/^[1-9]\d{0,8}$/, 'The version is a whole number of 1 or more.')
    .transform(Number),
});

const text = z.string().trim();
export const referencePrefix = z.string().regex(/^[A-Za-z]{2,4}$/, 'The code is 2 to 4 letters, with no spaces, digits or symbols.');

export const createTypeBody = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]{1,31}$/, 'The id is 2 to 32 characters: lower case letters, digits and dashes, starting with a letter.'),
  label: text.min(1, 'Give the type a name.').max(80),
  description: text.max(500),
  referencePrefix,
  order: z.number().int().min(0).max(1000).optional(),
});

export const updateTypeBody = z.object({
  expectedVersion: z.number().int().min(1),
  label: text.min(1).max(80).optional(),
  description: text.max(500).optional(),
  referencePrefix: referencePrefix.optional(),
  order: z.number().int().min(0).max(1000).optional(),
});

const collection = z.enum(EDIT_COLLECTIONS);
const id = z.string().min(1).max(120);
const index = z.number().int().min(0).max(100_000);
const condition = z.custom<Record<string, unknown>>((v) => typeof v === 'object' && v !== null && !Array.isArray(v), 'A condition must be an object.');

const editSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add'), collection, item: z.unknown(), index: index.optional() }),
  z.object({ op: z.literal('update'), collection, id, set: z.record(z.string(), z.unknown()).optional(), clear: z.array(z.string().max(60)).max(20).optional() }),
  z.object({ op: z.literal('remove'), collection, id }),
  z.object({ op: z.literal('move'), collection, id, toIndex: index, toSectionId: id.optional() }),
  z.object({ op: z.literal('setVisibleWhen'), questionId: id, condition: condition.nullable() }),
  z.object({ op: z.literal('setRequired'), questionId: id, required: z.union([z.boolean(), condition]) }),
  z.object({ op: z.literal('viewAddQuestion'), viewId: id, questionId: id, index: index.optional() }),
  z.object({ op: z.literal('viewRemoveQuestion'), viewId: id, questionId: id }),
  z.object({ op: z.literal('viewReorderQuestions'), viewId: id, questionIds: z.array(id).max(1000) }),
  z.object({ op: z.literal('setInitialStage'), stageId: id }),
]);

const draftId = z.string().max(64).nullable().optional();

export const editBody = z.object({
  baseRevision: z.number().int().min(0),
  draftId,
  edit: editSchema.transform((e) => e as unknown as DefinitionEdit),
});

export const publishBody = z.object({
  baseRevision: z.number().int().min(0),
  draftId,
  notes: z.string().max(2000).optional(),
  acknowledgeWarnings: z.boolean().optional(),
});

const literal = z.union([z.string(), z.number(), z.boolean()]);
export const explainBody = z.object({
  condition,
  answers: z.record(z.string(), z.unknown()),
  facts: z.record(z.string(), literal).optional(),
});

export const importLibraryBody = z.object({
  itemId: z.string().min(1).max(64),
  target: z.discriminatedUnion('kind', [z.object({ kind: z.literal('door') }), z.object({ kind: z.literal('view'), viewId: id })]),
});
