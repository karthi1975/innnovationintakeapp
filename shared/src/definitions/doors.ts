// Door requirements definition model (ARCH-door-requirements §3.1). Plain JSON data; every setting may be null (not decided).
import type { Condition, Definition, DomainId, Option, OptionId, QuestionId, StageId, TransitionId, ViewId } from './types.ts';

export type RequirementId = string;      // e.g. 'data.edwIntake'
export type DocumentKindId = string;     // e.g. 'hecvat'

/** null = not decided (an open question). Never given a default by code. */
export type Setting<T> = T | null;

/** Who does the work on a requirement. 'ba' includes admin (Admin implies BA, base ADR-7);
 *  'reviewer' means `domain:<requirement.domain>`. The FIRST entry is the one whose attention list shows the item. */
export type ResponsibleRole = 'submitter' | 'ba' | 'reviewer';

/**
 * A door question is shared when, over all active requirements whose view lists it, the people who do their work include
 * the request owner and at least one staff role (BA or reviewer) (D-60). Nothing on a shared question is layered: every
 * save by anyone, through whichever requirement, is committed at once. Returns each shared question with the active
 * requirements that ask it.
 */
export function sharedDoorQuestions(def: Pick<Definition, 'views' | 'questions' | 'doorRequirements'>): Map<QuestionId, DoorRequirement[]> {
  const door = new Set(def.questions.filter((q) => q.scope === 'door').map((q) => q.id));
  const asking = new Map<QuestionId, DoorRequirement[]>();
  for (const r of def.doorRequirements ?? []) {
    if (r.status !== 'active') continue;
    const viewIds = r.kind === 'questions' ? [r.viewId] : r.kind === 'requiredDocument' && r.resultViewId !== undefined ? [r.resultViewId] : [];
    const ids = new Set(viewIds.flatMap((vid) => def.views.find((v) => v.id === vid)?.questionIds ?? []).filter((id) => door.has(id)));
    for (const id of ids) asking.set(id, [...(asking.get(id) ?? []), r]);
  }
  const out = new Map<QuestionId, DoorRequirement[]>();
  for (const [id, reqs] of asking) {
    const who = new Set(reqs.flatMap((r) => r.settings.responsible ?? []));
    if (who.has('submitter') && (who.has('ba') || who.has('reviewer'))) out.set(id, reqs);
  }
  return out;
}

/** A person or mailbox to contact (D-58 as corrected: always an Admin-edited setting, never a code or seed value). */
export interface Contact {
  /** Display name, e.g. "Security intake team" or a person's name typed by an Admin. 1–120 chars. */
  name: string;
  /** Must parse as an email address; shown as a mailto link. Never sent to AI, never logged. */
  email: string;
  /** Optional short role text, e.g. "Form owner" or "Help". */
  role?: string;
}

export interface RequirementSettings {
  /** O-19 (rest), O-24 "who writes it". */
  responsible: Setting<ResponsibleRole[]>;
  /** When work is possible: a list of workflow stage ids. May include a terminal stage (e.g. 'decided')
   *  for externalForm and requiredDocument only (O-15, O-22 "post acquisition"). */
  openIn: Setting<StageId[]>;
  /** What stays blocked until the requirement is complete or waived (brief item; not numbered in the REQ).
   *  { signOff:false, transitionIds:[] } = informational only. */
  blocks: Setting<{ signOff: boolean; transitionIds: TransitionId[] }>;
  /** O-23 "only when there is a vendor". 'always' or a condition over request-scoped answers. */
  appliesWhen: Setting<Condition | 'always'>;
  /** What the request owner sees of this requirement (D-10/D-24 do not cover door work). */
  submitterSees: Setting<'nothing' | 'status' | 'statusAndContent'>;
}

interface RequirementBase {
  id: RequirementId;
  domain: DomainId;
  /** Words for people, e.g. "EDW intake questions". */
  label: string;
  /** Why this door needs it; shown to whoever does the work (HCI Documentation). Required, 1–400 chars. */
  purpose: string;
  status: 'inactive' | 'active';
  settings: RequirementSettings;
  /** Who to ask about this requirement (D-58 corrected). null = not set; the screen says "Contact not set yet". */
  contact: Setting<Contact>;
  /** Traceability, e.g. 'EDW Intake.pdf'. */
  source: string;
  /** Open-question ids shown beside undecided settings in the editor, e.g. ['O-21']. Display only. */
  openQuestions?: string[];
  /** Local sample set-up only (ARCH-local-mock ADR-L4): this item holds made-up values, not a decision. Never set on the shipped definition or library. */
  sampleSetup?: true;
}

export interface QuestionsRequirement extends RequirementBase {
  kind: 'questions';
  /** A view whose questionIds are all scope 'door'. */
  viewId: ViewId;
}

export interface ProducedDocumentRequirement extends RequirementBase {
  kind: 'producedDocument';
  template: DocumentTemplate;
}

export interface RequiredDocumentRequirement extends RequirementBase {
  kind: 'requiredDocument';
  documentKindId: DocumentKindId;
  /** Usually 1. */
  minFiles: number;
  /** Optional door view whose questions record the outcome (e.g. HECVAT outcome and notes). */
  resultViewId?: ViewId;
  /** D-43 fallback: may the responsible person record "kept outside the app" instead of uploading? */
  allowRecordedElsewhere: Setting<boolean>;
}

export interface ExternalFormRequirement extends RequirementBase {
  kind: 'externalForm';
  /** e.g. "ServiceNow (IT Portal)". */
  system: string;
  /** The owning office as text, e.g. "Information Security Office". Not a person. */
  formOwner: string;
  /** Owner and help contacts of the outside form (D-58 corrected). Each null until an Admin sets it. */
  ownerContact: Setting<Contact>;
  helpContact: Setting<Contact>;
  /** https:// only (lint). null = not set; the screen then says where to find it in words. */
  formUrl: Setting<string>;
  /** e.g. "Request number". */
  referenceLabel: string;
  statusOptions: Option[];
  /** Subset of statusOptions ids. */
  completeStatusIds: OptionId[];
  /** Read-only copy panel: the outside form's wording beside the app's existing answers. */
  carryOver: CarryOverRow[];
}

export interface CarryOverRow {
  /** The outside form's question, e.g. "Is this a cloud service?". */
  externalLabel: string;
  /** Request- or door-scoped questions whose effective answers are shown as text, in order. */
  from: QuestionId[];
  /** e.g. "Pick the matching option yourself". */
  note?: string;
}

export type DoorRequirement =
  | QuestionsRequirement
  | ProducedDocumentRequirement
  | RequiredDocumentRequirement
  | ExternalFormRequirement;

export interface DocumentKind {
  id: DocumentKindId;
  /** e.g. "HECVAT 4.1.6 (completed by the vendor)". */
  label: string;
  description: string;
  /** Subset of the D-42 types. */
  acceptedExtensions: ('pdf' | 'docx' | 'xlsx' | 'pptx' | 'png' | 'jpeg' | 'txt' | 'csv')[];
  /** Where to get a blank copy: https:// or an app-relative '/templates/…'. */
  templateUrl: string | null;
  /** How AI scoring may read it (D-59). The 'none' extractor = never read. */
  extractor: 'none' | 'generic' | 'hecvat4';
  /** Who to ask about this document (D-58 corrected). */
  contact: Setting<Contact>;
}

/** Per-door information that is not a requirement. Exactly zero or one per domain. */
export interface DoorProfile {
  domain: DomainId;
  /** One short paragraph shown at the top of the door's checklist. */
  guidance: string;
  /** The door's contacts (D-58 corrected). Seed: []. Each entry is Admin-entered. */
  contacts: Contact[];
  /** Local sample set-up only: see `RequirementBase.sampleSetup`. */
  sampleSetup?: true;
  /** Open-question ids this profile and its contacts stand in for when they are sample data, e.g. ['O-19']. Display only. */
  openQuestions?: string[];
}

// ── produced documents (kind b) ──

export interface DocumentTemplate {
  /** Only {title} and {reference} placeholders, e.g. 'Lean Business Case for {title}'. */
  titlePattern: string;
  sections: TemplateSection[];
}

export interface TemplateSection {
  id: string;
  heading: string;
  /** Optional group heading, e.g. 'Forecasted Costs'. */
  group?: string;
  /** Shown in the preview when the section is empty. */
  guidance?: string;
  sources: TemplateSource[];
}

export type TemplateSource =
  | { answer: QuestionId; showLabel?: boolean }
  | { system: 'reference' | 'title' | 'typeLabel' | 'submittedAt' | 'attachments' | 'routedDomains' }
  | { committeeSummary: true }    // confirmed summary only (D-49)
  | { governance: true };         // body, decision, conditions, date
