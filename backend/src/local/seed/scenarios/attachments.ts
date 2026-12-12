export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Sample files on requests (T25, L07), made by driving the real attachment use-cases as the personas and the local sample virus
// check (no delay), so Checkpoint 7 has something to look at. Sam's draft has a PDF; the request in domain review (Sam's) has a
// file from the analyst (Bea) and one from the Security reviewer (Dana), which Sam can see and download, and a blocked one.
// Every file ends clean except that one. Every file is a few bytes of made-up text generated here: no real
// document, name or patient data. Skipped when the store cannot take bytes directly (only the disk and test stores can).
import type { AuthContext } from '@intake/shared/ports/models';
import { buildSampleTestString } from '../../scan/SampleVirusCheck.ts';
import { attachSampleFile, textBytes } from '../paths/files.ts';
import type { SeedContext, SeedScenario } from '../scenario.ts';
import { REVIEW_AWAITING } from './review.ts';
import { SAM_DRAFT } from './submitter.ts';

const person = (ctx: SeedContext, id: string): AuthContext => {
  const p = ctx.personas.find((x) => x.id === id);
  if (!p) throw new Error(`seed persona "${id}" is not defined`);
  return { ...p.auth, roles: [...p.auth.roles] };
};

const TEXT = 'text/plain';
const PDF = 'application/pdf';

export const attachmentsScenario: SeedScenario = {
  name: 'attachments',
  async run(ctx) {
    const deps = { ...ctx.deps, clock: ctx.clock };
    const sam = person(ctx, 'sam-ortiz');
    const idOf = async (title: string): Promise<string | undefined> => (await deps.submissionReader.listByUser(sam.oid, { limit: 100 })).items.find((i) => i.title === title)?.id;
    const attach = (who: AuthContext, submissionId: string, filename: string, contentType: string, bytes: Uint8Array): Promise<boolean> => attachSampleFile(deps, who, submissionId, { filename, contentType, bytes });

    const draft = await idOf(SAM_DRAFT.title);
    if (draft && (await deps.attachments.listBySubmission(draft)).length === 0) {
      await attach(sam, draft, 'sample-brief.pdf', PDF, textBytes('%PDF-1.4\n% A made-up file for sample data. It describes nothing real.\n%%EOF\n'));
    }
    const review = await idOf(REVIEW_AWAITING.title);
    if (review && (await deps.attachments.listBySubmission(review)).length === 0) {
      await attach(person(ctx, 'bea-lin'), review, 'analyst-notes.txt', TEXT, textBytes('Made-up notes written for sample data.\n'));
      await attach(person(ctx, 'reviewer-security'), review, 'security-checklist.txt', TEXT, textBytes('A made-up checklist written for sample data.\n'));
      // The one blocked file: it holds the standard antivirus test string (built in memory, never written whole in the repository),
      // so the sample check reports it infected and the bytes are deleted.
      await attach(person(ctx, 'bea-lin'), review, 'sample-infected.txt', TEXT, textBytes(`A made-up file that the sample check blocks.\n${buildSampleTestString()}\n`));
    }
  },
};
