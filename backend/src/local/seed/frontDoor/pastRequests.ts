export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The seven made-up past requests of the front-door seed (ARCH-ai-assistance 2.3, IR-A9; Director decision D-73). Each one pairs with an
// example (E1 to E6) so similar-request search has something to show, and each is decided or withdrawn, so no work queue changes.
// They are made by driving the real use-cases, like the examples, and are owned by one made-up person who is not in any picker.
// They are dated one calendar year before the examples, so their reference numbers (ITR-<earlier year>-nnnn) never move the examples' numbers.
// Everything is made up: no real people, systems, places or patients.
import type { DomainId } from '@intake/shared/definitions/types';
import { runTransition } from '../../../usecases/submissions/index.ts';
import { PAST_REQUESTER } from '../../personas.ts';
import type { SeedContext, SeedScenario } from '../scenario.ts';
import { SteppedClock } from '../steppedClock.ts';
import { ExampleDriver, multi, partA, type Answers, type PartA } from './examples.ts';

export type PastKey = 'P1' | 'P2' | 'P3' | 'P4' | 'P5' | 'P6' | 'P7';

export interface PastSpec {
  key: PastKey;
  title: string;
  /** The example it pairs with, if any. */
  pairsWith: string | null;
  stage: 'decided' | 'withdrawn';
  /** The decision label id, for a decided request. */
  decision?: 'approved' | 'approvedWithConditions';
  /** The domains the rules route it to, all of which signed off (empty when it was withdrawn before it was sent). */
  routed: readonly DomainId[];
}

/** The person who owns every past request. */
export const PAST_REQUESTER_ID = PAST_REQUESTER.id;
export const PAST_GOVERNANCE_BODY = 'eac';
export const P2_CONDITIONS = 'Keep the cabinets on a separate network segment, and review the access list after the first three months.';

const PART_A: Record<PastKey, PartA> = {
  P1: {
    title: 'Badge printers for the urgent care front desk',
    narrative: 'The front desk prints each visitor badge by hand. We would like badge printers that print a badge from a check-in screen.',
    sponsor: 'maria-gomez',
    problem: 'Visitors queue at the urgent care front desk while badges are written out one at a time.',
    beneficiaries: 'Visitors and the front desk team at urgent care.',
    outcome: 'Badge printers at the desk print a badge when a visitor checks in, with no hand writing.',
    success: 'Time to issue a badge falls from four minutes to under one.',
    neededBy: 'Before the winter season',
  },
  P2: {
    title: 'Automated dispensing cabinets on two inpatient units',
    narrative: 'Locked cabinets that release scheduled medications to a nurse after a badge scan, placed on two inpatient units.',
    sponsor: 'marcus-lee',
    problem: 'Scheduled medications are counted and handed out by hand on the inpatient units, which is slow and hard to audit.',
    beneficiaries: 'Inpatient nurses and the pharmacy team.',
    outcome: 'Each scheduled medication is released to the right nurse and recorded without a manual count.',
    success: 'Counting errors on the two units fall to near zero.',
    neededBy: 'Within nine months',
  },
  P3: {
    title: 'Interface sending lab orders from the clinic system to a reference lab',
    narrative: 'Lab orders are faxed to an outside reference lab. We want the clinic system to send them directly and take the lab results back.',
    sponsor: 'priya-raman',
    problem: 'Staff retype lab orders and fax them to the reference lab, and the lab results come back on paper.',
    beneficiaries: 'Clinic staff, the reference lab and the clinicians who read the lab results.',
    outcome: 'Orders reach the reference lab on their own and the lab results return to the clinic system.',
    success: 'Faxed lab orders fall from about 150 a week to none.',
    neededBy: 'Within a year',
  },
  P4: {
    title: 'Shift coverage report built with an AI assistant',
    narrative: 'A one-page overview of who is on duty for each shift, drafted by an AI assistant from our rota spreadsheets.',
    sponsor: 'morgan-ellis',
    problem: 'Charge nurses spend an evening collating rota spreadsheets to find the shifts where cover is thin.',
    beneficiaries: 'Charge nurses and the director of nursing.',
    outcome: 'A clear picture of thin cover before the roster is posted.',
    success: 'Collating time falls to about twenty minutes.',
    neededBy: 'No fixed date',
  },
  P5: {
    title: 'Scheduling add-on for the student portal',
    narrative: 'An add-on in the student portal that lets students book advising slots from the scheduling system.',
    sponsor: 'daniel-okafor',
    problem: 'Students email advisors to find a free advising slot, and the replies take days.',
    beneficiaries: 'Students and advisors.',
    outcome: 'Students book an open advising slot in the student portal.',
    success: 'Scheduling emails per advisor fall by half.',
    neededBy: 'Before the autumn term',
  },
  P6: {
    title: 'Extra licences for the survey tool',
    narrative: 'Three colleagues in our department cannot build questionnaires for staff feedback. We want them added as seat holders on the survey tool the university pays for.',
    sponsor: 'hannah-berg',
    problem: 'Feedback questionnaires are built by a small group of seat holders, so every other team queues behind them.',
    beneficiaries: 'Three colleagues in our department and the teams that queue for questionnaires.',
    outcome: 'Three more colleagues build their own questionnaires in the survey tool, with no change to the tool itself.',
    success: 'Questionnaire requests wait less time for one of the seat holders.',
    neededBy: 'Next quarter',
  },
  P7: {
    title: 'Lighting sensors for a parking garage',
    narrative: 'Motion sensors that dim the lights on empty floors of the parking garage and brighten them when a car arrives.',
    sponsor: 'maria-gomez',
    problem: 'The garage lights burn all night on floors where no car has parked for hours.',
    beneficiaries: 'Drivers and the facilities team.',
    outcome: 'Lights follow the cars, and the electricity bill for the garage falls.',
    success: 'Night-time electricity use in the garage falls by a third.',
    neededBy: 'End of the year',
  },
};

const PART_B: Record<PastKey, Answers> = {
  // Badge printers: the same shape as E1 once sent. Security, Compliance, Architecture, Applications, Project Management.
  P1: {
    'route.existingService': 'no', 'route.universityHosted': 'yes', 'route.agreement': 'no', 'route.newDesign': 'yes', 'route.nonPublicData': 'no',
    'route.application': 'yes', 'route.applicationKinds': multi('newApp'), 'route.newProduct': 'no', 'route.usesAI': 'no', 'route.safety': 'no', 'route.effort': 'le80',
  },
  // Dispensing cabinets: Security, Compliance, Architecture and Legal (medication handling could affect safety), and Project Management by count.
  P2: {
    'route.existingService': 'no', 'route.universityHosted': 'yes', 'route.agreement': 'no', 'route.newDesign': 'yes', 'route.nonPublicData': 'no',
    'route.application': 'no', 'route.newProduct': 'no', 'route.usesAI': 'no', 'route.safety': 'yes', 'route.effort': 'le80',
  },
  // Lab orders interface: Architecture, Data, Applications, Security, Compliance and Legal (patient information goes to the reference lab), and Project Management by count.
  P3: {
    'route.existingService': 'yes', 'route.agreement': 'no', 'route.newDesign': 'yes', 'route.nonPublicData': 'yes',
    'basics.involvesPHI': 'yes', 'route.outsideParty': 'yes',
    'basics.phiDetail': 'Test names and order numbers for clinic patients; only the clinic and the reference lab would see them.',
    'route.application': 'yes', 'route.applicationKinds': multi('integration'), 'route.newProduct': 'no', 'route.usesAI': 'no', 'route.safety': 'no', 'route.effort': 'le80',
  },
  // Shift coverage report: Data, AI, Security and Compliance (it names the staff on duty, and it stays inside the University), and Project Management by count.
  P4: {
    'route.existingService': 'yes', 'route.agreement': 'no', 'route.newDesign': 'no', 'route.nonPublicData': 'yes', 'basics.involvesPHI': 'yes', 'route.outsideParty': 'no',
    'basics.phiDetail': 'Names of the staff on duty for each shift; only the unit managers and the staffing office would see them.',
    'route.application': 'no', 'route.newProduct': 'no', 'route.usesAI': 'yes',
    'basics.aiPurpose': 'The assistant would read the rota sheets and write a short overview of the shifts that are short of people.', 'route.safety': 'no', 'route.effort': 'le80',
  },
  // Student portal add-on: Security, Applications, and Project Management by count.
  P5: {
    'route.existingService': 'no', 'route.universityHosted': 'no', 'route.agreement': 'no', 'route.newDesign': 'no', 'route.nonPublicData': 'no',
    'route.application': 'yes', 'route.applicationKinds': multi('changeOrFeature', 'integration', 'universityApp'), 'route.newProduct': 'no', 'route.usesAI': 'no', 'route.safety': 'no', 'route.effort': 'le80',
  },
  // Survey licences: nothing is routed; the requester withdrew it before it was sent.
  P6: {
    'route.existingService': 'yes', 'route.agreement': 'no', 'route.newDesign': 'no', 'route.nonPublicData': 'no',
    'route.application': 'no', 'route.newProduct': 'no', 'route.usesAI': 'no', 'route.safety': 'no', 'route.effort': 'le80',
  },
  // Garage lighting: Security only.
  P7: {
    'route.existingService': 'no', 'route.universityHosted': 'no', 'route.agreement': 'no', 'route.newDesign': 'no', 'route.nonPublicData': 'no',
    'route.application': 'no', 'route.newProduct': 'no', 'route.usesAI': 'no', 'route.safety': 'no', 'route.effort': 'le80',
  },
};

export const PAST_REQUESTS: readonly PastSpec[] = [
  { key: 'P1', title: PART_A.P1.title, pairsWith: 'E1', stage: 'decided', decision: 'approved', routed: ['security', 'compliance', 'architecture', 'applications', 'projectManagement'] },
  { key: 'P2', title: PART_A.P2.title, pairsWith: 'E2', stage: 'decided', decision: 'approvedWithConditions', routed: ['security', 'compliance', 'legal', 'architecture', 'projectManagement'] },
  { key: 'P3', title: PART_A.P3.title, pairsWith: 'E3', stage: 'decided', decision: 'approved', routed: ['security', 'compliance', 'legal', 'architecture', 'data', 'applications', 'projectManagement'] },
  { key: 'P4', title: PART_A.P4.title, pairsWith: 'E4', stage: 'decided', decision: 'approved', routed: ['security', 'compliance', 'data', 'ai', 'projectManagement'] },
  { key: 'P5', title: PART_A.P5.title, pairsWith: 'E5', stage: 'decided', decision: 'approved', routed: ['security', 'applications', 'projectManagement'] },
  { key: 'P6', title: PART_A.P6.title, pairsWith: 'E6', stage: 'withdrawn', routed: [] },
  { key: 'P7', title: PART_A.P7.title, pairsWith: null, stage: 'decided', decision: 'approved', routed: ['security'] },
] as const;

export const pastRequest = (key: PastKey): PastSpec => PAST_REQUESTS.find((p) => p.key === key)!;

/** Made-up sign-off comments. Security's on P2 is what the demo shows an analyst of Security. */
const SIGN_COMMENTS: Partial<Record<PastKey, Partial<Record<DomainId, string>>>> = {
  P1: {
    security: 'The printers join the existing guest network and hold no visitor records after printing.',
    compliance: 'No health information is printed on a badge.',
    architecture: 'A standard print service is enough; no new design is needed.',
    applications: 'The check-in screen is a small new application on the approved platform.',
    projectManagement: 'A small piece of work for one team.',
  },
  P2: {
    security: 'The cabinets must sit on their own network segment, with only the pharmacy system allowed to reach them.',
    compliance: 'The cabinet log is a controlled record and is kept for the usual period.',
    legal: 'The vendor terms for the cabinets were reviewed, and the medication handling duties are written into the contract.',
    architecture: 'The vendor interface is supported, and the design fits the existing pharmacy system.',
    projectManagement: 'Two units can be done in one phase.',
  },
  P3: {
    security: 'The interface to the reference lab uses an encrypted connection and the lab sees only the fields it needs.',
    compliance: 'The reference lab is covered by the usual health information agreement, and access is logged.',
    legal: 'The reference lab agreement already covers this exchange; no new terms are needed.',
    architecture: 'Use the existing interface engine; no new component is needed.',
    data: 'Only order and result fields are sent, and the data stays inside the agreed agreement.',
    applications: 'Both systems have a supported connection.',
    projectManagement: 'One team can deliver it in a few months.',
  },
  P4: {
    security: 'The report stays inside the existing service and only the unit managers and the staffing office can open it.',
    compliance: 'Staff names are shown only to the people who plan the shifts, and access is logged.',
    data: 'Only the names and shifts needed for the overview are used, and they stay inside the existing service.',
    ai: 'The assistant is already approved. A charge nurse reads its overview before anyone uses it.',
    projectManagement: 'A small piece of work for one team.',
  },
  P5: {
    security: 'Use the existing sign-in for the add-on.',
    applications: 'The portal has room for the add-on.',
    projectManagement: 'One team can deliver it in a few weeks.',
  },
  P7: { security: 'The sensors are on a separate building network with no link to any other system.' },
};

/** The clock of the past requests: a mid-year date of the calendar year before the examples' first date. */
export const pastClockStart = (examplesStart?: string): string => {
  const year = new Date(examplesStart ?? '2026-01-05T09:00:00.000Z').getUTCFullYear() - 1;
  return `${year}-06-02T09:00:00.000Z`;
};

export async function seedPastRequests(ctx: SeedContext): Promise<void> {
  const d = new ExampleDriver(ctx);
  for (const spec of PAST_REQUESTS) {
    const answers: Answers = { ...partA(PART_A[spec.key]), ...PART_B[spec.key] };
    const id = await d.draft(PAST_REQUESTER_ID, answers);
    d.later(2);
    if (spec.stage === 'withdrawn') {
      const version = (await d.deps.submissionReader.load(id))!.version;
      await runTransition(d.deps, d.person(PAST_REQUESTER_ID), id, { transitionId: 'withdraw', reason: 'We found a licence we could share.', expectedVersion: version });
      d.later(2);
      continue;
    }
    await d.send(PAST_REQUESTER_ID, id);
    d.later(2);
    for (const domain of spec.routed) {
      await d.answerAndSign(id, domain, SIGN_COMMENTS[spec.key]![domain]!);
      d.later(1);
    }
    await d.toGovernance(id, PAST_GOVERNANCE_BODY);
    d.later(24);
    const decided: Answers = { 'gov.decision': spec.decision!, 'gov.date': ctx.clock.now().slice(0, 10) };
    if (spec.decision === 'approvedWithConditions') decided['gov.conditions'] = P2_CONDITIONS;
    await d.recordDecision(id, decided);
    d.later(48);
  }
}

/** Runs on a clock of its own (see `pastClockStart`) with the past requester added to the people the driver can act as. */
export const pastRequestsScenario = (examplesStart: string | undefined): SeedScenario => ({
  name: 'pastRequests',
  run: (ctx) => seedPastRequests({ ...ctx, clock: new SteppedClock(pastClockStart(examplesStart)), personas: [...ctx.personas, PAST_REQUESTER] }),
});
