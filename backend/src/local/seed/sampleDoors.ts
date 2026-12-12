export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The SAMPLE set-up of IT-domain requirements (ARCH-local-mock 2.3, ADR-L4). The shipped definition and the library keep
// every setting "not decided" and hold no contact; this file is the only place sample values exist, and only in the local
// data. It goes through the real admin use-cases as the local administrator: import library items, edit, publish. Every
// item it touches carries `sampleSetup: true`, so each screen can say "SAMPLE SET-UP - not a decision", and lint warns.
// Contacts are made up, at the reserved test domain example.test.
import type { Condition } from '@intake/shared/definitions/types';
import type { Contact, RequirementSettings } from '@intake/shared/definitions/doors';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { HandlerDeps } from '../../http/types.ts';
import { applyDraftEdit, importLibraryItem, publishDraft } from '../../usecases/admin/index.ts';
import { PERSONAS } from '../personas.ts';

export const SAMPLE_SETUP_TYPE = 'innovation';
export const SAMPLE_SETUP_NOTE = 'LOCAL SAMPLE SET-UP — not a decision. O-19 to O-32 are still open.';

/** Library items to import, in an order where each item's requirements come first. */
const IMPORTS = ['door-shared', 'edw-intake', 'lbc-fields', 'lbc-document', 'required-documents', 'security.irq', 'door-profiles'] as const;

const DOMAIN_NAMES: Record<string, string> = {
  data: 'Data',
  security: 'Security',
  compliance: 'Compliance',
  legal: 'Legal',
  architecture: 'Architecture',
  applications: 'Applications',
};

const contactFor = (domain: string, role: string): Contact => ({
  name: `Sample ${DOMAIN_NAMES[domain] ?? domain} desk`,
  email: `sample-${domain}@example.test`,
  role,
});

const hasVendor: Condition = { label: 'There is an agreement (a sample reading of "vendor", O-23)', isTrue: { answer: 'fact.hasAgreement' } };

type Sample = { settings: RequirementSettings; extra?: Record<string, unknown> };

/** One entry per requirement that is switched on. `legal.contract` and `architecture.quote` are left out on purpose. */
const SAMPLE_REQUIREMENTS: Record<string, Sample> = {
  'data.edwIntake': {
    // ARCH 2.3 says "status", but the EDW questions share door.inScope with the Lean Business Case questions, which the owner also
    // answers (D-60), so lint rule door-shared-visibility requires content. The lint rule wins.
    settings: { responsible: ['reviewer'], openIn: ['domainReview'], blocks: { signOff: true, transitionIds: [] }, appliesWhen: 'always', submitterSees: 'statusAndContent' },
  },
  'security.irq': {
    settings: { responsible: ['reviewer'], openIn: ['domainReview', 'governance', 'decided'], blocks: { signOff: true, transitionIds: [] }, appliesWhen: 'always', submitterSees: 'nothing' },
    extra: {
      formUrl: 'https://example.org/sample-irq-form',
      ownerContact: { name: 'Sample IRQ form owner', email: 'sample-irq-owner@example.test', role: 'Form owner' },
      helpContact: { name: 'Sample IRQ help desk', email: 'sample-irq-help@example.test', role: 'Help' },
    },
  },
  ...Object.fromEntries(
    ['security', 'compliance', 'applications'].map((domain): [string, Sample] => [
      `${domain}.hecvat`,
      {
        settings: { responsible: ['ba', 'reviewer'], openIn: ['domainReview', 'governance'], blocks: { signOff: false, transitionIds: ['toGovernance'] }, appliesWhen: hasVendor, submitterSees: 'status' },
        extra: { allowRecordedElsewhere: true },
      },
    ]),
  ),
  'applications.lbcFields': {
    settings: { responsible: ['submitter', 'ba'], openIn: ['assessment', 'domainReview'], blocks: { signOff: false, transitionIds: [] }, appliesWhen: 'always', submitterSees: 'statusAndContent' },
  },
  'applications.lbcDocument': {
    settings: { responsible: ['ba'], openIn: ['domainReview', 'governance'], blocks: { signOff: false, transitionIds: ['recordDecision'] }, appliesWhen: 'always', submitterSees: 'statusAndContent' },
  },
};

/**
 * Door questions the SAMPLE set-up marks as required, so a requirement shows "not complete" while they are empty (ARCH-local-mock 2.3).
 * Whether a library question is required is not decided for the product, so the library and the shipped definition stay as they are;
 * this applies only to the local data. They are the smallest set that shows two behaviours: the Data sign-off blocked until a few EDW
 * intake questions are answered, and governance blocked until the HECVAT result is recorded. Each sits only in a requirement that carries
 * the sample marker. `door.inScope` is left optional on purpose: the Lean Business Case shares it.
 */
export const SAMPLE_REQUIRED_QUESTIONS = ['door.customerLocation', 'door.needsData', 'door.dataPurpose', 'door.hecvatOutcome'] as const;

const domainOf = (id: string): string => id.slice(0, id.indexOf('.'));

/** True when the published Innovation definition already carries the sample set-up. */
async function alreadySetUp(deps: HandlerDeps): Promise<boolean> {
  const def = await deps.definitions.getPublished(SAMPLE_SETUP_TYPE);
  return (def?.doorRequirements ?? []).some((r) => r.sampleSetup === true);
}

/** Returns true when it published the sample set-up as a new version of Innovation. Does nothing when it is already there. */
export async function ensureSampleDoors(deps: HandlerDeps): Promise<boolean> {
  const admin = PERSONAS.find((p) => p.id === 'ada-park');
  if (!admin) return false;
  if ((await deps.definitions.getCatalogEntry(SAMPLE_SETUP_TYPE)) === null) return false;
  if (await alreadySetUp(deps)) return false;

  let revision = 0;
  for (const itemId of IMPORTS) {
    revision = (await importLibraryItem(deps, admin.auth, SAMPLE_SETUP_TYPE, { itemId, target: { kind: 'door' } })).draft.revision;
  }
  const edit = async (e: DefinitionEdit): Promise<void> => {
    revision = (await applyDraftEdit(deps, admin.auth, SAMPLE_SETUP_TYPE, { baseRevision: revision, edit: e })).draft.revision;
  };

  for (const [id, sample] of Object.entries(SAMPLE_REQUIREMENTS)) {
    await edit({
      op: 'update',
      collection: 'doorRequirement',
      id,
      set: { status: 'active', settings: sample.settings, contact: contactFor(domainOf(id), 'Contact'), sampleSetup: true, ...sample.extra },
    } as DefinitionEdit);
  }
  // The two requirements left for the Admin path stay switched off and undecided; they are only marked as sample data.
  for (const id of ['legal.contract', 'architecture.quote']) {
    await edit({ op: 'update', collection: 'doorRequirement', id, set: { sampleSetup: true } } as DefinitionEdit);
  }
  for (const domain of Object.keys(DOMAIN_NAMES)) {
    const draft = (await deps.definitionStore.getDraft(SAMPLE_SETUP_TYPE))!;
    const profile = (draft.body.doorProfiles ?? []).find((p) => p.domain === domain);
    if (!profile) continue;
    await edit({ op: 'update', collection: 'doorProfile', id: domain, set: { contacts: [contactFor(domain, 'Domain contact')], sampleSetup: true, openQuestions: ['O-19'] } } as DefinitionEdit);
  }
  for (const questionId of SAMPLE_REQUIRED_QUESTIONS) await edit({ op: 'setRequired', questionId, required: true });
  await edit({ op: 'update', collection: 'aiTask', id: 'domainScore', set: { documentKindIds: ['hecvat'] } } as DefinitionEdit);

  await publishDraft(deps, admin.auth, SAMPLE_SETUP_TYPE, { baseRevision: revision, notes: SAMPLE_SETUP_NOTE, acknowledgeWarnings: true });
  return true;
}
