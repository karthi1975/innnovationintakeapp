import { describe, expect, it } from 'vitest';
import { ERROR_STATUS } from '../api/common.ts';
import { admin, ba, def, otherSubmitter, owner, revLegal, revSec } from '../engine/workflow/fixture.ts';
import type { AuthContext } from '../ports/models.ts';
import { can, DOOR_POLICY_ACTIONS, MATRIX, SPONSOR_POLICY_ACTIONS, PERSONAS, type Persona, type PolicyAction, type PolicyContext } from './index.ts';

// The ARCH "Authorization" table, encoded as data. Column order is PERSONAS:
// unauthenticated, submitter own, submitter other's, BA, reviewer own domain, reviewer other domain, admin.
//   401 = unauthenticated, 403 = forbidden, Y = allowed, Y* = allowed under a condition, - = not applicable
type Mark = '401' | '403' | 'Y' | 'Y*' | '-';
const TABLE: [PolicyAction, Mark[]][] = [
  ['me', ['401', 'Y', 'Y', 'Y', 'Y', 'Y', 'Y']],
  ['createDraft', ['401', 'Y', '-', 'Y', 'Y', 'Y', 'Y']],
  ['listMine', ['401', 'Y', '-', 'Y', 'Y', 'Y', 'Y']],
  ['readSubmission', ['401', 'Y', '403', 'Y', 'Y*', '403', 'Y']],
  ['saveAnswers', ['401', 'Y*', '403', 'Y*', '403', '403', 'Y*']],
  ['confirmCarried', ['401', '403', '403', 'Y', '403', '403', 'Y']],
  ['transition', ['401', 'Y*', '403', 'Y*', '403', '403', 'Y*']],
  ['undo', ['401', '403', '403', 'Y*', '403', '403', 'Y*']],
  ['assignRequest', ['401', '403', '403', 'Y', '403', '403', 'Y']],
  ['assignOwnDomainReview', ['401', '403', '403', '403', 'Y', '403', '403']],
  ['routingOverride', ['401', '403', '403', 'Y*', '403', '403', 'Y']],
  ['routingAdd', ['401', '403', '403', 'Y*', '403', '403', 'Y']],
  ['flagMisrouted', ['401', '403', '403', '403', 'Y', '403', '403']],
  ['resolveFlag', ['401', '403', '403', 'Y', '403', '403', 'Y']],
  ['dismissKeptCheck', ['401', '403', '403', 'Y', '403', '403', 'Y']],
  ['stageQueue', ['401', '403', '403', 'Y', '403', '403', 'Y']],
  ['domainQueue', ['401', '403', '403', 'Y', 'Y', '403', 'Y']],
  ['signOff', ['401', '403', '403', '403', 'Y*', '403', '403']],
  ['attachFile', ['401', 'Y*', '403', 'Y*', 'Y*', '403', 'Y*']],
  ['downloadAttachment', ['401', 'Y', '403', 'Y', 'Y*', '403', 'Y']],
  ['removeAttachment', ['401', 'Y*', '403', 'Y*', 'Y*', '403', 'Y*']],
  ['exportRequest', ['401', 'Y', '403', 'Y', 'Y*', '403', 'Y']],
  ['exportQueue', ['401', 'Y*', '-', 'Y', 'Y*', '403', 'Y']],
  ['aiPrefill', ['401', 'Y*', '403', '403', '403', '403', '403']],
  ['aiStaffTask', ['401', '403', '403', 'Y', '403', '403', 'Y']],
  ['editFollowUp', ['401', '403', '403', 'Y', '403', '403', 'Y']],
  ['withdrawFollowUp', ['401', '403', '403', 'Y', '403', '403', 'Y']],
  ['aiDomainScore', ['401', '403', '403', 'Y*', 'Y*', '403', 'Y*']],
  ['decideSuggestion', ['401', 'Y*', '403', 'Y*', 'Y*', '403', 'Y*']],
  ['dashboard', ['401', '403', '403', 'Y', 'Y', 'Y', 'Y']],
  ['editDefinition', ['401', '403', '403', '403', '403', '403', 'Y']],
  ['moveDefinitionVersion', ['401', '403', '403', '403', '403', '403', 'Y*']],
  ['aiRoutingAdds', ['401', '403', '403', '403', '403', '403', '403']],
  // Similar past requests (ARCH-ai-assistance section 5); appended because the matrix lists them after the door and sponsor rows.
  ['similarRequests', ['401', '403', '403', 'Y', '403', '403', 'Y']],
  ['similarForDomain', ['401', '403', '403', 'Y', 'Y*', '403', 'Y']],
  ['dismissSimilar', ['401', '403', '403', 'Y', 'Y*', '403', 'Y']],
  ['rebuildIndex', ['401', '403', '403', '403', '403', '403', 'Y']],
];

const ACTORS: Record<Persona, AuthContext | undefined> = {
  unauthenticated: undefined,
  submitterOwn: owner,
  submitterOther: otherSubmitter,
  ba,
  reviewerOwnDomain: revSec, // reviewer of Security, which this request is routed to
  reviewerOtherDomain: revLegal, // reviewer of Legal, which it is not
  admin,
};

const sub = (stage: string, extra: Partial<NonNullable<PolicyContext['submission']>> = {}) => ({
  stage,
  stageEnteredAt: '2026-01-01T00:00:00.000Z',
  submitter: { oid: owner.oid },
  domainReviews: [{ domain: 'security' }],
  ...extra,
});

/** The most favourable, realistic context for each cell, so a refusal can only come from the role. */
function scenario(action: PolicyAction, persona: Persona): PolicyContext {
  const actor = ACTORS[persona];
  const base: PolicyContext = { def, submission: sub('domainReview'), domain: 'security', reason: 'because' };
  const stageFor = (owner_: string, staff: string): string => (persona === 'submitterOwn' ? owner_ : persona === 'ba' || persona === 'admin' ? staff : 'domainReview');
  switch (action) {
    case 'saveAnswers':
      return { ...base, submission: sub(stageFor('draft', 'assessment')) };
    case 'attachFile':
      return { ...base, submission: sub(stageFor('draft', 'triage')) };
    case 'aiPrefill':
      return { ...base, submission: sub('draft') };
    case 'routingOverride':
    case 'routingAdd':
      return { ...base, submission: sub('assessment') };
    case 'removeAttachment':
      return {
        ...base,
        submission: sub(stageFor('draft', 'triage')),
        attachment: { uploadedByOid: actor?.oid ?? 'x', uploadedAt: '2026-01-02T00:00:00.000Z' },
      };
    case 'exportQueue':
      return { ...base, queue: persona === 'submitterOwn' ? 'mine' : persona === 'ba' || persona === 'admin' ? 'stage' : 'domain' };
    case 'decideSuggestion':
      return { ...base, suggestion: persona === 'submitterOwn' ? 'prefill' : persona === 'reviewerOwnDomain' ? 'domainScore' : 'routingFacts' };
    default:
      return base;
  }
}

describe('Authorization matrix (ARCH table, cell by cell)', () => {
  it('matrix.ts has exactly the table rows, in order, with the same cells', () => {
    expect(PERSONAS).toEqual(['unauthenticated', 'submitterOwn', 'submitterOther', 'ba', 'reviewerOwnDomain', 'reviewerOtherDomain', 'admin']);
    // The door rows have their own cell-by-cell test (doorMatrix.test.ts).
    expect(MATRIX.map((r) => r.action).filter((a) => !(DOOR_POLICY_ACTIONS as readonly string[]).includes(a) && !(SPONSOR_POLICY_ACTIONS as readonly string[]).includes(a))).toEqual(TABLE.map(([a]) => a));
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
      if (mark === '-') continue;
      it(`${action} x ${persona}: ${mark}`, () => {
        const d = can(action, ACTORS[persona], scenario(action, persona));
        if (mark === 'Y' || mark === 'Y*') expect(d).toEqual({ allowed: true });
        else {
          expect(d.allowed).toBe(false);
          if (d.allowed) return;
          expect(d.code).toBe(mark === '401' ? 'UNAUTHENTICATED' : 'FORBIDDEN');
          expect(ERROR_STATUS[d.code]).toBe(Number(mark));
          expect(d.reasons.length).toBeGreaterThan(0);
        }
      });
    }
  }
});

describe('Conditional cells: right role, wrong stage or missing data is a 409 with reasons', () => {
  const conflict = (action: PolicyAction, actor: AuthContext, ctx: PolicyContext, code: string) => {
    const d = can(action, actor, { def, domain: 'security', ...ctx });
    expect(d.allowed).toBe(false);
    if (d.allowed) return;
    expect(d.code).toBe(code);
    expect(ERROR_STATUS[d.code]).toBe(409);
    expect(d.reasons.length).toBeGreaterThan(0);
  };

  it('save answers: the owner outside draft/moreInfo, a BA in a stage they cannot edit', () => {
    conflict('saveAnswers', owner, { submission: sub('triage') }, 'WRONG_STAGE');
    conflict('saveAnswers', ba, { submission: sub('draft') }, 'WRONG_STAGE');
    conflict('saveAnswers', ba, { submission: sub('decided') }, 'WRONG_STAGE');
  });

  it('save answers: an admin may correct in any stage, but only with a reason', () => {
    expect(can('saveAnswers', admin, { def, submission: sub('decided'), reason: 'typo' }).allowed).toBe(true);
    conflict('saveAnswers', admin, { submission: sub('decided') }, 'REASON_REQUIRED');
  });

  it('save answers: respects the view when given', () => {
    expect(can('saveAnswers', owner, { def, submission: sub('moreInfo'), viewId: 'infoResponse' }).allowed).toBe(true);
    conflict('saveAnswers', owner, { submission: sub('draft'), viewId: 'infoResponse' }, 'WRONG_STAGE');
    conflict('saveAnswers', ba, { submission: sub('triage'), viewId: 'round3' }, 'WRONG_STAGE');
  });

  it('sign off needs signOffOpen', () => {
    conflict('signOff', revSec, { submission: sub('assessment') }, 'WRONG_STAGE');
    conflict('signOff', revSec, { submission: sub('decided') }, 'WRONG_STAGE');
    expect(can('signOff', revSec, { def, submission: sub('governance'), domain: 'security' }).allowed).toBe(true);
  });

  it('a reviewer of a domain the request is not routed to is forbidden, not conflicted', () => {
    const d = can('signOff', revLegal, { def, submission: sub('domainReview'), domain: 'legal' });
    expect(d.allowed === false && d.code).toBe('FORBIDDEN');
    expect(can('readSubmission', revLegal, { def, submission: sub('domainReview') }).allowed).toBe(false);
  });

  it('a reviewer cannot read before reviews are opened', () => {
    const d = can('readSubmission', revSec, { def, submission: sub('assessment', { domainReviews: [] }) });
    expect(d.allowed === false && d.code).toBe('FORBIDDEN');
  });

  it('attach: owner only in submitter stages; staff not in terminal; reviewer only in sign-off stages', () => {
    conflict('attachFile', owner, { submission: sub('triage') }, 'WRONG_STAGE');
    conflict('attachFile', ba, { submission: sub('decided') }, 'WRONG_STAGE');
    conflict('attachFile', admin, { submission: sub('withdrawn') }, 'WRONG_STAGE');
    conflict('attachFile', revSec, { submission: sub('assessment') }, 'WRONG_STAGE');
  });

  it('remove attachment: staff need a reason; others only their own upload, before the next stage change', () => {
    const up = { uploadedByOid: owner.oid, uploadedAt: '2026-01-02T00:00:00.000Z' };
    conflict('removeAttachment', ba, { submission: sub('triage'), attachment: up }, 'REASON_REQUIRED');
    expect(can('removeAttachment', ba, { def, submission: sub('triage'), attachment: up, reason: 'virus' }).allowed).toBe(true);
    conflict('removeAttachment', owner, { submission: sub('draft', { stageEnteredAt: '2026-01-05T00:00:00.000Z' }), attachment: up }, 'REQUIREMENT_UNMET');
    const notOwn = can('removeAttachment', owner, { def, submission: sub('draft'), attachment: { ...up, uploadedByOid: 'someone' } });
    expect(notOwn.allowed === false && notOwn.code).toBe('FORBIDDEN');
  });

  it('routing override: BA only in assessment and with a reason; admin with a reason', () => {
    conflict('routingOverride', ba, { submission: sub('triage'), reason: 'r' }, 'WRONG_STAGE');
    conflict('routingOverride', ba, { submission: sub('assessment') }, 'REASON_REQUIRED');
    conflict('routingOverride', admin, { submission: sub('assessment'), reason: '  ' }, 'REASON_REQUIRED');
  });

  it('routing override in a type with no assessment stage (the domain types): BA in triage only', () => {
    const noAssessment = { ...def, workflow: { ...def.workflow, stages: def.workflow.stages.filter((s) => s.id !== 'assessment') } };
    expect(can('routingOverride', ba, { def: noAssessment, submission: sub('triage'), reason: 'r' }).allowed).toBe(true);
    const later = can('routingOverride', ba, { def: noAssessment, submission: sub('domainReview'), reason: 'r' });
    expect(later.allowed === false && later.code).toBe('WRONG_STAGE');
  });

  it('adding a domain (D-77): BA where routing changes and in the stages the definition lists as add-only, never elsewhere; a reason is required', () => {
    const noAssessment = { ...def, workflow: { ...def.workflow, stages: def.workflow.stages.filter((s) => s.id !== 'assessment') } };
    const addOnly = { ...noAssessment, workflow: { ...noAssessment.workflow, routingAddStages: ['domainReview'] } };
    // The domain types list no add-only stage: nothing changes for them.
    const later = can('routingAdd', ba, { def: noAssessment, submission: sub('domainReview'), reason: 'r' });
    expect(later.allowed === false && later.code).toBe('WRONG_STAGE');
    expect(can('routingAdd', ba, { def: noAssessment, submission: sub('triage'), reason: 'r' }).allowed).toBe(true);
    expect(can('routingAdd', ba, { def: addOnly, submission: sub('domainReview'), reason: 'r' }).allowed).toBe(true);
    // Add-only: the full routing change is still refused in that stage.
    const removing = can('routingOverride', ba, { def: addOnly, submission: sub('domainReview'), reason: 'r' });
    expect(removing.allowed === false && removing.code).toBe('WRONG_STAGE');
    const governance = can('routingAdd', ba, { def: addOnly, submission: sub('governance'), reason: 'r' });
    expect(governance.allowed === false && governance.code).toBe('WRONG_STAGE');
    conflict('routingAdd', ba, { def: addOnly, submission: sub('domainReview') }, 'REASON_REQUIRED');
    for (const who of [owner, revSec, revLegal]) expect(can('routingAdd', who, { def: addOnly, submission: sub('domainReview'), reason: 'r' })).toMatchObject({ allowed: false, code: 'FORBIDDEN' });
  });

  it('AI prefill: owner only in a submitter stage', () => {
    conflict('aiPrefill', owner, { submission: sub('triage') }, 'WRONG_STAGE');
  });

  it('moving a request to another definition version needs a reason', () => {
    conflict('moveDefinitionVersion', admin, {}, 'REASON_REQUIRED');
    expect(can('moveDefinitionVersion', admin, { def, reason: 'migrate' }).allowed).toBe(true);
  });

  it('transition: a person may run a transition only through the roles it lists', () => {
    expect(can('transition', owner, { def, submission: sub('draft'), transitionId: 'submit' }).allowed).toBe(true);
    expect(can('transition', owner, { def, submission: sub('triage'), transitionId: 'startAssessment' }).allowed).toBe(false);
    expect(can('transition', ba, { def, submission: sub('decided'), transitionId: 'reopen' }).allowed).toBe(false);
    expect(can('transition', admin, { def, submission: sub('decided'), transitionId: 'reopen' }).allowed).toBe(true);
  });

  it('a BA who is also the owner has the union of both', () => {
    const baOwner = { ...ba, oid: owner.oid };
    expect(can('transition', baOwner, { def, submission: sub('draft'), transitionId: 'submit' }).allowed).toBe(true);
    expect(can('transition', baOwner, { def, submission: sub('triage'), transitionId: 'startAssessment' }).allowed).toBe(true);
  });

  it('suggestions: a BA cannot decide a domain score, a reviewer cannot decide routing facts', () => {
    expect(can('decideSuggestion', ba, { def, submission: sub('domainReview'), domain: 'security', suggestion: 'domainScore' }).allowed).toBe(false);
    expect(can('decideSuggestion', revSec, { def, submission: sub('domainReview'), domain: 'security', suggestion: 'routingFacts' }).allowed).toBe(false);
    expect(can('decideSuggestion', revLegal, { def, submission: sub('domainReview'), domain: 'security', suggestion: 'domainScore' }).allowed).toBe(false);
  });
});

describe('Approved sponsors rows (ARCH-approved-sponsors 3.2)', () => {
  const ROWS: [PolicyAction, Mark[]][] = [
    ['readSponsors', ['401', 'Y', 'Y', 'Y', 'Y', 'Y', 'Y']],
    ['manageSponsors', ['401', '403', '403', '403', '403', '403', 'Y']],
  ];
  it('lists exactly the two sponsor actions', () => {
    expect([...SPONSOR_POLICY_ACTIONS]).toEqual(['readSponsors', 'manageSponsors']);
  });
  for (const [action, marks] of ROWS) {
    for (const [i, persona] of PERSONAS.entries()) {
      const mark = marks[i]!;
      it(`${action} x ${persona}: ${mark}`, () => {
        const row = MATRIX.find((r) => r.action === action)!;
        const c = row.cells[persona];
        expect(c.v === 'unauthenticated' ? '401' : c.v === 'forbidden' ? '403' : c.v === 'na' ? '-' : 'Y').toBe(mark);
        const d = can(action, ACTORS[persona]);
        if (mark === 'Y') expect(d).toEqual({ allowed: true });
        else {
          expect(d.allowed).toBe(false);
          if (d.allowed) return;
          expect(d.code).toBe(mark === '401' ? 'UNAUTHENTICATED' : 'FORBIDDEN');
        }
      });
    }
  }
});

describe('aiRoutingAdds: the automatic add that no person holds (ADR-RA3, ADR-RA9)', () => {
  it('is refused for every persona, whatever the context', () => {
    for (const persona of PERSONAS) {
      const d = can('aiRoutingAdds', ACTORS[persona], scenario('aiRoutingAdds', persona));
      expect(d.allowed, persona).toBe(false);
    }
  });
  it('is refused for a caller whose oid is system:ai and roles claim staff', () => {
    const sys: AuthContext = { oid: 'system:ai', email: 's@example.test', name: 'AI assistant', roles: ['ba', 'admin'] };
    expect(can('aiRoutingAdds', sys, scenario('aiRoutingAdds', 'admin')).allowed).toBe(false);
  });
});
