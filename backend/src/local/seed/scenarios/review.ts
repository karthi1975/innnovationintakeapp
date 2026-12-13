export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Sample requests for domain review and governance (T21), made by driving the real use-cases as the personas.
// Made-up content only: no real people, systems or patients. Security, Compliance and AI are routed to all of the
// first three, so each reviewer has something in every tab of their domain queue:
//   reviewer-security (Dana Cho), reviewer-compliance (Cal Reyes), reviewer-ai (Rae Kim)
//   REVIEW_AWAITING   in domain review, every domain still to sign (Sam)
//   REVIEW_SIGNED     in domain review, every domain signed off, the analyst can send it to governance (Jamie)
//   REVIEW_FLAGGED    in domain review, Security signed, Compliance raised a "misrouted" flag (open, hidden from Sam), AI to sign (Sam)
//   GOVERNANCE        in governance with the EAC picked, decision not yet recorded (Jamie)
//   DECIDED_CONDITIONS decided "Approved with conditions", with its conditions (Sam)
//   DECIDED_DECLINED  decided "Declined" (Jamie)
// Safe to run twice: a request whose title already exists for that person is left alone.
import type { AnswerValue } from '@intake/shared/definitions/types';
import type { AuthContext } from '@intake/shared/ports/models';
import { assignRequest } from '../../../usecases/workspace/index.ts';
import { raiseFlag, signOff } from '../../../usecases/review/index.ts';
import { createDraft, runTransition, saveAnswers, type SubmissionDeps } from '../../../usecases/submissions/index.ts';
import { confirmCarried, confirmRouting, decideRouting, getWorkspaceView } from '../../../usecases/workspace/index.ts';
import type { SeedContext, SeedScenario } from '../scenario.ts';
import { syntheticAnswers } from './synthetic.ts';
import { sampleSponsorAnswer } from '../sampleSponsors.ts';

type Answers = Record<string, AnswerValue>;
interface Idea {
  title: string;
  problem: string;
  description: string;
  by: 'sam-ortiz' | 'jamie-doe';
}

const sponsor: AnswerValue = sampleSponsorAnswer('morgan-ellis');

export const REVIEW_AWAITING: Idea = { by: 'sam-ortiz', title: 'Visitor badge printing for the east lobby', problem: 'Visitors wait at the desk while a badge is written by hand.', description: 'A kiosk that prints a visitor badge with the host name and the visit time.' };
export const REVIEW_SIGNED: Idea = { by: 'jamie-doe', title: 'Equipment loan tracking tool', problem: 'Loaned devices are logged on paper and often not returned on time.', description: 'A list of loaned devices with who has each one and when it is due back.' };
export const REVIEW_FLAGGED: Idea = { by: 'sam-ortiz', title: 'Shift swap request board', problem: 'Shift swaps are arranged by group text and sometimes missed.', description: 'A board where staff post a swap and a manager approves it.' };
export const REVIEW_GOVERNANCE: Idea = { by: 'jamie-doe', title: 'Parking permit renewal form', problem: 'Permit renewals arrive as email attachments that someone retypes.', description: 'One online form that sends the renewal to the parking office.' };
export const REVIEW_DECIDED_CONDITIONS: Idea = { by: 'sam-ortiz', title: 'Staff recognition nomination page', problem: 'Nominations for staff recognition are collected in a shared inbox.', description: 'A page where anyone can nominate a colleague and a committee reads the list.' };
export const REVIEW_DECIDED_DECLINED: Idea = { by: 'jamie-doe', title: 'Overnight printing service for forms', problem: 'Paper forms for the morning clinic are printed by hand the night before.', description: 'A service that prints the next day forms overnight and leaves them at each clinic.' };

// Security (no existing service covers it), Compliance (self hosted), AI (it would use AI) are all routed.
const FACTS: Answers = { 'fact.existingServiceScope': false, 'fact.selfHosted': true, 'fact.estimatedHours': 10 };

// D-54: a Yes shows a follow-up that must be answered before the request can be sent.
const round1 = (i: Idea): Answers => ({
  'basics.title': i.title,
  'strat.problem': i.problem,
  'basics.description': i.description,
  'basics.beneficiaries': 'Staff and visitors in the outpatient clinics.',
  'strat.sponsor': sponsor,
  'basics.usesAI': true,
  'basics.aiPurpose': 'It would suggest a likely answer for a person to check. A person would decide.',
  'basics.involvesPHI': false,
});

function person(ctx: SeedContext, id: string): AuthContext {
  const p = ctx.personas.find((x) => x.id === id);
  if (!p) throw new Error(`seed persona "${id}" is not defined`);
  return { ...p.auth, roles: [...p.auth.roles] };
}

/** The reviewer who holds only this domain (the two-domain persona is for trying both roles at once). */
function reviewerOf(ctx: SeedContext, domain: string): AuthContext {
  const p = ctx.personas.find((x) => x.auth.roles.length === 1 && x.auth.roles[0] === `domain:${domain}`);
  if (!p) throw new Error(`no seed reviewer for domain "${domain}"`);
  return { ...p.auth, roles: [...p.auth.roles] };
}

export const reviewScenario: SeedScenario = {
  name: 'review',
  async run(ctx) {
    const deps: SubmissionDeps = { ...ctx.deps, clock: ctx.clock };
    const def = (await deps.definitions.getPublished('innovation'))!;
    const bea = person(ctx, 'bea-lin');

    const exists = async (who: AuthContext, title: string): Promise<boolean> => (await deps.submissionReader.listByUser(who.oid, { limit: 100 })).items.some((i) => i.title === title);
    const version = async (id: string): Promise<number> => (await deps.submissionReader.load(id))!.version;
    const baSave = async (id: string, viewId: string, skip: string[], over: Answers = {}): Promise<void> => {
      await saveAnswers(deps, bea, id, { viewId, answers: syntheticAnswers(def, viewId, over, skip), commit: true, expectedVersion: await version(id) });
    };
    const confirmView = async (id: string, viewId: string, keep: readonly string[] = []): Promise<string[]> => {
      const w = await getWorkspaceView(deps, bea, id);
      const ids = w.carried.filter((c) => c.viewId === viewId && c.status === 'suggested' && !keep.includes(c.targetId)).map((c) => c.targetId);
      if (ids.length > 0) await confirmCarried(deps, bea, id, { viewId, questionIds: ids, expectedVersion: await version(id) });
      return ids;
    };

    /** A request sent to domain review: the analyst has answered rounds 2 and 3, decided Innovation and confirmed routing. */
    const inDomainReview = async (idea: Idea): Promise<string> => {
      const who = person(ctx, idea.by);
      const created = await createDraft(deps, who, { typeId: 'innovation' });
      const id = created.audience === 'submitter' ? created.view.id : created.submission.id;
      const saved = await saveAnswers(deps, who, id, { viewId: 'round1', answers: round1(idea), expectedVersion: created.version });
      await runTransition(deps, who, id, { transitionId: 'submit', expectedVersion: saved.version });
      await assignRequest(deps, bea, id, { oid: bea.oid, expectedVersion: await version(id) });
      const carried2 = await confirmView(id, 'round2', Object.keys(FACTS));
      await baSave(id, 'round2', carried2, FACTS);
      await runTransition(deps, bea, id, { transitionId: 'startAssessment', expectedVersion: await version(id) });
      const carried3 = await confirmView(id, 'round3');
      await baSave(id, 'round3', carried3);
      await decideRouting(deps, bea, id, 'innovation', { kind: 'manual', routed: false, reason: 'A service improvement, not a new product.', expectedVersion: await version(id) });
      await confirmRouting(deps, bea, id, { expectedVersion: await version(id) });
      await runTransition(deps, bea, id, { transitionId: 'sendToDomains', expectedVersion: await version(id) });
      return id;
    };
    const reviewsOf = async (id: string) => (await deps.submissionReader.load(id))!.domainReviews;
    const sign = async (id: string, domain: string): Promise<void> => {
      const review = (await reviewsOf(id)).find((r) => r.domain === domain)!;
      await signOff(deps, reviewerOf(ctx, domain), id, domain, { comment: `Looks fine from a ${domain} point of view.`, expectedVersion: review.version ?? 0 });
    };
    const signAll = async (id: string): Promise<void> => {
      for (const r of await reviewsOf(id)) await sign(id, r.domain);
    };
    const toGovernance = async (id: string): Promise<void> => {
      await runTransition(deps, bea, id, { transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: await version(id) });
    };
    const decide = async (id: string, answers: Answers): Promise<void> => {
      await saveAnswers(deps, bea, id, { viewId: 'governanceDecision', answers, expectedVersion: await version(id) });
      await runTransition(deps, bea, id, { transitionId: 'recordDecision', expectedVersion: await version(id) });
    };
    const missing = async (idea: Idea): Promise<boolean> => !(await exists(person(ctx, idea.by), idea.title));

    if (await missing(REVIEW_AWAITING)) await inDomainReview(REVIEW_AWAITING);

    if (await missing(REVIEW_SIGNED)) await signAll(await inDomainReview(REVIEW_SIGNED));

    if (await missing(REVIEW_FLAGGED)) {
      const id = await inDomainReview(REVIEW_FLAGGED);
      await sign(id, 'security');
      await raiseFlag(deps, reviewerOf(ctx, 'compliance'), id, 'compliance', { reason: 'This is a hosted vendor product, so it is not self hosted and our review does not apply.' });
    }

    if (await missing(REVIEW_GOVERNANCE)) {
      const id = await inDomainReview(REVIEW_GOVERNANCE);
      await signAll(id);
      await toGovernance(id);
    }

    if (await missing(REVIEW_DECIDED_CONDITIONS)) {
      const id = await inDomainReview(REVIEW_DECIDED_CONDITIONS);
      await signAll(id);
      await toGovernance(id);
      await decide(id, { 'gov.decision': 'approvedWithConditions', 'gov.conditions': 'Start with one clinic and report back after three months. Nominations must not include patient details.', 'gov.date': '2026-03-31' });
    }

    if (await missing(REVIEW_DECIDED_DECLINED)) {
      const id = await inDomainReview(REVIEW_DECIDED_DECLINED);
      await signAll(id);
      await toGovernance(id);
      await decide(id, { 'gov.decision': 'declined', 'gov.date': '2026-03-31' });
    }
  },
};
