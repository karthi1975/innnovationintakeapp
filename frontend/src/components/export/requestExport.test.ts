/**
 * A request PDF contains exactly what that person's screen projection contains (D-47, D17). These test the document
 * definition: headings, text and tables, never PDF bytes.
 */
import type { DocumentSnapshotView, DoorRequirementView, DoorsOverview } from '@intake/shared/api/doors';
import type { Definition } from '@intake/shared/definitions/types';
import type { SubmitterView } from '@intake/shared/policy/project';
import { describe, expect, it } from 'vitest';
import { footerText, headingsOf, textOf } from '../../test/pdfText.ts';
import type { PinnedDefinition } from '../../services/typesService.ts';
import { requirementView } from '../../test/fakeDoorsApi.ts';
import { DOMAIN_PROGRESS_EMPTY, domainProgress, domainProgressHeading } from '../submission/domainProgress.ts';
import { HOLDER_DOMAINS, HOLDER_INTAKE, HOLDER_YOU, holderOf } from '../submission/holder.ts';
import { longDate } from './pdfCommon.ts';
import { requestPdfDefinition, staffRequestExport, submitterRequestExport } from './requestExport.ts';

const definition = {
  sections: [],
  questions: [
    { id: 'basics.title', label: 'What is the idea called?', type: 'shortText' },
    { id: 'strat.problem', label: 'What problem does it solve?', type: 'longText' },
    { id: 'sec.vendor', label: 'Which vendor?', type: 'shortText' },
    { id: 'rec.note', label: 'Analyst note', type: 'longText' },
  ],
  views: [{ id: 'round1', title: 'Your idea', questionIds: ['basics.title', 'strat.problem'] }],
} as unknown as PinnedDefinition;

const view = (over: Partial<SubmitterView> = {}): SubmitterView => ({
  id: 'R1',
  reference: 'INN-2026-0007',
  title: 'Shorter waits',
  typeId: 'innovation',
  stage: { id: 'domainReview', label: 'In domain review' },
  stageEnteredAt: '2026-01-03T00:00:00.000Z',
  whatHappensNext: 'Each IT domain reviews it.',
  stageStrip: [],
  owner: { name: 'Sam Ortiz' },
  answers: { 'basics.title': { value: 'Shorter waits' }, 'strat.problem': { value: 'People wait too long.' } },
  routing: [{ domain: 'security', label: 'Security', routed: true, reason: 'It stores data.' }],
  resolvedMisrouteFlags: [],
  domainReviews: [{ domain: 'security', label: 'Security', status: 'signedOff', reviewer: 'Dana Cho', signedOffAt: '2026-02-01T10:00:00.000Z', comment: 'Fine.' }],
  scores: [{ domain: 'security', label: 'Security', score: 4, scaleMax: 5, confirmedBy: 'Security reviewer', rationale: 'Low risk.', rubricLabel: 'Sample rubric' }],
  committeeSummary: 'A confirmed summary.',
  attachments: [
    {
      id: 'a1',
      displayName: 'plan.pdf',
      contentType: 'application/pdf',
      size: 10,
      status: 'clean',
      statusLabel: 'Checked: no virus found',
      uploadedBy: 'You',
      uploadedAt: '2026-01-01T00:00:00.000Z',
      blocked: false,
      downloadable: true,
    },
  ],
  history: [{ id: 'h1', at: '2026-01-02T00:00:00.000Z', actor: 'Sam Ortiz', action: 'submit', label: 'Sent the request' }],
  ...over,
});
const meta = { reference: 'INN-2026-0007', requestTitle: 'Shorter waits', sample: false, exportedBy: 'Sam Ortiz', exportedOn: '2026-03-10T09:00:00.000Z' };
const textFor = (v: SubmitterView): string => textOf(requestPdfDefinition(submitterRequestExport(v, definition, 'Innovation'), meta)).join('\n');

describe('an IT domain the AI added, in the PDF (D-81)', () => {
  const aiView = view({
    routing: [
      { domain: 'security', label: 'Security', routed: true, reason: 'It stores data.' },
      {
        domain: 'ai',
        label: 'AI',
        routed: true,
        reason: 'Added automatically by AI.',
        addedByAi: true,
        quotes: ['an assistant that reads each referral'],
        ...({ inference: 'SECRET-AI-SENTENCE', criterionText: 'SECRET-CRITERION' } as object),
      },
    ],
  });
  it('writes the same "Why:" line as the page, with the requester\'s own quote, and none of the AI\'s words', () => {
    const t = textFor(aiView);
    expect(t).toContain('Why: Added automatically by AI. Your request says “an assistant that reads each referral”.');
    expect(t).not.toContain('SECRET');
  });
  it("is the same row as the page's list", () => {
    const row = domainProgress({ routing: aiView.routing, reviews: aiView.domainReviews }).rows.find((r) => r.key === 'ai');
    expect(row?.why).toBe('Added automatically by AI. Your request says “an assistant that reads each referral”.');
  });
});

describe('a submitter request PDF', () => {
  it('has a title, one level-1 heading and level-2 sections in screen order, with question labels as the headings of answers', () => {
    const def = requestPdfDefinition(submitterRequestExport(view(), definition, 'Innovation'), meta);
    expect(def.info?.title).toBe('Request INN-2026-0007: Shorter waits');
    expect(def.tagged).toBe(true);
    const h = headingsOf(def);
    expect(h[0]).toEqual({ level: 1, text: 'INN-2026-0007 Shorter waits' });
    expect(h.slice(1).every((x) => x.level === 2)).toBe(true);
    expect(h.map((x) => x.text)).toEqual(expect.arrayContaining(['Where your request is', 'Your answers', 'Scores', 'Summary for the committee']));
    const t = textOf(def);
    expect(t).toEqual(expect.arrayContaining(['What problem does it solve?', 'People wait too long.']));
  });

  it('has the confirmed scores and the confirmed summary, and says "Sample" for a sample rubric', () => {
    const t = textFor(view());
    expect(t).toContain('Security: 4 of 5 (Sample rubric)');
    expect(t).toContain('Low risk.');
    expect(t).toContain('A confirmed summary.');
    const def = requestPdfDefinition(submitterRequestExport(view(), definition, 'Innovation'), { ...meta, sample: true });
    expect(textOf(def).join('\n')).toMatch(/Sample: /);
  });

  it('holds no draft, no staff note and no other IT domain content: only what the projection carries', () => {
    const spoiled = {
      ...view(),
      // These are not on a submitter projection; if an adapter ever read them they would show up.
      draftScore: { score: 1, rationale: 'DRAFT-SENTINEL' },
      staffNotes: 'STAFF-NOTE-SENTINEL',
      committeeSummaryDraft: 'DRAFT-SUMMARY-SENTINEL',
    } as unknown as SubmitterView;
    const t = textFor(spoiled);
    for (const s of ['DRAFT-SENTINEL', 'STAFF-NOTE-SENTINEL', 'DRAFT-SUMMARY-SENTINEL']) expect(t).not.toContain(s);
    // And it is the same text as the clean projection: nothing outside the projection changes the file.
    expect(t).toBe(textFor(view()));
  });

  it('shows without a score, summary or sign-off what the screen says instead', () => {
    const t = textFor(view({ scores: [], committeeSummary: undefined as never, domainReviews: [] }));
    expect(t).toContain('No confirmed score yet.');
    expect(t).not.toContain('It has not been written yet.');
    expect(t).not.toContain('Summary for the committee');
    expect(t).not.toMatch(/Sample/);
  });

  it('IT domain content follows what the projection allows: status only, or status and committed content', () => {
    const doors: NonNullable<SubmitterView['doors']> = [
      { requirementId: 'sec.status', domain: 'security', label: 'Security questions', state: 'inProgress', reason: 'The analyst is answering.' },
      {
        requirementId: 'sec.full',
        domain: 'security',
        label: 'Vendor review',
        state: 'complete',
        reason: '',
        content: {
          answers: { 'sec.vendor': 'Acme' },
          document: {
            seq: 1,
            issuedAt: '2026-02-02T00:00:00.000Z',
            model: { title: 'Lean Business Case', missingSectionIds: [], sections: [{ id: 'p', heading: 'Problem', empty: false, blocks: [{ kind: 'text', text: 'LBC-BODY' }] }] },
          },
        },
      },
    ];
    const t = textFor(view({ doors }));
    expect(t).toContain('Security questions');
    expect(t).toContain('The analyst is answering.');
    expect(t).toContain('Which vendor?');
    expect(t).toContain('Acme');
    expect(t).toContain('LBC-BODY');
    expect(t).toContain('Version 1');
    const noContent = textFor(view({ doors: [doors[0]!] }));
    expect(noContent).not.toContain('Acme');
    expect(noContent).not.toContain('LBC-BODY');
  });

  it('lists the files the person may see: name, status in words and kind of document (never "No files." when there are some)', () => {
    // The shape is the real response's: `SubmitterView['attachments']`, as `buildResponse` fills it (backend/test/attachments/submitterFiles.suite.ts proves that side).
    const files: SubmitterView['attachments'] = [
      {
        id: 'a1',
        displayName: 'plan.pdf',
        contentType: 'application/pdf',
        size: 10,
        status: 'clean',
        statusLabel: 'Checked: no virus found',
        uploadedBy: 'You',
        uploadedAt: '2026-01-01T00:00:00.000Z',
        blocked: false,
        downloadable: true,
      },
      {
        id: 'a2',
        displayName: 'quote.xlsx',
        contentType: 'application/vnd.ms-excel',
        size: 10,
        status: 'scanning',
        statusLabel: 'Being checked for viruses',
        documentKind: 'The quote',
        uploadedBy: 'Business analyst',
        uploadedAt: '2026-01-01T00:00:00.000Z',
        blocked: false,
        downloadable: false,
      },
      {
        id: 'a3',
        displayName: 'A file was removed',
        contentType: 'application/pdf',
        size: 10,
        status: 'removed',
        statusLabel: 'A file was removed',
        uploadedBy: 'You',
        uploadedAt: '2026-01-01T00:00:00.000Z',
        blocked: false,
        downloadable: false,
        removedAt: '2026-01-05T00:00:00.000Z',
      },
    ];
    const t = textFor(view({ attachments: files }));
    expect(t).not.toContain('No files.');
    expect(t).toContain('plan.pdf');
    expect(t).toContain('Checked: no virus found');
    expect(t).toContain('quote.xlsx');
    expect(t).toContain('Being checked for viruses');
    expect(t).toContain('The quote');
    expect(t).toContain('A file was removed');
    expect(textFor(view({ attachments: [] }))).toContain('No files.');
  });

  it('says the scale from the response, who confirmed it as a role, and that the answers changed after it was confirmed', () => {
    const t = textFor(
      view({
        scores: [
          {
            domain: 'security',
            label: 'Security',
            score: 8,
            scaleMax: 10,
            confirmedBy: 'Security reviewer',
            rationale: 'Low risk.',
            outdated: true,
            outdatedLabel: 'Confirmed before the answers changed',
          },
        ],
        committeeSummary: 'S.',
        committeeSummaryOutdated: true,
        committeeSummaryOutdatedLabel: 'Confirmed before the answers changed',
      }),
    );
    expect(t).toContain('Security: 8 of 10');
    expect(t).not.toContain('of 5');
    expect(t).toContain('Security reviewer');
    expect(t.match(/Confirmed before the answers changed/g)).toHaveLength(2);
  });

  it('has the University footer', () => {
    const def = requestPdfDefinition(submitterRequestExport(view(), definition, 'Innovation'), meta);
    expect(footerText(def)).toContain('Exported by Sam Ortiz on March 10, 2026; handle according to University policy');
  });
});

describe('a staff request PDF', () => {
  const def = {
    questions: definition.questions,
    domains: [
      { id: 'security', label: 'Security' },
      { id: 'legal', label: 'Legal' },
    ],
    rubrics: [{ id: 'r', status: 'approved', scale: { min: 1, max: 10 }, criteria: [] }],
    views: [
      { id: 'round1', title: 'Your idea', questionIds: ['basics.title', 'strat.problem'] },
      { id: 'triage', title: 'Triage', questionIds: ['rec.note'] },
    ],
    workflow: { stages: [{ id: 'draft', kind: 'draft', editable: [{ viewId: 'round1', roles: ['submitter'] }] }] },
  } as unknown as Definition;
  const record = {
    id: 'R1',
    reference: 'INN-2026-0007',
    title: 'Shorter waits',
    submitter: { oid: 'o', name: 'Sam Ortiz' },
    answers: { 'basics.title': 'Shorter waits', 'strat.problem': 'People wait too long.', 'rec.note': 'Analyst saw this.' },
    domainReviews: [
      {
        domain: 'security',
        status: 'signedOff',
        signedOffBy: 'Dana Cho',
        comment: 'Fine.',
        assessment: { score: 4, rationale: 'Low risk.', rubricId: 'r', confirmedBy: 'Dana Cho' },
      },
      { domain: 'legal', status: 'awaiting', assessment: { score: 2, rationale: 'DRAFT-NEVER-SHOWN', rubricId: 'r' } },
    ],
    committeeSummary: { text: 'The confirmed summary text.', confirmedBy: 'Bea Lin' },
  } as never;
  const snap: DocumentSnapshotView = {
    requirementId: 'lbc',
    seq: 3,
    issuedBy: 'x',
    issuedAt: '2026-03-04T15:00:00.000Z',
    definitionVersion: 1,
    sourceHash: 'h',
    missingSectionIds: [],
    model: { title: 'Lean Business Case', missingSectionIds: [], sections: [{ id: 'p', heading: 'Problem', empty: false, blocks: [{ kind: 'text', text: 'ISSUED-BODY' }] }] },
  };
  const overview: DoorsOverview = {
    submissionId: 'R1',
    audience: 'staff',
    requirements: [
      requirementView({
        requirementId: 'lbc',
        kind: 'producedDocument',
        label: 'Lean Business Case',
        state: 'complete',
        latestSnapshot: { requirementId: 'lbc', seq: 3, issuedBy: 'x', issuedAt: snap.issuedAt, definitionVersion: 1, sourceHash: 'h', missingSectionIds: [] },
      }) as DoorRequirementView,
    ],
    answers: { 'sec.vendor': 'Acme' },
    answerRevs: {},
    answersVersion: 1,
  };
  const routing = { rows: [{ domain: 'security', label: 'Security', routed: true, reason: 'It stores data.' }] } as never;

  it('has the request, the answers by label, routing, IT domain work and the latest issued snapshot', () => {
    const ex = staffRequestExport({
      record,
      definition: def,
      typeLabel: 'Innovation',
      stageLabel: 'In domain review',
      assignee: 'Bea Lin',
      routing,
      doors: overview,
      snapshots: [snap],
    });
    const d = requestPdfDefinition(ex, { ...meta, exportedBy: 'Bea Lin' });
    const t = textOf(d).join('\n');
    expect(headingsOf(d)[0]).toEqual({ level: 1, text: 'INN-2026-0007 Shorter waits' });
    for (const s of [
      'What problem does it solve?',
      'People wait too long.',
      'Analyst note',
      'Analyst saw this.',
      'It stores data.',
      'Lean Business Case',
      'ISSUED-BODY',
      'Version 3',
      'Which vendor?',
      'Acme',
    ])
      expect(t).toContain(s);
    expect(t).toContain('Security: 4 of 10');
  });

  it('has the confirmed scores and the confirmed committee summary, and never a draft', () => {
    const ex = staffRequestExport({ record, definition: def, typeLabel: 'Innovation', stageLabel: 'Governance', routing, snapshots: [] });
    const d = requestPdfDefinition(ex, { ...meta, exportedBy: 'Bea Lin' });
    const t = textOf(d).join('\n');
    expect(headingsOf(d).map((h) => h.text)).toEqual(expect.arrayContaining(['Scores', 'Summary for the committee']));
    expect(t).toContain('The confirmed summary text.');
    expect(t).toContain('Confirmed by Bea Lin');
    expect(t).toContain('Low risk.');
    expect(t).toContain('Confirmed by Dana Cho');
    expect(t).not.toContain('DRAFT-NEVER-SHOWN');
    const unconfirmed = staffRequestExport({
      record: { ...(record as object), committeeSummary: undefined } as never,
      definition: def,
      typeLabel: 'Innovation',
      stageLabel: 'Governance',
      routing,
      snapshots: [],
    });
    expect(textOf(requestPdfDefinition(unconfirmed, meta)).join('\n')).not.toContain('The confirmed summary text.');
  });

  it('says in words which confirmations the server found were made before the inputs changed, and only those', () => {
    const outdated = staffRequestExport({
      record,
      definition: def,
      typeLabel: 'Innovation',
      stageLabel: 'Governance',
      routing,
      snapshots: [],
      confirmedOutdated: { summary: true, domains: { security: true } },
    });
    const t = textOf(requestPdfDefinition(outdated, meta)).join('\n');
    expect(t.match(/Confirmed before the answers changed/g)).toHaveLength(2);
    const fresh = staffRequestExport({
      record,
      definition: def,
      typeLabel: 'Innovation',
      stageLabel: 'Governance',
      routing,
      snapshots: [],
      confirmedOutdated: { summary: false, domains: { security: false } },
    });
    expect(textOf(requestPdfDefinition(fresh, meta)).join('\n')).not.toContain('Confirmed before the answers changed');
  });
});

// D-77 / UX-STEP-AUDIT A7, A8: the file says the IT domains once, in the page's own words, and names who has it by the page's own rule.
describe('the PDF and the request page say the same thing', () => {
  const routing = [
    { domain: 'security', label: 'Security', routed: true, reason: 'It stores data.' },
    { domain: 'legal', label: 'Legal', routed: true, reason: 'There is a contract.' },
    { domain: 'ai', label: 'AI', routed: false, reason: 'No AI is used.' },
  ];
  const reviews: SubmitterView['domainReviews'] = [
    { domain: 'security', label: 'Security', status: 'signedOff', reviewer: 'Dana Cho', signedOffAt: '2026-02-01T10:00:00.000Z', comment: 'Fine.' },
    { domain: 'legal', label: 'Legal', status: 'awaiting', withdrawalReason: 'The contract changed.' },
  ];
  const sectionsOf = (v: SubmitterView) => submitterRequestExport(v, definition, 'Innovation').sections;

  it("has ONE list of IT domains under the page's heading, and neither of the two old headings", () => {
    const sections = sectionsOf(view({ routing, domainReviews: reviews }));
    const heading = domainProgressHeading(2, 1);
    expect(heading).toBe('IT domains working on this: 1 of 2 signed off');
    expect(sections.map((s) => s.heading)).toContain(heading);
    expect(sections.map((s) => s.heading)).not.toContain('Which IT domains are involved, and why');
    expect(sections.map((s) => s.heading)).not.toContain('Domain sign-offs');
    const t = textFor(view({ routing, domainReviews: reviews }));
    expect(t).toContain('Security: Signed off on February 1, 2026');
    expect(t).toContain('Why: It stores data.');
    expect(t).toContain('“Fine.”');
    expect(t).toContain('Legal: Not started');
    expect(t).toContain('Sign-off withdrawn: The contract changed.');
    expect(t).toContain('AI: Not involved');
    expect(t).toContain('No AI is used.');
  });

  it("is built by the same function as the page: the rows and the heading are the page's", () => {
    const { rows, total, signed } = domainProgress({ routing, reviews });
    const lines = sectionsOf(view({ routing, domainReviews: reviews })).find((s) => s.heading === domainProgressHeading(total, signed))!.lines;
    // The page says the day without this year; a PDF is kept, so its day always has the year.
    const said = (r: (typeof rows)[number]): string => (r.signed && r.signedOffAt ? `Signed off on ${longDate(r.signedOffAt)}` : r.status);
    for (const r of rows) expect(lines.some((l) => l.kind === 'field' && l.label === `${r.label}: ${said(r)}`)).toBe(true);
  });

  it('says what the page says while nothing is routed yet', () => {
    const sections = sectionsOf(view({ routing: [], domainReviews: [] }));
    const s = sections.find((x) => x.heading === 'IT domains working on this')!;
    expect(s.lines).toEqual([{ kind: 'text', text: DOMAIN_PROGRESS_EMPTY }]);
  });

  it("names who has it by the page's one rule: a named person, else the IT domains while any review is open, else the intake team", () => {
    const who = (v: SubmitterView): string => {
      const line = sectionsOf(v)[0]!.lines.find((l) => l.kind === 'field' && l.label === 'Who has it now');
      return line?.kind === 'field' ? line.text : '';
    };
    const stages = view().stage;
    expect(who(view({ stage: stages, assignee: { name: 'Bea Lin' }, domainReviews: reviews }))).toBe(
      holderOf(view({ assignee: { name: 'Bea Lin' }, domainReviews: reviews }), false),
    );
    expect(who(view({ domainReviews: reviews }))).toBe(HOLDER_DOMAINS);
    expect(who(view({ domainReviews: [reviews[0]!] }))).toBe(HOLDER_INTAKE);
    expect(who(view({ assignee: { name: 'Bea Lin' }, domainReviews: reviews }))).toBe('Bea Lin');
    const asked = { askedQuestionIds: [], message: 'x' } as never;
    expect(who(view({ stage: { id: 'moreInfo', label: 'More information' }, infoRequest: asked }))).toBe(HOLDER_YOU);
    // The server still sends the request for information after the reply: later stages are not "You".
    expect(who(view({ stage: { id: 'triage', label: 'With a business analyst' }, infoRequest: asked }))).toBe(HOLDER_INTAKE);
    expect(who(view({ infoRequest: asked, domainReviews: reviews }))).toBe(HOLDER_DOMAINS);
    // The old wording named the requester when nobody was assigned.
    expect(who(view({ domainReviews: reviews }))).not.toBe('Sam Ortiz');
  });

  it('what the owner may read stays as before: nothing outside the projection reaches the list', () => {
    const spoiled = {
      ...view({ routing, domainReviews: reviews }),
      staffNotes: 'STAFF-NOTE-SENTINEL',
      domainReviews: reviews.map((r) => ({ ...r, internalNote: 'INTERNAL-SENTINEL' })),
    } as unknown as SubmitterView;
    expect(textFor(spoiled)).not.toContain('SENTINEL');
  });

  describe('the staff file', () => {
    const def = {
      questions: definition.questions,
      domains: [
        { id: 'security', label: 'Security' },
        { id: 'legal', label: 'Legal' },
      ],
      rubrics: [],
      views: [{ id: 'round1', title: 'Your idea', questionIds: ['basics.title'] }],
      workflow: { stages: [{ id: 'draft', kind: 'draft', editable: [{ viewId: 'round1', roles: ['submitter'] }] }] },
    } as unknown as Definition;
    const record = {
      id: 'R1',
      reference: 'INN-2026-0007',
      title: 'Shorter waits',
      submitter: { oid: 'o', name: 'Sam Ortiz' },
      answers: { 'basics.title': 'Shorter waits' },
      domainReviews: [
        { domain: 'security', status: 'signedOff', signedOffBy: 'Dana Cho', signedOffAt: '2026-02-01T10:00:00.000Z', comment: 'Fine.' },
        { domain: 'legal', status: 'awaiting' },
      ],
    } as never;
    const staffRows = {
      rows: [
        { domain: 'security', label: 'Security', routed: true, reason: 'It stores data.' },
        { domain: 'legal', label: 'Legal', routed: true, reason: 'There is a contract.' },
        { domain: 'ai', label: 'AI', routed: false, reason: 'No AI is used.' },
        { domain: 'innovation', label: 'Innovation', routed: null, reason: '' },
      ],
    } as never;

    it('uses the same single list (and not "Routing" plus "Domain sign-offs"), and names the domains still undecided', () => {
      const ex = staffRequestExport({ record, definition: def, typeLabel: 'Innovation', stageLabel: 'In domain review', routing: staffRows, snapshots: [] });
      const headings = ex.sections.map((s) => s.heading);
      expect(headings).toContain('IT domains working on this: 1 of 2 signed off');
      expect(headings).not.toContain('Routing');
      expect(headings).not.toContain('Domain sign-offs');
      const t = textOf(requestPdfDefinition(ex, meta)).join('\n');
      expect(t).toContain('Security: Signed off on February 1, 2026');
      expect(t).toContain('Why: It stores data.');
      expect(t).toContain('Legal: Not started');
      expect(t).toContain('AI: Not involved');
      expect(t).toContain('Innovation: Not decided yet');
    });
  });
});

describe("the decision in the requester's PDF", () => {
  it("says a typed date in words, the same as the page and the coordinator's PDF", () => {
    const t = textFor(
      view({
        decision: {
          answers: { 'gov.date': '2026-12-24', 'gov.decision': 'approved' },
          fields: [
            { id: 'gov.decision', label: 'Decision', options: [{ id: 'approved', label: 'Approved' }] },
            { id: 'gov.date', label: 'Date of the decision' },
          ],
        },
      }),
    );
    expect(t).toContain('December 24, 2026');
    expect(t).not.toContain('2026-12-24');
    expect(t).toContain('Approved');
  });
});

describe('a decided or closed request does not say that somebody still has it, or that more is to come', () => {
  const sectionsOf = (v: SubmitterView) => submitterRequestExport(v, definition, 'IT request').sections;
  const decided = view({
    stage: { id: 'decided', label: 'Decided' },
    domainWork: 'ended',
    whatHappensNext: '',
    scores: [],
    noScores: true,
    committeeSummary: undefined as never,
    decision: { answers: { 'gov.decision': 'approved' }, fields: [{ id: 'gov.decision', label: 'Decision', options: [{ id: 'approved', label: 'Approved' }] }] },
  });

  it('the requester of a decided request: the decision, no holder, no empty "recorded", no Scores for a type without scores', () => {
    const headings = sectionsOf(decided).map((s) => s.heading);
    expect(headings).toContain('The decision');
    expect(headings).not.toContain('What the intake team recorded');
    expect(headings).not.toContain('Scores');
    const t = textFor(decided);
    expect(t).not.toContain('Who has it now');
    expect(t).not.toContain('Nothing yet.');
    expect(t).not.toContain('No confirmed score');
    expect(t).not.toContain('IT domains working on this');
    expect(t).toContain('IT domains on this request: 1 of 1 signed off');
  });

  it('a withdrawn request names no holder either, and says no IT domain was asked', () => {
    const t = textFor(view({ stage: { id: 'withdrawn', label: 'Withdrawn' }, domainWork: 'ended', routing: [], domainReviews: [] }));
    expect(t).not.toContain('Who has it now');
    expect(t).not.toContain(DOMAIN_PROGRESS_EMPTY);
    expect(t).toContain('No IT domain was asked.');
  });

  it('a type with scores that was closed without one says so, and not "yet"', () => {
    const t = textFor(view({ ...decided, noScores: undefined as never }));
    expect(t).toContain('No confirmed score.');
    expect(t).not.toContain('No confirmed score yet.');
  });

  it('an open request leaves the empty "recorded" part out too, and still says who has it', () => {
    const t = textFor(view());
    expect(t).not.toContain('What the intake team recorded');
    expect(t).toContain('Who has it now');
    expect(textFor(view({ answers: { ...view().answers, 'rec.note': { value: 'Seen.' } } }))).toContain('What the intake team recorded');
  });

  it('back with the intake coordinator: the intake team has it, not the IT domains that were asked', () => {
    const back = view({ stage: { id: 'triage', label: 'With the intake coordinator' }, domainWork: 'paused', domainReviews: [{ domain: 'security', label: 'Security', status: 'awaiting', openedAt: '2026-01-04T00:00:00.000Z' }] });
    const t = textFor(back);
    expect(t).toContain(HOLDER_INTAKE);
    expect(t).not.toContain(HOLDER_DOMAINS);
    expect(t).toContain('Security: Paused');
  });

  it('no copy says the domains are working on it before any was asked', () => {
    const t = textFor(view({ stage: { id: 'triage', label: 'With the intake coordinator' }, domainWork: 'paused', domainReviews: [] }));
    expect(t).toContain('IT domains on this request: 0 of 1 signed off');
    expect(t).toContain('Security: Not started');
  });

  it('a question after that: still paused; an ended request: not finished', () => {
    const domainReviews = [{ domain: 'security', label: 'Security', status: 'awaiting' as const, openedAt: '2026-01-04T00:00:00.000Z' }];
    const asked = textFor(view({ stage: { id: 'moreInfo', label: 'Waiting for you' }, domainWork: 'paused', domainReviews }));
    expect(asked).toContain('Security: Paused');
    expect(asked).not.toContain('IT domains working on this');
    const ended = textFor(view({ stage: { id: 'disqualified', label: 'Not taken forward' }, domainWork: 'ended', disqualification: { reason: 'x', at: '2026-01-05T00:00:00.000Z' }, domainReviews }));
    expect(ended).toContain('Security: Not finished');
    expect(ended).not.toContain('Not started');
  });

  describe('the staff file', () => {
    const def = (rubrics: unknown[]) =>
      ({
        questions: definition.questions,
        domains: [{ id: 'security', label: 'Security' }],
        rubrics,
        views: [{ id: 'round1', title: 'Your idea', questionIds: ['basics.title'] }],
        workflow: {
          stages: [
            { id: 'draft', kind: 'draft', editable: [{ viewId: 'round1', roles: ['submitter'] }] },
            { id: 'triage', kind: 'active', editable: [] },
            { id: 'domainReview', kind: 'active', signOffOpen: true, editable: [] },
            { id: 'decided', kind: 'terminal', editable: [] },
          ],
        },
      }) as unknown as Definition;
    const record = (stage: string, domainReviews: unknown[] = []) => ({ id: 'R1', reference: 'R', title: 'T', stage, submitter: { oid: 'o', name: 'Sam Ortiz' }, answers: { 'basics.title': 'T' }, domainReviews }) as never;
    const file = (stage: string, rubrics: unknown[], assignee?: string): string =>
      textOf(
        requestPdfDefinition(
          staffRequestExport({ record: record(stage), definition: def(rubrics), typeLabel: 'IT request', stageLabel: 'Decided', assignee, routing: { rows: [] } as never, snapshots: [] }),
          meta,
        ),
      ).join('\n');

    it('decided: nobody is waiting, nothing is "yet", and no Scores for a type without scores', () => {
      const t = file('decided', []);
      expect(t).not.toMatch(/Not assigned|Assigned to|\byet\b|Scores|Summary for the committee|working on this/);
      expect(file('decided', [], 'Bea Lin')).toContain('Was assigned to');
    });
    it('with the coordinator, before any domain was asked: not "working on this"', () => {
      const routing = { rows: [{ domain: 'security', label: 'Security', routed: true, reason: 'r' }] } as never;
      const ex = staffRequestExport({ record: record('triage'), definition: def([]), typeLabel: 'IT request', stageLabel: 'x', routing, snapshots: [] });
      expect(ex.sections.map((s) => s.heading)).toContain('IT domains on this request: 0 of 1 signed off');
    });
    it('an unsigned domain by the stage: paused, at work or not finished', () => {
      const said = (stage: string): string =>
        textOf(requestPdfDefinition(staffRequestExport({ record: record(stage, [{ domain: 'security', status: 'awaiting' }]), definition: def([]), typeLabel: 'IT request', stageLabel: stage, routing: { rows: [] } as never, snapshots: [] }), meta)).join('\n');
      expect(said('triage')).toContain('Security: Paused');
      expect(said('domainReview')).toContain('Security: Not started');
      expect(said('decided')).toContain('Security: Not finished');
    });
    it('an open request reads as before', () => {
      const t = file('triage', [{ id: 'r' }]);
      expect(t).toContain('Not assigned');
      expect(t).toContain('No confirmed score yet.');
      expect(t).toContain('It has not been written yet.');
    });
  });
});
