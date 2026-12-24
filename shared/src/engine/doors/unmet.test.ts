// `unmetRequirementIds`: the requirements `gatingReasons` names, from the same walk (ARCH-evidence-desk ADR-E9, T21).
import { describe, expect, it } from 'vitest';
import { inReview, mkDef, mkDoors, reqSettings, secIrq, secQuestions, waived } from '../workflow/doorsFixture.ts';
import { gatingReasons, unmetRequirementIds } from './index.ts';

describe('unmetRequirementIds', () => {
  const sec = { signOff: 'security' } as const;
  const irq = () => secIrq({ blocks: { signOff: true, transitionIds: ['toGovernance'] } });

  it('lists exactly the requirements gatingReasons names, in the same order', () => {
    const d = mkDef([secQuestions(), irq()]);
    expect(gatingReasons(d, inReview(), mkDoors(), sec)).toEqual(['Security sign-off needs: Security questions answered; IRQ completed']);
    expect(unmetRequirementIds(d, inReview(), mkDoors(), sec)).toEqual(['security.q', 'security.irq']);
  });

  it('drops a requirement once it is waived, and is empty when nothing blocks', () => {
    const d = mkDef([secQuestions(), irq()]);
    expect(unmetRequirementIds(d, inReview(), mkDoors({ progress: [waived('security.irq', 'security')] }), sec)).toEqual(['security.q']);
    const done = mkDoors({ progress: [waived('security.irq', 'security'), waived('security.q', 'security')] });
    expect(unmetRequirementIds(d, inReview(), done, sec)).toEqual([]);
    expect(gatingReasons(d, inReview(), done, sec)).toEqual([]);
  });

  it('ignores requirements that do not block this target', () => {
    const d = mkDef([secQuestions({ blocks: { signOff: false, transitionIds: [] } }), irq()]);
    expect(unmetRequirementIds(d, inReview(), mkDoors(), sec)).toEqual(['security.irq']);
    expect(unmetRequirementIds(mkDef([secQuestions(), secIrq()]), inReview(), mkDoors(), sec)).toEqual(['security.q']);
    expect(unmetRequirementIds(d, inReview(), mkDoors(), { signOff: 'legal' })).toEqual([]);
    expect(unmetRequirementIds(mkDef([secQuestions(reqSettings({ blocks: null }))]), inReview(), mkDoors(), sec)).toEqual([]);
  });
});
