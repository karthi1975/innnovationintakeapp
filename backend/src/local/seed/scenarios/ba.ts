export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Sample requests for the BA workspace (T13), made by driving the real use-cases as the personas. Made-up content only.
//   bea-lin: one triage request unassigned (jamie-doe), one assigned to her with some round 2 answers (sam-ortiz),
//            one in assessment with answers and an unconfirmed carried-forward value (jamie-doe),
//            one with routing confirmed and domain review open for two domains (sam-ortiz)
// Safe to run twice: a request whose title already exists for that person is left alone.
import type { AnswerValue } from '@intake/shared/definitions/types';
import type { AuthContext } from '@intake/shared/ports/models';
import { createDraft, runTransition, saveAnswers, type SubmissionDeps } from '../../../usecases/submissions/index.ts';
import { assignRequest, confirmCarried, confirmRouting, decideRouting, getWorkspaceView } from '../../../usecases/workspace/index.ts';
import type { SeedContext, SeedScenario } from '../scenario.ts';
import { syntheticAnswers } from './synthetic.ts';
import { sampleSponsorAnswer } from '../sampleSponsors.ts';

type Answers = Record<string, AnswerValue>;
interface Idea {
  title: string;
  problem: string;
  description: string;
  usesAI: boolean;
  involvesPHI: boolean;
}

const sponsor: AnswerValue = sampleSponsorAnswer('morgan-ellis');

export const BA_TRIAGE_UNASSIGNED: Idea = { title: 'Wayfinding kiosk for the east tower', problem: 'Visitors get lost between the east tower entrance and the clinics.', description: 'A touch screen in the lobby that shows the walking route to a clinic.', usesAI: false, involvesPHI: false };
export const BA_TRIAGE_ASSIGNED: Idea = { title: 'Prior-authorization status board', problem: 'Staff phone the insurer to ask where a prior authorization stands.', description: 'A board that lists open prior authorizations and how long each has waited.', usesAI: false, involvesPHI: true };
export const BA_ASSESSMENT: Idea = { title: 'Sepsis alert tuning assistant', problem: 'Sepsis alerts fire too often, so nurses start to ignore them.', description: 'Suggest which alert thresholds to relax, using past alert outcomes.', usesAI: true, involvesPHI: true };
export const BA_DOMAIN_REVIEW: Idea = { title: 'Interpreter scheduling assistant', problem: 'Booking an interpreter takes several phone calls and often fails the first time.', description: 'One request screen that finds an available interpreter for the visit language and time.', usesAI: false, involvesPHI: false };

// D-54: a Yes shows a follow-up that must be answered before the request can be sent.
const round1 = (i: Idea): Answers => ({
  'basics.title': i.title,
  'strat.problem': i.problem,
  'basics.description': i.description,
  'basics.beneficiaries': 'Staff and patients in the outpatient clinics.',
  'strat.sponsor': sponsor,
  'basics.usesAI': i.usesAI,
  ...(i.usesAI ? { 'basics.aiPurpose': 'It would suggest which settings to change. A person would decide.' } : {}),
  'basics.involvesPHI': i.involvesPHI,
  ...(i.involvesPHI ? { 'basics.phiDetail': 'Dates and statuses of requests only. The clinic staff who work them would see them.' } : {}),
});

function person(ctx: SeedContext, id: string): AuthContext {
  const p = ctx.personas.find((x) => x.id === id);
  if (!p) throw new Error(`seed persona "${id}" is not defined`);
  return { ...p.auth, roles: [...p.auth.roles] };
}

export const baScenario: SeedScenario = {
  name: 'ba',
  async run(ctx) {
    const deps: SubmissionDeps = { ...ctx.deps, clock: ctx.clock };
    const def = (await deps.definitions.getPublished('innovation'))!;
    const bea = person(ctx, 'bea-lin');
    const sam = person(ctx, 'sam-ortiz');
    const jamie = person(ctx, 'jamie-doe');

    const exists = async (who: AuthContext, title: string): Promise<boolean> => (await deps.submissionReader.listByUser(who.oid, { limit: 100 })).items.some((i) => i.title === title);
    const version = async (id: string): Promise<number> => (await deps.submissionReader.load(id))!.version;
    const submit = async (who: AuthContext, idea: Idea): Promise<string> => {
      const created = await createDraft(deps, who, { typeId: 'innovation' });
      const id = created.audience === 'submitter' ? created.view.id : created.submission.id;
      const saved = await saveAnswers(deps, who, id, { viewId: 'round1', answers: round1(idea), expectedVersion: created.version });
      await runTransition(deps, who, id, { transitionId: 'submit', expectedVersion: saved.version });
      return id;
    };
    const baSave = async (id: string, viewId: string, skip: string[], over: Answers = {}, commit = true): Promise<void> => {
      await saveAnswers(deps, bea, id, { viewId, answers: syntheticAnswers(def, viewId, over, skip), commit, expectedVersion: await version(id) });
    };
    const confirmView = async (id: string, viewId: string): Promise<string[]> => {
      const w = await getWorkspaceView(deps, bea, id);
      const ids = w.carried.filter((c) => c.viewId === viewId && c.status === 'suggested').map((c) => c.targetId);
      if (ids.length > 0) await confirmCarried(deps, bea, id, { viewId, questionIds: ids, expectedVersion: await version(id) });
      return ids;
    };
    const assign = async (id: string): Promise<void> => void (await assignRequest(deps, bea, id, { oid: bea.oid, expectedVersion: await version(id) }));
    const toAssessment = async (id: string, facts: Answers): Promise<void> => {
      await assign(id);
      const carried = await confirmView(id, 'round2');
      await baSave(id, 'round2', carried, facts);
      await runTransition(deps, bea, id, { transitionId: 'startAssessment', expectedVersion: await version(id) });
    };

    if (!(await exists(jamie, BA_TRIAGE_UNASSIGNED.title))) await submit(jamie, BA_TRIAGE_UNASSIGNED);

    if (!(await exists(sam, BA_TRIAGE_ASSIGNED.title))) {
      const id = await submit(sam, BA_TRIAGE_ASSIGNED);
      await assign(id);
      // Part of round 2, saved as the BA's private draft.
      const partial = Object.fromEntries(Object.entries(syntheticAnswers(def, 'round2')).slice(0, 4));
      await saveAnswers(deps, bea, id, { viewId: 'round2', answers: partial, commit: false, expectedVersion: await version(id) });
    }

    if (!(await exists(jamie, BA_ASSESSMENT.title))) {
      const id = await submit(jamie, BA_ASSESSMENT);
      await toAssessment(id, {});
      // Round 3 is answered except the AI reliance question, whose carried-forward value is left for the BA to confirm.
      await baSave(id, 'round3', ['risk.aiReliance']);
    }

    if (!(await exists(sam, BA_DOMAIN_REVIEW.title))) {
      const id = await submit(sam, BA_DOMAIN_REVIEW);
      // Security (new data access) and Project Management (more than 80 hours) are routed.
      await toAssessment(id, { 'fact.existingServiceScope': false, 'fact.estimatedHours': 120 });
      const carried3 = await confirmView(id, 'round3');
      await baSave(id, 'round3', carried3);
      await decideRouting(deps, bea, id, 'innovation', { kind: 'manual', routed: false, reason: 'A service improvement, not a new product.', expectedVersion: await version(id) });
      await confirmRouting(deps, bea, id, { expectedVersion: await version(id) });
      await runTransition(deps, bea, id, { transitionId: 'sendToDomains', expectedVersion: await version(id) });
    }
  },
};
