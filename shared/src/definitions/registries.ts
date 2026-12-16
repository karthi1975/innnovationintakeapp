// Closed registries (ARCH: extending one needs code). Types in types.ts are structural; these
// arrays are the runtime source of truth for linters, editors and renderers.
import type { DocumentKind, DoorRequirement, ResponsibleRole } from './doors.ts';
import type {
  AiTaskKind,
  FieldType,
  TableColumn,
  Requirement,
  Role,
  TransitionEffect,
} from './types.ts';

export const FIELD_TYPES = [
  'shortText',
  'longText',
  'number',
  'money',
  'date',
  'singleChoice',
  'multiChoice',
  'yesNo',
  'yesNoDescribe',
  'person',
  'approvedSponsor',
  'moneyRange',
  'table',
] as const satisfies readonly FieldType[];

/** Field types whose answers are free text and therefore always show the PHI warning (O-5). */
export const FREE_TEXT_FIELD_TYPES = ['shortText', 'longText', 'yesNoDescribe', 'table'] as const satisfies readonly FieldType[];

/** Field types that carry an `options` list. */
export const CHOICE_FIELD_TYPES = ['singleChoice', 'multiChoice'] as const satisfies readonly FieldType[];

/** Closed question types: the only ones computed routing may reference. */
export const CLOSED_FIELD_TYPES = ['number', 'money', 'singleChoice', 'multiChoice', 'yesNo'] as const satisfies readonly FieldType[];

export const CONDITION_COMBINATORS = ['all', 'any', 'not'] as const;
export const CONDITION_COMPARISONS = ['eq', 'in', 'includes', 'gt', 'gte', 'lt', 'lte', 'answered', 'isTrue'] as const;
/** Every operator key a condition node may carry (exactly one per node). */
export const CONDITION_OPERATORS = [...CONDITION_COMBINATORS, ...CONDITION_COMPARISONS, 'const'] as const;

export type ConditionOperator = (typeof CONDITION_OPERATORS)[number];
export type ComparisonOperator = (typeof CONDITION_COMPARISONS)[number];

/** Which question types each comparison may be written against (ARCH "Static type checks"). */
export const OPERATOR_FIELD_TYPES: Readonly<Record<ComparisonOperator, readonly FieldType[]>> = {
  eq: ['shortText', 'number', 'money', 'date', 'singleChoice', 'yesNo', 'yesNoDescribe'],
  in: ['shortText', 'number', 'money', 'date', 'singleChoice'],
  includes: ['multiChoice'],
  gt: ['number', 'money'],
  gte: ['number', 'money'],
  lt: ['number', 'money'],
  lte: ['number', 'money'],
  answered: FIELD_TYPES,
  isTrue: ['yesNo', 'yesNoDescribe'],
};

export const LAYOUT_KINDS = ['paged', 'sectioned'] as const;
export const STAGE_KINDS = ['draft', 'active', 'terminal'] as const;
export const TRANSITION_REASONS = ['none', 'optional', 'required'] as const;

export const TRANSITION_EFFECTS = [
  'computeRouting',
  'openDomainReviews',
  'closeDomainReviews',
  'assignReference',
] as const satisfies readonly TransitionEffect[];

export const REQUIREMENT_KINDS = [
  'viewComplete',
  'routingDetermined',
  'minRoutedDomains',
  'allRoutedSignedOff',
  'noOpenMisrouteFlags',
  'followUpsAnswered',
  'condition',
] as const satisfies readonly RequirementKind[];

export const AI_TASK_KINDS = [
  'prefill',
  'routingFacts',
  'domainScore',
  'committeeSummary',
  'followUps',
  'doorDraft',
  'routingAdds',
] as const satisfies readonly AiTaskKind[];

/** Kinds a person may ask for through the API. `routingAdds` runs only after a transition, never on request. */
export const REQUESTABLE_AI_TASK_KINDS = [
  'prefill',
  'routingFacts',
  'domainScore',
  'committeeSummary',
  'followUps',
  'doorDraft',
] as const satisfies readonly AiTaskKind[];

export const DOOR_REQUIREMENT_KINDS = [
  'questions',
  'producedDocument',
  'requiredDocument',
  'externalForm',
] as const satisfies readonly DoorRequirement['kind'][];
export const RESPONSIBLE_ROLES = ['submitter', 'ba', 'reviewer'] as const satisfies readonly ResponsibleRole[];
export const DOCUMENT_EXTRACTORS = ['none', 'generic', 'hecvat4'] as const satisfies readonly DocumentKind['extractor'][];
export const TEMPLATE_SYSTEM_SOURCES = [
  'reference',
  'title',
  'typeLabel',
  'submittedAt',
  'attachments',
  'routedDomains',
] as const;
export const TABLE_COLUMN_TYPES = ['shortText', 'longText', 'number'] as const satisfies readonly TableColumn['type'][];

export const FIXED_ROLES = ['submitter', 'ba', 'admin'] as const satisfies readonly Role[];
export const DERIVED_FACT_KINDS = ['countRoutedDomains'] as const;
export const CARRY_FORWARD_NAMED_MAPS = ['identity', 'toYesNoDescribe'] as const;
export const RUBRIC_STATUSES = ['sample', 'approved'] as const;

type RequirementKind = Requirement extends infer R ? (R extends unknown ? keyof R : never) : never;

export function isFieldType(value: unknown): value is FieldType {
  return typeof value === 'string' && (FIELD_TYPES as readonly string[]).includes(value);
}

export function isConditionOperator(value: unknown): value is ConditionOperator {
  return typeof value === 'string' && (CONDITION_OPERATORS as readonly string[]).includes(value);
}

export function domainRole(domainId: string): Role {
  return `domain:${domainId}`;
}
