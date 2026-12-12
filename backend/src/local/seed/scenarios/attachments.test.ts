import { describe, expect, it } from 'vitest';
import { buildTestDeps } from '../../../../test/helpers/deps.ts';
import { listAttachments } from '../../../usecases/attachments/index.ts';
import { PERSONAS, personaOid } from '../../personas.ts';
import { runSeed } from '../index.ts';
import { SCENARIOS } from './index.ts';
import { REVIEW_AWAITING } from './review.ts';
import { SAM_DRAFT } from './submitter.ts';

const as = (id: string) => ({ ...PERSONAS.find((p) => p.id === id)!.auth });

describe('attachments seed scenario (T25)', () => {
  it('leaves a clean PDF on Sam\'s draft, and on a request in review: clean files from Bea and the Security reviewer, and one infected file whose bytes are gone', async () => {
    const rt = await buildTestDeps({ bootstrap: false });
    await runSeed(rt.deps, SCENARIOS);
    const mine = (await rt.deps.submissionReader.listByUser(personaOid('sam-ortiz'), { limit: 100 })).items;
    const draft = mine.find((i) => i.title === SAM_DRAFT.title)!;
    const review = mine.find((i) => i.title === REVIEW_AWAITING.title)!;
    const files = await listAttachments({ ...rt.deps }, as('sam-ortiz'), draft.id);
    expect(files.items.map((i) => [i.displayName, i.status, i.downloadable])).toEqual([['sample-brief.pdf', 'clean', true]]);
    const inReview = await listAttachments({ ...rt.deps }, as('sam-ortiz'), review.id);
    expect(inReview.items.map((i) => [i.displayName, i.status, i.uploadedBy.name])).toEqual([
      ['analyst-notes.txt', 'clean', 'Business analyst'],
      ['security-checklist.txt', 'clean', expect.any(String)],
      ['sample-infected.txt', 'infected', 'Business analyst'],
    ]);
    expect(inReview.items.filter((i) => i.status === 'clean').every((i) => i.downloadable)).toBe(true);
    expect(inReview.items.find((i) => i.status === 'infected')!.downloadable).toBe(false);
    // The infected file's bytes were deleted; the three clean ones stay.
    expect(rt.blobs.objects.size).toBe(3);
  });
});
