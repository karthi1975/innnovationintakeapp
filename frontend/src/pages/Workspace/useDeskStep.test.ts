import type { TransitionAction } from '@intake/shared/api/submissions';
import type { DomainState, MisrouteFlagView } from '@intake/shared/api/workspace';
import { describe, expect, it } from 'vitest';
import { deskStep, type DeskStepInput } from './useDeskStep.ts';

const NOW = new Date('2026-12-24T12:00:00Z');
const daysAgo = (n: number): string => new Date(NOW.getTime() - n * 864e5).toISOString();

const act = (transitionId: string, over: Partial<TransitionAction> = {}): TransitionAction => ({ transitionId, label: transitionId, allowed: true, reasons: [], reason: 'none', ...over });
const wrong = (transitionId: string): TransitionAction => act(transitionId, { allowed: false, code: 'WRONG_STAGE', reasons: ['Not in this stage.'] });
const blocked = (transitionId: string, reasons: string[], code: TransitionAction['code'] = 'REQUIREMENT_UNMET'): TransitionAction => act(transitionId, { allowed: false, code, reasons });
const dom = (domain: string, label: string, state: DomainState['state'], since = daysAgo(2)): DomainState => ({ domain, label, state, since });
const flag = (domain: string, label: string): MisrouteFlagView => ({ id: `f-${domain}`, domain, domainLabel: label, reason: 'No.', by: { oid: 'o', name: 'Dana' }, at: daysAgo(1), status: 'open' });

function input(over: Partial<DeskStepInput> & { stageId: string; actions: TransitionAction[] }): DeskStepInput {
  return {
    submitterName: 'Sam Ortiz',
    view: {
      misrouteFlags: [],
      keptChecks: [],
      routing: { determined: true, pending: [], routedDomains: ['security', 'legal'], rows: [], confirmation: { state: 'confirmed', reasons: [] } },
      domains: [],
    },
    now: NOW,
    ...over,
  } as DeskStepInput;
}
const withRouting = (r: Partial<DeskStepInput['view']['routing']>): DeskStepInput['view']['routing'] => ({
  determined: true,
  pending: [],
  routedDomains: ['security'],
  rows: [],
  confirmation: { state: 'confirmed', reasons: [] },
  ...r,
});

describe('deskStep: triage', () => {
  const actions = [
    act('sendToDomains', { label: 'Send to domain review' }),
    wrong('toGovernance'),
    act('requestInfo', { label: 'Request more information', reason: 'required' }),
    act('disqualify', { label: 'Disqualify', reason: 'required' }),
    wrong('backToTriage'),
  ];

  it('the one strong action is Send to domain review, available, with what it records; the other steps are quiet', () => {
    const s = deskStep(input({ stageId: 'triage', actions }));
    expect(s.action?.transitionId).toBe('sendToDomains');
    expect(s.available).toBe(true);
    expect(s.sentence).toBeNull();
    expect(s.records).toBe('Sends it to the IT domains today. You cannot undo this.');
    expect(s.quiet.map((a) => a.transitionId)).toEqual(['requestInfo', 'disqualify']);
  });

  it('F8: what it records names only the domains that will really be asked, not one that has signed off and is kept', () => {
    const rows = [
      { domain: 'security', label: 'Security', routed: true },
      { domain: 'legal', label: 'Legal', routed: true },
    ];
    const base = input({ stageId: 'triage', actions });
    const s = deskStep({ ...base, view: { ...base.view, routing: withRouting({ rows: rows as never }), domains: [dom('security', 'Security', 'signedOff')] } });
    expect(s.records).toBe('Sends it to Legal today. You cannot undo this.');
  });

  it('names the routed domains in what it records, from the routing rows', () => {
    const rows = [
      { domain: 'security', label: 'Security', routed: true },
      { domain: 'legal', label: 'Legal', routed: true },
      { domain: 'data', label: 'Data', routed: false },
    ];
    const s = deskStep(input({ stageId: 'triage', actions, view: { ...input({ stageId: 'x', actions }).view, routing: withRouting({ rows: rows as never }) } }));
    expect(s.records).toBe('Sends it to Security and Legal today. You cannot undo this.');
  });

  it('settle comes first: an answer that disagrees with the text', () => {
    const s = deskStep(
      input({ stageId: 'triage', actions, view: { ...input({ stageId: 'x', actions }).view, keptChecks: [{ questionId: 'q', questionLabel: 'Hosted?', answerLabel: 'No', phrase: 'cloud' }] } }),
    );
    expect(s.available).toBe(false);
    expect(s.sentence).toBe('First, settle the answer above.');
  });

  it('then a domain that says it is not for them', () => {
    const s = deskStep(input({ stageId: 'triage', actions, view: { ...input({ stageId: 'x', actions }).view, misrouteFlags: [flag('legal', 'Legal')] } }));
    expect(s.sentence).toBe('First, decide about Legal.');
  });

  it('F-HCI: beside "First, decide about Legal" the server\'s other reasons are not listed as more work for the coordinator', () => {
    const view = { ...input({ stageId: 'x', actions }).view, misrouteFlags: [flag('legal', 'Legal')] };
    const s = deskStep(input({ stageId: 'domainReview', actions: [blocked('toGovernance', ['Security has not signed off.', 'Data has not signed off.']), ...actions.slice(1)], view }));
    expect(s.sentence).toBe('First, decide about Legal.');
    expect(s.reasons).toEqual([]);
  });

  it('then a domain nobody decided (Innovation)', () => {
    const s = deskStep(
      input({ stageId: 'triage', actions, view: { ...input({ stageId: 'x', actions }).view, routing: withRouting({ determined: false, pending: [{ domain: 'innovation', label: 'Innovation' }] }) } }),
    );
    expect(s.available).toBe(false);
    expect(s.sentence).toBe('First, decide about Innovation.');
  });

  it('a resolved flag settles nothing', () => {
    const resolved = { ...flag('legal', 'Legal'), status: 'resolved' as const };
    const s = deskStep(input({ stageId: 'triage', actions, view: { ...input({ stageId: 'x', actions }).view, misrouteFlags: [resolved] } }));
    expect(s.available).toBe(true);
  });

  it('with nobody routed it says to choose who reviews it', () => {
    const s = deskStep(
      input({
        stageId: 'triage',
        actions: [blocked('sendToDomains', ['At least 1 IT domain must be routed.']), ...actions.slice(1)],
        view: { ...input({ stageId: 'x', actions }).view, routing: withRouting({ routedDomains: [] }) },
      }),
    );
    expect(s.available).toBe(false);
    expect(s.sentence).toBe('First, choose who reviews it.');
  });

  it("the server's own reason is said when the page has none", () => {
    const s = deskStep(input({ stageId: 'triage', actions: [blocked('sendToDomains', ['Finish the form first.']), ...actions.slice(1)] }));
    expect(s.sentence).toBe('Finish the form first.');
    expect(s.reasons).toEqual(['Finish the form first.']);
  });

  it('several server reasons: the first, and how many more', () => {
    const s = deskStep(input({ stageId: 'triage', actions: [blocked('sendToDomains', ['One.', 'Two.', 'Three.']), ...actions.slice(1)] }));
    expect(s.sentence).toBe('One. And 2 more.');
  });
});

describe('deskStep: older types, triage and assessment', () => {
  it('triage: Start assessment is the strong action when Send to domain review does not apply', () => {
    const s = deskStep(
      input({
        stageId: 'triage',
        actions: [act('startAssessment', { label: 'Start assessment' }), wrong('sendToDomains'), act('requestInfo', { reason: 'required' }), act('disqualify', { reason: 'required' })],
      }),
    );
    expect(s.action?.transitionId).toBe('startAssessment');
    expect(s.available).toBe(true);
  });

  it('the furthest forward step wins when two apply', () => {
    const s = deskStep(input({ stageId: 'triage', actions: [act('startAssessment'), act('sendToDomains')] }));
    expect(s.action?.transitionId).toBe('sendToDomains');
  });

  it("assessment: routing that is not confirmed holds Send to domain review, with the routing's words", () => {
    const routing = withRouting({ confirmation: { state: 'notConfirmed', reasons: ['Routing has not been confirmed.'] } });
    const s = deskStep(
      input({
        stageId: 'assessment',
        actions: [act('sendToDomains'), act('backToTriage'), act('disqualify', { reason: 'required' }), wrong('startAssessment')],
        view: { ...input({ stageId: 'x', actions: [] }).view, routing },
      }),
    );
    expect(s.available).toBe(false);
    expect(s.sentence).toBe('First, confirm the routing.');
    expect(s.reasons).toEqual(['Routing has not been confirmed.']);
  });

  it('a type that needs no confirmation is not held by it', () => {
    const routing = withRouting({ confirmationNeeded: false, confirmation: { state: 'notConfirmed', reasons: ['x'] } });
    const s = deskStep(input({ stageId: 'assessment', actions: [act('sendToDomains')], view: { ...input({ stageId: 'x', actions: [] }).view, routing } }));
    expect(s.available).toBe(true);
  });

  it('Back to triage is not quiet: it goes to the corner', () => {
    const s = deskStep(input({ stageId: 'assessment', actions: [act('sendToDomains'), act('backToTriage', { label: 'Back to triage' }), act('disqualify', { reason: 'required' })] }));
    expect(s.quiet.map((a) => a.transitionId)).toEqual(['disqualify']);
    expect(s.other.map((a) => a.transitionId)).toEqual(['backToTriage']);
  });
});

describe('deskStep: routing only holds the step that sends to the IT domains', () => {
  it('Start assessment is not held by a domain nobody decided yet: that is decided during the assessment', () => {
    const view = { ...input({ stageId: 'x', actions: [] }).view, routing: withRouting({ determined: false, pending: [{ domain: 'innovation', label: 'Innovation' }] }) };
    const s = deskStep(input({ stageId: 'triage', actions: [act('startAssessment'), act('disqualify', { reason: 'required' })], view }));
    expect(s.action?.transitionId).toBe('startAssessment');
    expect(s.available).toBe(true);
  });

  it('settle and flags never hold Request more information, Disqualify or the way back', () => {
    const view = { ...input({ stageId: 'x', actions: [] }).view, keptChecks: [{}], misrouteFlags: [flag('legal', 'Legal')] };
    const s = deskStep(
      input({
        stageId: 'domainReview',
        actions: [act('toGovernance'), act('requestInfo', { reason: 'required' }), act('disqualify', { reason: 'required' }), act('backToAssessment', { reason: 'required' })],
        view,
      }),
    );
    expect(s.available).toBe(false);
    expect(s.quiet.every((a) => a.allowed)).toBe(true);
    expect(s.other.map((a) => a.transitionId)).toEqual(['backToAssessment']);
  });
});

describe('deskStep: domain review', () => {
  const actions = [act('toGovernance', { label: 'Send to governance' }), act('backToAssessment', { label: 'Back to assessment', reason: 'required' }), wrong('sendToDomains')];
  const open = (d: DomainState[]): DeskStepInput =>
    input({ stageId: 'domainReview', actions: [blocked('toGovernance', ['Security has not signed off.']), ...actions.slice(1)], view: { ...input({ stageId: 'x', actions }).view, domains: d } });

  it('waiting: names the domains that have not signed off and the oldest wait in days', () => {
    const s = deskStep(
      open([
        dom('security', 'Security', 'working', daysAgo(5)),
        dom('legal', 'Legal', 'waiting', daysAgo(3)),
        dom('data', 'Data', 'waiting', daysAgo(1)),
        dom('privacy', 'Privacy', 'signedOff', daysAgo(9)),
      ]),
    );
    expect(s.available).toBe(false);
    expect(s.sentence).toBe('Waiting for Security and 2 others, 5 days.');
    // The sentence says it; the server's nine "not signed off" reasons would only say it again.
    expect(s.reasons).toEqual([]);
  });

  it('two domains, one day, and today', () => {
    expect(deskStep(open([dom('security', 'Security', 'working', daysAgo(1)), dom('legal', 'Legal', 'again', daysAgo(0))])).sentence).toBe('Waiting for Security and Legal, 1 day.');
    expect(deskStep(open([dom('security', 'Security', 'working', daysAgo(0))])).sentence).toBe('Waiting for Security, today.');
  });

  it('a flag comes before the wait', () => {
    const s = deskStep({ ...open([dom('security', 'Security', 'working')]), view: { ...open([dom('security', 'Security', 'working')]).view, misrouteFlags: [flag('security', 'Security')] } });
    expect(s.sentence).toBe('First, decide about Security.');
    // The domains' open things are not the coordinator's work: no "N things to finish first" beside the coordinator's own step.
    expect(s.reasons).toEqual([]);
  });

  const ready = (body?: string): DeskStepInput => ({
    ...input({ stageId: 'domainReview', actions, view: { ...input({ stageId: 'x', actions }).view, domains: [dom('security', 'Security', 'signedOff')] } }),
    ...(body === undefined ? {} : { body }),
  });

  it('all signed off: the body is chosen first, and the button says so', () => {
    const s = deskStep(ready());
    expect(s.needsBody).toBe(true);
    expect(s.available).toBe(false);
    expect(s.sentence).toBe('First, choose which body decides.');
  });

  it('with a body chosen it is available and records where it goes, and that it cannot be undone', () => {
    const s = deskStep(ready('EAC'));
    expect(s.available).toBe(true);
    expect(s.sentence).toBeNull();
    expect(s.records).toBe('Goes to EAC to decide. You cannot undo this.');
  });

  it('Back to assessment is in the corner, not in the foot', () => {
    const s = deskStep(ready('EAC'));
    expect(s.quiet).toEqual([]);
    expect(s.other.map((a) => a.transitionId)).toEqual(['backToAssessment']);
  });
});

describe('deskStep: what a step records', () => {
  it('a step the workflow says can be undone says so, and one that cannot says that', () => {
    const t = (undoable: boolean) => [{ id: 'startAssessment', undoable }] as never;
    const a = [act('startAssessment')];
    expect(deskStep(input({ stageId: 'triage', actions: a, transitions: t(true) })).records).toBe('Starts the assessment. You can undo this until something else happens.');
    expect(deskStep(input({ stageId: 'triage', actions: a, transitions: t(false) })).records).toBe('Starts the assessment.');
  });
});

describe('deskStep: the other stages', () => {
  it('more information: nobody to act, and the sentence says who is awaited and for how long', () => {
    const s = deskStep(input({ stageId: 'moreInfo', actions: [wrong('sendToDomains')], stageSince: daysAgo(4) }));
    expect(s.action).toBeNull();
    expect(s.sentence).toBe('Waiting for Sam Ortiz, 4 days.');
  });

  it('more information without a date says it without days', () => {
    expect(deskStep(input({ stageId: 'moreInfo', actions: [] })).sentence).toBe('Waiting for Sam Ortiz.');
  });

  it('governance: the strong action is the link to the page that records the decision', () => {
    const s = deskStep(input({ stageId: 'governance', actions: [act('recordDecision', { label: 'Record decision' })] }));
    expect(s.action?.transitionId).toBe('recordDecision');
    expect(s.kind).toBe('link');
    expect(s.available).toBe(true);
  });

  it('governance: unmet decision answers do not block the link (they are asked for there)', () => {
    const s = deskStep(input({ stageId: 'governance', actions: [blocked('recordDecision', ['Answer "Decision" to continue.'])] }));
    expect(s.available).toBe(true);
  });

  it('governance: another reason (a flag) blocks it and is named', () => {
    const s = deskStep(
      input({
        stageId: 'governance',
        actions: [blocked('recordDecision', ['A flag is open.'], 'FLAG_OPEN' as never)],
        view: { ...input({ stageId: 'x', actions: [] }).view, misrouteFlags: [flag('legal', 'Legal')] },
      }),
    );
    expect(s.available).toBe(false);
    expect(s.sentence).toBe('First, decide about Legal.');
  });

  it.each(['decided', 'disqualified', 'withdrawn', 'draft'])('%s: no strong action and no sentence', (stageId) => {
    const s = deskStep(input({ stageId, actions: [] }));
    expect(s.action).toBeNull();
    expect(s.sentence).toBeNull();
    expect(s.kind).toBe('none');
  });

  it('Reopen and any other step the server allows go to the corner', () => {
    const s = deskStep(input({ stageId: 'decided', actions: [act('reopen', { label: 'Reopen', reason: 'required' })] }));
    expect(s.other.map((a) => a.transitionId)).toEqual(['reopen']);
  });

  it('a step the person may not take, and that does not apply here, is nowhere', () => {
    const s = deskStep(input({ stageId: 'triage', actions: [act('sendToDomains'), wrong('backToTriage'), blocked('reopen', ['Admins only.'], 'ROLE_NOT_ALLOWED' as never)] }));
    expect(s.other).toEqual([]);
  });
});
