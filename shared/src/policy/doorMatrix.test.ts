import { describe, expect, it } from 'vitest';
import { ERROR_STATUS } from '../api/common.ts';
import { requirementStates } from '../engine/doors/index.ts';
import { admin, ba, def, otherSubmitter, owner, revLegal, revSec } from '../engine/workflow/fixture.ts';
import { inReview, legalDoc, mkDef, mkDoors, secQuestions, waived } from '../engine/workflow/doorsFixture.ts';
import type { AuthContext } from '../ports/models.ts';
import { can, DOOR_POLICY_ACTIONS, MATRIX, PERSONAS, policyRequirementOf, type Persona, type PolicyAction, type PolicyContext, type PolicyRequirement } from './index.ts';

// ARCH-door-requirements section 7, one row per action. Column order is PERSONAS.
type Mark = '401' | '403' | 'Y' | 'Y*' | '-';
const TABLE: [PolicyAction, Mark[]][] = [
  ['readDoors', ['401', 'Y*', '403', 'Y', 'Y*', 'Y*', 'Y']],
  ['saveDoorAnswers', ['401', 'Y*', '403', 'Y*', 'Y*', '403', 'Y*']],
  ['aiDoorDraft', ['401', 'Y*', '403', 'Y*', 'Y*', '403', 'Y*']],
  ['updateExternalForm', ['401', 'Y*', '403', 'Y*', 'Y*', '403', 'Y*']],
  ['issueDocument', ['401', 'Y*', '403', 'Y*', 'Y*', '403', 'Y*']],
  ['recordElsewhere', ['401', 'Y*', '403', 'Y*', 'Y*', '403', 'Y*']],
  ['uploadTaggedDocument', ['401', 'Y*', '403', 'Y*', 'Y*', '403', 'Y*']],
  ['retagAttachment', ['401', 'Y*', '403', 'Y', 'Y*', '403', 'Y']],
  ['waiveRequirement', ['401', '403', '403', 'Y*', '403', '403', 'Y*']],
  ['readDoorSnapshots', ['401', 'Y*', '403', 'Y', 'Y*', 'Y*', 'Y']],
  ['editDoorDefinition', ['401', '403', '403', '403', '403', '403', 'Y']],
];

const ACTORS: Record<Persona, AuthContext | undefined> = {
  unauthenticated: undefined,
  submitterOwn: owner,
  submitterOther: otherSubmitter,
  ba,
  reviewerOwnDomain: revSec,
  reviewerOtherDomain: revLegal,
  admin,
};

const T0 = '2026-01-01T00:00:00.000Z';
const sub = (stage: string, reviews: string[] = ['security', 'legal']) => ({ stage, stageEnteredAt: T0, submitter: { oid: owner.oid }, domainReviews: reviews.map((domain) => ({ domain })) });

/** A Workable requirement of the Security door that every role may work on. */
const everyone: PolicyRequirement = { domain: 'security', responsible: ['submitter', 'ba', 'reviewer'], applicable: true, allowRecordedElsewhere: true, submitterSees: 'statusAndContent' };

function scenario(action: PolicyAction, persona: Persona): PolicyContext {
  const actor = ACTORS[persona];
  const base: PolicyContext = { def, submission: sub('domainReview'), domain: 'security', reason: 'because', requirement: everyone };
  if (action === 'retagAttachment') return { ...base, attachment: { uploadedByOid: actor?.oid ?? 'x', uploadedAt: T0 } };
  return base;
}

describe('Door authorization matrix (ARCH section 7, cell by cell)', () => {
  it('matrix.ts has exactly the door rows, in order, with the same cells', () => {
    expect([...DOOR_POLICY_ACTIONS]).toEqual(TABLE.map(([a]) => a));
    expect(MATRIX.map((r) => r.action).slice(-TABLE.length)).toEqual(TABLE.map(([a]) => a));
    for (const [action, marks] of TABLE) {
      const row = MATRIX.find((r) => r.action === action)!;
      const got = PERSONAS.map((p): Mark => {
        const c = row.cells[p];
        return c.v === 'unauthenticated' ? '401' : c.v === 'forbidden' ? '403' : c.v === 'na' ? '-' : c.when ? 'Y*' : 'Y';
      });
      expect(got, action).toEqual(marks);
    }
  });

  for (const [action, marks] of TABLE) {
    for (const [i, persona] of PERSONAS.entries()) {
      const mark = marks[i]!;
      it(`${action} x ${persona}: ${mark}`, () => {
        const d = can(action, ACTORS[persona], scenario(action, persona));
        if (mark === 'Y' || mark === 'Y*') expect(d).toEqual({ allowed: true });
        else {
          expect(d.allowed).toBe(false);
          if (d.allowed) return;
          expect(d.code).toBe(mark === '401' ? 'UNAUTHENTICATED' : 'FORBIDDEN');
          expect(ERROR_STATUS[d.code]).toBe(Number(mark));
        }
      });
    }
  }
});

describe('Door conditional cells', () => {
  const refused = (action: PolicyAction, actor: AuthContext, ctx: PolicyContext) => {
    const d = can(action, actor, { def, domain: 'security', submission: sub('domainReview'), requirement: everyone, ...ctx });
    expect(d.allowed).toBe(false);
    return d.allowed ? undefined : d;
  };
  const blocked = (code: 'WRONG_STAGE' | 'REQUIREMENT_UNMET', reason: string): PolicyRequirement => ({ ...everyone, blocked: { code, reason } });

  it('right role but not Workable is a 409 with the reason in words', () => {
    for (const action of ['saveDoorAnswers', 'aiDoorDraft', 'updateExternalForm', 'issueDocument'] as const) {
      for (const actor of [owner, ba, admin, revSec]) {
        const d = refused(action, actor, { requirement: blocked('WRONG_STAGE', 'Opens at In domain review') });
        expect(d?.code).toBe('WRONG_STAGE');
        expect(d?.reasons).toEqual(['Opens at In domain review']);
        expect(ERROR_STATUS[d!.code]).toBe(409);
      }
      expect(refused(action, ba, { requirement: blocked('REQUIREMENT_UNMET', 'Not needed: no vendor') })?.code).toBe('REQUIREMENT_UNMET');
    }
  });

  it('a role that is not in `responsible` is a 403, even for staff', () => {
    const onlySubmitter: PolicyRequirement = { ...everyone, responsible: ['submitter'] };
    expect(refused('saveDoorAnswers', ba, { requirement: onlySubmitter })?.code).toBe('FORBIDDEN');
    expect(refused('saveDoorAnswers', admin, { requirement: onlySubmitter })?.code).toBe('FORBIDDEN');
    expect(refused('saveDoorAnswers', revSec, { requirement: onlySubmitter })?.code).toBe('FORBIDDEN');
    expect(can('saveDoorAnswers', owner, { def, submission: sub('domainReview'), requirement: onlySubmitter }).allowed).toBe(true);
    const staffOnly: PolicyRequirement = { ...everyone, responsible: ['ba'] };
    expect(refused('saveDoorAnswers', owner, { requirement: staffOnly })?.code).toBe('FORBIDDEN');
    expect(refused('saveDoorAnswers', ba, { requirement: { ...everyone, responsible: null } })?.code).toBe('FORBIDDEN');
  });

  it('a reviewer acts only once their door review has opened', () => {
    expect(refused('saveDoorAnswers', revSec, { submission: sub('domainReview', []) })?.code).toBe('FORBIDDEN');
    expect(refused('saveDoorAnswers', revSec, { submission: sub('domainReview', ['legal']) })?.code).toBe('FORBIDDEN');
    expect(refused('readDoors', revSec, { submission: sub('assessment', []) })?.code).toBe('FORBIDDEN');
    expect(refused('readDoorSnapshots', revLegal, { submission: sub('domainReview', ['security']) })?.code).toBe('FORBIDDEN');
  });

  it('a reviewer of another door is forbidden to write even when their own review is open', () => {
    for (const action of ['saveDoorAnswers', 'aiDoorDraft', 'updateExternalForm', 'issueDocument', 'recordElsewhere', 'uploadTaggedDocument'] as const) {
      expect(refused(action, revLegal, {})?.code, action).toBe('FORBIDDEN');
    }
    expect(can('readDoors', revLegal, { def, submission: sub('domainReview'), requirement: everyone }).allowed).toBe(true);
  });

  it('another submitter gets 403 on every door action', () => {
    for (const action of DOOR_POLICY_ACTIONS) {
      const d = can(action, otherSubmitter, { ...scenario(action, 'submitterOther') });
      expect(d.allowed === false && d.code, action).toBe('FORBIDDEN');
    }
  });

  it('"kept outside the app" also needs allowRecordedElsewhere', () => {
    for (const allow of [false, null, undefined]) {
      const d = refused('recordElsewhere', ba, { requirement: { ...everyone, allowRecordedElsewhere: allow } });
      expect(d?.code).toBe('REQUIREMENT_UNMET');
    }
  });

  it('upload of a tagged document: the base rule or Responsible and Workable', () => {
    // Base rule alone: the owner in a submitter stage, though not named responsible.
    const staffOnly: PolicyRequirement = { ...everyone, responsible: ['ba'] };
    expect(can('uploadTaggedDocument', owner, { def, submission: sub('draft'), requirement: staffOnly }).allowed).toBe(true);
    // Responsible and Workable alone: the owner outside a submitter stage.
    expect(can('uploadTaggedDocument', owner, { def, submission: sub('domainReview'), requirement: everyone }).allowed).toBe(true);
    const d = can('uploadTaggedDocument', owner, { def, submission: sub('domainReview'), requirement: staffOnly });
    expect(d.allowed === false && d.code).toBe('WRONG_STAGE');
  });

  it('re-tag: staff always, others only their own upload and only on their own door', () => {
    const up = (oid: string) => ({ uploadedByOid: oid, uploadedAt: T0 });
    expect(can('retagAttachment', ba, { def, submission: sub('domainReview'), domain: 'security', attachment: up('someone') }).allowed).toBe(true);
    expect(can('retagAttachment', owner, { def, submission: sub('domainReview'), domain: 'security', attachment: up('someone') }).allowed).toBe(false);
    expect(can('retagAttachment', revSec, { def, submission: sub('domainReview'), domain: 'security', attachment: up(revSec.oid) }).allowed).toBe(true);
    expect(can('retagAttachment', revLegal, { def, submission: sub('domainReview'), domain: 'security', attachment: up(revLegal.oid) }).allowed).toBe(false);
  });

  it('waive: a reason is required, and the requirement must apply', () => {
    for (const actor of [ba, admin]) {
      const none = refused('waiveRequirement', actor, { reason: '  ' });
      expect(none?.code).toBe('REASON_REQUIRED');
      const na = refused('waiveRequirement', actor, { reason: 'because', requirement: { ...everyone, applicable: false } });
      expect(na?.code).toBe('REQUIREMENT_UNMET');
    }
    for (const actor of [owner, revSec, revLegal]) expect(refused('waiveRequirement', actor, {})?.code).toBe('FORBIDDEN');
  });

  it('snapshots: the owner reads them only when submitterSees is statusAndContent', () => {
    for (const sees of ['nothing', 'status', null] as const) {
      expect(refused('readDoorSnapshots', owner, { requirement: { ...everyone, submitterSees: sees } })?.code).toBe('FORBIDDEN');
    }
  });

  it('door actions need a requirement in the context', () => {
    expect(() => can('saveDoorAnswers', ba, { def, submission: sub('domainReview') })).toThrow(/requirement/);
  });
});

describe('policyRequirementOf', () => {
  const d = mkDef([secQuestions({ responsible: ['submitter'] }), legalDoc()]);
  const stages = d.workflow.stages;
  const of = (id: string, stage: string, doors = mkDoors()) => {
    const s = inReview(true, { stage });
    const st = requirementStates(d, s, doors).find((x) => x.requirementId === id)!;
    return policyRequirementOf(d.doorRequirements!.find((r) => r.id === id)!, st, stage, stages);
  };

  it('is Workable when it applies, the stage is open and it is not waived', () => {
    expect(of('security.q', 'domainReview').blocked).toBeUndefined();
    expect(of('security.q', 'domainReview').responsible).toEqual(['submitter']);
  });
  it('names the stage it opens at', () => {
    expect(of('security.q', 'assessment').blocked).toEqual({ code: 'WRONG_STAGE', reason: 'Opens at Stage domainReview' });
  });
  it('is blocked once waived', () => {
    const w = of('security.q', 'domainReview', mkDoors({ progress: [waived('security.q', 'security')] }));
    expect(w.blocked?.code).toBe('REQUIREMENT_UNMET');
  });
  it('is blocked and not applicable when the door is not routed', () => {
    const s = inReview(false);
    const st = requirementStates(d, s, mkDoors()).find((x) => x.requirementId === 'legal.doc')!;
    const p = policyRequirementOf(d.doorRequirements![1]!, st, 'domainReview', stages);
    expect(p.applicable).toBe(false);
    expect(p.blocked?.code).toBe('REQUIREMENT_UNMET');
  });
  it('carries allowRecordedElsewhere for a required document', () => {
    expect(of('legal.doc', 'domainReview').allowRecordedElsewhere).toBe(false);
  });
});
