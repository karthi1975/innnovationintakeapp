// GET /api/types (ARCH "API surface"): the request-type catalog as the type picker needs it.
import type { DocumentKind, DoorRequirement, RequirementSettings } from '../definitions/doors.ts';
import type { Definition, Domain, DomainRouting, RoutingDefinition, Section, Stage, TypeId, Question, View } from '../definitions/types.ts';

export interface TypeSummary {
  id: TypeId;
  label: string;
  description: string;
  referencePrefix: string;
  order: number;
  /** Latest published version, or null when none exists. */
  publishedVersion: number | null;
  /** True only when a published version exists. A type that is not startable is still listed. */
  startable: boolean;
  /** True only when the published definition has a `prefill` AI task and the question `basics.ideaNarrative`; false otherwise (and when unpublished). */
  aiDraft: boolean;
}

export interface TypesResponse {
  items: TypeSummary[];
}

// ── GET /api/types/{typeId}/definitions/{version} ──

/**
 * The part of a definition a submitter can ever see: the sections, questions and views of the forms the submitter
 * answers (the views a stage lets the `submitter` role edit, e.g. `round1` and `infoResponse`), and the stage
 * labels. No routing rules, rubrics, AI task settings, domains, workflow transitions or staff-only questions, and
 * no traceability notes (`source`).
 */
export interface SubmitterDefinition {
  typeId: TypeId;
  version: number;
  sections: Section[];
  questions: Omit<Question, 'source'>[];
  views: View[];
  stages: Pick<Stage, 'id' | 'label' | 'kind'>[];
  /** Only the active IT-domain requirements the submitter is responsible for or may read the content of (contacts included). */
  doorRequirements?: SubmitterDoorRequirement[];
  /** Only the kinds of document those requirements use. */
  documentKinds?: DocumentKind[];
  /**
   * Only for a definition whose workflow says the requester's own answers route the request (`routingConfirmation: 'none'`),
   * so the requester can be shown which answer triggered each domain: the domains (id and label only), the routing rules
   * (no traceability notes) and that one workflow setting. Absent for every other definition.
   */
  domains?: Pick<Domain, 'id' | 'label'>[];
  routing?: SubmitterRouting;
  workflow?: { routingConfirmation: 'none' };
}

type StripSource<R> = R extends unknown ? Omit<R, 'source'> : never;
/** The routing rules as a requester gets them: no traceability notes. */
export type SubmitterRouting = Omit<RoutingDefinition, 'rules'> & { rules: StripSource<DomainRouting>[] };

type StripRequirement<R> = R extends unknown ? Omit<R, 'source' | 'openQuestions' | 'settings'> & { settings: Pick<RequirementSettings, 'responsible' | 'submitterSees'> } : never;
/** A door requirement as the submitter gets it: no traceability note, no open-question numbers, and only the two settings that concern them. */
export type SubmitterDoorRequirement = StripRequirement<DoorRequirement>;

/**
 * A published version of a request type's definition, so the browser renders the version a request is pinned to
 * (D-28). Staff (BA, admin, domain reviewers) get the whole `Definition` (`audience: 'staff'`); everyone else
 * gets a `SubmitterDefinition`. `{version}` is a whole number of 1 or more (400 otherwise); 404 for an unknown or unpublished
 * version, whoever asks.
 */
export type DefinitionResponse =
  | { typeId: TypeId; version: number; audience: 'staff'; definition: Definition }
  | { typeId: TypeId; version: number; audience: 'submitter'; definition: SubmitterDefinition };
