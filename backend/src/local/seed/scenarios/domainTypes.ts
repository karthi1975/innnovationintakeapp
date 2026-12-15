export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Sample requests for the eight domain request types (ARCH-domain-request-types), made by driving the real use-cases as the made-up
// people, so a tester can be the analyst, a reviewer or the submitter on requests that already exist. It runs after the sample
// set-up is published. Made-up, harmless content only; sponsors come from the approved sample list. No AI result is seeded.
//
//   every type     one request waiting for the analyst in triage: the analyst page is answered and marked answered with the facts
//                  that meet the type's rule, so the analyst only presses "Confirm routing" and "Send to domain review" (D-66)
//                  one request routed and waiting for the type's reviewer in domainReview
//   Legal          also one waiting in governance (signed off, the decision answers saved and marked, not recorded) and one decided
//   Security       also one draft with a single required IRQ question left empty, so sending is refused and says why
//   Compliance     also one in triage whose analyst page is answered but whose rule is not met: sending is refused until the
//                  analyst overrides the routing with a reason
// The draft belongs to Jamie Doe, not Noor Haddad: Noor has no requests on purpose (paths P01, P03 and P41).
// Safe to run twice: a request whose title already exists for that person is left alone.
import type { AnswerValue, Definition } from '@intake/shared/definitions/types';
import type { AuthContext } from '@intake/shared/ports/models';
import type { HandlerDeps } from '../../../http/types.ts';
import { signOff } from '../../../usecases/review/index.ts';
import { createDraft, runTransition, saveAnswers } from '../../../usecases/submissions/index.ts';
import { confirmRouting, decideRouting } from '../../../usecases/workspace/index.ts';
import { sampleSponsorAnswer, type SampleSponsorKey } from '../sampleSponsors.ts';
import type { SeedContext, SeedScenario } from '../scenario.ts';
import { syntheticAnswers } from './synthetic.ts';

type Answers = Record<string, AnswerValue>;
type Owner = 'sam-ortiz' | 'jamie-doe';

export interface DomainIdea {
  typeId: string;
  title: string;
  by: Owner;
  sponsor: SampleSponsorKey;
  description: string;
}

const idea = (typeId: string, title: string, by: Owner, sponsor: SampleSponsorKey, description: string): DomainIdea => ({ typeId, title, by, sponsor, description });

/** The titles the paths catalog and the tests use. */
export const DOMAIN_REQUESTS = {
  securityTriage: idea('security', 'Security review of a room sensor hub', 'sam-ortiz', 'maria-gomez', 'A small hub that reads temperature sensors in storage rooms and shows them on a page.'),
  securityReview: idea('security', 'Security review of a visitor sign-in tablet', 'jamie-doe', 'morgan-ellis', 'A tablet at the front desk where visitors type their name and who they are visiting.'),
  securityDraft: idea('security', 'Security review of a lab label printer', 'jamie-doe', 'marcus-lee', 'A network label printer for sample tubes in a teaching lab.'),
  complianceTriage: idea('compliance', 'Compliance check for a training tracker', 'sam-ortiz', 'hannah-berg', 'A page that shows which yearly trainings each staff member has finished.'),
  complianceReview: idea('compliance', 'Compliance check for a staff survey tool', 'jamie-doe', 'hannah-berg', 'A hosted tool for short, anonymous staff surveys.'),
  complianceNotMet: idea('compliance', 'Compliance check for a poster printing tool', 'sam-ortiz', 'hannah-berg', 'A web page for ordering printed posters for notice boards.'),
  legalTriage: idea('legal', 'Vendor agreement for a visitor badge kiosk', 'sam-ortiz', 'morgan-ellis', 'A kiosk from an outside vendor that prints visitor badges, under a yearly agreement.'),
  legalReview: idea('legal', 'Software licence for a room booking tool', 'jamie-doe', 'maria-gomez', 'A licensed tool for booking meeting rooms.'),
  legalGovernance: idea('legal', 'Data sharing terms for a parking app', 'sam-ortiz', 'daniel-okafor', 'Terms with an outside company that runs a parking app for staff.'),
  legalDecided: idea('legal', 'Service terms for a shuttle tracker', 'jamie-doe', 'morgan-ellis', 'Terms for a service that shows where the campus shuttle is.'),
  architectureTriage: idea('architecture', 'Design review for a supply tracking service', 'jamie-doe', 'marcus-lee', 'A small service that records when supplies leave the storeroom.'),
  architectureReview: idea('architecture', 'Design review for a hallway display network', 'sam-ortiz', 'daniel-okafor', 'Screens in the hallways that show the daily notice from one place.'),
  edwTriage: idea('edw', 'Weekly clinic wait time report', 'sam-ortiz', 'priya-raman', 'A weekly report of how long visitors wait at each clinic desk.'),
  edwReview: idea('edw', 'Monthly supply usage extract', 'jamie-doe', 'priya-raman', 'A monthly list of how many supplies each unit used.'),
  applicationsTriage: idea('applications', 'Volunteer shift sign-up application', 'jamie-doe', 'maria-gomez', 'A small application where volunteers pick shifts.'),
  applicationsReview: idea('applications', 'Cafeteria menu application', 'sam-ortiz', 'morgan-ellis', 'A small application that shows the cafeteria menu for the week.'),
  aiTriage: idea('ai', 'Draft reply helper for the front desk', 'sam-ortiz', 'priya-raman', 'A helper that suggests a short reply to common visitor questions.'),
  aiReview: idea('ai', 'Meeting notes summary helper', 'jamie-doe', 'priya-raman', 'A helper that writes a short summary of typed meeting notes.'),
  projectManagementTriage: idea('projectManagement', 'Plan the move of the storage room', 'jamie-doe', 'riley-chen', 'A plan for moving the supply storage room to another floor.'),
  projectManagementReview: idea('projectManagement', 'Plan new visitor parking signs', 'sam-ortiz', 'riley-chen', 'A plan for new signs that guide visitors to the parking lots.'),
} as const satisfies Record<string, DomainIdea>;

export type DomainRequestKey = keyof typeof DOMAIN_REQUESTS;

/** The domain that reviews each type (the Data domain reviews EDW). */
export const DOMAIN_OF_TYPE: Readonly<Record<string, string>> = {
  security: 'security',
  compliance: 'compliance',
  legal: 'legal',
  architecture: 'architecture',
  edw: 'data',
  applications: 'applications',
  ai: 'ai',
  projectManagement: 'projectManagement',
};

/** The routing facts that meet each type's rule, and one set that does not. */
const NOT_IN_SERVICE = { 'fact.existingServiceScope': false };
export const MET_FACTS: Readonly<Record<string, Answers>> = {
  security: NOT_IN_SERVICE,
  compliance: { ...NOT_IN_SERVICE, 'fact.selfHosted': true },
  legal: { ...NOT_IN_SERVICE, 'fact.hasAgreement': true },
  architecture: { 'fact.existingSolution': false, 'fact.requiresDesign': true },
  edw: { 'fact.newNonPublicDataAccess': true },
  applications: { 'fact.isApplication': true, 'fact.hasIntegration': false, 'fact.featureWorkOnUniversityApps': false },
  ai: { 'fact.usesAI': true },
  projectManagement: { 'fact.estimatedHours': 81 },
};
const COMPLIANCE_NOT_MET: Answers = { ...NOT_IN_SERVICE, 'fact.selfHosted': false };

/** One request every four hours of a day, so the whole set ends within a few days of where the path requests end. */
const DAYS_BETWEEN = 0.2;

class DomainDriver {
  readonly deps: HandlerDeps;
  constructor(private readonly ctx: SeedContext) {
    this.deps = { ...ctx.deps, clock: ctx.clock };
  }

  person(id: string): AuthContext {
    const p = this.ctx.personas.find((x) => x.id === id);
    if (!p) throw new Error(`seed persona "${id}" is not defined`);
    return { ...p.auth, roles: [...p.auth.roles] };
  }

  reviewer(domain: string): AuthContext {
    const p = this.ctx.personas.find((x) => x.auth.roles.length === 1 && x.auth.roles[0] === `domain:${domain}`);
    if (!p) throw new Error(`no seed reviewer for domain "${domain}"`);
    return { ...p.auth, roles: [...p.auth.roles] };
  }

  get bea(): AuthContext {
    return this.person('bea-lin');
  }

  async exists(i: DomainIdea): Promise<boolean> {
    return (await this.deps.submissionReader.listByUser(this.person(i.by).oid, { limit: 200 })).items.some((x) => x.title === i.title);
  }

  async version(id: string): Promise<number> {
    return (await this.deps.submissionReader.load(id))!.version;
  }

  private async definition(typeId: string): Promise<Definition> {
    return (await this.deps.definitions.getPublished(typeId))!;
  }

  /** The server takes at most 50 answers at a time, so a long form is saved in pieces. */
  private async save(who: AuthContext, id: string, viewId: string, answers: Answers): Promise<void> {
    const entries = Object.entries(answers);
    for (let n = 0; n < entries.length; n += 50) {
      await saveAnswers(this.deps, who, id, { viewId, answers: Object.fromEntries(entries.slice(n, n + 50)), commit: true, expectedVersion: await this.version(id) });
    }
  }

  private round1Over(i: DomainIdea): Answers {
    return {
      'basics.title': i.title,
      'basics.description': i.description,
      'strat.problem': 'The work is done by hand today and is slow and easy to get wrong.',
      'basics.beneficiaries': 'Staff and visitors in the outpatient clinics.',
      'strat.sponsor': sampleSponsorAnswer(i.sponsor),
      'basics.usesAI': i.typeId === 'ai',
      ...(i.typeId === 'ai' ? { 'basics.aiPurpose': 'Suggest wording that a person reads and changes before it is used.' } : {}),
      'basics.involvesPHI': false,
    };
  }

  /** A draft of the type with round 1 saved, leaving out the given questions. */
  async draft(i: DomainIdea, leaveOut: readonly string[] = []): Promise<{ id: string; def: Definition }> {
    const who = this.person(i.by);
    const def = await this.definition(i.typeId);
    const created = await createDraft(this.deps, who, { typeId: i.typeId });
    const id = created.audience === 'submitter' ? created.view.id : created.submission.id;
    const answers = syntheticAnswers(def, 'round1', this.round1Over(i), leaveOut);
    await this.save(who, id, 'round1', answers);
    return { id, def };
  }

  /** Sent by its owner: waiting for the analyst in triage. */
  async submit(i: DomainIdea): Promise<string> {
    const { id } = await this.draft(i);
    await runTransition(this.deps, this.person(i.by), id, { transitionId: 'submit', expectedVersion: await this.version(id) });
    return id;
  }

  async answerPage(id: string, typeId: string, facts: Answers): Promise<void> {
    await this.save(this.bea, id, 'round2', syntheticAnswers(await this.definition(typeId), 'round2', facts));
  }

  async confirmAndSend(id: string): Promise<void> {
    await confirmRouting(this.deps, this.bea, id, { expectedVersion: await this.version(id) });
    await runTransition(this.deps, this.bea, id, { transitionId: 'sendToDomains', expectedVersion: await this.version(id) });
  }

  /** Sent, the analyst page answered so the rule is met, routing confirmed and sent to the domain. */
  async toDomainReview(i: DomainIdea): Promise<string> {
    const id = await this.submit(i);
    await this.answerPage(id, i.typeId, MET_FACTS[i.typeId]!);
    await this.confirmAndSend(id);
    return id;
  }

  async sign(id: string, domain: string): Promise<void> {
    const review = (await this.deps.submissionReader.load(id))!.domainReviews.find((r) => r.domain === domain)!;
    await signOff(this.deps, this.reviewer(domain), id, domain, { comment: `Looks fine from a ${domain} point of view.`, expectedVersion: review.version ?? 0 });
  }

  async toGovernance(id: string): Promise<void> {
    await runTransition(this.deps, this.bea, id, { transitionId: 'toGovernance', governanceBodyId: 'dec', expectedVersion: await this.version(id) });
  }

  /** The decision answers saved and marked answered (the body is the one the request was sent to), without recording the decision. */
  async saveDecision(id: string): Promise<void> {
    const answers = { 'gov.body': 'dec', 'gov.decision': 'approved', 'gov.date': this.deps.clock.now().slice(0, 10) };
    await this.save(this.bea, id, 'governanceDecision', answers);
  }

  async decide(id: string, typeId: string): Promise<void> {
    const answers = syntheticAnswers(await this.definition(typeId), 'governanceDecision', { 'gov.decision': 'approved', 'gov.date': this.deps.clock.now().slice(0, 10) });
    await this.save(this.bea, id, 'governanceDecision', answers);
    await runTransition(this.deps, this.bea, id, { transitionId: 'recordDecision', expectedVersion: await this.version(id) });
  }

  async overrideRouting(id: string, domain: string, reason: string): Promise<void> {
    await decideRouting(this.deps, this.bea, id, domain, { kind: 'override', routed: true, reason, expectedVersion: await this.version(id) });
  }
}

export const domainTypesScenario: SeedScenario = {
  name: 'domainTypes',
  async run(ctx: SeedContext) {
    const d = new DomainDriver(ctx);
    const R = DOMAIN_REQUESTS;
    const next = async (spec: DomainIdea, build: () => Promise<void>): Promise<void> => {
      if (await d.exists(spec)) return;
      ctx.clock.jump(DAYS_BETWEEN);
      await build();
    };

    // For each type: one waiting for the analyst, one waiting for the reviewer.
    const pairs: Array<[DomainIdea, DomainIdea]> = [
      [R.securityTriage, R.securityReview],
      [R.complianceTriage, R.complianceReview],
      [R.legalTriage, R.legalReview],
      [R.architectureTriage, R.architectureReview],
      [R.edwTriage, R.edwReview],
      [R.applicationsTriage, R.applicationsReview],
      [R.aiTriage, R.aiReview],
      [R.projectManagementTriage, R.projectManagementReview],
    ];
    for (const [triage, review] of pairs) {
      await next(triage, async () => {
        const id = await d.submit(triage);
        await d.answerPage(id, triage.typeId, MET_FACTS[triage.typeId]!);
      });
      await next(review, async () => void (await d.toDomainReview(review)));
    }

    // Legal, further on: signed off and waiting for the decision, whose answers are saved and marked but not recorded; and decided.
    await next(R.legalGovernance, async () => {
      const id = await d.toDomainReview(R.legalGovernance);
      await d.sign(id, 'legal');
      await d.toGovernance(id);
      await d.saveDecision(id);
    });
    await next(R.legalDecided, async () => {
      const id = await d.toDomainReview(R.legalDecided);
      await d.sign(id, 'legal');
      await d.toGovernance(id);
      await d.decide(id, 'legal');
    });

    // Compliance with the page answered but the rule not met: the analyst sends it, is refused, and overrides with a reason.
    await next(R.complianceNotMet, async () => {
      const id = await d.submit(R.complianceNotMet);
      await d.answerPage(id, 'compliance', COMPLIANCE_NOT_MET);
    });

    // Security draft: every required IRQ answer but one.
    await next(R.securityDraft, async () => {
      const def = (await d.deps.definitions.getPublished('security'))!;
      const round1 = def.views.find((v) => v.id === 'round1')!;
      const missing = round1.questionIds.find((qid) => qid.startsWith('irq.') && def.questions.find((q) => q.id === qid)?.required);
      if (missing === undefined) throw new Error('the Security definition has no required IRQ question');
      await d.draft(R.securityDraft, [missing]);
    });
  },
};
