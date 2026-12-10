import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { findByReference } from '../../usecases/submissions/index.ts';

/** Type code, year, sequence; typed in any case. */
const reference = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{2,4}-\d{4}-\d{4,}$/, 'A reference looks like INN-2026-0007.'));

export const route = defineRoute({
  id: 'submissions.byReference',
  schema: { params: z.object({ ref: reference }) },
  run: async ({ actor, deps, input }) => ok(await findByReference(deps, actor, input.params.ref)),
});
