export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Sample AI drafts for the score, summary and follow-up screens (T23), so Checkpoint 7 has something to look at. There is no model in
// a seed run, so the jobs and the drafts are written here as a finished job would leave them; every confirmation is then made by the
// real use-cases as the persona who may make it. Made-up content only: the quotes are copied from the sample requests themselves.
//   REVIEW_AWAITING (Sam, domain review): Security has a draft score waiting; AI's score was accepted by its reviewer; Compliance's was
//                   edited by its reviewer. Sam sees two scores, both labelled as from a sample rubric.
//   REVIEW_GOVERNANCE (Jamie, governance): a draft summary waits for the analyst.
//   REVIEW_DECIDED_CONDITIONS (Sam, decided): a confirmed summary, which Sam reads.
//   BA_TRIAGE_UNASSIGNED (Jamie, triage): three proposed follow-up questions waiting for the analyst.
//   PAGING_ASSIGNED (Sam, triage, assigned to the analyst): two proposals; the analyst approved one, which waits to be sent with "Ask for more information" (path P11).
// Safe to run twice: a request that already has a draft of that kind is left alone.
import type { AuthContext } from '@intake/shared/ports/models';
import type { AiJob, AiSuggestion } from '@intake/shared/ports/index';
import { suggestionId } from '../../../ai/suggestionIds.ts';
import { decideFollowUp } from '../../../usecases/followUps/index.ts';
import { loadSubmission, toAggregate } from '../../../usecases/submissions/access.ts';
import { decideDomainScore } from '../../../usecases/review/index.ts';
import type { AiDeps } from '../../../usecases/ai/deps.ts';
import type { SeedContext, SeedScenario } from '../scenario.ts';
import { BA_TRIAGE_UNASSIGNED } from './ba.ts';
import { PAGING_ASSIGNED } from './paging.ts';
import { REVIEW_AWAITING, REVIEW_DECIDED_CONDITIONS, REVIEW_GOVERNANCE } from './review.ts';

const person = (ctx: SeedContext, id: string): AuthContext => {
  const p = ctx.personas.find((x) => x.id === id);
  if (!p) throw new Error(`seed persona "${id}" is not defined`);
  return { ...p.auth, roles: [...p.auth.roles] };
};

/** The reviewer who holds only this domain. */
const reviewerOf = (ctx: SeedContext, domain: string): AuthContext => {
  const p = ctx.personas.find((x) => x.auth.roles.length === 1 && x.auth.roles[0] === `domain:${domain}`);
  if (!p) throw new Error(`no seed reviewer for domain "${domain}"`);
  return { ...p.auth, roles: [...p.auth.roles] };
};

const SAMPLE_RUBRIC = 'sample-overall';

export const scoredScenario: SeedScenario = {
  name: 'scored',
  async run(ctx) {
    const deps = { ...ctx.deps, clock: ctx.clock } as AiDeps;
    const bea = person(ctx, 'bea-lin');
    const owners = { 'sam-ortiz': person(ctx, 'sam-ortiz'), 'jamie-doe': person(ctx, 'jamie-doe') };
    const idOf = async (by: keyof typeof owners, title: string): Promise<string | undefined> =>
      (await deps.submissionReader.listByUser(owners[by].oid, { limit: 100 })).items.find((i) => i.title === title)?.id;
    const has = async (id: string, task: AiSuggestion['task']): Promise<boolean> => (await deps.aiSuggestions.list(id)).some((s) => s.task === task);
    const textOf = async (id: string, question: string): Promise<string> => {
      const v = (await deps.submissionReader.load(id))?.answers[question];
      return typeof v === 'string' ? v : '';
    };

    /** One finished job and its drafts, as the worker leaves them. */
    const addDrafts = async (id: string, task: AiSuggestion['task'], payloads: unknown[], domain?: string): Promise<string[]> => {
      const job: AiJob = {
        id: deps.ids.ulid(),
        submissionId: id,
        task,
        ...(domain !== undefined ? { domain } : {}),
        status: 'succeeded',
        requestedBy: bea.oid,
        createdAt: deps.clock.now(),
        finishedAt: deps.clock.now(),
        model: 'sample-model',
        promptVersion: `${task}@1`,
      };
      await deps.aiJobs.createJob(job);
      const drafts: AiSuggestion[] = payloads.map((payload, i) => ({ id: suggestionId(job.id, i + 1), submissionId: id, jobId: job.id, task, payload, verified: true }));
      await deps.aiSuggestions.putMany(drafts);
      return drafts.map((d) => d.id);
    };

    // ── scores ──
    const awaiting = await idOf('sam-ortiz', REVIEW_AWAITING.title);
    if (awaiting && !(await has(awaiting, 'domainScore'))) {
      const def = (await deps.definitions.getPublished('innovation'))!;
      const rubric = def.rubrics.find((r) => r.id === SAMPLE_RUBRIC)!;
      const problem = await textOf(awaiting, 'strat.problem');
      const description = await textOf(awaiting, 'basics.description');
      const draft = (domain: string, ratings: [string, number, string][]) => {
        const criteria = ratings.map(([id, score, note], i) => ({ id, label: rubric.criteria.find((c) => c.id === id)!.label, score, note, quote: (i % 2 === 0 ? problem : description).slice(0, 48) }));
        const score = Math.round((criteria.reduce((s, c) => s + c.score, 0) / criteria.length) * 10) / 10;
        return { domain, rubricId: rubric.id, sample: true, score, rationale: 'A sample draft for a person to check.', criteria, unratedCriterionIds: rubric.criteria.filter((c) => !ratings.some((r) => r[0] === c.id)).map((c) => c.id) };
      };
      const reviewVersion = async (domain: string): Promise<number> => (await deps.submissionReader.load(awaiting))!.domainReviews.find((r) => r.domain === domain)?.version ?? 0;

      await addDrafts(awaiting, 'domainScore', [draft('security', [['strategicFit', 4, 'The need is stated plainly.'], ['patientAndClinicalValue', 3, 'The benefit is for visitors, not patients.'], ['feasibilityAndRisk', 4, 'A small, self-contained tool.']])], 'security');

      const [aiDraft] = await addDrafts(awaiting, 'domainScore', [draft('ai', [['strategicFit', 3, 'It fits a stated goal.'], ['feasibilityAndRisk', 3, 'The AI part is small.']])], 'ai');
      await decideDomainScore(deps, reviewerOf(ctx, 'ai'), awaiting, 'ai', { suggestionId: aiDraft!, decision: 'accept', expectedVersion: await reviewVersion('ai') });

      const [complianceDraft] = await addDrafts(awaiting, 'domainScore', [draft('compliance', [['financialViability', 3, 'Costs are not stated.'], ['feasibilityAndRisk', 3, 'Self hosted.']])], 'compliance');
      await decideDomainScore(deps, reviewerOf(ctx, 'compliance'), awaiting, 'compliance', {
        suggestionId: complianceDraft!,
        decision: 'edit',
        editedScore: 4,
        editedRationale: 'Self hosted, so the review is routine.',
        expectedVersion: await reviewVersion('compliance'),
      });
    }

    // ── summaries ──
    const summaryFor = async (id: string): Promise<{ text: string; quotes: string[] }> => {
      const problem = await textOf(id, 'strat.problem');
      const description = await textOf(id, 'basics.description');
      return { text: `The request: ${description} It is needed because ${problem.charAt(0).toLowerCase()}${problem.slice(1)} Cost and timing are not stated. This is a sample draft for a person to check.`, quotes: [problem.slice(0, 48), description.slice(0, 48)] };
    };
    const governance = await idOf('jamie-doe', REVIEW_GOVERNANCE.title);
    if (governance && !(await has(governance, 'committeeSummary'))) await addDrafts(governance, 'committeeSummary', [await summaryFor(governance)]);

    const decided = await idOf('sam-ortiz', REVIEW_DECIDED_CONDITIONS.title);
    if (decided && !(await has(decided, 'committeeSummary'))) {
      // The request is already decided, past the stage where a summary is confirmed, so its confirmation is written as it would have
      // been in governance: the draft, the confirmed text on the request and the decision on the draft, in one commit.
      const [sid] = await addDrafts(decided, 'committeeSummary', [await summaryFor(decided)]);
      const { ws } = await loadSubmission(deps, decided);
      const draft = (await deps.aiSuggestions.list(decided)).find((s) => s.id === sid)!;
      const at = deps.clock.now();
      const next = { ...ws, committeeSummary: { text: (draft.payload as { text: string }).text, confirmedBy: bea.name, confirmedByOid: bea.oid, confirmedAt: at, edited: false, suggestionId: draft.id }, updatedAt: at };
      const event = { id: deps.ids.ulid(), submissionId: decided, typeId: ws.typeId, at, actor: { oid: bea.oid, name: bea.name }, action: 'ai.decided', visibility: 'staff' as const, detail: { task: 'committeeSummary', suggestionId: draft.id, jobId: draft.jobId, decision: 'accepted' } };
      await deps.submissionWriter.commit(toAggregate(next), ws.version, [event], [], [{ ...draft, decision: { by: bea.oid, at, accepted: true, outcome: 'accepted' } }]);
    }

    // ── follow-up questions ──
    const proposal = (label: string, type: 'longText' | 'yesNo', evidence: string, help?: string) => ({ label, ...(help ? { help } : {}), type, rationale: 'The request does not say.', evidence: [{ quote: evidence.slice(0, 48), source: 'What problem would this solve?' }] });
    const unassigned = await idOf('jamie-doe', BA_TRIAGE_UNASSIGNED.title);
    if (unassigned && !(await has(unassigned, 'followUps'))) {
      const problem = await textOf(unassigned, 'strat.problem');
      await addDrafts(unassigned, 'followUps', [
        proposal('Which entrance would the first kiosk go beside?', 'longText', problem, 'Name the entrance or the lobby.'),
        proposal('Would the kiosk need to show clinic opening hours as well as the route?', 'yesNo', problem),
        proposal('Who would keep the clinic list up to date?', 'longText', problem),
      ]);
    }
    const assigned = await idOf(PAGING_ASSIGNED.by, PAGING_ASSIGNED.title);
    if (assigned && !(await has(assigned, 'followUps'))) {
      const problem = await textOf(assigned, 'strat.problem');
      const [first] = await addDrafts(assigned, 'followUps', [
        proposal('Which supply rooms would try the reminders first?', 'longText', problem, 'A short list is enough.'),
        proposal('Would the reminder go to one person or to a group?', 'longText', problem),
      ]);
      await decideFollowUp(deps, bea, assigned, first!, { decision: 'accept', expectedVersion: (await deps.submissionReader.load(assigned))!.version });
    }
  },
};
