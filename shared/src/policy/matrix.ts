// The ARCH "Authorization" table as data (role x action). `can()` in policy.ts implements the same rules;
// the matrix test encodes the table a second time and checks both. The backend route sweep reads this file.

export const PERSONAS = [
  'unauthenticated',
  'submitterOwn',
  'submitterOther',
  'ba',
  'reviewerOwnDomain',
  'reviewerOtherDomain',
  'admin',
] as const;
export type Persona = (typeof PERSONAS)[number];

const BASE_POLICY_ACTIONS = [
  'me',
  'createDraft',
  'listMine',
  'readSubmission',
  'saveAnswers',
  'confirmCarried',
  'transition',
  'undo',
  'assignRequest',
  'assignOwnDomainReview',
  'routingOverride',
  'routingAdd',
  'flagMisrouted',
  'resolveFlag',
  'dismissKeptCheck',
  'stageQueue',
  'domainQueue',
  'signOff',
  'attachFile',
  'downloadAttachment',
  'removeAttachment',
  'exportRequest',
  'exportQueue',
  'aiPrefill',
  'aiStaffTask',
  'editFollowUp',
  'withdrawFollowUp',
  'aiDomainScore',
  'decideSuggestion',
  'dashboard',
  'editDefinition',
  'moveDefinitionVersion',
  /** The system job that adds IT domains after Send (ARCH-ai-routing-adds, ADR-RA3/RA9). No person holds it. */
  'aiRoutingAdds',
] as const;

/** Door requirements (ARCH-door-requirements section 7). */
export const DOOR_POLICY_ACTIONS = [
  'readDoors',
  'saveDoorAnswers',
  'aiDoorDraft',
  'updateExternalForm',
  'issueDocument',
  'recordElsewhere',
  'uploadTaggedDocument',
  'retagAttachment',
  'waiveRequirement',
  'readDoorSnapshots',
  'editDoorDefinition',
] as const;
/** Approved sponsors (ARCH-approved-sponsors 3.2): anyone signed in reads the active list; only an admin manages it. */
export const SPONSOR_POLICY_ACTIONS = ['readSponsors', 'manageSponsors'] as const;
/**
 * Similar past requests, for staff only (ARCH-ai-assistance section 5). `similarRequests` is the coordinator list on a request R,
 * `similarForDomain` the list for one domain on R, `dismissSimilar` the "Not similar" mark, `rebuildIndex` the admin rebuild.
 */
export const RETRIEVAL_POLICY_ACTIONS = ['similarRequests', 'similarForDomain', 'dismissSimilar', 'rebuildIndex'] as const;
export const POLICY_ACTIONS: readonly PolicyAction[] = [...BASE_POLICY_ACTIONS, ...DOOR_POLICY_ACTIONS, ...SPONSOR_POLICY_ACTIONS, ...RETRIEVAL_POLICY_ACTIONS];
export type PolicyAction =
  | (typeof BASE_POLICY_ACTIONS)[number]
  | (typeof DOOR_POLICY_ACTIONS)[number]
  | (typeof SPONSOR_POLICY_ACTIONS)[number]
  | (typeof RETRIEVAL_POLICY_ACTIONS)[number];

/**
 * `unauthenticated` = 401, `forbidden` = 403, `allow` = yes (with `when` if conditional: a wrong stage or
 * missing reason then gives a 409 with reasons), `na` = the table's "-" (the persona cannot meet the resource).
 */
export interface Cell {
  v: 'allow' | 'forbidden' | 'unauthenticated' | 'na';
  when?: string;
}

export interface MatrixRow {
  action: PolicyAction;
  /** The table's wording, for the route sweep and docs. */
  label: string;
  cells: Record<Persona, Cell>;
}

const Y: Cell = { v: 'allow' };
const F: Cell = { v: 'forbidden' };
const U: Cell = { v: 'unauthenticated' };
const NA: Cell = { v: 'na' };
const W = (when: string): Cell => ({ v: 'allow', when });

const row = (action: PolicyAction, label: string, c: [Cell, Cell, Cell, Cell, Cell, Cell, Cell]): MatrixRow => ({
  action,
  label,
  cells: Object.fromEntries(PERSONAS.map((p, i) => [p, c[i] as Cell])) as Record<Persona, Cell>,
});

export const MATRIX: readonly MatrixRow[] = [
  row('me', '/me, types, published definition, attention list (own)', [U, Y, Y, Y, Y, Y, Y]),
  row('createDraft', 'Create draft (needs a published version, else 409 TYPE_NOT_AVAILABLE)', [U, Y, NA, Y, Y, Y, Y]),
  row('listMine', 'List mine; mark decision seen', [U, Y, NA, Y, Y, Y, Y]),
  row('readSubmission', 'Read submission / history / find by reference', [U, Y, F, Y, W('routed and reviews opened'), F, Y]),
  row('saveAnswers', 'Save answers', [U, W('round1 in draft/moreInfo; infoResponse and sent follow-ups in moreInfo'), F, W('per stage editable'), F, F, W('as BA, plus correction with a reason')]),
  row('confirmCarried', 'Confirm a carried-forward value', [U, F, F, Y, F, F, Y]),
  row('transition', 'Transition', [U, W('submit, withdraw, respondInfo'), F, W('per workflow roles'), F, F, W('as BA, plus reopen')]),
  row('undo', 'Undo own transition (D-26)', [U, F, F, W('same actor, reason, no later event'), F, F, W('same rule')]),
  row('assignRequest', 'Assign request (D-37, D-45)', [U, F, F, Y, F, F, Y]),
  row('assignOwnDomainReview', 'Assign own-domain review to self (D-45)', [U, F, F, F, Y, F, F]),
  row('routingOverride', 'Routing override / Innovation manual decision', [U, F, F, W('in assessment, reason required'), F, F, Y]),
  row('routingAdd', 'Add a domain to the routing (D-77): where routing changes, and in the stages the definition lists as add-only', [U, F, F, W('where routing changes, or an add-only stage; reason required'), F, F, Y]),
  row('flagMisrouted', 'Flag as misrouted (D-37)', [U, F, F, F, Y, F, F]),
  row('resolveFlag', 'Resolve misroute flag', [U, F, F, Y, F, F, Y]),
  row('dismissKeptCheck', 'Dismiss a check the requester kept (staff only; ARCH-ai-assistance 2.2)', [U, F, F, Y, F, F, Y]),
  row('stageQueue', 'Stage queue', [U, F, F, Y, F, F, Y]),
  row('domainQueue', 'Domain queue d', [U, F, F, Y, Y, F, Y]),
  row('signOff', 'Sign off / withdraw with reason (D-27)', [U, F, F, F, W('while signOffOpen'), F, F]),
  row('attachFile', 'Attach file (D-42)', [U, W('draft/moreInfo'), F, W('non-terminal'), W('if routed, domainReview/governance'), F, W('non-terminal')]),
  row('downloadAttachment', 'Download attachment', [U, Y, F, Y, W('if routed and reviews opened'), F, Y]),
  row('removeAttachment', 'Remove attachment (D-42)', [U, W('own upload, before the next stage change'), F, W('any, with reason'), W('own upload, before the next stage change'), F, W('any, with reason')]),
  row('exportRequest', 'Export request (own projection)', [U, Y, F, Y, W('if readable'), F, Y]),
  row('exportQueue', 'Export queue (list columns only, D-47)', [U, W('own My-submissions list'), NA, Y, W('own domain queue'), F, Y]),
  row('aiPrefill', 'AI prefill', [U, W('draft/moreInfo'), F, F, F, F, F]),
  row('aiStaffTask', 'AI routingFacts / committeeSummary / followUps', [U, F, F, Y, F, F, Y]),
  row('editFollowUp', 'Edit an AI-proposed follow-up (no from-scratch, D-44)', [U, F, F, Y, F, F, Y]),
  row('withdrawFollowUp', 'Withdraw an approved follow-up that was not sent', [U, F, F, Y, F, F, Y]),
  row('aiDomainScore', 'AI domainScore d', [U, F, F, W('request'), W('request + decide'), F, W('request')]),
  row('decideSuggestion', 'Decide suggestion', [U, W('own prefill'), F, W('facts, summary, follow-ups'), W('own-domain scores'), F, W('facts, summary, follow-ups')]),
  row('dashboard', 'Dashboard (D-36)', [U, F, F, Y, Y, Y, Y]),
  row('editDefinition', 'Definition editor and request-type creation (D-30)', [U, F, F, F, F, F, Y]),
  row('moveDefinitionVersion', 'Move a request to another definition version (D-28)', [U, F, F, F, F, F, W('with reason')]),
  row('aiRoutingAdds', 'Automatic AI add of IT domains: held by no person; the system job passes its own gate (ADR-RA3), never this policy', [U, F, F, F, F, F, F]),
  // Approved sponsors.
  row('readSponsors', 'Read the active approved-sponsor list and the intake contact', [U, Y, Y, Y, Y, Y, Y]),
  row('manageSponsors', 'Add, edit, deactivate sponsors; read all sponsors and history; set the intake contact', [U, F, F, F, F, F, Y]),
  // Similar past requests (ARCH-ai-assistance section 5): staff only; a requester gets nothing, not even a count.
  row('similarRequests', 'Similar past requests of a request (coordinator list)', [U, F, F, Y, F, F, Y]),
  row('similarForDomain', 'Similar past requests for domain d on a request (items limited to reviews by d)', [U, F, F, Y, W('holds the domain and the request is routed to it'), F, Y]),
  row('dismissSimilar', 'Mark a similar request "Not similar"', [U, F, F, Y, W('holds the domain and the request is routed to it'), F, Y]),
  row('rebuildIndex', 'Rebuild the similar-requests index', [U, F, F, F, F, F, Y]),
  // Door requirements. "Responsible and Workable" is the ARCH section 7 definition; the owner's read follows `submitterSees`.
  row('readDoors', 'Read doors overview', [U, W('per submitterSees'), F, Y, W('review opened'), W('own review opened'), Y]),
  row('saveDoorAnswers', 'Save door answers / confirm a carried value in a door view', [U, W('responsible and workable'), F, W('responsible and workable'), W('responsible and workable'), F, W('responsible and workable')]),
  row('aiDoorDraft', 'Run AI doorDraft', [U, W('responsible and workable'), F, W('responsible and workable'), W('responsible and workable'), F, W('responsible and workable')]),
  row('updateExternalForm', 'Update external form tracking', [U, W('responsible and workable'), F, W('responsible and workable'), W('responsible and workable'), F, W('responsible and workable')]),
  row('issueDocument', 'Issue produced document', [U, W('responsible and workable'), F, W('responsible and workable'), W('responsible and workable'), F, W('responsible and workable')]),
  row('recordElsewhere', 'Record "kept outside the app"', [U, W('responsible, workable and allowed'), F, W('responsible, workable and allowed'), W('responsible, workable and allowed'), F, W('responsible, workable and allowed')]),
  row('uploadTaggedDocument', 'Upload a tagged document', [U, W('base rule, or responsible and workable'), F, W('base rule, or responsible and workable'), W('base rule, or responsible and workable'), F, W('base rule, or responsible and workable')]),
  row('retagAttachment', "Re-tag an attachment's kind", [U, W('own upload'), F, Y, W('own upload'), F, Y]),
  row('waiveRequirement', 'Waive or unwaive (reason required)', [U, F, F, W('reason required'), F, F, W('reason required')]),
  row('readDoorSnapshots', 'Read snapshots / download issued PDF', [U, W('submitterSees is statusAndContent'), F, Y, W('review opened'), W('review opened'), Y]),
  row('editDoorDefinition', 'Edit door requirements, document kinds, door profiles, contacts; import library', [U, F, F, F, F, F, Y]),
];
