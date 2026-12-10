// GET /api/types (ARCH "API surface"): the request-type catalog as the type picker needs it.
import type { Definition, Section, Stage, TypeId, Question, View } from '../definitions/types.ts';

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
}

/**
 * A published version of a request type's definition, so the browser renders the version a request is pinned to
 * (D-28). Staff (BA, admin, domain reviewers) get the whole `Definition` (`audience: 'staff'`); everyone else
 * gets a `SubmitterDefinition`. `{version}` is a whole number of 1 or more (400 otherwise); 404 for an unknown or unpublished
 * version, whoever asks.
 */
export type DefinitionResponse =
  | { typeId: TypeId; version: number; audience: 'staff'; definition: Definition }
  | { typeId: TypeId; version: number; audience: 'submitter'; definition: SubmitterDefinition };
