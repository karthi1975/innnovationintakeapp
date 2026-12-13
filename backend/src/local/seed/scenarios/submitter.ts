export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Sample requests for the submitter slice (T11), created by driving the real use-cases as the personas, so
// every record is valid by construction. Everything here is made up: no real people, systems or patients.
//   sam-ortiz: a draft stopped at question 4, a request in triage, a request waiting on his answer
//   jamie-doe: a draft, and a draft where "uses AI" is Yes and its follow-up is still empty (D-54)
// Safe to run twice: a request whose title already exists for that person is left alone.
import type { AnswerValue } from '@intake/shared/definitions/types';
import type { AuthContext } from '@intake/shared/ports/models';
import { createDraft, runTransition, saveAnswers, type SubmissionDeps } from '../../../usecases/submissions/index.ts';
import { sampleSponsorAnswer } from '../sampleSponsors.ts';
import type { SeedContext, SeedScenario } from '../scenario.ts';

type Answers = Record<string, AnswerValue>;

interface Idea {
  title: string;
  answers: Answers;
}


/** Question 4 of round 1 is "Who would benefit"; these ideas stop before it. */
export const SAM_DRAFT: Idea = {
  title: 'Voice notes for nursing shift handoff',
  answers: {
    'basics.title': 'Voice notes for nursing shift handoff',
    'strat.problem': 'Handoff notes are typed at the end of a long shift, so details get shortened or forgotten.',
    'basics.description': 'Let a nurse dictate a short handoff note per patient that the next shift can listen to or read.',
  },
};

export const SAM_TRIAGE: Idea = {
  title: 'Discharge-day reminder texts',
  answers: {
    'basics.title': 'Discharge-day reminder texts',
    'strat.problem': 'Some discharged patients miss their first follow-up visit because nobody reminds them.',
    'basics.description': 'Send a plain text message the day before a follow-up appointment with the time and clinic address.',
    'basics.beneficiaries': 'Discharged patients, and the clinic staff who make reminder calls by hand today.',
    'strat.sponsor': sampleSponsorAnswer('morgan-ellis'),
    'basics.usesAI': false,
    'basics.involvesPHI': true,
    'basics.phiDetail': 'Appointment dates and clinic names only. The clinic schedulers would see them.',
  },
};

export const SAM_MORE_INFO: Idea = {
  title: 'Linen cart tracking tags',
  answers: {
    'basics.title': 'Linen cart tracking tags',
    'strat.problem': 'Staff spend time hunting for linen carts that were left on another floor.',
    'basics.description': 'Attach low-cost tags to linen carts so a screen at the nurses station shows where each cart is.',
    'basics.beneficiaries': 'Nurses and environmental services staff on the medical-surgical units.',
    'strat.sponsor': sampleSponsorAnswer('riley-chen'),
    'basics.usesAI': false,
    'basics.involvesPHI': false,
  },
};

export const SAM_INFO_REQUEST = 'Which unit would try this first, and roughly how many carts would need tags?';

export const JAMIE_DRAFT: Idea = {
  title: 'Pickup-window board for the outpatient pharmacy',
  answers: { 'basics.title': 'Pickup-window board for the outpatient pharmacy' },
};

/** "Uses AI" is Yes and "What would the AI do" is still empty: the form shows the follow-up and will not send yet. */
export const JAMIE_AI_DRAFT: Idea = {
  title: 'Sorting patient portal messages by topic',
  answers: {
    'basics.title': 'Sorting patient portal messages by topic',
    'strat.problem': 'Portal messages pile up in one inbox, so urgent ones wait behind routine ones.',
    'basics.description': 'Group incoming portal messages by topic so the right clinic staff see them first.',
    'basics.beneficiaries': 'Clinic staff who read portal messages, and the patients who write them.',
    'strat.sponsor': sampleSponsorAnswer('morgan-ellis'),
    'basics.usesAI': true,
  },
};

function person(ctx: SeedContext, personaId: string): AuthContext {
  const p = ctx.personas.find((x) => x.id === personaId);
  if (!p) throw new Error(`seed persona "${personaId}" is not defined`);
  return { ...p.auth, roles: [...p.auth.roles] };
}

async function exists(deps: SubmissionDeps, actor: AuthContext, title: string): Promise<boolean> {
  const mine = await deps.submissionReader.listByUser(actor.oid, { limit: 100 });
  return mine.items.some((i) => i.title === title);
}

/** Creates a draft and saves the answers, one call per question the way the form autosaves. */
async function draftWith(deps: SubmissionDeps, actor: AuthContext, idea: Idea): Promise<{ id: string; version: number }> {
  const created = await createDraft(deps, actor, { typeId: 'innovation' });
  const id = created.audience === 'submitter' ? created.view.id : created.submission.id;
  let version = created.version;
  for (const [question, value] of Object.entries(idea.answers)) {
    version = (await saveAnswers(deps, actor, id, { viewId: 'round1', answers: { [question]: value }, expectedVersion: version })).version;
  }
  return { id, version };
}

async function submit(deps: SubmissionDeps, actor: AuthContext, idea: Idea): Promise<{ id: string; version: number }> {
  const { id, version } = await draftWith(deps, actor, idea);
  const done = await runTransition(deps, actor, id, { transitionId: 'submit', expectedVersion: version });
  return { id, version: done.submission.version };
}

export const submitterScenario: SeedScenario = {
  name: 'submitter',
  async run(ctx) {
    const deps: SubmissionDeps = { ...ctx.deps, clock: ctx.clock };
    const sam = person(ctx, 'sam-ortiz');
    const jamie = person(ctx, 'jamie-doe');
    const bea = person(ctx, 'bea-lin');

    if (!(await exists(deps, sam, SAM_DRAFT.title))) await draftWith(deps, sam, SAM_DRAFT);
    if (!(await exists(deps, sam, SAM_TRIAGE.title))) await submit(deps, sam, SAM_TRIAGE);
    if (!(await exists(deps, sam, SAM_MORE_INFO.title))) {
      const { id, version } = await submit(deps, sam, SAM_MORE_INFO);
      await runTransition(deps, bea, id, { transitionId: 'requestInfo', expectedVersion: version, reason: SAM_INFO_REQUEST, askedQuestionIds: ['basics.beneficiaries'] });
    }
    if (!(await exists(deps, jamie, JAMIE_DRAFT.title))) await draftWith(deps, jamie, JAMIE_DRAFT);
    if (!(await exists(deps, jamie, JAMIE_AI_DRAFT.title))) await draftWith(deps, jamie, JAMIE_AI_DRAFT);
  },
};
