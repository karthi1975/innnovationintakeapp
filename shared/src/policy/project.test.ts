import { describe, expect, it } from 'vitest';
import type { DomainRoutingResult } from '../engine/routing/types.ts';
import { admin, ba, def, ev, makeSub, otherSubmitter, owner } from '../engine/workflow/fixture.ts';
import { currentAnswersHash } from '../engine/workflow/state.ts';
import { signOffHash, type WorkflowSubmission } from '../engine/workflow/index.ts';
import { aiProvenanceLabel, projectForSubmitter, type ProjectableAttachment, type SubmitterView } from './index.ts';
import { INNOVATION_DEFINITION } from '../definitions/seed/innovation.ts';
import { IT_REQUEST_DEFINITION } from '../definitions/seed/itRequest.ts';
import type { HistoryEvent } from '../ports/models.ts';
import { requesterListFields } from './requesterFields.ts';

const AT = '2026-03-01T00:00:00.000Z';
const SHIPPED = [INNOVATION_DEFINITION, IT_REQUEST_DEFINITION];
const person = (name: string) => ({ oid: `oid-${name}`, name });

const result = (domain: string, label: string, over: Partial<DomainRoutingResult>): DomainRoutingResult => ({
  domain,
  domainLabel: label,
  mode: 'computed',
  pass: 1,
  computed: 'routed',
  reason: 'HIDE-COMPUTED-REASON',
  trace: [{ op: 'isTrue', result: true, actual: 'HIDE-TRACE', path: [] }],
  missingFacts: ['HIDE-MISSING-FACT'],
  factLabels: ['HIDE-FACT-LABEL'],
  final: true,
  finalReason: 'SHOW-ROUTE-REASON',
  ...over,
});

const attachments: ProjectableAttachment[] = [
  {
    id: 'a1',
    blobKey: 'HIDE-BLOBKEY-1',
    displayName: 'SHOW-ATT-STAFF.pdf',
    contentType: 'application/pdf',
    size: 10,
    status: 'clean',
    uploadedBy: person('SHOW-STAFF-UPLOADER'),
    uploadedAt: AT,
  },
  { id: 'a2', blobKey: 'HIDE-BLOBKEY-2', displayName: 'SHOW-BLOCKED.pdf', contentType: 'application/pdf', size: 10, status: 'infected', uploadedBy: owner, uploadedAt: AT },
  {
    id: 'a3',
    blobKey: 'HIDE-BLOBKEY-3',
    displayName: 'HIDE-STILL-UPLOADING.pdf',
    contentType: 'application/pdf',
    size: 10,
    status: 'uploading',
    uploadedBy: owner,
    uploadedAt: AT,
  },
];

const history = [
  ev({ id: 'h1', action: 'submit', actor: person('SHOW-ACTOR-OWNER'), reason: 'SHOW-TRANS-REASON', detail: { reasonVisibleToSubmitter: true, secret: 'HIDE-EVENT-DETAIL' } }),
  ev({ id: 'h2', action: 'backToTriage', actor: person('SHOW-ACTOR-BA'), reason: 'HIDE-TRANS-REASON-FLAGGED', detail: { reasonVisibleToSubmitter: false } }),
  ev({ id: 'h3', action: 'aiGenerate', visibility: 'staff', actor: person('HIDE-STAFF-ACTOR'), reason: 'HIDE-STAFF-REASON' }),
  ev({ id: 'h4', action: 'withdrawSignOff', domain: 'security', actor: person('SHOW-ACTOR-REV'), reason: 'SHOW-WITHDRAW-EVENT-REASON' }),
  ev({ id: 'h5', action: 'exportedByOther', visibility: 'staff', actor: person('HIDE-EXPORTER') }),
  ev({ id: 'h6', action: 'assign', actor: person('SHOW-ACTOR-ASSIGN'), reason: 'HIDE-UNKNOWN-ACTION-REASON' }),
];

/** The signed-off review gets the hash of these very answers, as a real sign-off has, so it stands. */
function rich(patch: Partial<WorkflowSubmission> = {}): WorkflowSubmission {
  const sub = richFields(patch);
  return { ...sub, domainReviews: sub.domainReviews.map((r) => (r.answersHash === 'HIDE-HASH' ? { ...r, answersHash: currentAnswersHash(def, sub) } : r)) };
}

function richFields(patch: Partial<WorkflowSubmission>): WorkflowSubmission {
  return makeSub({
    stage: 'assessment',
    reference: 'SHOW-REF-0001',
    title: 'SHOW-TITLE',
    assignee: { oid: 'oid-asg', name: 'SHOW-ASSIGNEE' },
    submitter: { oid: owner.oid, name: 'SHOW-OWNER-NAME', email: 'HIDE-OWNER-EMAIL@x.test' },
    answers: {
      'basics.title': 'SHOW-R1-TITLE',
      'basics.usesAI': true,
      'basics.involvesPHI': false,
      // staff working values, not committed
      'fact.a': false,
      'r3.note': 'HIDE-STAFF-TYPING',
      'gov.body': 'HIDE-GOV-WORKING',
      'fu.1': 'SHOW-FU-ANSWER',
      'fu.2': 'HIDE-FU-APPROVED-ANSWER',
    },
    visibleAnswers: {
      'fact.a': { value: true, publishedAt: AT },
      'r3.note': { value: 'SHOW-R3-COMMITTED', publishedAt: AT },
    },
    answerMeta: {
      'basics.title': { source: 'ai', pendingPublish: false },
      'r3.note': { source: 'HIDE-META-SOURCE', pendingPublish: true },
    },
    extra: { aiJob: 'HIDE-AIJOB', aiScoreDraft: 'HIDE-AI-SCORE-DRAFT', suggestions: ['HIDE-SUGGESTION'] },
    routing: {
      computedAt: AT,
      results: [
        result('security', 'Security', { finalReason: 'SHOW-ROUTE-REASON-SEC' }),
        result('legal', 'Legal', { final: false, computed: 'notRouted', finalReason: 'SHOW-ROUTE-REASON-LEGAL (override: SHOW-OVERRIDE-REASON)' }),
        result('data', 'Data', { finalReason: 'SHOW-ROUTE-REASON-DATA' }),
        result('security2', 'Undecided', { final: null, computed: 'undetermined', finalReason: 'HIDE-UNDETERMINED-REASON' }),
      ],
    },
    manualDecisions: { legal: { routed: false, reason: 'HIDE-RAW-MANUAL' } },
    overrides: { legal: { routed: false, reason: 'HIDE-RAW-OVERRIDE' } },
    misrouteFlags: [
      {
        id: 'f1',
        domain: 'legal',
        reason: 'SHOW-FLAG-REASON',
        by: person('x'),
        at: AT,
        status: 'resolved',
        resolution: { kind: 'keep', reason: 'SHOW-FLAG-RESOLUTION', by: person('y'), at: AT },
      },
      { id: 'f2', domain: 'security', reason: 'HIDE-OPEN-FLAG-REASON', by: person('z'), at: AT, status: 'open' },
    ],
    followUps: [
      { id: 'fu.1', label: 'SHOW-FU-LABEL-SENT', type: 'longText', status: 'answered' },
      { id: 'fu.2', label: 'HIDE-FU-LABEL-APPROVED', type: 'longText', status: 'approved' },
      { id: 'fu.3', label: 'HIDE-FU-LABEL-WITHDRAWN', type: 'longText', status: 'withdrawn' },
      { id: 'fu.4', label: 'SHOW-FU-LABEL-UNANSWERED', type: 'yesNo', status: 'sent' },
    ],
    infoRequest: { message: 'SHOW-INFO-MESSAGE', askedQuestionIds: ['basics.title'], followUpIds: ['fu.1', 'fu.4'], by: person('SHOW-INFO-BY'), at: AT },
    disqualification: { reason: 'SHOW-DQ-REASON', by: person('d'), at: AT },
    committeeSummary: { text: 'SHOW-SUMMARY-CONFIRMED', confirmedBy: 'SHOW-CONFIRMER', confirmedAt: AT },
    domainReviews: [
      {
        domain: 'security',
        status: 'signedOff',
        openedAt: AT,
        signedOffBy: 'SHOW-REVIEWER',
        signedOffByOid: 'HIDE-REVIEWER-OID',
        signedOffAt: AT,
        comment: 'SHOW-SIGNOFF-COMMENT',
        answersHash: 'HIDE-HASH',
        assignee: { oid: 'o', name: 'HIDE-REVIEW-ASSIGNEE', at: AT },
        assessment: { score: 4, rationale: 'SHOW-RATIONALE', rubricId: 'sec-sample', confirmedBy: 'rev' },
      },
      {
        domain: 'data',
        status: 'awaiting',
        openedAt: AT,
        withdrawal: { reason: 'SHOW-WITHDRAWAL-REASON', by: person('w'), at: AT },
        assessment: { score: 2, rationale: 'HIDE-DRAFT-RATIONALE', rubricId: 'sec-sample' },
      },
    ],
    ...patch,
  });
}

const project = (sub: WorkflowSubmission, opts: { history?: typeof history; attachments?: ProjectableAttachment[] } = {}) => {
  const r = projectForSubmitter(def, owner, { submission: sub, history: opts.history ?? history, attachments: opts.attachments ?? attachments });
  if (!r.ok) throw new Error(r.reasons.join());
  return r.view;
};

/** Every string anywhere in the projected object, including keys. */
function deepStrings(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => deepStrings(x, out));
  else if (v !== null && typeof v === 'object')
    for (const [k, x] of Object.entries(v)) {
      out.push(k);
      deepStrings(x, out);
    }
  return out;
}
const markers = (view: unknown, prefix: string) =>
  deepStrings(view)
    .join('\n')
    .match(new RegExp(`${prefix}[A-Za-z0-9_-]*`, 'g')) ?? [];
const has = (view: unknown, s: string) => deepStrings(view).some((x) => x.includes(s));

describe('Submitter projection: shown', () => {
  const view = project(rich());

  it('shows every marker seeded for a "shown" row', () => {
    const expected = [
      'SHOW-REF-0001',
      'SHOW-TITLE',
      'SHOW-OWNER-NAME',
      'SHOW-ASSIGNEE',
      'Next after assessment',
      'SHOW-R1-TITLE',
      'SHOW-R3-COMMITTED',
      'SHOW-ROUTE-REASON-SEC',
      'SHOW-ROUTE-REASON-LEGAL',
      'SHOW-OVERRIDE-REASON',
      'SHOW-FLAG-REASON',
      'SHOW-FLAG-RESOLUTION',
      'SHOW-INFO-MESSAGE',
      'SHOW-INFO-BY',
      'SHOW-FU-LABEL-SENT',
      'SHOW-FU-LABEL-UNANSWERED',
      'SHOW-FU-ANSWER',
      'Drafted with AI and checked by the analyst',
      'SHOW-DQ-REASON',
      'SHOW-TRANS-REASON',
      'SHOW-ACTOR-OWNER',
      'SHOW-ACTOR-BA',
      'SHOW-WITHDRAW-EVENT-REASON',
      'SHOW-REVIEWER',
      'SHOW-SIGNOFF-COMMENT',
      'SHOW-WITHDRAWAL-REASON',
      'SHOW-RATIONALE',
      'Sample rubric',
      'SHOW-SUMMARY-CONFIRMED',
      'SHOW-ATT-STAFF.pdf',
      'SHOW-BLOCKED.pdf',
      'SHOW-STAFF-UPLOADER',
    ];
    for (const m of expected) expect(has(view, m), m).toBe(true);
  });

  it('shows the provenance of an accepted AI suggestion (an older record with no recorded outcome reads as accepted)', () => {
    expect(view.answers['basics.title']).toMatchObject({ value: 'SHOW-R1-TITLE', provenance: 'Suggested by AI, accepted by you' });
  });

  it('shows "edited by you" for an AI answer the person edited, and nothing for an answer that is not AI-sourced', () => {
    const edited = project(rich({ answerMeta: { 'basics.title': { source: 'ai', aiDecision: 'edited' }, 'basics.usesAI': { source: 'carriedConfirmed' } } }));
    expect(edited.answers['basics.title']).toMatchObject({ provenance: 'Suggested by AI, edited by you' });
    expect(edited.answers['basics.usesAI']).not.toHaveProperty('provenance');
    const accepted = project(rich({ answerMeta: { 'basics.title': { source: 'ai', aiDecision: 'accepted' } } }));
    expect(accepted.answers['basics.title']).toMatchObject({ provenance: 'Suggested by AI, accepted by you' });
    const none = project(rich({ answerMeta: {} }));
    expect(none.answers['basics.title']).not.toHaveProperty('provenance');
  });

  it("shows the BA's committed value, not the working value, for a staff question", () => {
    expect(view.answers['r3.note']?.value).toBe('SHOW-R3-COMMITTED');
    expect(view.answers['fact.a']?.value).toBe(true);
  });

  it('routing lists decided domains only, with the reason and without traces', () => {
    expect(view.routing.map((r) => [r.domain, r.routed])).toEqual([
      ['security', true],
      ['legal', false],
      ['data', true],
    ]);
    expect(Object.keys(view.routing[0]!).sort()).toEqual(['domain', 'label', 'reason', 'routed']);
  });

  it('an AI-added domain carries the fixed reason and the quotes only; never the AI sentence, criterion, confidence or job (D-81)', () => {
    const ai = {
      jobId: 'HIDE-JOB',
      criterionId: 'HIDE-CRIT-ID',
      criterionText: 'HIDE-CRIT-TEXT',
      evidence: [
        { quote: 'SHOW-QUOTE-1', sourceQuestionId: 'q', sourceLabel: 'HIDE-SRC-LABEL' },
        { quote: 'SHOW-QUOTE-2', sourceQuestionId: 'q', sourceLabel: 'HIDE-SRC-LABEL' },
      ],
      inference: 'HIDE-INFERENCE',
      confidence: 'strong' as const,
    };
    const sub = rich({
      routing: {
        computedAt: AT,
        results: [result('data', 'Data', { finalReason: 'HIDE-ENGINE-TEXT', override: { routed: true, reason: 'HIDE-OVERRIDE-REASON', by: 'AI assistant', source: 'ai', ai } })],
      },
    });
    const v = project(sub);
    expect(v.routing).toEqual([{ domain: 'data', label: 'Data', routed: true, reason: 'Added automatically by AI.', addedByAi: true, quotes: ['SHOW-QUOTE-1', 'SHOW-QUOTE-2'] }]);
    expect(JSON.stringify(v)).not.toMatch(/HIDE-(JOB|CRIT|INFERENCE|SRC|ENGINE|OVERRIDE)|confidence|strong/);
  });

  it('every action a requester can be sent in the history has words, never the raw action', () => {
    // The actions written with visibility "all": started, sign-off and its withdrawal, undo, AI add and removal of a domain, a waiver and its undoing,
    // and every step of the workflow (its own label).
    const actions = ['created', 'signOff', 'withdrawSignOff', 'undo', 'routing.aiAdded', 'routing.removed', 'door.waived', 'door.unwaived'];
    const events = actions.map((action, n) => ev({ id: `x${n}`, action, domain: 'security', actor: person('Someone') }));
    const v = projectForSubmitter(def, owner, { submission: rich(), history: events, attachments: [] });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    for (const h of v.view.history) {
      expect(h.label, `the words for "${h.action}"`).not.toBe(h.action);
      expect(h.label).not.toMatch(/[a-z][A-Z]|\./);
    }
    // A workflow step is worded by its own transition, in every definition that ships.
    for (const d of SHIPPED) for (const t of d.workflow.transitions) expect(t.label, `step ${t.id}`).not.toBe(t.id);
    expect(v.view.history.find((h) => h.action === 'signOff')?.label).toBe('Security signed off');
  });

  it('a routed domain says whether a person decided it: `byDecision` is there for a hand decision or an override, and not for a rule', () => {
    const decision = { routed: true, reason: 'Needed for the data feed.', by: 'Bea Lin', at: AT, source: 'person' } as never;
    const sub = rich({
      routing: {
        computedAt: AT,
        results: [result('data', 'Data', {}), result('legal', 'Legal', { mode: 'manual', manualDecision: decision }), result('security', 'Security', { override: decision })],
      },
    });
    const by = Object.fromEntries(project(sub).routing.map((r) => [r.domain, r.byDecision === true]));
    expect(by).toEqual({ data: false, legal: true, security: true });
  });

  describe('earlier rounds of "ask for more information" (D-101)', () => {
    const asked = (id: string, at: string, message: string, by = 'Bea Lin') => ({ message, askedQuestionIds: ['basics.title'], followUpIds: [], by: person(by), at, id });
    /** The event of an ask. `before` is what the step replaced; staff material is planted beside it. */
    const ask = (id: string, at: string, before: object | undefined, over: Partial<HistoryEvent> = {}) =>
      ev({
        id,
        at,
        action: 'requestInfo',
        detail: { transitionId: 'requestInfo', before: { routing: { HIDE: 'HIDE-ROUTING' }, ...before } },
        ...over,
      });
    const answered = (id: string, at: string) => ev({ id, at, action: 'respondInfo' });
    const earlier = (events: HistoryEvent[]) => {
      const r = projectForSubmitter(def, owner, { submission: rich(), history: events, attachments: [] });
      if (!r.ok) throw new Error('refused');
      return r.view.earlierInfo;
    };
    const round1 = { infoRequest: asked('x', '2026-02-01T00:00:00.000Z', 'Which units?'), infoReply: { answers: { 'info.response': 'Med-surg first.' } } };

    it('a second ask lists the first question and the reply, with who asked and when', () => {
      const list = earlier([ask('a1', '2026-02-01T00:00:00.000Z', undefined), answered('r1', '2026-02-02T00:00:00.000Z'), ask('a2', '2026-02-03T00:00:00.000Z', round1)]);
      expect(list).toEqual([
        { question: 'Which units?', askedBy: 'Bea Lin', askedAt: '2026-02-01T00:00:00.000Z', reply: 'Med-surg first.', repliedAt: '2026-02-02T00:00:00.000Z' },
      ]);
    });

    it('three rounds list two, oldest first', () => {
      const round2 = { infoRequest: asked('y', '2026-02-03T00:00:00.000Z', 'And the title?'), infoReply: { answers: { 'info.response': 'The title is fine.' } } };
      const list = earlier([
        ask('a1', '2026-02-01T00:00:00.000Z', undefined),
        answered('r1', '2026-02-02T00:00:00.000Z'),
        ask('a2', '2026-02-03T00:00:00.000Z', round1),
        answered('r2', '2026-02-04T00:00:00.000Z'),
        ask('a3', '2026-02-05T00:00:00.000Z', round2),
      ]);
      expect(list?.map((r) => [r.question, r.reply])).toEqual([
        ['Which units?', 'Med-surg first.'],
        ['And the title?', 'The title is fine.'],
      ]);
    });

    it('an undone second ask is not listed as earlier; nothing at all with one round, or with an old event that has no `before`', () => {
      const undone = [
        ask('a1', '2026-02-01T00:00:00.000Z', undefined),
        answered('r1', '2026-02-02T00:00:00.000Z'),
        ask('a2', '2026-02-03T00:00:00.000Z', round1),
        ev({ id: 'u1', at: '2026-02-03T01:00:00.000Z', action: 'undo', detail: { undoes: 'a2' } }),
      ];
      expect(earlier(undone)).toBeUndefined();
      expect(earlier([ask('a1', '2026-02-01T00:00:00.000Z', undefined)])).toBeUndefined();
      expect(earlier([ev({ id: 'old', action: 'requestInfo', detail: { transitionId: 'requestInfo' } })])).toBeUndefined();
    });

    it('a question asked before the reply came lists the question alone', () => {
      const unanswered = { infoRequest: asked('x', '2026-02-01T00:00:00.000Z', 'Which units?') };
      expect(earlier([ask('a2', '2026-02-03T00:00:00.000Z', unanswered)])).toEqual([{ question: 'Which units?', askedBy: 'Bea Lin', askedAt: '2026-02-01T00:00:00.000Z' }]);
    });

    it.each([
      ['untouched', undefined],
      ['corrected privately', { 'info.response': { pendingPublish: true } }],
      ['corrected and shared', { 'info.response': { pendingPublish: false } }],
    ])('a reply %s: what they read of it after the second ask is what they read of it the moment before', (_n, meta) => {
      const now = { ...rich(), answers: { ...rich().answers, 'info.response': 'Med-surg first.' } as Record<string, string>, ...(meta ? { answerMeta: meta } : {}) };
      const view = (s: typeof now, history: HistoryEvent[]) => {
        const r = projectForSubmitter(def, owner, { submission: s, history, attachments: [] });
        if (!r.ok) throw new Error('refused');
        return r.view;
      };
      const before = view(now, []).answers['info.response']?.value;
      expect(before).toBe('Med-surg first.');
      const rest = Object.fromEntries(Object.entries(now.answers).filter(([q]) => q !== 'info.response'));
      const afterwards = view({ ...now, answers: rest }, [
        ask('a2', '2026-02-03T00:00:00.000Z', {
          infoRequest: asked('x', '2026-02-01T00:00:00.000Z', 'Which units?'),
          infoReply: { answers: { 'info.response': now.answers['info.response'] }, ...(meta ? { meta } : {}) },
        }),
      ]);
      expect(afterwards.earlierInfo?.[0]?.reply).toBe(before);
      expect(JSON.stringify(afterwards)).not.toContain('pendingPublish');
    });

    it('sends only the question, the asker, the times and the reply: nothing else of the event', () => {
      const r = projectForSubmitter(def, owner, {
        submission: rich(),
        history: [ask('a2', '2026-02-03T00:00:00.000Z', { ...round1, followUps: 'HIDE-DRAFT', note: 'HIDE-NOTE' })],
        attachments: [],
      });
      expect(JSON.stringify(r.ok ? r.view : r)).not.toMatch(/HIDE-ROUTING|HIDE-DRAFT|HIDE-NOTE/);
    });
  });

  it('the history label of an AI add names the domain and carries no detail', () => {
    const v = projectForSubmitter(def, owner, {
      submission: rich(),
      history: [ev({ id: 'ai1', action: 'routing.aiAdded', domain: 'security', actor: person('AI assistant'), detail: { criterionId: 'HIDE-CRIT', confidence: 'plain' } })],
      attachments: [],
    });
    if (!v.ok) throw new Error('not ok');
    expect(v.view.history[0]).toMatchObject({ label: 'IT domain added automatically by AI: Security' });
    expect(JSON.stringify(v.view.history)).not.toMatch(/HIDE-CRIT|confidence/);
  });

  it('infected files are shown as blocked and never downloadable; uploads in progress are not listed', () => {
    const blocked = view.attachments.find((a) => a.id === 'a2')!;
    expect(blocked).toMatchObject({ blocked: true, downloadable: false, status: 'infected' });
    expect(view.attachments.find((a) => a.id === 'a1')).toMatchObject({ blocked: false, downloadable: true });
    expect(view.attachments.some((a) => a.id === 'a3')).toBe(false);
  });

  it('the stage strip marks done, current and upcoming', () => {
    const s = Object.fromEntries(view.stageStrip.map((x) => [x.id, x.state]));
    expect(s['draft']).toBe('done');
    expect(s['assessment']).toBe('current');
    expect(s['governance']).toBe('upcoming');
  });

  it('shows domain review status, reviewer, date, comment and withdrawal reason', () => {
    const sec = view.domainReviews.find((r) => r.domain === 'security')!;
    expect(sec).toMatchObject({ status: 'signedOff', reviewer: 'SHOW-REVIEWER', signedOffAt: AT, comment: 'SHOW-SIGNOFF-COMMENT' });
    expect(view.domainReviews.find((r) => r.domain === 'data')).toMatchObject({ status: 'awaiting', withdrawalReason: 'SHOW-WITHDRAWAL-REASON' });
  });
});

describe('Submitter projection: withheld (deep scan for seeded HIDE markers)', () => {
  it('says whether the IT domains can work on it now', () => {
    const at = (stage: string) => project(rich({ stage })).domainWork;
    expect([at('domainReview'), at('triage'), at('moreInfo'), at('withdrawn')]).toEqual(['open', 'paused', 'paused', 'ended']);
  });

  it('contains no HIDE marker anywhere, keys included', () => {
    const view = project(rich());
    expect(markers(view, 'HIDE-')).toEqual([]);
  });

  it('keeps the working value of uncommitted staff typing out', () => {
    expect(project(rich()).answers['r3.note']?.value).not.toBe('HIDE-STAFF-TYPING');
  });

  it('a staff question never committed is absent, not blank', () => {
    const v = project(rich({ visibleAnswers: {} }));
    expect(v.answers['r3.note']).toBeUndefined();
    expect(v.answers['fact.a']).toBeUndefined();
    expect(markers(v, 'HIDE-')).toEqual([]);
  });

  it('an unconfirmed committee summary is withheld; a confirmed one shown', () => {
    const draft = project(rich({ committeeSummary: { text: 'HIDE-SUMMARY-DRAFT' } }));
    expect(draft.committeeSummary).toBeUndefined();
    expect(markers(draft, 'HIDE-')).toEqual([]);
  });

  it('an unconfirmed score is withheld and a score without confirmedBy never leaks its number', () => {
    const v = project(rich());
    expect(v.scores.map((s) => s.domain)).toEqual(['security']);
  });

  it('open misroute flags are hidden until resolved, then shown with their resolution (D-46)', () => {
    const open = { id: 'f9', domain: 'security', reason: 'HIDE-NEW-FLAG', by: person('q'), at: AT, status: 'open' as const };
    const v = project(rich({ misrouteFlags: [open] }));
    expect(v.resolvedMisrouteFlags).toEqual([]);
    expect(markers(v, 'HIDE-')).toEqual([]);
    const resolved = {
      ...open,
      reason: 'SHOW-NOW-RESOLVED',
      status: 'resolved' as const,
      resolution: { kind: 'remove' as const, reason: 'SHOW-REMOVED', by: person('r'), at: AT },
    };
    const v2 = project(rich({ misrouteFlags: [resolved] }));
    expect(has(v2, 'SHOW-NOW-RESOLVED') && has(v2, 'SHOW-REMOVED')).toBe(true);
  });

  it('follow-ups that are pending, approved, rejected or withdrawn are staff-only (D-40)', () => {
    const v = project(rich());
    expect(v.infoRequest?.followUps.map((f) => f.id)).toEqual(['fu.1', 'fu.4']);
  });

  it('finding 4: only the current information request\u2019s follow-ups are for answering; answered earlier ones are listed apart, read-only, and not asked again', () => {
    const earlier = { id: 'fu.0', label: 'SHOW-FU-EARLIER', type: 'longText' as const, status: 'answered' as const };
    const base = rich();
    const v = project(rich({ followUps: [earlier, ...base.followUps], answers: { ...base.answers, 'fu.0': 'SHOW-EARLIER-ANSWER' } }));
    expect(v.infoRequest?.followUps.map((f) => f.id)).toEqual(['fu.1', 'fu.4']);
    expect(v.infoRequest?.answeredEarlier).toEqual([expect.objectContaining({ id: 'fu.0', label: 'SHOW-FU-EARLIER', answer: 'SHOW-EARLIER-ANSWER' })]);
    // Nothing else leaks into it: an approved or withdrawn follow-up is never listed.
    expect(JSON.stringify(v.infoRequest?.answeredEarlier)).not.toContain('HIDE-');
    // No earlier round: the list is empty (and the key present, so the screen need not guess).
    expect(project(rich()).infoRequest?.answeredEarlier).toEqual([]);
  });

  it('a transition reason is shown only when reasonVisibleToSubmitter, and an unknown action never shows one', () => {
    const v = project(rich());
    const byId = Object.fromEntries(v.history.map((h) => [h.id, h]));
    expect(byId['h1']?.reason).toBe('SHOW-TRANS-REASON');
    expect(byId['h2']).toBeDefined();
    expect(byId['h2']?.reason).toBeUndefined();
    expect(byId['h6']?.reason).toBeUndefined();
    expect(byId['h3']).toBeUndefined();
    expect(byId['h5']).toBeUndefined();
  });

  it('a transition with no snapshot falls back to the definition flag (data, not code)', () => {
    const d2 = {
      ...def,
      workflow: { ...def.workflow, transitions: def.workflow.transitions.map((t) => (t.id === 'requestInfo' ? { ...t, reasonVisibleToSubmitter: false } : t)) },
    };
    const events = [ev({ id: 'x1', action: 'requestInfo', reason: 'HIDE-DEF-FLAG' }), ev({ id: 'x2', action: 'startAssessment', reason: 'SHOW-DEF-FLAG' })];
    const r = projectForSubmitter(d2, owner, { submission: rich(), history: events, attachments: [] });
    if (!r.ok) throw new Error('x');
    expect(has(r.view, 'HIDE-DEF-FLAG')).toBe(false);
    expect(has(r.view, 'SHOW-DEF-FLAG')).toBe(true);
  });

  it('hidden (excluded) answers are not shown even if committed', () => {
    const v = project(
      rich({
        stage: 'decided',
        visibleAnswers: {
          'gov.body': { value: 'DEC', publishedAt: AT },
          'gov.decision': { value: 'approved', publishedAt: AT },
          'gov.conditions': { value: 'HIDE-HIDDEN-ANSWER', publishedAt: AT },
        },
      }),
      { history: [...history, ev({ id: 'd1', action: 'recordDecision', at: '2026-04-01T00:00:00.000Z', toStage: 'decided' })] },
    );
    expect(markers(v, 'HIDE-')).toEqual([]);
    expect(v.decision?.answers['gov.decision']).toBe('approved');
  });

  it('the governance decision appears only once it is recorded', () => {
    const gov = { 'gov.body': { value: 'SHOW-GOV-BODY', publishedAt: AT }, 'gov.decision': { value: 'HIDE-GOV-EARLY', publishedAt: AT } };
    const early = project(rich({ stage: 'governance', visibleAnswers: gov }));
    expect(early.decision).toBeUndefined();
    expect(markers(early, 'HIDE-')).toEqual([]);
    expect(has(early, 'SHOW-GOV-BODY')).toBe(false);
    const done = project(rich({ stage: 'decided', visibleAnswers: gov }), {
      history: [...history, ev({ id: 'd1', action: 'recordDecision', at: '2026-04-01T00:00:00.000Z', toStage: 'decided' })],
    });
    expect(done.decision?.answers['gov.body']).toBe('SHOW-GOV-BODY');
  });

  it('a reopened request hides the earlier decision again', () => {
    const gov = { 'gov.body': { value: 'SHOW-GOV-BODY', publishedAt: AT } };
    const v = project(rich({ stage: 'assessment', visibleAnswers: gov }), { history: [ev({ id: 'd1', action: 'recordDecision', toStage: 'decided' })] });
    expect(v.decision).toBeUndefined();
  });

  it('R7: a request reopened and then disqualified does not show the old decision', () => {
    const gov = { 'gov.body': { value: 'SHOW-GOV-BODY', publishedAt: AT } };
    const trail = [
      ev({ id: 'd1', action: 'recordDecision', at: '2026-04-01T00:00:00.000Z', fromStage: 'governance', toStage: 'decided' }),
      ev({ id: 'd2', action: 'reopen', at: '2026-04-02T00:00:00.000Z', fromStage: 'decided', toStage: 'assessment' }),
      ev({ id: 'd3', action: 'disqualify', at: '2026-04-03T00:00:00.000Z', fromStage: 'assessment', toStage: 'disqualified' }),
    ];
    expect(project(rich({ stage: 'disqualified', visibleAnswers: gov }), { history: trail }).decision).toBeUndefined();
    expect(project(rich({ stage: 'decided', visibleAnswers: gov }), { history: [...trail.slice(0, 1)] }).decision?.answers['gov.body']).toBe('SHOW-GOV-BODY');
    // decided, reopened, sent on and decided again: the latest decision counts
    const again = [...trail.slice(0, 2), ev({ id: 'd4', action: 'recordDecision', at: '2026-04-05T00:00:00.000Z', fromStage: 'governance', toStage: 'decided' })];
    expect(project(rich({ stage: 'decided', visibleAnswers: gov }), { history: again }).decision?.answers['gov.body']).toBe('SHOW-GOV-BODY');
  });

  it('B9: a confirmed score of a removed domain (closed, not routed) is not shown to the requester; a routed one still is', () => {
    const closed = '2026-04-01T00:00:00.000Z';
    const sub = rich({
      domainReviews: [
        { ...rich().domainReviews[0]!, closedAt: closed },
        {
          domain: 'legal',
          status: 'signedOff',
          openedAt: AT,
          closedAt: closed,
          assessment: { score: 1, rationale: 'HIDE-REMOVED-SCORE', rubricId: 'sec-sample', confirmedBy: 'rev' },
        },
      ],
    });
    const v = project(sub);
    expect(v.scores.map((x) => x.domain)).toEqual(['security']);
    expect(has(v, 'HIDE-REMOVED-SCORE')).toBe(false);
  });

  it('R4: after the decision closes the reviews, the requester still reads each domain sign-off and comment (D-10); a removed domain is not listed', () => {
    const closed = '2026-04-01T00:00:00.000Z';
    const sub = rich({
      stage: 'decided',
      domainReviews: [
        { ...rich().domainReviews[0]!, closedAt: closed },
        { domain: 'legal', status: 'awaiting', openedAt: AT, closedAt: closed },
      ],
    });
    const v = project(sub, { history: [ev({ id: 'd1', action: 'recordDecision', at: closed, toStage: 'decided' })] });
    expect(v.domainReviews.map((r) => r.domain)).toEqual(['security']);
    expect(v.domainReviews[0]).toMatchObject({ status: 'signedOff', comment: 'SHOW-SIGNOFF-COMMENT' });
  });

  it('is built field by field: an unknown property on the aggregate cannot reach the output', () => {
    const sneaky = { ...rich(), brandNew: 'HIDE-FUTURE-FIELD' } as WorkflowSubmission;
    expect(markers(project(sneaky), 'HIDE-')).toEqual([]);
  });
});

describe('Submitter projection: who may see it', () => {
  it('another person gets FORBIDDEN, not a projection', () => {
    const r = projectForSubmitter(def, otherSubmitter, { submission: rich(), history, attachments });
    expect(r).toMatchObject({ ok: false, code: 'FORBIDDEN' });
  });

  it('staff are not given the owner projection by this function (they read the full record)', () => {
    for (const a of [ba, admin]) expect(projectForSubmitter(def, a, { submission: rich(), history, attachments }).ok).toBe(false);
  });

  it('the owner who is also a BA still gets the projection', () => {
    expect(projectForSubmitter(def, { ...ba, oid: owner.oid }, { submission: rich(), history, attachments }).ok).toBe(true);
  });
});

describe('aiProvenanceLabel', () => {
  it('has a second-person label for the owner and a third-person one for staff, for each outcome', () => {
    expect(aiProvenanceLabel({ source: 'ai', aiDecision: 'accepted' }, 'submitter')).toBe('Suggested by AI, accepted by you');
    expect(aiProvenanceLabel({ source: 'ai', aiDecision: 'edited' }, 'submitter')).toBe('Suggested by AI, edited by you');
    expect(aiProvenanceLabel({ source: 'ai', aiDecision: 'accepted' }, 'staff')).toBe('Suggested by AI, accepted by the submitter');
    expect(aiProvenanceLabel({ source: 'ai', aiDecision: 'edited' }, 'staff')).toBe('Suggested by AI, edited by the submitter');
    expect(aiProvenanceLabel({ source: 'ai' }, 'staff')).toBe('Suggested by AI, accepted by the submitter');
  });

  it('is undefined for an answer that did not come from AI', () => {
    expect(aiProvenanceLabel(undefined, 'staff')).toBeUndefined();
    expect(aiProvenanceLabel({ source: 'carriedConfirmed' }, 'submitter')).toBeUndefined();
    expect(aiProvenanceLabel({}, 'staff')).toBeUndefined();
  });
});

// S20 (ARCH-all-screens ADR-S8, D-100): the opening date of a review, who has the request in governance, and the short facts of a row on Home.
const GOV_AT = '2026-03-10T00:00:00.000Z';
const toGov = (body: unknown = 'DEC', over = {}) =>
  ev({ id: 'g1', action: 'toGovernance', fromStage: 'domainReview', toStage: 'governance', at: GOV_AT, detail: { governanceBodyId: body }, ...over });
const govDef = {
  ...def,
  questions: def.questions.map((q) =>
    q.id === 'gov.body'
      ? {
          ...q,
          options: [
            { id: 'DEC', label: 'Data Executive Committee' },
            { id: 'EAC', label: 'EAC' },
          ],
        }
      : q,
  ),
};
const see = (sub: WorkflowSubmission, events: ReturnType<typeof ev>[], d = govDef): SubmitterView => {
  const r = projectForSubmitter(d, owner, { submission: sub, history: events, attachments: [] });
  if (!r.ok) throw new Error(r.reasons.join());
  return r.view;
};
const inGov = (patch: Partial<WorkflowSubmission> = {}) => makeSub({ stage: 'governance', stageEnteredAt: GOV_AT, answers: { 'gov.body': 'DEC' }, ...patch });

describe('When each IT domain was asked (S20)', () => {
  it('each review carries the date it was opened', () => {
    expect(project(rich()).domainReviews.map((r) => [r.domain, r.openedAt])).toEqual([
      ['security', AT],
      ['data', AT],
    ]);
  });
});

describe('Which governance body has the request (D-100)', () => {
  it('names the body, by its label, while the request is in governance', () => {
    expect(see(inGov(), [toGov()]).governanceBody).toBe('Data Executive Committee');
  });

  it('a body the coordinator is only typing is not told; one they shared in this round is', () => {
    const typed = inGov({ answers: { 'gov.body': 'EAC' }, answerMeta: { 'gov.body': { pendingPublish: true } } });
    expect(see(typed, [toGov()]).governanceBody).toBe('Data Executive Committee');
    const shared = inGov({ answers: { 'gov.body': 'EAC' }, visibleAnswers: { 'gov.body': { value: 'EAC', publishedAt: '2026-03-11T00:00:00.000Z' } } });
    expect(see(shared, [toGov()]).governanceBody).toBe('EAC');
  });

  it('back in governance after a reopen, the body of the old decision is not told', () => {
    const again = inGov({
      visibleAnswers: { 'gov.body': { value: 'EAC', publishedAt: '2026-02-01T00:00:00.000Z' }, 'gov.decision': { value: 'approved', publishedAt: '2026-02-01T00:00:00.000Z' } },
    });
    const old = toGov('EAC', { id: 'g0', at: '2026-01-20T00:00:00.000Z' });
    const view = see(again, [old, toGov()]);
    expect(view.governanceBody).toBe('Data Executive Committee');
    expect(view).not.toHaveProperty('decision');
    expect(deepStrings(view)).not.toContain('approved');
  });

  it('a move recorded without the body falls back to the stored one, never to unshared typing', () => {
    expect(see(inGov(), [toGov(null)]).governanceBody).toBe('Data Executive Committee');
    expect(see(inGov({ answerMeta: { 'gov.body': { pendingPublish: true } } }), [toGov(null)])).not.toHaveProperty('governanceBody');
  });

  it('is absent when no body was chosen, or when the pinned definition does not know it', () => {
    expect(see(inGov({ answers: {} }), [toGov(null)])).not.toHaveProperty('governanceBody');
    expect(see(inGov({ answers: { 'gov.body': 'HIDE-X' } }), [toGov('HIDE-X')])).not.toHaveProperty('governanceBody');
  });

  it.each(['draft', 'triage', 'moreInfo', 'assessment', 'domainReview', 'decided', 'disqualified', 'withdrawn'])('is absent in %s, whatever is stored', (stage) => {
    expect(see(inGov({ stage, visibleAnswers: { 'gov.body': { value: 'DEC', publishedAt: AT } } }), [toGov()])).not.toHaveProperty('governanceBody');
  });
});

describe('The short facts of a row on Home (S20)', () => {
  const dateDef = {
    ...govDef,
    questions: [...govDef.questions, { ...def.questions[0]!, id: 'gov.date', type: 'date' as const, label: 'When' }, { ...def.questions[0]!, id: 'gov.notes', label: 'Notes' }],
    views: def.views.map((v) => (v.id === 'governanceDecision' ? { ...v, questionIds: [...v.questionIds, 'gov.date', 'gov.notes'] } : v)),
  };
  const values = { 'gov.body': 'DEC', 'gov.decision': 'approved', 'gov.date': '2026-03-31', 'gov.notes': 'HIDE-NOTES' };
  const decidedSub = (over: Partial<WorkflowSubmission> = {}) =>
    makeSub({ stage: 'decided', answers: values, visibleAnswers: Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value, publishedAt: AT }])), ...over });
  const recorded = ev({ id: 'd1', action: 'recordDecision', fromStage: 'governance', toStage: 'decided', at: '2026-03-31T00:00:00.000Z' });
  const row = (sub: WorkflowSubmission, events: ReturnType<typeof ev>[]) => requesterListFields(dateDef, see(sub, events, dateDef));

  it('a recorded decision: the outcome and the body by their labels, the date, and nothing else of the form', () => {
    expect(row(decidedSub(), [recorded])).toEqual({ decision: { outcome: 'Approved', body: 'Data Executive Committee', on: '2026-03-31' } });
  });

  it('no decision while it is only filled in, and none after a reopen or a later "not taken forward"', () => {
    expect(row(decidedSub({ stage: 'governance' }), [toGov()])).toEqual({ governanceBody: 'Data Executive Committee' });
    expect(row(decidedSub({ stage: 'assessment' }), [recorded])).toEqual({});
    expect(row(decidedSub({ stage: 'disqualified' }), [recorded, ev({ id: 'd2', action: 'disqualify', toStage: 'disqualified', at: '2026-04-02T00:00:00.000Z' })])).toEqual({});
  });

  it('counts the questions asked, only while the requester has them', () => {
    const asked = {
      infoRequest: { message: 'm', askedQuestionIds: ['basics.title', 'basics.title'], followUpIds: ['fu.4'], by: person('b'), at: AT },
      followUps: [{ id: 'fu.4', label: 'l', type: 'yesNo' as const, status: 'sent' as const }],
    };
    expect(row(makeSub({ stage: 'moreInfo', ...asked }), [])).toEqual({ askedBy: 'b', questionCount: 2 });
    expect(row(makeSub({ stage: 'triage', ...asked }), [])).toEqual({});
    expect(row(makeSub({ stage: 'moreInfo', infoRequest: { ...asked.infoRequest, askedQuestionIds: [], followUpIds: [] } }), [])).toEqual({ askedBy: 'b' });
  });

  it('counts the IT domains by state, from what the request page shows, and not once the request has ended', () => {
    const routing = {
      computedAt: AT,
      results: [result('security', 'Security', {}), result('data', 'Data', {}), result('legal', 'Legal', {}), result('ai', 'AI', {}), result('x', 'Out', { final: false })],
    };
    const domainReviews: WorkflowSubmission['domainReviews'] = [
      { domain: 'security', status: 'signedOff', openedAt: AT, signedOffAt: AT, signedOffBy: 'r', answersHash: currentAnswersHash(def, makeSub()) },
      { domain: 'data', status: 'awaiting', openedAt: AT },
      { domain: 'legal', status: 'needsReReview', openedAt: AT },
      { domain: 'ai', status: 'awaiting', openedAt: AT },
      { domain: 'x', status: 'awaiting', openedAt: AT, closedAt: AT },
    ];
    const view = see(makeSub({ stage: 'domainReview', routing, domainReviews }), []);
    expect(requesterListFields(def, view)).toEqual({ progress: { signedOff: 1, working: 0, waiting: 2, again: 1 } });
    const item = (domain: string, state: 'inProgress' | 'complete', nothingSaved?: true) => ({
      requirementId: domain,
      domain,
      label: domain,
      state,
      reason: '',
      ...(nothingSaved ? { nothingSaved } : {}),
    });
    expect(requesterListFields(def, { ...view, doors: [item('data', 'inProgress'), item('ai', 'complete', true)] }).progress).toEqual({
      signedOff: 1,
      working: 1,
      waiting: 1,
      again: 1,
    });
    expect(requesterListFields(def, { ...view, stage: { id: 'disqualified', label: '' } })).toEqual({});
    expect(requesterListFields(def, see(makeSub({ stage: 'triage', routing }), []))).toEqual({});
  });
});

describe('A sign-off made against other answers (S20 review, point A)', () => {
  const signed = (patch: Partial<WorkflowSubmission> = {}, hash = true): WorkflowSubmission => {
    const sub = makeSub({ stage: 'domainReview', ...patch });
    const answersHash = hash ? currentAnswersHash(def, sub) : undefined;
    return {
      ...sub,
      domainReviews: [
        { domain: 'security', status: 'signedOff', openedAt: AT, signedOffAt: AT, signedOffBy: 'SHOW-REVIEWER', comment: 'SHOW-COMMENT', ...(answersHash ? { answersHash } : {}) },
      ],
    };
  };
  const corrected = (sub: WorkflowSubmission): WorkflowSubmission => ({ ...sub, answers: { ...sub.answers, 'basics.title': 'A corrected title' } });

  it('stands while the answers are the ones it was made against', () => {
    expect(see(signed(), [], def).domainReviews[0]).toEqual({
      domain: 'security',
      label: 'Security',
      status: 'signedOff',
      openedAt: AT,
      reviewer: 'SHOW-REVIEWER',
      signedOffAt: AT,
      comment: 'SHOW-COMMENT',
    });
  });

  it('needs another look after a correction: the state only, and the row on Home counts it as such', () => {
    const view = see(corrected(signed()), [], def);
    expect(view.domainReviews[0]).toEqual({ domain: 'security', label: 'Security', status: 'needsReReview', openedAt: AT });
    expect(requesterListFields(def, view).progress).toEqual({ signedOff: 0, working: 0, waiting: 0, again: 1 });
    expect(JSON.stringify(view)).not.toContain(signed().domainReviews[0]!.answersHash);
  });

  it('with no stored hash it does not stand (the strict rule staff have)', () => {
    expect(see(signed({}, false), [], def).domainReviews[0]!.status).toBe('needsReReview');
  });

  it('in governance it is judged too; a decided request keeps the sign-offs as they were at the decision', () => {
    expect(see(corrected(signed({ stage: 'governance' })), [], def).domainReviews[0]!.status).toBe('needsReReview');
    expect(see(corrected(signed({ stage: 'decided' })), [], def).domainReviews[0]).toMatchObject({ status: 'signedOff', comment: 'SHOW-COMMENT' });
  });

  it('with domain questions it is judged with the answers of the domain; without them it is left as stored, never guessed', () => {
    const settings = { responsible: ['reviewer'], openIn: ['domainReview'], blocks: { signOff: true, transitionIds: [] }, appliesWhen: 'always', submitterSees: 'status' };
    const doorDef = {
      ...def,
      doorRequirements: [
        { kind: 'questions', id: 'security.q', domain: 'security', label: 'S', purpose: 'p', status: 'active', settings, contact: null, source: 's', viewId: 'round2' },
      ],
    } as unknown as typeof def;
    const input = { doorAnswers: { answers: {}, answerMeta: {}, visibleAnswers: {}, answerRevs: {}, version: 0 }, progress: [], snapshots: [], taggedAttachments: [] };
    const base = signed();
    const sub = { ...base, domainReviews: base.domainReviews.map((r) => ({ ...r, answersHash: signOffHash(doorDef, base, 'security', input) })) };
    const status = (x: WorkflowSubmission, reviewDoors?: typeof input) => {
      const r = projectForSubmitter(doorDef, owner, { submission: x, history: [], attachments: [], reviewDoors });
      return r.ok ? [r.view.domainReviews[0]!.status, 'doors' in r.view] : r;
    };
    expect(status(sub, input)).toEqual(['signedOff', false]);
    expect(status(corrected(sub), input)).toEqual(['needsReReview', false]);
    expect(status(corrected(sub))).toEqual(['signedOff', false]);
  });

  // D-41: staff typing that is not marked answered is private, so it may not show through the state of a sign-off.
  const typed = (sub: WorkflowSubmission, q: string, value: string | boolean): WorkflowSubmission => ({
    ...sub,
    answers: { ...sub.answers, [q]: value },
    answerMeta: { ...sub.answerMeta, [q]: { pendingPublish: true } },
  });
  const marked = (sub: WorkflowSubmission, q: string): WorkflowSubmission => {
    const { [q]: _p, ...answerMeta } = sub.answerMeta ?? {};
    void _p;
    return { ...sub, answerMeta, visibleAnswers: { ...sub.visibleAnswers, [q]: { value: sub.answers[q]!, publishedAt: AT } } };
  };
  const stateOf = (sub: WorkflowSubmission): string => see(sub, [], def).domainReviews[0]!.status;
  const shared = signed({ answers: { ...makeSub().answers, 'fact.a': true }, visibleAnswers: { 'fact.a': { value: true, publishedAt: AT } } });

  it.each([
    ['typed over a shared answer', 'fact.a', false],
    ['never shared', 'r3.note', 'HIDE-TYPING'],
  ] as const)('a private answer changes nothing until it is marked answered: %s', (_name, q, value) => {
    const now = typed(shared, q, value);
    expect(see(now, [], def)).toEqual(see(shared, [], def));
    expect(requesterListFields(def, see(now, [], def)).progress).toEqual({ signedOff: 1, working: 0, waiting: 0, again: 0 });
    expect(stateOf(marked(now, q))).toBe('needsReReview');
  });

  it('several private answers at once, and one that was cleared, change nothing either', () => {
    const { 'fact.a': _gone, ...answers } = shared.answers;
    void _gone;
    const now = typed({ ...shared, answers, answerMeta: { 'fact.a': { pendingPublish: true } } }, 'r3.note', 'HIDE-TYPING');
    expect(stateOf(now)).toBe('signedOff');
  });

  it('a sign-off made while an answer was private stands, and still stands once that answer is marked answered', () => {
    const over = signed(typed(shared, 'r3.note', 'HIDE-TYPING'));
    expect(stateOf(over)).toBe('signedOff');
    expect(stateOf(marked(over, 'r3.note'))).toBe('signedOff');
  });

  it('known limit: a sign-off made on private typing that is then typed on asks for another look, because what it was made on is kept only as a hash', () => {
    const over = signed(typed(shared, 'r3.note', 'HIDE-TYPING'));
    expect(stateOf(typed(over, 'r3.note', 'HIDE-TYPING, longer'))).toBe('needsReReview');
    expect(stateOf(typed(over, 'fact.a', false))).toBe('needsReReview');
  });

  it("a change to the requester's own answer still counts, with or without private answers beside it, also when it is an unshared correction", () => {
    expect(stateOf(typed(corrected(shared), 'r3.note', 'HIDE-TYPING'))).toBe('needsReReview');
    expect(stateOf(typed(shared, 'basics.title', 'A corrected title'))).toBe('needsReReview');
    // Corrected and shared before the sign-off, corrected again without sharing after it: the requester reads the new value of their own answer.
    const before = shared.answers['basics.title'] ?? 'A title';
    const once = signed({ answers: { ...shared.answers, 'basics.title': before }, visibleAnswers: { 'basics.title': { value: before, publishedAt: AT } } });
    expect(stateOf(once)).toBe('signedOff');
    expect(stateOf(typed(once, 'basics.title', 'A corrected title'))).toBe('needsReReview');
  });

  it('a private answer of the domain itself changes nothing until it is marked answered', () => {
    const settings = {
      responsible: ['reviewer', 'submitter'],
      openIn: ['domainReview'],
      blocks: { signOff: true, transitionIds: [] },
      appliesWhen: 'always',
      submitterSees: 'statusAndContent',
    };
    const doorDef = {
      ...def,
      questions: [...def.questions, { ...def.questions.find((x) => x.id === 'r3.note')!, id: 'sec.note', scope: 'door' }],
      views: [...def.views, { ...def.views[0]!, id: 'secView', questionIds: ['sec.note'] }],
      doorRequirements: [
        { kind: 'questions', id: 'security.q', domain: 'security', label: 'S', purpose: 'p', status: 'active', settings, contact: null, source: 's', viewId: 'secView' },
      ],
    } as unknown as typeof def;
    const input = (value: string, pending: boolean, published?: string) => ({
      doorAnswers: {
        answers: { 'sec.note': value },
        answerMeta: pending ? { 'sec.note': { pendingPublish: true } } : {},
        visibleAnswers: published ? { 'sec.note': { value: published, publishedAt: AT } } : {},
        answerRevs: {},
        version: 0,
      },
      progress: [],
      snapshots: [],
      taggedAttachments: [],
    });
    const base = signed();
    const sub = { ...base, domainReviews: base.domainReviews.map((r) => ({ ...r, answersHash: signOffHash(doorDef, base, 'security', input('one', false, 'one')) })) };
    const status = (reviewDoors: ReturnType<typeof input>, x: WorkflowSubmission = sub) => {
      const r = projectForSubmitter(doorDef, owner, { submission: x, history: [], attachments: [], reviewDoors });
      return r.ok ? r.view.domainReviews[0]!.status : r;
    };
    expect(status(input('HIDE-TWO', true, 'one'))).toBe('signedOff');
    expect(status(input('HIDE-TWO', true, 'one'), typed(sub, 'r3.note', 'HIDE-TYPING'))).toBe('signedOff');
    expect(status(input('two', false, 'two'))).toBe('needsReReview');
  });

  it.each(['decided', 'disqualified', 'withdrawn'])('a request that has ended (%s) keeps the sign-offs as stored', (stage) => {
    const now = corrected(signed({ stage }));
    expect(see(now, [], def).domainReviews[0]).toMatchObject({ status: 'signedOff', reviewer: 'SHOW-REVIEWER', comment: 'SHOW-COMMENT' });
    const again = { ...now, domainReviews: now.domainReviews.map((r) => ({ ...r, status: 'needsReReview' as const })) };
    expect(stateOf(again)).toBe('needsReReview');
  });
});

describe('Since when the request is in its stage, and who asked', () => {
  it('the page carries the date the stage was entered', () => {
    expect(see(inGov(), [toGov()]).stageEnteredAt).toBe(GOV_AT);
  });

  it('a row names who asked only while more is asked, also when only a message was sent', () => {
    const infoRequest = { message: 'm', askedQuestionIds: [], followUpIds: [], by: person('Bea Lin'), at: AT };
    const row = (stage: string, asked = true) => requesterListFields(def, see(makeSub({ stage, ...(asked ? { infoRequest } : {}) }), [], def));
    expect(row('moreInfo')).toEqual({ askedBy: 'Bea Lin' });
    expect(row('moreInfo', false)).toEqual({});
    for (const stage of def.workflow.stages.map((s) => s.id).filter((s) => s !== 'moreInfo')) expect(row(stage), stage).not.toHaveProperty('askedBy');
  });
});
