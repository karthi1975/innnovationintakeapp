export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The demo run (D-66): one Innovation request at every stage a presenter walks through, each already filled in up to the step
// it shows, so the presenter presses the step's button and types nothing. Every answer is made up (the made-up rule in
// `synthetic.ts`) and saved as the analyst, who also marks it answered; every step is a real use-case run as the person who does it.
//
//   Start assessment          "Room cleaning status lights"        triage, round 2 answered and marked, carried answers confirmed
//   Confirm routing and send  "Night-shift meal pre-order page"    assessment, round 3 answered, Innovation decided, routing NOT confirmed
//   Sign off (five reviewers) "Discharge-day reminder texts"       domain review: AI, Applications / Portfolio, Data, Innovation and
//                                                                  Project Management are asked, none has signed (INN-2026-0001)
//   Send to governance        "Campus shuttle schedule display"    domain review, every routed domain has signed off
//   Record the decision       "Prior-authorization status board"   governance (EAC), three sign-offs, the decision answers saved and marked,
//                                                                  assigned to the administrator; the decision is NOT recorded (INN-2026-0004)
// The first four reuse requests the earlier scenarios made (they keep their reference numbers); the two new ones come after every
// other request, so no reference number moves. Safe to run twice: a request that is already past its stage is left alone.
import type { Answers, PathIdea } from '../paths/drive.ts';
import { PathDriver } from '../paths/drive.ts';
import type { SeedContext, SeedScenario } from '../scenario.ts';
import { BA_TRIAGE_ASSIGNED } from './ba.ts';
import { SAM_TRIAGE } from './submitter.ts';

const idea = (by: PathIdea['by'], title: string, problem: string, description: string): PathIdea => ({ by, title, problem, description });

/** An existing plain request in the triage queue (INN-2026-0013), left with round 2 answered. */
export const DEMO_START_ASSESSMENT = { by: 'sam-ortiz', title: 'Room cleaning status lights' } as const;
/** A new request, left in assessment with routing decided but not confirmed. */
export const DEMO_CONFIRM_ROUTING: PathIdea = idea('jamie-doe', 'Night-shift meal pre-order page', 'Night staff often find the cafeteria closed or out of hot meals.', 'A page where night-shift staff order a meal before their shift, for pickup at a set time.');
/** A new request, left in domain review with every routed domain signed off. */
export const DEMO_TO_GOVERNANCE: PathIdea = idea('sam-ortiz', 'Campus shuttle schedule display', 'Staff wait at the shuttle stop without knowing when the next one leaves.', 'A screen at each shuttle stop that shows the next departures and any delay.');
/** Two of Sam's first requests, which the earlier scenarios leave in triage (INN-2026-0001 and INN-2026-0004). */
export const DEMO_FIVE_REVIEWERS = { by: 'sam-ortiz', title: SAM_TRIAGE.title } as const;
export const DEMO_GOVERNANCE = { by: 'sam-ortiz', title: BA_TRIAGE_ASSIGNED.title } as const;

/** The domains each request is routed to are set by these routing facts (the rest are made up and answer No). */
const FIVE_REVIEWERS_FACTS: Answers = { 'fact.existingServiceScope': true, 'fact.usesAI': true, 'fact.isApplication': true, 'fact.newNonPublicDataAccess': true, 'fact.estimatedHours': 120 };
const GOVERNANCE_FACTS: Answers = { 'fact.existingServiceScope': false, 'fact.newNonPublicDataAccess': true, 'fact.estimatedHours': 40 };
const SECURITY_ONLY_FACTS: Answers = { 'fact.existingServiceScope': false, 'fact.estimatedHours': 40 };
/** Architecture (needs design, nothing exists) and Project Management (more than 80 hours). */
const DESIGN_AND_PLAN_FACTS: Answers = { 'fact.existingServiceScope': true, 'fact.existingSolution': false, 'fact.requiresDesign': true, 'fact.estimatedHours': 120 };

export const INNOVATION_ROUTED_REASON = 'This could grow into a product other clinics use, so Innovation should look at it.';
export const INNOVATION_NOT_ROUTED_REASON = 'A service improvement for staff, not a new product.';

export const demoScenario: SeedScenario = {
  name: 'demo',
  async run(ctx: SeedContext) {
    const d = new PathDriver(ctx);
    // People take time between steps. The whole run adds about half a day, so the last record is still dated before "now".
    const later = (hours: number): void => ctx.clock.jump(hours / 24);

    // Start assessment: round 2 is answered and marked; the presenter presses the button.
    const startable = await d.idOf(DEMO_START_ASSESSMENT.by, DEMO_START_ASSESSMENT.title);
    if (startable && (await d.stageOf(startable)) === 'triage') await d.answerRound2(startable, SECURITY_ONLY_FACTS);

    // Confirm routing and send to domain review: everything up to the confirmation is done.
    if (!(await d.exists(DEMO_CONFIRM_ROUTING))) {
      const id = await d.submit(DEMO_CONFIRM_ROUTING);
      await d.toAssessment(id, DESIGN_AND_PLAN_FACTS);
      later(1);
      await d.answerRound3(id);
      await d.decideInnovation(id, false, INNOVATION_NOT_ROUTED_REASON);
    }

    // Five reviewers: sent to domain review by hand, as the Director left it. Nobody has signed.
    const five = await d.idOf(DEMO_FIVE_REVIEWERS.by, DEMO_FIVE_REVIEWERS.title);
    if (five && (await d.stageOf(five)) === 'triage') {
      await d.toAssessment(five, FIVE_REVIEWERS_FACTS);
      later(1);
      await d.answerRound3(five);
      await d.decideInnovation(five, true, INNOVATION_ROUTED_REASON);
      later(1);
      await d.confirmRouting(five);
      await d.sendToDomains(five);
    }

    // Send to governance: every routed domain has signed.
    if (!(await d.exists(DEMO_TO_GOVERNANCE))) {
      const id = await d.submit(DEMO_TO_GOVERNANCE);
      await d.toAssessment(id, DESIGN_AND_PLAN_FACTS);
      later(1);
      await d.answerRound3(id);
      await d.decideInnovation(id, false, INNOVATION_NOT_ROUTED_REASON);
      await d.confirmRouting(id);
      await d.sendToDomains(id);
      later(2);
      await d.sign(id, 'architecture', 'The design is small and fits the existing setup.');
      later(1);
      await d.sign(id, 'projectManagement', 'A short piece of work with one owner.');
    }

    // Record the decision: in governance with the decision answers saved and marked, assigned to the administrator.
    const governed = await d.idOf(DEMO_GOVERNANCE.by, DEMO_GOVERNANCE.title);
    if (governed && (await d.stageOf(governed)) === 'triage') {
      await d.toAssessment(governed, GOVERNANCE_FACTS);
      later(1);
      await d.answerRound3(governed);
      await d.decideInnovation(governed, false, INNOVATION_NOT_ROUTED_REASON);
      await d.confirmRouting(governed);
      await d.sendToDomains(governed);
      later(1);
      await d.sign(governed, 'security', 'The board reads status data that already exists, so no new access is needed.');
      later(1);
      await d.sign(governed, 'data', 'Only existing status fields are shown. No new data is requested.');
      later(1);
      await d.sign(governed, 'projectManagement', 'A small piece of work that one team can finish.');
      later(1);
      await d.toGovernance(governed, 'eac');
      later(1);
      await d.saveDecision(governed, 'approved', 'eac');
      await d.assignToAdmin(governed);
    }
  },
};
