// QA C-5: for a definition whose requester answers route the request, the stage strip lists only the stages this request
// passed through, and the view says which panels (scores, committee summary) the definition has no use for.
import { describe, expect, it } from 'vitest';
import { IT_REQUEST_DEFINITION } from '../definitions/seed/index.ts';
import { INNOVATION_DEFINITION } from '../definitions/seed/index.ts';
import type { StageId } from '../definitions/types.ts';
import { ev, makeSub, owner } from '../engine/workflow/fixture.ts';
import { projectForSubmitter } from './index.ts';

const go = (from: StageId, to: StageId, action: string, n: number) => ev({ id: `h${n}`, action, fromStage: from, toStage: to, typeId: 'itRequest' });
const view = (stage: StageId, history: ReturnType<typeof go>[]) => {
  const r = projectForSubmitter(IT_REQUEST_DEFINITION, owner, { submission: makeSub({ typeId: 'itRequest', stage }), history, attachments: [] });
  if (!r.ok) throw new Error(r.reasons.join());
  return r.view;
};

describe('stage strip of a request the requester routed (QA C-5)', () => {
  it('omits the coordinator stage when the request went straight to the domains', () => {
    const v = view('domainReview', [go('draft', 'domainReview', 'submit', 1)]);
    const ids = v.stageStrip.map((s) => s.id);
    expect(ids).not.toContain('triage');
    expect(ids).not.toContain('moreInfo');
    expect(v.stageStrip.find((s) => s.id === 'domainReview')?.state).toBe('current');
    expect(v.stageStrip.find((s) => s.id === 'draft')?.state).toBe('done');
  });

  it('keeps the coordinator stage, as done, when the request did pass through it', () => {
    const v = view('domainReview', [go('draft', 'triage', 'submit', 1), go('triage', 'domainReview', 'sendToDomains', 2)]);
    expect(v.stageStrip.find((s) => s.id === 'triage')?.state).toBe('done');
  });

  it('keeps the coordinator stage as current while the request waits with the coordinator', () => {
    const v = view('triage', [go('draft', 'triage', 'submit', 1)]);
    expect(v.stageStrip.find((s) => s.id === 'triage')?.state).toBe('current');
  });

  it('leaves the strip whole when there is no history to tell (nothing is guessed)', () => {
    expect(view('domainReview', []).stageStrip.map((s) => s.id)).toContain('triage');
  });
});

describe('panels the definition has no use for (QA C-5)', () => {
  it('says there are no scores and no committee summary when the definition has no rubric and no such AI task', () => {
    const v = view('domainReview', [go('draft', 'domainReview', 'submit', 1)]);
    expect(v.noScores).toBe(true);
    expect(v.noCommitteeSummary).toBe(true);
  });

  it('says nothing for Innovation, which has both', () => {
    const r = projectForSubmitter(INNOVATION_DEFINITION, owner, { submission: makeSub({ stage: 'assessment' }), history: [], attachments: [] });
    if (!r.ok) throw new Error(r.reasons.join());
    expect(r.view).not.toHaveProperty('noScores');
    expect(r.view).not.toHaveProperty('noCommitteeSummary');
  });
});
