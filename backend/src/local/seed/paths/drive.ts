export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The steps a sample request goes through, each one a real use-case run as the person who would do it. Made-up content only.
import type { AnswerValue } from '@intake/shared/definitions/types';
import type { AuthContext } from '@intake/shared/ports/models';
import type { HandlerDeps } from '../../../http/types.ts';
import { getDoors, issueDocument, recordElsewhere, saveDoorAnswers, updateExternalForm, waiveRequirement } from '../../../usecases/doors/index.ts';
import { signOff } from '../../../usecases/review/index.ts';
import { createDraft, runTransition, saveAnswers } from '../../../usecases/submissions/index.ts';
import { assignRequest, confirmCarried, confirmRouting, decideRouting, getWorkspaceView } from '../../../usecases/workspace/index.ts';
import type { SeedContext } from '../scenario.ts';
import { syntheticAnswers } from '../scenarios/synthetic.ts';
import { sampleSponsorAnswer } from '../sampleSponsors.ts';

export type Answers = Record<string, AnswerValue>;

export interface PathIdea {
  title: string;
  problem: string;
  description: string;
  /** Who files it. */
  by: 'sam-ortiz' | 'jamie-doe';
}

/** Round 1: no AI and no patient information, so only the domains a path names are routed. */
const round1 = (i: PathIdea, sponsor: AnswerValue): Answers => ({
  'basics.title': i.title,
  'strat.problem': i.problem,
  'basics.description': i.description,
  'basics.beneficiaries': 'Staff and visitors in the outpatient clinics.',
  'strat.sponsor': sponsor,
  'basics.usesAI': false,
  'basics.involvesPHI': false,
});

export class PathDriver {
  readonly deps: HandlerDeps;
  constructor(private readonly ctx: SeedContext) {
    this.deps = { ...ctx.deps, clock: ctx.clock };
  }

  person(id: string): AuthContext {
    const p = this.ctx.personas.find((x) => x.id === id);
    if (!p) throw new Error(`seed persona "${id}" is not defined`);
    return { ...p.auth, roles: [...p.auth.roles] };
  }

  get bea(): AuthContext {
    return this.person('bea-lin');
  }

  async exists(idea: PathIdea): Promise<boolean> {
    return (await this.deps.submissionReader.listByUser(this.person(idea.by).oid, { limit: 200 })).items.some((i) => i.title === idea.title);
  }

  async version(id: string): Promise<number> {
    return (await this.deps.submissionReader.load(id))!.version;
  }

  /** Opens a draft as its owner and saves a complete round 1 with this sponsor (chosen from the list). Returns the request id and its version. */
  async draft(idea: PathIdea, sponsor: AnswerValue = sampleSponsorAnswer('morgan-ellis')): Promise<{ id: string; version: number }> {
    const who = this.person(idea.by);
    const created = await createDraft(this.deps, who, { typeId: 'innovation' });
    const id = created.audience === 'submitter' ? created.view.id : created.submission.id;
    const saved = await saveAnswers(this.deps, who, id, { viewId: 'round1', answers: round1(idea, sponsor), expectedVersion: created.version });
    return { id, version: saved.version };
  }

  /** Files the request as its owner and sends it to the analysts. */
  async submit(idea: PathIdea): Promise<string> {
    const who = this.person(idea.by);
    const { id, version } = await this.draft(idea);
    await runTransition(this.deps, who, id, { transitionId: 'submit', expectedVersion: version });
    return id;
  }

  private async def() {
    return (await this.deps.definitions.getPublished('innovation'))!;
  }

  async baSave(id: string, viewId: string, skip: string[], over: Answers = {}): Promise<void> {
    const def = await this.def();
    await saveAnswers(this.deps, this.bea, id, { viewId, answers: syntheticAnswers(def, viewId, over, skip), commit: true, expectedVersion: await this.version(id) });
  }

  async confirmView(id: string, viewId: string, keep: readonly string[] = []): Promise<string[]> {
    const w = await getWorkspaceView(this.deps, this.bea, id);
    const ids = w.carried.filter((c) => c.viewId === viewId && c.status === 'suggested' && !keep.includes(c.targetId)).map((c) => c.targetId);
    if (ids.length > 0) await confirmCarried(this.deps, this.bea, id, { viewId, questionIds: ids, expectedVersion: await this.version(id) });
    return ids;
  }

  /** The analyst takes the request, answers round 2 with these routing facts, and starts the assessment. */
  async toAssessment(id: string, facts: Answers): Promise<void> {
    await assignRequest(this.deps, this.bea, id, { oid: this.bea.oid, expectedVersion: await this.version(id) });
    const carried = await this.confirmView(id, 'round2', Object.keys(facts));
    await this.baSave(id, 'round2', carried, facts);
    await runTransition(this.deps, this.bea, id, { transitionId: 'startAssessment', expectedVersion: await this.version(id) });
  }

  /** Round 3 answered, Innovation not routed, routing confirmed, and the request sent to the domains. */
  async toDomains(id: string): Promise<void> {
    await this.answerRound3(id);
    await this.confirmAndSend(id);
  }

  async answerRound3(id: string, over: Answers = {}): Promise<void> {
    const carried3 = await this.confirmView(id, 'round3', Object.keys(over));
    await this.baSave(id, 'round3', carried3, over);
  }

  async confirmAndSend(id: string): Promise<void> {
    await decideRouting(this.deps, this.bea, id, 'innovation', { kind: 'manual', routed: false, reason: 'A service improvement, not a new product.', expectedVersion: await this.version(id) });
    await confirmRouting(this.deps, this.bea, id, { expectedVersion: await this.version(id) });
    await runTransition(this.deps, this.bea, id, { transitionId: 'sendToDomains', expectedVersion: await this.version(id) });
  }

  /** A person with a domain role, one holding only that domain. */
  reviewer(domain: string): AuthContext {
    const p = this.ctx.personas.find((x) => x.auth.roles.length === 1 && x.auth.roles[0] === `domain:${domain}`);
    if (!p) throw new Error(`no seed reviewer for domain "${domain}"`);
    return { ...p.auth, roles: [...p.auth.roles] };
  }

  async sign(id: string, domain: string): Promise<void> {
    const review = (await this.deps.submissionReader.load(id))!.domainReviews.find((r) => r.domain === domain)!;
    await signOff(this.deps, this.reviewer(domain), id, domain, { comment: `Looks fine from a ${domain} point of view.`, expectedVersion: review.version ?? 0 });
  }

  async toGovernance(id: string): Promise<void> {
    await runTransition(this.deps, this.bea, id, { transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: await this.version(id) });
  }

  async decide(id: string, decision: 'approved' | 'deferred'): Promise<void> {
    const answers = { 'gov.decision': decision, 'gov.date': this.deps.clock.now().slice(0, 10) };
    await saveAnswers(this.deps, this.bea, id, { viewId: 'governanceDecision', answers, expectedVersion: await this.version(id) });
    await runTransition(this.deps, this.bea, id, { transitionId: 'recordDecision', expectedVersion: await this.version(id) });
  }

  // ── doors ──

  private async requirementVersion(id: string, who: AuthContext, requirementId: string): Promise<number> {
    const r = (await getDoors(this.deps, who, id)).requirements.find((x) => x.requirementId === requirementId);
    if (!r) throw new Error(`no requirement ${requirementId} on this request`);
    return r.version;
  }

  /** The Security reviewer tracks the Inherent Risk Questionnaire in its outside system. */
  async irq(id: string, statusId: 'submitted' | 'inReview' | 'completed', reference: string, notes?: string): Promise<void> {
    const who = this.reviewer('security');
    await updateExternalForm(this.deps, who, id, 'security.irq', { statusId, reference, ...(notes !== undefined ? { notes } : {}), expectedVersion: await this.requirementVersion(id, who, 'security.irq') });
  }

  async waive(id: string, requirementId: string, reason: string): Promise<void> {
    await waiveRequirement(this.deps, this.bea, id, requirementId, { reason, expectedVersion: await this.requirementVersion(id, this.bea, requirementId) });
  }

  async keptOutside(id: string, requirementId: string, location: string, reason: string): Promise<void> {
    await recordElsewhere(this.deps, this.bea, id, requirementId, { location, reason, expectedVersion: await this.requirementVersion(id, this.bea, requirementId) });
  }

  /** Door answers saved by the analyst and published at once. */
  async doorAnswers(id: string, requirementId: string, answers: Answers): Promise<void> {
    const overview = await getDoors(this.deps, this.bea, id);
    const baseRevs = Object.fromEntries(Object.keys(answers).map((q) => [q, overview.answerRevs[q] ?? 0]));
    await saveDoorAnswers(this.deps, this.bea, id, { requirementId, answers, baseRevs, commit: true });
  }

  async issue(id: string, requirementId: string): Promise<void> {
    const r = (await getDoors(this.deps, this.bea, id)).requirements.find((x) => x.requirementId === requirementId)!;
    await issueDocument(this.deps, this.bea, id, requirementId, { expectedSeq: r.latestSnapshot?.seq ?? 0 });
  }
}
