export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The path catalog (ARCH-local-mock 2.4): every path a tester can jump to, in plain words, with the person to switch to and the
// screen to open. `GET /api/local/paths` resolves each sample request title to its id and returns the list. The test guide uses
// the same ids (P01, P02, ...). Nothing here is deployed.
import type { LocalPathDto, LocalPathsDto } from '@intake/shared/api/localControls';
import type { HandlerDeps } from '../../../http/types.ts';
import type { PersonaRecord } from '../../personas.ts';
import { BA_ASSESSMENT, BA_TRIAGE_ASSIGNED, BA_TRIAGE_UNASSIGNED } from '../scenarios/ba.ts';
import { DEMO_CONFIRM_ROUTING, DEMO_START_ASSESSMENT, DEMO_TO_GOVERNANCE } from '../scenarios/demo.ts';
import { DOMAIN_OF_TYPE, DOMAIN_REQUESTS, type DomainIdea } from '../scenarios/domainTypes.ts';
import { PAGING_ASSIGNED, SAM_EXTRA } from '../scenarios/paging.ts';
import { PATH_DRAFT_SPONSOR_GONE, PATH_REQUESTS } from '../scenarios/paths.ts';
import { REVIEW_AWAITING, REVIEW_DECIDED_CONDITIONS, REVIEW_DECIDED_DECLINED, REVIEW_FLAGGED, REVIEW_GOVERNANCE, REVIEW_SIGNED } from '../scenarios/review.ts';
import { JAMIE_AI_DRAFT, SAM_DRAFT, SAM_MORE_INFO, SAM_TRIAGE } from '../scenarios/submitter.ts';

type Screen = 'home' | 'newRequest' | 'edit' | 'respond' | 'detail' | 'workspace' | 'governance' | 'domain' | 'domainQueue' | 'admin' | 'sponsors' | 'controls';

interface PathSpec {
  id: string;
  title: string;
  /** The persona id to switch to. */
  persona: string;
  screen: Screen;
  /** The sample request it opens: its title and who filed it. */
  request?: { title: string; owner: 'sam-ortiz' | 'jamie-doe' };
  /** For the `domainQueue` screen: the request type whose queue opens. */
  typeId?: string;
  /** For the `domain` screen. */
  domain?: string;
  note?: string;
}

const sam = (title: string) => ({ title, owner: 'sam-ortiz' as const });
const jamie = (title: string) => ({ title, owner: 'jamie-doe' as const });
const own = (i: DomainIdea) => ({ title: i.title, owner: i.by });
const AI_KEY = 'Needs the AI key. Run the AI step first: no AI answer is stored in the sample data.';
const ANSWERED_PAGE = 'The analyst page is already answered and marked answered, so the routing rule is met. Press Confirm routing, then Send to domain review.';

const D = DOMAIN_REQUESTS;

/** One analyst path and one reviewer path for a type (the Legal, Security queue and EDW reviewer paths are written out above). */
const TYPE_LABEL: Record<string, string> = { security: 'Security', compliance: 'Compliance', legal: 'Legal', architecture: 'Architecture', edw: 'EDW', applications: 'Applications Portfolio', ai: 'AI', projectManagement: 'Project Management' };
const REVIEWER_OF: Record<string, string> = { security: 'reviewer-security', compliance: 'reviewer-compliance', architecture: 'reviewer-architecture', applications: 'reviewer-applications-portfolio', ai: 'reviewer-ai', projectManagement: 'reviewer-project-management' };
const GENERIC: Array<[string, number, DomainIdea, DomainIdea | undefined]> = [
  ['security', 50, D.securityTriage, D.securityReview],
  ['compliance', 52, D.complianceTriage, D.complianceReview],
  ['architecture', 54, D.architectureTriage, D.architectureReview],
  ['applications', 56, D.applicationsTriage, D.applicationsReview],
  ['ai', 58, D.aiTriage, D.aiReview],
  ['projectManagement', 60, D.projectManagementTriage, D.projectManagementReview],
  ['edw', 62, D.edwTriage, undefined],
];
const genericPaths = (): PathSpec[] =>
  GENERIC.flatMap(([typeId, n, triage, review]): PathSpec[] => [
    { id: `P${n}`, title: `Take a ${TYPE_LABEL[typeId]} request from triage: confirm routing, send to the domain`, persona: 'bea-lin', screen: 'workspace', request: own(triage), note: ANSWERED_PAGE },
    ...(review ? [{ id: `P${n + 1}`, title: `Review a ${TYPE_LABEL[typeId]} request as its domain reviewer`, persona: REVIEWER_OF[typeId]!, screen: 'domain' as const, domain: DOMAIN_OF_TYPE[typeId]!, request: own(review) }] : []),
  ]);

export const PATH_CATALOG: readonly PathSpec[] = [
  { id: 'P01', title: 'Start a first request in Form mode', persona: 'noor-haddad', screen: 'newRequest', note: 'Noor has no requests, so everything starts blank.' },
  { id: 'P02', title: 'Start a first request in AI mode', persona: 'noor-haddad', screen: 'newRequest', note: AI_KEY },
  { id: 'P03', title: 'See the empty lists: no requests and nothing needing attention', persona: 'noor-haddad', screen: 'home' },
  { id: 'P04', title: 'Resume a draft that stopped at question 4', persona: 'sam-ortiz', screen: 'edit', request: sam(SAM_DRAFT.title) },
  { id: 'P05', title: 'Finish a draft whose "what would the AI do" answer is still empty', persona: 'jamie-doe', screen: 'edit', request: jamie(JAMIE_AI_DRAFT.title) },
  { id: 'P06', title: 'Answer the analyst who asked you for more information', persona: 'sam-ortiz', screen: 'respond', request: sam(SAM_MORE_INFO.title) },
  { id: 'P07', title: 'Upload a file to a draft, wait for the virus check, then download it', persona: 'sam-ortiz', screen: 'edit', request: sam(SAM_DRAFT.title), note: 'The draft already holds one clean sample file.' },
  { id: 'P08', title: 'Read a request you withdrew', persona: 'sam-ortiz', screen: 'detail', request: sam(SAM_EXTRA.withdrawn) },
  { id: 'P09', title: 'Undo a disqualification with a reason, then try it as the other analyst', persona: 'bea-lin', screen: 'workspace', request: sam(SAM_EXTRA.disqualified), note: 'Switch to Ana Shah to see an undo by another analyst refused.' },
  { id: 'P10', title: 'Take a new request from triage, assign it, and try the second analyst', persona: 'bea-lin', screen: 'workspace', request: jamie(BA_TRIAGE_UNASSIGNED.title) },
  { id: 'P11', title: 'Carry on round 2 of a request you already took', persona: 'bea-lin', screen: 'workspace', request: sam(PAGING_ASSIGNED.title), note: 'A few round 2 answers are saved as your private draft, and one approved question waits to be sent. Confirm the carried answers and press Mark all answered.' },
  { id: 'P12', title: 'Assess a request: confirm carried answers, decide on Innovation, set the routing', persona: 'bea-lin', screen: 'workspace', request: jamie(BA_ASSESSMENT.title), note: `AI prefill and routing facts: ${AI_KEY}` },
  { id: 'P13', title: 'Sign off a domain review, or assign it to yourself', persona: 'reviewer-security', screen: 'domain', domain: 'security', request: sam(REVIEW_AWAITING.title) },
  { id: 'P14', title: 'Review as a person who holds two domains', persona: 'reviewer-two-domains', screen: 'domain', domain: 'security', request: sam(REVIEW_AWAITING.title) },
  { id: 'P15', title: 'See a blocked file on a request, and the files from analyst and reviewer', persona: 'bea-lin', screen: 'workspace', request: sam(REVIEW_AWAITING.title), note: 'The blocked file shows as not allowed to download. "Block the next upload" in the test controls makes another.' },
  { id: 'P16', title: 'Resolve a flag that says a domain was routed by mistake', persona: 'bea-lin', screen: 'workspace', request: sam(REVIEW_FLAGGED.title), note: 'The submitter cannot see the flag while it is open.' },
  { id: 'P17', title: 'Try to send to governance while a sign-off is still missing', persona: 'bea-lin', screen: 'governance', request: sam(REVIEW_AWAITING.title) },
  { id: 'P18', title: 'Withdraw a sign-off with a reason, or send an all-signed request to governance', persona: 'bea-lin', screen: 'workspace', request: jamie(REVIEW_SIGNED.title) },
  { id: 'P19', title: 'Record a governance decision', persona: 'bea-lin', screen: 'governance', request: jamie(REVIEW_GOVERNANCE.title) },
  { id: 'P20', title: 'Review again after answers changed since Security signed', persona: 'reviewer-security', screen: 'domain', domain: 'security', request: jamie(PATH_REQUESTS.staleSignOff.title) },
  { id: 'P21', title: 'Read a decision: approved with conditions', persona: 'sam-ortiz', screen: 'detail', request: sam(REVIEW_DECIDED_CONDITIONS.title) },
  { id: 'P22', title: 'Read a decision: declined', persona: 'jamie-doe', screen: 'detail', request: jamie(REVIEW_DECIDED_DECLINED.title) },
  { id: 'P23', title: 'Read a decision: approved', persona: 'sam-ortiz', screen: 'detail', request: sam(PATH_REQUESTS.approved.title) },
  { id: 'P24', title: 'Read a decision: deferred', persona: 'jamie-doe', screen: 'detail', request: jamie(PATH_REQUESTS.deferred.title) },
  { id: 'P25', title: 'Reopen a decided request', persona: 'ada-park', screen: 'workspace', request: sam(REVIEW_DECIDED_CONDITIONS.title) },
  { id: 'P26', title: 'Track the Security questionnaire (IRQ) after the decision', persona: 'reviewer-security', screen: 'domain', domain: 'security', request: sam(PATH_REQUESTS.approved.title) },
  { id: 'P27', title: 'Security sign-off blocked until the questionnaire (IRQ) is completed; copy answers across', persona: 'reviewer-security', screen: 'domain', domain: 'security', request: sam(PATH_REQUESTS.noAgreement.title), note: 'There is no agreement, so the HECVAT shows as not needed.' },
  { id: 'P28', title: 'Answer the Data (EDW) intake questions and sign off', persona: 'reviewer-data', screen: 'domain', domain: 'data', request: sam(PATH_REQUESTS.noAgreement.title), note: 'Whether the customer is internal or external is already answered. Two required questions are left.' },
  { id: 'P29', title: 'Governance refused until a HECVAT is attached; upload one and record its result', persona: 'bea-lin', screen: 'workspace', request: jamie(PATH_REQUESTS.vendorHecvat.title), note: 'Download the sample HECVAT from "Vendor invoice portal" (path P30) to upload it here.' },
  { id: 'P30', title: 'Download the clean sample HECVAT and read it for the score', persona: 'bea-lin', screen: 'workspace', request: sam(PATH_REQUESTS.vendorFile.title), note: `Scoring: ${AI_KEY}` },
  { id: 'P31', title: 'Waive a HECVAT with a reason', persona: 'bea-lin', screen: 'workspace', request: sam(PATH_REQUESTS.hecvatWaived.title) },
  { id: 'P32', title: 'A HECVAT kept outside the app', persona: 'bea-lin', screen: 'workspace', request: jamie(PATH_REQUESTS.keptOutside.title), note: 'Turn "Uploads" off in the test controls to see why uploading is not offered.' },
  { id: 'P33', title: 'Answer the Lean Business Case questions the submitter and analyst share', persona: 'sam-ortiz', screen: 'detail', request: sam(PATH_REQUESTS.sharedAnswers.title), note: 'Open the same request as Bea Lin in a second tab: a saved answer shows in both at once.' },
  { id: 'P34', title: 'Issue the Lean Business Case again after an answer changed', persona: 'bea-lin', screen: 'workspace', request: jamie(PATH_REQUESTS.lbcOutOfDate.title) },
  { id: 'P35', title: 'Edit the sample draft of the request type, see "Not decided" badges, and publish', persona: 'ada-park', screen: 'admin' },
  { id: 'P36', title: 'Turn test switches on: AI failures, virus check, uploads, scoring, directory', persona: 'sam-ortiz', screen: 'controls' },
  { id: 'P37', title: 'Data sign-off blocked until the Data (EDW) intake questions are answered', persona: 'reviewer-data', screen: 'domain', domain: 'data', request: sam(PATH_REQUESTS.noAgreement.title), note: 'The sign-off button says which questions are still empty. Answer them and it opens.' },
  { id: 'P38', title: 'Governance blocked until the HECVAT result is recorded, though the file is attached', persona: 'bea-lin', screen: 'governance', request: jamie(PATH_REQUESTS.hecvatResultMissing.title), note: 'Record the result (the outcome is required), then send to governance again.' },
  { id: 'P39', title: 'Send a draft whose sponsor is no longer approved', persona: 'sam-ortiz', screen: 'edit', request: sam(PATH_DRAFT_SPONSOR_GONE.title), note: 'Riley Chen was on the approved list when this was saved. Choose another sponsor from the list, then send.' },
  { id: 'P40', title: 'Add, edit and make a sponsor inactive; set who submitters contact', persona: 'ada-park', screen: 'sponsors' },
  { id: 'P41', title: 'Your sponsor is not on the list: read what to do and save for later', persona: 'noor-haddad', screen: 'newRequest', note: 'At the sponsor question, type a name that is not on the list, for example "Taylor".' },
  { id: 'P42', title: 'Take a Legal request from triage: confirm routing, send to the domain', persona: 'bea-lin', screen: 'workspace', request: own(D.legalTriage), note: 'The page is already answered, with "Is there an agreement (contract) involved?" as Yes, so Legal is routed. Press Confirm routing, then Send to domain review.' },
  { id: 'P43', title: 'Send a request whose rule is not met, then override the routing with a reason', persona: 'bea-lin', screen: 'workspace', request: own(D.complianceNotMet), note: 'The Compliance page says the solution is not self hosted, so sending is refused until you override with a reason.' },
  { id: 'P44', title: 'Sign off a Legal request as the Legal reviewer', persona: 'reviewer-legal', screen: 'domain', domain: 'legal', request: own(D.legalReview) },
  { id: 'P45', title: 'Record the governance decision on a Legal request', persona: 'bea-lin', screen: 'governance', request: own(D.legalGovernance), note: 'Legal has already signed off, and the decision (Approved, the body and a date) is saved and marked answered. Press Record decision.' },
  { id: 'P46', title: 'Read a decided Legal request', persona: 'jamie-doe', screen: 'detail', request: own(D.legalDecided) },
  { id: 'P47', title: 'Send a Security draft with one required question still empty', persona: 'jamie-doe', screen: 'edit', request: own(D.securityDraft), note: 'Sending says which question needs an answer. Answer it and send again.' },
  { id: 'P48', title: 'Open the Security reviewer queue', persona: 'reviewer-security', screen: 'domainQueue', typeId: 'security', note: 'The Security request waiting for sign-off is "' + D.securityReview.title + '".' },
  { id: 'P49', title: 'Review an EDW request as the Data reviewer', persona: 'reviewer-data', screen: 'domain', domain: 'data', request: own(D.edwReview), note: 'EDW requests are reviewed by the Data domain.' },
  ...genericPaths(),
  // The demo run (D-66): one Innovation request per stage, each filled in up to the step it shows, in the order a presenter walks them.
  { id: 'P63', title: 'Demo: Start the assessment on a request whose round 2 is answered', persona: 'bea-lin', screen: 'workspace', request: sam(DEMO_START_ASSESSMENT.title), note: 'Round 2 is answered and marked answered, and the carried answers are confirmed. Press Start assessment.' },
  { id: 'P64', title: 'Demo: Confirm routing and send to domain review', persona: 'bea-lin', screen: 'workspace', request: jamie(DEMO_CONFIRM_ROUTING.title), note: 'Round 3 is answered and Innovation is decided. Press Confirm routing, then Send to domain review.' },
  { id: 'P65', title: 'Demo: Sign off as the AI, Applications / Portfolio, Data, Innovation and Project Management reviewers', persona: 'reviewer-ai', screen: 'domain', domain: 'ai', request: sam(SAM_TRIAGE.title), note: 'Opens as Rae Kim (AI). Nothing blocks any sign-off. Switch to Pia Olsen, Dev Patel, Ira Quinn and Lee Ortiz in turn; each finds the request in the Domain queue.' },
  { id: 'P66', title: 'Demo: Send an all-signed request to governance', persona: 'bea-lin', screen: 'governance', request: sam(DEMO_TO_GOVERNANCE.title), note: 'Architecture and Project Management have signed. Choose the governance body and press Send to governance.' },
  { id: 'P67', title: 'Demo: Approve a request at governance as the administrator', persona: 'ada-park', screen: 'governance', request: sam(BA_TRIAGE_ASSIGNED.title), note: 'The request is assigned to Ada Park, and the decision (EAC, Approved, a date) is saved and marked answered. Press Record decision.' },
  { id: 'P68', title: 'Demo: Read the result as the submitter', persona: 'sam-ortiz', screen: 'detail', request: sam(BA_TRIAGE_ASSIGNED.title), note: 'Before P67 the request shows as with governance. After it, the decision shows.' },
];

function linkFor(spec: PathSpec, id: string | undefined): string {
  switch (spec.screen) {
    case 'home':
      return '/home';
    case 'newRequest':
      return '/new/innovation';
    case 'admin':
      return '/admin/types/innovation';
    case 'sponsors':
      return '/admin/sponsors';
    case 'controls':
      return '/local/controls';
    case 'edit':
      return `/submissions/${id}/edit`;
    case 'respond':
      return `/submissions/${id}/respond`;
    case 'detail':
      return `/submissions/${id}`;
    case 'workspace':
      return `/submissions/${id}/workspace`;
    case 'governance':
      return `/submissions/${id}/governance`;
    case 'domain':
      return `/submissions/${id}/domains/${spec.domain}`;
    case 'domainQueue':
      return `/domains?type=${spec.typeId ?? 'innovation'}`;
  }
}

/** The catalog with every sample request title resolved to its id. A path whose request is not in the data is left out. */
export async function resolvePaths(deps: Pick<HandlerDeps, 'submissionReader'>, personas: readonly PersonaRecord[]): Promise<LocalPathsDto> {
  const idsByOwner = new Map<string, Map<string, string>>();
  const idsOf = async (ownerId: string): Promise<Map<string, string>> => {
    const known = idsByOwner.get(ownerId);
    if (known) return known;
    const owner = personas.find((p) => p.id === ownerId);
    const titles = new Map<string, string>();
    let cursor: string | undefined;
    do {
      const page = await deps.submissionReader.listByUser(owner?.auth.oid ?? '', { limit: 100, ...(cursor !== undefined ? { cursor } : {}) });
      for (const item of page.items) titles.set(item.title, item.id);
      cursor = page.cursor;
    } while (cursor !== undefined);
    idsByOwner.set(ownerId, titles);
    return titles;
  };

  const items: LocalPathDto[] = [];
  for (const spec of PATH_CATALOG) {
    const who = personas.find((p) => p.id === spec.persona);
    if (!who) continue;
    let requestId: string | undefined;
    if (spec.request) {
      requestId = (await idsOf(spec.request.owner)).get(spec.request.title);
      if (requestId === undefined) continue;
    }
    items.push({
      id: spec.id,
      title: spec.title,
      persona: { id: who.id, name: who.auth.name },
      link: linkFor(spec, requestId),
      ...(spec.request ? { requestTitle: spec.request.title } : {}),
      ...(spec.note !== undefined ? { note: spec.note } : {}),
    });
  }
  return { items };
}
