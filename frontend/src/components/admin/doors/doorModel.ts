/**
 * The pure rules of the IT-domain area of the editor: which settings are still undecided and under which
 * open-question number (Director's rule "no assumptions"), what blocks switching a requirement on, which
 * stages, steps, pages and kinds a picker may offer (HCI Constraints), contact validation, and the starting
 * shape of a new requirement (always off, every setting undecided).
 */
import type { Contact, DocumentKind, DoorRequirement, RequirementSettings, ResponsibleRole } from '@intake/shared/definitions/doors';
import type { Definition, Stage, Transition, View } from '@intake/shared/definitions/types';
import { intakeRoleLabel } from '@intake/shared/policy/roleLabel';
import { freshId } from '../conditionModel.ts';

export type SettingKey = keyof RequirementSettings | 'allowRecordedElsewhere';
export type RequirementKind = DoorRequirement['kind'];

export const SETTING_KEYS: readonly (keyof RequirementSettings)[] = ['responsible', 'openIn', 'blocks', 'appliesWhen', 'submitterSees'];

export const SETTING_LABELS: Readonly<Record<SettingKey, string>> = {
  responsible: 'Who does the work',
  openIn: 'When it is open',
  blocks: 'What it holds up',
  appliesWhen: 'When it applies',
  submitterSees: 'What the request owner sees',
  allowRecordedElsewhere: 'May it be recorded as kept outside the app',
};

export const KIND_NAMES: Readonly<Record<RequirementKind, string>> = {
  questions: 'Questions asked in the app',
  producedDocument: 'Document the app produces',
  requiredDocument: 'Document someone attaches',
  externalForm: 'Form in another system',
};

/** Who does the work of a requirement, by the name the request type gives the `ba` role. */
export const roleNames = (def: Definition): Readonly<Record<ResponsibleRole, string>> => ({
  submitter: 'The request owner',
  ba: `The ${intakeRoleLabel(def).toLowerCase()}`,
  reviewer: "The IT domain's reviewer",
});

/** Where each undecided setting is tracked: O-29 blocks, O-30 openIn, O-31 submitterSees (REQ door requirements). A setting with no number says so. */
export function settingNumbers(req: DoorRequirement, key: SettingKey): string[] {
  const listed = req.openQuestions ?? [];
  switch (key) {
    case 'responsible':
      return ['O-19', ...(listed.includes('O-24') ? ['O-24'] : [])];
    case 'openIn':
      return [...listed.filter((n) => n === 'O-15' || n === 'O-22'), 'O-30'];
    case 'appliesWhen':
    case 'allowRecordedElsewhere':
      return ['O-23'];
    case 'blocks':
      return ['O-29'];
    case 'submitterSees':
      return ['O-31'];
    default:
      return [];
  }
}

export const notDecidedText = (numbers: readonly string[]): string => (numbers.length > 0 ? `Not decided (${numbers.join(', ')})` : 'Not decided (no question number yet)');

export interface Undecided {
  key: SettingKey;
  label: string;
  numbers: string[];
}

/** Every setting of the requirement that is still null. */
export function undecidedOf(req: DoorRequirement): Undecided[] {
  const out: Undecided[] = [];
  for (const key of SETTING_KEYS) if (req.settings[key] === null || req.settings[key] === undefined) out.push({ key, label: SETTING_LABELS[key], numbers: settingNumbers(req, key) });
  if (req.kind === 'requiredDocument' && (req.allowRecordedElsewhere === null || req.allowRecordedElsewhere === undefined)) {
    out.push({ key: 'allowRecordedElsewhere', label: SETTING_LABELS.allowRecordedElsewhere, numbers: settingNumbers(req, 'allowRecordedElsewhere') });
  }
  return out;
}

/** Why the requirement cannot be switched on, in words; null when it can. */
export function activationBlocker(req: DoorRequirement): string | null {
  const open = undecidedOf(req);
  if (open.length === 0) return null;
  return `It cannot be switched on yet. Still to decide: ${open.map((u) => `${u.label} (${u.numbers.length > 0 ? u.numbers.join(', ') : 'no question number yet'})`).join('; ')}.`;
}

// ── contacts (ARCH 3.4) ──

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export interface ContactProblems {
  name?: string;
  email?: string;
  role?: string;
}

export function contactProblems(c: { name: string; email: string; role: string }): ContactProblems {
  const out: ContactProblems = {};
  const name = c.name.trim();
  if (name.length === 0 || name.length > 120) out.name = 'Enter a name of 1 to 120 characters.';
  const email = c.email.trim();
  if (email.length > 254 || !EMAIL.test(email)) out.email = 'Enter an address like name@example.org.';
  if (c.role.trim().length > 60) out.role = 'Up to 60 characters.';
  return out;
}

export const toContact = (c: { name: string; email: string; role: string }): Contact => ({
  name: c.name.trim(),
  email: c.email.trim(),
  ...(c.role.trim() !== '' ? { role: c.role.trim() } : {}),
});

/** A link that a person will open: https only (an app-relative /templates/ path is allowed where `relative` is set). */
export function linkProblem(text: string, relative = false): string | null {
  if (text === '') return null;
  if (/^https:\/\/\S+$/.test(text)) return null;
  if (relative && /^\/templates\/\S+$/.test(text)) return null;
  return relative ? 'The link must start with https:// or /templates/.' : 'The link must start with https://.';
}

// ── pickers: only what is valid ──

export interface StageChoice {
  id: string;
  label: string;
  /** When set the stage is shown but cannot be picked, and this says why. */
  reason?: string;
}

/** Stages a requirement may be open in. A closing stage is for forms and documents only; a reviewer cannot work before reviews open. */
export function stageChoices(def: Definition, req: DoorRequirement): StageChoice[] {
  const reviewAt = def.workflow.stages.findIndex((s) => s.signOffOpen === true);
  const reviewer = req.settings.responsible?.includes('reviewer') === true;
  return def.workflow.stages.map((s: Stage, i) => {
    if (s.kind === 'terminal' && (req.kind === 'questions' || req.kind === 'producedDocument')) return { id: s.id, label: s.label, reason: 'Questions and documents the app produces cannot be worked on after the request has closed.' };
    if (reviewer && (reviewAt === -1 || i < reviewAt)) return { id: s.id, label: s.label, reason: 'The reviewer cannot see the request before reviews open.' };
    return { id: s.id, label: s.label };
  });
}

/** Steps it may hold up: those taken from a stage where it is open or later. Empty until "when it is open" is decided. */
export function transitionChoices(def: Definition, openIn: readonly string[] | null): Transition[] {
  if (!openIn || openIn.length === 0) return [];
  const index = new Map(def.workflow.stages.map((s, i) => [s.id, i] as const));
  const first = Math.min(...openIn.map((s) => index.get(s) ?? Infinity));
  if (first === Infinity) return [];
  return def.workflow.transitions.filter((t) => t.from.some((f) => openIn.includes(f) || (index.get(f) ?? -1) > first));
}

/** Views that hold door questions only. Each may serve one requirement (the one that uses it now stays on offer). */
export function doorViewChoices(def: Definition, keepFor: string | undefined, current: string | undefined): View[] {
  const doorQ = new Set(def.questions.filter((q) => q.scope === 'door').map((q) => q.id));
  const used = new Set((def.doorRequirements ?? []).flatMap((r) => (r.id === keepFor ? [] : r.kind === 'questions' ? [r.viewId] : r.kind === 'requiredDocument' && r.resultViewId ? [r.resultViewId] : [])));
  return def.views.filter((v) => v.questionIds.length > 0 && v.questionIds.every((id) => doorQ.has(id)) && (!used.has(v.id) || v.id === current));
}

/** Views of the request itself: where a library item can be imported as request questions. */
export function requestViewChoices(def: Definition): View[] {
  const doorViews = new Set((def.doorRequirements ?? []).flatMap((r) => (r.kind === 'questions' ? [r.viewId] : r.kind === 'requiredDocument' && r.resultViewId ? [r.resultViewId] : [])));
  return def.views.filter((v) => !doorViews.has(v.id));
}

// ── new requirement: always off, every setting undecided ──

export const undecided = (): RequirementSettings => ({ responsible: null, openIn: null, blocks: null, appliesWhen: null, submitterSees: null });

export interface NewRequirementInput {
  kind: RequirementKind;
  domain: string;
  label: string;
  purpose: string;
  viewId?: string | undefined;
  documentKindId?: string | undefined;
}

export function newRequirement(def: Definition, input: NewRequirementInput): DoorRequirement | null {
  const taken = new Set((def.doorRequirements ?? []).map((r) => r.id));
  const base = {
    id: freshId(`${input.domain}.`, input.label, taken),
    domain: input.domain,
    label: input.label,
    purpose: input.purpose,
    status: 'inactive' as const,
    settings: undecided(),
    contact: null,
    source: 'Added in the editor',
  };
  switch (input.kind) {
    case 'questions':
      return input.viewId ? { ...base, kind: 'questions', viewId: input.viewId } : null;
    case 'producedDocument':
      return { ...base, kind: 'producedDocument', template: { titlePattern: '{title}', sections: [] } };
    case 'requiredDocument':
      return input.documentKindId ? { ...base, kind: 'requiredDocument', documentKindId: input.documentKindId, minFiles: 1, allowRecordedElsewhere: null } : null;
    case 'externalForm':
      return {
        ...base,
        kind: 'externalForm',
        system: '',
        formOwner: '',
        ownerContact: null,
        helpContact: null,
        formUrl: null,
        referenceLabel: 'Request number',
        statusOptions: [
          { id: 'notStarted', label: 'Not started' },
          { id: 'completed', label: 'Completed' },
        ],
        completeStatusIds: [],
        carryOver: [],
      };
  }
}

export const EXTENSIONS: readonly DocumentKind['acceptedExtensions'][number][] = ['pdf', 'docx', 'xlsx', 'pptx', 'png', 'jpeg', 'txt', 'csv'];
export const EXTRACTOR_NAMES: Readonly<Record<DocumentKind['extractor'], string>> = {
  none: 'AI never reads it',
  generic: 'AI may read its text',
  hecvat4: 'AI may read it as a HECVAT 4.1.6 workbook',
};

export const SYSTEM_SOURCE_NAMES = {
  reference: 'The request reference',
  title: 'The request title',
  typeLabel: 'The request type',
  submittedAt: 'The date it was submitted',
  attachments: 'The list of attachments',
  routedDomains: 'The IT domains it was sent to',
} as const;
