export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The nine example requests of the front-door seed profile (ARCH-intelligent-routing §7.5, ADR-R5; E8 and E9 wait for a governance decision, D-91). Each is made by driving the real
// use-cases as the person who does the step (draft, answers, send, door answers, sign-off, governance, decision), never by writing
// records, so every example is in a state the app can really reach. Earlier answers are filled in, so the next step needs its
// button and little typing. Everything is made up: no real people, systems or patients. Sponsors come from the approved sample list.
import { DOMAIN_SETS, IT_REQUEST_TYPE_ID } from '@intake/shared/definitions/seed/index';
import { answerChecks } from '@intake/shared/engine/checks/index';
import type { AnswerValue, DomainId, Question } from '@intake/shared/definitions/types';
import type { AuthContext } from '@intake/shared/ports/models';
import type { HandlerDeps } from '../../../http/types.ts';
import { getDoors, saveDoorAnswers } from '../../../usecases/doors/index.ts';
import { signOff } from '../../../usecases/review/index.ts';
import { createDraft, runTransition, saveAnswers } from '../../../usecases/submissions/index.ts';
import { sampleSponsorAnswer, type SampleSponsorKey } from '../sampleSponsors.ts';
import type { SeedContext, SeedScenario } from '../scenario.ts';
import { syntheticAnswer } from '../scenarios/synthetic.ts';

export type Answers = Record<string, AnswerValue>;
export type ExampleKey = 'E1' | 'E2' | 'E3' | 'E4' | 'E5' | 'E6' | 'E7' | 'E8' | 'E9';
export type ExampleOwner = 'sam-ortiz' | 'jamie-doe';

/** What a later task or test needs to find an example and to check what was seeded. */
export interface ExampleSpec {
  key: ExampleKey;
  title: string;
  /** Requester A is sam-ortiz, requester B is jamie-doe. */
  owner: ExampleOwner;
  /** The stage the seed leaves it in. */
  stage: 'draft' | 'domainReview' | 'decided' | 'triage' | 'governance';
  /** The domains the rules route it to (empty for a draft: nothing is routed until it is sent; see `E1_ROUTED_WHEN_SENT`). */
  routed: readonly DomainId[];
  /** The domains that have signed off. */
  signed: readonly DomainId[];
  /** The reference number, once sent (E1 has none until it is sent). */
  reference: string | null;
  /** The persona who does the next step. */
  nextStepBy: string;
}

const PHI_NO = 'no';
const sponsor = (key: SampleSponsorKey): AnswerValue => sampleSponsorAnswer(key);

// ── Part A and Part B answers ──

export interface PartA {
  title: string;
  narrative: string;
  sponsor: SampleSponsorKey;
  problem: string;
  beneficiaries: string;
  outcome: string;
  success: string;
  neededBy: string;
}

export const partA = (a: PartA): Answers => ({
  'basics.ideaNarrative': a.narrative,
  'basics.title': a.title,
  'strat.sponsor': sponsor(a.sponsor),
  'strat.problem': a.problem,
  'basics.beneficiaries': a.beneficiaries,
  'basics.expectedOutcome': a.outcome,
  'basics.successMeasure': a.success,
  'basics.neededBy': a.neededBy,
});

export const multi = (...selected: string[]): AnswerValue => ({ selected });

/** E1: the Part B answers still open when the example is left as a draft (Q4 to Q9), as the Director's example gives them. Sending routes 5 domains. */
export const E1_FINISH_ANSWERS: Answers = {
  'route.newDesign': 'yes',
  'route.nonPublicData': 'no',
  'route.application': 'yes',
  'route.applicationKinds': multi('newApp'),
  'route.newProduct': 'no',
  'route.usesAI': 'no',
  'route.safety': 'no',
  'route.effort': 'le80',
};
/** What E1 routes once it is finished and sent (checked in the tests). */
export const E1_ROUTED_WHEN_SENT: readonly DomainId[] = ['security', 'compliance', 'architecture', 'applications', 'projectManagement'];

const E1_PART_B_SO_FAR: Answers = { 'route.existingService': 'no', 'route.universityHosted': 'yes', 'route.agreement': 'no' };

const E2_PART_B: Answers = {
  'route.existingService': 'no',
  'route.universityHosted': 'yes',
  'route.agreement': 'unsure',
  'route.agreementOutsideScope': 'unsure',
  'route.newDesign': 'yes',
  'route.nonPublicData': 'yes',
  'basics.involvesPHI': 'yes',
  'route.outsideParty': 'no',
  'basics.phiDetail': 'Medication names and room numbers; only the nurse on the unit and the pharmacy would see them.',
  'route.application': 'yes',
  'route.applicationKinds': multi('integration', 'universityApp'),
  'route.newProduct': 'no',
  'route.usesAI': 'yes',
  'basics.aiPurpose': 'It would suggest the order of rounds from the medication schedule.',
  'route.safety': 'yes',
  'route.effort': 'unsure',
};

/** Lab results flow: Security, Architecture, Applications, and Project Management by count. */
const E3_PART_B: Answers = {
  'route.existingService': 'no',
  'route.universityHosted': 'no',
  'route.agreement': 'no',
  'route.newDesign': 'yes',
  'route.nonPublicData': 'no',
  'route.application': 'yes',
  'route.applicationKinds': multi('integration'),
  'route.newProduct': 'no',
  'route.usesAI': 'no',
  'route.safety': 'no',
  'route.effort': 'le80',
};

/** Staffing dashboard: an existing approved service, new use of employee data, an approved AI tool. Data, AI, and Project Management by count. */
const E4_PART_B: Answers = {
  'route.existingService': 'yes',
  'route.agreement': 'no',
  'route.newDesign': 'no',
  'route.nonPublicData': 'yes',
  'basics.involvesPHI': PHI_NO,
  'route.application': 'no',
  'route.newProduct': 'no',
  'route.usesAI': 'yes',
  'basics.aiPurpose': 'The approved AI tool would summarise shift gaps in plain words for the weekly meeting.',
  'route.safety': 'no',
  'route.effort': 'le80',
};

/** Student portal feature: Security, Applications, and Project Management by count. */
const E5_PART_B: Answers = {
  'route.existingService': 'no',
  'route.universityHosted': 'no',
  'route.agreement': 'no',
  'route.newDesign': 'no',
  'route.nonPublicData': 'no',
  'route.application': 'yes',
  'route.applicationKinds': multi('changeOrFeature', 'integration', 'universityApp'),
  'route.newProduct': 'no',
  'route.usesAI': 'no',
  'route.safety': 'no',
  'route.effort': 'le80',
};

/** Two more licences: every Part B answer is a non-routing one, so nothing is routed and it waits in triage. */
const E6_PART_B: Answers = {
  'route.existingService': 'yes',
  'route.agreement': 'no',
  'route.newDesign': 'no',
  'route.nonPublicData': 'no',
  'route.application': 'no',
  'route.newProduct': 'no',
  'route.usesAI': 'no',
  'route.safety': 'no',
  'route.effort': 'le80',
};

const E1_PART_A: PartA = {
  title: 'Visitor badge printers for clinic check-in',
  narrative: 'Visitors wait at the front desk for a paper badge. We would like self-service badge printers at the clinic entrance.',
  sponsor: 'maria-gomez',
  problem: 'Visitors wait in line at the front desk to get a badge, and the desk falls behind at shift change.',
  beneficiaries: 'Visitors and front desk staff in our clinics.',
  outcome: 'Visitors get a badge in under a minute without help from the desk.',
  success: 'Average check-in time falls from five minutes to one.',
  neededBy: 'By the end of March',
};

const E2_PART_A: PartA = {
  title: 'Medication robot for inpatient rooms',
  narrative: 'We want a robot that carries scheduled medications to inpatient rooms. The hospital would operate the robots, and we would buy them, not invent them.',
  sponsor: 'marcus-lee',
  problem: 'Nurses walk long distances to fetch medications, which takes time away from patients.',
  beneficiaries: 'Inpatient nurses and the patients they care for.',
  outcome: 'Scheduled medications reach the room on time and nurses spend more time at the bedside.',
  success: 'Nurse walking time per shift falls by a quarter, and late medications fall to near zero.',
  neededBy: 'Pilot on one unit by autumn',
};

const E3_PART_A: PartA = {
  title: 'Lab results flow between two systems',
  narrative: 'Lab results are copied by hand between two systems. We want them to flow across on their own.',
  sponsor: 'priya-raman',
  problem: 'Staff copy lab results between two systems by hand, which is slow and sometimes wrong.',
  beneficiaries: 'Lab staff and the clinicians who read the results.',
  outcome: 'Results appear in the second system within minutes with no copying.',
  success: 'Hand-copied results fall from about 200 a week to none.',
  neededBy: 'Within six months',
};

const E4_PART_A: PartA = {
  title: 'Weekly staffing dashboard with an approved AI tool',
  narrative: 'A weekly page that shows staffing gaps by unit, with a short plain-language summary written by the approved AI tool.',
  sponsor: 'morgan-ellis',
  problem: 'Unit managers build the weekly staffing summary by hand from several sheets.',
  beneficiaries: 'Unit managers and the nursing office.',
  outcome: 'One dashboard with the gaps and a short summary, ready each Monday.',
  success: 'Managers spend under 15 minutes a week on the summary instead of two hours.',
  neededBy: 'No fixed date',
};

const E5_PART_A: PartA = {
  title: 'Student portal feature with a scheduling integration',
  narrative: 'Add a feature to the student portal that books advising slots through the scheduling system.',
  sponsor: 'daniel-okafor',
  problem: 'Students email back and forth to find an advising slot.',
  beneficiaries: 'Students and advisors.',
  outcome: 'Students pick an open slot in the portal and it appears in the advisor calendar.',
  success: 'Scheduling emails per advisor fall by half.',
  neededBy: 'Before the next term',
};

const E6_PART_A: PartA = {
  title: 'Two more licences for the survey tool',
  narrative: 'Two more people on the team need to use the survey tool we already have, set up as it is today.',
  sponsor: 'hannah-berg',
  problem: 'Only three people can use the survey tool, so surveys wait for them.',
  beneficiaries: 'The two new users and the people who wait for surveys.',
  outcome: 'Two more people can run surveys with the tool as it is.',
  success: 'Surveys wait days less for a licence holder.',
  neededBy: 'Next month',
};

/** Equipment loan booking page: the same routing as E5 (Security, Applications, and Project Management by count). */
const E7_PART_B: Answers = E5_PART_B;

const E7_PART_A: PartA = {
  title: 'Equipment loan booking page for the simulation lab',
  narrative: 'Students borrow cameras and headsets from the lab by emailing the coordinator. We would like a booking page that shows what is free.',
  sponsor: 'hannah-berg',
  problem: 'Loan requests arrive by email, so the coordinator cannot tell what is free and double bookings happen.',
  beneficiaries: 'Lab students and the lab coordinator.',
  outcome: 'Students see what is free and book it without an email.',
  success: 'Double bookings fall to none in a term.',
  neededBy: 'Before the autumn term',
};

/** Room booking screens: a new design for a screen by each door, so Security (new device), Architecture, and Project Management by count. No sentence of Part A names AI, an agreement, people's information or safety. */
const E8_PART_B: Answers = {
  'route.existingService': 'no',
  'route.universityHosted': 'no',
  'route.agreement': 'no',
  'route.newDesign': 'yes',
  'route.nonPublicData': 'no',
  'route.application': 'no',
  'route.newProduct': 'no',
  'route.usesAI': 'no',
  'route.safety': 'no',
  'route.effort': 'le80',
};

const E8_PART_A: PartA = {
  title: 'Room booking screens outside conference rooms',
  narrative: 'A small screen by the door of each conference room that shows who has booked the room and when it is free, so people can see at a glance without opening a calendar.',
  sponsor: 'daniel-okafor',
  problem: 'People walk to a conference room only to find it taken, and the meeting starts late while they look for another room.',
  beneficiaries: 'Staff who hold meetings and the team that looks after the building.',
  outcome: 'The screen by each door shows the day\'s bookings, and people go straight to a free room.',
  success: 'Meetings that start late because of a room mix-up fall to almost none.',
  neededBy: 'By the start of next quarter',
};

/** Shared inbox for the facilities help desk: an existing service, internal request details (nonpublic, no patient or personal information), and a feature added to the application the desk already uses. Data, Applications, and Project Management by count. */
const E9_PART_B: Answers = {
  'route.existingService': 'yes',
  'route.agreement': 'no',
  'route.newDesign': 'no',
  'route.nonPublicData': 'yes',
  'basics.involvesPHI': PHI_NO,
  'route.application': 'yes',
  'route.applicationKinds': multi('changeOrFeature'),
  'route.newProduct': 'no',
  'route.usesAI': 'no',
  'route.safety': 'no',
  'route.effort': 'le80',
};

const E9_PART_A: PartA = {
  title: 'Shared inbox tool for the facilities help desk',
  narrative: 'The help desk already uses the university mail service. We would like a shared inbox in it, set up so every maintenance request is seen, given to one person and marked done.',
  sponsor: 'riley-chen',
  problem: 'Maintenance requests sit in the mailbox of one person who is away, and nobody else sees them, so jobs are missed.',
  beneficiaries: 'The facilities help desk team and the people who report problems in the buildings.',
  outcome: 'Every request lands in one shared inbox, and the team can see who is handling each one.',
  success: 'Requests that wait more than two days for a reply fall to almost none.',
  neededBy: 'Within three months',
};

// ── What the seed leaves behind ──

export const FRONT_DOOR_EXAMPLES: readonly ExampleSpec[] = [
  { key: 'E1', title: E1_PART_A.title, owner: 'sam-ortiz', stage: 'draft', routed: [], signed: [], reference: null, nextStepBy: 'sam-ortiz' },
  {
    key: 'E2',
    title: E2_PART_A.title,
    owner: 'sam-ortiz',
    stage: 'domainReview',
    routed: ['security', 'compliance', 'legal', 'architecture', 'data', 'applications', 'ai', 'projectManagement'],
    signed: [],
    reference: 'ITR-2026-0001',
    nextStepBy: 'reviewer-data',
  },
  { key: 'E3', title: E3_PART_A.title, owner: 'jamie-doe', stage: 'domainReview', routed: ['security', 'architecture', 'applications', 'projectManagement'], signed: ['security'], reference: 'ITR-2026-0002', nextStepBy: 'reviewer-architecture' },
  { key: 'E4', title: E4_PART_A.title, owner: 'jamie-doe', stage: 'domainReview', routed: ['data', 'ai', 'projectManagement'], signed: ['data', 'ai', 'projectManagement'], reference: 'ITR-2026-0003', nextStepBy: 'bea-lin' },
  { key: 'E5', title: E5_PART_A.title, owner: 'sam-ortiz', stage: 'decided', routed: ['security', 'applications', 'projectManagement'], signed: ['security', 'applications', 'projectManagement'], reference: 'ITR-2026-0004', nextStepBy: 'sam-ortiz' },
  { key: 'E6', title: E6_PART_A.title, owner: 'jamie-doe', stage: 'triage', routed: [], signed: [], reference: 'ITR-2026-0005', nextStepBy: 'bea-lin' },
  // E7 is made after E6 so that E1 to E6 keep their references.
  { key: 'E7', title: E7_PART_A.title, owner: 'jamie-doe', stage: 'governance', routed: ['security', 'applications', 'projectManagement'], signed: ['security', 'applications', 'projectManagement'], reference: 'ITR-2026-0006', nextStepBy: 'bea-lin' },
  // E8 and E9 are made after E7 so that E1 to E7 keep their references. Like E7 they wait in governance; the coordinator records a different decision on each (D-91).
  { key: 'E8', title: E8_PART_A.title, owner: 'sam-ortiz', stage: 'governance', routed: ['security', 'architecture', 'projectManagement'], signed: ['security', 'architecture', 'projectManagement'], reference: 'ITR-2026-0007', nextStepBy: 'bea-lin' },
  { key: 'E9', title: E9_PART_A.title, owner: 'jamie-doe', stage: 'governance', routed: ['data', 'applications', 'projectManagement'], signed: ['data', 'applications', 'projectManagement'], reference: 'ITR-2026-0008', nextStepBy: 'bea-lin' },
] as const;

export const frontDoorExample = (key: ExampleKey): ExampleSpec => FRONT_DOOR_EXAMPLES.find((e) => e.key === key)!;

/** The reviewer persona of each domain (existing personas). */
export const REVIEWER_PERSONA = {
  security: 'reviewer-security',
  compliance: 'reviewer-compliance',
  legal: 'reviewer-legal',
  architecture: 'reviewer-architecture',
  data: 'reviewer-data',
  applications: 'reviewer-applications-portfolio',
  innovation: 'reviewer-innovation',
  ai: 'reviewer-ai',
  projectManagement: 'reviewer-project-management',
} as const satisfies Record<string, string>;

export const reviewerPersonaOf = (domain: DomainId): string => {
  const id = (REVIEWER_PERSONA as Record<string, string>)[domain];
  if (id === undefined) throw new Error(`no reviewer persona for domain "${domain}"`);
  return id;
};

/** The governance body E7 waits in (not yet decided). */
export const E7_GOVERNANCE_BODY = 'eac';

/** The governance body E8 and E9 wait in (not yet decided). */
export const E8_GOVERNANCE_BODY = 'eac';
export const E9_GOVERNANCE_BODY = 'eac';

/** The governance body E5 was sent to. It decided "Approved" (D-90: the four outcomes are Approved, Declined, Deferred and Needs further investigation). */
export const E5_GOVERNANCE_BODY = 'eac';

// ── The driver ──

export class ExampleDriver {
  readonly deps: HandlerDeps;
  constructor(private readonly ctx: SeedContext) {
    this.deps = { ...ctx.deps, clock: ctx.clock };
  }

  person(id: string): AuthContext {
    const p = this.ctx.personas.find((x) => x.id === id);
    if (!p) throw new Error(`seed persona "${id}" is not defined`);
    return { ...p.auth, roles: [...p.auth.roles] };
  }

  later(hours: number): void {
    this.ctx.clock.jump(hours / 24);
  }

  private async version(id: string): Promise<number> {
    return (await this.deps.submissionReader.load(id))!.version;
  }

  /** A new draft of the IT request, with these answers saved as its owner. */
  async draft(owner: string, answers: Answers): Promise<string> {
    const who = this.person(owner);
    const created = await createDraft(this.deps, who, { typeId: IT_REQUEST_TYPE_ID });
    const id = created.audience === 'submitter' ? created.view.id : created.submission.id;
    await saveAnswers(this.deps, who, id, { viewId: 'round1', answers, expectedVersion: created.version });
    return id;
  }

  async send(owner: string, id: string): Promise<void> {
    // A seeded requester who meets a check before Send keeps their answer (IR-A15), so the example carries a kept check for the coordinator.
    const def = (await this.deps.definitions.getPublished(IT_REQUEST_TYPE_ID))!;
    const kept = answerChecks(def, (await this.deps.submissionReader.load(id))!.answers).map((c) => ({ questionId: c.questionId, phrase: c.phrase }));
    await runTransition(this.deps, this.person(owner), id, { transitionId: 'submit', expectedVersion: await this.version(id), ...(kept.length > 0 ? { keptChecks: kept } : {}) });
  }

  /** One domain's reviewer answers the required questions of its set, up to `limit` of them, and they are published. */
  async answerSet(id: string, domain: DomainId, limit = Number.POSITIVE_INFINITY): Promise<void> {
    const who = this.person(reviewerPersonaOf(domain));
    const set = DOMAIN_SETS.find((s) => s.domain === domain)!;
    const def = (await this.deps.definitions.getPublished(IT_REQUEST_TYPE_ID))!;
    const rows = set.rows.filter((r) => r.need === 'R').slice(0, limit);
    const answers: Answers = {};
    for (const row of rows) {
      const q = def.questions.find((x) => x.id === row.id)!;
      // A question that appears only after another answer (the AI explanation) is left out: the answer that would show it is No.
      if (q.visibleWhen !== undefined) continue;
      answers[q.id] = madeUpDoorAnswer(q, domain);
    }
    const overview = await getDoors(this.deps, who, id);
    const baseRevs = Object.fromEntries(Object.keys(answers).map((q) => [q, overview.answerRevs[q] ?? 0]));
    await saveDoorAnswers(this.deps, who, id, { requirementId: `${domain}.questions`, answers, baseRevs, commit: true });
  }

  async sign(id: string, domain: DomainId, comment: string): Promise<void> {
    const review = (await this.deps.submissionReader.load(id))!.domainReviews.find((r) => r.domain === domain)!;
    await signOff(this.deps, this.person(reviewerPersonaOf(domain)), id, domain, { comment, expectedVersion: review.version ?? 0 });
  }

  async answerAndSign(id: string, domain: DomainId, comment: string): Promise<void> {
    await this.answerSet(id, domain);
    this.later(1);
    await this.sign(id, domain, comment);
  }

  async toGovernance(id: string, body: string): Promise<void> {
    await runTransition(this.deps, this.person('bea-lin'), id, { transitionId: 'toGovernance', governanceBodyId: body, expectedVersion: await this.version(id) });
  }

  async recordDecision(id: string, answers: Answers): Promise<void> {
    const bea = this.person('bea-lin');
    await saveAnswers(this.deps, bea, id, { viewId: 'governanceDecision', answers, commit: true, expectedVersion: await this.version(id) });
    await runTransition(this.deps, bea, id, { transitionId: 'recordDecision', expectedVersion: await this.version(id) });
  }
}

/** A short made-up answer to a domain question: text says it is a sample; other types take the generic made-up value. */
function madeUpDoorAnswer(q: Question, domain: DomainId): AnswerValue {
  if (q.type === 'longText') return `Sample answer from the ${domain} team (made up): ${q.shortLabel ?? q.label}`;
  if (q.type === 'yesNoDescribe') return { value: false };
  return syntheticAnswer(q);
}

/** Made-up comments that go with each sign-off. */
const SIGN_COMMENTS: Partial<Record<ExampleKey, Partial<Record<DomainId, string>>>> = {
  E3: { security: 'The two systems are already inside our network, so no new access is needed.' },
  E4: {
    data: 'Only staffing counts by unit are used, and they stay inside the existing service.',
    ai: 'The tool is already approved. Its summary is only a draft that a manager reads before use.',
    projectManagement: 'A small piece of work for one team.',
  },
  E5: {
    security: 'The scheduling integration should use the existing sign-in. Please review it again before the full roll-out.',
    applications: 'The portal has room for the feature, and the scheduling system has a supported connection.',
    projectManagement: 'One team can deliver it in a few weeks.',
  },
  // The planted difference: Security sets a condition on sign-in; Applications says nothing needs to change in sign-in.
  E7: {
    security: 'Fine to proceed only if the page uses the university sign-in. We will not accept a separate list of passwords.',
    applications: 'The booking page can run on the existing portal as it is, and no changes to sign-in are needed.',
    projectManagement: 'A small piece of work for one team in one term.',
  },
  E8: {
    security: 'The screens go on their own network segment and show only room bookings, nothing else.',
    architecture: 'A small display service that reads the existing room calendar is enough, and no new platform is needed.',
    projectManagement: 'A small piece of work for one team, with the fitting done by the building team.',
  },
  E9: {
    data: 'The inbox holds only the text of maintenance requests, and it stays inside the existing mail service.',
    applications: 'The mail service already supports shared inboxes, so only the rules for giving each request to one person need setting up.',
    projectManagement: 'A small piece of work for one team in a few weeks.',
  },
};

export async function seedFrontDoorExamples(ctx: SeedContext): Promise<void> {
  const d = new ExampleDriver(ctx);
  const comment = (key: ExampleKey, domain: DomainId): string => SIGN_COMMENTS[key]![domain]!;

  // E1: a draft, Part A complete and the first three Part B answers in. The requester finishes it and sends it.
  await d.draft('sam-ortiz', { ...partA(E1_PART_A), ...E1_PART_B_SO_FAR });
  d.later(2);

  // E2: all answers, just sent. Eight reviews are open, none answered.
  const e2 = await d.draft('sam-ortiz', { ...partA(E2_PART_A), ...E2_PART_B });
  await d.send('sam-ortiz', e2);
  d.later(3);

  // E3: Security answered and signed; Architecture has answered three of its six required questions; the rest not started.
  const e3 = await d.draft('jamie-doe', { ...partA(E3_PART_A), ...E3_PART_B });
  await d.send('jamie-doe', e3);
  d.later(2);
  await d.answerAndSign(e3, 'security', comment('E3', 'security'));
  d.later(2);
  await d.answerSet(e3, 'architecture', 3);
  d.later(4);

  // E4: every routed domain answered and signed with a comment. The coordinator sends it to governance next.
  const e4 = await d.draft('jamie-doe', { ...partA(E4_PART_A), ...E4_PART_B });
  await d.send('jamie-doe', e4);
  d.later(2);
  for (const domain of ['data', 'ai', 'projectManagement'] as const) {
    await d.answerAndSign(e4, domain, comment('E4', domain));
    d.later(1);
  }
  d.later(2);

  // E5: signed by all three, sent to governance, decided "Approved".
  const e5 = await d.draft('sam-ortiz', { ...partA(E5_PART_A), ...E5_PART_B });
  await d.send('sam-ortiz', e5);
  d.later(2);
  for (const domain of ['security', 'applications', 'projectManagement'] as const) {
    await d.answerAndSign(e5, domain, comment('E5', domain));
    d.later(1);
  }
  await d.toGovernance(e5, E5_GOVERNANCE_BODY);
  d.later(24);
  await d.recordDecision(e5, { 'gov.decision': 'approved', 'gov.date': ctx.clock.now().slice(0, 10) });
  d.later(2);

  // E6: nothing is routed, so it waits with the intake coordinator.
  const e6 = await d.draft('jamie-doe', { ...partA(E6_PART_A), ...E6_PART_B });
  await d.send('jamie-doe', e6);
  d.later(2);

  // E7: signed by all three (Security sets a condition that Applications does not meet) and sent to governance, not yet decided.
  const e7 = await d.draft('jamie-doe', { ...partA(E7_PART_A), ...E7_PART_B });
  await d.send('jamie-doe', e7);
  d.later(2);
  for (const domain of ['security', 'applications', 'projectManagement'] as const) {
    await d.answerAndSign(e7, domain, comment('E7', domain));
    d.later(1);
  }
  await d.toGovernance(e7, E7_GOVERNANCE_BODY);

  // E8: signed by all three and sent to governance, not yet decided. Owned by Sam, so a tester can read a decision as the requester of a second person.
  const e8 = await d.draft('sam-ortiz', { ...partA(E8_PART_A), ...E8_PART_B });
  await d.send('sam-ortiz', e8);
  d.later(2);
  for (const domain of ['security', 'architecture', 'projectManagement'] as const) {
    await d.answerAndSign(e8, domain, comment('E8', domain));
    d.later(1);
  }
  await d.toGovernance(e8, E8_GOVERNANCE_BODY);
  d.later(2);

  // E9: the same, owned by Jamie, with Data, Applications and Project Management.
  const e9 = await d.draft('jamie-doe', { ...partA(E9_PART_A), ...E9_PART_B });
  await d.send('jamie-doe', e9);
  d.later(2);
  for (const domain of ['data', 'applications', 'projectManagement'] as const) {
    await d.answerAndSign(e9, domain, comment('E9', domain));
    d.later(1);
  }
  await d.toGovernance(e9, E9_GOVERNANCE_BODY);
}

export const frontDoorScenario: SeedScenario = { name: 'frontDoorExamples', run: seedFrontDoorExamples };
